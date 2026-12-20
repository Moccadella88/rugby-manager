/**
 * Länder und Ligen für den Spielmodus „Neues Spiel“: Jedes Land hat drei Spielklassen.
 * Alle Vereine sind erfunden. Die oberste Liga Frankreichs ist die bekannte 14er-Liga (LEAGUE_TEAMS),
 * alle anderen Ligen werden aus Land, Spielklasse und Platz erzeugt (immer gleich).
 */

export type CountryId = 'fr' | 'de' | 'en';

export interface Tier {
  /** Name der Spielklasse (erfunden) */
  name: string;
  /** Anzahl der Vereine (gerade Zahl, Hin- und Rückrunde) */
  size: number;
  /** Mittlere Vereinsstärke gegenüber der ersten Liga Frankreichs (Bewertungspunkte vor LEVEL_SCALE) */
  base: number;
  /** Zuschauerplätze im Schnitt */
  capacity: number;
}

export interface Country {
  id: CountryId;
  name: string;
  /** Spielklassen von oben (1) nach unten */
  tiers: Tier[];
}

export const COUNTRIES: Country[] = [
  { id: 'fr', name: 'Frankreich', tiers: [
    { name: 'Élite 1', size: 14, base: 0, capacity: 16000 },
    { name: 'Élite 2', size: 14, base: -10, capacity: 7000 },
    { name: 'Nationale 3', size: 12, base: -18, capacity: 2500 },
  ] },
  { id: 'de', name: 'Deutschland', tiers: [
    { name: 'Rugby-Bundesliga', size: 12, base: -8, capacity: 4000 },
    { name: '2. Rugby-Bundesliga', size: 10, base: -16, capacity: 1500 },
    { name: 'Regionalliga', size: 10, base: -22, capacity: 600 },
  ] },
  { id: 'en', name: 'England', tiers: [
    { name: 'Premier Division', size: 12, base: -1, capacity: 14000 },
    { name: 'Championship', size: 12, base: -10, capacity: 5000 },
    { name: 'National One', size: 14, base: -17, capacity: 2000 },
  ] },
];

export const countryById = (id: string): Country => {
  const c = COUNTRIES.find(x => x.id === id);
  if (!c) throw new Error(`Unbekanntes Land ${id}`);
  return c;
};

/** Unterste Spielklasse eines Landes (hier beginnt ein neu gegründeter Verein) */
export const bottomTier = (c: Country): number => c.tiers.length;
