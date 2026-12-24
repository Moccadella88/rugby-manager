/**
 * Verein und Training (Konzept „Trainingsplan“): Kondition, Frische, Alter, Konstitution, Talent,
 * Teamtraining, Einzeltraining, Abbau ohne Training, Spiel-Nachbereitung und Verletzungen.
 * Reine Funktionen: Sie geben einen neuen Vereinsstand zurück und verändern den übergebenen nicht.
 */
import type { Finances } from './league/finance.ts';
import type { Youth } from './league/youth.ts';
import { MENTAL_KEYS, RATING_KEYS, freshMalus, fromRatings, jitter, type RatingKey, type Ratings, type TeamInfo, type PlayerDef, TEAM_NEUTRAL } from './players.ts';
import { Rng } from './rng.ts';
import { MAX_SQUAD, SQUAD_SIZE, STARTERS, lineupToTeam, overall, type Lineup, type Squad, type SquadPlayer } from './squad.ts';
import { RuleError } from './match/rules.ts';
import { applyMods } from './league/events.ts';
import { memberOf, staffEffects } from './league/staff.ts';
import { withMgr } from './league/manager.ts';
import { TRAITS, cleanTraits, fitTraits, injuryFactor, trainFactor, type TraitId } from './traits.ts';

/* ---------- Werte ---------- */

/** Trainingsbereiche */
export type Area = 'cond' | 'str' | 'speed' | 'contact' | 'ball' | 'kick' | 'set' | 'setplay' | 'pod' | 'regen';
export const AREAS: Area[] = ['cond', 'str', 'speed', 'contact', 'ball', 'kick', 'set', 'setplay', 'pod', 'regen'];
export const AREA_LABEL: Record<Area, string> = {
  cond: 'Kondition', str: 'Kraft', speed: 'Schnelligkeit', contact: 'Kontakt und Tackling', ball: 'Ballhandling', kick: 'Kicken', set: 'Standards', setplay: 'Set-Plays', pod: 'Pod-Play', regen: 'Regeneration',
};
/** Trainierbare Einzelwerte: die neun Bewertungen und die Kondition */
export type TrainKey = RatingKey | 'cond';
export const TRAIN_LABEL: Record<TrainKey, string> = {
  spd: 'Tempo', str: 'Kraft', sst: 'Side-Step', tck: 'Tackletechnik', pas: 'Passen', kck: 'Kicken', tec: 'Kicktechnik', bsi: 'Ballsicherheit', fng: 'Fangen', dis: 'Disziplin', vis: 'Spielübersicht', cre: 'Kreativität', cond: 'Kondition',
};

/** Haupt- und Nebenwerte je Bereich, Frische-Kosten je Einheit (%) und ob die Einheit hart ist (Konstitution, Verletzungsrisiko) */
export const AREA_DEF: Record<Area, { main: TrainKey[]; side: TrainKey[]; cost: number; hard: boolean }> = {
  cond: { main: ['cond'], side: ['spd'], cost: 12, hard: true },
  str: { main: ['str'], side: ['tck'], cost: 10, hard: true },
  speed: { main: ['spd', 'sst'], side: ['cond'], cost: 8, hard: false },
  contact: { main: ['tck', 'str'], side: ['bsi'], cost: 12, hard: true },
  ball: { main: ['pas', 'fng', 'bsi'], side: ['sst'], cost: 4, hard: false },
  kick: { main: ['kck', 'tec'], side: ['fng'], cost: 4, hard: false },
  set: { main: [], side: ['str', 'dis'], cost: 6, hard: false },
  setplay: { main: [], side: ['pas', 'sst', 'vis', 'cre'], cost: 6, hard: false },
  pod: { main: [], side: ['pas', 'str'], cost: 8, hard: false },
  // Regeneration: keine Werte, gibt Frische zurück statt sie zu kosten (siehe REGEN_METHODS)
  regen: { main: [], side: [], cost: 0, hard: false },
};

/**
 * Regenerationsmaßnahmen, reihum je Regenerationseinheit: Frische zusätzlich zur normalen Erholung (% je Einheit).
 * Aktive Erholung und Kältebad senken Ermüdung und Muskelkater nach Belastung etwas stärker als Ruhe allein, Massage und Wassergymnastik vor allem das Erschöpfungsgefühl.
 * Ein Tag nur mit Regeneration zählt über Nacht wie ein Ruhetag (volle Erholung).
 */
export const REGEN_METHODS = [
  { id: 'active', label: 'Aktive Regeneration', info: 'lockeres Auslaufen, Radfahren, Mobilisation', fresh: 4 },
  { id: 'aqua', label: 'Wassergymnastik', info: 'Bewegung im Wasser, schont die Gelenke', fresh: 4 },
  { id: 'massage', label: 'Massage', info: 'lockert die Muskulatur', fresh: 3 },
  { id: 'ice', label: 'Eisbad', info: 'Kältebad nach harter Belastung', fresh: 5 },
] as const;
/** Maßnahme der n-ten Regenerationseinheit der Woche (reihum) */
export const regenMethod = (n: number) => REGEN_METHODS[n % REGEN_METHODS.length];
/** Maßnahme der Einheit i (gezählt werden nur Regenerationseinheiten davor) */
export function regenOf(c: Club, i: number): (typeof REGEN_METHODS)[number] {
  let n = 0;
  for (let j = 0; j < i; j++) { const x = sessionContent(c, j); if (x.kind === 'team' && x.unit === 'regen') n++; }
  return regenMethod(n);
}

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
  /** Erfahrung: gespielte Minuten in der Karriere (Profispiele); fehlt in alten Ständen: aus dem Alter geschätzt */
  xp?: number;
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
  /** Ausgleich der schwachen Hand bzw. des schwachen Fußes in % (Einzeltraining), fehlt in alten Spielständen */
  weak?: { hand: number; foot: number };
  /** Moral 0–100 (60 normal), fehlt in alten Spielständen */
  morale?: number;
  /** Spielminuten der letzten fünf Spiele (neueste zuerst) */
  apps?: number[];
  /** Im Verein seit (ISO-Datum, nur Neuzugänge) */
  joined?: string;
  /** Gespräch mit dem Trainer: Wirkung auf die Moral bis zum Datum */
  talk?: { kind: TalkKind; value: number; until: string };
  /** Einsatz versprochen: so viele Spiele hat der Trainer noch Zeit */
  promise?: number;
  /** Wechselwunsch geäußert */
  wants?: boolean;
}

export type TalkKind = 'praise' | 'encourage' | 'spur' | 'trust' | 'listen' | 'criticize' | 'promise' | 'calm';
export const TALK_LABEL: Record<TalkKind, string> = { praise: 'Loben', encourage: 'Aufbauen', spur: 'Anspornen', trust: 'Vertrauen aussprechen', listen: 'Sorgen anhören', criticize: 'Kritisieren', promise: 'Einsatz versprechen', calm: 'Perspektive aufzeigen' };
/** Kurz erklärt, wann ein Gespräch wirkt */
export const TALK_INFO: Record<TalkKind, string> = {
  praise: 'Wirkt, wenn er gut in Form ist.',
  encourage: 'Hilft bei Formtief, Verletzung oder schlechter Stimmung. Wer gerade obenauf ist, braucht es kaum.',
  spur: 'Ein klares Ziel setzen: Kämpfer und Musterprofis legen in der Form zu. Ist die Stimmung schon schlecht, setzt es ihn unter Druck.',
  trust: 'Bestärkt Stammspieler in ihrer Rolle. Ersatzspieler glauben es eher nicht.',
  listen: 'Bei schlechter Stimmung oder Wechselgedanken sehr wirksam, sonst ein nettes Gespräch.',
  criticize: 'Weckt Kämpfer und Musterprofis, kränkt Diven.',
  promise: 'Hebt die Moral sofort, muss aber in den nächsten drei Spielen eingelöst werden.',
  calm: 'Ein Entwicklungsplan motiviert vor allem junge Spieler.',
};
/** Bezeichnung als Moralfaktor */
export const TALK_FACTOR: Record<TalkKind, string> = { praise: 'Lob vom Trainer', encourage: 'Vom Trainer aufgebaut', spur: 'Vom Trainer angespornt', trust: 'Vertrauen vom Trainer', listen: 'Trainer hat zugehört', criticize: 'Kritik vom Trainer', promise: 'Einsatz versprochen', calm: 'Perspektive vom Trainer' };

export type PlanId = 'balanced' | 'preseason' | 'matchprep' | 'regen' | 'custom';
export const PLANS: Record<Exclude<PlanId, 'custom'>, { label: string; units: (Area | 'light')[]; info: string }> = {
  balanced: { label: 'Ausgewogen', units: ['cond', 'str', 'contact', 'ball', 'set'], info: 'Normale Spielwoche' },
  preseason: { label: 'Saisonvorbereitung', units: ['cond', 'cond', 'str', 'str', 'speed'], info: 'Grundlage, am besten ohne Spiele' },
  matchprep: { label: 'Spielvorbereitung', units: ['contact', 'ball', 'set', 'setplay', 'pod'], info: 'Woche vor einem wichtigen Spiel' },
  regen: { label: 'Regeneration', units: ['regen', 'light', 'regen'], info: 'Nach harten Spielen: aktive Regeneration, Wassergymnastik, Massage, Eisbad und eine leichte Einheit' },
};
export const PLAN_LABEL: Record<PlanId, string> = { ...Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, v.label])), custom: 'Eigene Verteilung' } as Record<PlanId, string>;

/** Positionsprogramme im Einzeltraining: zwei Einheiten auf die genannten Werte */
export const PROGRAMS = {
  hooker: { label: 'Hooker (Einwurf)', keys: ['pas', 'fng'] },
  jumper: { label: 'Springer', keys: ['fng', 'str'] },
  kicker: { label: 'Kicker', keys: ['kck', 'tec'] },
  half: { label: 'Gedrängehalb', keys: ['pas', 'spd'] },
  wing: { label: 'Außen', keys: ['spd', 'sst'] },
  weakhand: { label: 'Schwache Hand', keys: [], weak: 'hand' },
  weakfoot: { label: 'Schwacher Fuß', keys: [], weak: 'foot' },
} as const satisfies Record<string, { label: string; keys: readonly TrainKey[]; weak?: 'hand' | 'foot' }>;

/**
 * Training der schwachen Seite: Prozentpunkte Ausgleich je voller Einzeleinheit (vor Alter und Frische).
 * Ein junger Spieler braucht so etwa eine Saison mit zwei Einheiten pro Woche, um beidseitig zu werden.
 */
export const WEAK_GAIN = 2;
export const WEAK_LABEL = { hand: 'Schwache Hand', foot: 'Schwacher Fuß' } as const;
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
  /** Trainingszeiten je Wochentag und Tageszeit (fehlt in alten Ständen: Standard) */
  schedule?: Schedule;
  /** Laufende Trainingswoche */
  wk?: WeekProgress | null;
  /** Vereinsgeschichte der eigenen Karriere (gespielte Saisons) */
  hist?: import('./league/history.ts').ClubHistory;
  /** Selbst gewählte Inhalte je Tageszeit („Wochentag-Tageszeit“), überschreiben den Plan */
  slotUnits?: Record<string, Area | 'light'>;
  /** Getrenntes Training (ab Chef- und Co-Trainer): je Tageszeit eigener Inhalt für Sturm (fwd) und Hintermannschaft (backs) */
  split?: Record<string, { fwd?: Area | 'light'; backs?: Area | 'light' }>;
  /** Managerprofil (Kompetenzen, Privatgeld, Karriere); fehlt in alten Ständen */
  mgr?: import('./league/manager.ts').Manager;
  /** Finanzen: Verträge, Budget, Transfer- und Leihliste (fehlt in alten Ständen: wird beim Laden angelegt) */
  fin?: Finances;
  /** Jugendmannschaft (fehlt in alten Ständen: wird beim Laden angelegt) */
  youth?: Youth;
  /** Mannschaftskapitän (von der Mannschaft gewählt oder vom Trainer eingesetzt) */
  captain?: import('./league/captain.ts').Captain;
  /** Gespeicherte Aufstellungen als Vorlage (Stammformation, Nachwuchs, …) */
  lineups?: import('./lineups.ts').LineupTemplate[];
  /** Selbst geleitete Einheiten (Minispiel) des nächsten Trainingstags: Schlüssel drillKey(Wochentag, Einheit), Wert = Faktor */
  drills?: Record<string, number>;
  /** Mannschaftsgefühl 1–100 (50 neutral): Trainingslager und Vereinsabende stärken es, ohne Pflege sinkt es langsam zurück */
  spirit?: number;
  /** Medien: Medienklima, gesammelte Interviews für den Pressespiegel, erledigte Interviews */
  media?: import('./league/media.ts').MediaState;
  /** Ansprachen vor und nach dem Spiel: zuletzt gehaltene (gegen Wiederholungen) */
  speeches?: import('./league/speech.ts').SpeechLog;
  /** Popularität des Vereins 1–100: Fans, Medien, Sponsoren (fehlt: aus Stadion und Liga) */
  popularity?: number;
  /** Arcade-Spiele im Stadion (Imbiss, Festzelt): Taler, Verbesserungen, Wochenbonus */
  arcade?: import('./league/arcade.ts').ArcadeState;
  /** Scouting: Wissen über fremde Mannschaften und Spieler, laufender Auftrag */
  scout?: import('./league/scout.ts').ScoutState;
  /** Nächste Nummer für im Editor angelegte Spieler (ed1, ed2, …) */
  edNext?: number;
  /** Sondertraining einzelner Spieler (zusätzlich zum Vereinstraining) */
  special?: Record<string, import('./league/special.ts').Special>;
}

/** Besonderer Trainingstag (Jahresplan): Reisetag ohne Training, Trainingslager mit höherem Faktor */
export interface TrainOpts {
  /** Reisetag: kein Training */
  skip?: boolean;
  /** Faktor auf alle Zuwächse des Tages (Trainingslager) */
  factor?: number;
  /** Zusätzlicher Faktor nur auf Kondition (Höhentraining) */
  cond?: number;
}

/* ---------- Training als Minispiel ---------- */

/** Automatisches Training zählt einfach; selbst geleitet (Minispiel) zwischen 0,9 und 1,2 je nach Leistung */
export const DRILL_MIN = 0.9, DRILL_MAX = 1.2;
/** Leistung im Minispiel (0 bis 1) in den Trainingsfaktor umrechnen */
export const drillFactor = (score: number): number => Math.round((DRILL_MIN + (DRILL_MAX - DRILL_MIN) * Math.max(0, Math.min(1, score))) * 100) / 100;
export const drillKey = (dow: number, index: number): string => `${dow}:${index}`;
/** Bereiche, die sich als Minispiel leiten lassen (alle Teameinheiten außer der leichten) */
/** Bereiche mit Minispiel (Regeneration nicht) */
export const DRILL_AREAS: Area[] = ['cond', 'str', 'speed', 'contact', 'ball', 'kick', 'set', 'setplay', 'pod'];
/** Ergebnis eines Minispiels für eine Einheit eintragen */
export function setDrill(c: Club, dow: number, index: number, score: number): Club {
  return { ...c, drills: { ...(c.drills ?? {}), [drillKey(dow, index)]: drillFactor(score) } };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const de = (v: number) => String(r2(v)).replace('.', ',');
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/* ---------- Anlegen ---------- */

/** Startwerte für Kondition je Stammposition (Backrow und Halbspieler laufen am meisten) */
export const COND_BASE: Record<number, number> = { 1: 58, 2: 62, 3: 56, 4: 62, 5: 62, 6: 72, 7: 76, 8: 70, 9: 74, 10: 68, 11: 66, 12: 68, 13: 70, 14: 66, 15: 70 };

/** Verein aus einem Kader anlegen: Alter, Konstitution, Kondition und Talent entstehen fest aus dem Namen. */
export function createClub(squad: Squad, seed = 1): Club {
  const rt: Record<string, Ratings> = {}, dev: Record<string, PlayerDev> = {};
  for (const p of squad.players) {
    const h = hash(p.name + p.id);
    const n = newDev(p, p.age ?? 19 + (h % 15));
    rt[p.id] = n.rt; dev[p.id] = n.dev;
  }
  // Kaderwerte gleich mit Erfahrungsbonus
  return syncSquad({
    week: 1, rng: seed | 0, squad, rt, dev, plan: 'balanced',
    custom: { cond: 1, str: 1, speed: 0, contact: 1, ball: 1, kick: 0, set: 1, setplay: 0, pod: 0, regen: 0 },
    individual: {}, sync: 50, setplay: 50, pod: 50, report: null, schedule: defaultSchedule(), wk: null,
  });
}

/** Moral 0–100 (60 normal): gute Laune trainiert etwas besser, schlechte etwas schlechter */
export const moraleTrain = (d: PlayerDev): number => 0.9 + clamp(d.morale ?? 60, 0, 100) / 500;

/** Trainingsstand eines Spielers anlegen: Konstitution, Kondition und Talent entstehen fest aus dem Namen */
export function newDev(p: SquadPlayer, age: number, extraRoom = 0): { rt: Ratings; dev: PlayerDev } {
  const h = hash(p.name + p.id);
  const kon = 40 + ((h >>> 5) % 51);
  const cond = clamp(COND_BASE[p.natural] + jitter(p.name, 'cond', 8), 30, 95);
  const r = { ...(p.rt ?? fromRatingsFallback(p)) };
  // Jüngere haben mehr Luft nach oben
  const room = (k: string) => clamp((33 - age) * 1.4 + ((hash(p.name + k) % 11)) + extraRoom, 2, 28 + extraRoom);
  const talent = {} as Record<TrainKey, number>, peak = {} as Record<TrainKey, number>;
  // Vorgegebene Maximalstärke (Kaderdatei, Editor): Luft so strecken, dass das Talent genau dort endet
  const now = overall({ rt: r, natural: p.natural } as SquadPlayer), want = p.pot;
  const at = (f: number) => Object.fromEntries(RATING_KEYS.map(k => [k, Math.min(100, Math.round(r[k] + room(k) * f))])) as Ratings;
  let f = 1;
  if (want !== undefined) {
    if (want <= now) f = 0;
    else { let lo = 0, hi = 6; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (overall({ rt: at(m), natural: p.natural } as SquadPlayer) < want) lo = m; else hi = m; } f = hi; }
  }
  const tr = at(f);
  for (const k of RATING_KEYS) { talent[k] = tr[k]; peak[k] = r[k]; }
  talent.cond = Math.min(100, Math.round(cond + room('cond') * Math.min(1, f))); peak.cond = cond;
  return { rt: r, dev: { age, kon, cond, fresh: 100, talent, peak, since: Object.fromEntries(AREAS.map(a => [a, 0])) as Record<Area, number>, injury: null } };
}

/** Neuzugang in den Kader aufnehmen (mit vorhandenem oder neuem Trainingsstand) */
export function addPlayer(c: Club, p: SquadPlayer, age: number, keep?: { rt: Ratings; dev: PlayerDev }): Club {
  if (c.squad.players.some(x => x.id === p.id)) throw new RuleError('Der Spieler steht schon im Kader.');
  const n = keep ?? newDev(p, age);
  const sp: SquadPlayer = { ...p, team: c.squad.team };
  delete sp.age; delete sp.salary;
  return syncSquad({ ...c, squad: { ...c.squad, players: [...c.squad.players, sp] }, rt: { ...c.rt, [p.id]: n.rt }, dev: { ...c.dev, [p.id]: n.dev } });
}

/** Spieler aus dem Kader entfernen (Verkauf, Leihe, Vertragsende). Liefert auch seinen Trainingsstand (für eine Rückkehr). */
export function removePlayer(c: Club, id: string): { club: Club; p: SquadPlayer; keep: { rt: Ratings; dev: PlayerDev } } {
  const p = c.squad.players.find(x => x.id === id);
  if (!p) throw new RuleError('Der Spieler steht nicht im Kader.');
  const rt = { ...c.rt }, dev = { ...c.dev }, individual = { ...c.individual };
  const keep = { rt: rt[id], dev: dev[id] };
  delete rt[id]; delete dev[id]; delete individual[id];
  return { club: { ...c, squad: { ...c.squad, players: c.squad.players.filter(x => x.id !== id) }, rt, dev, individual }, p, keep };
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
/** Verletzung würfeln; weeks: Faktor auf die Dauer (Mannschaftsarzt) */
function rollInjury(rng: Rng, weeks = 1): Injury {
  const u = rng.next();
  const pool = u < 0.6 ? INJURIES.slice(0, 2) : u < 0.9 ? INJURIES.slice(2, 4) : INJURIES.slice(4);
  const [what, lo, hi] = pool[Math.floor(rng.next() * pool.length)];
  return { what, weeks: Math.max(1, Math.round((lo + Math.floor(rng.next() * (hi - lo + 1))) * weeks)) };
}

/** Talentstufen nach möglicher Maximalstärke (Gesamtstärke, die der Spieler höchstens erreichen kann) */
export const TALENT_TIERS: [number, string][] = [[40, 'kein Talent'], [50, 'wenig Talent'], [60, 'etwas Talent'], [70, 'einiges Talent'], [80, 'viel Talent'], [90, 'großes Talent'], [100, 'Megatalent']];
/** Talentstufe 0 (kein) bis 6 (Megatalent) einer Maximalstärke */
export const talentTier = (max: number): number => Math.max(0, TALENT_TIERS.findIndex(([m]) => max <= m) < 0 ? 6 : TALENT_TIERS.findIndex(([m]) => max <= m));
export const talentLabel = (max: number): string => TALENT_TIERS[talentTier(max)][1];

/** Talent eines eigenen Spielers: mögliche Maximalstärke, Stufe und noch nicht abgerufenes Potenzial */
export function talentOf(c: Club, id: string): { max: number; now: number; room: number; tier: number; label: string; hint: string | null } {
  const d = c.dev[id], r = c.rt[id], p = c.squad.players.find(x => x.id === id);
  const natural = p?.natural ?? 0;
  const now = overall({ rt: r, natural } as SquadPlayer);
  const max = Math.max(now, overall({ rt: Object.fromEntries(RATING_KEYS.map(k => [k, Math.max(r[k], d.talent[k] ?? r[k])])) as Ratings, natural } as SquadPlayer));
  const room = max - now, tier = talentTier(max);
  // „Luft“ nur, wenn wirklich noch Potenzial offen ist
  const hint = room >= 10 ? 'viel Luft' : room >= 5 ? 'etwas Luft' : room >= 2 ? 'wenig Luft' : null;
  return { max, now, room, tier, label: TALENT_TIERS[tier][1], hint };
}

/** Kurzform für alte Aufrufer: Talentstufe und ggf. Luft */
export function talentHint(c: Club, id: string): string {
  const t = talentOf(c, id);
  return t.hint ? `${t.label}, ${t.hint}` : t.label;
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

/** Höchstens drei Einheiten an sieben Tagen */
export const MAX_SESSIONS = 21;

/** Prüft eine eigene Verteilung: 1 bis MAX_SESSIONS Einheiten (je Einheit im Trainingsplan eine; weniger werden reihum wiederholt) */
export function validateCustom(custom: Record<Area, number>): Record<Area, number> {
  const out = {} as Record<Area, number>;
  let sum = 0;
  for (const a of AREAS) { const n = Math.max(0, Math.floor(custom[a] ?? 0)); out[a] = n; sum += n; }
  if (sum < 1 || sum > MAX_SESSIONS) throw new RuleError(`Eigene Verteilung: 1 bis ${MAX_SESSIONS} Einheiten pro Woche (gerade ${sum}).`);
  return out;
}

/**
 * Trainingsplan aus Vorgabe: Anzahl Trainingstage (ab Montag, Spieltage ausgenommen) und Einheiten pro Tag
 * (1: morgens, 2: morgens und abends, 3: morgens, mittags und abends).
 */
export function presetSchedule(days: number, perDay: number, matchDays: number[] = []): Schedule {
  const free = [0, 1, 2, 3, 4, 5, 6].filter(d => !matchDays.includes(d));
  const n = Math.max(0, Math.min(free.length, Math.round(days)));
  // Ruhetage zuerst am Wochenende: Montag bis Freitag, dann Samstag, dann Sonntag
  const picked = new Set(free.slice(0, n));
  const k = Math.max(1, Math.min(3, Math.round(perDay)));
  const slots = k === 1 ? [true, false, false] : k === 2 ? [true, false, true] : [true, true, true];
  return Array.from({ length: 7 }, (_, d) => (picked.has(d) ? [...slots] : [false, false, false]));
}

/**
 * Eine Trainingswoche: Einheiten mit Zuwachs und Frische-Kosten, Ruhetage, Verletzungen im Training,
 * Abbau ohne Training und Alterung. Liefert den neuen Vereinsstand mit Wochenbericht.
 */
/* ---------- Trainingsplan im Kalender ---------- */

/** Tageszeiten einer Trainingseinheit */
export const SLOTS = ['morgens', 'mittags', 'abends'] as const;
export type Slot = 0 | 1 | 2;
/** Trainingszeiten je Wochentag (0 = Montag) und Tageszeit */
export type Schedule = boolean[][];
/** Standard: Montag bis Freitag morgens und abends */
export const defaultSchedule = (): Schedule => Array.from({ length: 7 }, (_, d) => [d < 5, false, d < 5]);
/** Anteil einer Einheit am bisherigen Wochenpensum (10 Einheiten pro Woche entsprechen den 5 Wochenblöcken des Plans) */
export const SESSION_FACTOR = 0.5;
/** Erholung zwischen zwei Einheiten (Prozentpunkte Frische) */
export const SESSION_RECOVER = 3;
/** An Trainingstagen erholt sich ein Spieler über Nacht zu diesem Anteil eines Ruhetags */
export const TRAINDAY_REST = 0.3;

export const scheduleOf = (c: Club): Schedule => (Array.isArray(c.schedule) && c.schedule.length === 7 ? c.schedule : defaultSchedule());
export const sessionsPerWeek = (c: Club): number => scheduleOf(c).reduce((a, d) => a + d.filter(Boolean).length, 0);

/** Laufende Trainingswoche: Einheiten-Zähler, Wochenbericht im Aufbau, trainierte Bereiche je Spieler */
export interface WeekProgress {
  session: number;
  teamUnits: Partial<Record<Area, number>>;
  trained: Record<string, Area[]>;
  lines: Record<string, WeekLine>;
}

/** Inhalt der i-ten Einheit der Woche (von S): Block des Plans, Einzeltraining oder frei */
export function sessionContent(c: Club, i: number, id?: string): { kind: 'team'; unit: Area | 'light'; split?: Group } | { kind: 'ind'; ind: Individual } | { kind: 'free' } {
  const S = Math.max(1, sessionsPerWeek(c));
  // Eigene Verteilung: je Einheit im Trainingsplan ein Inhalt (weniger verteilte werden reihum wiederholt)
  const own0 = c.plan === 'custom' ? AREAS.flatMap(a => Array.from({ length: Math.max(0, c.custom[a] ?? 0) }, () => a)) : null;
  const units: (Area | 'light')[] = own0 ?? [...PLANS[c.plan as Exclude<PlanId, 'custom'>].units];
  // Blöcke reihum verteilen: Einheiten am selben Tag haben verschiedene Inhalte (mehr Abwechslung)
  const u = S >= UNITS_PER_WEEK ? i % UNITS_PER_WEEK : Math.floor((i * UNITS_PER_WEEK) / S);
  const ind = id ? c.individual[id] : undefined;
  if (ind && u >= UNITS_PER_WEEK - INDIVIDUAL_UNITS) return { kind: 'ind', ind };
  // Getrenntes Training: Sturm und Hintermannschaft mit eigenem Schwerpunkt (nur mit Chef- und Co-Trainer)
  if (id && c.split && canSplit(c)) {
    const p = c.squad.players.find(q => q.id === id), sp = c.split[slotKeyOf(c, i)];
    const g: Group = p && p.natural <= 8 ? 'fwd' : 'backs', su = sp?.[g];
    if (su && (su === 'light' || AREAS.includes(su))) return { kind: 'team', unit: su, split: g };
  }
  // Selbst gewählter Inhalt für diese Tageszeit
  const own = c.slotUnits?.[slotKeyOf(c, i)];
  if (own && (own === 'light' || AREAS.includes(own))) return { kind: 'team', unit: own };
  if (own0) return own0.length ? { kind: 'team', unit: own0[i % own0.length] } : { kind: 'free' };
  if (u >= units.length) return { kind: 'free' };
  return { kind: 'team', unit: units[u] };
}

/** Schlüssel „Wochentag-Tageszeit“ der i-ten Einheit der Woche */
export function slotKeyOf(c: Club, i: number): string {
  const sch = scheduleOf(c);
  let k = 0;
  for (let d = 0; d < 7; d++) for (let t = 0; t < 3; t++) if (sch[d][t]) { if (k === i) return `${d}-${t}`; k++; }
  return '';
}

/** Mannschaftsteil beim getrennten Training */
export type Group = 'fwd' | 'backs';
export const GROUP_LABEL: Record<Group, string> = { fwd: 'Sturm', backs: 'Hintermannschaft' };

/** Getrennt trainieren geht erst mit Cheftrainer und Co-Trainer im Stab */
export const canSplit = (c: Club): boolean => !!memberOf(c.fin?.staff, 'head') && !!memberOf(c.fin?.staff, 'assistant');

/** Bonus des Spezialtrainers (Sturm- bzw. Hintermannschaftstrainer) auf getrennte Einheiten seines Mannschaftsteils: +5 % bis +16 % */
export function splitBonus(c: Club, g: Group): number {
  const m = memberOf(c.fin?.staff, g === 'fwd' ? 'forwards' : 'backs');
  return m ? Math.round((1.04 + 0.12 * Math.max(0, Math.min(100, m.skill)) / 100) * 1000) / 1000 : 1;
}

/** Inhalt einer Tageszeit für einen Mannschaftsteil festlegen (null: gemeinsam nach Plan oder eigener Wahl) */
export function setSplitUnit(c: Club, dow: number, slot: number, g: Group, unit: Area | 'light' | null): Club {
  const key = `${dow}-${slot}`, sp = { ...(c.split ?? {}) }, cur = { ...(sp[key] ?? {}) };
  if (unit) cur[g] = unit; else delete cur[g];
  if (cur.fwd || cur.backs) sp[key] = cur; else delete sp[key];
  return { ...c, split: sp };
}

/** Inhalt einer Tageszeit selbst festlegen (null: wieder nach Plan) */
export function setSlotUnit(c: Club, dow: number, slot: number, unit: Area | 'light' | null): Club {
  const su = { ...(c.slotUnits ?? {}) }, key = `${dow}-${slot}`;
  if (unit) su[key] = unit; else delete su[key];
  return { ...c, slotUnits: su };
}

/** Bezeichnung einer Einheit für Kalender und Plan */
export function sessionLabel(c: Club, i: number): string {
  const sp = c.split && canSplit(c) ? c.split[slotKeyOf(c, i)] : undefined;
  if (sp) {
    const base = sessionContent(c, i), b = base.kind === 'team' ? base.unit : null;
    const lab = (u: Area | 'light' | null | undefined) => (!u ? (b ? (b === 'light' ? 'leicht' : b === 'regen' ? 'Regeneration' : AREA_LABEL[b]) : 'frei') : u === 'light' ? 'leicht' : AREA_LABEL[u]);
    return `S: ${lab(sp.fwd)} · H: ${lab(sp.backs)}`;
  }
  const x = sessionContent(c, i);
  return x.kind === 'free' ? 'frei' : x.kind === 'ind' ? 'Einzeltraining' : x.unit === 'light' ? 'leichte Einheit' : x.unit === 'regen' ? regenOf(c, i).label : AREA_LABEL[x.unit];
}

/** Nummern der Einheiten an einem Wochentag (in der Reihenfolge der Woche) */
export function daySessions(c: Club, dow: number): { slot: Slot; index: number }[] {
  const sch = scheduleOf(c), out: { slot: Slot; index: number }[] = [];
  let k = 0;
  for (let d = 0; d < 7; d++) for (let t = 0; t < 3; t++) if (sch[d][t]) { if (d === dow) out.push({ slot: t as Slot, index: k }); k++; }
  return out;
}

/**
 * Ein Trainingstag (dow: 0 = Montag): die eingeplanten Einheiten (morgens, mittags, abends) laufen nacheinander.
 * Ohne Einheit erholen sich die Spieler voll, an Trainingstagen zum Teil. Montags beginnt eine neue Trainingswoche.
 * Wochenabschluss (Abbau ohne Training, Teamwerte, Verletzungen, Bericht) mit endWeek am Sonntag.
 */
export function trainDay(club: Club, dow: number, opts: TrainOpts = {}): Club {
  const c: Club = structuredClone(club);
  if (c.plan === 'custom') { try { c.custom = validateCustom(c.custom); } catch { /* leere Verteilung: Einheiten bleiben frei */ } }
  if (dow === 0 || !c.wk) c.wk = { session: 0, teamUnits: {}, trained: {}, lines: {} };
  const wk = c.wk;
  const rng = new Rng(c.rng);
  const sessions = opts.skip ? [] : daySessions(c, dow);
  const dayF = opts.factor ?? 1, condF = opts.cond ?? 1;
  // Mitarbeiterstab: Trainingseffizienz je Bereich, Verletzungsrisiko und -dauer, Regeneration
  const sx = withMgr(staffEffects(c.fin?.staff), c.mgr);
  for (const p of c.squad.players) {
    const id = p.id, d = c.dev[id];
    const line = wk.lines[id] ??= { id, name: p.name, gains: {}, fresh: 0, freshBefore: r1(d.fresh) };
    const trained = wk.trained[id] ??= [];
    let units = 0;
    if (!d.injury) for (const s of sessions) {
      if (d.injury) break;
      const x = sessionContent(c, s.index, id);
      if (x.kind === 'free') continue;
      // Sehr müde Spieler trainieren automatisch nur leicht
      const tired = d.fresh < 40;
      const doUnit = (keys: [TrainKey, number][], cost: number, hard: boolean, area?: Area) => {
        const h = hard && !tired;
        const sf = (area ? sx.train[area] ?? 1 : 1) * (x.kind === 'team' && x.split ? splitBonus(c, x.split) : 1);
        for (const [k, share0] of keys) { const share = share0 * dayF * sf * (k === 'cond' ? condF : 1); addValue(c, id, k, unitGain(d, valueOf(c, id, k), k, (tired ? share * 0.3 : share) * SESSION_FACTOR * trainFactor(p) * moraleTrain(d), h), line); }
        d.fresh = clamp(d.fresh - (tired ? cost * 0.3 : cost) * SESSION_FACTOR + SESSION_RECOVER, 0, 100);
        if (area && !trained.includes(area)) trained.push(area);
        units++;
        if (h && rng.next() < injuryRisk(d, TRAIN_INJURY * SESSION_FACTOR) * injuryFactor(p) * sx.risk) {
          d.injury = rollInjury(rng, sx.weeks);
          line.note = `im Training verletzt: ${d.injury.what} (${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'})`;
        }
      };
      if (x.kind === 'team') {
        if (x.unit === 'light') { doUnit([['cond', 0.3]], 2, false); continue; }
        if (x.unit === 'regen') {
          // Regeneration: keine Belastung, kein Verletzungsrisiko, Frische zurück; zählt nicht als Trainingseinheit für die Nacht
          d.fresh = clamp(d.fresh + regenOf(c, s.index).fresh + SESSION_RECOVER + sx.regen, 0, 100);
          if (!trained.includes('regen')) trained.push('regen');
          continue;
        }
        const def = AREA_DEF[x.unit];
        // Selbst geleitet (Minispiel): Faktor 0,9 bis 1,2 auf den Zuwachs der Einheit, sonst 1
        const f = c.drills?.[drillKey(dow, s.index)] ?? 1;
        doUnit([...def.main.map(k => [k, f] as [TrainKey, number]), ...def.side.map(k => [k, SIDE_SHARE * f] as [TrainKey, number])], def.cost, def.hard, x.unit);
        if ((x.unit === 'set' || x.unit === 'pod') ? p.natural <= 8 : x.unit === 'setplay') wk.teamUnits[x.unit] = (wk.teamUnits[x.unit] ?? 0) + SESSION_FACTOR;
      } else if (x.ind.kind === 'program' && 'weak' in PROGRAMS[x.ind.id]) {
        // Schwache Seite: Passen bzw. Kicken mit der anderen Hand / dem anderen Fuß, kostet Frische wie Ballarbeit
        const side = (PROGRAMS[x.ind.id] as { weak: 'hand' | 'foot' }).weak, area: Area = side === 'hand' ? 'ball' : 'kick';
        const w = d.weak ??= { hand: 0, foot: 0 };
        const gain = WEAK_GAIN * SESSION_FACTOR * ageFactor(d.age) * freshFactor(d.fresh) * (tired ? 0.3 : 1);
        const before = w[side];
        w[side] = r2(clamp(w[side] + gain, 0, 100));
        if (w[side] > before) line.note ??= `${WEAK_LABEL[side]}: ${Math.round(w[side])} % angeglichen`;
        d.fresh = clamp(d.fresh - AREA_DEF[area].cost * (tired ? 0.3 : 1) * SESSION_FACTOR + SESSION_RECOVER, 0, 100);
        if (!trained.includes(area)) trained.push(area);
        units++;
      } else if (x.ind.kind !== 'rest') {
        const keys: TrainKey[] = x.ind.kind === 'focus' ? [x.ind.key] : [...PROGRAMS[x.ind.id].keys];
        const share = x.ind.kind === 'focus' ? FOCUS_SHARE : 1, area = areaOf(keys[0]);
        doUnit(keys.map(k => [k, share] as [TrainKey, number]), AREA_DEF[area].cost, AREA_DEF[area].hard, area);
      }
    }
    // Erholung über Nacht: voll an freien Tagen, zum Teil nach Training
    d.fresh = clamp(d.fresh + restGain(d) * (units ? TRAINDAY_REST : 1), 0, 100);
    line.fresh = r1(d.fresh);
  }
  wk.session += sessions.length;
  // Die Minispiel-Ergebnisse dieses Tages sind verbraucht
  if (c.drills) { for (const x of sessions) delete c.drills[drillKey(dow, x.index)]; }
  c.rng = rng.state;
  return syncSquad(c);
}

/** Kurzfassung eines Trainingstags für den Kalender, z. B. „morgens Kraft, abends Ballhandling“ */
export function dayPlanText(c: Club, dow: number): string {
  return daySessions(c, dow).map(s => `${SLOTS[s.slot]} ${sessionLabel(c, s.index)}`).join(', ');
}

/**
 * Wochenabschluss (Sonntag): Verletzte heilen eine Woche weiter, ungenutzte Bereiche bauen ab,
 * Teamwerte steigen mit dem Training der Woche oder sinken ohne, danach der Wochenbericht.
 */
export function endWeek(club: Club): Club {
  const c: Club = structuredClone(club);
  const wk = c.wk ?? { session: 0, teamUnits: {}, trained: {}, lines: {} };
  const report: WeekReport = { week: c.week, title: `Trainingswoche ${c.week}: ${PLAN_LABEL[c.plan]}`, lines: [], team: [] };
  for (const p of c.squad.players) {
    const id = p.id, d = c.dev[id];
    const line = wk.lines[id] ?? { id, name: p.name, gains: {}, fresh: r1(d.fresh), freshBefore: r1(d.fresh) };
    const trained = new Set(wk.trained[id] ?? []);
    if (d.injury && !line.note?.startsWith('im Training verletzt')) {
      d.injury.weeks -= 1;
      addValue(c, id, 'cond', -1, line);
      if (d.injury.weeks <= 0) { line.note = `wieder fit nach ${d.injury.what}`; d.injury = null; d.fresh = 70; }
      else line.note = `verletzt (${d.injury.what}), noch ${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'}`;
    }
    for (const a of AREAS) d.since[a] = trained.has(a) ? 0 : (d.since[a] ?? 0) + 1;
    decay(c, id, line);
    line.fresh = r1(d.fresh);
    if (!trained.size && !line.note) line.note = 'nur Ruhe';
    else if (trained.size === 1 && trained.has('regen') && !line.note) line.note = 'nur Regeneration';
    report.lines.push(line);
  }
  // Teamwerte: Standards (Forwards) → Lineout-Abstimmung, Set-Plays (alle) → Set-Plays, Pod-Play (Forwards) → Pod-Play.
  // Zuwachs je Wochenblock mit ganzer Gruppe: 6 Punkte bei 50, weniger je höher der Wert. Ohne Training ab der 2. Woche −2 je Woche.
  const fw = c.squad.players.filter(p => p.natural <= 8);
  const groups: [TeamKey, Area, SquadPlayer[]][] = [['sync', 'set', fw], ['setplay', 'setplay', c.squad.players], ['pod', 'pod', fw]];
  for (const [key, area, who] of groups) {
    const n = Math.max(1, who.length), u = wk.teamUnits[area] ?? 0;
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
  c.wk = null;
  c.report = report;
  return syncSquad(c);
}

/** Eine ganze Trainingswoche am Stück (Montag bis Sonntag nach dem Trainingsplan), etwa für Tests */
export function trainWeek(club: Club): Club {
  let c = club;
  for (let d = 0; d < 7; d++) c = trainDay(c, d);
  return endWeek(c);
}

function areaOf(k: TrainKey): Area {
  if (k === 'cond') return 'cond';
  if (k === 'str') return 'str';
  if (k === 'spd' || k === 'sst') return 'speed';
  if (k === 'tck') return 'contact';
  if (k === 'kck' || k === 'tec') return 'kick';
  if (k === 'dis') return 'set';
  if (k === 'vis' || k === 'cre') return 'setplay';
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
    if (a === 'cond' || a === 'regen' || (d.since[a] ?? 0) < 8) continue;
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
  const rng = new Rng(c.rng ^ 0x5bd1e995), sx = withMgr(staffEffects(c.fin?.staff), c.mgr);
  const report: WeekReport = { week: c.week, title: 'Nach dem Spiel', lines: [], team: [] };
  for (const p of c.squad.players) {
    const m = clamp(minutes[p.id] ?? 0, 0, 80);
    const d = c.dev[p.id];
    // Einsätze für die Moral, Einsatzversprechen einlösen
    d.apps = [Math.round(m), ...(d.apps ?? [])].slice(0, 5);
    if (d.promise) {
      if (m >= 40) { delete d.promise; d.morale = clamp((d.morale ?? 60) + 5, 0, 100); report.team.push(`${p.name}: Versprechen gehalten, er hat gespielt (+5 Moral)`); }
      else if (--d.promise <= 0) { delete d.promise; d.morale = clamp((d.morale ?? 60) - 20, 0, 100); report.team.push(`${p.name} fühlt sich belogen: Der versprochene Einsatz kam nicht (−20 Moral)`); }
    }
    if (m > 0) {
      const xp0 = d.xp ?? xpStart(d.age ?? p.age ?? 24, p.id), before = xpLevel(xp0);
      d.xp = Math.round(xp0 + m);
      const after = xpLevel(d.xp);
      if (after.level > before.level) report.team.push(`${p.name} ist jetzt „${after.label}“ (Erfahrung ${d.xp} Minuten): +${after.bonus} auf Technik, Übersicht und Entscheidungen`);
    }
    if (!m || d.injury) continue;
    const line: WeekLine = { id: p.id, name: p.name, gains: {}, fresh: 0, freshBefore: r1(d.fresh) };
    const loss = matchFreshLoss(m, d.cond);
    if (m >= 60) { addValue(c, p.id, 'cond', unitGain(d, d.cond, 'cond', 0.5, true), line); d.since.cond = 0; }
    d.fresh = clamp(d.fresh - loss, 0, 100);
    if (rng.next() < injuryRisk(d, 0.04, m / 80) * injuryFactor(p) * sx.risk) {
      d.injury = rollInjury(rng, sx.weeks);
      line.note = `im Spiel verletzt: ${d.injury.what} (${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'})`;
    }
    line.fresh = r1(d.fresh);
    report.lines.push(line);
  }
  c.rng = rng.state;
  c.report = report;
  return syncSquad(c);
}

/* ---------- Erfahrung ---------- */

/**
 * Erfahrungsstufen nach gespielten Minuten (ein volles Spiel = 80). Je Stufe +1 auf alle Werte außer Tempo und Kraft
 * (Routine hilft bei Technik, Übersicht und Entscheidungen, nicht beim Körper).
 */
export const XP_LEVELS: { min: number; label: string; bonus: number }[] = [
  { min: 0, label: 'Neuling', bonus: 0 },
  { min: 1600, label: 'Etabliert', bonus: 1 },
  { min: 4000, label: 'Erfahren', bonus: 2 },
  { min: 8000, label: 'Routinier', bonus: 3 },
  { min: 12000, label: 'Veteran', bonus: 4 },
];
const XP_SKIP: readonly RatingKey[] = ['spd', 'str'];

/** Geschätzte Erfahrung zu Spielbeginn: etwa 600 Minuten je Profijahr ab 19, je Spieler etwas anders */
export const xpStart = (age: number, id: string): number => Math.round(Math.max(0, age - 19) * 600 * (0.6 + (hash(id + ':xp') % 61) / 100));

export function xpLevel(xp: number): { level: number; label: string; bonus: number; min: number; next: number | null } {
  let i = 0;
  while (i + 1 < XP_LEVELS.length && xp >= XP_LEVELS[i + 1].min) i++;
  return { level: i, ...XP_LEVELS[i], next: XP_LEVELS[i + 1]?.min ?? null };
}
export const xpOf = (c: Pick<Club, 'dev'>, id: string): number => c.dev[id]?.xp ?? 0;

/** Werte mit Erfahrungsbonus (für Anzeige, Aufstellung und Spiel; trainiert wird der Grundwert) */
export function withXp(r: Ratings, xp: number): Ratings {
  const b = xpLevel(xp).bonus;
  if (!b) return r;
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, XP_SKIP.includes(k as RatingKey) ? v : Math.min(100, v + b)])) as Ratings;
}

/* ---------- Kader für Aufstellung und Spiel ---------- */


/** Kaderspieler aus den aktuellen Bewertungen neu berechnen (ohne Frische-Malus, für Anzeige und Aufstellung) */
export function syncSquad(c: Club): Club {
  // Alte Spielstände ohne mentale Werte: aus dem Kader übernehmen (sonst 50), Talent und Höchststand ergänzen
  for (const p of c.squad.players) {
    const r = c.rt[p.id], d = c.dev[p.id];
    if (!r || !d) continue;
    if (typeof d.xp !== 'number') d.xp = xpStart(d.age ?? p.age ?? 24, p.id);
    for (const k of MENTAL_KEYS) {
      if (typeof r[k] !== 'number') r[k] = p.rt?.[k] ?? 50;
      if (typeof d.peak[k] !== 'number') d.peak[k] = r[k];
      if (typeof d.talent[k] !== 'number') d.talent[k] = Math.min(100, Math.round(r[k] + 8));
    }
  }
  c.squad = {
    ...c.squad,
    players: c.squad.players.map(p => ({ ...p, traits: fitTraits(p.traits, { natural: p.natural, rt: roundRatings(c.rt[p.id]), ht: p.ht, name: p.name }), ...fromRatings(roundRatings(withXp(c.rt[p.id], c.dev[p.id]?.xp ?? 0))), ...(c.dev[p.id]?.weak ? { weak: { ...c.dev[p.id].weak! } } : {}) })),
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
  /** Ausgleich der schwachen Seite je Kader-ID (%) */
  weak?: Record<string, { hand: number; foot: number }>;
  /** Aktueller Kader (nach Transfers, Leihen und Beförderungen aus der Jugend); fehlt: Grundkader */
  roster?: SquadPlayer[];
}

export function clubMatchData(c: Club): ClubMatchData {
  return {
    rt: Object.fromEntries(Object.entries(c.rt).map(([id, r]) => [id, withXp(r, c.dev[id]?.xp ?? 0)])),
    fresh: Object.fromEntries(Object.entries(c.dev).map(([id, d]) => [id, d.fresh])),
    injured: Object.entries(c.dev).filter(([, d]) => d.injury).map(([id]) => id),
    sync: c.sync, setplay: c.setplay, pod: c.pod,
    weak: Object.fromEntries(Object.entries(c.dev).filter(([, d]) => d.weak).map(([id, d]) => [id, d.weak!])),
    roster: c.squad.players,
  };
}

/**
 * Heimteam fürs Match aus Grundkader, Aufstellung und Vereinsdaten. Werte werden auf gültige
 * Bereiche begrenzt (der Server vertraut den Daten nicht blind). Wirft RuleError bei Verletzten in der Startformation.
 */
export function clubTeam(base0: Squad, lineup: Lineup, data?: ClubMatchData | null): TeamInfo {
  if (!data) return lineupToTeam(base0, lineup);
  const roster = sanitizeRoster(data.roster, base0.team);
  const base: Squad = roster ? { ...base0, players: roster } : base0;
  const injured = new Set(Array.isArray(data.injured) ? data.injured : []);
  const hurt = lineup.slice(0, STARTERS).filter(id => injured.has(id));
  if (hurt.length) throw new RuleError(`Verletzt und nicht einsatzfähig: ${hurt.map(id => base.players.find(p => p.id === id)?.name ?? id).join(', ')}.`);
  const players = base.players.map(p => {
    const src = data.rt?.[p.id];
    const rt = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(Number(src?.[k] ?? p.rt?.[k] ?? 50)) || 1, 1, 100)])) as Ratings;
    const w = data.weak?.[p.id], pct = (v: unknown) => clamp(Number(v) || 0, 0, 100);
    const sp: SquadPlayer = { ...p, ...fromRatings(applyMods(rt, data.mods?.[p.id])), ...(w ? { weak: { hand: pct(w.hand), foot: pct(w.foot) } } : {}) };
    return withFresh(sp, clamp(Number(data.fresh?.[p.id] ?? 100) || 0, 0, 100));
  });
  const n = (v: unknown) => clamp(Number(v) || TEAM_NEUTRAL, 1, 100);
  const team = lineupToTeam({ ...base, players }, lineup);
  // Frische zu Spielbeginn: sinkt im Spiel weiter (Müdigkeit)
  const fr = (d: PlayerDef) => ({ ...d, fr: r1(clamp(Number(data.fresh?.[d.sid ?? ''] ?? 100) || 0, 0, 100)) });
  return { ...team, players: team.players.map(fr), bench: team.bench?.map(fr), sync: n(data.sync), setplay: n(data.setplay), pod: n(data.pod) };
}

const TRAIT_IDS = new Set(Object.keys(TRAITS));

/** Kader aus fremden Daten prüfen (der Server vertraut dem Client nicht blind): Namen, Positionen, Maße, Eigenschaften */
export function sanitizeRoster(x: unknown, team: SquadPlayer['team']): SquadPlayer[] | null {
  if (!Array.isArray(x) || x.length < SQUAD_SIZE || x.length > MAX_SQUAD + 10) return null;
  const seen = new Set<string>(), out: SquadPlayer[] = [];
  for (const q of x as Record<string, unknown>[]) {
    if (!q || typeof q !== 'object' || typeof q.id !== 'string' || q.id.length > 24 || seen.has(q.id)) return null;
    seen.add(q.id);
    const natural = clamp(Math.round(Number(q.natural)) || 8, 1, 15);
    const traits = cleanTraits(Array.isArray(q.traits) ? (q.traits as unknown[]).filter((t): t is TraitId => typeof t === 'string' && TRAIT_IDS.has(t)).slice(0, 4) : []);
    const rt = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(Number((q.rt as Record<string, unknown> | undefined)?.[k] ?? 50)) || 1, 1, 100)])) as Ratings;
    out.push({
      id: q.id, team, name: String(q.name ?? 'Spieler').slice(0, 40), natural, form: clamp(Number(q.form) || 50, 1, 100),
      ht: clamp(Number(q.ht) || 185, 160, 215), wt: clamp(Number(q.wt) || 100, 60, 150), traits, ...fromRatings(rt), ...(typeof q.nat === 'string' ? { nat: q.nat.slice(0, 3) } : {}),
    });
  }
  return out;
}

function withFresh(p: SquadPlayer, fresh: number): SquadPlayer {
  const m = freshMalus(fresh);
  if (!m) return p;
  const sk = (v: number) => Math.max(0, r1(v - m));
  return { ...p, spd: r1(p.spd * (1 - m / 2)), str: sk(p.str), tck: sk(p.tck), pas: sk(p.pas), kck: sk(p.kck), sst: sk(p.sst), bsi: sk(p.bsi), fng: sk(p.fng), tec: p.tec === undefined ? undefined : sk(p.tec) };
}
