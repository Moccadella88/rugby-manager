import type { TeamId } from '../players.ts';
import type { PlayerMatchStats } from './ratings.ts';

/** Spielstatistik je Team (angelehnt an die Match-Statistiken großer Ligen) */
export interface TeamStats {
  /** Spielzeit (ms) mit Ball (für Ballbesitz in %) */
  possession: number;
  /** Spielzeit (ms) mit Ball in der gegnerischen Hälfte (für Territorium in %) */
  territory: number;
  /** Erlaufene Meter mit Ball (Raumgewinn zwischen den Phasen, ohne Kicks) */
  metres: number;
  /** Ballträger im Kontakt */
  carries: number;
  linebreaks: number;
  passes: number;
  offloads: number;
  /** Kicks aus der Hand im Spiel */
  kicks: number;
  tackles: number;
  missedTackles: number;
  /** Eroberte Bälle (Ruck, Abfangen, Ballverlust des Gegners) */
  turnovers: number;
  handlingErrors: number;
  /** Verursachte Penaltys */
  penalties: number;
  rucksWon: number;
  rucks: number;
  tries: number;
  conversions: number;
  penaltyGoals: number;
  dropGoals: number;
  yellow: number;
  red: number;
}

export type StatKey = keyof TeamStats;

export interface TickerItem {
  /** Spielminute */
  min: number;
  team?: TeamId;
  /** Kurzform, z. B. TRY, PENALTY, GELBE KARTE */
  kind: string;
  text: string;
}

export interface MatchStats {
  h: TeamStats;
  g: TeamStats;
  ticker: TickerItem[];
  /** Zähler je Spieler (Schlüssel: Spieler-ID; ausgewechselte Spieler unter ihrer Bank-ID) für die Bewertung */
  players?: Record<string, PlayerMatchStats>;
}

export const emptyTeamStats = (): TeamStats => ({
  possession: 0, territory: 0, metres: 0, carries: 0, linebreaks: 0, passes: 0, offloads: 0, kicks: 0, tackles: 0, missedTackles: 0,
  turnovers: 0, handlingErrors: 0, penalties: 0, rucksWon: 0, rucks: 0, tries: 0, conversions: 0, penaltyGoals: 0, dropGoals: 0, yellow: 0, red: 0,
});

export const emptyStats = (): MatchStats => ({ h: emptyTeamStats(), g: emptyTeamStats(), ticker: [], players: {} });

/** Zeilen des Statistikboards: Bezeichnung und Wert je Team (Prozentwerte aus beiden Teams) */
export interface StatRow { label: string; h: number; g: number; unit?: '%' | 'm' }

export function statRows(s: MatchStats): StatRow[] {
  const pct = (a: number, b: number) => (a + b ? Math.round((a / (a + b)) * 100) : 50);
  const tq = (t: TeamStats) => (t.tackles + t.missedTackles ? Math.round((t.tackles / (t.tackles + t.missedTackles)) * 100) : 100);
  const rq = (t: TeamStats) => (t.rucks ? Math.round((t.rucksWon / t.rucks) * 100) : 100);
  const { h, g } = s;
  return [
    { label: 'Ballbesitz', h: pct(h.possession, g.possession), g: pct(g.possession, h.possession), unit: '%' },
    { label: 'Territorium', h: pct(h.territory, g.territory), g: pct(g.territory, h.territory), unit: '%' },
    { label: 'Tries', h: h.tries, g: g.tries },
    { label: 'Conversions', h: h.conversions, g: g.conversions },
    { label: 'Penalty-Kicks aufs Tor', h: h.penaltyGoals, g: g.penaltyGoals },
    { label: 'Drop-Goals', h: h.dropGoals, g: g.dropGoals },
    { label: 'Erlaufene Meter', h: Math.round(h.metres), g: Math.round(g.metres), unit: 'm' },
    { label: 'Ballträger im Kontakt', h: h.carries, g: g.carries },
    { label: 'Linebreaks', h: h.linebreaks, g: g.linebreaks },
    { label: 'Pässe', h: h.passes, g: g.passes },
    { label: 'Offloads', h: h.offloads, g: g.offloads },
    { label: 'Kicks aus der Hand', h: h.kicks, g: g.kicks },
    { label: 'Tackles', h: h.tackles, g: g.tackles },
    { label: 'Verpasste Tackles', h: h.missedTackles, g: g.missedTackles },
    { label: 'Tackle-Quote', h: tq(h), g: tq(g), unit: '%' },
    { label: 'Rucks gewonnen', h: rq(h), g: rq(g), unit: '%' },
    { label: 'Turnover gewonnen', h: h.turnovers, g: g.turnovers },
    { label: 'Handlingfehler', h: h.handlingErrors, g: g.handlingErrors },
    { label: 'Verursachte Penaltys', h: h.penalties, g: g.penalties },
    { label: 'Gelbe Karten', h: h.yellow, g: g.yellow },
    { label: 'Rote Karten', h: h.red, g: g.red },
  ];
}
