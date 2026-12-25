/**
 * Kick-Minispiel für Penalty und Conversion (selbst gespielt): Ein Pfeil schwenkt von links nach rechts und zurück,
 * der Spieler stoppt ihn. Je besser die Kicktechnik, desto langsamer schwenkt er. Der Wind versetzt den Ball seitlich
 * und verkürzt bei Gegenwind die Reichweite. Blickrichtung des Kickers: links = kleineres y.
 */
import { POSTS } from '../constants.ts';
import { dist, type Vec } from '../geometry.ts';
import { freeKickRange, type PlayerState, type PlayerStats, type TeamId } from '../players.ts';
import type { MatchState } from './types.ts';
import { goalWind, type Wind } from '../wind.ts';

/** Halbe Breite zwischen den Stangen (5,6 m), abzüglich etwas Ball */
export const POST_HALF = 2.5;

export interface KickAim {
  /** Millisekunden für einen Schwenk von ganz links nach ganz rechts */
  sweepMs: number;
  /** Meter seitliche Abweichung an den Stangen bei Pfeil ganz außen (aim = ±1) */
  spread: number;
  /** Seitlicher Versatz durch den Wind in Metern (positiv = nach rechts aus Sicht des Kickers) */
  drift: number;
  /** Rücken- (positiv) oder Gegenwind (negativ) in Metern Reichweite */
  carry: number;
  /** Entfernung zu den Stangen */
  dist: number;
  /** Reichweite mit Wind */
  reach: number;
  /** Halbe Breite des Ziels, wie der Kicker sie sieht (m): je spitzer der Winkel zu den Stangen, desto schmaler */
  half: number;
  /** Winkel zur Torlinie in Grad (90 = gerade vor den Stangen) */
  angle: number;
}

/** Sichtbare halbe Zielbreite aus dem Winkel: Die 5,6 m zwischen den Stangen erscheinen von der Seite kürzer (cos) */
export function targetHalf(from: Vec): { half: number; angle: number } {
  const dx = Math.abs(POSTS.x - from.x), dy = Math.abs(POSTS.y - from.y), d = Math.hypot(dx, dy) || 1;
  return { half: Math.max(0.35, (POST_HALF * dx) / d), angle: Math.round((Math.atan2(dx, dy) * 180) / Math.PI) };
}

/** Kicktechnik 0–100 (Ratings) oder aus dem Skill 0–3 */
const technique = (k: PlayerStats): number => k.rt?.tec ?? ((k.tec ?? 1.5) / 3) * 100;

export function kickAim(k: PlayerStats, from: Vec, wind: Wind): KickAim {
  const gw = goalWind(wind, from, POSTS), d = dist(from, POSTS);
  const sweepMs = Math.round(550 + 9 * Math.max(0, Math.min(100, technique(k))));
  const carry = Math.round(gw.wd.x * 10) / 10;
  return { sweepMs, spread: Math.max(4, d * 0.22), drift: Math.round(gw.wd.y * 0.5 * 10) / 10, carry, dist: d, reach: freeKickRange(k) + carry, ...targetHalf(from) };
}

/** Pfeilstellung -1 … 1 nach t Millisekunden (Dreieckswelle, beginnt ganz links) */
export function aimAt(t: number, sweepMs: number): number {
  const p = (t / sweepMs) % 2;
  return p < 1 ? -1 + 2 * p : 3 - 2 * p;
}

/** Ergebnis: seitliche Lage an den Stangen (m) und ob der Kick sitzt. noise in Metern (aus dem Zufall der Engine). */
export function kickResult(a: KickAim, aim: number, noise = 0): { off: number; short: boolean; ok: boolean } {
  const off = Math.max(-1, Math.min(1, aim)) * a.spread + a.drift + noise;
  const short = a.dist > a.reach;
  return { off, short, ok: !short && Math.abs(off) <= (a.half ?? POST_HALF) };
}

/** Bester Kicker auf dem Platz (tritt Penaltys und Conversions) */
export function bestKickerOf(s: MatchState, team: TeamId = 'h'): PlayerState {
  const score = (p: PlayerState) => p.kck * 2 + (p.tec ?? 0) + p.str * 0.5;
  const on = s.players.filter(p => p.team === team && !p.off);
  return on.reduce((a, b) => (score(b) > score(a) ? b : a), on[0] ?? s.players.find(p => p.id === team + '10')!);
}
