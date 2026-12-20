/**
 * Starke Hand und starker Fuß: Jeder Spieler ist rechts, links oder beidseitig.
 * Ein Pass nach links bekommt seinen Schwung von der rechten Hand, ein Pass nach rechts von der linken.
 * Ein Kick schräg nach links liegt dem rechten Fuß, schräg nach rechts dem linken.
 * Wer mit der schwachen Seite spielt, bekommt einen Malus, der mit der Weite wächst.
 */
import { clamp, dist, type Vec } from '../geometry.ts';
import type { TeamId } from '../players.ts';

export type Side = 'L' | 'R' | 'B';

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const bySeed = (seed: string, dist: [Side, number][]): Side => {
  let u = (hash(seed) % 10000) / 10000;
  for (const [k, w] of dist) { if (u < w) return k; u -= w; }
  return dist[dist.length - 1][0];
};

/** Verteilung: 55 % Rechtshänder, 25 % Linkshänder, 20 % passen beidhändig gleich gut */
export const HAND_SHARE: [Side, number][] = [['R', 0.55], ['L', 0.25], ['B', 0.2]];
/** Verteilung: 65 % rechter Fuß, 25 % linker Fuß, 10 % beidfüßig */
export const FOOT_SHARE: [Side, number][] = [['R', 0.65], ['L', 0.25], ['B', 0.1]];

interface Sided { name: string; hand?: Side; foot?: Side; weak?: { hand?: number; foot?: number } }
/** Starke Hand (fest gespeichert oder aus dem Namen abgeleitet, damit jeder Spieler immer gleich ist) */
const natHand = (p: Sided): Side => p.hand ?? bySeed(p.name + '#hand', HAND_SHARE);
const natFoot = (p: Sided): Side => p.foot ?? bySeed(p.name + '#foot', FOOT_SHARE);
/** Ausgleich der schwachen Seite durch Training (0–100 %) */
export const weakHandOf = (p: Sided): number => clamp(p.weak?.hand ?? 0, 0, 100);
export const weakFootOf = (p: Sided): number => clamp(p.weak?.foot ?? 0, 0, 100);
/** Wer die schwache Seite ganz angeglichen hat (100 %), gilt als beidhändig bzw. beidfüßig */
export const handOf = (p: Sided): Side => (weakHandOf(p) >= 100 ? 'B' : natHand(p));
export const footOf = (p: Sided): Side => (weakFootOf(p) >= 100 ? 'B' : natFoot(p));
/** Angeborene Seite (vor dem Training), etwa für die Anzeige „Rechtshänder, linke Hand zu 40 % angeglichen“ */
export const naturalHand = natHand;
export const naturalFoot = natFoot;

export const HAND_LABEL: Record<Side, string> = { R: 'Rechtshänder', L: 'Linkshänder', B: 'beidhändig' };
export const FOOT_LABEL: Record<Side, string> = { R: 'rechter Fuß', L: 'linker Fuß', B: 'beidfüßig' };

/** Richtung aus Sicht des Spielers (Blick zum gegnerischen Malfeld): L, R oder null, wenn fast gerade */
export function playSide(team: TeamId, from: Vec, to: Vec, minLat = 1): 'L' | 'R' | null {
  // Heim spielt nach +x: links ist kleineres y; Gast spielt nach −x: links ist größeres y
  const lat = (to.y - from.y) * (team === 'h' ? -1 : 1);
  if (Math.abs(lat) < minLat) return null;
  return lat > 0 ? 'L' : 'R';
}

/** Höchster Malus für einen Pass mit der schwachen Hand, erreicht ab dieser Weite (m) */
export const WEAK_PASS_MAX = 1, WEAK_PASS_FULL = 20;
/** Höchster Malus für einen Kick mit dem schwachen Fuß, erreicht ab dieser Weite (m) */
export const WEAK_KICK_MAX = 1, WEAK_KICK_FULL = 40;
/** Erst ab diesem Seitenanteil (seitlich/Weite) braucht ein Kick einen bestimmten Fuß */
export const KICK_ANGLE = 0.25;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Malus für einen Pass in die Richtung, die die schwache Hand braucht (0 bis 1, wächst mit der Weite) */
export function passSideMalus(p: Sided, team: TeamId, from: Vec, to: Vec): number {
  const h = handOf(p), side = playSide(team, from, to);
  if (h === 'B' || !side) return 0;
  const needs: Side = side === 'L' ? 'R' : 'L';
  return needs === h ? 0 : r2(WEAK_PASS_MAX * clamp(dist(from, to) / WEAK_PASS_FULL, 0, 1) * (1 - weakHandOf(p) / 100));
}

/** Malus für einen schrägen Kick in die Richtung, die den schwachen Fuß braucht (0 bis 1, wächst mit der Weite) */
export function kickSideMalus(p: Sided, team: TeamId, from: Vec, to: Vec): number {
  const f = footOf(p), d = dist(from, to);
  if (f === 'B' || d < 5) return 0;
  const side = playSide(team, from, to, d * KICK_ANGLE);
  if (!side) return 0;
  const needs: Side = side === 'L' ? 'R' : 'L';
  return needs === f ? 0 : r2(WEAK_KICK_MAX * clamp(d / WEAK_KICK_FULL, 0, 1) * (1 - weakFootOf(p) / 100));
}

const other = (s: Side): string => (s === 'R' ? 'links' : 'rechts');
/** Anzeige der Hand mit Trainingsfortschritt, z. B. „Rechtshänder (links 40 %)“ */
export function handText(p: Sided): string {
  const h = handOf(p), w = weakHandOf(p);
  return h === 'B' || w <= 0 ? HAND_LABEL[h] : `${HAND_LABEL[h]} (${other(h)} ${Math.round(w)} %)`;
}
/** Anzeige des Fußes mit Trainingsfortschritt, z. B. „rechter Fuß (links 25 %)“ */
export function footText(p: Sided): string {
  const f = footOf(p), w = weakFootOf(p);
  return f === 'B' || w <= 0 ? FOOT_LABEL[f] : `${FOOT_LABEL[f]} (${other(f)} ${Math.round(w)} %)`;
}
