/**
 * Mentale Werte im Spiel:
 * - Disziplin: wie oft ein Spieler technische Verstöße begeht (Hände im Ruck, Abseits, hohe Tacklings, 10-m-Regel, Scrum lösen).
 * - Spielübersicht: wie weit und wie breit ein Spieler das Feld liest, also ob er freie Räume und Lücken überhaupt sieht.
 * - Kreativität: was er aus einer gesehenen Chance macht, ob er schräg in die Lücke läuft oder geradeaus in den nächsten Mann.
 */
import { clamp } from '../geometry.ts';
import { ratingOf, type PlayerStats } from '../players.ts';

export const disOf = (p: PlayerStats): number => ratingOf(p, 'dis');
export const visOf = (p: PlayerStats): number => ratingOf(p, 'vis');
export const creOf = (p: PlayerStats): number => ratingOf(p, 'cre');

/** Durchschnittliche Disziplin eines Profis: Hier gilt die Grundchance der Fouls */
export const DIS_NEUTRAL = 59;
/** Foul-Faktor aus der Disziplin: 59 → 1, 99 → 0,5, 19 → 1,5 (begrenzt auf 0,4 bis 1,6) */
export const foulFactor = (dis: number): number => clamp(1 + (DIS_NEUTRAL - dis) / 80, 0.4, 1.6);

/** Mittlerer Foul-Faktor einer Gruppe (z. B. die Spieler am Ruck) */
export function groupFoulFactor(ps: readonly PlayerStats[]): number {
  if (!ps.length) return 1;
  return foulFactor(ps.reduce((a, p) => a + disOf(p), 0) / ps.length);
}

/** Gewichte für die Wahl des Schuldigen: Undisziplinierte sind öfter die Täter */
export const culpritWeight = (p: PlayerStats): number => foulFactor(disOf(p)) ** 2 * (p.traits?.includes('calm') ? 0.5 : 1);

/**
 * Sicht eines Spielers für die Laufweg-Wahl.
 * view: so weit voraus (m) zählen Verteidiger, sway: so weit seitlich (m) sucht er nach einer Lücke,
 * cross: Abzug je Meter Querlauf (kreative Spieler laufen eher schräg), noise: seitliche Ungenauigkeit (m).
 */
export interface Vision { view: number; sway: number; cross: number; noise: number; spot: boolean }
export const NEUTRAL_VISION: Vision = { view: 15, sway: 6, cross: 0.4, noise: 0, spot: false };
/** Ab dieser Spielübersicht erkennt auch ein Stürmer eine offene Lücke und läuft hinein statt in den Kontakt */
export const SPOT_GAP_VIS = 70;
/** So breit (m Abstand zum nächsten Verteidiger) muss die Lücke für einen Stürmer sein */
export const SPOT_GAP_WIDTH = 4.5;

/** Typische Werte eines Backs: Damit läuft er wie bisher (Sicht 15 m, Suche 6 m seitlich) */
export const MIND_NEUTRAL = 68;
export function visionOf(p: PlayerStats): Vision {
  const v = visOf(p) - MIND_NEUTRAL, c = creOf(p) - MIND_NEUTRAL;
  return {
    view: clamp(15 + v * 0.25, 6, 24),
    sway: clamp(6 + v * 0.1, 2.5, 9),
    cross: clamp(0.4 - c * 0.008, 0.15, 0.75),
    noise: Math.max(0, -c) * 0.04,
    spot: visOf(p) >= SPOT_GAP_VIS,
  };
}

/**
 * Raum eines Mitspielers: Abstand zum nächsten Verteidiger. Wer viel Spielübersicht hat, findet den Mann im Raum.
 * Liefert die Wahrscheinlichkeit (2 % bei 40 bis 30 % bei 95), dass der Passgeber den freiesten statt des nächsten Mitspielers wählt.
 */
export const findsSpace = (p: PlayerStats): number => clamp(0.02 + (visOf(p) - 40) / 200, 0.02, 0.3);

/** Kreative Ballträger versuchen im Kontakt öfter einen Offload (Autopilot): 30 → 5 %, 90 → 25 % */
export const offloadTry = (p: PlayerStats): number => clamp(0.05 + (creOf(p) - 30) / 300, 0.03, 0.3);
