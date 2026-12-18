/**
 * Spielerbewertung im Match (Noten 1,0 bis 10,0, Start 6,0 wie bei bekannten Sport-Apps).
 * Jede Aktion zählt mit einem Gewicht, das von der Position abhängt: Ein Tackle ist für einen
 * Flanker mehr wert als für einen Außen, ein präziser Kick mehr für den Verbinder als für einen Pfeiler.
 */

/** Zähler je Spieler im laufenden Spiel */
export interface PlayerMatchStats {
  /** Ballträger im Kontakt */
  carries: number;
  /** Erlaufene Meter mit Ball */
  metres: number;
  linebreaks: number;
  /** Ausgespielte oder durchbrochene Verteidiger */
  beaten: number;
  passes: number;
  offloads: number;
  tries: number;
  /** Letzter Pass vor einem Versuch */
  assists: number;
  tackles: number;
  missed: number;
  /** Eroberte Bälle (Ruck, Abfangen, im Tackling entrissen) */
  turnovers: number;
  /** Handlingfehler: Knock-on, Pass fällt herunter, Ball nicht gesichert */
  errors: number;
  /** Verursachte Penaltys */
  penalties: number;
  yellow: number;
  red: number;
  kicks: number;
  kicksGood: number;
  /** Torkicks (Conversion, Penalty, Drop-Goal) */
  goals: number;
  goalsMissed: number;
  /** Sicher gefangene hohe Bälle */
  catches: number;
  /** Gewonnene Luftkämpfe */
  aerials: number;
  /** Gefangene eigene Einwürfe und geklaute fremde */
  lineouts: number;
  steals: number;
  scrumsWon: number;
  scrumsLost: number;
  points: number;
}

export type PStatKey = keyof PlayerMatchStats;

export const emptyPStats = (): PlayerMatchStats => ({
  carries: 0, metres: 0, linebreaks: 0, beaten: 0, passes: 0, offloads: 0, tries: 0, assists: 0, tackles: 0, missed: 0, turnovers: 0,
  errors: 0, penalties: 0, yellow: 0, red: 0, kicks: 0, kicksGood: 0, goals: 0, goalsMissed: 0, catches: 0, aerials: 0, lineouts: 0,
  steals: 0, scrumsWon: 0, scrumsLost: 0, points: 0,
});

/** Positionsgruppen für die Gewichtung */
export type PosGroup = 'front' | 'lock' | 'back' | 'nine' | 'ten' | 'centre' | 'three';
export const POS_GROUP_LABEL: Record<PosGroup, string> = {
  front: 'Erste Reihe', lock: 'Zweite Reihe', back: 'Dritte Reihe', nine: 'Gedrängehalb', ten: 'Verbinder', centre: 'Innen', three: 'Außen/Schluss',
};
export function posGroup(n: number): PosGroup {
  if (n <= 3) return 'front';
  if (n <= 5) return 'lock';
  if (n <= 8) return 'back';
  if (n === 9) return 'nine';
  if (n === 10) return 'ten';
  if (n === 12 || n === 13) return 'centre';
  return 'three';
}

type W = Partial<Record<PStatKey | 'kicksBad', number>>;
/** Gleiche Gewichte für alle Positionen (Metres je 10 m, Fehlkicks = kicks − kicksGood) */
const BASE: W = {
  tries: 0.9, assists: 0.45, linebreaks: 0.3, beaten: 0.12, turnovers: 0.45, errors: -0.4, penalties: -0.4, yellow: -1.0, red: -2.5,
  offloads: 0.2, goals: 0.25, goalsMissed: -0.2, catches: 0.1, aerials: 0.25, lineouts: 0.1, steals: 0.4,
};
/** Positionsspezifische Gewichte (ergänzen bzw. ersetzen BASE) */
const POS: Record<PosGroup, W> = {
  // Erste Reihe: Scrum, Tackles, harte Meter im Kontakt
  front: { carries: 0.12, metres: 0.2, tackles: 0.12, missed: -0.25, passes: 0.02, kicksGood: 0.05, kicksBad: -0.2, scrumsWon: 0.06, scrumsLost: -0.08 },
  // Zweite Reihe: Lineout und Tackles
  lock: { carries: 0.1, metres: 0.15, tackles: 0.15, missed: -0.25, passes: 0.02, kicksGood: 0.05, kicksBad: -0.2, lineouts: 0.25, steals: 0.5, scrumsWon: 0.03, scrumsLost: -0.04 },
  // Dritte Reihe: Tackles und Ballgewinne vor allem
  back: { carries: 0.12, metres: 0.15, tackles: 0.18, missed: -0.35, passes: 0.02, kicksGood: 0.05, kicksBad: -0.2, turnovers: 0.6, lineouts: 0.2, scrumsWon: 0.01, scrumsLost: -0.02 },
  // Gedrängehalb: Passspiel und Box-Kicks
  nine: { carries: 0.05, metres: 0.1, tackles: 0.1, missed: -0.3, passes: 0.03, kicksGood: 0.06, kicksBad: -0.12 },
  // Verbinder: Spielsteuerung, Kicks und Torkicks
  ten: { carries: 0.05, metres: 0.1, tackles: 0.1, missed: -0.3, passes: 0.04, kicksGood: 0.08, kicksBad: -0.12, goals: 0.3 },
  // Innen: Kontakt, Offloads, Abwehr in der Mitte
  centre: { carries: 0.1, metres: 0.12, tackles: 0.12, missed: -0.35, passes: 0.03, offloads: 0.25, kicksGood: 0.06, kicksBad: -0.12 },
  // Außen und Schluss: Meter, Fangsicherheit, letzte Linie
  three: { carries: 0.08, metres: 0.12, tackles: 0.08, missed: -0.4, passes: 0.02, kicksGood: 0.05, kicksBad: -0.15, catches: 0.2, aerials: 0.3 },
};

/** Bezeichnungen der Faktoren (für Begründung und Anzeige) */
export const FACTOR_LABEL: Record<string, string> = {
  tries: 'Tries', assists: 'Try-Vorlagen', linebreaks: 'Linebreaks', beaten: 'Ausgespielte Gegner', turnovers: 'Ballgewinne', errors: 'Handlingfehler',
  penalties: 'Verursachte Penaltys', yellow: 'Gelbe Karte', red: 'Rote Karte', offloads: 'Offloads', goals: 'Torkicks verwandelt', goalsMissed: 'Torkicks vergeben',
  catches: 'Hohe Bälle gefangen', aerials: 'Luftkämpfe gewonnen', lineouts: 'Lineout-Bälle', steals: 'Lineout geklaut', carries: 'Ballträger im Kontakt',
  metres: 'Meter', tackles: 'Tackles', missed: 'Verpasste Tackles', passes: 'Pässe', kicksGood: 'Präzise Kicks', kicksBad: 'Verzogene Kicks',
  scrumsWon: 'Scrums gewonnen', scrumsLost: 'Scrums verloren',
};

export const RATING_BASE = 6;
export const RATING_MIN = 1, RATING_MAX = 10;
/** Wie schnell sich die Note von 6,0 entfernt: Summe der Beiträge 2 → etwa 7,1, 5 → etwa 8,5, −2 → etwa 4,6 */
export const RATING_SPREAD = 7;

/** Beiträge der einzelnen Faktoren zur Note (nur Faktoren ungleich 0) */
export function ratingFactors(ps: PlayerMatchStats, n: number): { key: string; value: number; pts: number }[] {
  const w: W = { ...BASE, ...POS[posGroup(n)] };
  const val = (k: string): number => k === 'kicksBad' ? ps.kicks - ps.kicksGood : k === 'metres' ? ps.metres / 10 : (ps as unknown as Record<string, number>)[k] ?? 0;
  const out: { key: string; value: number; pts: number }[] = [];
  for (const [k, wt] of Object.entries(w)) {
    const v = val(k);
    if (!v || !wt) continue;
    out.push({ key: k, value: k === 'metres' ? Math.round(ps.metres) : v, pts: Math.round(v * wt * 100) / 100 });
  }
  return out.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
}

/** Note 1,0 bis 10,0 (eine Nachkommastelle); ohne Aktionen 6,0 */
export function matchRating(ps: PlayerMatchStats | undefined, n: number): number {
  if (!ps) return RATING_BASE;
  const sum = ratingFactors(ps, n).reduce((a, f) => a + f.pts, 0);
  // Abnehmender Zuwachs: Die ersten Aktionen bewegen die Note deutlich, eine 10 oder 1 gibt es nur bei außergewöhnlichen Spielen
  const r = RATING_BASE + (sum >= 0 ? (RATING_MAX - RATING_BASE) * Math.tanh(sum / RATING_SPREAD) : (RATING_BASE - RATING_MIN) * Math.tanh(sum / RATING_SPREAD));
  return Math.round(Math.max(RATING_MIN, Math.min(RATING_MAX, r)) * 10) / 10;
}

/** Hat der Spieler schon etwas gemacht (sonst zeigt die Anzeige „–“) */
export const hasActions = (ps: PlayerMatchStats | undefined): boolean => !!ps && Object.values(ps).some(v => v);

/** Einstufung für Farbe und Kommentar */
export type RatingBand = 'top' | 'good' | 'ok' | 'weak' | 'bad';
export function ratingBand(r: number): RatingBand {
  return r >= 8 ? 'top' : r >= 7 ? 'good' : r >= 5.5 ? 'ok' : r >= 4.5 ? 'weak' : 'bad';
}

/** Note als Text mit Komma (7,4) */
export const fmtRating = (r: number): string => r.toFixed(1).replace('.', ',');
