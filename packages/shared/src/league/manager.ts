/**
 * Managerprofil: Kompetenzen (1–100), die mit Erfahrung wachsen, mit Lehrgängen gezielt steigen und ohne Praxis
 * langsam nachlassen. Dazu Privatvermögen (Gehalt, Prämien), Bekanntheit und die Stationen der Karriere.
 * Die Kompetenzen wirken auf Training, Moral, Jugend, Verhandlungen, Verletzungen und Popularität.
 */
import { RuleError } from '../match/rules.ts';
import type { Club } from '../club.ts';
import type { NatId } from './nations.ts';
import { addDays, isUserFixture, weekday, type Season } from './season.ts';
import { teamById } from './teams.ts';

export const MGR_SKILLS = ['training', 'tactics', 'leadership', 'youth', 'negotiation', 'fitness', 'media'] as const;
export type MgrSkill = (typeof MGR_SKILLS)[number];
export const MGR_SKILL_DEF: Record<MgrSkill, { label: string; info: string }> = {
  training: { label: 'Trainingslehre', info: 'Wie viel die Mannschaft aus jeder Einheit mitnimmt (alle Bereiche).' },
  tactics: { label: 'Taktik', info: 'Standards, Spielzüge und Pod-Play entwickeln sich schneller.' },
  leadership: { label: 'Menschenführung', info: 'Moral der Spieler, Umgang mit Unruhe in der Kabine.' },
  youth: { label: 'Nachwuchsförderung', info: 'Talente der Akademie entwickeln sich schneller.' },
  negotiation: { label: 'Verhandlungsgeschick', info: 'Niedrigere Ablösen und Gehaltsforderungen, besseres eigenes Gehalt.' },
  fitness: { label: 'Athletik und Medizin', info: 'Kondition, Kraft und Schnelligkeit, weniger Verletzungen, bessere Erholung.' },
  media: { label: 'Öffentlichkeitsarbeit', info: 'Popularität des Vereins (mehr Zuschauer, Fanartikel und Sponsoren) und deine Bekanntheit.' },
};

export type MgrBackground = 'player' | 'teacher' | 'analyst' | 'business' | 'academy';
export const MGR_BACKGROUNDS: Record<MgrBackground, { label: string; info: string; skills: Record<MgrSkill, number>; rep: number; money: number }> = {
  player: { label: 'Ehemaliger Profi', info: 'Bekannter Name, kennt die Kabine und den Körper, wenig Ahnung von Zahlen.', skills: { training: 40, tactics: 38, leadership: 55, youth: 30, negotiation: 30, fitness: 52, media: 45 }, rep: 35, money: 120 },
  teacher: { label: 'Sportlehrer mit Trainerschein', info: 'Solide Trainingslehre und Nachwuchsarbeit, kaum bekannt.', skills: { training: 55, tactics: 42, leadership: 45, youth: 50, negotiation: 30, fitness: 42, media: 28 }, rep: 12, money: 40 },
  analyst: { label: 'Videoanalyst und Taktiker', info: 'Liest das Spiel wie kein anderer, aber kein Lautsprecher.', skills: { training: 45, tactics: 60, leadership: 35, youth: 38, negotiation: 35, fitness: 38, media: 30 }, rep: 15, money: 55 },
  business: { label: 'Kaufmann aus dem Vereinsvorstand', info: 'Verhandelt hart und kann mit Sponsoren, Training lernt er noch.', skills: { training: 32, tactics: 35, leadership: 42, youth: 32, negotiation: 60, fitness: 30, media: 52 }, rep: 18, money: 150 },
  academy: { label: 'Leiter einer Rugby-Akademie', info: 'Entwickelt junge Spieler und hat ein Auge für Talente.', skills: { training: 48, tactics: 40, leadership: 45, youth: 62, negotiation: 34, fitness: 40, media: 30 }, rep: 14, money: 45 },
};
/** Freie Punkte beim Anlegen des Profils */
export const MGR_FREE_POINTS = 20;

export interface MgrStation { club: string; name: string; league: string; from: string; to?: string; games: number; won: number; drawn: number; lost: number; titles: string[]; left?: string }
export interface Manager {
  name: string;
  nat: NatId;
  age: number;
  bg: MgrBackground;
  skills: Record<MgrSkill, number>;
  /** Letzte Praxis je Kompetenz (Datum); ohne Praxis lässt sie langsam nach */
  used: Record<MgrSkill, string>;
  /** Privatvermögen in T€ (Gehalt netto, Prämien) */
  money: number;
  /** Bekanntheit 0–100 */
  rep: number;
  /** Bruttogehalt in T€ pro Jahr */
  salary: number;
  /** Laufender Lehrgang */
  course?: { id: string; until: string };
  /** Abgeschlossene Lehrgänge */
  done: string[];
  career: MgrStation[];
  /** Eigene Spiele, die schon in die Erfahrung eingeflossen sind */
  seen: string[];
  /** Echte Karriere: Vertrag, Erwartungen, Vertrauen des Präsidiums (siehe career.ts) */
  job?: import('./career.ts').MgrJob;
  /** Spielertrainer: spielt selbst mit (Position, Nebenposition, Kader-ID im aktuellen Verein) */
  pc?: { pos: number; alt: number; id?: string };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
export const mgrSkillOf = (m: Manager | undefined, k: MgrSkill): number => m?.skills[k] ?? 50;
/** Wirkung einer Kompetenz: 0 bei 50, +1 bei 100, −1 bei 0 */
const kf = (m: Manager | undefined, k: MgrSkill) => (mgrSkillOf(m, k) - 50) / 50;

export interface MgrInput { name: string; nat: NatId; age: number; bg: MgrBackground; extra: Partial<Record<MgrSkill, number>>; /** Spielertrainer: Position und Nebenposition (Rückennummern) */ pc?: { pos: number; alt: number } }

/** Profil anlegen: Werdegang gibt die Grundwerte, dazu bis zu 20 freie Punkte (je Kompetenz höchstens 10) */
export function createManager(inp: MgrInput, date: string): Manager {
  const bg = MGR_BACKGROUNDS[inp.bg];
  if (!bg) throw new RuleError('Bitte einen Werdegang wählen.');
  const name = String(inp.name ?? '').trim().slice(0, 32);
  if (name.length < 3) throw new RuleError('Dein Name braucht mindestens 3 Zeichen.');
  const age = Math.round(Number(inp.age));
  if (!(age >= 28 && age <= 65)) throw new RuleError('Das Alter liegt zwischen 28 und 65.');
  let sum = 0;
  const skills = { ...bg.skills };
  for (const k of MGR_SKILLS) {
    const x = Math.round(Number(inp.extra?.[k] ?? 0));
    if (!(x >= 0 && x <= 10)) throw new RuleError('Je Kompetenz höchstens 10 Zusatzpunkte.');
    sum += x; skills[k] += x;
  }
  if (sum > MGR_FREE_POINTS) throw new RuleError(`Du hast nur ${MGR_FREE_POINTS} freie Punkte.`);
  let pc: Manager['pc'];
  if (inp.pc) {
    const pos = Math.round(Number(inp.pc.pos)), alt = Math.round(Number(inp.pc.alt));
    if (!(pos >= 1 && pos <= 15) || !(alt >= 1 && alt <= 15)) throw new RuleError('Bitte Position und Nebenposition wählen.');
    if (pos === alt) throw new RuleError('Die Nebenposition muss eine andere sein als die Position.');
    pc = { pos, alt };
  }
  return {
    ...(pc ? { pc } : {}),
    name, nat: inp.nat, age, bg: inp.bg, skills, used: Object.fromEntries(MGR_SKILLS.map(k => [k, date])) as Record<MgrSkill, string>,
    money: bg.money, rep: bg.rep + Math.max(0, age - 40) / 2, salary: 0, done: [], career: [], seen: [],
  };
}

/** Profil für Spielstände ohne Manager (und die Demo): ausgeglichen */
export function defaultManager(date: string): Manager {
  const m = createManager({ name: 'Manager', nat: 'de', age: 38, bg: 'teacher', extra: { tactics: 5, leadership: 5, negotiation: 5, media: 5 } }, date);
  return m;
}

/* ---------- Wirkung ---------- */

export interface MgrEffects {
  /** Faktor auf den Trainingsgewinn je Bereich */
  train: (area: string) => number;
  /** Faktor auf das Verletzungsrisiko */
  risk: number;
  /** Zusätzliche Erholung je Einheit */
  regen: number;
  /** Moral der Spieler */
  morale: number;
  /** Faktor auf die Entwicklung der Jugend */
  youth: number;
  /** Faktor auf Ablösen und Gehaltsforderungen (unter 1 ist besser) */
  deal: number;
  /** Zusätzliche Popularität pro Woche (Bruchteile) */
  media: number;
}
const TACT = ['set', 'setplay', 'pod'], ATH = ['cond', 'str', 'speed'];

export function mgrEffects(m: Manager | undefined): MgrEffects {
  const away = !!m?.course;
  const all = 0.08 * kf(m, 'training') - (away ? 0.05 : 0);
  return {
    train: a => clamp(1 + all + (TACT.includes(a) ? 0.08 * kf(m, 'tactics') : 0) + (ATH.includes(a) ? 0.06 * kf(m, 'fitness') : 0), 0.8, 1.25),
    risk: clamp(1 - 0.1 * kf(m, 'fitness'), 0.85, 1.15),
    regen: r1(1.2 * kf(m, 'fitness')),
    morale: Math.round(3 * kf(m, 'leadership')),
    youth: clamp(1 + 0.25 * kf(m, 'youth'), 0.75, 1.25),
    deal: clamp(1 - 0.08 * kf(m, 'negotiation'), 0.9, 1.1),
    media: 0.06 * kf(m, 'media'),
  };
}

/** Wirkung von Stab und Manager zusammen (Training, Verletzungen, Erholung) */
export function withMgr<T extends { train: Record<string, number>; risk: number; regen: number }>(sx: T, m: Manager | undefined): T {
  if (!m) return sx;
  const mx = mgrEffects(m);
  return { ...sx, train: Object.fromEntries(Object.entries(sx.train).map(([a, f]) => [a, Math.round(f * mx.train(a) * 1000) / 1000])), risk: sx.risk * mx.risk, regen: sx.regen + mx.regen };
}

/* ---------- Erfahrung ---------- */

/** Erfahrung: je höher der Wert, desto langsamer geht es voran */
export const gainExact = (m: Manager, k: MgrSkill, amount: number, date: string): Manager => {
  const v = m.skills[k];
  return { ...m, skills: { ...m.skills, [k]: Math.round(Math.min(99, v + amount * (1.15 - v / 100)) * 1000) / 1000 }, used: { ...m.used, [k]: date } };
};

/* ---------- Lehrgänge ---------- */

export interface Course { id: string; name: string; info: string; cost: number; days: number; gains: Partial<Record<MgrSkill, number>>; need?: { skill: MgrSkill; min: number }; after?: string; rep?: number }
export const COURSES: Course[] = [
  { id: 'lic-c', name: 'Trainerlizenz C (Level 1)', info: 'Grundlagen: Einheiten planen, Technik vermitteln, Sicherheit im Kontakt.', cost: 4, days: 3, gains: { training: 4, fitness: 1 } },
  { id: 'lic-b', name: 'Trainerlizenz B (Level 2)', info: 'Trainingssteuerung über die Saison, Positionstraining, Spielanalyse.', cost: 12, days: 6, gains: { training: 5, tactics: 3 }, after: 'lic-c' },
  { id: 'lic-a', name: 'Trainerlizenz A (Level 3)', info: 'Leistungssport: Periodisierung, Gegneranalyse, Führung eines Trainerstabs.', cost: 35, days: 10, gains: { training: 6, tactics: 5, leadership: 2 }, after: 'lic-b', rep: 3 },
  { id: 'master', name: 'Master Coach Programm', info: 'Für Spitzentrainer: Hospitation bei einem Nationalteam, Mentoring.', cost: 90, days: 14, gains: { training: 5, tactics: 6, leadership: 4 }, after: 'lic-a', need: { skill: 'tactics', min: 65 }, rep: 6 },
  { id: 'tact', name: 'Taktikseminar Standards und Spielzüge', info: 'Gasse, Gedränge, Ballwurf-Varianten und Set-Plays aus der ersten Phase.', cost: 6, days: 3, gains: { tactics: 5 } },
  { id: 'video', name: 'Videoanalyse und Daten', info: 'Spielanalyse mit Video und Zahlen, Gegnerscouting.', cost: 9, days: 4, gains: { tactics: 4, training: 2 } },
  { id: 'psych', name: 'Workshop Sportpsychologie', info: 'Mentale Stärke, Gesprächsführung, Krisen in der Kabine.', cost: 7, days: 3, gains: { leadership: 5 } },
  { id: 'lead', name: 'Führungskräfte-Training', info: 'Team führen, Konflikte lösen, Verantwortung abgeben.', cost: 14, days: 5, gains: { leadership: 5, media: 2 } },
  { id: 'youth', name: 'Hospitation in einer Akademie', info: 'Talentsichtung und langfristige Spielerentwicklung.', cost: 5, days: 5, gains: { youth: 6 } },
  { id: 'nego', name: 'Verhandlungstraining', info: 'Verträge, Ablösen, Spielerberater.', cost: 10, days: 3, gains: { negotiation: 6 } },
  { id: 'sc', name: 'Athletiktrainer-Zertifikat', info: 'Kraft, Kondition, Belastungssteuerung, Verletzungsprophylaxe.', cost: 8, days: 5, gains: { fitness: 6 } },
  { id: 'media', name: 'Medientraining', info: 'Interviews, Pressekonferenzen, soziale Medien.', cost: 5, days: 2, gains: { media: 6 }, rep: 1 },
];

/** Kann der Lehrgang gebucht werden? Liefert den Grund, wenn nicht */
export function courseBlock(m: Manager, c: Course): string | null {
  if (m.done.includes(c.id) && !['tact', 'psych', 'media', 'video'].includes(c.id)) return 'schon abgeschlossen';
  if (c.after && !m.done.includes(c.after)) return `erst nach „${COURSES.find(x => x.id === c.after)!.name}“`;
  if (c.need && m.skills[c.need.skill] < c.need.min) return `${MGR_SKILL_DEF[c.need.skill].label} mindestens ${c.need.min}`;
  if (m.money < c.cost) return 'zu wenig Geld';
  return null;
}
/** Wiederholte Kurse bringen weniger */
const repeatFactor = (m: Manager, c: Course) => (m.done.filter(x => x === c.id).length ? 0.5 : 1);

/** Lehrgang buchen: kostet Privatgeld, dauert einige Tage (der Co-Trainer übernimmt, das Training ist etwas schwächer) */
export function bookCourse(m: Manager, s: Pick<Season, 'date'>, id: string): { mgr: Manager; text: string } {
  const c = COURSES.find(x => x.id === id);
  if (!c) throw new RuleError('Diesen Lehrgang gibt es nicht.');
  if (m.course) throw new RuleError('Du bist schon auf einem Lehrgang.');
  const why = courseBlock(m, c);
  if (why) throw new RuleError(`${c.name}: ${why}.`);
  const until = addDays(s.date, c.days);
  return { mgr: { ...m, money: Math.round((m.money - c.cost) * 10) / 10, course: { id, until } }, text: `${c.name} gebucht (${c.cost} T€). Du bist bis ${until.split('-').reverse().join('.')} unterwegs, der Co-Trainer leitet so lange das Training.` };
}

/* ---------- Tageslauf ---------- */

/** Bruttogehalt ohne Vertrag (Spiel ohne echte Karriere): nach Spielklasse und Land */
export function defaultSalary(s: Pick<Season, 'league' | 'user'>): number {
  const tier = s.league?.tier ?? 1;
  let cap = 14000; try { cap = teamById(s.user).capacity; } catch { /* unbekannt */ }
  return Math.round(Math.max(30, Math.min(900, cap / 40 * (1.6 - tier * 0.2))) / 5) * 5;
}

export interface MgrDayResult { mgr: Manager; lines: { title: string; text: string; pause: boolean }[]; pay: number; /** Neu gezählte eigene Siege (Siegprämien der Spieler) */ wins: number }

/**
 * Ein Tag für den Manager: Lehrgang beenden, Erfahrung aus Training und Spielen, nachlassende Kompetenzen (sonntags),
 * Gehalt am Monatsersten (netto 60 % auf das Privatkonto, brutto zu Lasten des Vereins).
 */
export function mgrDay(m0: Manager, s: Season, trained: boolean): MgrDayResult {
  let m = m0;
  const lines: MgrDayResult['lines'] = [];
  let pay = 0, wins = 0;
  if (m.course && s.date > m.course.until) {
    const c = COURSES.find(x => x.id === m.course!.id)!, f = repeatFactor(m, c);
    // Lehrgänge wirken stärker als der Alltag, ab etwa 80 lässt es nach
    for (const [k, v] of Object.entries(c.gains) as [MgrSkill, number][]) { const x = m.skills[k]; m = { ...m, skills: { ...m.skills, [k]: Math.round(Math.min(99, x + v * f * clamp(1.4 - x / 100, 0.4, 1)) * 1000) / 1000 }, used: { ...m.used, [k]: s.date } }; }
    m = { ...m, course: undefined, done: [...m.done, c.id], rep: clamp(m.rep + (c.rep ?? 0) * f, 0, 100) };
    lines.push({ title: 'Lehrgang abgeschlossen', text: `${c.name}: ${Object.entries(c.gains).map(([k, v]) => `${MGR_SKILL_DEF[k as MgrSkill].label} +${r1(v * f)}`).join(', ')}.`, pause: true });
  }
  if (trained && !(m.course && s.date <= m.course.until)) { m = gainExact(m, 'training', 0.035, s.date); m = gainExact(m, 'fitness', 0.02, s.date); }
  // Eigene Spiele: Taktik und Menschenführung, Siege machen bekannter
  for (const f of s.fixtures) {
    if (!f.result || !isUserFixture(s, f) || m.seen.includes(f.id + s.label)) continue;
    m = { ...m, seen: [...m.seen.slice(-80), f.id + s.label] };
    const home = f.home === s.user, own = home ? f.result.h : f.result.a, other = home ? f.result.a : f.result.h;
    if (own > other) wins++;
    m = gainExact(m, 'tactics', 0.12, s.date); m = gainExact(m, 'leadership', 0.1, s.date);
    if (f.stage !== 'league') m = gainExact(m, 'media', 0.15, s.date);
    const st = m.career.at(-1);
    if (st && !st.to) m = { ...m, career: [...m.career.slice(0, -1), { ...st, games: st.games + 1, won: st.won + (own > other ? 1 : 0), drawn: st.drawn + (own === other ? 1 : 0), lost: st.lost + (own < other ? 1 : 0) }] };
    m = { ...m, rep: clamp(m.rep + (own > other ? 0.12 : own < other ? -0.05 : 0) * (f.stage === 'league' ? 1 : 2.5), 0, 100) };
  }
  if (weekday(s.date) === 6) {
    // Jugend und Medien üben sich nebenbei, ungenutzte Kompetenzen lassen nach (höchstens bis 20)
    m = gainExact(m, 'youth', 0.03, s.date); m = gainExact(m, 'media', 0.02, s.date);
    const skills = { ...m.skills };
    for (const k of MGR_SKILLS) if (addDays(m.used[k], 42) < s.date && skills[k] > 20) skills[k] = Math.round((skills[k] - 0.15) * 1000) / 1000;
    m = { ...m, skills, rep: clamp(m.rep + Math.max(0, kf(m, 'media')) * 0.08, 0, 100) };
  }
  if (s.date.endsWith('-01')) {
    const gross = m.salary / 12;
    pay = Math.round(gross * 10) / 10;
    m = { ...m, money: Math.round((m.money + gross * 0.6) * 10) / 10 };
  }
  return { mgr: m, lines, pay, wins };
}

/** Station beim aktuellen Verein beginnen (Neues Spiel, Vereinswechsel) */
export function startStation(m: Manager, s: Season): Manager {
  let name = s.user; try { name = teamById(s.user).name; } catch { /* unbekannt */ }
  return { ...m, career: [...m.career, { club: s.user, name, league: s.league?.name ?? 'Élite 1', from: s.label, games: 0, won: 0, drawn: 0, lost: 0, titles: [] }] };
}

/** Manager des Vereinsstands (alte Spielstände bekommen ein Standardprofil) */
export function mgrOf(c: Club, s: Season): Manager {
  if (c.mgr) return c.mgr;
  const m = defaultManager(s.date);
  return startStation({ ...m, salary: defaultSalary(s) }, s);
}
