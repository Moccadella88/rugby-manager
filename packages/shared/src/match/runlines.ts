/**
 * Laufwege nach Spielertyp: Backs versuchen dem Kontakt aus dem Weg zu gehen und suchen die Lücke,
 * Stürmer suchen den Kontakt und laufen den nächsten Verteidiger an (Schulter an Schulter, „Carry“).
 */
import { H } from '../constants.ts';
import { clamp, type Vec } from '../geometry.ts';
import type { PlayerState } from '../players.ts';
import { NEUTRAL_VISION, SPOT_GAP_WIDTH, type Vision } from './mental.ts';

/** Hintermannschaft (Nr. 9 bis 15 und Bank-Backs mit diesen Nummern) */
export const isBack = (p: { n: number }): boolean => p.n >= 9;

/** Seitlicher Spielraum der Laufweg-Suche (in Metern) */
export const EVADE_SWAY = 6;
/** Stürmer laufen höchstens so weit quer, um einen Verteidiger anzulaufen */
export const SEEK_SWAY = 4;

/** Abstand eines Punktes zur Strecke a–b */
function segDist(p: Vec, a: Vec, b: Vec): number {
  const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / l2, 0, 1);
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

export type RunStyle = 'evade' | 'seek';
export const runStyle = (p: { n: number }): RunStyle => (isBack(p) ? 'evade' : 'seek');

/**
 * Ziel eines Laufs von from in Angriffsrichtung dir (+1 nach rechts, −1 nach links) über len Meter.
 * evade: der Laufweg mit dem größten Abstand zum nächsten Verteidiger (die Lücke), gerade Läufe bei Gleichstand.
 * seek: auf den nächsten Verteidiger vor dem Ballträger zu (höchstens SEEK_SWAY quer), sonst geradeaus.
 * center: bevorzugte Breitenposition (Standard: geradeaus).
 */
export function runLine(from: Vec, dir: 1 | -1, len: number, defs: readonly Vec[], style: RunStyle, center = from.y, vis: Vision = NEUTRAL_VISION, rnd?: () => number): Vec {
  // Spielübersicht: Wer das Feld schlecht liest, sieht nur die nahen Verteidiger und sucht nur schmal nach einer Lücke
  const ahead = defs.filter(d => (d.x - from.x) * dir > -1 && (d.x - from.x) * dir < len + vis.view);
  const at = (dy: number): Vec => {
    const y = clamp(center + dy, 3, H - 3), side = Math.min(Math.abs(y - from.y), len * 0.8);
    const yy = from.y + Math.sign(y - from.y) * side;
    return { x: from.x + dir * Math.sqrt(Math.max(0, len * len - side * side)), y: yy };
  };
  if (!ahead.length) return at(0);
  const gap = (): { e: Vec; sc: number } => {
    let best = at(0), score = -1;
    for (let dy = 0; dy <= vis.sway; dy += 1.5) {
      for (const sg of dy ? [1, -1] : [1]) {
        const e = at(sg * dy);
        // Abzug für weite Querläufe: lieber gerade, wenn die Lücke kaum größer ist (kreative Spieler laufen eher schräg)
        const sc = Math.min(...ahead.map(d => segDist(d, from, e))) - dy * vis.cross;
        if (sc > score + 0.01) { score = sc; best = e; }
      }
    }
    // Wenig Kreativität: Der Laufweg trifft die Lücke nicht genau
    if (rnd && vis.noise > 0) best = at(clamp(best.y - center + (rnd() - 0.5) * 2 * vis.noise, -vis.sway - 1, vis.sway + 1));
    return { e: best, sc: score };
  };
  if (style === 'seek') {
    // Ein Stürmer mit viel Spielübersicht erkennt eine offene Lücke und läuft hinein statt in den Kontakt
    if (vis.spot) { const g = gap(); if (g.sc >= SPOT_GAP_WIDTH) return g.e; }
    const t = ahead.reduce((a, d) => (Math.hypot(d.x - from.x, d.y - from.y) < Math.hypot(a.x - from.x, a.y - from.y) ? d : a));
    return at(clamp(t.y - center, -SEEK_SWAY, SEEK_SWAY));
  }
  return gap().e;
}

/** Autopilot: Anteil der Kontakte, in denen ein Back bzw. ein Stürmer den Side-Step wählt */
export const BACK_STEP = 0.7;
export const FWD_STEP = 0.2;

/**
 * Wahl im Kontakt: Backs weichen aus (Side-Step), solange Durchbrechen nicht klar besser ist;
 * Stürmer gehen mit Kraft hinein, außer der Side-Step ist klar besser.
 * step: Vorteil im Side-Step (Ausweichen − Tackletechnik), power: Vorteil mit Kraft.
 */
export function prefersStep(p: PlayerState, step: number, power: number): boolean {
  return isBack(p) ? step >= power - 1 : step > power + 1;
}
