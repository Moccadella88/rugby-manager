/**
 * Verein und Training (Konzept „Trainingsplan“): Kondition, Frische, Alter, Konstitution, Talent,
 * Teamtraining, Einzeltraining, Abbau ohne Training, Spiel-Nachbereitung und Verletzungen.
 * Reine Funktionen: Sie geben einen neuen Vereinsstand zurück und verändern den übergebenen nicht.
 */
import { RATING_KEYS, freshMalus, fromRatings, jitter, type RatingKey, type Ratings, type TeamInfo, type PlayerDef, TEAM_NEUTRAL } from './players.ts';
import { Rng } from './rng.ts';
import { STARTERS, lineupToTeam, type Lineup, type Squad, type SquadPlayer } from './squad.ts';
import { RuleError } from './match/rules.ts';
import { applyMods } from './league/events.ts';

/* ---------- Werte ---------- */

/** Trainingsbereiche */
export type Area = 'cond' | 'str' | 'speed' | 'contact' | 'ball' | 'kick' | 'set' | 'setplay' | 'pod';
export const AREAS: Area[] = ['cond', 'str', 'speed', 'contact', 'ball', 'kick', 'set', 'setplay', 'pod'];
export const AREA_LABEL: Record<Area, string> = {
  cond: 'Kondition', str: 'Kraft', speed: 'Schnelligkeit', contact: 'Kontakt und Tackling', ball: 'Ballhandling', kick: 'Kicken', set: 'Standards', setplay: 'Set-Plays', pod: 'Pod-Play',
};
/** Trainierbare Einzelwerte: die neun Bewertungen und die Kondition */
export type TrainKey = RatingKey | 'cond';
export const TRAIN_LABEL: Record<TrainKey, string> = {
  spd: 'Tempo', str: 'Kraft', sst: 'Side-Step', tck: 'Tackletechnik', pas: 'Passen', kck: 'Kicken', tec: 'Kicktechnik', bsi: 'Ballsicherheit', fng: 'Fangen', cond: 'Kondition',
};

/** Haupt- und Nebenwerte je Bereich, Frische-Kosten je Einheit (%) und ob die Einheit hart ist (Konstitution, Verletzungsrisiko) */
export const AREA_DEF: Record<Area, { main: TrainKey[]; side: TrainKey[]; cost: number; hard: boolean }> = {
  cond: { main: ['cond'], side: ['spd'], cost: 12, hard: true },
  str: { main: ['str'], side: ['tck'], cost: 10, hard: true },
  speed: { main: ['spd', 'sst'], side: ['cond'], cost: 8, hard: false },
  contact: { main: ['tck', 'str'], side: ['bsi'], cost: 12, hard: true },
  ball: { main: ['pas', 'fng', 'bsi'], side: ['sst'], cost: 4, hard: false },
  kick: { main: ['kck', 'tec'], side: ['fng'], cost: 4, hard: false },
  set: { main: [], side: ['str'], cost: 6, hard: false },
  setplay: { main: [], side: ['pas', 'sst'], cost: 6, hard: false },
  pod: { main: [], side: ['pas', 'str'], cost: 8, hard: false },
};

/** Grundzuwachs eines Hauptwerts pro Einheit (Bewertungspunkte) */
export const BASE_GAIN = 0.6;
export const SIDE_SHARE = 1 / 3;
export const FOCUS_SHARE = 1.5;
export const UNITS_PER_WEEK = 5;
export const INDIVIDUAL_UNITS = 2;
/** Wochen pro Saison (danach werden alle ein Jahr älter) */
export const SEASON_WEEKS = 40;
/** Grundrisiko einer Verletzung je harter Trainingseinheit (40er-Kader: etwa eine Verletzung alle ein bis zwei Wochen) */
export const TRAIN_INJURY = 0.003;
/** Teamwerte 1–100 (50 neutral): ohne Training fallen sie bis auf diese Untergrenze */
export const TEAM_FLOOR = 20;
export type TeamKey = 'sync' | 'setplay' | 'pod';
export const TEAM_LABEL: Record<TeamKey, string> = { sync: 'Lineout-Abstimmung', setplay: 'Set-Plays', pod: 'Pod-Play' };

export interface Injury { what: string; weeks: number }

export interface PlayerDev {
  age: number;
  /** Konstitution 1–100 (Anlage, kaum trainierbar) */
  kon: number;
  /** Kondition 1–100 */
  cond: number;
  /** Frische 0–100 % */
  fresh: number;
  /** Verdeckter Höchstwert je Wert */
  talent: Record<TrainKey, number>;
  /** Höchststand der Saison je Wert (Untergrenze beim Abbau) */
  peak: Record<TrainKey, number>;
  /** Wochen seit der letzten Einheit je Bereich */
  since: Record<Area, number>;
  injury: Injury | null;
}

export type PlanId = 'balanced' | 'preseason' | 'matchprep' | 'regen' | 'custom';
export const PLANS: Record<Exclude<PlanId, 'custom'>, { label: string; units: (Area | 'light')[]; info: string }> = {
  balanced: { label: 'Ausgewogen', units: ['cond', 'str', 'contact', 'ball', 'set'], info: 'Normale Spielwoche' },
  preseason: { label: 'Saisonvorbereitung', units: ['cond', 'cond', 'str', 'str', 'speed'], info: 'Grundlage, am besten ohne Spiele' },
  matchprep: { label: 'Spielvorbereitung', units: ['contact', 'ball', 'set', 'setplay', 'pod'], info: 'Woche vor einem wichtigen Spiel' },
  regen: { label: 'Regeneration', units: ['light'], info: 'Nach harten Spielen: eine leichte Einheit, sonst Ruhe' },
};
export const PLAN_LABEL: Record<PlanId, string> = { ...Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, v.label])), custom: 'Eigene Verteilung' } as Record<PlanId, string>;

/** Positionsprogramme im Einzeltraining: zwei Einheiten auf die genannten Werte */
export const PROGRAMS = {
  hooker: { label: 'Hooker (Einwurf)', keys: ['pas', 'fng'] },
  jumper: { label: 'Springer', keys: ['fng', 'str'] },
  kicker: { label: 'Kicker', keys: ['kck', 'tec'] },
  half: { label: 'Gedrängehalb', keys: ['pas', 'spd'] },
  wing: { label: 'Außen', keys: ['spd', 'sst'] },
} as const satisfies Record<string, { label: string; keys: TrainKey[] }>;
export type ProgramId = keyof typeof PROGRAMS;

export type Individual = { kind: 'focus'; key: TrainKey } | { kind: 'program'; id: ProgramId } | { kind: 'rest' };

export interface WeekLine { id: string; name: string; gains: Partial<Record<TrainKey, number>>; fresh: number; freshBefore: number; note?: string }
export interface WeekReport { week: number; title: string; lines: WeekLine[]; team: string[] }

export interface Club {
  week: number;
  rng: number;
  squad: Squad;
  /** Aktuelle Bewertungen mit Nachkommastellen (die Engine rundet) */
  rt: Record<string, Ratings>;
  dev: Record<string, PlayerDev>;
  plan: PlanId;
  custom: Record<Area, number>;
  individual: Record<string, Individual>;
  /** Teamwerte 1–100 (50 neutral): Abstimmung der Lineout-Gruppen, Set-Plays (Loop, Crosslauf, Dummy), Pod-Play */
  sync: number;
  setplay: number;
  pod: number;
  report: WeekReport | null;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const de = (v: number) => String(r2(v)).replace('.', ',');
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/* ---------- Anlegen ---------- */

/** Startwerte für Kondition je Stammposition (Backrow und Halbspieler laufen am meisten) */
const COND_BASE: Record<number, number> = { 1: 58, 2: 62, 3: 56, 4: 62, 5: 62, 6: 72, 7: 76, 8: 70, 9: 74, 10: 68, 11: 66, 12: 68, 13: 70, 14: 66, 15: 70 };

/** Verein aus einem Kader anlegen: Alter, Konstitution, Kondition und Talent entstehen fest aus dem Namen. */
export function createClub(squad: Squad, seed = 1): Club {
  const rt: Record<string, Ratings> = {}, dev: Record<string, PlayerDev> = {};
  for (const p of squad.players) {
    const h = hash(p.name + p.id);
    const age = 19 + (h % 15);
    const kon = 40 + ((h >>> 5) % 51);
    const cond = clamp(COND_BASE[p.natural] + jitter(p.name, 'cond', 8), 30, 95);
    const r = { ...(p.rt ?? fromRatingsFallback(p)) };
    rt[p.id] = r;
    // Jüngere haben mehr Luft nach oben
    const room = (k: string) => clamp((33 - age) * 1.4 + ((hash(p.name + k) % 11)), 2, 28);
    const talent = {} as Record<TrainKey, number>, peak = {} as Record<TrainKey, number>;
    for (const k of RATING_KEYS) { talent[k] = Math.min(100, Math.round(r[k] + room(k))); peak[k] = r[k]; }
    talent.cond = Math.min(100, Math.round(cond + room('cond'))); peak.cond = cond;
    dev[p.id] = { age, kon, cond, fresh: 100, talent, peak, since: Object.fromEntries(AREAS.map(a => [a, 0])) as Record<Area, number>, injury: null };
  }
  return {
    week: 1, rng: seed | 0, squad, rt, dev, plan: 'balanced',
    custom: { cond: 1, str: 1, speed: 0, contact: 1, ball: 1, kick: 0, set: 1, setplay: 0, pod: 0 },
    individual: {}, sync: 50, setplay: 50, pod: 50, report: null,
  };
}

function fromRatingsFallback(p: SquadPlayer): Ratings {
  const r = {} as Ratings;
  for (const k of RATING_KEYS) r[k] = 50;
  return { ...r, ...(p.rt ?? {}) };
}

/* ---------- Faktoren ---------- */

export const ageFactor = (age: number): number => (age <= 21 ? 1.3 : age <= 25 ? 1.1 : age <= 29 ? 1.0 : age <= 32 ? 0.7 : 0.4);
export const konFactor = (kon: number, hard: boolean): number => (hard ? 0.8 + kon / 250 : 1);
export const freshFactor = (fresh: number): number => 0.4 + 0.6 * clamp(fresh, 0, 100) / 100;
export const capFactor = (value: number, talent: number): number => clamp((talent - value) / 20, 0, 1.2);

/** Zuwachs eines Werts für eine Einheit (share: 1 Hauptwert, 1/3 Nebenwert, 1,5 Fokus) */
export function unitGain(d: PlayerDev, value: number, key: TrainKey, share: number, hard: boolean): number {
  return BASE_GAIN * share * ageFactor(d.age) * konFactor(d.kon, hard) * freshFactor(d.fresh) * capFactor(value, d.talent[key]);
}

/** Erholung an einem Ruhetag (%) */
export const restGain = (d: PlayerDev): number => (8 + d.kon / 25) * (d.age >= 30 ? 0.8 : 1);

/** Frische-Verlust nach einem Spiel (%), Minuten auf 80 hochgerechnet */
export const matchFreshLoss = (minutes: number, cond: number): number => (clamp(minutes, 0, 80) / 80) * (35 - 0.25 * cond);

/** Verletzungsrisiko: p0 (Spiel 4 %, harte Einheit 0,5 %) × Einsatz × Konstitution × Frische × Alter */
export function injuryRisk(d: PlayerDev, p0: number, minutesShare = 1): number {
  const ff = d.fresh >= 70 ? 1 : 1 + (70 - d.fresh) / 30;
  return p0 * minutesShare * (1.5 - d.kon / 100) * ff * (d.age >= 30 ? 1.2 : 1);
}

const INJURIES: [string, number, number][] = [
  ['Prellung', 1, 1], ['Zerrung', 1, 1], ['Muskelfaserriss', 2, 4], ['Bänderdehnung', 2, 3], ['Schlüsselbeinbruch', 6, 8], ['Kreuzbandriss', 9, 12],
];
function rollInjury(rng: Rng): Injury {
  const u = rng.next();
  const pool = u < 0.6 ? INJURIES.slice(0, 2) : u < 0.9 ? INJURIES.slice(2, 4) : INJURIES.slice(4);
  const [what, lo, hi] = pool[Math.floor(rng.next() * pool.length)];
  return { what, weeks: lo + Math.floor(rng.next() * (hi - lo + 1)) };
}

/** Einschätzung, wie viel Luft ein Spieler bis zu seinem Talent noch hat */
export function talentHint(c: Club, id: string): 'viel Luft' | 'etwas Luft' | 'kaum Luft' {
  const d = c.dev[id], r = c.rt[id];
  const room = RATING_KEYS.reduce((a, k) => a + Math.max(0, d.talent[k] - r[k]), 0) / RATING_KEYS.length;
  return room >= 10 ? 'viel Luft' : room >= 4 ? 'etwas Luft' : 'kaum Luft';
}

/* ---------- Trainingswoche ---------- */

const valueOf = (c: Club, id: string, k: TrainKey) => (k === 'cond' ? c.dev[id].cond : c.rt[id][k]);
function addValue(c: Club, id: string, k: TrainKey, v: number, line: WeekLine): void {
  const d = c.dev[id];
  if (k === 'cond') d.cond = clamp(d.cond + v, 1, 100);
  else c.rt[id][k] = clamp(c.rt[id][k] + v, 1, 100);
  d.peak[k] = Math.max(d.peak[k], valueOf(c, id, k));
  line.gains[k] = r2((line.gains[k] ?? 0) + v);
}

/** Einheiten der Woche für einen Spieler (Teamplan, ggf. 2 davon durch Einzeltraining ersetzt) */
export function weekUnits(c: Club, id: string): { team: (Area | 'light')[]; ind: Individual | null } {
  const team: (Area | 'light')[] = c.plan === 'custom'
    ? AREAS.flatMap(a => Array.from({ length: c.custom[a] ?? 0 }, () => a))
    : [...PLANS[c.plan].units];
  const ind = c.individual[id] ?? null;
  return { team: ind ? team.slice(0, Math.max(0, team.length - INDIVIDUAL_UNITS)) : team, ind };
}

/** Prüft eine eigene Verteilung: genau UNITS_PER_WEEK Einheiten */
export function validateCustom(custom: Record<Area, number>): Record<Area, number> {
  const out = {} as Record<Area, number>;
  let sum = 0;
  for (const a of AREAS) { const n = Math.max(0, Math.floor(custom[a] ?? 0)); out[a] = n; sum += n; }
  if (sum !== UNITS_PER_WEEK) throw new RuleError(`Eigene Verteilung: genau ${UNITS_PER_WEEK} Einheiten pro Woche (gerade ${sum}).`);
  return out;
}

/**
 * Eine Trainingswoche: Einheiten mit Zuwachs und Frische-Kosten, Ruhetage, Verletzungen im Training,
 * Abbau ohne Training und Alterung. Liefert den neuen Vereinsstand mit Wochenbericht.
 */
export function trainWeek(club: Club): Club {
  const c: Club = structuredClone(club);
  if (c.plan === 'custom') c.custom = validateCustom(c.custom);
  const rng = new Rng(c.rng);
  const report: WeekReport = { week: c.week, title: `Trainingswoche ${c.week}: ${PLAN_LABEL[c.plan]}`, lines: [], team: [] };
  /** Teameinheiten je Bereich, gezählt über die beteiligten Spieler (Standards und Pods nur Forwards) */
  const teamUnits: Partial<Record<Area, number>> = {};
  for (const p of c.squad.players) {
    const id = p.id, d = c.dev[id];
    const line: WeekLine = { id, name: p.name, gains: {}, fresh: 0, freshBefore: r1(d.fresh) };
    const trained = new Set<Area>();
    if (d.injury) {
      // Verletzt: kein Training, Kondition baut ab
      d.injury.weeks -= 1;
      addValue(c, id, 'cond', -1, line);
      if (d.injury.weeks <= 0) { line.note = `wieder fit nach ${d.injury.what}`; d.injury = null; d.fresh = 70; }
      else line.note = `verletzt (${d.injury.what}), noch ${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'}`;
      for (const a of AREAS) d.since[a] += 1;
      line.fresh = r1(d.fresh);
      report.lines.push(line);
      continue;
    }
    // Sehr müde Spieler trainieren automatisch nur leicht
    const tired = d.fresh < 40;
    const { team, ind } = weekUnits(c, id);
    let units = 0, rest = 7;
    const doUnit = (keys: [TrainKey, number][], cost: number, hard: boolean, area?: Area) => {
      const h = hard && !tired;
      for (const [k, share] of keys) addValue(c, id, k, unitGain(d, valueOf(c, id, k), k, tired ? share * 0.3 : share, h), line);
      d.fresh = clamp(d.fresh - (tired ? cost * 0.3 : cost) + 6, 0, 100);
      if (area) trained.add(area);
      units++; rest--;
      if (h && rng.next() < injuryRisk(d, TRAIN_INJURY)) {
        d.injury = rollInjury(rng);
        line.note = `im Training verletzt: ${d.injury.what} (${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'})`;
      }
    };
    for (const u of team) {
      if (d.injury) break;
      if (u === 'light') { doUnit([['cond', 0.3]], 2, false); continue; }
      const def = AREA_DEF[u];
      doUnit([...def.main.map(k => [k, 1] as [TrainKey, number]), ...def.side.map(k => [k, SIDE_SHARE] as [TrainKey, number])], def.cost, def.hard, u);
      if ((u === 'set' || u === 'pod') ? p.natural <= 8 : u === 'setplay') teamUnits[u] = (teamUnits[u] ?? 0) + 1;
    }
    if (ind && !d.injury) {
      if (ind.kind === 'rest') line.note = line.note ?? 'Ruhe statt Einzeltraining';
      else for (let i = 0; i < INDIVIDUAL_UNITS && !d.injury; i++) {
        const keys: TrainKey[] = ind.kind === 'focus' ? [ind.key] : [...PROGRAMS[ind.id].keys];
        const share = ind.kind === 'focus' ? FOCUS_SHARE : 1;
        const area = areaOf(keys[0]);
        const hard = AREA_DEF[area].hard;
        doUnit(keys.map(k => [k, share] as [TrainKey, number]), AREA_DEF[area].cost, hard, area);
      }
    }
    // Ruhetage
    for (let i = 0; i < rest; i++) d.fresh = clamp(d.fresh + restGain(d), 0, 100);
    // Abbau ohne Training
    for (const a of AREAS) d.since[a] = trained.has(a) ? 0 : d.since[a] + 1;
    decay(c, id, line);
    line.fresh = r1(d.fresh);
    if (!units && !line.note) line.note = 'nur Ruhe';
    report.lines.push(line);
  }
  // Teamwerte: Standards (Forwards) → Lineout-Abstimmung, Set-Plays (alle) → Set-Plays, Pod-Play (Forwards) → Pod-Play.
  // Zuwachs je Einheit mit ganzer Gruppe: 6 Punkte bei 50, weniger je höher der Wert. Ohne Training ab der 2. Woche −2 je Woche.
  const fw = c.squad.players.filter(p => p.natural <= 8);
  const groups: [TeamKey, Area, SquadPlayer[]][] = [['sync', 'set', fw], ['setplay', 'setplay', c.squad.players], ['pod', 'pod', fw]];
  for (const [key, area, who] of groups) {
    const n = Math.max(1, who.length), u = teamUnits[area] ?? 0;
    if (u) {
      const g = Math.max(1, Math.round(6 * (u / n) * ((100 - c[key]) / 50)));
      c[key] = clamp(Math.round(c[key]) + g, 1, 100);
      report.team.push(`${TEAM_LABEL[key]} +${g} (jetzt ${c[key]})`);
    } else if (who.every(p => c.dev[p.id].since[area] >= 2) && c[key] > TEAM_FLOOR) {
      c[key] = Math.max(TEAM_FLOOR, Math.round(c[key]) - 2);
      report.team.push(`${TEAM_LABEL[key]} −2 ohne ${AREA_LABEL[area]}-Training (jetzt ${c[key]})`);
    }
  }
  c.week += 1;
  if ((c.week - 1) % SEASON_WEEKS === 0) {
    for (const p of c.squad.players) { const d = c.dev[p.id]; d.age += 1; for (const k of [...RATING_KEYS, 'cond'] as TrainKey[]) d.peak[k] = valueOf(c, p.id, k); }
    report.team.push('Neue Saison: Alle Spieler sind ein Jahr älter.');
  }
  c.rng = rng.state;
  c.report = report;
  return syncSquad(c);
}

function areaOf(k: TrainKey): Area {
  if (k === 'cond') return 'cond';
  if (k === 'str') return 'str';
  if (k === 'spd' || k === 'sst') return 'speed';
  if (k === 'tck') return 'contact';
  if (k === 'kck' || k === 'tec') return 'kick';
  return 'ball';
}

/** Abbau ohne Training (pro Woche) und Tempo-Verlust im Alter */
function decay(c: Club, id: string, line: WeekLine): void {
  const d = c.dev[id];
  const sc = d.since.cond;
  if (sc >= 2) {
    const v = sc >= 5 ? 2 : 1, floor = 0.6 * d.peak.cond;
    const loss = Math.min(v, Math.max(0, d.cond - floor));
    if (loss > 0) addValue(c, id, 'cond', -loss, line);
  }
  for (const a of AREAS) {
    if (a === 'cond' || d.since[a] < 8) continue;
    for (const k of AREA_DEF[a].main) {
      if (k === 'cond') continue;
      const floor = 0.9 * d.peak[k], loss = Math.min(0.125, Math.max(0, c.rt[id][k] - floor));
      if (loss > 0) addValue(c, id, k, -loss, line);
    }
  }
  if (d.age >= 30) addValue(c, id, 'spd', -(d.age >= 33 ? 0.15 : 0.075), line);
}

/* ---------- Spiel-Nachbereitung ---------- */

/**
 * Nach einem Spiel: Frische-Verlust nach Einsatzminuten (auf 80 hochgerechnet) und Kondition,
 * Verletzungen (4 % je 80 Minuten, mehr bei Müdigkeit und schwacher Konstitution).
 * Ein ganzes Spiel zählt als halbe Konditionseinheit.
 */
export function afterMatch(club: Club, minutes: Record<string, number>): Club {
  const c: Club = structuredClone(club);
  const rng = new Rng(c.rng ^ 0x5bd1e995);
  const report: WeekReport = { week: c.week, title: 'Nach dem Spiel', lines: [], team: [] };
  for (const p of c.squad.players) {
    const m = clamp(minutes[p.id] ?? 0, 0, 80);
    const d = c.dev[p.id];
    if (!m || d.injury) continue;
    const line: WeekLine = { id: p.id, name: p.name, gains: {}, fresh: 0, freshBefore: r1(d.fresh) };
    const loss = matchFreshLoss(m, d.cond);
    if (m >= 60) { addValue(c, p.id, 'cond', unitGain(d, d.cond, 'cond', 0.5, true), line); d.since.cond = 0; }
    d.fresh = clamp(d.fresh - loss, 0, 100);
    if (rng.next() < injuryRisk(d, 0.04, m / 80)) {
      d.injury = rollInjury(rng);
      line.note = `im Spiel verletzt: ${d.injury.what} (${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'})`;
    }
    line.fresh = r1(d.fresh);
    report.lines.push(line);
  }
  c.rng = rng.state;
  c.report = report;
  return syncSquad(c);
}

/* ---------- Kader für Aufstellung und Spiel ---------- */


/** Kaderspieler aus den aktuellen Bewertungen neu berechnen (ohne Frische-Malus, für Anzeige und Aufstellung) */
export function syncSquad(c: Club): Club {
  c.squad = {
    ...c.squad,
    players: c.squad.players.map(p => ({ ...p, ...fromRatings(roundRatings(c.rt[p.id])) })),
  };
  return c;
}

const roundRatings = (r: Ratings): Ratings => Object.fromEntries(RATING_KEYS.map(k => [k, Math.round(r[k])])) as Ratings;

/** Kader für das Spiel: aktuelle Werte mit Frische-Malus */
export function matchSquad(c: Club): Squad {
  return {
    ...c.squad,
    players: c.squad.players.map(p => withFresh(p, c.dev[p.id].fresh)),
  };
}

/** Verletzte dürfen nicht in der Startformation stehen. Wirft RuleError. */
export function checkFit(c: Club, lineup: Lineup): void {
  const hurt = lineup.slice(0, STARTERS).map(id => c.squad.players.find(p => p.id === id)!).filter(p => c.dev[p.id]?.injury);
  if (hurt.length) throw new RuleError(`Verletzt und nicht einsatzfähig: ${hurt.map(p => `${p.name} (${c.dev[p.id].injury!.what})`).join(', ')}. Tausche sie gegen fitte Spieler aus dem Kader.`);
}

/** Spielminuten nach einem Spiel ohne Wechsel: Starter 80, Bank 0 */
export function minutesFromLineup(lineup: Lineup): Record<string, number> {
  return Object.fromEntries(lineup.map((id, i) => [id, i < STARTERS ? 80 : 0]));
}

/* ---------- Übergabe an das Match (Client → Server) ---------- */

/** Was ein Match vom Verein braucht: aktuelle Werte, Frische, Verletzte und Teamwerte */
export interface ClubMatchData {
  rt: Record<string, Ratings>;
  fresh: Record<string, number>;
  injured: string[];
  sync: number;
  setplay: number;
  pod: number;
  /** Wirkung von Ereignissen je Kader-ID: Moral und Konzentration */
  mods?: Record<string, { morale: number; focus: number }>;
}

export function clubMatchData(c: Club): ClubMatchData {
  return {
    rt: c.rt,
    fresh: Object.fromEntries(Object.entries(c.dev).map(([id, d]) => [id, d.fresh])),
    injured: Object.entries(c.dev).filter(([, d]) => d.injury).map(([id]) => id),
    sync: c.sync, setplay: c.setplay, pod: c.pod,
  };
}

/**
 * Heimteam fürs Match aus Grundkader, Aufstellung und Vereinsdaten. Werte werden auf gültige
 * Bereiche begrenzt (der Server vertraut den Daten nicht blind). Wirft RuleError bei Verletzten in der Startformation.
 */
export function clubTeam(base: Squad, lineup: Lineup, data?: ClubMatchData | null): TeamInfo {
  if (!data) return lineupToTeam(base, lineup);
  const injured = new Set(Array.isArray(data.injured) ? data.injured : []);
  const hurt = lineup.slice(0, STARTERS).filter(id => injured.has(id));
  if (hurt.length) throw new RuleError(`Verletzt und nicht einsatzfähig: ${hurt.map(id => base.players.find(p => p.id === id)?.name ?? id).join(', ')}.`);
  const players = base.players.map(p => {
    const src = data.rt?.[p.id];
    const rt = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(Number(src?.[k] ?? p.rt?.[k] ?? 50)) || 1, 1, 100)])) as Ratings;
    const sp: SquadPlayer = { ...p, ...fromRatings(applyMods(rt, data.mods?.[p.id])) };
    return withFresh(sp, clamp(Number(data.fresh?.[p.id] ?? 100) || 0, 0, 100));
  });
  const n = (v: unknown) => clamp(Number(v) || TEAM_NEUTRAL, 1, 100);
  const team = lineupToTeam({ ...base, players }, lineup);
  // Frische zu Spielbeginn: sinkt im Spiel weiter (Müdigkeit)
  const fr = (d: PlayerDef) => ({ ...d, fr: r1(clamp(Number(data.fresh?.[d.sid ?? ''] ?? 100) || 0, 0, 100)) });
  return { ...team, players: team.players.map(fr), bench: team.bench?.map(fr), sync: n(data.sync), setplay: n(data.setplay), pod: n(data.pod) };
}

function withFresh(p: SquadPlayer, fresh: number): SquadPlayer {
  const m = freshMalus(fresh);
  if (!m) return p;
  const sk = (v: number) => Math.max(0, r1(v - m));
  return { ...p, spd: r1(p.spd * (1 - m / 2)), str: sk(p.str), tck: sk(p.tck), pas: sk(p.pas), kck: sk(p.kck), sst: sk(p.sst), bsi: sk(p.bsi), fng: sk(p.fng), tec: p.tec === undefined ? undefined : sk(p.tec) };
}
