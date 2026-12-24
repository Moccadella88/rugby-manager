/**
 * Spielzüge (Set-Plays) und Pod-System: Regeln und Prüfungen, die Client und Server gleich anwenden.
 */
import { dist } from '../geometry.ts';
import { moraleBonus } from '../fans.ts';
import { kickRange, passRange, type PlayerState, type TeamId } from '../players.ts';
import { RuleError, canPass, findPlayer, interceptChance, type MenuAction } from './rules.ts';
import type { MatchState, MaulState, SetPlay } from './types.ts';

/** Loop: Partner höchstens so weit weg (kurzer Pass, damit das Herumlaufen klappt). */
export const LOOP_MAX = 12;
/** Crosslauf: Partner höchstens so weit weg. */
export const CROSS_MAX = 10;

/**
 * Pods im 1-3-3-1: zwei Dreiergruppen in der Mitte, je ein Stürmer an den Rändern (6 und 7).
 * Der erste Spieler ist der Pod-Führer, der den Ball vom Gedrängehalb bekommt.
 */
export const POD_GROUPS: readonly (readonly number[])[] = [[2, 1, 3], [8, 4, 5]];

/** Teamskill ab dem das Pod-System freigeschaltet ist (Mittel aller Fertigkeitswerte 0–3 der Spieler auf dem Feld). */
export const POD_SKILL_MIN = 1.6;
/**
 * Demo: Pods sind immer aktiv. Für später: auf false setzen, dann entscheidet der Teamskill
 * (siehe podSystem), z. B. Profi-Teams ja, schwache Breitensport-Teams nein.
 */
export const DEMO_PODS_ALWAYS = true;

const SKILLS = ['str', 'tck', 'pas', 'kck', 'sst', 'bsi', 'fng'] as const;

/** Teamskill: Mittelwert aller Fertigkeitswerte (ohne Tempo) der Spieler auf dem Feld, eine Nachkommastelle. */
export function teamSkill(players: PlayerState[]): number {
  const ps = players.filter(p => !p.off);
  if (!ps.length) return 0;
  const sum = ps.reduce((a, p) => a + SKILLS.reduce((b, k) => b + p[k], 0), 0);
  return Math.round((sum / (ps.length * SKILLS.length)) * 10) / 10;
}

export interface PodSystemInfo {
  skill: number;
  min: number;
  /** Teamskill reicht aus */
  unlocked: boolean;
  /** Pods werden tatsächlich gespielt (Demo: immer) */
  active: boolean;
}

export function podSystem(s: MatchState, team: TeamId = 'h'): PodSystemInfo {
  const skill = teamSkill(s.players.filter(p => p.team === team));
  const unlocked = skill >= POD_SKILL_MIN;
  return { skill, min: POD_SKILL_MIN, unlocked, active: DEMO_PODS_ALWAYS || unlocked };
}

/** Pod, zu dem ein Spieler gehört (Spieler-IDs, Führer zuerst), sonst null. */
export function podOf(id: string): string[] | null {
  const n = Number(id.slice(1));
  const g = POD_GROUPS.find(p => p.includes(n));
  return g ? g.map(k => id[0] + k) : null;
}

/** Freier Ballbesitz für Heim: kein Kontakt, kein Frei- oder Straftritt. */
export function canStartPlay(s: MatchState): boolean {
  const c = s.players.find(p => p.id === s.carrier);
  const f = s.flags;
  // Spielzüge gehen immer bei eigenem Ballbesitz, auch im Kontakt und nach Antippen eines Frei- oder Penaltys; es müssen nur genug Partner bereitstehen
  return !!c && c.team === 'h' && !c.off && s.ball.held === c.id && !f.ground;
}

/** Spielzüge (Loop, Crosslauf, Cross-Kick) brauchen Platz: kein freier Gegner in diesem Umkreis um den Ballträger */
export const PLAY_SPACE = 5;
/** Nächster freier Gegner (nicht im Ruck oder Maul gebunden, nicht vom Platz gestellt) und seine Entfernung */
export function nearestThreat(s: MatchState, id: string): { p: PlayerState; d: number } | null {
  const c = s.players.find(p => p.id === id);
  if (!c) return null;
  const bound = new Set(s.flags.bound ?? []);
  let best: { p: PlayerState; d: number } | null = null;
  for (const p of s.players) if (p.team !== c.team && !p.off && !bound.has(p.id)) { const d = dist(p, c); if (!best || d < best.d) best = { p, d }; }
  return best;
}
export const hasPlaySpace = (s: MatchState, id: string): boolean => (nearestThreat(s, id)?.d ?? 99) > PLAY_SPACE;

/** Spielstand aus Sicht des Spielers via, der den Ball per Pass bekommt und dann den Spielzug startet */
export function playState(s: MatchState, via?: string): MatchState {
  if (!via) return s;
  return { ...s, carrier: via, ball: { ...s.ball, held: via }, flags: { ...s.flags, contact: null, pen: null, fk: null, ground: null } };
}

/** Steht der Ballträger am Ruck (direkt bei gebundenen Spielern)? */
export function atRuck(s: MatchState): boolean {
  const c = s.players.find(p => p.id === s.carrier);
  if (!c) return false;
  const r = s.flags.ruckAt;
  if (r && dist(c, r) <= 3) return true;
  return !!s.flags.bound?.length && s.flags.bound.some(id => id !== c.id && dist(findPlayer(s, id), c) <= 4);
}

/**
 * Pick & Go: Nur der letzte Spieler, der hinten am Ruck gebunden ist, nimmt den Ball auf (der Ball liegt zu seinen Füßen).
 * Der getackelte Spieler am Boden (zuerst gebunden) und der Gedrängehalb kommen nicht in Frage.
 */
export const pickGoPartners = (s: MatchState): PlayerState[] => {
  if (!atRuck(s)) return [];
  const home = (s.flags.bound ?? []).filter(id => id[0] === 'h');
  const last = home.slice(1).filter(id => id !== s.carrier).at(-1);
  const p = last ? s.players.find(x => x.id === last) : undefined;
  return p && !p.off ? [p] : [];
};

/**
 * Ausbruch der Nr. 8 aus dem Scrum (Law 19): Der Ball liegt am Fuß der gebundenen Nr. 8, die 9 steht dahinter
 * und rückt als Anspielstation heraus. Nur am Scrum; am Ruck gibt es Pick & Go des letzten Spielers oder die 9 spielt.
 * Liefert die 8 oder nichts.
 */
export const eightBreakPartner = (s: MatchState): PlayerState | undefined => {
  if (!s.flags.scrumOpen || s.ball.held !== 'h9' || s.carrier !== 'h9') return undefined;
  const e8 = s.players.find(p => p.team === 'h' && p.n === 8 && !p.off);
  return e8 && (s.flags.bound ?? []).includes(e8.id) ? e8 : undefined;
};

/**
 * Ausbruch aus dem eigenen Maul (Law 16): erst wenn der Maul steht (mindestens ein Schub). Der Ball geht zum letzten
 * gebundenen Spieler, der wie die 8 im Scrum links oder rechts ausbricht; der zweitletzte löst sich mit als Partner.
 */
export function maulBreakers(s: MatchState, mo: MaulState): { carrier: string; partner: string } | null {
  if (!mo.drives) return null;
  const back = mo.pack.map(id => findPlayer(s, id)).filter(p => p && !p.off).sort((a, b) => a.x - b.x);
  return back.length >= 2 ? { carrier: back[0].id, partner: back[1].id } : null;
}

/** Empfänger eines Passes, die danach einen Spielzug starten können */
export function viaReceivers(s: MatchState): PlayerState[] {
  if (!canStartPlay(s)) return [];
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => canPass(c, p) && !s.flags.bound?.includes(p.id) && hasPlaySpace(s, p.id));
}

export const loopPartners = (s: MatchState): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => canPass(c, p) && dist(c, p) <= Math.min(LOOP_MAX, passRange(c)));
};

export const crossPartners = (s: MatchState): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => canPass(c, p) && dist(c, p) <= CROSS_MAX);
};

/** Cross-Kick: Jäger ist ein Back, mindestens so weit seitlich vom Kicker und onside (neben oder hinter dem Ball) */
export const CROSSKICK_MIN_WIDE = 15;
export const crossKickTargets = (s: MatchState): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => p.team === 'h' && !p.off && p !== c && p.n >= 9 && p.x <= c.x + 0.5 && Math.abs(p.y - c.y) >= CROSSKICK_MIN_WIDE && Math.abs(p.y - c.y) <= kickRange(c) - 5 && !s.flags.bound?.includes(p.id));
};

/** Mögliche Empfänger außen beim Dummy mit Pass (nicht der Crossläufer). */
export const dummyPassTargets = (s: MatchState, partner: string): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => p.id !== partner && canPass(c, p));
};

/** Aktive Pods, wenn der Gedrängehalb nach dem Ruck den Ball hat. */
export function activePods(s: MatchState): string[][] {
  const f = s.flags;
  if (!f.pods || !canStartPlay(s)) return [];
  return f.pods;
}

/** Empfänger für Pop-Pass (Pod-Partner) oder Pass hinter den Pod (Hintermannschaft). */
export function podTargets(s: MatchState, pod: number, option: 'pop' | 'back' | 'behind'): PlayerState[] {
  const ids = activePods(s)[pod];
  if (!ids) return [];
  const lead = findPlayer(s, ids[0]);
  if (option === 'pop') return ids.slice(1).map(id => findPlayer(s, id)).filter(p => !p.off);
  // Hinter den Pod: nur Backs auf der Seite, von der der Ball auf den Pod gespielt wird. Sie hinterlaufen den Pod zur anderen Seite.
  const nine = findPlayer(s, s.carrier), mates = ids.map(id => findPlayer(s, id));
  const cy = mates.reduce((a, p) => a + p.y, 0) / mates.length, from = Math.sign(nine.y - cy) || 1;
  return s.players.filter(p => p.team === 'h' && !p.off && p.n >= 9 && p.id !== s.carrier && p.x <= lead.x + 0.5 && dist(lead, p) <= passRange(lead) + 2 && (p.y - cy) * from > 0);
}

/** Prüft einen Spielzug. Wirft RuleError mit deutscher Meldung. */
export function validateSetPlay(s: MatchState, sp: SetPlay): SetPlay {
  if (!canStartPlay(s)) throw new RuleError('Spielzüge gehen nur bei eigenem Ballbesitz.');
  if ('via' in sp && sp.via) {
    if (!viaReceivers(s).some(p => p.id === sp.via)) throw new RuleError('Spielzug nach Pass: Der Empfänger muss anspielbar sein (seitlich oder hinter dem Ballträger, in Passweite).');
    const { via, ...rest } = sp;
    return { ...validateSetPlay(playState(s, via), rest as SetPlay), via } as SetPlay;
  }
  const has = (list: PlayerState[], id?: string) => !!id && list.some(p => p.id === id);
  if ((sp.play === 'loop' || sp.play === 'cross' || sp.play === 'crosskick') && !hasPlaySpace(s, s.carrier)) {
    const t = nearestThreat(s, s.carrier)!;
    throw new RuleError(`Kein Platz für den Spielzug: Weiß Nr. ${t.p.shirt ?? t.p.n} steht nur ${String(Math.round(t.d * 10) / 10).replace('.', ',')} m entfernt. Spielzüge brauchen mindestens ${PLAY_SPACE} m Abstand zum nächsten Gegner.`);
  }
  switch (sp.play) {
    case 'loop':
      if (!has(loopPartners(s), sp.partner)) throw new RuleError(`Loop: Partner muss neben oder hinter dem Ballträger stehen, höchstens ${LOOP_MAX} m entfernt.`);
      return { play: 'loop', partner: sp.partner };
    case 'cross':
      if (!has(crossPartners(s), sp.partner)) throw new RuleError(`Crosslauf: Partner muss neben oder hinter dem Ballträger stehen, höchstens ${CROSS_MAX} m entfernt.`);
      if (!['give', 'dummy', 'dummyPass'].includes(sp.option)) throw new RuleError('Unbekannte Crosslauf-Option.');
      if (sp.option === 'dummyPass') {
        if (!has(dummyPassTargets(s, sp.partner), sp.to)) throw new RuleError('Dummy mit Pass: Wähle einen anspielbaren Mitspieler außen.');
        return { play: 'cross', partner: sp.partner, option: 'dummyPass', to: sp.to };
      }
      return { play: 'cross', partner: sp.partner, option: sp.option };
    case 'pickgo':
      if (!has(pickGoPartners(s), sp.partner)) throw new RuleError('Pick & Go: Nur der letzte Spieler, der hinten am Ruck gebunden ist, kann den Ball aufnehmen.');
      return { play: 'pickgo', partner: sp.partner };
    case 'eight': {
      const e = eightBreakPartner(s);
      if (!e || e.id !== sp.partner) throw new RuleError('Ausbruch der 8: Nur am Scrum, die 9 hat den Ball und die Nr. 8 ist noch gebunden.');
      if (sp.option !== 'pass' && sp.option !== 'dummy') throw new RuleError('Unbekannte Option.');
      if (sp.dir !== undefined && sp.dir !== -1 && sp.dir !== 1) throw new RuleError('Ausbruch der 8: Seite links oder rechts wählen.');
      return { play: 'eight', partner: e.id, option: sp.option, ...(sp.dir ? { dir: sp.dir } : {}) };
    }
    case 'crosskick':
      if (!has(crossKickTargets(s), sp.partner)) throw new RuleError(`Cross-Kick: Der Jäger muss ein Back sein, mindestens ${CROSSKICK_MIN_WIDE} m seitlich vom Kicker, neben oder hinter dem Ball und in Kickweite.`);
      if ((sp.x === undefined) !== (sp.y === undefined) || (sp.x !== undefined && (!Number.isFinite(sp.x) || !Number.isFinite(sp.y)))) throw new RuleError('Cross-Kick: Ungültiges Ziel.');
      return sp.x !== undefined ? { play: 'crosskick', partner: sp.partner, x: sp.x, y: sp.y } : { play: 'crosskick', partner: sp.partner };
    case 'pod': {
      const pods = activePods(s);
      if (!pods.length) throw new RuleError('Pod-Spielzüge gibt es direkt nach einem gewonnenen Ruck.');
      if (pods.some(g => g.includes(s.carrier))) throw new RuleError('Den Pod-Spielzug startet der Gedrängehalb am Ruck.');
      if (!Number.isInteger(sp.pod) || !pods[sp.pod]) throw new RuleError('Diesen Pod gibt es nicht.');
      if (sp.option === 'crash') return { play: 'pod', pod: sp.pod, option: 'crash' };
      if (sp.option !== 'pop' && sp.option !== 'back' && sp.option !== 'behind') throw new RuleError('Unbekannte Pod-Option.');
      if (!has(podTargets(s, sp.pod, sp.option), sp.to)) throw new RuleError(sp.option === 'pop' ? 'Pop-Pass nur auf einen Partner im Pod.' : 'Pass hinter den Pod: Wähle einen Spieler der Hintermannschaft hinter dem Pod.');
      return { play: 'pod', pod: sp.pod, option: sp.option, to: sp.to };
    }
  }
  throw new RuleError('Unbekannter Spielzug.');
}

/** Spielzug-Knöpfe für die Aktionsleiste, wenn genau der Ballträger ausgewählt ist. */
export function setPlayActions(s: MatchState, ids: string[]): MenuAction[] {
  // Passempfänger ausgewählt: Pass vom Ballträger, dann startet er den Spielzug
  if (ids.length === 1 && ids[0] !== s.carrier && viaReceivers(s).some(p => p.id === ids[0])) {
    const sv = playState(s, ids[0]), c = findPlayer(s, s.carrier), v = findPlayer(s, ids[0]);
    const pre = `Pass Nr. ${c.shirt ?? c.n} → Nr. ${v.shirt ?? v.n}, dann`;
    const out: MenuAction[] = [];
    if (!hasPlaySpace(sv, ids[0])) return out;
    if (loopPartners(sv).length) out.push({ id: 'vplay_loop', label: `${pre} Loop` });
    if (crossPartners(sv).length) out.push({ id: 'vplay_cross', label: `${pre} Crosslauf` });
    if (crossKickTargets(sv).length) out.push({ id: 'vplay_crosskick', label: `${pre} Cross-Kick` });
    return out;
  }
  if (ids.length !== 1 || ids[0] !== s.carrier || !canStartPlay(s)) return [];
  const out: MenuAction[] = [];
  { const pg = pickGoPartners(s)[0]; if (pg) out.push({ id: 'play_pickgo', label: `Pick & Go (Nr. ${pg.shirt ?? pg.n}, hinten am Ruck)` }); }
  const pods = activePods(s);
  if (pods.length && !pods.some(g => g.includes(s.carrier))) pods.forEach((g, i) => out.push({ id: `pod_${i}`, label: `Pod ${g.map(id => id.slice(1)).join('-')}` }));
  // Loop, Crosslauf und Cross-Kick brauchen Platz (kein freier Gegner in 5 m)
  if (!hasPlaySpace(s, s.carrier)) return out;
  if (loopPartners(s).length) out.push({ id: 'play_loop', label: 'Spielzug: Loop' });
  if (crossPartners(s).length) out.push({ id: 'play_cross', label: 'Spielzug: Crosslauf' });
  if (crossKickTargets(s).length) out.push({ id: 'play_crosskick', label: 'Spielzug: Cross-Kick' });
  return out;
}

/* ---------- Gebundene Spieler und Pods ---------- */

/**
 * Pods der neuen Phase: die festen Pod-Gruppen ohne gebundene (Ballträger, Ruck-Spieler) oder vom Platz gestellte Stürmer.
 * Ein Pod braucht mindestens 2 freie Spieler; der erste freie Spieler wird Pod-Führer.
 */
/** Durchbruchstärke für die Wahl des Pod-Ballempfängers: Kraft, Tempo, Gewicht und Side-Step */
export const breakPower = (p: PlayerState): number => p.str + (p.spd - 6) * 0.25 + Math.max(-1, Math.min(1, (p.wt - 100) / 30)) + p.sst * 0.3;

export function formPods(players: PlayerState[], bound: readonly string[] = [], team: TeamId = 'h'): string[][] {
  const free = (id: string) => !bound.includes(id) && !players.find(p => p.id === id)?.off;
  return POD_GROUPS.map(g => g.map(n => team + n).filter(free)).filter(g => g.length >= 2);
}

/* ---------- Abwehr bei Ruck und Maul des Gasts ---------- */

/** Ab dieser Tackletechnik (Bonus, entspricht etwa Bewertung 80) ist ein Spieler ein Jackal-Spezialist (+1) */
export const JACKAL_TCK = 2.4;

/** Höchstzahl zusätzlicher Heim-Spieler im Ruck des Gasts */
export const RUCK_COMMIT_MAX = 3;
/** Höchstzahl Heim-Stürmer gegen einen Maul */
export const MAUL_COMMIT_MAX = 6;
/** Unterstützer an Ruck und Maul: Nur wer die Distanz in dieser Zeit (Sekunden) überbrückt, steht zur Verfügung */
export const SUPPORT_SECONDS = 3;
/** Schafft der Spieler mit seinem Tempo den Weg zum Ruck in SUPPORT_SECONDS? */
export function canSupport(p: PlayerState, at: { x: number; y: number }): boolean {
  return dist(p, at) <= p.spd * SUPPORT_SECONDS;
}
/** Höchstzahl der Gast-Unterstützer am eigenen Ruck */
export const GUEST_RUCK_MAX = 4;

/**
 * Wer bei n zusätzlichen Spielern in Ruck oder Maul geht: die nächsten freien Heim-Spieler (beim Maul nur Stürmer).
 * Client und Engine nutzen dieselbe Auswahl.
 */
export function commitHelpers(s: MatchState, n: number): PlayerState[] {
  const rd = s.flags.ruckDef;
  if (!rd) return [];
  const at = { x: rd.x, y: rd.y };
  return s.players
    // Nur wer auf der eigenen Seite steht (onside), darf von hinten in Ruck oder Maul eintreten (Law 15/16)
    .filter(p => p.team === 'h' && !p.off && p.id !== rd.tackler && canSupport(p, at) && p.x <= at.x + 1 && (rd.kind === 'ruck' || p.n <= 8))
    .sort((a, b) => dist(a, at) - dist(b, at))
    .slice(0, Math.max(0, n));
}

/**
 * Gast-Unterstützer am eigenen Ruck: wer schon dicht dran ist (bis 5 m, höchstens 3) geht rein. Schickt Heim n Spieler,
 * schickt der Gast innerhalb der 3 Sekunden weitere nach, um den Ball zu sichern (nur wer es rechtzeitig schafft, höchstens 4).
 */
export function guestRuckers(s: MatchState, carrier: PlayerState, homeN = 0): PlayerState[] {
  const ok = s.players.filter(p => p.team === 'g' && !p.off && p !== carrier && p.x >= carrier.x - 1 && canSupport(p, carrier))
    .sort((a, b) => dist(a, carrier) - dist(b, carrier));
  const close = Math.min(3, ok.filter(p => dist(p, carrier) <= 5).length);
  // Die Angreifer reagieren später als die Verteidiger, die zuerst am Ball sind: etwa einer nach je zwei Heim-Spielern
  return ok.slice(0, Math.min(GUEST_RUCK_MAX, Math.max(close, Math.ceil(homeN / 2) + 1)));
}

/** Wahrscheinlichkeit, dass W6 + a echt größer ist als W6 + b */
export function beatChance(a: number, b: number): number {
  let k = 0;
  for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) if (x + a > y + b) k++;
  return k / 36;
}

/** Werte des Ruck-Duells, wenn Heim n Spieler dazuschickt: Heim (Jackal) gegen Gast (Ballbesitz +2). */
export function ruckDefenseBonus(s: MatchState, n: number): { home: number; guest: number } {
  const rd = s.flags.ruckDef!;
  const c = s.players.find(p => p.id === rd.carrier)!;
  const tk = rd.tackler ? s.players.find(p => p.id === rd.tackler) : undefined;
  const helpers = commitHelpers(s, n);
  const jackal = [...(tk ? [tk] : []), ...helpers].some(p => p.tck >= JACKAL_TCK) ? 1 : 0;
  return { home: helpers.length + jackal, guest: guestRuckers(s, c, helpers.length).length + 2 };
}

/** Werte des Maul-Duells: Gast schiebt mit der ganzen Packung (+4, dazu Gewichtsvorteil), Heim mit n Stürmern. */
export function maulDefenseBonus(s: MatchState, n: number): { home: number; guest: number } {
  const kg = (t: TeamId) => s.players.filter(p => p.team === t && p.n <= 8 && !p.off).reduce((a, p) => a + p.wt, 0);
  const edge = Math.min(2, Math.max(0, Math.round((kg('g') - kg('h')) / 30)));
  return { home: commitHelpers(s, n).length, guest: 4 + edge };
}

export interface CommitOption { n: number; chance: number; label: string }

/** Auswahl für die Heim-Abwehr: je Anzahl die Chance auf Ballgewinn (Ruck) oder auf das Stoppen des Mauls. */
export function commitOptions(s: MatchState): CommitOption[] {
  const rd = s.flags.ruckDef;
  if (!rd) return [];
  const max = Math.min(rd.max, commitHelpers(s, 99).length);
  const out: CommitOption[] = [];
  for (let n = 0; n <= max; n++) {
    const b = rd.kind === 'ruck' ? ruckDefenseBonus(s, n) : maulDefenseBonus(s, n);
    const chance = rd.kind === 'maul' && n === 0 ? 0 : beatChance(b.home + moraleBonus(s.crowd, 'h'), b.guest + moraleBonus(s.crowd, 'g'));
    out.push({ n, chance, label: n === 0 ? (rd.kind === 'ruck' ? 'Keiner, Linie halten' : 'Nicht binden') : `${n} Spieler` });
  }
  return out;
}

/** Blitz der Heim-Abwehr nach einem Ruck des Gasts: Raum (Linie schießt vor) oder Ball (ein Verteidiger fängt den Pass raus) */
export type Blitz = 'space' | 'ball';

/**
 * Erwarteter erster Pass des Gasts vom Ruck (auf die Nr. 10 oder den nächsten Back dahinter) und der Verteidiger
 * mit der besten Chance, ihn rauszufangen. Nur eine Schätzung: Welchen Pass der Gast spielt, entscheidet er erst nach dem Ruck.
 */
export function blitzBallOption(s: MatchState): { id: string; to: string; chance: number } | null {
  const rd = s.flags.ruckDef;
  if (!rd || rd.kind !== 'ruck') return null;
  const at = { x: rd.x, y: rd.y }, bound = new Set(s.flags.bound ?? []);
  const backs = s.players.filter(p => p.team === 'g' && !p.off && !bound.has(p.id) && p.id !== rd.carrier && p.x >= at.x - 0.3 && p.n >= 9);
  const rec = backs.find(p => p.n === 10) ?? backs.sort((a, b) => dist(a, at) - dist(b, at))[0];
  if (!rec) return null;
  let best: { id: string; to: string; chance: number } | null = null;
  for (const d of s.players.filter(p => p.team === 'h' && !p.off && !bound.has(p.id) && p.id !== rd.tackler)) {
    const c = interceptChance(d, at, rec, s.crowd).chance;
    if (!best || c > best.chance) best = { id: d.id, to: rec.id, chance: c };
  }
  return best;
}
