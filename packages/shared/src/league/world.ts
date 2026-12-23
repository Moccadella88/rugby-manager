/**
 * Länder und Ligen weltweit: die 15 besten Rugby-Nationen der Weltrangliste und Deutschland, je ein bis drei Spielklassen.
 * Alle Vereine sind erfunden. Die oberste Liga Frankreichs ist die bekannte 14er-Liga (LEAGUE_TEAMS),
 * alle anderen Ligen werden aus Land, Spielklasse und Platz erzeugt (immer gleich).
 */

export type CountryId = 'fr' | 'de' | 'en' | 'nz' | 'za' | 'ie' | 'sc' | 'au' | 'ar' | 'wa' | 'fj' | 'jp' | 'it' | 'ge' | 'us' | 'ws';

export interface Tier {
  /** Name der Spielklasse (erfunden) */
  name: string;
  /** Anzahl der Vereine (gerade Zahl, Hin- und Rückrunde) */
  size: number;
  /** Mittlere Vereinsstärke gegenüber der ersten Liga Frankreichs (Bewertungspunkte vor LEVEL_SCALE) */
  base: number;
  /** Zuschauerplätze im Schnitt */
  capacity: number;
  /** TV-Gelder und Verband je Verein und Saison in T€ */
  tv: number;
  /**
   * Spielmodus nach der Hauptrunde (fehlt: wie die Top 14 mit Barrage, Halbfinale und Finale).
   * final: Platz 1 und 2 spielen das Finale. groups: Staffeln (groups), danach Aufstiegs-Halbfinale über Kreuz und Aufstiegsfinale.
   */
  format?: LeagueFormat;
  /** Staffelnamen bei format groups; die Plätze werden der Reihe nach gleich groß aufgeteilt */
  groups?: string[];
  /** Frühere Anzahl der Plätze (alte Spielstände und gleiche Namen der erfundenen Vereine) */
  legacy?: number;
}

export type LeagueFormat = 'final' | 'groups';

export interface Country {
  id: CountryId;
  name: string;
  /** Spielklassen von oben (1) nach unten */
  tiers: Tier[];
  /** Ticketpreis im Schnitt in € */
  ticket: number;
  /** Weltranglistenplatz der Nationalmannschaft (Dezember 2026) */
  rank: number;
}

export const COUNTRIES: Country[] = [
  { id: 'fr', name: 'Frankreich', rank: 2, ticket: 24, tiers: [
    { name: 'Élite 1', size: 14, base: 0, capacity: 16000, tv: 9000 },
    { name: 'Élite 2', size: 14, base: -10, capacity: 7000, tv: 2200 },
    { name: 'Nationale 3', size: 12, base: -18, capacity: 2500, tv: 400 },
  ] },
  { id: 'de', name: 'Deutschland', rank: 25, ticket: 12, tiers: [
    { name: 'Rugby-Bundesliga', size: 10, base: -8, capacity: 4000, tv: 250, format: 'final', legacy: 12 },
    { name: '2. Rugby-Bundesliga', size: 16, base: -16, capacity: 1500, tv: 80, format: 'groups', groups: ['Nord/Ost', 'Süd/West'], legacy: 10 },
    { name: 'Regionalliga', size: 10, base: -22, capacity: 600, tv: 20 },
  ] },
  { id: 'en', name: 'England', rank: 6, ticket: 26, tiers: [
    { name: 'Premier Division', size: 12, base: -1, capacity: 14000, tv: 6000 },
    { name: 'Championship', size: 12, base: -10, capacity: 5000, tv: 1500 },
    { name: 'National One', size: 14, base: -17, capacity: 2000, tv: 300 },
  ] },
  { id: 'nz', name: 'Neuseeland', rank: 1, ticket: 22, tiers: [
    { name: 'Provinz-Meisterschaft', size: 14, base: 0, capacity: 15000, tv: 4500 },
    { name: 'Heartland-Liga', size: 12, base: -12, capacity: 3000, tv: 500 },
  ] },
  { id: 'za', name: 'Südafrika', rank: 4, ticket: 12, tiers: [
    { name: 'Premier-Division', size: 12, base: 0, capacity: 22000, tv: 3800 },
    { name: 'First Division', size: 12, base: -11, capacity: 6000, tv: 600 },
  ] },
  { id: 'ie', name: 'Irland', rank: 3, ticket: 28, tiers: [
    { name: 'Irish Pro League', size: 10, base: -1, capacity: 13000, tv: 4200 },
    { name: 'Irish Club League', size: 12, base: -12, capacity: 2500, tv: 400 },
  ] },
  { id: 'sc', name: 'Schottland', rank: 5, ticket: 22, tiers: [
    { name: 'Scottish Super League', size: 10, base: -4, capacity: 8000, tv: 2600 },
    { name: 'Scottish National League', size: 10, base: -14, capacity: 1500, tv: 250 },
  ] },
  { id: 'au', name: 'Australien', rank: 7, ticket: 24, tiers: [
    { name: 'Australian Premier Rugby', size: 12, base: -2, capacity: 16000, tv: 3800 },
    { name: 'State League', size: 12, base: -13, capacity: 3000, tv: 400 },
  ] },
  { id: 'ar', name: 'Argentinien', rank: 8, ticket: 9, tiers: [
    { name: 'Liga Nacional', size: 14, base: -5, capacity: 9000, tv: 900 },
    { name: 'Torneo Regional', size: 12, base: -15, capacity: 2500, tv: 150 },
  ] },
  { id: 'wa', name: 'Wales', rank: 9, ticket: 20, tiers: [
    { name: 'Welsh Premiership', size: 12, base: -6, capacity: 7000, tv: 1800 },
    { name: 'Welsh Championship', size: 12, base: -15, capacity: 1500, tv: 200 },
  ] },
  { id: 'fj', name: 'Fidschi', rank: 10, ticket: 5, tiers: [
    { name: 'Fiji Premier League', size: 10, base: -9, capacity: 6000, tv: 250 },
  ] },
  { id: 'jp', name: 'Japan', rank: 11, ticket: 22, tiers: [
    { name: 'Japan Elite League', size: 12, base: -2, capacity: 15000, tv: 5000 },
    { name: 'Japan Division 2', size: 10, base: -12, capacity: 5000, tv: 1200 },
  ] },
  { id: 'it', name: 'Italien', rank: 12, ticket: 15, tiers: [
    { name: 'Campionato Élite', size: 10, base: -8, capacity: 5000, tv: 1200 },
    { name: 'Serie A', size: 12, base: -16, capacity: 1500, tv: 150 },
  ] },
  { id: 'ge', name: 'Georgien', rank: 13, ticket: 6, tiers: [
    { name: 'Georgian Premier League', size: 10, base: -10, capacity: 5000, tv: 300 },
  ] },
  { id: 'us', name: 'USA', rank: 14, ticket: 25, tiers: [
    { name: 'US Pro League', size: 12, base: -9, capacity: 8000, tv: 1800 },
  ] },
  { id: 'ws', name: 'Samoa', rank: 15, ticket: 5, tiers: [
    { name: 'Samoa National League', size: 8, base: -13, capacity: 4000, tv: 120 },
  ] },
];

export const countryById = (id: string): Country => {
  const c = COUNTRIES.find(x => x.id === id);
  if (!c) throw new Error(`Unbekanntes Land ${id}`);
  return c;
};

/** Unterste Spielklasse eines Landes (hier beginnt ein neu gegründeter Verein) */
export const bottomTier = (c: Country): number => c.tiers.length;
