/**
 * Saison einer 14er-Liga nach dem Vorbild der Top 14: Hin- und Rückrunde (26 Spieltage), Bonuspunkte,
 * danach Barrage (3. gegen 6., 4. gegen 5.), Halbfinale (1. und 2. gegen die Barrage-Sieger) und Finale.
 * Der Kalender läuft Tag für Tag: Montag Training, Spieltage meist samstags, dazwischen Ereignisse.
 * Alle Funktionen sind rein und geben neue Stände zurück.
 */
import { clamp } from '../geometry.ts';
import { RATING_KEYS } from '../players.ts';
import { Rng } from '../rng.ts';
import { SAMPLE_SQUADS, STARTERS, lineupToTeam, overall, type Squad, type SquadPlayer } from '../squad.ts';
import type { TeamId, TeamInfo } from '../players.ts';
import type { MatchState } from '../match/types.ts';
import type { Crowd } from '../fans.ts';
import { dayPlanText, endWeek, sanitizeRoster, trainDay, type Club } from '../club.ts';
import { RuleError } from '../match/rules.ts';
import { kitFor, matchKits, type Kit } from '../colors.ts';
import { LEAGUE_TEAMS, USER_TEAM, isTeam, registerTeam, type LeagueTeam, autoLineup, leagueSquad, moveVersion, leagueTeamInfo, squadStrength, teamById, type Strength } from './teams.ts';
import { effectText, rollPlayerEvent, type EventCtx, type PlayerEventDef } from './events.ts';
import { watchText, type WatchInfo } from './watch.ts';
import { countryById, type CountryId, type LeagueFormat } from './world.ts';
import { clubStrength, marketDay, syncMoves } from './transfers.ts';
import { youthWeek } from './youth.ts';
import { specialWeek } from './special.ts';
import { scoutWeek, playerEstimate, estText } from './scout.ts';
import { moraleWeek, roleOf } from './morale.ts';
import { planDay, planWeek, popularityOf, type Planned } from './planner.ts';
import { mediaOf, pressReview } from './media.ts';
import { stadiumDay } from './stadium.ts';
import { merchWeek } from './merch.ts';
import { sponsorDay } from './sponsors.ts';
import { createIntl, intlDay, userCups, type CompId, type CompRun, type IMatch } from './intl.ts';
import { NATIONAL_TEAMS } from './history.ts';
import { mgrDay, mgrEffects } from './manager.ts';
import { boardWeek } from './career.ts';

export type Stage = 'league' | 'barrage' | 'semi' | 'final' | 'cup';
export const STAGE_LABEL: Record<Stage, string> = { league: 'Spieltag', barrage: 'Barrage', semi: 'Halbfinale', final: 'Finale', cup: 'Pokal' };
/** Bezeichnung eines Spiels (Pokal: Wettbewerb und Runde) */
export const fixtureLabel = (f: Fixture): string => f.stage === 'cup' ? (f.label ?? 'Pokal') : `${STAGE_LABEL[f.stage]}${f.stage === 'league' ? ` ${f.round}` : ''}`;

export interface Result {
  /** Punkte Heim und Gast */
  h: number;
  a: number;
  /** Versuche Heim und Gast */
  th: number;
  ta: number;
  /** Simuliert (Kurzberechnung) oder in der Engine gespielt */
  sim: boolean;
  /** Im K.-o.-Spiel bei Gleichstand: Sieger nach Versuchen bzw. Heimrecht */
  decided?: string;
}

export interface Fixture {
  id: string;
  /** Spieltag 1–26 (Play-offs: 27 bis 29) */
  round: number;
  date: string;
  home: string;
  away: string;
  stage: Stage;
  result?: Result;
  /** Pokalspiel: Wettbewerb, Runde (Anzeige) und K.-o.-Spiel */
  comp?: CompId;
  label?: string;
  ko?: boolean;
  /** Freundschaftsspiel (Jahresplan): zählt nicht für Tabelle und Form */
  friendly?: boolean;
  /** Eigene Punktesammler dieses Spiels (Kader-ID: Versuche, Punkte) für den Spielbericht */
  report?: Record<string, { tries: number; points: number }>;
}

export type EventKind = 'match' | 'results' | 'training' | 'player' | 'stage' | 'info';

export interface SeasonEvent {
  id: number;
  date: string;
  kind: EventKind;
  title: string;
  text: string;
  /** Hält den Wochenablauf an */
  pause: boolean;
  fixture?: string;
  /** Betroffene Spieler (Kader-IDs des eigenen Vereins) */
  players?: string[];
  effect?: string;
  /** Besonderer Moment mit Bild: Meisterschaft, Pokalsieg, Aufstieg oder Abstieg des eigenen Vereins */
  mood?: Mood;
  /** Pressespiegel als Zeitungsseite */
  paper?: import('./paper.ts').Newspaper;
}

export type Mood = 'title' | 'cup' | 'promotion' | 'relegation';

/** Vorübergehende Wirkung eines Ereignisses auf einen eigenen Spieler */
export interface PlayerMod { player: string; until: string; morale: number; focus: number; label: string }

export interface Season {
  v: 1;
  seed: number;
  rng: number;
  user: string;
  label: string;
  /** Aktueller Tag (ISO-Datum) */
  date: string;
  fixtures: Fixture[];
  events: SeasonEvent[];
  mods: PlayerMod[];
  /** Versuche und Punkte je Spieler: Schlüssel „Team:Kader-ID“ */
  scorers: Record<string, { tries: number; points: number }>;
  nextId: number;
  champion?: string;
  /** Vereine der Liga (fehlt in alten Spielständen: die bekannte 14er-Liga) */
  teams?: string[];
  /** Land und Spielklasse (fehlt: Frankreich, Élite 1) */
  league?: { country: CountryId; tier: number; name: string };
  /** Selbst gegründeter Verein (wird beim Laden wieder bekannt gemacht) */
  custom?: LeagueTeam;
  /** Jahresplan: Trainingslager und Vereinsereignisse */
  plans?: Planned[];
  /** Sponsorenabend: Angebote besser bis zum Datum */
  sponsorBoost?: { until: string; bonus: number };
  /** Internationale Wettbewerbe dieser Saison (Vereinspokale, Länderturniere) */
  intl?: CompRun[];
  /** Spielmodus der Liga (fehlt: Top-14-Modus mit Barrage) */
  format?: LeagueFormat;
  /** Staffeln (nur format groups) */
  groups?: { name: string; teams: string[] }[];
}

/** Modus einer Liga aus Land und Spielklasse */
export function leagueFormat(league?: Season['league']): { format?: LeagueFormat; groups?: string[] } {
  if (!league) return {};
  const t = countryById(league.country).tiers[league.tier - 1];
  return t ? { format: t.format, groups: t.groups } : {};
}
/** Kurzbeschreibung des Modus */
export function formatText(s: Pick<Season, 'format' | 'groups'>, n: number, rounds: number): string {
  if (s.format === 'final') return `${n} Vereine, ${rounds} Spieltage mit Hin- und Rückrunde. Platz 1 und 2 spielen das Finale um die Meisterschaft, der Neunte muss in die Relegation, der Letzte steigt ab.`;
  if (s.format === 'groups' && s.groups) return `Zwei Staffeln (${s.groups.map(g => `${g.name} mit ${g.teams.length}`).join(', ')} Vereinen), ${rounds} Spieltage mit Hin- und Rückrunde. Danach Aufstiegs-Halbfinale über Kreuz (Erster gegen Zweiten der anderen Staffel) und Aufstiegsfinale; der Sieger spielt die Relegation um die 1. Liga.`;
  return `${n} Vereine, ${rounds} Spieltage mit Hin- und Rückrunde, danach Play-offs: Barrage (3. gegen 6., 4. gegen 5.), Halbfinale und Finale.`;
}

/** Vereine der Saison */
export const teamsOf = (s: Pick<Season, 'teams'>): string[] => s.teams ?? LEAGUE_TEAMS.map(t => t.id);

/* ---------- Datum ---------- */

const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDays = (iso: string, n: number): string => { const d = toDate(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Wochentag 0 = Montag bis 6 = Sonntag */
export const weekday = (iso: string): number => (toDate(iso).getUTCDay() + 6) % 7;
export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** „Samstag, 5. September 2026“ */
export const longDate = (iso: string): string => { const d = toDate(iso); return `${WEEKDAYS[weekday(iso)]}, ${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
/** „Sa 5.9.“ */
export const shortDate = (iso: string): string => { const d = toDate(iso); return `${WEEKDAYS[weekday(iso)].slice(0, 2)} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.`; };
/** Montag der Woche, in der der Tag liegt */
export const weekStart = (iso: string): string => addDays(iso, -weekday(iso));

/* ---------- Spielplan ---------- */

/** Saisonstart: Montag vor dem ersten Spieltag */
export const SEASON_START = '2026-08-31';
/** Spielfreie Wochenenden (Europapokal, Länderspiele) */
export const BREAKS = ['2026-12-12', '2026-12-19', '2027-01-16', '2027-01-23', '2027-02-13', '2027-03-06', '2027-03-27'];
export const LEAGUE_ROUNDS = 26;

/**
 * Hin- und Rückrunde nach dem Kreisverfahren: In der Rückrunde tauschen Heim und Gast.
 * Die Reihenfolge der Teams hängt vom Seed ab, damit jede Saison anders aussieht.
 */
export function roundRobin(ids: string[], seed: number): [string, string][][] {
  const r = new Rng(seed ^ 0x2f6b);
  const t = [...ids];
  for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
  const n = t.length, rounds: [string, string][][] = [];
  for (let k = 0; k < n - 1; k++) {
    const rd: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      // Heimrecht wechselt: das feste Team je Runde, die anderen Paare nach Platz
      const flip = i === 0 ? k % 2 === 1 : i % 2 === 1;
      rd.push(flip ? [b, a] : [a, b]);
    }
    rounds.push(rd);
    t.splice(1, 0, t.pop()!);
  }
  return [...rounds, ...rounds.map(rd => rd.map(([a, b]) => [b, a] as [string, string]))];
}

/** Samstage der Saison ohne die spielfreien Wochenenden */
export function matchDates(count: number, from = SEASON_START): string[] {
  const out: string[] = [];
  // Spielfreie Wochenenden liegen jedes Jahr gleich weit nach dem Saisonstart
  const shift = Math.round((toDate(from).getTime() - toDate(SEASON_START).getTime()) / 864e5);
  const breaks = BREAKS.map(b => addDays(b, shift));
  let d = addDays(from, 5 - weekday(from));
  while (out.length < count) { if (!breaks.includes(d)) out.push(d); d = addDays(d, 7); }
  return out;
}

/** Saisonstart eines Jahres: Montag in der Woche des 31. August */
export const seasonStart = (year: number): string => { const d = `${year}-08-31`; return addDays(d, -weekday(d)); };
export const seasonLabel = (year: number): string => `${year}/${String(year + 1).slice(2)}`;

export function createSeason(seed: number, user = USER_TEAM, opts: { teams?: string[]; league?: Season['league']; custom?: LeagueTeam; year?: number; /** Abschlusstabelle der Vorsaison (Startplätze im Pokal) */ order?: string[] } = {}): Season {
  const year = opts.year ?? 2026, start = seasonStart(year), label = seasonLabel(year);
  if (opts.custom) registerTeam(opts.custom);
  const ids = opts.teams ?? LEAGUE_TEAMS.map(t => t.id);
  if (!ids.includes(user)) throw new RuleError('Der eigene Verein spielt nicht in dieser Liga.');
  const fmt = leagueFormat(opts.league);
  // Staffeln: Plätze der Reihe nach gleich groß aufteilen, jede Staffel spielt für sich
  const groups = fmt.format === 'groups' && fmt.groups?.length ? fmt.groups.map((name, i) => { const n = Math.ceil(ids.length / fmt.groups!.length); return { name, teams: ids.slice(i * n, (i + 1) * n) }; }) : undefined;
  const parts = groups ? groups.map((g, i) => roundRobin(g.teams, seed + i * 7919)) : [roundRobin(ids, seed)];
  const rounds = parts[0].map((_, i) => parts.flatMap(p => p[i] ?? []));
  const dates = matchDates(rounds.length, start);
  const fixtures: Fixture[] = rounds.flatMap((rd, i) => rd.map(([home, away], k) => ({ id: `r${i + 1}-${k + 1}`, round: i + 1, date: dates[i], home, away, stage: 'league' as Stage })));
  // Die Saison beginnt mitten in der Sommerpause am 1. August: rund vier Wochen Vorbereitung bis zum ersten Spieltag
  const s: Season = { v: 1, seed, rng: seed ^ 0x51ed, user, label, date: `${year}-08-01`, fixtures, events: [], mods: [], scorers: {}, nextId: 1,
    ...(opts.teams ? { teams: ids } : {}), ...(opts.league ? { league: opts.league } : {}), ...(opts.custom ? { custom: opts.custom } : {}),
    ...(fmt.format ? { format: fmt.format } : {}), ...(groups ? { groups } : {}) };
  // Internationale Wettbewerbe: Startplätze nach Vorsaison bzw. Stärke; eigene Pokalspiele in den Spielplan
  const shift = Math.round((toDate(start).getTime() - toDate(SEASON_START).getTime()) / 864e5);
  s.intl = createIntl(year, BREAKS.map(b => addDays(b, shift)), opts.league && opts.league.tier === 1 && opts.order?.length ? { country: opts.league.country, order: opts.order } : undefined);
  for (const run of userCups(s.intl, user)) for (const m of run.matches) if (m.home === user || m.away === user) fixtures.push(cupFixture(run, m));
  fixtures.sort((a, b) => a.date.localeCompare(b.date));
  const first = fixtures.find(f => f.home === user || f.away === user)!;
  push(s, { date: s.date, kind: 'info', title: `Willkommen zur Saison ${label}`, pause: false,
    text: `${opts.league ? `${opts.league.name}: ` : ''}${formatText(s, ids.length, rounds.length)}${groups ? ` Du spielst in der Staffel ${groups.find(g => g.teams.includes(user))?.name}.` : ''} Erstes Spiel: ${longDate(first.date)} gegen ${teamById(first.home === user ? first.away : first.home).name}. Bis dahin ist Saisonvorbereitung: Zeit für Trainingslager, Kondition (Plan „Saisonvorbereitung“), Transfers und Verträge.${userCups(s.intl, user).map(r => ` Dazu spielst du ${r.id === 'challenge' ? 'in der' : 'im'} ${r.name} (Gruppe ${r.groups.findIndex(g => g.includes(user)) + 1}).`).join('')}` });
  return s;
}

/** Eigenes Pokalspiel als Ansetzung im Spielplan */
export const cupFixture = (run: CompRun, m: IMatch): Fixture => ({ id: m.id, round: 0, date: m.date, home: m.home, away: m.away, stage: 'cup', comp: run.id, label: `${run.name}, ${m.round}`, ...(m.ko ? { ko: true } : {}) });

/** Ereignis in den Kalender eintragen (auch für Transfers und Jugend) */
export const addEvent = (s: Season, e: Omit<SeasonEvent, 'id'>): SeasonEvent => push(s, e);

/** Eigener Verein unter den Absteigern: eigenes Ereignis mit Bild */
function relegated(s: Season, down: string[]): void {
  if (down.includes(s.user)) push(s, { date: s.date, kind: 'stage', title: 'Abstieg', pause: true, mood: 'relegation', text: `${teamById(s.user).name} steigt ab. Die Fans sind fassungslos, viele weinen auf den Rängen.` });
}

function push(s: Season, e: Omit<SeasonEvent, 'id'>): SeasonEvent {
  const ev = { ...e, id: s.nextId++ };
  s.events.push(ev);
  if (s.events.length > 300) s.events.splice(0, s.events.length - 300);
  return ev;
}

export const isUserFixture = (s: Season, f: Fixture): boolean => f.home === s.user || f.away === s.user;
/** Offenes Spiel des eigenen Vereins am aktuellen Tag */
export const dueFixture = (s: Season): Fixture | null => s.fixtures.find(f => f.date === s.date && !f.result && isUserFixture(s, f)) ?? null;
/** Nächstes Spiel des eigenen Vereins (heute oder später) */
export const nextUserFixture = (s: Season): Fixture | null => s.fixtures.filter(f => !f.result && isUserFixture(s, f)).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;

/* ---------- Stärke und Kurzsimulation ---------- */

const squadCache = new Map<string, Squad>();
export const opponentSquad = (id: string): Squad => { const k = `${id}:${moveVersion()}`; let q = squadCache.get(k); if (!q) { q = leagueSquad(id, 'g'); squadCache.set(k, q); } return q; };

/** Durchschnitt der aktuellen Bewertungen eines eigenen Spielers (mit Trainingsstand) */
const clubOverall = (club: Club) => (p: SquadPlayer): number => {
  const r = club.rt[p.id];
  return r ? Math.round(RATING_KEYS.reduce((a, k) => a + r[k], 0) / RATING_KEYS.length) : overall(p);
};

export const injuredOf = (club: Club): Set<string> => new Set(Object.entries(club.dev).filter(([, d]) => d.injury).map(([id]) => id));

export function teamStrength(id: string, club?: Club, s?: Season): Strength {
  if (id === (s?.user ?? USER_TEAM) && club) return squadStrength(club.squad, injuredOf(club), clubOverall(club));
  return squadStrength(opponentSquad(id));
}

function poisson(r: Rng, lam: number): number {
  const L = Math.exp(-lam);
  let k = 0, p = 1;
  do { k++; p *= r.next(); } while (p > L && k < 20);
  return k - 1;
}

/** Heimvorteil in Bewertungspunkten (Kurzsimulation und Prognose) */
export const HOME_EDGE = 1.5;
/** Zusätzliche erwartete Versuche je Bewertungspunkt Stärkevorsprung */
export const TRY_SLOPE = 0.2;

/**
 * Kurzsimulation eines Spiels ohne Engine (für alle Spiele, an denen der Manager nicht beteiligt ist):
 * Versuche als Poisson-Zufall nach Stärkeunterschied und Heimvorteil, 72 % Erhöhungen, Straftritte.
 * Im Schnitt etwa 5,5 Versuche und 47 Punkte pro Spiel (wie in der Top 14).
 */
export function quickResult(r: Rng, sh: number, sa: number, ko: boolean): Result {
  const d = sh - sa + HOME_EDGE;
  const th = poisson(r, clamp(2.65 + d * TRY_SLOPE, 0.4, 7.5)), ta = poisson(r, clamp(2.65 - d * TRY_SLOPE, 0.3, 7.5));
  const conv = (n: number) => { let c = 0; for (let i = 0; i < n; i++) if (r.next() < 0.72) c++; return c; };
  const ph = poisson(r, clamp(2.1 + d * 0.05, 0.8, 4)), pa = poisson(r, clamp(2.1 - d * 0.05, 0.8, 4));
  const res: Result = { h: th * 5 + conv(th) * 2 + ph * 3, a: ta * 5 + conv(ta) * 2 + pa * 3, th, ta, sim: true };
  if (ko && res.h === res.a) decideKo(res);
  return res;
}

/** K.-o.-Spiel mit Gleichstand: mehr Versuche gewinnen, sonst die Heimmannschaft (vereinfachte Regel statt Verlängerung) */
export function decideKo(res: Result): void {
  if (res.h === res.a) res.decided = res.th !== res.ta ? 'nach Versuchen' : 'durch Heimrecht';
}

/** Sieger eines Spiels (K.-o.: auch bei Gleichstand) */
export function winner(f: Fixture): string | null {
  const r = f.result;
  if (!r) return null;
  if (r.h !== r.a) return r.h > r.a ? f.home : f.away;
  if (f.stage === 'league' || (f.stage === 'cup' && !f.ko)) return null;
  return r.th !== r.ta ? (r.th > r.ta ? f.home : f.away) : f.home;
}

/** Torschützen eines kurz simulierten Spiels: Versuche nach Position gewichtet, Kickpunkte an die 10 */
const TRY_WEIGHT: Record<number, number> = { 11: 3, 14: 3, 13: 2.2, 15: 2, 12: 1.6, 8: 1.5, 2: 1.4, 9: 1.3, 7: 1.2, 6: 1, 10: 1, 4: 0.6, 5: 0.6, 1: 0.5, 3: 0.5 };

function creditScorers(s: Season, r: Rng, team: string, squad: Squad, out: Set<string>, tries: number, points: number): void {
  const xv = autoLineup(squad, out).slice(0, STARTERS).map(id => squad.players.find(p => p.id === id)!);
  const total = xv.reduce((a, p, i) => a + TRY_WEIGHT[i + 1], 0);
  for (let t = 0; t < tries; t++) {
    let u = r.next() * total, who = xv[0];
    for (let i = 0; i < xv.length; i++) { u -= TRY_WEIGHT[i + 1]; if (u < 0) { who = xv[i]; break; } }
    addScore(s, team, who.id, 1, 5);
  }
  const kicker = xv[9];
  if (kicker && points - tries * 5 > 0) addScore(s, team, kicker.id, 0, points - tries * 5);
}

export function addScore(s: Season, team: string, sid: string, tries: number, points: number): void {
  const k = `${team}:${sid}`, v = s.scorers[k] ?? { tries: 0, points: 0 };
  s.scorers[k] = { tries: v.tries + tries, points: v.points + points };
}

function simulate(s: Season, f: Fixture, club: Club, r: Rng): void {
  const sh = teamStrength(f.home, club, s).overall, sa = teamStrength(f.away, club, s).overall;
  f.result = quickResult(r, sh, sa, f.stage !== 'league' && (f.stage !== 'cup' || !!f.ko));
  for (const [team, pts, tries] of [[f.home, f.result.h, f.result.th], [f.away, f.result.a, f.result.ta]] as const) {
    const user = team === s.user;
    creditScorers(s, r, team, user ? club.squad : opponentSquad(team), user ? injuredOf(club) : new Set(), tries, pts);
  }
}

/** Internationale Spiele des Tages simulieren, eigene Ergebnisse übernehmen, nächste Runden ansetzen */
function runIntl(s: Season, club: Club, r: Rng): void {
  if (!s.intl?.length) return;
  const own = teamStrength(s.user, club, s).overall;
  const strength = (run: CompRun, id: string) => run.kind === 'nation' ? 30 + (NATIONAL_TEAMS[id]?.rating ?? 50) * 0.3 : id === s.user ? own : clubStrength(id);
  const sim = (h: number, a: number, ko: boolean) => { const x = quickResult(r, h, a, ko); return { h: x.h, a: x.a, th: x.th, ta: x.ta, ...(x.decided ? { decided: x.decided } : {}) }; };
  const userResult = (id: string) => { const f = s.fixtures.find(x => x.id === id); return f?.result ? { id, date: f.date, home: f.home, away: f.away, round: '', h: f.result.h, a: f.result.a, th: f.result.th, ta: f.result.ta, decided: f.result.decided } : undefined; };
  const res = intlDay(s.intl, s.date, s.user, strength, sim, userResult, run => run.groups.flat().includes(s.user));
  for (const l of res.lines) push(s, { date: s.date, kind: 'stage', title: l.title, text: l.text, pause: l.pause, ...(l.mood ? { mood: l.mood } : {}) });
  for (const m of res.newUser) {
    const run = s.intl.find(x => x.matches.includes(m))!;
    if (!s.fixtures.some(f => f.id === m.id)) s.fixtures.push(cupFixture(run, m));
  }
}

/* ---------- Tabelle und Form ---------- */

export interface TableRow {
  team: string;
  played: number; won: number; drawn: number; lost: number;
  pf: number; pa: number; diff: number;
  tf: number; ta: number;
  /** Bonuspunkte (Offensiv- und Defensivbonus) */
  bonus: number;
  points: number;
}

/** Punkte nach Top-14-Regeln: Sieg 4, Remis 2, Offensivbonus bei Sieg mit mindestens 3 Versuchen mehr, Defensivbonus bei Niederlage mit höchstens 5 Punkten */
export const WIN_POINTS = 4;
export const DRAW_POINTS = 2;
export const BONUS_TRY_MARGIN = 3;
export const BONUS_LOSS_MARGIN = 5;

export function matchPoints(own: number, opp: number, ownTries: number, oppTries: number): { points: number; bonus: number } {
  if (own > opp) { const b = ownTries - oppTries >= BONUS_TRY_MARGIN ? 1 : 0; return { points: WIN_POINTS + b, bonus: b }; }
  if (own === opp) return { points: DRAW_POINTS, bonus: 0 };
  const b = opp - own <= BONUS_LOSS_MARGIN ? 1 : 0;
  return { points: b, bonus: b };
}

/** Staffel eines Vereins (ohne Staffeln: alle Vereine der Liga) */
export function groupOf(s: Pick<Season, 'teams' | 'groups' | 'user'>, team = s.user): string[] {
  return s.groups?.find(g => g.teams.includes(team))?.teams ?? teamsOf(s);
}
/** Alle Tabellen der Liga (eine je Staffel) */
export function tables(s: Season): { name: string; rows: TableRow[] }[] {
  return s.groups ? s.groups.map(g => ({ name: g.name, rows: table(s, g.teams) })) : [{ name: '', rows: table(s) }];
}

/** Tabelle; bei Staffeln die Staffel des eigenen Vereins (oder die übergebenen Vereine) */
export function table(s: Season, only?: string[]): TableRow[] {
  const ids = only ?? groupOf(s);
  const rows = new Map<string, TableRow>(ids.map(id => [id, { team: id, played: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0, diff: 0, tf: 0, ta: 0, bonus: 0, points: 0 }]));
  for (const f of s.fixtures) {
    if (f.stage !== 'league' || !f.result || !rows.has(f.home)) continue;
    const r = f.result;
    for (const [id, own, opp, ot, pt] of [[f.home, r.h, r.a, r.th, r.ta], [f.away, r.a, r.h, r.ta, r.th]] as const) {
      const row = rows.get(id)!, mp = matchPoints(own, opp, ot, pt);
      row.played++; row.pf += own; row.pa += opp; row.tf += ot; row.ta += pt;
      if (own > opp) row.won++; else if (own === opp) row.drawn++; else row.lost++;
      row.bonus += mp.bonus; row.points += mp.points;
    }
  }
  const out = [...rows.values()].map(r => ({ ...r, diff: r.pf - r.pa }));
  return out.sort((a, b) => b.points - a.points || b.diff - a.diff || b.tf - a.tf || a.team.localeCompare(b.team));
}

/** Tabellenzonen wie in der Top 14: die beiden letzten Plätze Relegation und Abstieg */
export function zone(pos: number, size = 14, format?: LeagueFormat): { label: string; cls: string } | null {
  if (format === 'final') {
    if (pos <= 2) return { label: 'Finale', cls: 'semi' };
    if (pos === size - 1) return { label: 'Relegation', cls: 'releg' };
    if (pos === size) return { label: 'Abstieg', cls: 'down' };
    return null;
  }
  if (format === 'groups') {
    if (pos <= 2) return { label: 'Aufstiegs-Halbfinale', cls: 'semi' };
    if (pos === size) return { label: 'Abstieg', cls: 'down' };
    return null;
  }
  if (pos <= 2) return { label: 'Halbfinale', cls: 'semi' };
  if (pos <= 6) return { label: 'Barrage', cls: 'barrage' };
  if (pos === size - 1) return { label: 'Relegation', cls: 'releg' };
  if (pos === size) return { label: 'Abstieg', cls: 'down' };
  return null;
}

/** Letzte Ergebnisse eines Teams, neueste zuletzt: S (Sieg), U (Unentschieden), N (Niederlage) */
export function formOf(s: Season, team: string, n = 5): { r: 'S' | 'U' | 'N'; f: Fixture }[] {
  return s.fixtures.filter(f => f.result && !f.friendly && (f.home === team || f.away === team)).sort((a, b) => a.date.localeCompare(b.date)).slice(-n).map(f => {
    const w = winner(f);
    return { r: w === null ? 'U' : w === team ? 'S' : 'N', f };
  });
}

/* ---------- Tagesablauf ---------- */

/** Wahrscheinlichkeit pro Tag, dass einem eigenen Spieler etwas Besonderes passiert */
export const EVENT_CHANCE = 0.09;

export interface DayResult { season: Season; club: Club; events: SeasonEvent[]; pause: boolean }

/**
 * Nächster Tag: Ereignisse wirken lassen, montags trainieren, an Spieltagen die anderen Spiele simulieren.
 * Hat der eigene Verein heute noch ein offenes Spiel, geht es erst danach weiter (RuleError).
 */
export function advanceDay(season: Season, club0: Club): DayResult {
  if (season.champion) throw new RuleError('Die Saison ist beendet.');
  if (dueFixture(season)) throw new RuleError('Heute ist Spieltag: Erst das Spiel bestreiten oder simulieren.');
  if (club0.mgr?.job?.fired) throw new RuleError('Du bist entlassen. Wähle im Reiter „Karriere“ einen neuen Verein.');
  const s: Season = structuredClone(season);
  let club = club0;
  if (club.fin) syncMoves(club.fin);
  const r = new Rng(s.rng), first = s.nextId;
  s.date = addDays(s.date, 1);
  s.mods = s.mods.filter(m => m.until >= s.date);
  // Training nach dem Wochenplan (nur an Tagen mit eingeplanten Einheiten), sonntags Wochenabschluss
  const dow = weekday(s.date), plan = dayPlanText(club, dow);
  const fitBefore = new Set(club.squad.players.filter(p => !club.dev[p.id]?.injury).map(p => p.id));
  // Jahresplan: Trainingslager (Reisetage ohne Training, im Lager höherer Faktor) und Vereinsereignisse
  const pd = planDay(s, club, r);
  club = pd.club;
  for (const e of pd.events) push(s, e);
  club = trainDay(club, dow, pd.train);
  if (plan && !pd.train.skip) push(s, { date: s.date, kind: 'training', title: 'Training', text: plan[0].toUpperCase() + plan.slice(1) + (pd.train.factor ? ` (Trainingslager, Faktor ${String(pd.train.factor).replace('.', ',')}).` : '.'), pause: false });
  for (const p of club.squad.players) {
    const d = club.dev[p.id];
    if (fitBefore.has(p.id) && d.injury) push(s, { date: s.date, kind: 'player', title: 'Verletzung im Training', text: `${p.name} hat sich im Training verletzt: ${d.injury.what}, ${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'} Pause.`, pause: true, players: [p.id] });
  }
  if (dow === 6) {
    club = endWeek(club);
    push(s, { date: s.date, kind: 'training', title: club.report?.title ?? 'Trainingswoche', text: club.report?.team.length ? club.report.team.join(' · ') : 'Wochenbericht im Training.', pause: false });
  }
  if (dow === 6) {
    const sp = specialWeek(club, s);
    club = sp.club;
    for (const e of sp.events) push(s, e);
    club = youthWeek(club);
    const sw = scoutWeek(club, s);
    club = sw.club;
    if (sw.text) push(s, { date: s.date, kind: 'info', title: 'Scoutbericht', text: sw.text, pause: false });
    club = planWeek(club, s);
    const mo = moraleWeek(club, s);
    club = mo.club;
    for (const e of mo.events) push(s, e);
  }
  // Besonderes Ereignis bei einem eigenen Spieler
  if (r.next() < EVENT_CHANCE) club = playerEvent(s, club, r);
  // Transfermarkt: Angebote, Leihen, Vorverträge, Wechsel unter anderen Vereinen
  const mk = marketDay(s, club, r);
  club = mk.club;
  if (club.fin?.sponsors) club = { ...club, fin: sponsorDay(club.fin, s) };
  // Stadion: Baustelle fertig; sonntags Fanartikel-Verkauf der Woche
  if (club.fin?.stadium?.build) {
    const sd = stadiumDay(club.fin, s);
    if (sd.text) { club = { ...club, fin: sd.fin }; push(s, { date: s.date, kind: 'info', title: 'Stadionausbau fertig', text: sd.text, pause: true }); }
  }
  if (dow === 6 && club.fin) {
    const homeGame = s.fixtures.some(f => f.home === s.user && f.date > addDays(s.date, -7) && f.date <= s.date);
    club = { ...club, fin: merchWeek(club.fin, s, popularityOf(club, s), homeGame, r) };
  }
  for (const e of mk.events) push(s, e);
  // Manager: Lehrgang, Erfahrung, Gehalt (Monatserster); Präsidium (sonntags)
  if (club.mgr) {
    const md = mgrDay(club.mgr, s, !!plan);
    let fin = club.fin;
    if (md.pay && fin) fin = { ...fin, balance: Math.round((fin.balance - md.pay) * 10) / 10, ledger: [{ date: s.date, text: 'Gehalt des Managers', amount: -md.pay }, ...fin.ledger].slice(0, 80) };
    // Siegprämien aus den Spielerverträgen
    const winPay = fin && md.wins ? Object.values(fin.contracts).reduce((a, ct) => a + (ct.bonus?.win ?? 0), 0) * md.wins : 0;
    if (winPay && fin) fin = { ...fin, balance: Math.round((fin.balance - winPay) * 10) / 10, ledger: [{ date: s.date, text: 'Siegprämien der Spieler', amount: -winPay }, ...fin.ledger].slice(0, 80) };
    let mgr = md.mgr;
    // Öffentlichkeitsarbeit: Popularität des Vereins (sonntags)
    if (dow === 6) {
      // Medienklima: wohlwollende Presse hebt die Popularität, kritische drückt sie; das Klima beruhigt sich langsam
      const md = mediaOf(club), climate = md.climate;
      club = { ...club, popularity: Math.max(1, Math.min(100, popularityOf(club, s) + mgrEffects(mgr).media + (climate - 50) / 25)), media: { ...md, climate: Math.round((50 + (climate - 50) * 0.9) * 10) / 10 } };
    }
    if (mgr.job && mgr.job.startBalance === undefined && fin) mgr = { ...mgr, job: { ...mgr.job, startBalance: fin.balance } };
    club = { ...club, mgr, fin };
    for (const l of md.lines) push(s, { date: s.date, kind: 'info', title: l.title, text: l.text, pause: l.pause });
    const bw = boardWeek(s, club, s.seed ^ s.nextId);
    club = bw.club;
    for (const l of bw.lines) push(s, { date: s.date, kind: 'info', title: l.title, text: l.text, pause: l.pause });
  }
  // Internationale Wettbewerbe des Tages
  runIntl(s, club, r);
  // Pressespiegel zum Wochenende (sonntags): Spielberichte, Interviews, Stimmen aus der Mannschaft
  if (dow === 6) {
    const pr = pressReview(s, club);
    if (pr) { club = pr.club; push(s, { date: s.date, kind: 'info', title: pr.title, text: pr.paper.headline, pause: true, paper: pr.paper }); }
  }
  // Spiele des Tages: Ohne eigene Beteiligung sofort simulieren, sonst nach dem eigenen Spiel
  const today = s.fixtures.filter(f => f.date === s.date && !f.result);
  const own = today.find(f => isUserFixture(s, f));
  if (own) {
    const opp = teamById(own.home === s.user ? own.away : own.home);
    push(s, { date: s.date, kind: 'match', title: `${fixtureLabel(own)}: ${own.home === s.user ? 'Heimspiel' : 'Auswärtsspiel'}`, text: `Heute geht es ${own.home === s.user ? 'zu Hause' : `in ${opp.city}`} gegen ${opp.name}.`, pause: true, fixture: own.id });
  } else if (today.length) {
    for (const f of today) simulate(s, f, club, r);
    resultsEvent(s, today);
    progress(s, club, r);
  }
  s.rng = r.state;
  const events = s.events.filter(e => e.id >= first);
  return { season: s, club, events, pause: events.some(e => e.pause) };
}

function resultsEvent(s: Season, fs: Fixture[]): void {
  const st = fs[0].stage;
  const line = (f: Fixture) => `${teamById(f.home).short} ${f.result!.h}:${f.result!.a} ${teamById(f.away).short}${f.result!.decided ? ` (${f.result!.decided})` : ''}`;
  push(s, { date: s.date, kind: 'results', title: `Ergebnisse ${STAGE_LABEL[st]}${st === 'league' ? ` ${fs[0].round}` : ''}`, text: fs.map(line).join(' · '), pause: false });
}

function playerEvent(s: Season, club0: Club, r: Rng): Club {
  const club: Club = structuredClone(club0);
  const fit = club.squad.players.filter(p => !club.dev[p.id]?.injury);
  if (!fit.length) return club0;
  const p = fit[Math.floor(r.next() * fit.length)];
  // Logik: Das Ereignis muss zum Spieler passen (Stärke, Form, Alter, Spielklasse, Herkunft, Rolle)
  const tier = s.league?.tier ?? 1, country = s.league?.country ?? 'fr';
  const ctx = (q: typeof p): EventCtx => ({
    ovr: overall({ ...q, rt: club.rt[q.id] ?? q.rt }), form: q.form, age: club.dev[q.id]?.age ?? 25, tier,
    starter: roleOf(club, q) === 'starter', foreign: !!q.nat && q.nat !== country, dis: club.rt[q.id]?.dis ?? 50, morale: club.dev[q.id]?.morale ?? 60,
  });
  const me = ctx(p);
  const partners = (e: PlayerEventDef) => fit.filter(x => x !== p && (!e.other || e.other(ctx(x))));
  const ev = rollPlayerEvent(r, e => (!e.who || e.who(me)) && (!e.pair || partners(e).length > 0));
  const pool = ev.def.pair ? partners(ev.def) : [];
  const other = ev.def.pair ? pool[Math.floor(r.next() * pool.length)] : undefined;
  const who = [p, ...(other ? [other] : [])];
  for (const q of who) {
    const d = club.dev[q.id];
    if (ev.outWeeks) d.injury = { what: ev.def.title, weeks: ev.outWeeks };
    if (ev.fresh) d.fresh = clamp(d.fresh + ev.fresh, 0, 100);
    if (ev.morale || ev.focus) s.mods.push({ player: q.id, until: addDays(s.date, ev.days - 1), morale: ev.morale, focus: ev.focus, label: ev.def.title });
  }
  const effect = effectText(ev);
  push(s, { date: s.date, kind: 'player', title: ev.def.title, text: ev.text.replace(/\{name\}/g, p.name).replace(/\{other\}/g, other?.name ?? ''), pause: true, players: who.map(q => q.id), effect });
  return club;
}

/** Wirkung der aktiven Ereignisse je eigenem Spieler (für das Spiel) */
export function activeMods(s: Season): Record<string, { morale: number; focus: number }> {
  const out: Record<string, { morale: number; focus: number }> = {};
  for (const m of s.mods) {
    if (m.until < s.date) continue;
    const v = out[m.player] ?? { morale: 0, focus: 0 };
    out[m.player] = { morale: v.morale + m.morale, focus: v.focus + m.focus };
  }
  return out;
}

/**
 * Ergebnis des eigenen Spiels eintragen (aus der Engine oder simuliert), danach die übrigen Spiele des Tages simulieren.
 * res: aus Sicht der Ansetzung (h = Heimteam der Ansetzung). tries: eigene Versuche je Kader-ID, points: eigene Punkte je Kader-ID.
 */
export function recordUserResult(season: Season, club: Club, fixtureId: string, res: Omit<Result, 'sim'> & { sim?: boolean }, own?: { tries: Record<string, number>; points: Record<string, number> }): Season {
  const s: Season = structuredClone(season);
  const f = s.fixtures.find(x => x.id === fixtureId);
  if (!f || f.result) throw new RuleError('Dieses Spiel ist schon gespielt.');
  const r = new Rng(s.rng);
  f.result = { ...res, sim: !!res.sim };
  if (f.stage !== 'league' && (f.stage !== 'cup' || f.ko)) decideKo(f.result);
  const opp = f.home === s.user ? f.away : f.home, home = f.home === s.user;
  const before = Object.fromEntries(Object.entries(s.scorers).filter(([k]) => k.startsWith(s.user + ':')).map(([k, v]) => [k, { ...v }]));
  if (own) {
    for (const [sid, t] of Object.entries(own.tries)) addScore(s, s.user, sid, t, 0);
    for (const [sid, p] of Object.entries(own.points)) addScore(s, s.user, sid, 0, p);
  } else creditScorers(s, r, s.user, club.squad, injuredOf(club), home ? f.result.th : f.result.ta, home ? f.result.h : f.result.a);
  creditScorers(s, r, opp, opponentSquad(opp), new Set(), home ? f.result.ta : f.result.th, home ? f.result.a : f.result.h);
  f.report = {};
  for (const [k, v] of Object.entries(s.scorers)) {
    if (!k.startsWith(s.user + ':')) continue;
    const b = before[k] ?? { tries: 0, points: 0 }, t = v.tries - b.tries, pt = v.points - b.points;
    if (t || pt) f.report[k.slice(s.user.length + 1)] = { tries: t, points: pt };
  }
  const w = winner(f), my = home ? f.result.h : f.result.a, their = home ? f.result.a : f.result.h;
  push(s, { date: s.date, kind: 'info', title: w === s.user ? 'Sieg!' : w === null ? 'Unentschieden' : 'Niederlage', text: `${teamById(f.home).name} ${f.result.h}:${f.result.a} ${teamById(f.away).name}${f.result.decided ? ` (${f.result.decided})` : ''}. ${f.stage === 'league' ? `Ausbeute: ${matchPoints(my, their, home ? f.result.th : f.result.ta, home ? f.result.ta : f.result.th).points} Tabellenpunkte.` : ''}`, pause: false, fixture: f.id });
  const others = s.fixtures.filter(x => x.date === s.date && !x.result);
  for (const x of others) simulate(s, x, club, r);
  const all = s.fixtures.filter(x => x.date === s.date && x.stage !== 'cup');
  if (all.length) resultsEvent(s, all);
  if (f.stage === 'cup') runIntl(s, club, r);
  progress(s, club, r);
  s.rng = r.state;
  return s;
}

/** Nach der Hauptrunde Play-offs ansetzen, nach dem Finale den Meister küren */
function progress(s: Season, club: Club, r: Rng): void {
  const stageDone = (st: Stage) => { const fs = s.fixtures.filter(f => f.stage === st); return fs.length > 0 && fs.every(f => f.result); };
  const has = (st: Stage) => s.fixtures.some(f => f.stage === st);
  const lastDate = () => s.fixtures.reduce((a, f) => (f.date > a ? f.date : a), s.date);
  const next = (weeks = 1) => { let d = addDays(lastDate(), 7 * weeks); while (weekday(d) !== 5) d = addDays(d, 1); return d; };
  const lr = s.fixtures.reduce((a, f) => (f.stage === 'league' && f.round > a ? f.round : a), 0);
  if (s.format === 'final') {
    if (stageDone('league') && !has('final')) {
      const t = table(s).map(x => x.team), d = next(2);
      s.fixtures.push({ id: 'f1', round: lr + 1, date: d, home: t[0], away: t[1], stage: 'final' });
      push(s, { date: s.date, kind: 'stage', title: 'Hauptrunde beendet', pause: true,
        text: `Finale um die Meisterschaft: ${teamById(t[0]).name} gegen ${teamById(t[1]).name}. ${teamById(t[t.length - 1]).name} steigt ab, ${teamById(t[t.length - 2]).name} muss in die Relegation gegen den Sieger des Aufstiegsfinales der 2. Liga.` });
      relegated(s, [t[t.length - 1]]);
    } else if (stageDone('final') && !s.champion) {
      s.champion = winner(s.fixtures.find(f => f.id === 'f1')!)!;
      push(s, { date: s.date, kind: 'stage', title: 'Meister!', pause: true, ...(s.champion === s.user ? { mood: 'title' as const } : {}), text: `${teamById(s.champion).name} ist Deutscher Meister der Saison ${s.label}.${s.champion === s.user ? ' Glückwunsch, das ist dein Titel!' : ''}` });
    }
    return;
  }
  if (s.format === 'groups' && s.groups && s.groups.length >= 2) {
    if (stageDone('league') && !has('semi')) {
      const [a, b] = s.groups.map(g => table(s, g.teams).map(x => x.team)), d = next(2);
      s.fixtures.push({ id: 's1', round: lr + 1, date: d, home: a[0], away: b[1], stage: 'semi' }, { id: 's2', round: lr + 1, date: d, home: b[0], away: a[1], stage: 'semi' });
      push(s, { date: s.date, kind: 'stage', title: 'Hauptrunde beendet', pause: true,
        text: `Aufstiegs-Halbfinale: ${teamById(a[0]).name} gegen ${teamById(b[1]).name}, ${teamById(b[0]).name} gegen ${teamById(a[1]).name}. Absteiger: ${teamById(a[a.length - 1]).name} und ${teamById(b[b.length - 1]).name}.` });
      relegated(s, [a[a.length - 1], b[b.length - 1]]);
    } else if (stageDone('semi') && !has('final')) {
      const w1 = winner(s.fixtures.find(f => f.id === 's1')!)!, w2 = winner(s.fixtures.find(f => f.id === 's2')!)!, d = next();
      const firsts = s.groups.map(g => table(s, g.teams)[0].team);
      // Heimrecht: ein Staffelsieger vor einem Zweiten, sonst der mit mehr Punkten
      const pts = (id: string) => table(s, groupOf(s, id)).find(r => r.team === id)?.points ?? 0;
      const [h, g] = firsts.includes(w1) && !firsts.includes(w2) ? [w1, w2] : firsts.includes(w2) && !firsts.includes(w1) ? [w2, w1] : pts(w1) >= pts(w2) ? [w1, w2] : [w2, w1];
      s.fixtures.push({ id: 'f1', round: lr + 2, date: d, home: h, away: g, stage: 'final' });
      push(s, { date: s.date, kind: 'stage', title: 'Aufstiegsfinale', pause: false, text: `${teamById(h).name} gegen ${teamById(g).name}. Der Sieger spielt die Relegation um die 1. Liga.` });
    } else if (stageDone('final') && !s.champion) {
      s.champion = winner(s.fixtures.find(f => f.id === 'f1')!)!;
      push(s, { date: s.date, kind: 'stage', title: 'Aufstiegsfinale gewonnen', pause: true, ...(s.champion === s.user ? { mood: 'promotion' as const } : {}), text: `${teamById(s.champion).name} gewinnt das Aufstiegsfinale der Saison ${s.label} und darf in die Relegation um die 1. Liga.${s.champion === s.user ? ' Glückwunsch!' : ''}` });
    }
    return;
  }
  if (stageDone('league') && !has('barrage')) {
    const t = table(s).map(x => x.team), d = next(2);
    s.fixtures.push({ id: 'b1', round: 27, date: d, home: t[2], away: t[5], stage: 'barrage' }, { id: 'b2', round: 27, date: d, home: t[3], away: t[4], stage: 'barrage' });
    push(s, { date: s.date, kind: 'stage', title: 'Hauptrunde beendet', pause: true,
      text: `Halbfinale direkt: ${teamById(t[0]).name} und ${teamById(t[1]).name}. Barrage: ${teamById(t[2]).short} gegen ${teamById(t[5]).short}, ${teamById(t[3]).short} gegen ${teamById(t[4]).short}. ${teamById(t[t.length - 1]).name} steigt ab, ${teamById(t[t.length - 2]).name} muss in die Relegation.` });
    relegated(s, [t[t.length - 1]]);
  } else if (stageDone('barrage') && !has('semi')) {
    const t = table(s).map(x => x.team), d = next();
    const w1 = winner(s.fixtures.find(f => f.id === 'b1')!)!, w2 = winner(s.fixtures.find(f => f.id === 'b2')!)!;
    s.fixtures.push({ id: 's1', round: 28, date: d, home: t[0], away: w2, stage: 'semi' }, { id: 's2', round: 28, date: d, home: t[1], away: w1, stage: 'semi' });
    push(s, { date: s.date, kind: 'stage', title: 'Halbfinale angesetzt', pause: false, text: `${teamById(t[0]).name} gegen ${teamById(w2).name}, ${teamById(t[1]).name} gegen ${teamById(w1).name}.` });
  } else if (stageDone('semi') && !has('final')) {
    const t = table(s).map(x => x.team), d = next();
    const a = winner(s.fixtures.find(f => f.id === 's1')!)!, b = winner(s.fixtures.find(f => f.id === 's2')!)!;
    // Finale auf neutralem Platz: Heimrecht hat formal das besser platzierte Team
    const [h, g] = t.indexOf(a) < t.indexOf(b) ? [a, b] : [b, a];
    s.fixtures.push({ id: 'f1', round: 29, date: d, home: h, away: g, stage: 'final' });
    push(s, { date: s.date, kind: 'stage', title: 'Finale', pause: false, text: `${teamById(h).name} gegen ${teamById(g).name}.` });
  } else if (stageDone('final') && !s.champion) {
    s.champion = winner(s.fixtures.find(f => f.id === 'f1')!)!;
    push(s, { date: s.date, kind: 'stage', title: 'Meister!', pause: true, ...(s.champion === s.user ? { mood: 'title' as const } : {}), text: `${teamById(s.champion).name} ist Meister der Saison ${s.label}.${s.champion === s.user ? ' Glückwunsch, das ist dein Titel!' : ''}` });
  }
  void club; void r;
}

/* ---------- Spielvorschau ---------- */

export interface Watch { name: string; pos: string; why: string; note?: string }

export interface TeamPreview {
  id: string;
  name: string;
  short: string;
  color: string;
  pos: number;
  row: TableRow;
  form: ('S' | 'U' | 'N')[];
  /** Durchschnitt je Spiel */
  pf: number; pa: number; tf: number;
  strength: Strength;
  watch: Watch[];
  injured: number;
}

export interface MatchPreview {
  fixture: Fixture;
  home: TeamPreview;
  away: TeamPreview;
  venue: { stadium: string; city: string; capacity: number };
  /** Bisherige Duelle in dieser Saison */
  h2h: Fixture[];
  /** Prognose in Prozent */
  odds: { home: number; draw: number; away: number };
  /** Kurze Fakten zum Spiel */
  facts: string[];
}

/** Vorschau eines Vereins: Tabelle, Form, Stärke, Players to watch (auch für die Vereinsübersicht) */
export function teamPreview(s: Season, club: Club, id: string, seed = 'info'): TeamPreview {
  const tbl = table(s), f = { id: seed };
  const t = teamById(id), pos = tbl.findIndex(x => x.team === id) + 1, row: TableRow = tbl[pos - 1] ?? { team: id, played: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0, diff: 0, tf: 0, ta: 0, bonus: 0, points: 0 };
  const user = id === s.user, squad = user ? club.squad : opponentSquad(id);
  const n = Math.max(1, row.played);
  const ratingOf = user ? clubOverall(club) : overall;
  const out = user ? injuredOf(club) : new Set<string>();
  const sc = (p: SquadPlayer) => s.scorers[`${id}:${p.id}`] ?? { tries: 0, points: 0 };
  const avail = squad.players.filter(p => !out.has(p.id));
  const watch: Watch[] = [];
  const used = new Set<string>();
  const ranked = [...avail].sort((a, b) => ratingOf(b) - ratingOf(a));
  const info = (p: SquadPlayer): WatchInfo => ({ rt: user ? club.rt[p.id] : p.rt, age: user ? club.dev[p.id]?.age : p.age, rank: ranked.indexOf(p) + 1, overall: ratingOf(p), tries: sc(p).tries, points: sc(p).points, seed: f.id });
  const add = (p: SquadPlayer | undefined, reason: 'tries' | 'kick' | 'best') => {
    if (!p || used.has(p.id)) return;
    used.add(p.id);
    watch.push({ name: p.name, pos: posLabel(p), why: watchText(p, info(p), reason), note: `Stärke ${user ? ratingOf(p) : estText(playerEstimate(club, s, id, p).overall)} · Form ${p.form}` });
  };
  const tries = [...avail].sort((a, b) => sc(b).tries - sc(a).tries)[0];
  if (tries && sc(tries).tries) add(tries, 'tries');
  const kick = [...avail].sort((a, b) => sc(b).points - sc(b).tries * 5 - (sc(a).points - sc(a).tries * 5))[0];
  if (kick && sc(kick).points - sc(kick).tries * 5 > 0) add(kick, 'kick');
  // Die Besten im Kader, je Position nur einer (aus verschiedenen Mannschaftsteilen)
  const seenPos = new Set<number>();
  for (const p of ranked) {
    if (watch.length >= 3) break;
    if (seenPos.has(p.natural)) continue;
    seenPos.add(p.natural);
    add(p, 'best');
  }
  if (user) for (const m of s.mods) { const p = squad.players.find(x => x.id === m.player); if (p) watch.push({ name: p.name, pos: posLabel(p), why: m.label, note: [m.morale ? `Moral ${m.morale > 0 ? '+' : '−'}${Math.abs(m.morale)}` : '', m.focus ? `Konzentration −${Math.abs(m.focus)}` : ''].filter(Boolean).join(', ') }); }
  return {
    id, name: t.name, short: t.short, color: t.color, pos, row, form: formOf(s, id).map(x => x.r),
    pf: Math.round(row.pf / n), pa: Math.round(row.pa / n), tf: Math.round((row.tf / n) * 10) / 10,
    strength: teamStrength(id, club, s), watch, injured: out.size,
  };

}

export function matchPreview(s: Season, club: Club, fixtureId: string): MatchPreview {
  const f = s.fixtures.find(x => x.id === fixtureId);
  if (!f) throw new RuleError('Unbekanntes Spiel.');
  const team = (id: string): TeamPreview => teamPreview(s, club, id, f.id);
  const home = team(f.home), away = team(f.away);
  const d = home.strength.overall - away.strength.overall + HOME_EDGE;
  const pHome = 1 / (1 + Math.exp(-d / 4)), draw = 0.04;
  const odds = { home: Math.round(pHome * (1 - draw) * 100), draw: Math.round(draw * 100), away: 0 };
  odds.away = 100 - odds.home - odds.draw;
  const h2h = s.fixtures.filter(x => x.result && x.id !== f.id && ((x.home === f.home && x.away === f.away) || (x.home === f.away && x.away === f.home)));
  const t = teamById(f.home);
  const facts: string[] = [];
  const streak = (id: string) => { const fm = formOf(s, id, 10).map(x => x.r).reverse(); let k = 0; while (k < fm.length && fm[k] === fm[0]) k++; return { r: fm[0], k }; };
  for (const p of [home, away]) {
    const st = streak(p.id);
    if (st.r && st.k >= 3) facts.push(`${p.name} ist seit ${st.k} Spielen ${st.r === 'S' ? 'ungeschlagen und hat alle gewonnen' : st.r === 'N' ? 'ohne Sieg' : 'remis'}.`);
  }
  if (home.row.played) facts.push(`${home.name} holt zu Hause im Schnitt ${homeAvg(s, f.home)} Punkte pro Spiel.`);
  if (home.tf && away.tf) facts.push(`Versuche pro Spiel: ${home.short} ${home.tf.toString().replace('.', ',')}, ${away.short} ${away.tf.toString().replace('.', ',')}.`);
  if (home.row.played) {
    const gap = Math.abs(home.row.points - away.row.points);
    facts.push(`Tabellenplatz ${home.pos} gegen Platz ${away.pos}, ${gap ? `${gap} Punkt${gap === 1 ? '' : 'e'} Abstand` : 'beide punktgleich'}.`);
  }
  const st = home.strength.forwards - away.strength.forwards;
  if (Math.abs(st) >= 3) facts.push(`Im Sturm ist ${st > 0 ? home.name : away.name} klar stärker (${Math.abs(st)} Punkte Vorsprung in der Bewertung).`);
  return { fixture: f, home, away, venue: { stadium: f.stage === 'final' ? 'Nationalstadion' : t.stadium, city: f.stage === 'final' ? 'Hauptstadt' : t.city, capacity: f.stage === 'final' ? 80000 : t.capacity }, h2h, odds, facts };
}

function homeAvg(s: Season, id: string): number {
  const fs = s.fixtures.filter(f => f.result && f.home === id && f.stage === 'league');
  return fs.length ? Math.round(fs.reduce((a, f) => a + f.result!.h, 0) / fs.length) : 0;
}

const POS_SHORT = ['Pfeiler', 'Hakler', 'Pfeiler', 'Zweite Reihe', 'Zweite Reihe', 'Flanker', 'Flanker', 'Nummer 8', 'Gedrängehalb', 'Verbinder', 'Flügel', 'Innencenter', 'Außencenter', 'Flügel', 'Schlussmann'];
export const posLabel = (p: { natural: number }): string => POS_SHORT[p.natural - 1];

/* ---------- Ligaspiel in der Engine ---------- */

/** Matchteam des Gegners (Ligateam mit bester Aufstellung, sonst das Beispielteam für Freundschaftsspiele) */
export function opponentTeam(opp?: unknown, user: unknown = USER_TEAM, roster?: unknown): TeamInfo {
  if (isTeam(opp) && opp !== user) {
    // Kader mit Wechseln vom Client (Server kennt die Wechsel des Spielstands nicht), geprüft
    const ps = sanitizeRoster(roster, 'g');
    if (ps) { const sq: Squad = { team: 'g', name: teamById(opp).name, players: ps }; return lineupToTeam(sq, autoLineup(sq)); }
    return lineupToTeam(opponentSquad(opp), autoLineup(opponentSquad(opp)));
  }
  return lineupToTeam(SAMPLE_SQUADS.g);
}

/**
 * Zuschauer eines Ligaspiels: Stadion des Heimteams, 85 % Heimfans und 7 % Gästefans.
 * Finale auf neutralem Platz mit 80.000 Plätzen und je 45 % Fans.
 */
export function leagueCrowd(opp: unknown, away: unknown, final: unknown, user: unknown = USER_TEAM, venue?: unknown): Crowd | undefined {
  if (!isTeam(opp)) return undefined;
  const me = isTeam(user) ? user : USER_TEAM;
  if (final) return { capacity: 80000, home: away ? 'g' : 'h', fans: { h: 36000, g: 36000 } };
  // Eigenes Stadion (Heimspiel): Plätze und Zuschauer aus Ausbau, Eintrittspreis und Popularität
  const v = !away && venue && typeof venue === 'object' ? venue as { capacity?: unknown; fans?: unknown; look?: unknown } : null;
  if (v && Number.isFinite(v.capacity) && Number.isFinite(v.fans)) {
    const cap = Math.round(Math.min(120000, Math.max(100, Number(v.capacity)))), n = Math.round(Math.min(cap, Math.max(0, Number(v.fans))));
    const lk = v.look && typeof v.look === 'object' ? v.look as Record<string, unknown> : {};
    const look = { lights: Math.min(2, Math.max(0, Number(lk.lights) || 0)), scoreboard: Math.min(2, Math.max(0, Number(lk.scoreboard) || 0)), roof: Math.min(2, Math.max(0, Number(lk.roof) || 0)) };
    return { capacity: cap, home: 'h', fans: { h: Math.round(n * 0.92), g: n - Math.round(n * 0.92) }, look };
  }
  const venueT = teamById(away ? opp : me), cap = venueT.capacity;
  const homeFans = Math.round(cap * 0.85), awayFans = Math.round(cap * 0.07);
  return away ? { capacity: cap, home: 'g', fans: { h: awayFans, g: homeFans } } : { capacity: cap, home: 'h', fans: { h: homeFans, g: awayFans } };
}

/**
 * Trikots eines Ligaspiels: beide Teams in ihrer Vereinsfarbe (wie in der Tabelle).
 * Sind die Farben zu ähnlich, spielt die Gastmannschaft der Ansetzung im weißen Ausweichtrikot.
 */
export function leagueKits(opp: unknown, away: unknown, user: unknown = USER_TEAM): { h: Kit; g: Kit } | undefined {
  const uid = isTeam(user) ? user : USER_TEAM;
  if (!isTeam(opp) || opp === uid) return undefined;
  const me = teamById(uid), op = teamById(opp);
  return matchKits(kitFor(me.color, me.kit), kitFor(op.color, op.kit), away ? 'h' : 'g');
}

/** Versuche und Punkte der eigenen Spieler aus einem Engine-Spiel (nach Kader-ID) */
export function matchScorers(m: MatchState, team: TeamId = 'h'): { tries: Record<string, number>; points: Record<string, number> } {
  const sidOf = new Map<string, string>();
  for (const p of [...m.players, ...(m.bench?.[team] ?? [])]) if (p.team === team && p.sid) sidOf.set(p.id, p.sid);
  const tries: Record<string, number> = {}, points: Record<string, number> = {};
  for (const [id, st] of Object.entries(m.stats?.players ?? {})) {
    const sid = sidOf.get(id);
    if (!sid) continue;
    if (st.tries) tries[sid] = (tries[sid] ?? 0) + st.tries;
    const kick = (st.points ?? 0) - (st.tries ?? 0) * 5;
    if (kick > 0) points[sid] = (points[sid] ?? 0) + kick;
  }
  return { tries, points };
}

/** Ergebnis eines Engine-Spiels aus Sicht der Ansetzung (der Manager spielt in der Engine immer als „h“) */
export function fixtureResult(f: Fixture, user: string, m: MatchState): Omit<Result, 'sim'> {
  const home = f.home === user;
  const st = m.stats;
  return home
    ? { h: m.score.h, a: m.score.g, th: st?.h.tries ?? 0, ta: st?.g.tries ?? 0 }
    : { h: m.score.g, a: m.score.h, th: st?.g.tries ?? 0, ta: st?.h.tries ?? 0 };
}
