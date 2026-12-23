import { POSITIONS, POSITION_WEIGHT, RATING_KEYS, fromRatings, jitter, physique, mentalBase, ratingsFrom, type PlayerDef, type PlayerStats, type TeamId, type TeamInfo } from './players.ts';
import { RuleError } from './match/rules.ts';
import { altOf, posFit, ratingsAt, type PosFit } from './positions.ts';
import { SAMPLE_TRAITS, fitTraits } from './traits.ts';

/** Anzahl Spieler in der Startformation und auf der Ersatzbank. */
export const STARTERS = 15;
export const BENCH = 8;
export const SQUAD_SIZE = STARTERS + BENCH;
/** Größter Vereinskader (wie in den großen Ligen, z. B. Top 14): Spieltagskader plus Ergänzungsspieler */
export const MAX_SQUAD = 45;
/** Kadergröße der erzeugten Vereine (Platz für Neuzugänge bis MAX_SQUAD) */
export const BASE_SQUAD = 40;

/** Ein Spieler im Spieltagskader, unabhängig davon, wo er gerade aufgestellt ist. */
export interface SquadPlayer extends PlayerStats {
  /** Feste Kader-ID, z. B. „h-7“ (nicht die Match-ID, die hängt an der Rückennummer) */
  id: string;
  team: TeamId;
  name: string;
  /** Stammposition als Rückennummer 1–15 */
  natural: number;
  /** Aktuelle Form 1–100 (50 = normal) */
  form: number;
  /** Alter in Jahren (Ligateams; im eigenen Verein steht es im Trainingsstand) */
  age?: number;
  /** Gehalt in Tausend Euro pro Jahr (für die spätere Finanzplanung) */
  salary?: number;
  /** Nationalität (Länderkürzel wie „nz“, siehe NATIONS) */
  nat?: string;
  /** Mögliche Maximalstärke (Talent) aus Kaderdatei oder Editor; fehlt: aus Alter und Namen */
  pot?: number;
  /** Nebenpositionen (Rückennummern) aus Kaderdatei oder Editor; fehlt: typische Wechsel je Position */
  alt?: number[];
  /** Spielertrainer: der Manager selbst (kein Gehalt als Spieler, nicht verkäuflich, kein Wechselwunsch) */
  pc?: boolean;
}

export interface Squad {
  team: TeamId;
  name: string;
  players: SquadPlayer[];
}

/**
 * Aufstellung: 23 Kader-IDs. Index 0–14 sind die Rückennummern 1–15,
 * Index 15–22 die Ersatzbank (Nummern 16–23).
 */
export type Lineup = string[];

/** Bezeichnung einer Aufstellungsposition (Index 0–22). */
export const slotLabel = (i: number): string => (i < STARTERS ? POSITIONS[i] : 'Bench');
/** Name der Stammposition eines Spielers. */
export const naturalPos = (p: SquadPlayer): string => POSITIONS[p.natural - 1];
/** Spielt der Spieler auf diesem Platz außerhalb seiner Stammposition? (Bank zählt nicht) */
export const outOfPosition = (p: SquadPlayer, slot: number): boolean => slot < STARTERS && posFit(p, slot + 1) !== 'natural';
/** Passung auf einem Kaderplatz (Bank: immer Stammposition) */
export const slotFit = (p: SquadPlayer, slot: number): PosFit => (slot < STARTERS ? posFit(p, slot + 1) : 'natural');
/** Gesamtstärke auf einem Kaderplatz (mit Malus für Neben- und fremde Positionen) */
export const overallAt = (p: SquadPlayer, slot: number, rt = p.rt): number => {
  const fit = slotFit(p, slot);
  return fit === 'natural' || !rt ? overall({ ...p, rt }) : overall({ ...p, rt: ratingsAt(rt, fit) });
};
/** Nebenpositionen als Text */
export const altText = (p: SquadPlayer): string => altOf(p).map(n => POSITIONS[n - 1]).join(', ');

export function formLabel(form: number): string {
  if (form >= 85) return 'Topform';
  if (form >= 65) return 'Gut';
  if (form >= 45) return 'Normal';
  if (form >= 25) return 'Schwach';
  return 'Formtief';
}

/**
 * Grundwerte je Spieler: [Name, Stammposition, Tempo (m), Kraft, Tackletechnik, Passen, Kicken, Side-Step, Ballsicherheit, Fangen (je 0–3), Form (1–10)].
 * Daraus entstehen Bewertungen 1–100 mit fester Streuung je Spieler (ratingsFrom).
 */
type Row = [string, number, number, number, number, number, number, number, number, number, number];

function makeSquadPlayers(team: TeamId, rows: Row[]): SquadPlayer[] {
  return rows.map(([name, natural, spd, str, tck, pas, kck, sst, bsi, fng, form], i) => {
    const ph = physique(natural, name);
    const fr = fromRatings(ratingsFrom(name, { spd, str, tck, pas, kck, sst, bsi, fng, tec: ph.tec, ...mentalBase(natural) }));
    const p: SquadPlayer = {
      id: `${team}-${i + 1}`, team, name, natural, form: Math.max(1, Math.min(100, form * 10 + jitter(name, 'form', 4))), ht: ph.ht, wt: ph.wt,
      ...fr,
      traits: fitTraits(SAMPLE_TRAITS[name], { natural, rt: fr.rt, ht: ph.ht, name }),
    };
    return { ...p, salary: salaryOf(p, 24 + (jitter(name, 'age', 6) + 6) % 10, i < STARTERS) };
  });
}

/** Gesamtstärke eines Spielers (1–100): Bewertungen gewichtet nach seiner Position (ohne Position: Durchschnitt) */
export const overall = (p: PlayerStats): number => {
  const r = p.rt;
  if (!r) return 50;
  const w = POSITION_WEIGHT[(p as { natural?: number }).natural ?? 0];
  if (!w) { const v = Object.values(r); return Math.round(v.reduce((a, b) => a + b, 0) / v.length); }
  let a = 0, b = 0;
  RATING_KEYS.forEach((k, i) => { const v = r[k]; if (v !== undefined) { a += v * w[i]; b += w[i]; } });
  return Math.round(a / b);
};

/**
 * Gehalt in Tausend Euro pro Jahr: steigt stark mit der Qualität (Stars verdienen ein Vielfaches),
 * Stammspieler und erfahrene Spieler bekommen etwas mehr, junge Ergänzungsspieler wenig.
 */
export function salaryOf(p: PlayerStats, age: number, regular: boolean): number {
  // Gesamtstärke nach Position liegt etwa 3 Punkte über dem alten Durchschnitt aller Werte
  const q = Math.max(0, overall(p) - 33);
  const base = 35 + q * q * 0.22;
  const exp = age < 22 ? 0.6 : age < 25 ? 0.85 : age > 32 ? 0.9 : 1;
  return Math.round((base * exp * (regular ? 1.15 : 0.9)) / 5) * 5;
}

/** Erfundene Beispielkader (15 Starter mit den Standardwerten je Position + 8 Ersatzspieler). */
export const SAMPLE_SQUADS: Record<TeamId, Squad> = {
  h: {
    team: 'h',
    name: 'RC Rheintal',
    players: makeSquadPlayers('h', [
      ['Becker', 1, 6, 3, 2, 0, 0, 0, 1, 0, 7],
      ['Wolf', 2, 6, 2, 2, 1, 0, 0, 2, 1, 6],
      ['Krüger', 3, 6, 3, 2, 0, 0, 0, 1, 0, 8],
      ['Hahn', 4, 6, 2, 2, 0, 0, 0, 2, 2, 5],
      ['Lorenz', 5, 6, 2, 2, 0, 0, 0, 2, 2, 7],
      ['Vogel', 6, 7, 2, 3, 1, 0, 1, 2, 1, 6],
      ['Brandt', 7, 7, 2, 3, 1, 0, 1, 2, 1, 9],
      ['Kaiser', 8, 7, 3, 2, 1, 0, 1, 2, 2, 7],
      ['Seidel', 9, 8, 1, 1, 3, 1, 2, 3, 1, 6],
      ['Frank', 10, 8, 1, 1, 3, 3, 2, 2, 2, 8],
      ['Roth', 11, 10, 1, 1, 1, 0, 3, 2, 2, 7],
      ['Busch', 12, 8, 2, 2, 2, 1, 1, 2, 1, 4],
      ['Lange', 13, 9, 2, 2, 2, 1, 2, 2, 2, 6],
      ['Peters', 14, 10, 1, 1, 1, 0, 3, 2, 2, 8],
      ['Winter', 15, 9, 1, 2, 2, 2, 3, 3, 3, 7],
      ['Schulz', 2, 6, 2, 1, 1, 0, 0, 2, 2, 6],
      ['Neumann', 1, 6, 3, 1, 0, 0, 0, 2, 0, 8],
      ['Schröder', 3, 6, 2, 2, 0, 0, 0, 1, 1, 4],
      ['Zimmer', 4, 6, 3, 2, 0, 0, 0, 1, 2, 7],
      ['Fuchs', 7, 8, 2, 2, 1, 0, 1, 2, 1, 9],
      ['Jung', 9, 8, 1, 1, 2, 1, 2, 3, 1, 5],
      ['Weber', 10, 8, 1, 1, 2, 3, 2, 2, 1, 6],
      ['Schmitt', 13, 9, 2, 2, 1, 1, 2, 2, 2, 8],
      // Ergänzungsspieler (nicht im Spieltagskader): füllen die Bank bei Verletzungen und Müdigkeit auf
      ['Hoffmann', 1, 6, 2, 2, 0, 0, 0, 1, 0, 5],
      ['Schäfer', 2, 6, 2, 1, 1, 0, 0, 1, 1, 6],
      ['Koch', 3, 6, 2, 2, 0, 0, 0, 1, 0, 5],
      ['Bauer', 4, 6, 2, 2, 0, 0, 0, 1, 2, 6],
      ['Richter', 5, 6, 2, 1, 0, 0, 0, 2, 1, 5],
      ['Klein', 6, 7, 2, 2, 1, 0, 1, 1, 1, 6],
      ['Schwarz', 6, 7, 2, 2, 0, 0, 1, 2, 1, 4],
      ['Meyer', 8, 7, 2, 2, 1, 0, 1, 1, 1, 5],
      ['Wagner', 9, 8, 1, 1, 2, 1, 1, 2, 1, 6],
      ['Hartmann', 10, 8, 1, 1, 2, 2, 1, 2, 1, 5],
      ['Krause', 11, 9, 1, 1, 1, 0, 2, 2, 1, 6],
      ['Lehmann', 12, 8, 2, 2, 1, 1, 1, 2, 1, 5],
      ['Köhler', 13, 8, 2, 1, 2, 1, 1, 2, 1, 7],
      ['Herrmann', 14, 9, 1, 1, 1, 0, 2, 1, 2, 5],
      ['König', 15, 8, 1, 1, 2, 2, 2, 2, 2, 6],
      ['Walter', 3, 6, 3, 1, 0, 0, 0, 1, 0, 4],
      ['Mayer', 7, 7, 1, 2, 1, 0, 1, 2, 1, 6],
    ]),
  },
  g: {
    team: 'g',
    name: 'Hafen Wanderers',
    players: makeSquadPlayers('g', [
      ['Moreau', 1, 6, 3, 2, 0, 0, 0, 1, 0, 6],
      ['Kelly', 2, 6, 2, 2, 1, 0, 0, 2, 1, 7],
      ['Dubois', 3, 6, 3, 2, 0, 0, 0, 1, 0, 5],
      ['Walsh', 4, 6, 2, 2, 0, 0, 0, 2, 2, 8],
      ['Ruiz', 5, 6, 2, 2, 0, 0, 0, 2, 2, 6],
      ['Fontaine', 6, 7, 2, 3, 1, 0, 1, 2, 1, 7],
      ['Byrne', 7, 7, 2, 3, 1, 0, 1, 2, 1, 6],
      ['Martin', 8, 7, 3, 2, 1, 0, 1, 2, 2, 8],
      ['Navarro', 9, 8, 1, 1, 3, 1, 2, 3, 1, 7],
      ['Keane', 10, 8, 1, 1, 3, 3, 2, 2, 2, 6],
      ['Lefèvre', 11, 10, 1, 1, 1, 0, 3, 2, 2, 9],
      ['Doyle', 12, 8, 2, 2, 2, 1, 1, 2, 1, 5],
      ['Garnier', 13, 9, 2, 2, 2, 1, 2, 2, 2, 7],
      ['Ryan', 14, 10, 1, 1, 1, 0, 3, 2, 2, 6],
      ['Costa', 15, 9, 1, 2, 2, 2, 3, 3, 3, 8],
      ["O'Brien", 2, 6, 2, 2, 1, 0, 0, 1, 1, 7],
      ['Lambert', 1, 6, 3, 2, 0, 0, 0, 1, 0, 5],
      ['Girard', 3, 6, 3, 1, 0, 0, 0, 2, 0, 6],
      ['Murphy', 5, 6, 2, 2, 0, 0, 0, 2, 3, 8],
      ['Duval', 6, 7, 2, 3, 0, 0, 1, 2, 1, 4],
      ['Nolan', 9, 8, 1, 1, 3, 0, 2, 2, 1, 7],
      ['Perrin', 12, 8, 2, 2, 2, 2, 1, 2, 1, 6],
      ['Quinn', 15, 9, 1, 1, 2, 2, 2, 2, 3, 9],
    ]),
  },
};

/** Standardaufstellung: die ersten 23 Spieler des Kaders in ihrer gespeicherten Reihenfolge. */
export const defaultLineup = (squad: Squad): Lineup => squad.players.slice(0, SQUAD_SIZE).map(p => p.id);

/** Prüft, dass die Aufstellung 23 verschiedene Spieler des Kaders enthält (15 Starter, 8 Bank). Wirft RuleError. */
export function validateLineup(squad: Squad, lineup: unknown): Lineup {
  if (!Array.isArray(lineup) || lineup.length !== SQUAD_SIZE || squad.players.length < SQUAD_SIZE) throw new RuleError(`Die Aufstellung braucht ${STARTERS} Starter und ${BENCH} Ersatzspieler.`);
  const ids = new Set(squad.players.map(p => p.id));
  const seen = new Set<string>();
  for (const id of lineup) {
    if (typeof id !== 'string' || !ids.has(id)) throw new RuleError('Unbekannter Spieler in der Aufstellung.');
    if (seen.has(id)) throw new RuleError('Ein Spieler steht doppelt in der Aufstellung.');
    seen.add(id);
  }
  return lineup as Lineup;
}

/**
 * Tauscht zwei Plätze der Aufstellung (beliebige Positionen, auch Bank).
 * Steht einer der beiden nicht im Spieltagskader, nimmt er den Platz des anderen ein.
 */
export function swapInLineup(lineup: Lineup, a: string, b: string): Lineup {
  const i = lineup.indexOf(a), j = lineup.indexOf(b);
  if (i < 0 && j < 0) return lineup;
  if (i < 0 || j < 0) { const next = [...lineup]; next[i < 0 ? j : i] = i < 0 ? a : b; return next; }
  const next = [...lineup];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * Wandelt Kader + Aufstellung in die 15 Matchspieler um. Die Match-ID und Rückennummer
 * hängen am Platz (h1 … h15), damit Engine und Aufstellungen unverändert bleiben.
 */
export function lineupToTeam(squad: Squad, lineup: Lineup = defaultLineup(squad)): TeamInfo {
  validateLineup(squad, lineup);
  const byId = new Map(squad.players.map(p => [p.id, p]));
  const players: PlayerDef[] = lineup.slice(0, STARTERS).map((sid, i) => {
    const p0 = byId.get(sid)!, fit = posFit(p0, i + 1);
    // Neben- oder fremde Position: Fertigkeiten mit Malus
    const q = fit === 'natural' || !p0.rt ? p0 : { ...p0, ...fromRatings(ratingsAt(p0.rt, fit)) };
    const { spd, str, tck, pas, kck, sst, bsi, fng, ht, wt, tec, rt, name, traits, dis, vis, cre, weak } = q;
    return { id: `${squad.team}${i + 1}`, team: squad.team, n: i + 1, name, pos: POSITIONS[i], sid, spd, str, tck, pas, kck, sst, bsi, fng, ht, wt, tec, dis, vis, cre, rt, traits, ...(weak ? { weak } : {}) };
  });
  const bench: PlayerDef[] = lineup.slice(STARTERS).filter(sid => byId.has(sid)).map((sid, i) => {
    const p = byId.get(sid)!;
    const { spd, str, tck, pas, kck, sst, bsi, fng, ht, wt, tec, rt, name, traits, dis, vis, cre, weak } = p;
    return { id: `${squad.team}b${i + 1}`, team: squad.team, n: STARTERS + 1 + i, name, pos: naturalPos(p), sid, spd, str, tck, pas, kck, sst, bsi, fng, ht, wt, tec, dis, vis, cre, rt, traits, ...(weak ? { weak } : {}) };
  });
  return { name: squad.name, players, bench };
}
