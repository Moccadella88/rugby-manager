import type { Vec } from './geometry.ts';
import { SAMPLE_TRAITS, fitTraits, type TraitId } from './traits.ts';

export type TeamId = 'h' | 'g';

/**
 * Spielerwerte für die Engine, abgeleitet aus den Bewertungen 1–100 (rt):
 * Tempo in Metern pro Phase (5 bis 10), alle Fertigkeiten als Würfelbonus 0 bis 3 mit einer Nachkommastelle.
 */
export interface PlayerStats {
  /** Bewertungen 1–100 (Quelle der Werte, so werden sie angezeigt) */
  rt?: Ratings;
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
  /** Kicktechnik 0–3: Schlagtechnik, die neben Kraft und Kicken die Weite bestimmt (fehlt in alten Spielständen) */
  tec?: number;
  /** Besondere Fähigkeiten und Schwächen (siehe traits.ts) */
  traits?: TraitId[];
  /** Starke Hand (fehlt: aus dem Namen abgeleitet, siehe match/sides.ts) */
  hand?: 'L' | 'R' | 'B';
  /** Starker Fuß (fehlt: aus dem Namen abgeleitet) */
  foot?: 'L' | 'R' | 'B';
  /** Ausgleich der schwachen Seite in % (Training): 0 = voller Malus, 100 = beidseitig gleich gut */
  weak?: { hand?: number; foot?: number };
  /** Disziplin, Spielübersicht, Kreativität als Würfelbonus 0–3 (Quelle sind die Bewertungen in rt; fehlt in alten Spielständen) */
  dis?: number;
  vis?: number;
  cre?: number;
}

export interface PlayerDef extends PlayerStats {
  /** Frische 0–100 (100 = ausgeruht). Sinkt im Spiel durch Laufen, Kontakte und Spielzeit; unter 70 % werden alle Werte schwächer */
  fr?: number;
  id: string;
  team: TeamId;
  /** Rückennummer 1–15 */
  n: number;
  name: string;
  pos: string;
  /** Kader-ID (für Einsatzminuten im Vereinsteil) */
  sid?: string;
}

/** Frische-Malus: −0,1 auf alle Würfelboni je 10 % unter 70 %, Tempo bis −15 % bei 40 % */
export const freshMalus = (fresh: number): number => Math.max(0, (70 - fresh) / 100);

/** Werte, die durch Müdigkeit sinken */
export const FATIGUE_KEYS = ['spd', 'str', 'tck', 'pas', 'kck', 'sst', 'bsi', 'fng', 'tec'] as const;

export interface PlayerState extends PlayerDef, Vec {
  /** Frische zu Spielbeginn bzw. beim Einwechseln und die Werte zu diesem Zeitpunkt (Grundlage für den Müdigkeits-Malus) */
  fr0?: number;
  s0?: Partial<Record<(typeof FATIGUE_KEYS)[number], number>>;
  /** Rückennummer, wenn sie von der Platznummer n abweicht (Einwechselspieler behalten ihre Nummer, z. B. 19 für die 5) */
  shirt?: number;
  /** Bevorzugte Breitenposition in der Abwehrlinie */
  lane: number;
  /** Verbleibende Phasen auf der Strafbank (0 = auf dem Feld) */
  off: number;
}

/* ---------- Bewertungen 1–100 ---------- */

export const RATING_KEYS = ['spd', 'str', 'sst', 'tck', 'pas', 'kck', 'tec', 'bsi', 'fng', 'dis', 'vis', 'cre'] as const;
/** Mentale Werte: Disziplin, Spielübersicht, Kreativität (fehlen sie in alten Spielständen, gilt 50) */
export const MENTAL_KEYS = ['dis', 'vis', 'cre'] as const;
export type MentalKey = (typeof MENTAL_KEYS)[number];
export const isMental = (k: string): k is MentalKey => (MENTAL_KEYS as readonly string[]).includes(k);
export type RatingKey = (typeof RATING_KEYS)[number];
export type Ratings = Record<RatingKey, number>;

const clampR = (r: number) => Math.max(1, Math.min(100, Math.round(r)));
/**
 * Bewertung 1–100 → Würfelbonus (eine Nachkommastelle). Profis liegen zwischen etwa 30 und 100:
 * 30 → 0, 49 → 1, 68 → 2, 87 → 3, 100 → 3,7. Darunter gibt es keinen Bonus.
 */
export const skillOf = (r: number): number => Math.round(Math.max(0, Math.min(3.7, (clampR(r) - SKILL_BASE) / SKILL_STEP)) * 10) / 10;
export const SKILL_BASE = 30, SKILL_STEP = 19;
/** Tempo: 100 entspricht 35 km/h Höchstgeschwindigkeit, die Bewertung ist also km/h × 100 / 35 */
export const KMH_MAX = 35;
export const kmhOf = (r: number): number => Math.round((clampR(r) * KMH_MAX) / 100 * 10) / 10;
/** km/h → Meter pro Phase in der Engine: 24 km/h ≈ 5 m, 34 km/h = 10 m */
export const KMH_BASE = 24, KMH_PER_M = 2;
export const speedOf = (r: number): number => Math.round(Math.max(3, 5 + (kmhOf(r) - KMH_BASE) / KMH_PER_M) * 10) / 10;

/** Engine-Werte aus den Bewertungen */
export function fromRatings(rt: Ratings): Pick<PlayerStats, 'spd' | 'str' | 'tck' | 'pas' | 'kck' | 'sst' | 'bsi' | 'fng' | 'tec' | 'rt' | 'dis' | 'vis' | 'cre'> {
  for (const k of MENTAL_KEYS) if (rt[k] === undefined) rt = { ...rt, [k]: 50 };
  return {
    rt, spd: speedOf(rt.spd), str: skillOf(rt.str), tck: skillOf(rt.tck), pas: skillOf(rt.pas), kck: skillOf(rt.kck),
    sst: skillOf(rt.sst), bsi: skillOf(rt.bsi), fng: skillOf(rt.fng), tec: skillOf(rt.tec),
    dis: skillOf(rt.dis), vis: skillOf(rt.vis), cre: skillOf(rt.cre),
  };
}

/** Kleiner, fester Streuwert je Spieler und Wert (−7 bis +7), damit gleiche Grundwerte unterschiedlich ausfallen */
export function jitter(name: string, key: string, span = 7): number {
  let h = 2166136261;
  for (const ch of name + ':' + key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (h % (2 * span + 1)) - span;
}

/**
 * Bewertungen 1–100 aus groben Grundwerten (Tempo in m, Fertigkeiten 0–3) mit fester Streuung je Spieler.
 * Grundwert 0 → etwa 1–13, 1 → 30–42, 2 → 59–71, 3 → 88–100; Tempo 6 m → etwa 19, 10 m → etwa 95.
 */
export function ratingsFrom(name: string, v: { spd: number; str: number; tck: number; pas: number; kck: number; sst: number; bsi: number; fng: number; tec: number; dis?: number; vis?: number; cre?: number }): Ratings {
  const rt = {} as Ratings;
  for (const k of RATING_KEYS) {
    // Mentale Werte streuen stärker: Auch auf derselben Position gibt es Hitzköpfe und Spielmacher
    if (isMental(k)) { rt[k] = clampR(SKILL_BASE + (v[k] ?? 1.3) * SKILL_STEP + jitter(name, k, 9)); continue; }
    // Tempo: Engine-Tempo → realistische Höchstgeschwindigkeit (Props um 25 km/h, Wings bis 35 km/h), kleine Streuung
    rt[k] = k === 'spd'
      ? clampR(((KMH_BASE + (v.spd - 5) * KMH_PER_M) * 100) / KMH_MAX + jitter(name, k, 2))
      : clampR(SKILL_BASE + v[k] * SKILL_STEP + jitter(name, k, 5));
  }
  return rt;
}

/** Bewertung 1–100 eines Werts (auch für alte Spielstände ohne rt) */
export function ratingOf(p: PlayerStats, k: RatingKey): number {
  const r = p.rt?.[k];
  if (r !== undefined) return r;
  if (isMental(k)) return p[k] !== undefined ? clampR(SKILL_BASE + p[k]! * SKILL_STEP) : 50;
  return k === 'spd' ? clampR(((KMH_BASE + (p.spd - 5) * KMH_PER_M) * 100) / KMH_MAX) : clampR(SKILL_BASE + (p[k] ?? 0) * SKILL_STEP);
}

/** Positionen nach Rückennummer 1–15 (englische Bezeichnungen wie im internationalen Rugby). */
export const POSITIONS = [
  'Loosehead Prop', 'Hooker', 'Tighthead Prop', 'Lock', 'Lock', 'Blindside Flanker', 'Openside Flanker', 'Number 8',
  'Scrum-half', 'Fly-half', 'Left Wing', 'Inside Centre', 'Outside Centre', 'Right Wing', 'Fullback',
];

/** Typische Größe (cm) und Gewicht (kg) je Rückennummer. */
export const POSITION_BODY: Record<number, [number, number]> = {
  1: [183, 117], 2: [180, 108], 3: [185, 121], 4: [200, 117], 5: [198, 114], 6: [191, 109], 7: [186, 104], 8: [192, 113],
  9: [175, 82], 10: [180, 88], 11: [183, 90], 12: [185, 98], 13: [184, 95], 14: [182, 89], 15: [185, 92],
};

/** Größe und Gewicht eines Spielers: typischer Wert der Stammposition, je Name leicht verschieden (deterministisch). */
export function physique(natural: number, name: string): { ht: number; wt: number; tec: number } {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [ht, wt] = POSITION_BODY[natural];
  return { ht: ht + (h % 13) - 6, wt: wt + ((h >>> 4) % 17) - 8, tec: KICK_TECH[natural] };
}

/** Kicktechnik je Stammposition: Back Three und Fly-half kicken im Training viel, Stürmer kaum. */
export const KICK_TECH: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1, 9: 2, 10: 3, 11: 2, 12: 2, 13: 2, 14: 2, 15: 3 };

export const STAT_LABELS: Record<Exclude<keyof PlayerStats, 'rt' | 'traits' | 'hand' | 'foot' | 'weak'>, string> = {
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
  tec: 'Kicktechnik',
  dis: 'Disziplin',
  vis: 'Spielübersicht',
  cre: 'Kreativität',
};

/** Bezeichnungen der mentalen Werte */
export const MENTAL_LABELS: Record<MentalKey, string> = { dis: 'Disziplin', vis: 'Spielübersicht', cre: 'Kreativität' };

/**
 * Typische mentale Werte je Rückennummer (0–3): [Disziplin, Spielübersicht, Kreativität].
 * Flanker und Erste Reihe kassieren die meisten Straftritte, Halbspieler und Schlussmann sehen das Spiel am besten.
 */
export const MENTAL_BASE: Record<number, [number, number, number]> = {
  1: [1.2, 0.9, 0.7], 2: [1.3, 1.1, 0.8], 3: [1.2, 0.9, 0.7], 4: [1.4, 1.1, 0.8], 5: [1.4, 1.1, 0.8], 6: [1.1, 1.2, 1.0],
  7: [1.1, 1.5, 1.2], 8: [1.4, 1.6, 1.4], 9: [1.5, 2.2, 1.9], 10: [1.8, 2.6, 2.5], 11: [1.6, 1.5, 2.0], 12: [1.6, 2.0, 1.7],
  13: [1.6, 2.0, 2.0], 14: [1.6, 1.5, 2.0], 15: [1.7, 2.3, 2.2],
};
export const mentalBase = (n: number): { dis: number; vis: number; cre: number } => {
  const [dis, vis, cre] = MENTAL_BASE[n] ?? [1.3, 1.3, 1.3];
  return { dis, vis, cre };
};

/** Typische Werte je Rückennummer: [Tempo, Kraft, Tackletechnik, Passen, Kicken, Side-Step, Ballsicherheit, Fangen] */
export const POSITION_BASE: Record<number, number[]> = {
  1: [6, 3, 2, 0, 0, 0, 1, 0], 2: [6, 2, 2, 1, 0, 0, 2, 1], 3: [6, 3, 2, 0, 0, 0, 1, 0],
  4: [6, 2, 2, 0, 0, 0, 2, 2], 5: [6, 2, 2, 0, 0, 0, 2, 2], 6: [7, 2, 3, 1, 0, 1, 2, 1],
  7: [7, 2, 3, 1, 0, 1, 2, 1], 8: [7, 3, 2, 1, 0, 1, 2, 2], 9: [8, 1, 1, 3, 1, 2, 3, 1],
  10: [8, 1, 1, 3, 3, 2, 2, 2], 11: [10, 1, 1, 1, 0, 3, 2, 2], 12: [8, 2, 2, 2, 1, 1, 2, 1],
  13: [9, 2, 2, 2, 1, 2, 2, 2], 14: [10, 1, 1, 1, 0, 3, 2, 2], 15: [9, 1, 2, 2, 2, 3, 3, 3],
};

/**
 * Gewicht der Werte je Rückennummer (Reihenfolge wie RATING_KEYS: Tempo, Kraft, Side-Step, Tackle, Passen, Kicken,
 * Kicktechnik, Ballsicherheit, Fangen, Disziplin, Übersicht, Kreativität). Bestimmt die Gesamtstärke und wohin
 * Stärke wächst: Ein starker Lock wird kräftiger und sicherer am Ball, aber kaum schneller.
 */
const W_PROP = [0.3, 1.6, 0.3, 1.3, 0.5, 0.2, 0.2, 1.2, 0.6, 1.1, 0.6, 0.4];
const W_LOCK = [0.35, 1.5, 0.3, 1.3, 0.6, 0.2, 0.2, 1.2, 1.3, 1.1, 0.8, 0.4];
const W_FLANK = [0.5, 1.3, 0.6, 1.6, 0.8, 0.2, 0.2, 1.3, 1.0, 1.1, 1.0, 0.6];
const W_CENTRE = [0.7, 1.1, 1.2, 1.3, 1.2, 0.5, 0.4, 1.3, 1.0, 1.0, 1.0, 1.0];
const W_WING = [0.8, 0.7, 1.5, 0.9, 0.8, 0.5, 0.4, 1.1, 1.3, 0.9, 0.8, 1.1];
export const POSITION_WEIGHT: Record<number, number[]> = {
  1: W_PROP, 3: W_PROP,
  2: [0.35, 1.4, 0.4, 1.3, 0.8, 0.2, 0.3, 1.2, 1.0, 1.1, 0.8, 0.5],
  4: W_LOCK, 5: W_LOCK, 6: W_FLANK, 7: W_FLANK,
  8: [0.5, 1.4, 0.8, 1.3, 0.9, 0.2, 0.2, 1.4, 1.1, 1.0, 1.0, 0.7],
  9: [0.7, 0.6, 1.0, 0.9, 1.6, 1.0, 0.8, 1.1, 1.0, 1.0, 1.4, 1.2],
  10: [0.6, 0.5, 1.0, 0.8, 1.5, 1.5, 1.4, 1.0, 1.0, 1.0, 1.5, 1.4],
  12: W_CENTRE, 13: W_CENTRE, 11: W_WING, 14: W_WING,
  15: [0.75, 0.7, 1.3, 1.0, 1.1, 1.1, 0.9, 1.1, 1.5, 1.0, 1.2, 1.1],
};
/** Anteil an einer Stärkeänderung je Wert (Mittel 1) */
export function shiftShare(natural: number): Record<string, number> {
  const w = POSITION_WEIGHT[natural] ?? RATING_KEYS.map(() => 1), m = w.reduce((a, b) => a + b, 0) / w.length;
  return Object.fromEntries(RATING_KEYS.map((k, i) => [k, w[i] / m]));
}

export function makeSquad(team: TeamId, names: string[]): PlayerDef[] {
  return names.slice(0, 15).map((name, i) => {
    const n = i + 1;
    const [spd, str, tck, pas, kck, sst, bsi, fng] = POSITION_BASE[n];
    const ph = physique(n, name);
    const fr = fromRatings(ratingsFrom(name, { spd, str, tck, pas, kck, sst, bsi, fng, tec: ph.tec, ...mentalBase(n) }));
    return { id: team + n, team, n, name, pos: POSITIONS[i], ht: ph.ht, wt: ph.wt, ...fr, traits: fitTraits(SAMPLE_TRAITS[name], { natural: n, rt: fr.rt, ht: ph.ht, name }) };
  });
}

export interface TeamInfo {
  name: string;
  players: PlayerDef[];
  /** Ersatzbank (Nr. 16 bis 23) */
  bench?: PlayerDef[];
  /** Teamwerte aus dem Training (1–100, 50 = neutral): Lineout-Abstimmung, Set-Plays, Pod-Play */
  sync?: number;
  setplay?: number;
  pod?: number;
}

/** Teamwerte: 50 ist neutral, darüber Bonus, darunter Malus (−1 bei 1, +1 bei 100) */
export const TEAM_NEUTRAL = 50;
export type TeamValues = { sync: number; setplay: number; pod: number };
export const teamBonus = (v: number | undefined): number =>
  v === undefined ? 0 : Math.round(Math.max(-1, Math.min(1, (v - TEAM_NEUTRAL) / TEAM_NEUTRAL)) * 10) / 10;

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
export const passRange = (p: PlayerStats): number => Math.round(12 + p.pas * 5 + p.str * 2);
/** Kickweite: 20 m + 6 × Kicken + Kraft + 5 × Kicktechnik (Boni 0–3; Frei- und Straftritte +15 m). */
/** Größte Kickweite aus der Hand (m): nur mit 100 in Kicken, Kraft und Kicktechnik */
export const KICK_MAX = 60;
/** Kickweite aus der Hand: 20 m plus bis zu 40 m aus Kicken (45 %), Kicktechnik (30 %) und Kraft (25 %), höchstens KICK_MAX */
export const kickRange = (p: PlayerStats): number => {
  const r = p.rt ? { k: p.rt.kck, s: p.rt.str, t: p.rt.tec } : { k: (p.kck / 3.7) * 100, s: (p.str / 3.7) * 100, t: ((p.tec ?? 0) / 3.7) * 100 };
  return Math.min(KICK_MAX, Math.round(20 + (40 * (0.45 * r.k + 0.25 * r.s + 0.3 * r.t)) / 100));
};
/** Penalty oder Free Kick ohne Gegnerdruck: 15 m weiter, aber nie über KICK_MAX */
export const freeKickRange = (p: PlayerStats): number => Math.min(KICK_MAX, kickRange(p) + 15);
/** Drop-Kick (Kick-off, 22-m-Drop-out, Drop-Goal): der Ball wird erst nach dem Aufspringen getroffen, etwas kürzer als aus der Hand */
export const DROP_RANGE = 0.9;
export const dropKickRange = (p: PlayerStats): number => Math.round(kickRange(p) * DROP_RANGE);

/** Lineout: Größenbonus des Springers (ab 194 cm +1, ab 200 cm +2). */
export const jumpBonus = (p: { ht: number }): number => (p.ht >= 200 ? 2 : p.ht >= 194 ? 1 : 0);

/** Gesamtgewicht der Packung (Nr. 1–8) in kg. */
export const packWeight = (players: { n: number; wt: number; off?: number }[]): number =>
  players.filter(p => p.n <= 8 && !p.off).reduce((a, p) => a + p.wt, 0);

/** Scrum: Gewichtsvorteil der schwereren Packung, +1 je angefangene 30 kg Unterschied (gerundet), höchstens +2. */
export const weightEdge = (heavier: number, lighter: number): number => Math.min(2, Math.max(0, Math.round((heavier - lighter) / 30)));
