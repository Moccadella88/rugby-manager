import { passSideMalus } from './sides.ts';
import { colorText } from '../colors.ts';
import { moraleBonus, type Crowd } from '../fans.ts';
/**
 * Regelprüfungen, die Client (Menü, Hinweise) und Server (Validierung) gleich anwenden.
 */
import { H, MARK_LINE, POSTS, TRY, W } from '../constants.ts';
import { clamp, dist, inField, stepToward, type Vec } from '../geometry.ts';
import { dropKickRange, freeKickRange, kickRange, passRange, ratingOf, speedOf, type PlayerState, type TeamId } from '../players.ts';
import type { ContactHow, MatchState, Order } from './types.ts';

/**
 * Kick abblocken (Charge-down): Ein Gegner in bis zu 3 m kann einen Kick aus dem Spiel blocken, je näher, desto eher.
 * Höchstens 35 % (Grubber 25 %, er geht flach und schnell vom Fuß). Gebundene Spieler (Ruck) blocken nicht.
 */
export const BLOCK_RANGE = 3, BLOCK_MAX = 0.35, BLOCK_GRUB = 0.25;
export function kickBlockChance(s: Pick<MatchState, 'players'>, k: PlayerState, grub: boolean, bound: readonly string[] = []): number {
  const opp = s.players.filter(p => p.team !== k.team && !p.off && !bound.includes(p.id));
  if (!opp.length) return 0;
  const d = Math.min(...opp.map(p => dist(p, k)));
  if (d >= BLOCK_RANGE) return 0;
  return Math.round((grub ? BLOCK_GRUB : BLOCK_MAX) * (1 - d / BLOCK_RANGE) * 100) / 100;
}
const blockNote = (c: number): string => (c > 0 ? ` · Block-Risiko ${Math.round(c * 100)} %` : '');

export class RuleError extends Error {
  constructor(msg: string) { super(colorText(msg)); }
}

export const findPlayer = (s: MatchState, id: string): PlayerState => {
  const p = s.players.find(q => q.id === id);
  if (!p) throw new RuleError(`Unbekannter Spieler ${id}`);
  return p;
};

/** Pass nur seitlich oder nach hinten (Law 11), innerhalb der Passweite. */
export const canPass = (c: PlayerState, r: PlayerState): boolean =>
  r.team === 'h' && r !== c && !r.off && r.x <= c.x + 0.5 && dist(c, r) <= passRange(c);

/** Offload im Kontakt: Mitspieler bis 6 m, nicht vor dem Ballträger. */
export const canOffload = (c: PlayerState, r: PlayerState): boolean =>
  r.team === 'h' && r !== c && !r.off && r.x <= c.x + 0.5 && dist(c, r) <= 6;

/**
 * Passschwierigkeit nach Distanz, stufenlos: Je kürzer der Pass, desto sicherer kommt er an.
 * 3 m ≈ 1,0 · 10 m ≈ 2,2 · 20 m ≈ 3,8 · 30 m ≈ 5,5
 */
/** Grubber vom Boden: kurzer Flachkick, höchstens so weit */
export const grubRange = (p: PlayerState): number => Math.round(Math.min(kickRange(p), 18 + p.kck * 3));

export const passDifficulty = (d: number): number => Math.round((0.5 + d / 6) * 10) / 10;

/** Kurzer Pass unter 5 m: immer ein Bonus auf das Ankommen */
export const SHORT_PASS = 5;
export const SHORT_PASS_BONUS = 0.5;
export const shortPassBonus = (d: number): number => (d < SHORT_PASS ? SHORT_PASS_BONUS : 0);

/** Chance, dass ein Pass ankommt (W6 + Passen + Ballsicherheit gegen W6 + Schwierigkeit, Gleichstand für den Passgeber). */
/** Im Stand gefangen: Der Ball ist leichter zu kontrollieren, der folgende Pass oder Kick wird genauer */
export const STAND_BONUS = 0.5;
/**
 * Grundsicherheit eines Passes: Profis lassen nur wenige Pässe fallen (World Rugby: rund 275 Pässe und etwa 20 Handling-Fehler je Spiel).
 * Zählt immer für den Passgeber.
 */
export const PASS_BASE = 1.5;

export const passChance = (s: MatchState, c: PlayerState, r: PlayerState, at: Vec, inRun: boolean, chained = false): number => {
  const d = dist(c, at), near = s.players.some(g => g.team !== c.team && !g.off && dist(g, at) < 6);
  const a = PASS_BASE + c.pas + r.bsi + (chained ? STAND_BONUS : 0) + shortPassBonus(d) + moraleBonus(s.crowd, c.team), b = passDifficulty(d) + (near ? 1 : 0) + (inRun ? 1 : 0) + passSideMalus(c, c.team, c, at);
  let ok = 0;
  for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) if (Math.round((x + a) * 10) >= Math.round((y + b) * 10)) ok++;
  return ok / 36;
};

/**
 * Vorpass-Risiko (Law 11): Ein flach gespielter Pass kann versehentlich nach vorn gehen. Steht der Empfänger flach
 * (auf Höhe des Passgebers), ist das Risiko am größten, beim Pass in den Lauf noch etwas höher. Je tiefer er steht,
 * desto kleiner wird es, ab FWD_SAFE m Tiefe ist es weg.
 */
export const FWD_BASE = 0.05, FWD_RUN = 0.04, FWD_SAFE = 4;
export const forwardPassRisk = (from: Vec, at: Vec, team: TeamId, inRun: boolean): number => {
  const depth = (from.x - at.x) * (team === 'h' ? 1 : -1);
  return (FWD_BASE + (inRun ? FWD_RUN : 0)) * Math.min(1, Math.max(0, 1 - depth / FWD_SAFE));
};

/** Tackletechnik bringt dem Tackler beim Durchbrechen immer diesen Zusatzbonus */
export const TACKLE_TECH_BONUS = 0.5;
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Durchbrechen: Ballträger (Kraft + Tempo + Gewichtsvorteil) gegen Tackler (Kraft + Tackletechnik + Technikbonus + Gewichtsvorteil).
 * Tempo: −1 bei Wert 1, 0 bei 50, +1 bei 100 (mit Müdigkeit). Gewicht: ±1 je 30 kg Unterschied, höchstens ±1.
 */
/** Tempo als Bonus −1 bis +1 (Wert 50 neutral); Müdigkeit (geringeres aktuelles Tempo) senkt ihn anteilig */
export function tempoBonus(c: PlayerState): number {
  const tr = ratingOf(c, 'spd') * (c.rt ? Math.min(1, c.spd / speedOf(c.rt.spd)) : 1);
  return r1(clamp((tr - 50) / 50, -1, 1));
}

/** Blitz (Ball): Mindestwert, den W6 + Bonus erreichen muss, um den Pass rauszufangen */
export const INTERCEPT_NEED = 6;
/** Je so viele Meter bis zum Passweg −1 */
export const INTERCEPT_M = 4;

/** Wo und wie gut ein Verteidiger einen Pass von from nach to rausfangen kann: Entfernung + Tempo + Ballsicherheit */
export function interceptChance(d: PlayerState, from: Vec, to: Vec, crowd?: Crowd): { chance: number; bonus: number; at: Vec; dist: number } {
  // Nächster Punkt auf dem Passweg (nicht direkt an den Händen des Passgebers)
  const vx = to.x - from.x, vy = to.y - from.y, l2 = vx * vx + vy * vy || 1;
  const t = clamp(((d.x - from.x) * vx + (d.y - from.y) * vy) / l2, 0.3, 1);
  const at = { x: from.x + vx * t, y: from.y + vy * t }, dd = dist(d, at);
  const bonus = r1(d.bsi + tempoBonus(d) - dd / INTERCEPT_M + moraleBonus(crowd, d.team));
  let ok = 0;
  for (let x = 1; x <= 6; x++) if (x + bonus >= INTERCEPT_NEED) ok++;
  return { chance: ok / 6, bonus, at, dist: dd };
}

export function powerBonus(c: PlayerState, d: PlayerState, edge = 0): { a: number; b: number; tempo: number; weight: number } {
  const tempo = tempoBonus(c);
  const w = clamp((c.wt - d.wt) / 30, -1, 1);
  const weight = r1(w);
  return { a: r1(c.str + tempo + Math.max(0, weight) + edge), b: r1(d.str + d.tck + TACKLE_TECH_BONUS + Math.max(0, -weight)), tempo, weight };
}

/** Wahrscheinlichkeit, dass der Durchbruch gelingt (Gleichstand gewinnt der Tackler) */
/** Crash-Ball aus dem Pod: Schwung und Unterstützung geben +0,5 beim Durchbrechen */
export const CRASH_BONUS = 0.5;
/** Durchbrechen misslingt: Risiko, den Ball im Tackling zu verlieren (bei klar verlorenem Duell höher). Kontrolliert zu Boden hat dieses Risiko nicht. */
export const TACKLE_LOSS = 0.06, TACKLE_LOSS_BIG = 0.14;

export function breakChance(c: PlayerState, d: PlayerState, edge = 0, crowd?: Crowd): number {
  const pb = powerBonus(c, d, edge), a = pb.a + moraleBonus(crowd, c.team), b = pb.b + moraleBonus(crowd, d.team);
  let ok = 0;
  for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) if (Math.round((x + a) * 10) > Math.round((y + b) * 10)) ok++;
  return ok / 36;
}

/** Höchstens so viele Pässe in einer Kette pro Zug (z. B. 9 → 10 → 12 → 13). */
export const MAX_CHAIN = 3;

/** Passkette ab dem Ballträger: Liste der Spieler-IDs in Passreihenfolge (Ballträger zuerst). */
export const passChain = (orders: Order[], carrier: string): string[] => {
  const out = [carrier];
  for (let i = 0; i < MAX_CHAIN; i++) {
    const o = orders.find(q => q.type === 'pass' && q.player === out[out.length - 1]);
    if (!o || o.type !== 'pass' || out.includes(o.to)) break;
    out.push(o.to);
  }
  return out;
};

export const isReceiver = (orders: Order[], id: string): boolean => orders.some(o => o.type === 'pass' && o.to === id);

/** Laufweite: Tempo, beim Pass in den Lauf +3 m Anlauf. */
export const runRange = (p: PlayerState, orders: Order[]): number => p.spd + (isReceiver(orders, p.id) ? 3 : 0);

/** Fangpunkt beim Pass in den Lauf: unterwegs, aber nie vor dem Passgeber. */
export function catchPoint(c: Vec, r: Vec, target: Vec): Vec {
  let t = 0.6;
  if (target.x > c.x + 0.5) t = Math.min(t, Math.max(0, (c.x + 0.5 - r.x) / (target.x - r.x || 1)));
  return { x: r.x + (target.x - r.x) * t, y: r.y + (target.y - r.y) * t };
}

export interface MenuAction {
  id: string;
  label: string;
}

export interface Menu {
  title: string;
  actions: MenuAction[];
  note?: string;
}

const HOW_LABEL: Record<ContactHow, string> = { power: 'Durchbrechen', step: 'Side-Step', offload: 'Offload', ground: 'Zu Boden gehen' };

/** Welche Aktionen für die ausgewählten Heim-Spieler gerade möglich sind (Aktionsleiste). */
export function availableActions(s: MatchState, orders: Order[], ids: string[]): Menu | null {
  const ps = ids.map(id => findPlayer(s, id)).filter(p => p.team === 'h' && !p.off);
  if (!ps.length) return null;
  const hasBall = ps.some(p => p.id === s.carrier && s.ball.held === p.id);
  const single = ps.length === 1 ? ps[0] : null;
  const recv = !!single && isReceiver(orders, single.id);
  const actions: MenuAction[] = [];
  let title = single ? `Nr. ${single.shirt ?? single.n} · ${single.name}${recv ? ' · erhält den Pass' : ''}` : `${ps.length} Spieler ausgewählt`;
  let note: string | undefined;
  const f = s.flags;

  if (single && f.ground?.id === single.id) {
    title = `Ball am Boden · Nr. ${single.shirt ?? single.n} ${single.name}`;
    actions.push({ id: 'pickup', label: 'Ball aufnehmen' }, { id: 'grub', label: 'Grubber weiterkicken' });
    note = `Grubber: flacher Kick vom Boden, höchstens ${grubRange(single)} m. Der Ball springt dabei unberechenbar.`;
  } else if (single && hasBall) {
    const p = single;
    if (f.contact && f.contact.carrier === p.id) {
      const d = findPlayer(s, f.contact.def);
      title = `Kontakt: Nr. ${p.shirt ?? p.n} gegen Nr. ${d.shirt ?? d.n} ${d.name}`;
      const crash = f.contact.crash ? CRASH_BONUS : 0;
      actions.push({ id: 'c_power', label: `${crash ? 'Crash-Ball durchbrechen' : 'Durchbrechen'} (${Math.round(breakChance(p, d, crash, s.crowd) * 100)} %)` }, { id: 'c_step', label: 'Side-Step' });
      if (s.players.some(r => canOffload(p, r))) actions.push({ id: 'c_offload', label: 'Offload' });
      actions.push({ id: 'c_ground', label: 'Kontrolliert zu Boden' }, { id: 'pass', label: 'Passen' });
      // Kick und Grubber gehen im offenen Spiel immer, der Verteidiger direkt vor ihm kann sie aber blocken
      const bk = kickBlockChance(s, p, false, f.bound ?? []), bg = kickBlockChance(s, p, true, f.bound ?? []);
      actions.push({ id: 'kick', label: `Kicken${blockNote(bk)}` });
      if (p.x < TRY) actions.push({ id: 'grub', label: `Grubber${blockNote(bg)}` });
      const co = orders.find(o => o.player === p.id);
      note = co?.type === 'contact' ? `Gewählt: ${HOW_LABEL[co.how]}` : co?.type === 'pass' ? 'Gewählt: Pass' : 'Ohne Wahl: Durchbrechen';
    } else if (f.pen === p.id) {
      title = `Penalty · Nr. ${p.shirt ?? p.n} ${p.name}`;
      actions.push({ id: 'touch', label: 'Kick to Touch' }, { id: 'goal', label: 'Kick aufs Tor (3 Punkte)' }, { id: 'run', label: 'Antippen & laufen' }, { id: 'pscrum', label: 'Scrum wählen' });
      if (f.penWhy) note = colorText(`Grund: ${f.penWhy}.`);
    } else if (f.fk === p.id) {
      title = `Free Kick · Nr. ${p.shirt ?? p.n} ${p.name}`;
      actions.push({ id: 'mark', label: 'Free Kick kicken' }, { id: 'run', label: 'Antippen & laufen' }, { id: 'pass', label: 'Antippen & passen' });
      if (f.fkMark) note = `Mark: Nr. ${p.shirt ?? p.n} hat gefangen und führt den Free Kick selbst aus (Law 17).`;
      if (f.penWhy) note = colorText(`Grund: ${f.penWhy}.`);
    } else {
      // Der Halbspieler am Ruck (meist die 9) kann direkt aus dem Ruck kicken (Box-Kick)
      const atRuck = !!f.bound?.length && f.bound.some(id => dist(findPlayer(s, id), p) <= 4);
      const bk = kickBlockChance(s, p, false, f.bound ?? []), bg = kickBlockChance(s, p, true, f.bound ?? []);
      actions.push({ id: 'run', label: 'Mit Ball laufen' }, { id: 'step', label: 'Side-Step' }, { id: 'pass', label: 'Passen' }, { id: 'kick', label: `${atRuck ? 'Box-Kick' : 'Kicken'}${blockNote(bk)}` });
      if (dist(p, POSTS) <= dropKickRange(p) && p.x < TRY) actions.push({ id: 'drop', label: 'Drop-Goal' });
      if (!f.ground && p.x < TRY) actions.push({ id: 'grub', label: `Grubber${blockNote(bg)}` });
      if (f.mark === p.id && p.x <= MARK_LINE) actions.push({ id: 'markset', label: 'Mark (Free Kick)' });
    }
  } else if (recv) {
    actions.push({ id: 'catch', label: 'Im Stand fangen' }, { id: 'kick', label: 'Im Stand fangen und kicken' }, { id: 'run', label: 'Laufweg (Pass in den Lauf)' }, { id: 'step', label: 'Laufweg mit Side-Step' });
    if (passChain(orders, s.carrier).indexOf(single!.id) < MAX_CHAIN) actions.push({ id: 'pass', label: 'Im Stand fangen und passen' });
    const dg = dist(single!, POSTS);
    if (dg <= dropKickRange(single!) && single!.x < TRY && !f.pen && !f.fk) actions.push({ id: 'rdrop', label: 'Im Stand fangen und Drop-Goal' });
    const ro = orders.find(o => o.player === single!.id);
    const to = ro?.type === 'pass' ? findPlayer(s, ro.to) : null;
    const po = orders.find(o => o.type === 'pass' && o.to === single!.id);
    const passer = po ? findPlayer(s, po.player) : null, chained = !!po && po.player !== s.carrier;
    const catchAt = passer && ro && (ro.type === 'run' || ro.type === 'step') ? catchPoint(passer, single!, ro) : single!;
    const chance = passer ? ` · Pass ${Math.round(dist(passer, catchAt))} m, kommt zu ${Math.round(passChance(s, passer, single!, catchAt, catchAt !== single, chained) * 100)} % an, Vorpass-Risiko ${Math.round(forwardPassRisk(passer, catchAt, passer.team, catchAt !== single) * 100)} %` : '';
    note = (ro?.type === 'kick' && ro.drop ? 'Gewählt: fängt im Stand und tritt einen Drop Kick aufs Tor' : ro?.type === 'kick' ? 'Gewählt: fängt im Stand und kickt' : ro?.type === 'run' || ro?.type === 'step' ? 'Gewählt: Pass in den Lauf' : to ? `Gewählt: fängt im Stand und passt auf Nr. ${to.shirt ?? to.n}` : 'Ohne Wahl: fängt im Stand') + (ro?.type === 'kick' || to ? ' (im Stand +0,5 Genauigkeit)' : '') + chance;
  } else {
    actions.push({ id: 'run', label: ps.length > 1 ? 'Gemeinsam laufen ohne Ball' : 'Laufen ohne Ball' });
  }
  if (ps.some(p => orders.some(o => o.player === p.id))) actions.push({ id: 'clear', label: 'Befehl löschen' });
  return { title, actions, note };
}

/**
 * Prüft und normalisiert alle Befehle eines Zugs (Reichweiten, Vorpass, Zuständigkeit).
 * Wirft RuleError mit deutscher Meldung bei ungültigen Befehlen.
 */
export function normalizeOrders(s: MatchState, input: Order[]): Order[] {
  const out: Order[] = [];
  const seen = new Set<string>();
  const carrier = findPlayer(s, s.carrier);
  const hasBall = carrier.team === 'h' && s.ball.held === carrier.id;
  const f = s.flags;
  const inContact = !!f.contact && f.contact.carrier === carrier.id;
  // Ball am Boden: Nur der Spieler am Ball darf ihn (per Grubber) kicken, alle anderen nur laufen
  if (f.ground) {
    for (const o of input) {
      if (o.type === 'kick' && o.player === f.ground.id) continue;
      if (o.type !== 'run') throw new RuleError('Der Ball liegt am Boden: aufnehmen oder per Grubber weiterkicken. Die anderen können nur laufen.');
    }
  }

  for (const o of input) {
    const p = findPlayer(s, o.player);
    if (p.team !== 'h') throw new RuleError('Nur Heim-Spieler können Befehle bekommen.');
    if (p.off) throw new RuleError(`Nr. ${p.shirt ?? p.n} sitzt auf der Strafbank.`);
    if (seen.has(p.id)) throw new RuleError(`Nr. ${p.shirt ?? p.n} hat mehr als einen Befehl.`);
    seen.add(p.id);
    const isCarrier = hasBall && p.id === carrier.id;

    switch (o.type) {
      case 'run':
      case 'step': {
        if (inContact && isCarrier) throw new RuleError('Im Kontakt wählst du eine Kontakt-Aktion oder einen Pass.');
        if (o.type === 'step' && !isCarrier && !isReceiver(input, p.id)) throw new RuleError('Side-Step nur für den Ballträger oder den Passempfänger.');
        if (o.type === 'step' && (f.pen === p.id || f.fk === p.id)) throw new RuleError('Beim Frei- oder Penalty: Antippen & laufen.');
        const t = inField(stepToward(p, inField(o), runRange(p, input)));
        const pass = input.find(q => q.type === 'pass' && q.to === p.id);
        if (pass) {
          const c = findPlayer(s, pass.player);
          if (dist(c, catchPoint(c, p, t)) > passRange(c)) throw new RuleError(`Laufweg zu weit weg: Nr. ${c.shirt ?? c.n} passt höchstens ${passRange(c)} m.`);
        }
        out.push({ player: p.id, type: o.type, x: t.x, y: t.y });
        break;
      }
      case 'pass': {
        // Passkette: Der Empfänger eines Passes darf im Stand fangen und passen
        const chain = hasBall ? passChain(input, carrier.id) : [];
        const idx = chain.indexOf(p.id), chainPass = !isCarrier && idx > 0;
        if (!isCarrier && !chainPass) throw new RuleError('Nur der Ballträger oder der Passempfänger kann passen.');
        if (chainPass && idx >= MAX_CHAIN) throw new RuleError(`Höchstens ${MAX_CHAIN} Pässe hintereinander in einem Zug.`);
        if (chain.slice(0, idx + 1).includes(o.to)) throw new RuleError('Dieser Spieler hatte den Ball in dieser Passkette schon.');
        if (f.pen === p.id) throw new RuleError('Beim Penalty erst antippen und laufen.');
        const r = findPlayer(s, o.to);
        if (r.team !== 'h' || r === p) throw new RuleError('Wähle einen Mitspieler als Passempfänger.');
        if (r.x > p.x + 0.5) throw new RuleError('Vorpass! Im Rugby darf nur seitlich oder nach hinten gepasst werden.');
        if (dist(p, r) > passRange(p)) throw new RuleError(`Zu weit: Nr. ${p.shirt ?? p.n} schafft höchstens ${passRange(p)} m.`);
        out.push({ player: p.id, type: 'pass', to: r.id });
        break;
      }
      case 'kick': {
        // Auch der Passempfänger darf kicken: Er fängt im Stand und kickt sofort (mehr Zeit als im Lauf)
        if (f.ground?.id === p.id) {
          const t = stepToward(p, { x: clamp(o.x, 0.5, W - 0.5), y: clamp(o.y, -3, H + 3) }, grubRange(p));
          out.push({ player: p.id, type: 'kick', x: t.x, y: t.y, grub: true });
          break;
        }
        // Drop Kick aufs Tor durch den Passempfänger: fängt im Stand und tritt sofort
        if (o.drop) {
          if (isCarrier || !isReceiver(input, p.id)) throw new RuleError('Drop Kick im Stand gibt es nur für den Passempfänger. Der Ballträger wählt Drop-Goal.');
          if (inContact || f.pen || f.fk) throw new RuleError('Hier ist kein Drop Kick möglich.');
          if (dist(p, POSTS) > dropKickRange(p) + 2) throw new RuleError(`Zu weit für einen Drop Kick: Nr. ${p.shirt ?? p.n} schafft höchstens ${dropKickRange(p)} m.`);
          out.push({ player: p.id, type: 'kick', x: POSTS.x, y: POSTS.y, drop: true });
          break;
        }
        // Grubber des Ballträgers im offenen Spiel: flach, kürzer, darf Richtung Seitenlinie zielen
        if (o.grub) {
          if (!isCarrier || f.pen || f.fk) throw new RuleError('Den Grubber kickt nur der Ballträger im offenen Spiel.');
          const t = stepToward(p, { x: clamp(o.x, 0.5, W - 0.5), y: clamp(o.y, -3, H + 3) }, grubRange(p));
          out.push({ player: p.id, type: 'kick', x: t.x, y: t.y, grub: true });
          break;
        }
        const recvKick = !isCarrier && isReceiver(input, p.id);
        if (recvKick && (o.free || o.pen)) throw new RuleError('Nach einem Pass ist nur ein Kick aus dem Spiel möglich.');
        if (recvKick && f.fkMark) throw new RuleError('Mark (Law 17): Den Free Kick führt der Fänger selbst aus. Kicke selbst oder tippe an und spiele weiter.');
        if (!isCarrier && !recvKick) throw new RuleError('Nur der Ballträger oder der Passempfänger kann kicken.');
        const pen = !!o.pen, free = !!o.free || pen;
        if (pen && f.pen !== p.id) throw new RuleError('Kein Penalty.');
        if (!pen && free && f.fk !== p.id) throw new RuleError('Kein Free Kick.');
        if (!free && (f.fk === p.id || f.pen === p.id)) throw new RuleError('Wähle die Option des Frei- oder Penalty.');
        // Kickziele dürfen auf oder hinter der Seitenlinie liegen (Kick ins Aus)
        const raw = { x: clamp(o.x, 0.5, W - 0.5), y: clamp(o.y, -8, H + 8) };
        const t = stepToward(p, raw, free ? freeKickRange(p) : kickRange(p));
        out.push({ player: p.id, type: 'kick', x: t.x, y: t.y, free, pen });
        break;
      }
      case 'contact': {
        if (!isCarrier || !inContact) throw new RuleError('Keine Kontaktsituation.');
        if (o.how === 'offload') {
          const r = o.to ? findPlayer(s, o.to) : null;
          if (!r || !canOffload(p, r)) throw new RuleError('Offload nur auf einen Mitspieler bis 6 m, neben oder hinter dem Ballträger.');
          out.push({ player: p.id, type: 'contact', how: 'offload', to: r.id });
        } else out.push({ player: p.id, type: 'contact', how: o.how });
        break;
      }
    }
  }
  return out;
}
