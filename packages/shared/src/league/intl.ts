/**
 * Internationale Wettbewerbe einer Saison: Vereinspokale (Europapokal, Euro-Challenge, Super Rugby) und
 * Länderturniere (Six Nations, Rugby-Europameisterschaft, alle vier Jahre die Weltmeisterschaft).
 * Vereinspokale: Gruppen zu sechs, vier Gruppenspiele an den spielfreien Wochenenden der Liga im Dezember und Januar,
 * dann Viertelfinale, Halbfinale und Finale. Spielt der eigene Verein mit, stehen seine Spiele als Ansetzungen
 * (stage „cup“) im Spielplan und werden wie Ligaspiele bestritten; alle anderen Spiele werden kurz simuliert.
 */
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import { CUPS, NATIONAL_TEAMS, countryOfTeam, eraStrength, nationLabel, type CupId, type NationCup, type Title } from './history.ts';
import { COUNTRIES, type CountryId } from './world.ts';
import { importedClub, teamById, tierTeamIds } from './teams.ts';

export type CompId = CupId | NationCup;
export interface IMatch { id: string; date: string; home: string; away: string; round: string; group?: number; ko?: boolean; h?: number; a?: number; th?: number; ta?: number; decided?: string }
export interface CompRun {
  id: CompId;
  kind: 'club' | 'nation';
  name: string;
  year: number;
  groups: string[][];
  matches: IMatch[];
  /** Termine der Runden (Gruppenspieltage, dann K.-o.-Runden) */
  dates: string[];
  /** K.-o.-Runden nach den Gruppen (Namen in Reihenfolge) */
  ko: string[];
  /** Wie viele je Gruppe weiterkommen; dazu ggf. die besten Dritten */
  advance: number;
  bestThirds?: number;
  winner?: string;
  runnerUp?: string;
  score?: string;
  note?: string;
  /** Tage, deren Ergebnisse schon gemeldet wurden */
  shown?: string[];
}

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const firstSat = (y: number, m: number) => { let d = `${y}-${String(m).padStart(2, '0')}-01`; while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 6) d = addDays(d, 1); return d; };

/** Startplätze je Land im Europapokal und in der Euro-Challenge (Pazifik: alle Erstligisten bis 12) */
const QUOTA: Record<CupId, Partial<Record<CountryId, number>>> = {
  euro: { fr: 6, en: 6, ie: 4, wa: 3, sc: 3, it: 2 },
  challenge: { fr: 4, en: 4, ie: 3, wa: 4, sc: 3, it: 3, ge: 3 },
  pacific: { nz: 5, au: 4, fj: 1, jp: 2 },
};

/**
 * Teilnehmer: je Land die besten nach der Rangfolge (eigene Liga: Abschlusstabelle der Vorsaison, sonst Vereinsstärke).
 * Die Euro-Challenge bekommt die nächsten nach den Europapokal-Startern.
 */
export function entrants(cup: CupId, year: number, own?: { country: CountryId; order: string[] }): string[] {
  const out: string[] = [];
  for (const [c, n] of Object.entries(QUOTA[cup]) as [CountryId, number][]) {
    if (!COUNTRIES.some(x => x.id === c)) continue;
    const ids = own && own.country === c ? own.order : tierTeamIds(c, 1).map(id => ({ id, s: eraStrength(id, c, 1, year) })).sort((a, b) => b.s - a.s).map(x => x.id);
    out.push(...pick(cup, c, ids));
  }
  return out;
}

/** Feste Teilnehmer aus einem Kader-Import (z. B. die echten Super-Rugby-Teams) kommen zuerst, dann nach Rangfolge */
function pick(cup: CupId, c: CountryId, ids: string[]): string[] {
  const fixed = (id: string) => importedClub(id)?.cup;
  const take = (k: CupId, from: string[]) => {
    // Vereine mit festem Pokal: nur in diesem Pokal, dafür immer
    const n = QUOTA[k][c] ?? 0, mine = from.filter(id => fixed(id) === k);
    return [...mine, ...from.filter(id => !fixed(id))].slice(0, Math.max(n, mine.length));
  };
  if (cup !== 'challenge') return take(cup, ids);
  const euro = new Set(take('euro', ids));
  return take('challenge', ids.filter(id => !euro.has(id)));
}

/** Gruppen zu sechs (gesetzt nach Stärke, Schlange) */
function draw(ids: string[], size: number, strength: (id: string) => number, r: Rng): string[][] {
  const sorted = [...ids].sort((a, b) => strength(b) - strength(a) || (r.next() - 0.5));
  const n = Math.ceil(sorted.length / size), groups: string[][] = Array.from({ length: n }, () => []);
  sorted.forEach((id, i) => { const row = Math.floor(i / n), k = i % n; groups[row % 2 ? n - 1 - k : k].push(id); });
  return groups;
}

/** Spieltage innerhalb einer Gruppe (Kreisverfahren), nur die ersten rounds */
function groupRounds(g: string[], rounds: number): [string, string][][] {
  const t = [...g]; if (t.length % 2) t.push('');
  const n = t.length, out: [string, string][][] = [];
  for (let k = 0; k < n - 1 && out.length < rounds; k++) {
    const rd: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a && b) rd.push((k + i) % 2 ? [b, a] : [a, b]); }
    out.push(rd);
    t.splice(1, 0, t.pop()!);
  }
  return out;
}

function build(id: CompId, kind: 'club' | 'nation', name: string, year: number, groups: string[][], rounds: number, dates: string[], ko: string[], advance: number, bestThirds?: number): CompRun {
  const matches: IMatch[] = [];
  groups.forEach((g, gi) => groupRounds(g, rounds).forEach((rd, ri) => rd.forEach(([h, a], k) => matches.push({ id: `${id}-g${gi + 1}-${ri + 1}-${k + 1}`, date: dates[ri], home: h, away: a, round: `${ri + 1}. Gruppenspieltag`, group: gi }))));
  return { id, kind, name, year, groups, matches, dates, ko, advance, ...(bestThirds ? { bestThirds } : {}) };
}

/** Wettbewerbe einer Saison (year = Startjahr, z. B. 2026 für 2026/27) */
export function createIntl(year: number, breaks: string[], own?: { country: CountryId; order: string[] }): CompRun[] {
  const out: CompRun[] = [];
  const cupDates = [...breaks.slice(0, 4), breaks[4], breaks[5], breaks[6] ?? addDays(breaks[5], 21)];
  for (const c of CUPS) {
    const ids = entrants(c.id, year, own);
    if (ids.length < 8) continue;
    const r = new Rng(hash(`draw:${c.id}:${year}`));
    const groups = draw(ids, 6, id => eraStrength(id, countryOfTeam(id), 1, year), r);
    out.push(build(c.id, 'club', c.name, year, groups, 4, cupDates.slice(0, 4), ['Viertelfinale', 'Halbfinale', 'Finale'], groups.length >= 4 ? 2 : 4));
    out[out.length - 1].dates = cupDates;
  }
  // Six Nations: Februar und März
  const f = firstSat(year + 1, 2), six = ['en', 'fr', 'ie', 'it', 'sc', 'wa'];
  const sixDates = [f, addDays(f, 7), addDays(f, 21), addDays(f, 28), addDays(f, 35)];
  out.push(build('six', 'nation', 'Six Nations', year + 1, [six], 5, sixDates, [], 0));
  // Rugby-Europameisterschaft: zwei Gruppen zu vier, Halbfinale, Finale
  const rec = ['ge', 'es', 'pt', 'ro', 'de', 'nl', 'be', 'ch'];
  const rr = new Rng(hash(`rec:${year}`));
  out.push(build('rec', 'nation', 'Rugby-Europameisterschaft', year + 1, draw(rec, 4, id => NATIONAL_TEAMS[id].rating, rr), 3, [f, addDays(f, 7), addDays(f, 14), addDays(f, 28), addDays(f, 35)], ['Halbfinale', 'Finale'], 2));
  // Weltmeisterschaft (2027, 2031 …): 24 Mannschaften, sechs Gruppen zu vier, Achtelfinale bis Finale
  if (year % 4 === 3) {
    const wc = Object.entries(NATIONAL_TEAMS).sort((a, b) => b[1].rating - a[1].rating).slice(0, 24).map(([id]) => id);
    const o = firstSat(year, 10), rw = new Rng(hash(`wc:${year}`));
    const dates = [o, addDays(o, 7), addDays(o, 14), addDays(o, 21), addDays(o, 28), addDays(o, 35), addDays(o, 42)];
    out.push(build('wc', 'nation', 'Weltmeisterschaft', year, draw(wc, 4, id => NATIONAL_TEAMS[id].rating, rw), 3, dates, ['Achtelfinale', 'Viertelfinale', 'Halbfinale', 'Finale'], 2, 4));
  }
  return out;
}

/* ---------- Tabelle einer Gruppe ---------- */

export interface GroupRow { id: string; p: number; w: number; d: number; l: number; pf: number; pa: number; tf: number; pts: number }
export function groupTable(run: CompRun, gi: number): GroupRow[] {
  const rows = new Map(run.groups[gi].map(id => [id, { id, p: 0, w: 0, d: 0, l: 0, pf: 0, pa: 0, tf: 0, pts: 0 }]));
  for (const m of run.matches) {
    if (m.group !== gi || m.h === undefined) continue;
    for (const [id, own, opp, ot, pt] of [[m.home, m.h, m.a!, m.th!, m.ta!], [m.away, m.a!, m.h, m.ta!, m.th!]] as const) {
      const r = rows.get(id)!; r.p++; r.pf += own; r.pa += opp; r.tf += ot;
      if (own > opp) { r.w++; r.pts += 4 + (ot - pt >= 3 ? 1 : 0); } else if (own === opp) { r.d++; r.pts += 2; } else { r.l++; r.pts += opp - own <= 5 ? 1 : 0; }
    }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || (b.pf - b.pa) - (a.pf - a.pa) || b.tf - a.tf || a.id.localeCompare(b.id));
}

export const compTeamName = (run: CompRun, id: string): string => run.kind === 'nation' ? nationLabel(id) : (() => { try { return teamById(id).name; } catch { return id; } })();
export const mWinner = (m: IMatch): string | undefined => m.h === undefined ? undefined : m.h > m.a! ? m.home : m.a! > m.h ? m.away : m.th! !== m.ta! ? (m.th! > m.ta! ? m.home : m.away) : m.home;

/* ---------- Ablauf ---------- */

export type CompStrength = (run: CompRun, id: string) => number;
export type Sim = (h: number, a: number, ko: boolean) => { h: number; a: number; th: number; ta: number; decided?: string };

/**
 * Tag der internationalen Wettbewerbe: Spiele ohne eigenen Verein simulieren, fertige Runden auswerten,
 * neue K.-o.-Runden ansetzen. userResult liefert das Ergebnis eines eigenen Spiels (aus dem Spielplan).
 * Liefert Meldungen (Ergebnisse, Sieger) und neue eigene Ansetzungen.
 */
export function intlDay(runs: CompRun[], date: string, user: string, strength: CompStrength, sim: Sim, userResult: (id: string) => IMatch | undefined, showClub: (run: CompRun) => boolean):
  { lines: { title: string; text: string; pause: boolean; mood?: 'cup' }[]; newUser: IMatch[] } {
  const lines: { title: string; text: string; pause: boolean; mood?: 'cup' }[] = [], newUser: IMatch[] = [];
  for (const run of runs) {
    if (run.winner) continue;
    const today = run.matches.filter(m => m.date === date && m.h === undefined);
    for (const m of today) {
      if (m.home === user || m.away === user) continue;
      Object.assign(m, sim(strength(run, m.home), strength(run, m.away), !!m.ko));
    }
    // Eigene Spiele übernehmen
    for (const m of run.matches) if (m.h === undefined && (m.home === user || m.away === user)) { const u = userResult(m.id); if (u?.h !== undefined) Object.assign(m, { h: u.h, a: u.a, th: u.th, ta: u.ta, decided: u.decided }); }
    const todays = run.matches.filter(m => m.date === date), played = todays.filter(m => m.h !== undefined);
    if (played.length && played.length === todays.length && !run.shown?.includes(date) && (run.kind === 'nation' || showClub(run))) {
      (run.shown ??= []).push(date);
      lines.push({ title: `${run.name}: ${played[0].round}`, pause: false, text: played.map(m => `${compTeamName(run, m.home)} ${m.h}:${m.a} ${compTeamName(run, m.away)}${m.decided ? ` (${m.decided})` : ''}`).join(' · ') });
    }
    if (todays.length && played.length === todays.length) newUser.push(...advance(run, user, lines));
  }
  return { lines, newUser };
}

/** Nächste Runde ansetzen, wenn die aktuelle komplett ist; Sieger küren */
function advance(run: CompRun, user: string, lines: { title: string; text: string; pause: boolean; mood?: 'cup' }[]): IMatch[] {
  if (run.matches.some(m => m.h === undefined)) return [];
  const koDone = run.matches.filter(m => m.ko).map(m => m.round);
  const stage = run.ko.find(k => !koDone.includes(k));
  const groupOnly = run.ko.length === 0;
  if (groupOnly) {
    const t = groupTable(run, 0);
    run.winner = t[0].id; run.runnerUp = t[1].id;
    if (t[0].w === t[0].p) run.note = 'Grand Slam';
    lines.push({ title: `${run.name} ${run.year}: ${compTeamName(run, t[0].id)}`, pause: false, text: `${compTeamName(run, t[0].id)} gewinnt die ${run.name} mit ${t[0].pts} Punkten${run.note ? ', mit Grand Slam' : ''}. Zweiter: ${compTeamName(run, t[1].id)}.` });
    return [];
  }
  const lastKo = run.matches.filter(m => m.ko);
  const lastRound = lastKo.length ? lastKo[lastKo.length - 1].round : null;
  if (!stage) {
    const f = lastKo[lastKo.length - 1], w = mWinner(f)!;
    run.winner = w; run.runnerUp = w === f.home ? f.away : f.home;
    run.score = `${Math.max(f.h!, f.a!)}:${Math.min(f.h!, f.a!)}`;
    lines.push({ title: `${run.name}: ${compTeamName(run, w)} gewinnt`, pause: w === user, ...(w === user ? { mood: 'cup' as const } : {}), text: `Finale: ${compTeamName(run, f.home)} ${f.h}:${f.a} ${compTeamName(run, f.away)}${f.decided ? ` (${f.decided})` : ''}.${w === user ? ' Glückwunsch, der Pokal gehört dir!' : ''}` });
    return [];
  }
  // Teilnehmer der nächsten Runde (gesetzt)
  let seeds: string[];
  if (!lastRound) {
    const tabs = run.groups.map((_, gi) => groupTable(run, gi));
    const firsts: GroupRow[] = [];
    for (let k = 0; k < run.advance; k++) firsts.push(...tabs.map(t => t[k]).sort((a, b) => b.pts - a.pts || (b.pf - b.pa) - (a.pf - a.pa)));
    if (run.bestThirds) firsts.push(...tabs.map(t => t[2]).sort((a, b) => b.pts - a.pts || (b.pf - b.pa) - (a.pf - a.pa)).slice(0, run.bestThirds));
    seeds = firsts.map(r => r.id);
  } else seeds = lastKo.filter(m => m.round === lastRound).map(m => mWinner(m)!);
  const n = seeds.length, date = run.dates[(run.matches.filter(m => !m.ko).reduce((a, m) => Math.max(a, run.dates.indexOf(m.date)), 0)) + 1 + run.ko.indexOf(stage)];
  const out: IMatch[] = [];
  const pairs: [string, string][] = !lastRound ? Array.from({ length: n / 2 }, (_, i) => [seeds[i], seeds[n - 1 - i]]) : Array.from({ length: n / 2 }, (_, i) => [seeds[2 * i], seeds[2 * i + 1]]);
  pairs.forEach(([h, a], i) => { const m: IMatch = { id: `${run.id}-${stage.slice(0, 2).toLowerCase()}-${i + 1}`, date: date ?? addDays(lastKo[lastKo.length - 1]?.date ?? run.dates[run.dates.length - 1], 7), home: h, away: a, round: stage, ko: true }; run.matches.push(m); if (h === user || a === user) out.push(m); });
  if (run.kind === 'nation' || seeds.includes(user)) lines.push({ title: `${run.name}: ${stage}`, pause: seeds.includes(user), text: pairs.map(([h, a]) => `${compTeamName(run, h)} gegen ${compTeamName(run, a)}`).join(' · ') + (seeds.includes(user) ? '. Du bist dabei!' : '') });
  else if (!lastRound && run.groups.flat().includes(user)) lines.push({ title: `${run.name}: Aus in der Gruppenphase`, pause: true, text: `Für die K.-o.-Runde hat es nicht gereicht. Weiter kommen: ${seeds.map(id => compTeamName(run, id)).join(', ')}.` });
  return out;
}

/** Sieger einer Saison als Eintrag der Geschichte */
export const runTitle = (run: CompRun): Title | undefined => run.winner ? { year: run.year, label: run.kind === 'club' ? `${run.year}/${String(run.year + 1).slice(2)}` : String(run.year), winner: run.winner, runnerUp: run.runnerUp ?? '', score: run.score, note: run.note } : undefined;

/** Ist der Verein in diesem Jahr in einem Vereinspokal? */
export const userCups = (runs: CompRun[] | undefined, user: string): CompRun[] => (runs ?? []).filter(r => r.kind === 'club' && r.groups.flat().includes(user));
void ({} as Club);
