import { POSTS } from './constants.ts';
import { dist, type Vec } from './geometry.ts';
import type { Rng } from './rng.ts';

/** Wind: a = Richtung, in die er weht (Bogenmaß, Feldkoordinaten mit y nach unten); s = Stärke in km/h. */
export interface Wind {
  a: number;
  s: number;
}

export function rollWind(rng: Rng): Wind {
  return { a: rng.next() * Math.PI * 2, s: Math.round(4 + rng.next() * 30) };
}

/** Versatz eines Kicks in Metern: wächst mit Windstärke und Kickweite (30 km/h auf 40 m ≈ 10 m). */
export function windDrift(wind: Wind, from: Vec, to: Vec): Vec {
  const k = (wind.s / 10) * (dist(from, to) / 10) * 0.8;
  return { x: Math.cos(wind.a) * k, y: Math.sin(wind.a) * k };
}

/** Windeinfluss auf Torkicks Richtung Gast-Tor: Seiten- und Gegenwind erhöhen den Mindestwert. */
export function goalWind(wind: Wind, from: Vec): { wd: Vec; pen: number } {
  const wd = windDrift(wind, from, POSTS);
  return { wd, pen: Math.round(Math.abs(wd.y) / 2.5) + Math.max(0, Math.round(-wd.x / 4)) };
}

const DIRS = ['rechts', 'rechts unten', 'unten', 'links unten', 'links', 'links oben', 'oben', 'rechts oben'];

/** flip: zweite Halbzeit, die Darstellung ist gespiegelt (Richtung so, wie man sie auf dem Bildschirm sieht) */
export function windText(wind: Wind, flip = false): string {
  const w = flip ? Math.PI - wind.a : wind.a;
  const a = ((w % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const i = Math.round(a / (Math.PI / 4)) % 8;
  const cx = Math.cos(wind.a);
  const kind = cx > 0.3 ? 'Rückenwind' : cx < -0.3 ? 'Gegenwind' : 'Seitenwind';
  return `Wind ${wind.s} km/h, weht nach ${DIRS[i]} (${kind} für Heim).`;
}
