/**
 * Match-Engine: Ein Befehl rein, neuer Spielstand und Ereignisse raus.
 *
 * Die Engine rechnet alles sofort aus (inklusive Würfel) und schreibt dabei eine
 * Ereignisliste (Bewegungen, Ballflüge, Duelle, Spielbericht). Der Client spielt diese
 * Ereignisse nur noch als Animation ab. Gewürfelt wird ausschließlich hier, auf dem Server.
 */
import {
  ARM, H, HALFWAY, HIGH_TACKLE_CHANCE, MARK_LINE, OPP_22, OWN_POSTS, OWN_TRY, POSTS, REACT, RUCK_FOUL_CHANCE, TRY, W, YELLOW_CHANCE, YELLOW_PHASES,
} from '../constants.ts';
import { clamp, dist, inField, nearest, stepToward, type Vec } from '../geometry.ts';
import { jumpBonus, packWeight, weightEdge, type PlayerState, type TeamId } from '../players.ts';
import { Rng } from '../rng.ts';
import { goalWind, windDrift, windText } from '../wind.ts';
import {
  aiRuckFormation, conversionFormation, dropOutFormation, freeKickFormation, kickoffAim, kickoffFormation, lineoutFormation, mirrorFormation, podRuckFormation, ruckFormation, scrumFormation, type Formation,
} from './formations.ts';
import {
  MAUL_COMMIT_MAX, RUCK_COMMIT_MAX, commitHelpers, commitOptions, formPods, guestRuckers, maulDefenseBonus, podOf, podSystem, ruckDefenseBonus, validateSetPlay,
} from './plays.ts';
import { RuleError, canOffload, catchPoint, findPlayer, normalizeOrders } from './rules.ts';
import type { Command, CommandResult, CrossOption, DuelSide, Ease, KickoffStyle, MatchEvent, MatchState, Order, PodOption, RuckDefense } from './types.ts';

interface DuelSpec {
  title: string;
  a: { who: string; stat: string; bonus: number };
  b: { who: string; stat?: string; bonus?: number; fixed?: number };
  /** Wer bei Gleichstand gewinnt */
  tie: 'a' | 'b';
  win: string;
  lose: string;
}

interface DuelResult {
  win: boolean;
  ra: number;
  rb: number;
  ta: number;
  tb: number;
}

type CatchResult = 'clean' | 'secured' | 'knock';

/** Führt einen Befehl aus. Der übergebene Zustand bleibt unverändert. */
export function applyCommand(state: MatchState, cmd: Command): CommandResult {
  const s: MatchState = structuredClone(state);
  const e = new MatchEngine(s);
  e.run(cmd);
  return { state: s, events: e.finish() };
}

const grubTarget = (what: string): boolean => what.includes('Grubber');

const KICKOFF_TEXT: Record<KickoffStyle, string> = {
  splitTop: 'aufgeteilt (Stürmer oben)', splitBottom: 'aufgeteilt (Stürmer unten)', even: 'gleichmäßig verteilt',
};

export class MatchEngine {
  s: MatchState;
  ev: MatchEvent[] = [];
  rng: Rng;
  /** Kontaktbonus aus einem gelungenen Spielzug (gilt für den laufenden Befehl) */
  edge = 0;
  /** Breitenposition der Lücke, die ausgespielte Verteidiger hinterlassen */
  hole: number | null = null;
  /** In dieser Phase am Ruck gebundene Spieler: keine Pods, keine Abwehraktion */
  bound = new Set<string>();
  /** Ballbesitz hat in diesem Befehl gewechselt (für die 22-Regel) */
  newPossession = false;

  constructor(s: MatchState) {
    this.s = s;
    this.rng = new Rng(s.rngState);
  }

  finish(): MatchEvent[] {
    this.s.rngState = this.rng.state;
    return this.ev;
  }

  /* ---------- Befehle ---------- */

  run(cmd: Command): void {
    const f = this.s.flags;
    const c = this.P(this.s.carrier);
    const homeBall = c.team === 'h' && this.s.ball.held === c.id;
    this.edge = f.contact && f.edge ? f.edge : 0;
    if (f.ruckDef && cmd.type !== 'commit' && cmd.type !== 'tactic')
      throw new RuleError(f.ruckDef.kind === 'ruck' ? 'Entscheide zuerst, wie viele Spieler in den Ruck gehen.' : 'Entscheide zuerst, wie viele Stürmer gegen den Maul binden.');
    switch (cmd.type) {
      case 'commit': {
        const rd = f.ruckDef;
        if (!rd) throw new RuleError('Gerade gibt es keinen Ruck oder Maul des Gegners.');
        const max = commitOptions(this.s).length - 1;
        if (!Number.isInteger(cmd.n) || cmd.n < 0 || cmd.n > max) throw new RuleError(`Wähle 0 bis ${max} Spieler.`);
        this.act(() => (rd.kind === 'ruck' ? this.ruckDefense(rd, cmd.n) : this.maulDefense(rd, cmd.n)));
        return;
      }
      case 'tactic': {
        if (!['splitTop', 'splitBottom', 'even'].includes(cmd.kickoff)) throw new RuleError('Unbekannte Kick-off-Aufstellung.');
        this.s.tactics = { ...this.s.tactics, kickoff: cmd.kickoff };
        this.log(`Taktik: Kick-off-Aufstellung ${KICKOFF_TEXT[cmd.kickoff]}.`);
        return;
      }
      case 'kickoff':
        if (this.s.phase !== 0) throw new RuleError('Das Spiel läuft bereits.');
        this.act(() => this.kickoff(true));
        return;
      case 'turn': {
        if (this.s.phase === 0) throw new RuleError('Erst der Kick-off.');
        const ord = new Map(normalizeOrders(this.s, cmd.orders).map(o => [o.player, o] as const));
        const ct = f.contact;
        this.act(() => this.resolve(ord, ct));
        return;
      }
      case 'goal':
        if (!homeBall || f.pen !== c.id) throw new RuleError('Kein Penalty.');
        this.act(() => this.goalKick(c, 'pen'));
        return;
      case 'drop':
        if (!homeBall || f.pen || f.fk || f.contact || dist(c, POSTS) > 45 || c.x >= TRY) throw new RuleError('Drop-Goal ist hier nicht möglich.');
        this.act(() => this.goalKick(c, 'drop'));
        return;
      case 'pscrum':
        if (!homeBall || f.pen !== c.id) throw new RuleError('Kein Penalty.');
        this.act(() => this.scrum(c.x, c.y, 'h', 'Heim wählt Scrum statt Penalty.'));
        return;
      case 'play': {
        if (this.s.phase === 0) throw new RuleError('Erst der Kick-off.');
        const sp = validateSetPlay(this.s, cmd.setPlay);
        const pods = f.pods ?? [];
        this.act(() => {
          if (sp.play === 'loop') this.loopPlay(c, this.P(sp.partner));
          else if (sp.play === 'cross') this.crossPlay(c, this.P(sp.partner), sp.option, sp.to ? this.P(sp.to) : null);
          else this.podPlay(pods[sp.pod].map(id => this.P(id)), sp.option, sp.to ? this.P(sp.to) : null);
        });
        return;
      }
      case 'markset':
        if (!homeBall || f.mark !== c.id || c.x > MARK_LINE) throw new RuleError('Kein Mark möglich.');
        this.freeKickSetup();
        return;
    }
  }

  /** Eine Phase: Sonderlagen zurücksetzen, ausführen, Phase weiterzählen. */
  act(fn: () => void): void {
    const f = this.s.flags;
    const before = this.homeBallX();
    this.newPossession = false;
    this.bound = new Set(f.bound ?? []);
    f.mark = null; f.fk = null; f.pen = null; f.contact = null; f.pods = null; f.edge = 0; f.bound = null; f.ruckDef = null;
    fn();
    // Law 18: Hat Heim den Ball selbst in die eigene 22 (oder Hälfte) gebracht?
    const after = this.homeBallX();
    if (before !== null && after !== null && !this.newPossession) {
      if (before > MARK_LINE && after <= MARK_LINE) f.taken22 = true;
      if (before > HALFWAY && after <= HALFWAY) f.takenHalf = true;
    }
    this.s.phase++;
    this.endPhase();
  }

  /* ---------- Helfer ---------- */

  P(id: string): PlayerState { return findPlayer(this.s, id); }
  /** x des Heim-Ballträgers, wenn Heim den Ball hält, sonst null. */
  homeBallX(): number | null {
    const b = this.s.ball;
    if (!b.held) return null;
    const p = this.P(b.held);
    return p.team === 'h' ? p.x : null;
  }
  team(t: TeamId): PlayerState[] { return this.s.players.filter(p => p.team === t && !p.off); }
  rnd(): number { return this.rng.next(); }
  d6(): number { return this.rng.d6(); }
  log(text: string, tone?: 'ok' | 'bad'): void { this.ev.push({ type: 'log', text, tone, phase: this.s.phase }); }
  banner(text: string): void { this.ev.push({ type: 'banner', text }); }
  wait(ms: number): void { this.ev.push({ type: 'wait', ms }); }
  scoreEv(): void { this.ev.push({ type: 'score', h: this.s.score.h, g: this.s.score.g }); }
  setLanes(): void { for (const p of this.s.players) if (!p.off) p.lane = p.y; }

  /** Spieler (und optional den Ball) gleichzeitig bewegen. Zielpositionen werden vorher berechnet. */
  anim(ms: number, moves: [PlayerState, Vec][], ball?: { to: Vec; h: number }, ease?: Ease): void {
    if (ball) this.loose();
    const mv = moves.map(([p, t]) => { p.x = t.x; p.y = t.y; return { id: p.id, x: t.x, y: t.y }; });
    if (ball) { this.s.ball.x = ball.to.x; this.s.ball.y = ball.to.y; }
    this.ev.push({ type: 'anim', ms, moves: mv, ball: ball ? { x: ball.to.x, y: ball.to.y, h: ball.h } : undefined, ease });
  }

  formationMoves(f: Formation, except?: PlayerState): [PlayerState, Vec][] {
    return this.s.players.filter(p => p !== except && f[p.id]).map(p => [p, f[p.id]] as [PlayerState, Vec]);
  }

  hold(id: string): void {
    const p = this.P(id);
    this.s.ball.held = id;
    this.s.ball.x = p.x + 0.9;
    this.s.ball.y = p.y - 0.9;
    this.ev.push({ type: 'hold', id });
  }

  loose(): void {
    const b = this.s.ball;
    if (!b.held) return;
    const h = this.P(b.held);
    b.x = h.x + 0.9; b.y = h.y - 0.9; b.held = null;
    this.ev.push({ type: 'hold', id: null, x: b.x, y: b.y });
  }

  duel(o: DuelSpec): DuelResult {
    const fx = o.b.fixed ?? 0;
    const ra = this.d6(), rb = fx ? 0 : this.d6();
    const ta = ra + o.a.bonus, tb = fx || rb + (o.b.bonus ?? 0);
    const win = o.tie === 'a' ? ta >= tb : ta > tb;
    const a: DuelSide = { who: o.a.who, stat: o.a.stat, bonus: o.a.bonus, roll: ra, total: ta };
    const b: DuelSide = fx ? { who: o.b.who, fixed: fx, total: fx } : { who: o.b.who, stat: o.b.stat, bonus: o.b.bonus, roll: rb, total: tb };
    this.ev.push({ type: 'duel', title: o.title, a, b, win, text: win ? o.win : o.lose });
    return { win, ra, rb, ta, tb };
  }

  /* ---------- Phasenende: Vorteil und Strafbank ---------- */

  endPhase(): void {
    const f = this.s.flags;
    if (f.adv && --f.adv.n <= 0) { f.adv = null; this.log('Vorteil vorbei.'); }
    for (const p of this.s.players) {
      if (p.off && --p.off === 0) {
        const b = this.s.ball.held ? this.P(this.s.ball.held) : this.s.ball;
        p.x = clamp(b.x + 12, 1, 115); p.y = clamp(p.lane || 35, 2, 68);
        this.ev.push({ type: 'off', id: p.id, off: 0, x: p.x, y: p.y });
        this.log(`Gast Nr. ${p.n} ${p.name} kehrt nach der Gelben Karte zurück.`);
      }
    }
  }

  /* ---------- Phasen und Standardsituationen ---------- */

  /** Neue Phase nach gewonnenem Ruck. */
  reform(bx: number, by: number, bound: string[] = []): void {
    const active = podSystem(this.s).active;
    const pods = active ? formPods(this.s.players, bound) : [];
    const f = active ? podRuckFormation(bx, by, pods, bound) : ruckFormation(bx, by, bound);
    this.hold('h9');
    this.s.carrier = 'h9';
    this.anim(900, this.formationMoves(f));
    this.setLanes();
    this.s.flags.bound = bound.length ? bound : null;
    if (active) {
      this.s.flags.pods = pods;
      const tied = bound.filter(id => id[0] === 'h' && Number(id.slice(1)) <= 8).map(id => id.slice(1));
      if (pods.length) this.log(`Die freien Stürmer formieren sich in Pods (${pods.map(g => g.map(id => id.slice(1)).join('-')).join(' und ')}).${tied.length ? ` Am Ruck gebunden: Nr. ${tied.join(', ')}.` : ''}`);
      else this.log('Zu viele Stürmer sind am Ruck gebunden: kein Pod möglich.');
    }
  }

  kickoff(instant: boolean): void {
    // Der Gast wählt seine Kick-off-Aufstellung: meist aufgeteilt (Stürmer auf eine Seite), sonst gleichmäßig
    const r = this.rnd(), style: KickoffStyle = r < 0.35 ? 'splitTop' : r < 0.7 ? 'splitBottom' : 'even';
    const f = kickoffFormation(style), k = this.P('g10');
    if (instant) {
      for (const p of this.s.players) { p.x = f[p.id].x; p.y = f[p.id].y; }
      this.ev.push({ type: 'anim', ms: 0, moves: this.s.players.map(p => ({ id: p.id, x: p.x, y: p.y })) });
    } else this.anim(1000, this.formationMoves(f), { to: { x: f.g10.x + 0.9, y: f.g10.y - 0.9 }, h: 0 });
    this.setLanes();
    this.hold(k.id);
    this.s.carrier = k.id;
    this.banner('KICK-OFF');
    this.log(`Kick-off durch ${this.s.teamNames.g}, Aufstellung ${KICKOFF_TEXT[style]}. Heim fängt mit 2er-Pods im Sturm. ${windText(this.s.wind)}`);
    this.wait(800);
    const aim = kickoffAim(style);
    const T = { x: HALFWAY - 22 - this.rnd() * 14, y: aim ?? 35 + (this.rnd() - 0.5) * 40 };
    const wd = windDrift(this.s.wind, k, T), sc = (6 - this.d6()) * 1.5, a = this.rnd() * Math.PI * 2;
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 1, 119), y: T.y + wd.y + Math.sin(a) * sc };
    const out = L.y < 0 || L.y > H, short = L.x > HALFWAY - 10;
    const c = nearest(this.team('h'), inField(L));
    const moves: [PlayerState, Vec][] = this.team('g').filter(g => g !== k).map(g => [g, inField(stepToward(g, L, g.spd * 1.4))]);
    if (!out && !short) moves.push([c, inField(L)]);
    this.anim(1500, moves, { to: { x: L.x, y: clamp(L.y, -1.5, H + 1.5) }, h: 2 });
    this.setLanes();
    if (short) return this.scrum(HALFWAY, 35, 'h', 'Der Kick-off erreicht die 10-m-Linie nicht.');
    if (out) return this.scrum(HALFWAY, 35, 'h', 'Der Kick-off geht direkt ins Aus.');
    const res = this.catchBall(c, L);
    if (res === 'knock') return this.scrum(L.x, L.y, 'g', `Nr. ${c.n} lässt den Kick-off fallen (Knock-on).`);
    this.s.carrier = c.id;
    this.homeGains();
    const pr = this.team('g').filter(g => dist(g, c) <= 3).sort((x, y) => dist(x, c) - dist(y, c))[0];
    if (pr) {
      this.s.flags.contact = { carrier: c.id, def: pr.id };
      this.log(`Nr. ${c.n} ${c.name} fängt den Kick-off, Nr. ${pr.n} ist sofort da. Kontakt: deine Entscheidung!`);
    } else this.log(`Nr. ${c.n} ${c.name} fängt den Kick-off. Deine Entscheidung!`);
  }

  /** Hohes Tackling (Law 9/14): natürliche 1 des Verteidigers, dann prüft der Schiedsrichter. */
  tackleFoul(r: DuelResult, d: PlayerState, c: PlayerState): 'pen' | 'adv' | null {
    if (r.rb !== 1 || this.rnd() >= HIGH_TACKLE_CHANCE) return null;
    this.log(`Hohes Tackling von Nr. ${d.n} ${d.name}!`, 'bad');
    if (this.rnd() < YELLOW_CHANCE) {
      d.off = YELLOW_PHASES;
      this.ev.push({ type: 'off', id: d.id, off: YELLOW_PHASES });
      this.banner('GELBE KARTE');
      this.log(`Gelbe Karte für Nr. ${d.n} ${d.name}: ${YELLOW_PHASES} Phasen vom Feld.`, 'bad');
      this.wait(900);
    }
    if (!r.win) return 'pen';
    this.s.flags.adv = { x: c.x, y: c.y, n: 3 };
    this.banner('VORTEIL');
    this.log('Vorteil Heim: Es wird weitergespielt.', 'ok');
    return 'adv';
  }

  penaltyHome(x: number, y: number): void {
    this.s.flags.adv = null;
    x = clamp(x, 15, 105); y = clamp(y, 5, 65);
    this.banner('PENALTY');
    this.log(`Penalty für ${this.s.teamNames.h} bei ${Math.round(x)} m.`, 'ok');
    const k = nearest(this.team('h'), { x, y });
    this.anim(600, [[k, { x, y }]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.homeGains();
    this.anim(1000, this.formationMoves(freeKickFormation(k, this.team('h')), k));
    this.setLanes();
    this.s.flags.pen = k.id;
    this.log('Gast geht 10 m zurück. Wähle: Seitenlinie, Tor, Antippen oder Scrum.');
  }

  penaltyAway(x: number, y: number): void {
    this.s.flags.adv = null;
    this.banner('PENALTY GAST');
    const k = this.P('g10');
    if (x <= 45 && !k.off) {
      const d = dist({ x, y }, OWN_POSTS), diff = 2 + Math.floor(d / 10) + Math.floor(Math.abs(y - 35) / 12);
      this.log(`Penalty für ${this.s.teamNames.g} bei ${Math.round(x)} m: Kick aufs Tor.`, 'bad');
      this.anim(600, [[k, { x, y }]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
      this.hold(k.id);
      const roll = this.d6(), tot = roll + k.kck, ok = tot >= diff;
      this.log(`Gast-Kicker: W6 ${roll} + Kicken ${k.kck} = ${tot} gegen Mindestwert ${diff}.`);
      this.anim(700 + d * 15, [], { to: { x: 9, y: ok ? 35 : 41 }, h: 2 });
      if (ok) {
        this.s.score.g += 3; this.scoreEv();
        this.log('Penalty des Gasts sitzt: +3 für Gast.', 'bad');
        this.wait(700);
        return this.homeKickoff();
      }
      this.log('Gast verfehlt, der Ball ist im Malfeld tot: 22-m-Drop-out für Heim.');
      return this.dropOut('h');
    }
    this.log(`Penalty für ${this.s.teamNames.g} bei ${Math.round(x)} m: Kick to Touch.`, 'bad');
    return this.lineout(Math.max(x - 25, 15), y < 35 ? 0 : H, 'g');
  }

  /** Straftritt aufs Tor oder Drop-Goal: Mindestwert nach Entfernung, Winkel und Wind. */
  goalKick(c: PlayerState, kind: 'pen' | 'drop'): void {
    let k = c;
    if (kind === 'pen') {
      k = this.P('h10');
      if (k !== c) {
        this.anim(500, [[k, { x: c.x - 0.5, y: c.y }], [c, inField({ x: c.x - 3, y: c.y + 3 })]]);
        this.hold(k.id);
      }
    }
    const gw = goalWind(this.s.wind, k), d = dist(k, POSTS), side = Math.abs(k.y - 35);
    const diff = 2 + Math.floor(d / 10) + Math.floor(side / 12) + (kind === 'drop' ? 1 : 0) + gw.pen;
    const r = this.duel({
      title: kind === 'pen' ? 'Penalty aufs Tor' : 'Drop-Goal',
      a: { who: `Nr. ${k.n} ${k.name}`, stat: 'Kicken', bonus: k.kck },
      b: { who: `${Math.round(d)} m bis zum Tor${gw.pen ? `, Wind +${gw.pen}` : ''}`, fixed: diff },
      tie: 'a', win: 'Zwischen den Stangen! +3', lose: 'Vorbei!',
    });
    const miss = (gw.wd.y >= 0 ? 1 : -1) * (4 + this.rnd() * 3);
    this.anim(700 + d * 15, [], { to: { x: TRY + 1.5, y: 35 + (r.win ? clamp(gw.wd.y * 0.3, -2, 2) : miss) }, h: 2 });
    const name = kind === 'pen' ? 'Penalty' : 'Drop-Goal';
    if (r.win) {
      this.s.score.h += 3; this.scoreEv();
      this.banner(kind === 'pen' ? '+3 PENALTY' : '+3 DROP-GOAL');
      this.log(`${name} von Nr. ${k.n} ${k.name} sitzt. +3`, 'ok');
      this.wait(900);
      return this.kickoff(false);
    }
    this.log(`${name} verfehlt.`, 'bad');
    this.log('Der Ball ist im Malfeld tot: 22-m-Drop-out für Gast (Law 21).');
    return this.dropOut('g');
  }

  /** Gedränge (Law 19): Einwurf für das nicht schuldige Team. */
  scrum(x: number, y: number, feed: TeamId, why: string): void {
    const f = this.s.flags;
    if (feed === 'g' && f.adv) {
      const a = f.adv; f.adv = null;
      this.log(`${why} Kein Vorteil entstanden: zurück zum Penalty.`, 'ok');
      return this.penaltyHome(a.x, a.y);
    }
    x = clamp(x, 15, 105); y = clamp(y, 5, 65);
    this.banner('SCRUM');
    this.log(`${why} Scrum bei ${Math.round(x)} m, Einwurf ${this.s.teamNames[feed]}.`);
    const fm = scrumFormation(x, y, feed), fe = feed + '9';
    this.anim(900, this.formationMoves(fm), { to: { x: fm[fe].x + 0.9, y: fm[fe].y - 0.9 }, h: 0 });
    this.hold(fe);
    this.setLanes();
    this.wait(300);
    // Packungskraft plus Gewichtsvorteil der schwereren Packung
    const kg = { h: packWeight(this.team('h')), g: packWeight(this.team('g')) };
    this.log(`Gewicht der Packungen: Heim ${kg.h} kg, Gast ${kg.g} kg.`);
    const pack = (t: TeamId) => Math.floor(this.team(t).filter(p => p.n <= 8).reduce((a, p) => a + p.str, 0) / 4) + weightEdge(kg[t], kg[t === 'h' ? 'g' : 'h']);
    let r: DuelResult = this.scrumDuel(feed, pack);
    if (r.ra === 1 && r.rb === 1) {
      this.log('Das Scrum bricht zusammen: Neuaufbau, gleicher Einwurf.');
      r = this.scrumDuel(feed, pack);
    }
    const dir = r.win ? 1 : -1;
    this.anim(450, this.s.players.filter(p => p.n <= 8 && !p.off).map(p => [p, { x: p.x + dir * 1.2, y: p.y }] as [PlayerState, Vec]));
    const m = r.ta - r.tb;
    if (m >= 4) { this.log('Die Heim-Packung dominiert: Penalty für Heim!', 'ok'); return this.penaltyHome(x, y); }
    if (m <= -4) { this.log('Die Gast-Packung dominiert: Penalty für Gast.', 'bad'); return this.penaltyAway(x, y); }
    const w9 = this.P(r.win ? 'h9' : 'g9');
    if (this.s.ball.held !== w9.id) {
      this.anim(350, [], { to: { x: w9.x + 0.9, y: w9.y - 0.9 }, h: 0.1 });
      this.hold(w9.id);
    }
    if (r.win) {
      this.s.carrier = 'h9';
      this.homeGains();
      this.log(feed === 'h' ? 'Heim sichert das eigene Scrum. Deine Entscheidung!' : 'Heim erobert den Ball im Scrum!', 'ok');
      return;
    }
    return this.turnover(w9.x, w9.y, feed === 'g' ? 'Gast sichert das eigene Scrum.' : 'Gast erobert den Ball im Scrum!', feed === 'h');
  }

  scrumDuel(feed: TeamId, pack: (t: TeamId) => number): DuelResult {
    return this.duel({
      title: 'Scrum',
      a: { who: 'Heim-Packung', stat: feed === 'h' ? 'Kraft+Gewicht+Einwurf' : 'Kraft+Gewicht', bonus: pack('h') + (feed === 'h' ? 1 : 0) },
      b: { who: 'Gast-Packung', stat: feed === 'g' ? 'Kraft+Gewicht+Einwurf' : 'Kraft+Gewicht', bonus: pack('g') + (feed === 'g' ? 1 : 0) },
      tie: feed === 'h' ? 'a' : 'b', win: 'Heim gewinnt das Scrum!', lose: 'Gast gewinnt das Scrum!',
    });
  }

  /** Ruck (Law 15): Unterstützer im Umkreis von 5 m zählen, dazu Disziplin-Proben beider Teams. */
  ruck(c: PlayerState, extra = 0, hb = 0): void {
    // Law 18: Nach einem Tackling oder Ruck in der eigenen 22 (Hälfte) zählt der Raumgewinn wieder
    if (c.x <= MARK_LINE) this.s.flags.taken22 = false;
    if (c.x <= HALFWAY) this.s.flags.takenHalf = false;
    const fh = this.rnd() < RUCK_FOUL_CHANCE, fg = this.rnd() < RUCK_FOUL_CHANCE;
    if (fg && !fh) { this.log(`${this.s.teamNames.g}: Hände im Ruck!`, 'ok'); return this.penaltyHome(c.x, c.y); }
    if (fh && !fg) { this.log(`${this.s.teamNames.h}: Abseits am Ruck!`, 'bad'); return this.penaltyAway(c.x, c.y); }
    // Pod-System: Pod-Partner sind eingespielt und zählen bis 9 m als Unterstützer
    const pod = podSystem(this.s).active ? podOf(c.id) : null;
    const sup = this.team('h').filter(p => p !== c && (dist(p, c) <= 5 || (!!pod?.includes(p.id) && dist(p, c) <= 9))).sort((a, b) => dist(a, c) - dist(b, c)).slice(0, 3);
    const podHelp = !!pod && sup.some(p => pod.includes(p.id) && dist(p, c) > 5);
    if (podHelp) this.log('Pod-Unterstützung: Die Pod-Partner sind sofort am Ruck.', 'ok');
    // Gast: der Tackler liegt am Ruck; die KI wägt ab, wie viele Spieler sie zusätzlich hineinschickt
    const near = this.team('g').filter(p => dist(p, c) <= 6).sort((a, b) => dist(a, c) - dist(b, c));
    const tk = near[0] && dist(near[0], c) <= 5 ? near[0] : null;
    const want = c.x >= OPP_22 ? 2 : c.x >= HALFWAY ? (this.rnd() < 0.5 ? 1 : 2) : this.rnd() < 0.4 ? 0 : 1;
    const gk = tk ? Math.min(want + (sup.length <= 1 ? 1 : 0), 2, near.length - 1) : 0;
    const gBound = tk ? near.slice(0, 1 + gk) : [];
    if (gk) this.log(`${this.s.teamNames.g} schickt ${gk} Spieler zusätzlich in den Ruck.`);
    const bound = [c, ...sup, ...gBound].map(p => p.id);
    const hs = sup.length + hb;
    const gs = gBound.length + extra;
    const r = this.duel({
      title: 'Ruck',
      a: { who: hb ? 'Heim-Unterstützer (+1 Ballpräsentation)' : 'Heim-Unterstützer', stat: 'Bonus', bonus: hs },
      b: { who: extra ? 'Gast-Verteidiger (+1 Gleichgewicht)' : 'Gast-Verteidiger', stat: 'Bonus', bonus: gs },
      tie: 'a', win: 'Ball gesichert, neue Phase.', lose: 'Ballgewinn für Gast!',
    });
    if (r.win) { this.log(`Ruck gewonnen (${sup.length} Unterstützer). Heim baut neu auf.`, 'ok'); return this.reform(c.x, c.y, bound); }
    this.bound = new Set(bound);
    return this.turnover(c.x, c.y, 'Ruck verloren.');
  }

  freeKickSetup(): void {
    const c = this.P(this.s.carrier);
    this.s.flags.mark = null;
    this.banner('FREE KICK');
    this.log(`Mark! Free Kick für Nr. ${c.n} ${c.name}. Neue Aufstellung: Der Gast geht 10 m zurück und deckt den Raum tief ab.`, 'ok');
    this.anim(1000, this.formationMoves(freeKickFormation(c, this.team('h')), c));
    this.setLanes();
    this.s.flags.fk = c.id;
  }

  lineout(x: number, edgeY: number, thr: TeamId): void {
    x = clamp(x, 15, 105);
    const e = edgeY <= 0 ? 0 : H, s = edgeY <= 0 ? 1 : -1, Y = (d: number) => e + s * d;
    this.banner('LINEOUT');
    this.log(`Lineout bei ${Math.round(x)} m, Einwurf ${this.s.teamNames[thr]}.`);
    const f = lineoutFormation(x, edgeY, thr), thrower = this.P(thr + '2');
    this.anim(900, this.formationMoves(f), { to: { x: f[thrower.id].x + 0.9, y: f[thrower.id].y - 0.9 }, h: 0 });
    this.hold(thrower.id);
    this.setLanes();
    this.wait(300);
    const best = (t: TeamId) => {
      // Springer: Lock, Flanker oder Number 8 mit dem besten Wert aus Fangen und Größe
      const js = ['4', '5', '6', '8'].map(n => this.P(t + n)).filter(p => !p.off);
      const v = (p: PlayerState) => p.fng + jumpBonus(p);
      return js.length ? js.reduce((a, b) => (v(b) > v(a) ? b : a)) : this.P(t + '7');
    };
    const jh = best('h'), jg = best('g'), jy = Y(8);
    this.anim(300, [[jh, { x: x - 0.6, y: jy }], [jg, { x: x + 0.6, y: jy }]]);
    this.anim(600, [], { to: { x, y: jy - 0.5 }, h: 0.9 });
    const r = this.duel({
      title: 'Lineout',
      a: { who: `Heim: ${thr === 'h' ? 'Einwurf Nr. 2 + ' : ''}Springer Nr. ${jh.n} (${jh.ht} cm)`, stat: thr === 'h' ? 'Wurf+Fangen+Größe' : 'Fangen+Größe', bonus: (thr === 'h' ? this.P('h2').pas : 0) + jh.fng + jumpBonus(jh) },
      b: { who: `Gast: ${thr === 'g' ? 'Einwurf Nr. 2 + ' : ''}Springer Nr. ${jg.n} (${jg.ht} cm)`, stat: thr === 'g' ? 'Wurf+Fangen+Größe' : 'Fangen+Größe', bonus: (thr === 'g' ? this.P('g2').pas : 0) + jg.fng + jumpBonus(jg) },
      tie: thr === 'h' ? 'a' : 'b', win: 'Heim gewinnt die Lineout!', lose: 'Gast gewinnt die Lineout!',
    });
    const w9 = this.P(r.win ? 'h9' : 'g9');
    this.anim(400, [], { to: { x: w9.x + 0.9, y: w9.y - 0.9 }, h: 0.2 });
    this.hold(w9.id);
    if (r.win) {
      this.s.carrier = 'h9';
      this.homeGains();
      this.log(thr === 'h' ? 'Heim sichert die eigene Lineout. Deine Entscheidung!' : 'Heim klaut die gegnerische Lineout!', 'ok');
      return;
    }
    // Driving Maul (Law 16): in Reichweite der Heim-Mallinie bindet der Gast gern seine Packung um den Springer
    if (x <= 45 && !this.s.flags.adv && this.rnd() < 0.55) return this.aiMaul(jg, thr === 'h');
    return this.turnover(w9.x, w9.y, thr === 'g' ? 'Gast gewinnt die eigene Lineout.' : 'Gast klaut die Heim-Lineout!', thr === 'h');
  }

  /* ---------- Laufen, Abwehr, Kontakt ---------- */

  /**
   * Abwehr nach echter Laufzeit: Ein Verteidiger stellt den Ballträger nur, wenn er einen Punkt
   * des Laufwegs (mit Reaktionszeit) früher erreicht als der Ballträger. 1 Phase = 1 Zeiteinheit.
   */
  defend(s: Vec, e: Vec, cspd: number, skip?: (g: PlayerState) => boolean, dt: TeamId = 'g') {
    const len = dist(s, e), T = len > 0.01 ? Math.min(1, len / cspd) : 0;
    // dir: Richtung, in der die Verteidiger ihre eigene Mallinie haben (Gast rechts, Heim links)
    const dir = dt === 'g' ? 1 : -1;
    let tk: { def: PlayerState; tc: number; pt: Vec } | null = null;
    for (const g of this.team(dt)) {
      if ((skip && skip(g)) || this.bound.has(g.id)) continue;
      let hit: { def: PlayerState; tc: number; pt: Vec } | null = null;
      for (let i = 0; i <= 24 && !hit; i++) {
        const f = i / 24, pt = { x: s.x + (e.x - s.x) * f, y: s.y + (e.y - s.y) * f }, tc = T * f;
        const need = REACT + Math.max(0, dist(g, pt) - ARM) / g.spd;
        if (need <= tc) hit = { def: g, tc, pt };
      }
      // Nach seinem Lauf steht der Ballträger am Ziel bis zum Ende der Phase
      if (!hit) {
        const need = REACT + Math.max(0, dist(g, e) - ARM) / g.spd;
        if (need <= 1) hit = { def: g, tc: Math.max(need, T), pt: { x: e.x, y: e.y } };
      }
      if (hit && (!tk || hit.tc < tk.tc)) tk = hit;
    }
    const E = tk ? Math.max(0.2, tk.tc) : 1, stop = tk ? tk.pt : e, plans = new Map<string, Vec>();
    const chasers = this.team(dt).filter(g => (!tk || g !== tk.def) && !this.bound.has(g.id)).sort((a, b) => dist(a, stop) - dist(b, stop)).slice(0, 2);
    for (const g of this.team(dt)) {
      let t: Vec;
      if (this.bound.has(g.id)) { plans.set(g.id, { x: g.x, y: g.y }); continue; }
      if (tk && g === tk.def) { const d = dist(g, stop) || 1; t = { x: stop.x + ((g.x - stop.x) / d) * ARM, y: stop.y + ((g.y - stop.y) / d) * ARM }; }
      else if (chasers.includes(g)) { const d = dist(g, stop); t = d > 2.5 ? stepToward(g, stop, Math.min(g.spd * E, d - 2.5)) : { x: g.x, y: g.y }; }
      else if (g.n === 15) t = stepToward(g, { x: clamp(e.x + 20 * dir, 4, 116), y: (35 + e.y) / 2 }, g.spd * E);
      else t = stepToward(g, { x: clamp(e.x + 6 * dir, 7, 113), y: g.lane * 0.7 + e.y * 0.3 }, g.spd * E);
      plans.set(g.id, inField(t));
    }
    return { plans, tk, E, stop };
  }

  /** Bewegungen der eigenen Spieler für den Zeitanteil E der Phase; Stürmer ohne Befehl unterstützen. */
  homeMoves(ord: Map<string, Order>, c: PlayerState, to: Vec, E: number): [PlayerState, Vec][] {
    const mv: [PlayerState, Vec][] = [];
    for (const [id, o] of ord) {
      const p = this.P(id);
      if (o.type === 'run' && p !== c && !p.off) mv.push([p, inField(stepToward(p, o, p.spd * E))]);
    }
    // Pod-System: Partner aus dem Pod des Ballträgers sind schneller zur Unterstützung da
    const pod = podSystem(this.s).active ? podOf(c.id) : null;
    for (const p of this.team('h')) {
      const boost = pod?.includes(p.id) ? 2 : 0;
      if (p.n <= 8 && p !== c && !ord.has(p.id) && dist(p, to) > 3) mv.push([p, inField(stepToward(p, { x: to.x - 2.5, y: to.y + (p.n % 2 ? -2.5 : 2.5) }, (p.spd + boost) * E))]);
    }
    return mv;
  }

  resolve(ord: Map<string, Order>, ct: { carrier: string; def: string } | null): void {
    let c = this.P(this.s.carrier);
    const co = ord.get(c.id);
    if (co?.type === 'kick') return this.doKick(c, co);
    if (ct && ct.carrier === c.id && co?.type !== 'pass') {
      return this.contact(c, this.P(ct.def), co?.type === 'contact' ? co : { player: c.id, type: 'contact', how: 'power' }, ord, false);
    }
    if (co?.type === 'pass') {
      const r = this.P(co.to), ro0 = ord.get(r.id), inRun = !!ro0 && (ro0.type === 'run' || ro0.type === 'step');
      const cp = inRun && ro0 && 'x' in ro0 ? catchPoint(c, r, ro0) : { x: r.x, y: r.y };
      const dd = dist(c, cp), near = this.team('g').some(g => dist(g, cp) < 6) || !!ct;
      const res = this.duel({
        title: inRun ? 'Pass in den Lauf' : 'Pass',
        a: { who: `Nr. ${c.n} → Nr. ${r.n}`, stat: 'Passen+Ballsich.', bonus: c.pas + r.bsi },
        b: { who: near ? 'Gegnerdruck' : 'Passschwierigkeit', stat: inRun ? 'Distanz/Druck/Lauf' : 'Distanz/Druck', bonus: 2 + Math.floor(dd / 7) + (near ? 1 : 0) + (inRun ? 1 : 0) },
        tie: 'a', win: 'Pass kommt an!', lose: 'Fallen gelassen: Knock-on!',
      });
      this.anim(300 + dd * 22, inRun ? [[r, cp]] : [], { to: { x: cp.x + 0.9, y: cp.y - 0.9 }, h: 0.12 }, inRun ? 'lin' : undefined);
      if (!res.win) { this.log(`Pass von Nr. ${c.n} auf Nr. ${r.n} misslingt.`, 'bad'); return this.scrum(r.x, r.y, 'g', 'Knock-on.'); }
      this.hold(r.id);
      this.s.carrier = r.id;
      this.log(`Nr. ${c.n} passt ${Math.round(dd)} m ${inRun ? 'in den Lauf von' : 'auf'} Nr. ${r.n}.`, 'ok');
      c = r;
    }
    const ro = ord.get(c.id), isStep = ro?.type === 'step';
    const start = { x: c.x, y: c.y }, near0 = this.within3(c);
    const end = ro && (ro.type === 'run' || ro.type === 'step') ? { x: ro.x, y: ro.y } : { ...start };
    const { plans, tk, E, stop } = this.defend(start, end, c.spd), ms = Math.max(350, 1000 * E);
    const moves = this.homeMoves(ord, c, stop, E);
    for (const g of this.team('g')) moves.push([g, plans.get(g.id)!]);
    moves.push([c, { x: stop.x, y: stop.y }]);
    this.anim(ms, moves);
    if (c.x >= TRY) return this.tryScored(c);
    if (!tk) {
      if (dist(start, end) <= 0.5) return;
      this.log(`Nr. ${c.n} läuft durch: ${Math.round(dist(start, end))} m ohne Gegnerkontakt.`, 'ok');
      return this.autoRun(c, { x: end.x - start.x, y: end.y - start.y }, new Set(), near0);
    }
    const d = tk.def;
    if (isStep) return this.contact(c, d, { player: c.id, type: 'contact', how: 'step' }, ord, true);
    this.s.flags.contact = { carrier: c.id, def: d.id };
    this.log(`Nr. ${d.n} ${d.name} stellt Nr. ${c.n} nach ${Math.round(dist(start, stop))} m. Kontakt: deine Entscheidung!`);
  }

  /** Kontaktsituation: Der Manager hat entschieden, was der Ballträger tut. */
  contact(c: PlayerState, d: PlayerState, co: Extract<Order, { type: 'contact' }>, ord: Map<string, Order>, now: boolean): void {
    if (!now) {
      const E = 0.5, mv = this.homeMoves(ord, c, c, E);
      this.team('g').filter(g => g !== d).sort((a, b) => dist(a, c) - dist(b, c)).forEach((g, i) => {
        const dd = dist(g, c);
        const t = i < 2
          ? (dd > 2.5 ? stepToward(g, c, Math.min(g.spd * E, dd - 2.5)) : { x: g.x, y: g.y })
          : stepToward(g, { x: Math.min(c.x + 6, 113), y: g.lane * 0.7 + c.y * 0.3 }, g.spd * E);
        mv.push([g, inField(t)]);
      });
      this.anim(500, mv);
    }
    switch (co.how) {
      case 'ground':
        this.log(`Nr. ${c.n} geht kontrolliert zu Boden und präsentiert den Ball.`);
        return this.ruck(c, 0, 1);
      case 'offload': {
        const r = co.to ? this.P(co.to) : null;
        if (!r || r.off || !canOffload(c, r)) { this.log(`Offload nicht mehr möglich, Nr. ${c.n} geht zu Boden.`); return this.ruck(c); }
        const res = this.duel({
          title: 'Offload',
          a: { who: `Nr. ${c.n} → Nr. ${r.n}`, stat: this.edge ? 'Passen+Ballsich.+Spielzug' : 'Passen+Ballsich.', bonus: c.pas + r.bsi + this.edge },
          b: { who: `Nr. ${d.n} ${d.name}`, stat: 'Tackletechnik+1', bonus: d.tck + 1 },
          tie: 'b', win: 'Offload kommt an!', lose: 'Ball geht verloren: Knock-on!',
        });
        this.anim(300, [], { to: { x: r.x + 0.9, y: r.y - 0.9 }, h: 0.05 });
        if (!res.win) return this.scrum(r.x, r.y, 'g', 'Offload misslingt.');
        this.hold(r.id);
        this.s.carrier = r.id;
        this.log(`Nr. ${c.n} wird getackelt, legt aber auf Nr. ${r.n} ab!`, 'ok');
        return this.breakRun(r, new Set([d.id]));
      }
      case 'step': {
        const r = this.duel({
          title: 'Side-Step',
          a: { who: `Nr. ${c.n} ${c.name}`, stat: this.edge ? 'Side-Step+Spielzug' : 'Side-Step', bonus: c.sst + this.edge },
          b: { who: `Nr. ${d.n} ${d.name}`, stat: 'Tackletechnik', bonus: d.tck },
          tie: 'b', win: 'Side-Step! Verteidiger ausgespielt.', lose: 'Erwischt, aus dem Gleichgewicht.',
        });
        if (this.tackleFoul(r, d, c) === 'pen') return this.penaltyHome(c.x, c.y);
        if (!r.win) { this.log(`Side-Step von Nr. ${c.n} misslingt, Nr. ${d.n} ${d.name} bringt ihn zu Boden.`, 'bad'); return this.ruck(c, 1); }
        const sy = d.y > c.y ? -1 : 1;
        this.log(`Nr. ${c.n} lässt Nr. ${d.n} mit einem Side-Step stehen!`, 'ok');
        this.anim(400, [[d, inField({ x: d.x, y: d.y - sy * 2 })], [c, inField({ x: c.x + 2, y: c.y + sy * 2 })]]);
        return this.breakRun(c, new Set([d.id]));
      }
      case 'power': {
        const r = this.duel({
          title: 'Tackling',
          a: { who: `Nr. ${c.n} ${c.name}`, stat: this.edge ? 'Kraft+Spielzug' : 'Kraft', bonus: c.str + this.edge },
          b: { who: `Nr. ${d.n} ${d.name}`, stat: 'Tackletechnik+Kraft', bonus: d.tck + d.str },
          tie: 'b', win: 'Durchbruch!', lose: 'Sauber getackelt.',
        });
        if (this.tackleFoul(r, d, c) === 'pen') return this.penaltyHome(c.x, c.y);
        if (!r.win) { this.log(`Nr. ${d.n} ${d.name} stoppt Nr. ${c.n}.`); return this.ruck(c); }
        this.log(`Nr. ${c.n} bricht durch das Tackling von Nr. ${d.n}!`, 'ok');
        this.anim(400, [[c, inField({ x: c.x + 2, y: c.y })]]);
        return this.breakRun(c, new Set([d.id]));
      }
    }
  }

  /** Nach einem Durchbruch läuft der Ballträger selbstständig weiter, bis ihn ein Verteidiger wirklich erreicht. */
  breakRun(c: PlayerState, beaten: Set<string>): void {
    return this.autoRun(c, { x: 1, y: 0 }, beaten, this.within3(c));
  }

  /** Gast-Spieler im Umkreis von 3 m um den Ballträger. */
  within3(c: Vec): Set<string> {
    return new Set(this.team('g').filter(g => dist(g, c) <= 3).map(g => g.id));
  }

  /**
   * Weiterlaufen mit Ball: Solange kein Gegner neu in den Umkreis von 3 m kommt und niemand tackelt,
   * läuft der Ballträger automatisch in Richtung seines Laufs weiter (nur bei Läufen nach vorn).
   * Kommt ein Gegner neu auf 3 m heran, entscheidet der Manager wieder.
   */
  autoRun(c: PlayerState, head: Vec, beaten: Set<string>, near: Set<string>): void {
    const n = Math.hypot(head.x, head.y) || 1;
    let hx = head.x / n, hy = head.y / n;
    // Nur Läufe nach vorn werden fortgesetzt; wer quer oder zurück läuft (z. B. um zu kicken), bleibt stehen
    if (hx <= 0.2) { this.log(`Nr. ${c.n} hat seinen Laufweg beendet. Deine Entscheidung!`); return; }
    // Wer schon beim Losrennen nah dran war, löst keine neue Entscheidung aus
    let inside = new Set([...near, ...this.within3(c)]);
    for (let i = 0; i < 12; i++) {
      if (c.x >= TRY) return this.tryScored(c);
      // An der Seitenlinie geradeaus weiter
      if ((c.y < 3 && hy < 0) || (c.y > H - 3 && hy > 0)) { hx = 1; hy = 0; }
      const s = { x: c.x, y: c.y }, e = inField({ x: Math.min(c.x + hx * c.spd, 116), y: c.y + hy * c.spd });
      const { plans, tk, E, stop } = this.defend(s, e, c.spd, g => beaten.has(g.id));
      const mv: [PlayerState, Vec][] = [[c, stop]];
      for (const g of this.team('g')) mv.push([g, beaten.has(g.id) ? inField(stepToward(g, stop, g.spd * E * 0.5)) : plans.get(g.id)!]);
      for (const p of this.team('h')) {
        if (p === c) continue;
        // Stürmer unterstützen, die Backs folgen mit Tiefe
        if (p.n <= 8 && dist(p, stop) > 3) mv.push([p, inField(stepToward(p, { x: stop.x - 2.5, y: stop.y + (p.n % 2 ? -2.5 : 2.5) }, p.spd * E))]);
        else if (p.n > 8 && p.x < stop.x - 6) mv.push([p, inField(stepToward(p, { x: stop.x - 6, y: p.y }, p.spd * E * 0.8))]);
      }
      this.anim(Math.max(350, 800 * E), mv);
      if (c.x >= TRY) return this.tryScored(c);
      if (tk) {
        this.s.flags.contact = { carrier: c.id, def: tk.def.id };
        this.log(`Nr. ${tk.def.n} ${tk.def.name} stellt Nr. ${c.n}. Kontakt: deine Entscheidung!`);
        return;
      }
      this.log(`Nr. ${c.n} läuft weiter (${Math.round(dist(s, stop))} m).`, 'ok');
      const now = this.within3(c), fresh = [...now].filter(id => !inside.has(id));
      if (fresh.length) {
        const g = this.P(fresh[0]);
        this.log(`Gast Nr. ${g.n} ${g.name} kommt auf 3 m an Nr. ${c.n} heran. Deine Entscheidung!`);
        return;
      }
      if (dist(s, stop) < 1) return;
      inside = now;
    }
    this.log(`Nr. ${c.n} ist frei durch. Deine Entscheidung!`, 'ok');
  }

  /* ---------- Spielzüge (Set-Plays) und Pods ---------- */

  /** Kurzer Pass innerhalb eines Spielzugs; moves laufen gleichzeitig mit dem Ballflug. Bei Knock-on: Gedränge Gast. */
  quickPass(from: PlayerState, to: PlayerState, at: Vec, moves: [PlayerState, Vec][] = [], title = 'Pass', drill = 0): boolean {
    const dd = dist(from, at), near = this.team('g').some(g => dist(g, at) < 4);
    const res = this.duel({
      title,
      a: { who: `Nr. ${from.n} → Nr. ${to.n}`, stat: drill ? 'Passen+Ballsich.+Pod' : 'Passen+Ballsich.', bonus: from.pas + to.bsi + drill },
      // Einstudierter Spielzug: kurze Pässe ohne Grundschwierigkeit, nur Distanz und Gegnerdruck zählen
      b: { who: near ? 'Gegnerdruck' : 'Passschwierigkeit', stat: 'Distanz/Druck', bonus: Math.floor(dd / 7) + (near ? 1 : 0) },
      tie: 'a', win: 'Pass kommt an!', lose: 'Fallen gelassen: Knock-on!',
    });
    this.anim(Math.max(300, 250 + dd * 22), [...moves, [to, at]], { to: { x: at.x + 0.9, y: at.y - 0.9 }, h: 0.1 }, 'lin');
    if (!res.win) { this.log(`Pass von Nr. ${from.n} auf Nr. ${to.n} misslingt.`, 'bad'); this.scrum(to.x, to.y, 'g', 'Knock-on.'); return false; }
    this.hold(to.id);
    this.s.carrier = to.id;
    return true;
  }

  /**
   * Täuschungsprobe: W6 + Spielzug-Bonus gegen W6 + beste Tackletechnik der zwei nächsten Verteidiger.
   * Bei Gleichstand liest die Abwehr den Spielzug.
   */
  readDuel(title: string, who: string, bonus: number, at: Vec): boolean {
    const ds = this.team('g').sort((a, b) => dist(a, at) - dist(b, at)).slice(0, 2);
    const read = ds.length ? Math.max(...ds.map(d => d.tck)) : 0;
    return this.duel({
      title,
      a: { who, stat: 'Spielzug', bonus },
      b: { who: 'Abwehr liest den Spielzug', stat: 'Tackletechnik', bonus: read },
      tie: 'b', win: 'Die Abwehr fällt auf die Täuschung herein!', lose: 'Die Abwehr liest den Spielzug.',
    }).win;
  }

  /** Verteidiger, die auf einen Lockläufer hereinfallen: je Lockpunkt der nächste noch freie Verteidiger. */
  biters(decoys: Vec[], per = 1): Set<string> {
    const out = new Set<string>();
    for (const d of decoys) {
      this.team('g').filter(g => !out.has(g.id)).sort((a, b) => dist(a, d) - dist(b, d)).slice(0, per).forEach(g => out.add(g.id));
    }
    const ys = [...out].map(id => this.P(id).y);
    this.hole = ys.length ? ys.reduce((a, y) => a + y, 0) / ys.length : null;
    return out;
  }

  /** Verteidiger gehen auf ihre Lockläufer zu (sie sind für diesen Lauf aus dem Spiel). */
  biteMoves(bit: Set<string>, decoys: Vec[]): [PlayerState, Vec][] {
    return [...bit].map(id => {
      const g = this.P(id), d = decoys.reduce((a, p) => (dist(g, p) < dist(g, a) ? p : a));
      return [g, inField(stepToward(g, d, Math.max(0, Math.min(g.spd * 0.6, dist(g, d) - 1.5))))] as [PlayerState, Vec];
    });
  }

  /** Lauf des Ballträgers am Ende eines Spielzugs; ausgespielte Verteidiger können nicht tackeln. */
  carryRun(c: PlayerState, end: Vec, beaten: Set<string>, decoys: [PlayerState, Vec][] = []): void {
    const start = { x: c.x, y: c.y }, near0 = this.within3(c);
    // Gelungene Täuschung: Der Ballträger zielt in die Lücke, die die ausgespielten Verteidiger hinterlassen
    if (beaten.size && this.hole !== null) end = inField(stepToward(c, { x: c.x + 30, y: clamp(this.hole, c.y - c.spd * 0.7, c.y + c.spd * 0.7) }, c.spd));
    const { plans, tk, E, stop } = this.defend(start, end, c.spd, g => beaten.has(g.id));
    const moved = new Set(decoys.map(([p]) => p.id));
    const moves = this.homeMoves(new Map(), c, stop, E).filter(([p]) => !moved.has(p.id));
    for (const [p, t] of decoys) moves.push([p, inField(stepToward(p, t, p.spd * E))]);
    for (const g of this.team('g')) moves.push([g, beaten.has(g.id) ? { x: g.x, y: g.y } : plans.get(g.id)!]);
    moves.push([c, { x: stop.x, y: stop.y }]);
    this.anim(Math.max(350, 1000 * E), moves);
    if (c.x >= TRY) return this.tryScored(c);
    if (!tk) {
      if (dist(start, end) <= 0.5) return;
      this.log(`Nr. ${c.n} läuft durch die Lücke: ${Math.round(dist(start, stop))} m ohne Gegnerkontakt.`, 'ok');
      return this.autoRun(c, { x: end.x - start.x, y: end.y - start.y }, beaten, near0);
    }
    this.s.flags.contact = { carrier: c.id, def: tk.def.id };
    this.log(`Nr. ${tk.def.n} ${tk.def.name} stellt Nr. ${c.n} nach ${Math.round(dist(start, stop))} m. Kontakt: deine Entscheidung!`);
    if (beaten.size) {
      this.s.flags.edge = 1;
      this.log(`Nr. ${tk.def.n} kommt nach der Täuschung nicht sauber in den Kontakt: +1 für Nr. ${c.n} im Kontakt.`, 'ok');
    }
  }

  /** Loop (z. B. 10-12-10): A passt auf B, läuft hinter ihm herum und bekommt den Ball außen zurück. */
  loopPlay(a: PlayerState, b: PlayerState): void {
    const sg = Math.sign(b.y - a.y) || 1;
    this.banner('LOOP');
    this.log(`Spielzug Loop: Nr. ${a.n} ${a.name} passt auf Nr. ${b.n} ${b.name} und läuft um ihn herum (${a.n}-${b.n}-${a.n}).`);
    const behind = inField({ x: b.x - 1.6, y: b.y });
    if (!this.quickPass(a, b, { x: b.x, y: b.y }, [[a, behind]], 'Loop: erster Pass')) return;
    const bF = inField({ x: b.x + 1.5, y: b.y }), outside = inField({ x: bF.x - 0.6, y: bF.y + sg * 3.5 });
    // B greift die Linie an und bindet seine Gegenspieler, A kommt außen herum
    const won = this.readDuel('Spielzug: Loop', `Nr. ${a.n} + Nr. ${b.n}`, a.pas + 1, bF);
    const bit = won ? this.biters([bF, bF]) : new Set<string>();
    this.anim(550, [[b, bF], [a, outside], ...this.biteMoves(bit, [bF])]);
    if (won) this.log(`Die Abwehr stürzt sich auf Nr. ${b.n}: ${bit.size} Verteidiger gebunden.`, 'ok');
    if (!this.quickPass(b, a, { x: a.x, y: a.y }, [], 'Loop: Rückpass')) return;
    this.carryRun(a, inField({ x: a.x + a.spd, y: a.y + sg * 1.5 }), bit, [[b, inField({ x: b.x + 2, y: b.y })]]);
  }

  /** Crosslauf: B kreuzt hinter A; A gibt ab, täuscht nur an und läuft selbst oder täuscht an und passt nach außen. */
  crossPlay(a: PlayerState, b: PlayerState, option: CrossOption, out: PlayerState | null): void {
    const sg = Math.sign(b.y - a.y) || 1;
    this.banner('CROSSLAUF');
    this.log(`Spielzug Crosslauf: Nr. ${b.n} ${b.name} kreuzt hinter Nr. ${a.n} ${a.name}.`);
    const A2 = inField({ x: a.x + 2, y: a.y + sg * 2 }), X = inField({ x: A2.x - 0.6, y: A2.y }), B2 = inField({ x: A2.x + 2.5, y: A2.y - sg * 5 });
    this.anim(600, [[a, A2], [b, X]], undefined, 'lin');
    if (option === 'give') {
      // Die Abwehr erwartet, dass A weiter nach außen zieht
      const won = this.readDuel('Spielzug: Crosslauf', `Nr. ${a.n} gibt an Nr. ${b.n}`, a.pas + 1, A2);
      const decoy = inField({ x: A2.x + 2, y: A2.y + sg * 3 });
      const bit = won ? this.biters([decoy, decoy]) : new Set<string>();
      if (!this.quickPass(a, b, X, [], 'Crosslauf: Übergabe')) return;
      this.anim(400, [[b, B2], [a, decoy], ...this.biteMoves(bit, [decoy])]);
      if (won) this.log(`Die Abwehr läuft mit Nr. ${a.n} nach außen, Nr. ${b.n} schneidet nach innen!`, 'ok');
      return this.carryRun(b, inField({ x: B2.x + b.spd, y: B2.y - sg * 2 }), bit, [[a, inField({ x: decoy.x + 2, y: decoy.y + sg * 2 })]]);
    }
    // Dummy: A täuscht den Pass auf den Crossläufer nur an
    this.log(`Nr. ${a.n} täuscht den Pass auf Nr. ${b.n} an …`);
    const won = this.readDuel('Spielzug: Dummy', `Nr. ${a.n} Dummy`, a.sst + 1, B2);
    const bit = won ? this.biters([B2, B2]) : new Set<string>();
    const A3 = inField({ x: A2.x + 1.5, y: A2.y + sg * 1.5 });
    this.anim(400, [[b, B2], [a, A3], ...this.biteMoves(bit, [B2])]);
    if (won) this.log(`Die Abwehr beißt auf den Crossläufer Nr. ${b.n}, es öffnet sich eine Lücke!`, 'ok');
    const decoys: [PlayerState, Vec][] = [[b, inField({ x: B2.x + 3, y: B2.y - sg * 2 })]];
    if (option === 'dummyPass' && out) {
      const cp = inField({ x: Math.min(out.x + 2, a.x + 0.3), y: out.y });
      if (!this.quickPass(a, out, cp, [], 'Dummy: Pass nach außen')) return;
      return this.carryRun(out, inField({ x: out.x + out.spd, y: out.y + sg }), bit, decoys);
    }
    return this.carryRun(a, inField({ x: a.x + a.spd, y: a.y + sg * 2 }), bit, decoys);
  }

  /** Pod-Spielzug: Der Gedrängehalb passt auf den Pod-Führer; der Gegner weiß nicht, welche der Optionen kommt. */
  podPlay(pod: PlayerState[], option: PodOption, to: PlayerState | null): void {
    const nine = this.P('h9'), lead = pod[0], mates = pod.slice(1).filter(p => !p.off);
    const label = pod.map(p => p.n).join('-');
    this.banner('POD');
    this.log(`Pod-Spielzug mit Pod ${label}: ${option === 'crash' ? 'Nr. ' + lead.n + ' rennt selbst rein' : option === 'pop' ? 'Pop-Pass im Pod' : 'Pass hinter den Pod'}.`);
    // Der ganze Pod läuft gleichzeitig an: drei mögliche Ballträger
    const up = (p: PlayerState, dx = 1.5): Vec => inField({ x: Math.min(p.x + dx, nine.x - 0.2), y: p.y });
    if (!this.quickPass(nine, lead, up(lead), mates.map(p => [p, up(p)] as [PlayerState, Vec]), 'Pass auf den Pod')) return;
    const bonus = 1 + mates.length + lead.pas;
    const won = this.readDuel('Pod: Welche Option?', `Pod ${label} (${mates.length + 1} Optionen)`, bonus, lead);
    const fwd = (p: PlayerState, d = 3): Vec => inField({ x: p.x + d, y: p.y });
    if (option === 'crash') {
      const bit = won ? this.biters(mates.map(p => fwd(p))) : new Set<string>();
      if (won) { this.anim(350, this.biteMoves(bit, mates.map(p => fwd(p)))); this.log(`Die Abwehr deckt die Pod-Partner, Nr. ${lead.n} kracht in die Lücke!`, 'ok'); }
      return this.carryRun(lead, inField({ x: lead.x + lead.spd, y: lead.y }), bit, mates.map(p => [p, fwd(p, 4)] as [PlayerState, Vec]));
    }
    const r = to!;
    if (option === 'pop') {
      const others = pod.filter(p => p !== r);
      const bit = won ? this.biters(others.map(p => fwd(p))) : new Set<string>();
      if (won) { this.anim(350, this.biteMoves(bit, others.map(p => fwd(p)))); this.log(`Die Abwehr geht auf Nr. ${lead.n}, Nr. ${r.n} kommt mit Tempo!`, 'ok'); }
      const cp = inField({ x: Math.min(r.x + 1, lead.x), y: r.y + (r.y > lead.y ? -0.5 : 0.5) });
      if (!this.quickPass(lead, r, cp, [], 'Pop-Pass', 1)) return;
      return this.carryRun(r, inField({ x: r.x + r.spd + 1, y: r.y }), bit, others.map(p => [p, fwd(p, 4)] as [PlayerState, Vec]));
    }
    // Hinter den Pod: Alle drei Stürmer laufen als Lockläufer weiter, der Ball geht nach hinten zur Hintermannschaft
    const bit = won ? this.biters(pod.map(p => fwd(p))) : new Set<string>();
    if (won) this.log(`Alle Pod-Stürmer binden Verteidiger: Der Ball geht hinter den Pod zu Nr. ${r.n}!`, 'ok');
    const cp = inField({ x: Math.min(r.x + 2, lead.x - 0.5), y: r.y });
    if (!this.quickPass(lead, r, cp, [...pod.map(p => [p, fwd(p)] as [PlayerState, Vec]), ...this.biteMoves(bit, pod.map(p => fwd(p)))], 'Pass hinter den Pod', 1)) return;
    return this.carryRun(r, inField({ x: r.x + r.spd, y: r.y }), bit);
  }

  /* ---------- Kicks, Fangen, Ballverlust ---------- */

  /** Fangprobe: W6 + Fangen; misslingt sie, rettet eventuell W6 + Ballsicherheit (Nachfassen). */
  catchBall(c: PlayerState, L: Vec): CatchResult {
    const pr = Math.min(2, this.s.players.filter(p => !p.off && p.team !== c.team && dist(p, L) <= 5).length);
    const r = this.duel({
      title: 'Fangen',
      a: { who: `Nr. ${c.n} ${c.name}`, stat: 'Fangen', bonus: c.fng },
      b: { who: pr ? 'Hoher Ball + Gegnerdruck' : 'Hoher Ball', stat: pr ? 'Höhe+Druck' : 'Höhe', bonus: 1 + pr },
      tie: 'a', win: 'Sicher gefangen!', lose: 'Der Ball springt aus den Händen …',
    });
    if (r.win) { this.hold(c.id); return 'clean'; }
    const r2 = this.duel({
      title: 'Ballsicherheit',
      a: { who: `Nr. ${c.n} ${c.name}`, stat: 'Ballsicherheit', bonus: c.bsi },
      b: { who: 'Nachfassen', fixed: 5 },
      tie: 'a', win: 'Nachgefasst, Ball gesichert.', lose: 'Knock-on!',
    });
    if (r2.win) { this.hold(c.id); return 'secured'; }
    this.s.ball.held = null; this.s.ball.x = L.x; this.s.ball.y = L.y;
    this.ev.push({ type: 'hold', id: null, x: L.x, y: L.y });
    return 'knock';
  }

  doKick(c: PlayerState, o: Extract<Order, { type: 'kick' }>): void {
    const dd = dist(c, o), free = !!o.free, pen = !!o.pen;
    if (pen) this.log(`Nr. ${c.n} ${c.name} kickt den Penalty zur Seitenlinie.`, 'ok');
    const r = this.duel({
      title: pen ? 'Penalty zur Seitenlinie' : free ? 'Free Kick' : 'Kick',
      a: { who: `Nr. ${c.n} ${c.name}`, stat: 'Kicken', bonus: c.kck },
      b: { who: free ? 'Free Kick ohne Druck' : 'Wind & Distanz', stat: 'Distanz', bonus: Math.floor(dd / (free ? 25 : 15)) },
      tie: 'a', win: 'Präziser Kick!', lose: 'Der Kick verzieht.',
    });
    const m = r.ta - r.tb, sc = m >= 2 ? 1.5 : m >= 0 ? 5 : 11, a = this.rnd() * Math.PI * 2;
    const wd = windDrift(this.s.wind, c, o);
    const L = { x: clamp(o.x + wd.x + Math.cos(a) * sc, 0.5, W - 0.5), y: o.y + wd.y + Math.sin(a) * sc };
    if (Math.hypot(wd.x, wd.y) >= 3) this.log(`Der Wind versetzt den Ball um ${Math.round(Math.hypot(wd.x, wd.y))} m.`);
    this.log(`Nr. ${c.n} kickt ${Math.round(dd)} m${sc > 2 ? `, ${Math.round(sc)} m neben das Ziel` : ''}.`);
    return this.flyAndLand(c, L, { free, pen });
  }

  /* ---------- Ballbesitz, Gast-Angriff, Kicks mit Aufsprung ---------- */

  /** Heim bekommt den Ball neu (Fang, Set-Piece, Turnover): Herkunft für Law 18 zurücksetzen. */
  homeGains(): void {
    this.s.flags.taken22 = false;
    this.s.flags.takenHalf = false;
    this.newPossession = true;
  }

  /** Ballverlust Heim: Der Gast hat den Ball und entscheidet selbst, ob er kickt oder angreift. */
  turnover(x: number, y: number, why: string, loss = true): void {
    const f = this.s.flags;
    if (loss && f.adv) {
      const a = f.adv; f.adv = null;
      this.log(`${why} Kein Vorteil entstanden: zurück zum Penalty.`, 'ok');
      return this.penaltyHome(a.x, a.y);
    }
    this.newPossession = true;
    this.log(loss ? `${why} Ballverlust: ${this.s.teamNames.g} ist in Ballbesitz.` : `${why} ${this.s.teamNames.g} ist in Ballbesitz.`, 'bad');
    if (loss) this.banner('TURNOVER');
    const p = inField({ x, y }), k = nearest(this.team('g'), p);
    this.anim(450, [[k, p]], { to: { x: p.x + 0.9, y: p.y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.wait(300);
    return this.aiAttack(p);
  }

  /**
   * Gast-Angriff (KI): Je Phase wägt der Gast nach Feldposition ab, ob er kickt, ein Drop-Goal versucht
   * oder mit Läufen und Pässen angreift. Heim verteidigt automatisch nach echter Laufzeit (wie der Gast).
   */
  aiAttack(start: Vec, phase = 0): void {
    const at = { x: start.x, y: start.y };
    const k = this.P(this.s.carrier);
    if (phase >= 8) return this.aiKick(k, at);
    // Eigene 22: meist befreien; Mittelfeld: gemischt; in der Heim-Hälfte: angreifen
    let kickP = at.x >= OPP_22 ? 0.65 : at.x >= HALFWAY ? 0.3 : at.x >= 35 ? 0.12 : 0.05;
    kickP += phase * 0.08;
    const dgK = this.P('g10');
    if (phase > 0 && at.x <= 40 && !dgK.off && dist(at, OWN_POSTS) <= 35 && this.rnd() < 0.07) return this.aiDropGoal(at);
    if (this.rnd() < kickP) return this.aiKick(k, at);
    return this.aiPhase(at, phase);
  }

  /** Gast stellt sich nach dem Ruck neu auf (gespiegelte Ruck-Aufstellung, Heim verteidigt). */
  aiReform(bx: number, by: number): void {
    const f = aiRuckFormation(bx, by, [...this.bound]);
    this.hold('g9');
    this.s.carrier = 'g9';
    this.anim(800, this.formationMoves(f));
    this.setLanes();
  }

  /**
   * Eine Angriffsphase des Gasts: Pass vom Scrum-half auf einen Läufer, Lauf gegen die Heim-Abwehr,
   * Tackling, Ruck. Liefert den neuen Ruck-Punkt oder null, wenn der Gast den Ball nicht mehr hat.
   */
  aiPhase(at: Vec, phase = 0): void {
    this.aiReform(at.x, at.y);
    const nine = this.P('g9');
    const r = this.rnd();
    const pool = r < 0.4 ? [1, 3, 4, 5, 6, 7, 8] : r < 0.7 ? [10, 12] : [12, 13, 11, 14, 15];
    // Gebundene Spieler (am letzten Ruck oder Maul) stehen für diese Phase nicht zur Verfügung
    let cands = pool.map(n => this.P('g' + n)).filter(p => !p.off && !this.bound.has(p.id));
    if (!cands.length) cands = [10, 12, 13, 15].map(n => this.P('g' + n)).filter(p => !p.off && !this.bound.has(p.id));
    const run = cands[Math.floor(this.rnd() * cands.length)] ?? this.P('g10');
    const kind = run.n <= 8 ? 'Pick-and-Go der Stürmer' : run.n <= 12 ? 'Angriff über die erste Linie' : 'Angriff über außen';
    // Pass: W6 + Passen + Ballsicherheit gegen Distanz
    const pd = dist(nine, run), pr = this.d6(), need = 2 + Math.floor(pd / 8);
    this.anim(Math.max(300, 250 + pd * 20), [], { to: { x: run.x + 0.9, y: run.y - 0.9 }, h: 0.1 }, 'lin');
    if (pr !== 6 && pr + nine.pas + run.bsi < need) {
      this.log(`Gast: Pass von Nr. ${nine.n} auf Nr. ${run.n} fällt herunter (W6 ${pr}).`, 'ok');
      return this.scrum(run.x, run.y, 'h', 'Knock-on des Gasts.');
    }
    this.hold(run.id);
    this.s.carrier = run.id;
    this.log(`Gast: ${kind}, Nr. ${run.n} ${run.name} läuft an.`);
    const beaten = new Set<string>();
    for (let leg = 0; leg < 4; leg++) {
      const s0 = { x: run.x, y: run.y };
      const e = inField({ x: run.x - run.spd, y: clamp(run.y + (this.rnd() - 0.5) * 6, 3, 67) });
      const { plans, tk, E, stop } = this.defend(s0, e, run.spd, g => beaten.has(g.id), 'h');
      const mv: [PlayerState, Vec][] = [[run, stop]];
      for (const h of this.team('h')) mv.push([h, plans.get(h.id)!]);
      for (const g of this.team('g')) if (g !== run && g.n <= 8 && dist(g, stop) > 3) mv.push([g, inField(stepToward(g, { x: stop.x + 2.5, y: stop.y + (g.n % 2 ? -2.5 : 2.5) }, g.spd * E))]);
      this.anim(Math.max(350, 900 * E), mv);
      if (run.x <= OWN_TRY) return this.aiTry(run);
      if (!tk) { this.log(`Gast: Nr. ${run.n} findet eine Lücke, ${Math.round(dist(s0, stop))} m Raumgewinn.`, 'bad'); continue; }
      // Kontakt: Der Gast wählt seine Stärke (Kraft oder Side-Step) gegen den Heim-Tackler
      const d = tk.def, step = run.sst > run.str;
      const ra = this.d6(), rb = this.d6();
      const ta = ra + (step ? run.sst : run.str), tb = rb + d.tck + (step ? 0 : d.str);
      const tackled = tb >= ta;
      this.log(`Tackling: Heim Nr. ${d.n} ${d.name} (W6 ${rb} + ${tb - rb}) gegen Gast Nr. ${run.n} (W6 ${ra} + ${ta - ra}, ${step ? 'Side-Step' : 'Kraft'}).`, tackled ? 'ok' : 'bad');
      if (!tackled) {
        beaten.add(d.id);
        this.log(`Gast: Nr. ${run.n} bricht durch das Tackling von Nr. ${d.n}!`, 'bad');
        continue;
      }
      return this.askRuck(run, d, phase);
    }
    return this.askRuck(run, nearest(this.team('h').filter(h => !h.off), run), phase);
  }

  /**
   * Tackling gegen den Gast: Ballträger und Tackler sind gebunden. Heim entscheidet,
   * wie viele Spieler zusätzlich in den Ruck gehen (mehr Turnover-Chance, aber Lücken in der nächsten Abwehrlinie).
   */
  askRuck(c: PlayerState, tk: PlayerState, phase: number): void {
    this.hold(c.id);
    this.s.carrier = c.id;
    const rd: RuckDefense = { kind: 'ruck', carrier: c.id, tackler: tk.id, x: c.x, y: c.y, phase, max: RUCK_COMMIT_MAX };
    this.s.flags.ruckDef = rd;
    this.s.flags.bound = [c.id, tk.id];
    const max = commitOptions(this.s).length - 1;
    if (max <= 0) { this.s.flags.ruckDef = null; this.s.flags.bound = null; this.bound = new Set([c.id, tk.id]); return this.ruckDefense(rd, 0); }
    this.log(`Ruck: Nr. ${tk.n} ${tk.name} bringt Gast Nr. ${c.n} zu Boden. Wie viele Spieler schickst du in den Ruck?`);
  }

  /** Heim-Abwehr am Ruck des Gasts mit n zusätzlichen Spielern. */
  ruckDefense(rd: RuckDefense, n: number): void {
    // Werte vor dem Bewegen berechnen (gleiche Auswahl wie im Menü)
    const snap = { ...this.s, flags: { ...this.s.flags, ruckDef: rd } };
    const helpers = commitHelpers(snap, n), bonus = ruckDefenseBonus(snap, n);
    const c = this.P(rd.carrier), tk = this.P(rd.tackler!);
    if (helpers.length) {
      this.anim(500, helpers.map((p, i) => [p, inField({ x: c.x - 1.6 - (i === 2 ? 1 : 0), y: c.y + [-1, 1, 0][i % 3] })] as [PlayerState, Vec]));
      this.log(`Heim schickt ${helpers.length} Spieler in den Ruck (Nr. ${helpers.map(p => p.n).join(', ')}). Sie fehlen in der nächsten Abwehrlinie.`);
    } else this.log('Heim hält die Linie: nur der Tackler kämpft um den Ball.');
    const res = this.aiRuck(c, helpers, tk, bonus);
    if (res) return this.aiAttack(res, rd.phase + 1);
  }

  /** Driving Maul des Gasts nach gewonnener Lineout: Heim entscheidet, wie viele Stürmer binden. */
  aiMaul(jumper: PlayerState, stolen: boolean): void {
    this.newPossession = true;
    if (stolen) this.banner('TURNOVER');
    this.banner('MAUL');
    const fw = this.team('g').filter(p => p.n <= 8 && !p.off && p !== jumper);
    const s = jumper.y < 35 ? 1 : -1;
    this.anim(700, [[jumper, jumper], ...fw.map((p, i) => [p, inField({ x: jumper.x + 1 + (i % 3) * 0.9, y: jumper.y + s * (-1.2 + Math.floor(i / 3) * 1.2) })] as [PlayerState, Vec])]);
    this.hold(jumper.id);
    this.s.carrier = jumper.id;
    this.s.flags.ruckDef = { kind: 'maul', carrier: jumper.id, x: jumper.x, y: jumper.y, phase: 0, max: MAUL_COMMIT_MAX };
    this.s.flags.bound = [jumper.id, ...fw.map(p => p.id)];
    this.log(`${this.s.teamNames.g} bildet einen Driving Maul um Nr. ${jumper.n} ${jumper.name}. Wie viele Stürmer binden gegen den Maul?`, 'bad');
  }

  /** Maul (Law 16): Gast schiebt, Heim stemmt sich mit n Stürmern dagegen. */
  maulDefense(rd: RuckDefense, n: number): void {
    const snap = { ...this.s, flags: { ...this.s.flags, ruckDef: rd } };
    const helpers = commitHelpers(snap, n), b = maulDefenseBonus(snap, n);
    const c = this.P(rd.carrier);
    const gfw = this.team('g').filter(p => p.n <= 8 && !p.off);
    if (helpers.length) this.anim(500, helpers.map((p, i) => [p, inField({ x: c.x - 1.2 - (i % 3) * 0.9, y: c.y + (Math.floor(i / 3) - 0.5) * 1.4 })] as [PlayerState, Vec]));
    this.log(helpers.length ? `Heim bindet ${helpers.length} Stürmer gegen den Maul (Nr. ${helpers.map(p => p.n).join(', ')}).` : 'Heim bindet nicht: Der Maul kommt kaum gebremst voran.');
    let gain: number;
    if (helpers.length) {
      const r = this.duel({
        title: 'Maul',
        a: { who: `Heim: ${helpers.length} Stürmer`, stat: 'Stürmer', bonus: b.home },
        b: { who: 'Gast-Packung schiebt', stat: 'Packung+Gewicht', bonus: b.guest },
        tie: 'b', win: 'Maul gestoppt!', lose: 'Der Maul rollt weiter …',
      });
      if (r.win) {
        // Law 16: Maul kommt zum Stehen und der Ball ist nicht spielbar: Scrum für das Team, das den Ball nicht hatte
        this.anim(300, []);
        return this.scrum(c.x, c.y, 'h', 'Maul gestoppt, der Ball ist nicht spielbar: Scrum für Heim (Law 16).');
      }
      gain = (r.tb - r.ta) * 2 + 1;
    } else gain = 5 + this.d6();
    const to = Math.max(OWN_TRY - 1, c.x - gain);
    const pack = [c, ...gfw.filter(p => p !== c), ...helpers];
    this.anim(Math.max(500, gain * 120), pack.map(p => [p, inField({ x: p.x - (c.x - to), y: p.y })] as [PlayerState, Vec]), undefined, 'lin');
    if (to <= OWN_TRY) return this.aiTry(c);
    this.log(`Der Maul schiebt ${Math.round(c.x - to)} m. Der Scrum-half nimmt den Ball.`, 'bad');
    const g9 = this.P('g9');
    this.anim(350, [[g9, inField({ x: c.x + 1.8, y: c.y })]], { to: { x: c.x + 2.7, y: c.y - 0.9 }, h: 0 });
    this.hold(g9.id);
    this.s.carrier = g9.id;
    // Die Gast-Packung und die bindenden Heim-Stürmer fehlen in der nächsten Phase
    this.bound = new Set([...gfw, ...helpers].map(p => p.id));
    return this.aiAttack({ x: c.x, y: c.y }, rd.phase + 1);
  }

  /** Ruck nach einem Gast-Angriff: Heim kann den Ball erobern (Jackal), Fouls beider Teams möglich. */
  aiRuck(c: PlayerState, helpers: PlayerState[], tk: PlayerState, bonus: { home: number; guest: number }): Vec | null {
    const fh = this.rnd() < RUCK_FOUL_CHANCE, fg = this.rnd() < RUCK_FOUL_CHANCE;
    if (fg && !fh) { this.log(`${this.s.teamNames.g}: Abseits am Ruck!`, 'ok'); return this.penaltyHome(c.x, c.y), null; }
    if (fh && !fg) { this.log(`${this.s.teamNames.h}: Hände im Ruck!`, 'bad'); return this.penaltyAway(c.x, c.y), null; }
    // Der Gast hat den Ball und präsentiert ihn (+2); Heim kämpft mit Tackler (Jackal) und den geschickten Spielern
    const gs = bonus.guest, hs = bonus.home;
    const bound = [c, tk, ...helpers, ...guestRuckers(this.s, c)].map(p => p.id);
    const ra = this.d6(), rb = this.d6();
    // Gast hat den Ball (+1 Ballpräsentation) und gewinnt bei Gleichstand
    if (rb + hs > ra + gs) {
      this.banner('TURNOVER');
      this.log(`Heim erobert den Ball am Ruck (W6 ${rb} + ${hs} gegen W6 ${ra} + ${gs})!`, 'ok');
      this.homeGains();
      this.reform(c.x, c.y, bound);
      return null;
    }
    this.log(`Gast sichert den Ruck (W6 ${ra} + ${gs} gegen W6 ${rb} + ${hs}).`);
    this.bound = new Set(bound);
    return { x: c.x, y: c.y };
  }

  /** Versuch des Gasts, Conversion, danach Kick-off durch Heim (das Team, das den Versuch kassiert hat). */
  aiTry(c: PlayerState): void {
    this.s.score.g += 5; this.scoreEv();
    this.banner('TRY GAST');
    this.log(`Try für ${this.s.teamNames.g}: Nr. ${c.n} ${c.name} legt ab. +5`, 'bad');
    this.wait(1000);
    const k = this.P('g10'), gy = clamp(c.y, 5, 65), spot = { x: OWN_TRY + 15, y: gy };
    this.anim(900, [[k, spot]], { to: { x: spot.x - 0.9, y: spot.y }, h: 0 });
    const gw = goalWind(this.s.wind, spot), diff = 4 + Math.floor(Math.abs(gy - 35) / 9) + gw.pen;
    const roll = this.d6(), ok = roll + k.kck >= diff;
    this.log(`Conversion Gast: W6 ${roll} + Kicken ${k.kck} gegen Mindestwert ${diff}.`);
    this.anim(900, [], { to: { x: OWN_TRY - 2, y: ok ? 35 : 41 }, h: 2.2 });
    if (ok) { this.s.score.g += 2; this.scoreEv(); this.log('Conversion des Gasts sitzt. +2', 'bad'); }
    else this.log('Conversion des Gasts verfehlt.', 'ok');
    this.wait(600);
    return this.homeKickoff();
  }

  /** Drop-Goal-Versuch des Gasts. */
  aiDropGoal(at: Vec): void {
    const k = this.P('g10');
    this.anim(500, [[k, inField({ x: at.x + 6, y: at.y })]], { to: { x: at.x + 6.9, y: at.y - 0.9 }, h: 0.1 });
    this.hold(k.id);
    const d = dist(k, OWN_POSTS), diff = 3 + Math.floor(d / 10) + Math.floor(Math.abs(k.y - 35) / 12);
    const roll = this.d6(), ok = roll + k.kck >= diff;
    this.log(`Drop-Goal-Versuch von Gast Nr. 10 ${k.name}: W6 ${roll} + Kicken ${k.kck} gegen Mindestwert ${diff}.`, 'bad');
    this.anim(800 + d * 12, [], { to: { x: OWN_TRY - 1.5, y: ok ? 35 : 42 }, h: 2 });
    if (ok) {
      this.s.score.g += 3; this.scoreEv();
      this.banner('DROP-GOAL GAST');
      this.log('Drop-Goal des Gasts sitzt: +3 für Gast.', 'bad');
      this.wait(700);
      return this.homeKickoff();
    }
    this.log('Drop-Goal vorbei, der Ball ist im Malfeld tot: 22-m-Drop-out für Heim (Law 21).', 'ok');
    return this.dropOut('h');
  }

  /** Kick des Gasts aus dem Spiel: Befreiung zur Seitenlinie, hoher Kick zum Erobern oder langer Raumkick. */
  aiKick(k: PlayerState, at: Vec): void {
    // Der Kicker (meist Nr. 9 oder 10) übernimmt den Ball am Ruck
    const kicker = [this.P('g10'), this.P('g9'), this.P('g15')].find(p => !p.off) ?? k;
    const spot = inField({ x: at.x + 3, y: at.y });
    if (kicker !== this.P(this.s.carrier)) {
      this.anim(450, [[kicker, spot]], { to: { x: spot.x + 0.9, y: spot.y - 0.9 }, h: 0.1 });
      this.hold(kicker.id);
      this.s.carrier = kicker.id;
    }
    const own22 = kicker.x >= OPP_22, r = this.rnd();
    let T: Vec, what: string;
    if (own22 && r < 0.6) { T = { x: kicker.x - 30 - this.rnd() * 15, y: kicker.y < 35 ? -3 : H + 3 }; what = 'kickt zur Seitenlinie'; }
    else if (r < 0.45) { T = { x: kicker.x - 20 - this.rnd() * 10, y: clamp(kicker.y + (this.rnd() - 0.5) * 20, 8, 62) }; what = 'schlägt einen hohen Kick zum Erobern (Box-Kick)'; }
    else if (r < 0.65) { T = { x: kicker.x - 10 - this.rnd() * 8, y: clamp(kicker.y + (this.rnd() - 0.5) * 16, 6, 64) }; what = 'setzt einen flachen Grubber hinter die Abwehr'; }
    else {
      // Langer Kick in den Raum, wo kein Heim-Spieler steht
      const ys = [12, 35, 58], best = ys.reduce((a, y) => (Math.min(...this.team('h').map(p => dist(p, { x: kicker.x - 40, y }))) > Math.min(...this.team('h').map(p => dist(p, { x: kicker.x - 40, y: a }))) ? y : a));
      T = { x: kicker.x - 35 - this.rnd() * 15, y: best + (this.rnd() - 0.5) * 10 }; what = 'kickt lang in den freien Raum';
    }
    // Nur der Grubber zielt bewusst ins Malfeld, andere Kicks sollen im Feld landen
    T = { x: clamp(T.x, grubTarget(what) ? 2 : OWN_TRY + 6, 118), y: T.y };
    const grub = what.includes('Grubber');
    const dd = dist(kicker, T), roll = this.d6(), tot = roll + kicker.kck, diff = 1 + Math.floor(dd / 15);
    const sc = tot - diff >= 2 ? 1.5 : tot >= diff ? 5 : 11, a = this.rnd() * Math.PI * 2;
    const wd = grub ? { x: 0, y: 0 } : windDrift(this.s.wind, kicker, T);
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 0.5, W - 0.5), y: T.y + wd.y + Math.sin(a) * sc };
    this.log(`Gast Nr. ${kicker.n} ${kicker.name} ${what} (W6 ${roll} + Kicken ${kicker.kck}).`, 'bad');
    return this.flyAndLand(kicker, L, { grub });
  }

  /** 22-m-Drop-out (Law 12): das verteidigende Team kickt von seiner 22-m-Linie, der Gegner fängt. */
  dropOut(team: TeamId): void {
    const k = this.P(team + '10'), x = team === 'h' ? MARK_LINE - 1 : OPP_22 + 1;
    this.banner('22 DROP-OUT');
    const f = dropOutFormation(team, this.s.players);
    this.anim(900, this.formationMoves(f), { to: { x: f[k.id].x + 0.9, y: f[k.id].y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.setLanes();
    if (team === 'h') this.homeGains();
    const dir = team === 'h' ? 1 : -1;
    const T = { x: x + dir * (28 + this.rnd() * 14), y: 35 + (this.rnd() - 0.5) * 36 };
    const wd = windDrift(this.s.wind, k, T);
    this.log(`22-m-Drop-out ${this.s.teamNames[team]}: Nr. 10 ${k.name} kickt.`);
    return this.flyAndLand(k, { x: clamp(T.x + wd.x, 1, 119), y: T.y + wd.y }, { restart: true });
  }

  /** Kick-off durch Heim nach Punkten des Gasts (Law 12): Heim an der Mittellinie, der Gast fängt. */
  homeKickoff(): void {
    const style = this.s.tactics?.kickoff ?? 'splitTop';
    const f = mirrorFormation(kickoffFormation(style)), k = this.P('h10');
    this.anim(1000, this.formationMoves(f), { to: { x: f.h10.x + 0.9, y: f.h10.y - 0.9 }, h: 0 });
    this.setLanes();
    this.hold(k.id);
    this.s.carrier = k.id;
    this.homeGains();
    this.banner('KICK-OFF');
    this.log(`Kick-off durch ${this.s.teamNames.h}, Aufstellung ${KICKOFF_TEXT[style]}.`);
    this.wait(600);
    const aim = kickoffAim(style);
    const T = { x: HALFWAY + 18 + this.rnd() * 14, y: aim !== null ? aim + (this.rnd() - 0.5) * 8 : 35 + (this.rnd() - 0.5) * 40 };
    const wd = windDrift(this.s.wind, k, T), sc = (6 - this.d6()) * 1.5, a = this.rnd() * Math.PI * 2;
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 1, 119), y: T.y + wd.y + Math.sin(a) * sc };
    if (L.x < HALFWAY + 10) {
      this.anim(1300, [], { to: L, h: 2 });
      return this.scrum(HALFWAY, 35, 'g', 'Der Kick-off erreicht die 10-m-Linie nicht.');
    }
    if (L.y < 0 || L.y > H) {
      this.anim(1300, [], { to: { x: L.x, y: clamp(L.y, -1.5, H + 1.5) }, h: 2 });
      return this.scrum(HALFWAY, 35, 'g', 'Der Kick-off geht direkt ins Aus.');
    }
    return this.flyAndLand(k, L, { restart: true });
  }

  /**
   * Flug und Landung eines Kicks. Wer den Landepunkt rechtzeitig erreicht (Tempo, Reaktionszeit, Flugzeit), fängt.
   * Erreicht ihn niemand, springt der Ball auf und rollt je nach Kickstärke und Aufsprung weiter (bounce).
   */
  flyAndLand(k: PlayerState, L: Vec, o: { free?: boolean; pen?: boolean; restart?: boolean; grub?: boolean }): void {
    const kt = k.team, dir = kt === 'h' ? 1 : -1, kx = k.x, from = { x: k.x, y: k.y };
    const dd = dist(k, L), T = o.grub ? 0.35 + dd / 60 : clamp(0.7 + dd / 40, 0.8, 2.2);
    const out = L.y < 0 || L.y > H;
    // Abseits beim Kick (Law 10): Mitspieler vor dem Kicker dürfen den Ball nicht spielen
    const offs = new Set(this.team(kt).filter(p => p !== k && (p.x - kx) * dir > 0.5).map(p => p.id));
    const active = this.s.players.filter(p => !p.off && p !== k);
    // Wer ist rechtzeitig am Landepunkt? Bei gleicher Zeit hat das fangende (nicht kickende) Team Vorrang.
    const need = (p: PlayerState, pt: Vec) => REACT + Math.max(0, dist(p, pt) - 1.5) / p.spd;
    let best: PlayerState | null = null, bt = 1e9;
    if (!out && !o.grub) {
      for (const p of active) {
        if (offs.has(p.id)) continue;
        const t = need(p, L) - (p.team !== kt ? 0.05 : 0);
        if (t <= T && t < bt) { bt = t; best = p; }
      }
    }
    const moves: [PlayerState, Vec][] = active.map(p => {
      const toward = best === p ? L : { x: L.x - dir * (p.team === kt ? 4 : -2), y: L.y };
      return [p, inField(stepToward(p, toward, p.spd * T * (offs.has(p.id) ? 0.5 : 0.95)))] as [PlayerState, Vec];
    });
    const shown = out ? { x: L.x, y: L.y < 0 ? -1.5 : H + 1.5 } : L;
    this.anim(Math.max(700, 500 + T * 700), moves, { to: shown, h: o.grub ? 0.15 : 1.5 });
    if (out) return this.directTouch(k, from, L, o);
    if (best) {
      const res = this.catchBall(best, L);
      return this.gathered(best, k, L, res);
    }
    return this.bounce(k, from, L, T, offs, o);
  }

  /** Kick direkt ins Aus (Law 18): Lineout-Ort je nach eigener 22 und ob der Ball in die 22 zurückgebracht wurde. */
  directTouch(k: PlayerState, from: Vec, L: Vec, o: { free?: boolean; pen?: boolean; restart?: boolean }): void {
    const kt = k.team, opp: TeamId = kt === 'h' ? 'g' : 'h', side = L.y < 0 ? 0 : H;
    if (o.restart) return this.scrum(kt === 'h' ? HALFWAY + 10 : HALFWAY - 10, 35, opp, 'Der Restart-Kick geht direkt ins Aus.');
    if (o.pen) { this.log('Penalty ins Aus: Lineout mit eigenem Einwurf.', kt === 'h' ? 'ok' : 'bad'); return this.lineout(L.x, side, kt); }
    // Crossing-Punkt auf der Seitenlinie
    const cy = side, t = (cy - from.y) / ((L.y - from.y) || 1e-9), cx = clamp(from.x + (L.x - from.x) * clamp(t, 0, 1), 1, 119);
    const in22 = kt === 'h' ? from.x <= MARK_LINE : from.x >= OPP_22;
    const back = kt === 'h' && !!this.s.flags.taken22;
    const gain = in22 && !back;
    // Ohne Raumgewinn: Lineout auf Höhe des Kicks oder wo der Ball ins Aus ging, je nachdem was näher an der eigenen Mallinie liegt
    const lx = gain ? cx : kt === 'h' ? Math.min(from.x, cx) : Math.max(from.x, cx);
    if (gain) this.log('Direkt ins Aus aus der eigenen 22: Raumgewinn zählt, Lineout, wo der Ball ins Aus ging.');
    else if (in22 && back) this.log('Direkt ins Aus, aber Heim hat den Ball selbst in die eigene 22 gebracht: kein Raumgewinn, Lineout auf Höhe des Kicks (Law 18).', 'bad');
    else this.log('Direkt ins Aus von außerhalb der eigenen 22: kein Raumgewinn, Lineout auf Höhe des Kicks (Law 18).', kt === 'h' ? 'bad' : 'ok');
    return this.lineout(lx, side, opp);
  }

  /** Ball wurde gefangen oder aufgenommen: Malfeld, Knock-on, Ballbesitz. */
  gathered(p: PlayerState, k: PlayerState, at: Vec, res: CatchResult): void {
    const kt = k.team;
    if (res === 'knock') return this.scrum(at.x, at.y, p.team === 'h' ? 'g' : 'h', `${p.team === 'h' ? '' : 'Gast '}Nr. ${p.n} lässt den Ball fallen (Knock-on).`);
    // Malfeld (Law 21)
    if (p.team === 'h' && at.x >= TRY) return this.tryScored(p);
    if (p.team === 'g' && at.x <= OWN_TRY) return this.aiTry(p);
    if (p.team === 'g' && at.x >= TRY) { this.log(`Gast Nr. ${p.n} legt den Ball im eigenen Malfeld ab: 22-m-Drop-out für Gast (Law 21).`); return this.dropOut('g'); }
    if (p.team === 'h' && at.x <= OWN_TRY) { this.log(`Nr. ${p.n} legt den Ball im eigenen Malfeld ab: 22-m-Drop-out für Heim (Law 21).`); return this.dropOut('h'); }
    if (p.team === 'g') {
      if (kt === 'h') return this.turnover(at.x, at.y, `Gast sichert den Ball (Nr. ${p.n}).`);
      this.log(`Gast Nr. ${p.n} sichert den eigenen Kick wieder!`, 'bad');
      this.hold(p.id);
      this.s.carrier = p.id;
      return this.aiAttack(at);
    }
    this.hold(p.id);
    this.s.carrier = p.id;
    this.homeGains();
    this.setLanes();
    if (kt === 'g' && res === 'clean' && p.x <= MARK_LINE) {
      this.s.flags.mark = p.id;
      this.log(`Nr. ${p.n} ${p.name} fängt sauber in der eigenen 22: Mark möglich!`, 'ok');
      return;
    }
    const pr = this.team('g').filter(g => dist(g, p) <= 3).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (pr) {
      this.s.flags.contact = { carrier: p.id, def: pr.id };
      this.log(`Nr. ${p.n} ${p.name} hat den Ball, Gast Nr. ${pr.n} ist sofort da. Kontakt: deine Entscheidung!`);
    } else this.log(`Nr. ${p.n} ${p.name} ${kt === 'h' ? 'sichert den Kick' : 'hat den Ball'}. Deine Entscheidung!`, 'ok');
  }

  /**
   * Aufsprung (ovaler Ball): W6 entscheidet, ob er liegen bleibt, weiterrollt, seitlich wegspringt oder zurückspringt.
   * Die Rollweite hängt von Kickweite und Kicken ab. Der erste Spieler, der den rollenden Ball erreicht, nimmt ihn auf
   * (W6 + Ballsicherheit, Mindestwert 4). Rollt er vorher ins Aus oder über die Tot-Linie, gelten Law 18 und 21.
   */
  bounce(k: PlayerState, from: Vec, L: Vec, T: number, offs: Set<string>, o: { restart?: boolean; grub?: boolean }): void {
    const kt = k.team, opp: TeamId = kt === 'h' ? 'g' : 'h';
    const d0 = dist(from, L) || 1, ux = (L.x - from.x) / d0, uy = (L.y - from.y) / d0;
    const power = clamp(d0 / 40 + k.kck * 0.1, 0.4, 1.5) * (o.grub ? 1.3 : 1);
    const r = this.d6();
    let ang: number, roll: number, how: string;
    if (r <= 2) { ang = (this.rnd() - 0.5) * 1.6; roll = 2 + this.rnd() * 4; how = 'stellt sich auf und bleibt fast liegen'; }
    else if (r <= 4) { ang = (this.rnd() - 0.5) * 0.5; roll = (8 + this.rnd() * 12) * power; how = 'springt flach weiter nach vorn'; }
    else if (r === 5) { ang = (this.rnd() < 0.5 ? -1 : 1) * (0.6 + this.rnd() * 0.9); roll = (5 + this.rnd() * 8) * power; how = 'springt unberechenbar zur Seite'; }
    else { ang = Math.PI + (this.rnd() - 0.5) * 0.9; roll = 3 + this.rnd() * 6; how = 'springt zurück'; }
    const vx = ux * Math.cos(ang) - uy * Math.sin(ang), vy = ux * Math.sin(ang) + uy * Math.cos(ang);
    this.log(`Niemand ist rechtzeitig da: Der Ball kommt auf und ${how} (W6 ${r}).`);
    const Tr = 0.25 + roll / 18;
    // Spieler setzen zum Zeitpunkt der Landung an (die Bewegung im Flug ist schon gelaufen)
    const active = this.s.players.filter(p => !p.off);
    let hit: { p: PlayerState; pt: Vec; f: number } | null = null, edge: { pt: Vec; why: 'touch' | 'dead' } | null = null;
    for (let i = 1; i <= 20 && !hit; i++) {
      const f = i / 20, pt = { x: L.x + vx * roll * f, y: L.y + vy * roll * f };
      if (pt.y <= 0 || pt.y >= H) { edge = { pt: { x: pt.x, y: pt.y <= 0 ? 0 : H }, why: pt.x > OWN_TRY && pt.x < TRY ? 'touch' : 'dead' }; break; }
      if (pt.x <= 0 || pt.x >= W) { edge = { pt: { x: clamp(pt.x, 0, W), y: pt.y }, why: 'dead' }; break; }
      const tb = Tr * (1 - Math.sqrt(1 - f)) + 0.15;
      let bestT = 1e9;
      for (const p of active) {
        if (offs.has(p.id) && p.team === kt) continue;
        const t = REACT + Math.max(0, dist(p, pt) - 1) / p.spd;
        if (t <= tb && t < bestT) { bestT = t; hit = { p, pt, f }; }
      }
    }
    const end = hit ? hit.pt : edge ? edge.pt : { x: L.x + vx * roll, y: L.y + vy * roll };
    if (!hit && !edge) {
      // Ball bleibt liegen: Wer zuerst da ist, nimmt ihn auf
      const p = active.filter(q => !(offs.has(q.id) && q.team === kt)).reduce((a, q) => (dist(q, end) / q.spd < dist(a, end) / a.spd ? q : a));
      hit = { p, pt: end, f: 1 };
    }
    const mv: [PlayerState, Vec][] = active.map(p => [p, inField(stepToward(p, end, p.spd * Tr * (hit?.p === p ? 2 : 0.8)))] as [PlayerState, Vec]);
    if (hit) mv.push([hit.p, { x: clamp(hit.pt.x, 0.5, W - 0.5), y: clamp(hit.pt.y, 0.5, H - 0.5) }]);
    this.anim(Math.max(450, 350 + Tr * 600), mv, { to: { x: end.x, y: edge?.why === 'touch' ? (end.y <= 0 ? -1.2 : H + 1.2) : end.y }, h: 0.35 }, 'out');
    if (edge) {
      if (edge.why === 'dead') {
        // Law 21.11: Ball vom Gegner ins Malfeld gekickt und tot → 22-m-Drop-out für das verteidigende Team
        const defTeam: TeamId = edge.pt.x >= W / 2 ? 'g' : 'h';
        this.log(`Der Ball rollt im Malfeld ins Aus oder über die Tot-Linie: 22-m-Drop-out für ${this.s.teamNames[defTeam]} (Law 21).`);
        return this.dropOut(defTeam);
      }
      const side = edge.pt.y <= 0 ? 0 : H;
      // 50:22 (Law 18): Kick aus der eigenen Hälfte, Aufsprung im Feld, ins Aus in der gegnerischen 22, kein Restart
      const ownHalf = kt === 'h' ? from.x <= HALFWAY : from.x >= HALFWAY;
      const opp22 = kt === 'h' ? edge.pt.x >= OPP_22 : edge.pt.x <= MARK_LINE;
      const notBack = kt === 'g' || !this.s.flags.takenHalf;
      if (!o.restart && ownHalf && opp22 && notBack) {
        this.banner('50:22');
        this.log(`50:22! Der Ball springt in der gegnerischen 22 ins Aus: Einwurf ${this.s.teamNames[kt]}.`, kt === 'h' ? 'ok' : 'bad');
        return this.lineout(edge.pt.x, side, kt);
      }
      this.log('Der Ball springt ins Seitenaus: Lineout, wo er ins Aus ging, Einwurf für das nicht kickende Team.');
      return this.lineout(edge.pt.x, side, opp);
    }
    const h = hit!;
    const pr = this.d6(), ok = pr + h.p.bsi >= 4;
    this.log(`Nr. ${h.p.n} ${h.p.team === 'h' ? '' : '(Gast) '}${h.p.name} nimmt den springenden Ball auf: W6 ${pr} + Ballsicherheit ${h.p.bsi} gegen 4.`, ok === (h.p.team === 'h') ? 'ok' : 'bad');
    if (ok) this.hold(h.p.id);
    return this.gathered(h.p, k, h.pt, ok ? 'secured' : 'knock');
  }

  /** Versuch (5) und sichtbare Erhöhung in Linie mit der Ablage (Law 8), danach Anstoß. */
  tryScored(c: PlayerState): void {
    this.s.flags.adv = null;
    this.s.score.h += 5; this.scoreEv();
    this.banner('TRY!');
    this.log(`Try! Nr. ${c.n} ${c.name} legt ab. +5`, 'ok');
    this.wait(1200);
    const gy = clamp(c.y, 5, 65), spot = { x: TRY - 15, y: gy }, k = this.P('h10');
    const f = conversionFormation(spot, k.id, this.team('h'), this.team('g'));
    this.anim(1100, this.formationMoves(f), { to: spot, h: 0 });
    const gw = goalWind(this.s.wind, spot), off = Math.abs(gy - 35), diff = 4 + Math.floor(off / 9) + gw.pen;
    this.log(`Conversion in Linie mit der Ablage, ${Math.round(off)} m neben der Mitte. ${windText(this.s.wind)}`);
    const r = this.duel({
      title: 'Conversion',
      a: { who: `Nr. 10 ${k.name}`, stat: 'Kicken', bonus: k.kck },
      b: { who: `Winkel ${Math.round(off)} m${gw.pen ? `, Wind +${gw.pen}` : ''}`, fixed: diff },
      tie: 'a', win: 'Conversion sitzt! +2', lose: 'Conversion verfehlt.',
    });
    this.anim(420, [[k, { x: spot.x - 0.7, y: spot.y - 0.4 }]], undefined, 'in');
    const miss = (gw.wd.y >= 0 ? 1 : -1) * (4 + this.rnd() * 3);
    this.anim(950, [], { to: { x: TRY + 2, y: 35 + (r.win ? clamp(gw.wd.y * 0.3, -2, 2) : miss) }, h: 2.2 });
    if (r.win) { this.s.score.h += 2; this.scoreEv(); this.banner('+2 CONVERSION'); }
    this.log(r.win ? 'Conversion erfolgreich. +2' : 'Conversion verfehlt.', r.win ? 'ok' : undefined);
    this.wait(700);
    return this.kickoff(false);
  }
}
