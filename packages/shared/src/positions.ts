/**
 * Stamm- und Nebenpositionen. Auf der Stammposition (und der Schwesterposition mit gleicher Aufgabe:
 * beide Locks, beide Flügel) spielt ein Spieler mit vollen Werten. Auf einer Nebenposition verliert er
 * etwas an Technik und Spielverständnis, ganz woanders deutlich mehr. Tempo, Kraft, Disziplin und
 * Kreativität bleiben gleich, Größe und Gewicht sowieso.
 */
import type { Ratings } from './players.ts';

/** Schwesterpositionen: dieselbe Aufgabe, kein Malus */
const SAME: Record<number, number[]> = { 4: [5], 5: [4], 11: [14], 14: [11] };
/** Malus auf die Fertigkeiten (Bewertungspunkte 1–100) */
export const ALT_MALUS = 4;
export const OFF_MALUS = 12;
/** Werte, die außerhalb der Stammposition leiden */
const SKILL_KEYS = ['sst', 'tck', 'pas', 'kck', 'tec', 'bsi', 'fng', 'vis'] as const;

export type PosFit = 'natural' | 'alt' | 'off';
export const FIT_LABEL: Record<PosFit, string> = { natural: 'Stammposition', alt: 'Nebenposition', off: 'fremde Position' };

interface PosPlayer { name: string; natural: number; ht?: number; wt?: number; alt?: number[] }

const hash = (s: string): number => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/**
 * Nebenpositionen ohne Angabe aus Kaderdatei oder Editor: typische Wechsel je Position, fest je Spieler.
 * Große Flanker (ab 1,94 m) und Nummer 8 (ab 1,95 m) können Lock spielen, Center tauschen oft untereinander,
 * Flügel und Schlussmann ebenso; Props wechseln die Seite, bewegliche Locks gehen in die dritte Reihe.
 */
export function defaultAlt(p: PosPlayer): number[] {
  const h = hash(`${p.name}#alt`) % 100, ht = p.ht ?? 185, wt = p.wt ?? 100;
  const pick = (chance: number, ...opts: number[]) => (h < chance ? [opts[h % opts.length]] : []);
  switch (p.natural) {
    case 1: return pick(55, 3);
    case 3: return pick(55, 1);
    case 2: return pick(12, 1);
    case 4: case 5: return ht <= 199 && wt <= 115 ? pick(45, 6) : pick(15, 6);
    case 6: return ht >= 194 ? [4] : pick(70, 7, 8);
    case 7: return ht >= 194 ? pick(80, 6, 4) : pick(70, 6);
    case 8: return ht >= 195 ? [6, 4].slice(0, h < 50 ? 2 : 1) : pick(70, 6);
    case 9: return pick(15, 10);
    case 10: return pick(55, 12, 15);
    case 12: return pick(80, 13, 13, 10);
    case 13: return pick(80, 12, 12, 11);
    case 11: case 14: return pick(50, 15, 13);
    case 15: return pick(60, 11, 10);
    default: return [];
  }
}

/** Nebenpositionen eines Spielers (Angabe oder Standard) */
export const altOf = (p: PosPlayer): number[] => (p.alt ? p.alt.filter(n => n !== p.natural) : defaultAlt(p));

/** Wie gut passt ein Spieler auf die Rückennummer (1–15)? */
export function posFit(p: PosPlayer, pos: number): PosFit {
  if (pos === p.natural || SAME[p.natural]?.includes(pos)) return 'natural';
  const alt = altOf(p);
  if (alt.includes(pos) || alt.some(a => SAME[a]?.includes(pos))) return 'alt';
  return 'off';
}

/** Bewertungen auf einer Position: Fertigkeiten minus Malus */
export function ratingsAt(rt: Ratings, fit: PosFit): Ratings {
  const m = fit === 'alt' ? ALT_MALUS : fit === 'off' ? OFF_MALUS : 0;
  if (!m) return rt;
  const out = { ...rt };
  for (const k of SKILL_KEYS) if (out[k] !== undefined) out[k] = Math.max(1, out[k] - m);
  return out;
}

/** Kurzform einer Position (für Listen) */
export const POS_SHORT: Record<number, string> = { 1: 'LH', 2: 'HK', 3: 'TH', 4: 'LO', 5: 'LO', 6: 'BF', 7: 'OF', 8: 'N8', 9: 'GH', 10: 'VB', 11: 'FL', 12: 'IC', 13: 'AC', 14: 'FL', 15: 'SM' };
