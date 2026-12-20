/**
 * Lineout (Law 18) mit Gruppen: je ein Fänger mit zwei Liftern (vorne, Mitte) und ein einzelner Schlussmann hinten.
 * Das einwerfende Team wählt die Zahl der Spieler (4 oder 7) und das Ziel des Einwurfs, der Gegner wählt, wo er hebt.
 */
import { H } from '../constants.ts';
import { clamp, inField, type Vec } from '../geometry.ts';
import { jumpBonus, type PlayerState, type TeamId } from '../players.ts';
import { beatChance } from './plays.ts';
import type { MatchState } from './types.ts';

export type LineoutTarget = 'front' | 'middle' | 'back';
export const LINEOUT_COUNTS = [4, 7] as const;
export const TARGET_LABEL: Record<LineoutTarget, string> = { front: 'vorne', middle: 'Mitte', back: 'hinten' };

/** Mindestwert für einen geraden Einwurf: W6 + Passen des Hookers + 1 (einstudiert) */
export const THROW_NEED: Record<LineoutTarget, number> = { front: 3, middle: 4, back: 5 };
/** Liegt der Wurf knapp unter dem Mindestwert (bis so viel), ist er gerade, erreicht den Fänger aber nicht (zu kurz oder zu lang) */
export const THROW_MISS = 1.5;

/** Einwurf des Hookers: W6 + Passen + 1 gegen Mindestwert je Zielstelle */
export type ThrowResult = 'good' | 'miss' | 'crooked';
export const throwResult = (roll: number, pas: number, target: LineoutTarget): ThrowResult => {
  const t = roll + pas + 1, need = THROW_NEED[target];
  return t >= need ? 'good' : t >= need - THROW_MISS ? 'miss' : 'crooked';
};
/** Abstimmung der Gruppe: W6 + Abstimmung muss diesen Wert erreichen, sonst passt das Timing von Fänger und Liftern nicht */
export const SYNC_NEED = 4;

/**
 * Abstimmung einer Gruppe in der Gasse: Der Fänger (Fangen, Sprungkraft) und seine Lifter (Kraft) müssen im selben Moment hoch.
 * Zwei Lifter heben sicherer als einer; ohne Lifter (hinten) springt der Fänger allein.
 */
export function groupSync(players: PlayerState[], g: LineoutGroup, bonus = 0): number {
  const P = (id: string) => players.find(p => p.id === id)!;
  const c = P(g.catcher), ls = g.lifters.map(P).filter(p => !p.off);
  const lift = ls.length ? ls.reduce((a, p) => a + p.str, 0) / ls.length : 0;
  return Math.round((c.fng * 0.5 + (ls.length ? lift * 0.5 + (ls.length >= 2 ? 1 : 0.5) : jumpBonus(c) + 1) + bonus) * 10) / 10;
}

/** Chance, dass die Abstimmung der Gruppe an der Zielstelle klappt */
export function syncChance(players: PlayerState[], team: TeamId, count: number, target: LineoutTarget, bonus = 0): number {
  const g = lineoutGroups(players, team, count).find(q => q.target === target);
  if (!g) return 0;
  const s = groupSync(players, g, bonus);
  let k = 0;
  for (let r = 1; r <= 6; r++) if (r + s >= SYNC_NEED) k++;
  return k / 6;
}

/** Malus des Gegners im Luftkampf: er kennt das Timing der Sequenz nicht */
export const LINEOUT_DEF_MALUS = 2;
/**
 * Hebt die Verteidigung zufällig genau dort, wo eingeworfen wird, bekommt sie im Luftkampf diesen Bonus statt des Malus:
 * Sie ist schon in der Luft, wenn der Ball kommt. Wo der Gegner hebt, ist ein Ratespiel, deshalb zeigt das Spiel keine Klau-Chance an.
 */
export const LINEOUT_DEF_BONUS = 1;
/** Anzeige der Gassengröße: Der Hooker (Einwerfer) zählt mit, 4 Spieler in der Gasse sind eine 5er-Lineout */
export const lineoutLabel = (count: number): string => `${count + 1}er-Lineout`;

export interface LineoutGroup { target: LineoutTarget; catcher: string; lifters: string[] }

/**
 * Kurze Gasse (4 + Einwerfer) des einwerfenden Teams: [Abstand hinter der Gasse, Abstand zur Seitenlinie] in Metern.
 * Die 10 steht an der Abseitslinie (10 m), Nr. 6 und 7 links und rechts von ihr, Nr. 8 versetzt dahinter als Pod.
 * Die Backs stehen 19 bis 21 m tief: Nach 5 m Anlauf fangen sie den Pass noch mindestens 4 m hinter der 10 (kein Vorpass-Risiko).
 */
export const LO4_TEN: [number, number] = [10, 20];
export const LO4_POD: [number, number][] = [[10.5, -2.5], [10.5, 2.5], [12, 5]];
export const LO4_BACKS: Record<number, [number, number]> = { 12: [19, 28], 13: [20, 36], 11: [21, 46], 14: [19, 56] };
export const LO4_FB: [number, number] = [27, 40];

/** Reihenfolge der Stürmer in der Gasse (der Hooker wirft ein): Lifter, Fänger, Lifter … Schlussmann */
const ORDER: Record<number, number[][]> = { 7: [[1, 4, 3], [6, 5, 7], [8]], 4: [[1, 4, 3], [5]] };

/** Gruppen eines Teams in der Gasse; vom Platz gestellte Spieler fallen heraus, die Gruppe wird kleiner. */
export function lineoutGroups(players: PlayerState[], team: TeamId, count: number): LineoutGroup[] {
  const on = (n: number) => { const p = players.find(q => q.id === team + n); return !!p && !p.off; };
  const order = ORDER[count] ?? ORDER[7];
  const targets: LineoutTarget[] = order.length === 3 ? ['front', 'middle', 'back'] : ['front', 'back'];
  const out: LineoutGroup[] = [];
  order.forEach((ns, i) => {
    const ids = ns.filter(on);
    if (!ids.length) return;
    // Fänger: in der Dreiergruppe der mittlere (falls da), sonst der erste
    const c = ns.length === 3 && on(ns[1]) ? ns[1] : ids[0];
    out.push({ target: targets[i], catcher: team + c, lifters: ids.filter(n => n !== c).map(n => team + n) });
  });
  return out;
}

/** Spieler, die in der Gasse stehen */
export const lineoutPlayers = (players: PlayerState[], team: TeamId, count: number): string[] =>
  lineoutGroups(players, team, count).flatMap(g => [g.catcher, ...g.lifters]);

/**
 * Aufstellung: Gruppen zwischen 5 und 15 m von der Seitenlinie (Lifter, Fänger, Lifter), 1 m Abstand zwischen den Teams,
 * Hooker an der Linie, Gedrängehalb als Empfänger, Stürmer außerhalb der Gasse und Hintermannschaft 10 m zurück.
 */
export function lineoutFormation(x: number, edgeY: number, thrower: TeamId, players: PlayerState[], count = 7): Record<string, Vec> {
  const e = edgeY <= 0 ? 0 : H, s = edgeY <= 0 ? 1 : -1, Y = (d: number) => e + s * d, f: Record<string, Vec> = {};
  for (const t of ['h', 'g'] as TeamId[]) {
    const side = t === 'h' ? -1 : 1, groups = lineoutGroups(players, t, count);
    const start: Record<LineoutTarget, number> = { front: 6, middle: 10.5, back: count === 7 ? 15 : 10.8 };
    for (const g of groups) {
      const d0 = start[g.target];
      if (g.target === 'back') { f[g.catcher] = { x: x + side, y: Y(d0) }; continue; }
      const [l1, l2] = g.lifters;
      if (l1) f[l1] = { x: x + side, y: Y(d0) };
      f[g.catcher] = { x: x + side, y: Y(d0 + 1.2) };
      if (l2) f[l2] = { x: x + side, y: Y(d0 + 2.4) };
    }
    f[t + '2'] = thrower === t ? { x: x + side * 0.3, y: Y(0.6) } : { x: x + side * 2, y: Y(2) };
    f[t + '9'] = { x: x + side * 3, y: Y(count === 7 ? 13 : 10) };
    // Stürmer außerhalb der Gasse stehen in der Hintermannschaft und sind in der nächsten Phase zusätzliche Läufer
    const inLine = new Set(lineoutPlayers(players, t, count));
    const spare = [6, 7, 8].map(n => t + n).filter(id => !inLine.has(id));
    if (t === thrower && count === 4) {
      // Kurze Gasse: Die freien Stürmer bilden einen Pod um die 10 (an der 10-m-Abseitslinie, Law 18),
      // die Backs stehen tief dahinter und laufen den Pass in den Lauf an
      const [dx10, y10] = LO4_TEN;
      f[t + '10'] = { x: x + side * dx10, y: Y(y10) };
      spare.forEach((id, i) => { const [dx, dy] = LO4_POD[i] ?? LO4_POD[LO4_POD.length - 1]; f[id] = { x: x + side * dx, y: Y(y10 + dy) }; });
      for (const [n, [dx, y]] of Object.entries(LO4_BACKS)) f[t + n] = { x: x + side * dx, y: Y(y) };
      f[t + '15'] = { x: clamp(x + side * LO4_FB[0], 6, 114), y: Y(LO4_FB[1]) };
      continue;
    }
    spare.forEach((id, i) => { f[id] = { x: x + side * 10, y: Y(20 + i * 6) }; });
    // Hintermannschaft breit bis fast an die gegenüberliegende Seitenlinie; die Verteidigung spiegelt sie 1 gegen 1
    // Die 10 ist die erste Anspielstation: versetzt zur 9 (deutlich weiter innen), nicht direkt hinter ihr
    const bk: Record<number, [number, number]> = { 10: [10, 24], 12: [10.5, 32 + spare.length * 3], 13: [11, 42 + spare.length * 3], 11: [14, 54], 14: [12, 65] };
    for (const n in bk) f[t + n] = { x: x + side * bk[n][0], y: Y(Math.min(bk[n][1], 66)) };
    f[t + '15'] = { x: clamp(x + side * 22, 6, 114), y: 35 };
  }
  for (const k in f) f[k] = inField(f[k]);
  return f;
}

/** Ziele, die bei dieser Zahl an Spielern möglich sind */
export const lineoutTargets = (players: PlayerState[], team: TeamId, count: number): LineoutTarget[] =>
  lineoutGroups(players, team, count).map(g => g.target);

/** Werte im Luftkampf, wenn der Gegner an derselben Stelle hebt: Angreifer (Timing +1) gegen Verteidiger (Malus). */
export function lineoutContest(players: PlayerState[], atk: TeamId, count: number, target: LineoutTarget): { atk: number; def: number } | null {
  const P = (id: string) => players.find(p => p.id === id)!;
  const ga = lineoutGroups(players, atk, count).find(g => g.target === target);
  const gd = lineoutGroups(players, atk === 'h' ? 'g' : 'h', count).find(g => g.target === target);
  if (!ga || !gd) return null;
  const a = P(ga.catcher), d = P(gd.catcher);
  return {
    atk: a.fng + jumpBonus(a) + (ga.lifters.length ? 1 : 0) + 1,
    def: d.fng + jumpBonus(d) + (gd.lifters.length ? 1 : 0) + LINEOUT_DEF_BONUS,
  };
}

/** Chance, dass der Einwurf gerade kommt */
export function throwChance(players: PlayerState[], team: TeamId, target: LineoutTarget): number {
  const h = players.find(p => p.id === team + '2');
  const pas = h && !h.off ? h.pas : 0;
  let k = 0;
  for (let r = 1; r <= 6; r++) if (throwResult(r, pas, target) === 'good') k++;
  return k / 6;
}

/** Wahrscheinlichkeiten des Einwurfs: kommt an, erreicht den Fänger nicht, schief */
export function throwOdds(players: PlayerState[], team: TeamId, target: LineoutTarget): Record<ThrowResult, number> {
  const h = players.find(p => p.id === team + '2');
  const pas = h && !h.off ? h.pas : 0;
  const o: Record<ThrowResult, number> = { good: 0, miss: 0, crooked: 0 };
  for (let r = 1; r <= 6; r++) o[throwResult(r, pas, target)] += 1 / 6;
  return o;
}

/** Chance des Gegners, den Ball zu erobern, wenn er an der richtigen Stelle hebt */
export function stealChance(s: MatchState, atk: TeamId, count: number, target: LineoutTarget): number {
  const c = lineoutContest(s.players, atk, count, target);
  return c ? beatChance(c.def, c.atk) : 0;
}
