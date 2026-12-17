import { H, W } from './constants.ts';

export interface Vec {
  x: number;
  y: number;
}

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Punkt auf dem Weg von p nach t, höchstens max Meter entfernt. */
export function stepToward(p: Vec, t: Vec, max: number): Vec {
  const d = dist(p, t);
  if (d <= max) return { x: t.x, y: t.y };
  return { x: p.x + ((t.x - p.x) / d) * max, y: p.y + ((t.y - p.y) / d) * max };
}

/** Hält einen Punkt innerhalb des Spielfelds inklusive Malfelder. */
export const inField = (p: Vec): Vec => ({ x: clamp(p.x, 0.5, W - 0.5), y: clamp(p.y, 0.5, H - 0.5) });

export function nearest<T extends Vec>(list: T[], pt: Vec): T {
  if (!list.length) throw new Error('nearest: leere Liste');
  return list.reduce((a, p) => (dist(p, pt) < dist(a, pt) ? p : a));
}
