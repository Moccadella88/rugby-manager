import type { Vec } from './geometry.ts';

export type TeamId = 'h' | 'g';

/** Spielerwerte: Tempo in Metern pro Phase, alle anderen 0–3 (später höher möglich). */
export interface PlayerStats {
  /** Tempo, m pro Phase */
  spd: number;
  /** Kraft */
  str: number;
  /** Tackletechnik */
  tck: number;
  /** Passen */
  pas: number;
  /** Kicken */
  kck: number;
  /** Side-Step */
  sst: number;
  /** Ballsicherheit */
  bsi: number;
  /** Fangen */
  fng: number;
  /** Körpergröße in cm (wichtig für Springer in der Lineout) */
  ht: number;
  /** Körpergewicht in kg (Gesamtgewicht der Packung im Scrum) */
  wt: number;
}

export interface PlayerDef extends PlayerStats {
  id: string;
  team: TeamId;
  /** Rückennummer 1–15 */
  n: number;
  name: string;
  pos: string;
}

export interface PlayerState extends PlayerDef, Vec {
  /** Bevorzugte Breitenposition in der Abwehrlinie */
  lane: number;
  /** Verbleibende Phasen auf der Strafbank (0 = auf dem Feld) */
  off: number;
}

/** Positionen nach Rückennummer 1–15 (englische Bezeichnungen wie im internationalen Rugby). */
export const POSITIONS = [
  'Loosehead Prop', 'Hooker', 'Tighthead Prop', 'Lock', 'Lock', 'Blindside Flanker', 'Openside Flanker', 'Number 8',
  'Scrum-half', 'Fly-half', 'Left Wing', 'Inside Centre', 'Outside Centre', 'Right Wing', 'Fullback',
];

/** Typische Größe (cm) und Gewicht (kg) je Rückennummer. */
const BODY: Record<number, [number, number]> = {
  1: [183, 117], 2: [180, 108], 3: [185, 121], 4: [200, 117], 5: [198, 114], 6: [191, 109], 7: [186, 104], 8: [192, 113],
  9: [175, 82], 10: [180, 88], 11: [183, 90], 12: [185, 98], 13: [184, 95], 14: [182, 89], 15: [185, 92],
};

/** Größe und Gewicht eines Spielers: typischer Wert der Stammposition, je Name leicht verschieden (deterministisch). */
export function physique(natural: number, name: string): { ht: number; wt: number } {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [ht, wt] = BODY[natural];
  return { ht: ht + (h % 9) - 4, wt: wt + ((h >>> 4) % 11) - 5 };
}

export const STAT_LABELS: Record<keyof PlayerStats, string> = {
  spd: 'Tempo',
  str: 'Kraft',
  tck: 'Tackletechnik',
  pas: 'Passen',
  kck: 'Kicken',
  sst: 'Side-Step',
  bsi: 'Ballsicherheit',
  fng: 'Fangen',
  ht: 'Größe',
  wt: 'Gewicht',
};

/** Typische Werte je Rückennummer: [Tempo, Kraft, Tackletechnik, Passen, Kicken, Side-Step, Ballsicherheit, Fangen] */
const BASE: Record<number, number[]> = {
  1: [6, 3, 2, 0, 0, 0, 1, 0], 2: [6, 2, 2, 1, 0, 0, 2, 1], 3: [6, 3, 2, 0, 0, 0, 1, 0],
  4: [6, 2, 2, 0, 0, 0, 2, 2], 5: [6, 2, 2, 0, 0, 0, 2, 2], 6: [7, 2, 3, 1, 0, 1, 2, 1],
  7: [7, 2, 3, 1, 0, 1, 2, 1], 8: [7, 3, 2, 1, 0, 1, 2, 2], 9: [8, 1, 1, 3, 1, 2, 3, 1],
  10: [8, 1, 1, 3, 3, 2, 2, 2], 11: [10, 1, 1, 1, 0, 3, 2, 2], 12: [8, 2, 2, 2, 1, 1, 2, 1],
  13: [9, 2, 2, 2, 1, 2, 2, 2], 14: [10, 1, 1, 1, 0, 3, 2, 2], 15: [9, 1, 2, 2, 2, 3, 3, 3],
};

export function makeSquad(team: TeamId, names: string[]): PlayerDef[] {
  return names.slice(0, 15).map((name, i) => {
    const n = i + 1;
    const [spd, str, tck, pas, kck, sst, bsi, fng] = BASE[n];
    return { id: team + n, team, n, name, pos: POSITIONS[i], spd, str, tck, pas, kck, sst, bsi, fng, ...physique(n, name) };
  });
}

export interface TeamInfo {
  name: string;
  players: PlayerDef[];
}

/** Erfundene Beispielteams für Entwicklung und Tests. */
export const SAMPLE_TEAMS: Record<TeamId, TeamInfo> = {
  h: {
    name: 'RC Rheintal',
    players: makeSquad('h', ['Becker', 'Wolf', 'Krüger', 'Hahn', 'Lorenz', 'Vogel', 'Brandt', 'Kaiser', 'Seidel', 'Frank', 'Roth', 'Busch', 'Lange', 'Peters', 'Winter']),
  },
  g: {
    name: 'Hafen Wanderers',
    players: makeSquad('g', ['Moreau', 'Kelly', 'Dubois', 'Walsh', 'Ruiz', 'Fontaine', 'Byrne', 'Martin', 'Navarro', 'Keane', 'Lefèvre', 'Doyle', 'Garnier', 'Ryan', 'Costa']),
  },
};

/** Passweite: 12 m + 5 × Passen + 2 × Kraft. */
export const passRange = (p: PlayerStats): number => 12 + p.pas * 5 + p.str * 2;
/** Kickweite: 18 m + 10 × Kicken (Frei- und Straftritte +15 m). */
export const kickRange = (p: PlayerStats): number => 18 + p.kck * 10;

/** Lineout: Größenbonus des Springers (ab 194 cm +1, ab 200 cm +2). */
export const jumpBonus = (p: { ht: number }): number => (p.ht >= 200 ? 2 : p.ht >= 194 ? 1 : 0);

/** Gesamtgewicht der Packung (Nr. 1–8) in kg. */
export const packWeight = (players: { n: number; wt: number; off?: number }[]): number =>
  players.filter(p => p.n <= 8 && !p.off).reduce((a, p) => a + p.wt, 0);

/** Scrum: Gewichtsvorteil der schwereren Packung, +1 je angefangene 30 kg Unterschied (gerundet), höchstens +2. */
export const weightEdge = (heavier: number, lighter: number): number => Math.min(2, Math.max(0, Math.round((heavier - lighter) / 30)));
