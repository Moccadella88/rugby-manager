/**
 * Geschichte der Spielwelt vor (und neben) der eigenen Karriere: Meister aller Ligen, Sieger der internationalen
 * Vereinspokale, Länderturniere (Weltmeisterschaft, Six Nations, Europameisterschaft), Rekordsieger, ewige
 * Try-Scorer je Verein und Direktvergleiche. Vereinswettbewerbe sind erfunden und immer gleich (fester Seed),
 * die Länderturniere bis 2025 folgen den echten Siegern. Was im laufenden Spiel passiert, steht in Club.hist.
 */
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import { COUNTRIES, countryById, type CountryId } from './world.ts';
import { nationName, teamById, tierTeamIds } from './teams.ts';
import { isNat, type NatId } from './nations.ts';
import { seasonEnd } from './finance.ts';
import { isUserFixture, table, type Season } from './season.ts';
import { runTitle } from './intl.ts';

/** Erste Saison der Spielwelt-Geschichte (2001/02) und erste eigene Saison */
export const HISTORY_FROM = 2001;
export const GAME_FROM = 2026;

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const label = (y: number) => `${y}/${String(y + 1).slice(2)}`;

/* ---------- Wettbewerbe ---------- */

export type CupId = 'euro' | 'challenge' | 'pacific';
export interface CupDef { id: CupId; name: string; short: string; info: string; countries: CountryId[]; tier: 1; /** stärkere oder schwächere Hälfte */ half: 'top' | 'bottom' | 'all' }
/** Internationale Vereinspokale (Format wie die großen echten Wettbewerbe, Namen erfunden) */
export const CUPS: CupDef[] = [
  { id: 'euro', name: 'Europapokal', short: 'EP', info: '24 Vereine aus Frankreich, England, Irland, Schottland, Wales und Italien. Vier Gruppen zu sechs, je vier Gruppenspiele im Dezember und Januar, die beiden Besten jeder Gruppe spielen Viertelfinale, Halbfinale und Finale.', countries: ['fr', 'en', 'ie', 'sc', 'wa', 'it'], tier: 1, half: 'top' },
  { id: 'challenge', name: 'Euro-Challenge', short: 'EC', info: 'Der zweite europäische Vereinspokal für die übrigen Erstligisten, gleiches Format.', countries: ['fr', 'en', 'ie', 'sc', 'wa', 'it', 'ge'], tier: 1, half: 'bottom' },
  { id: 'pacific', name: 'Pazifik-Pokal', short: 'PP', info: 'Die besten Vereine aus Neuseeland, Australien, Fidschi und Japan: zwei Gruppen zu sechs, die vier Besten jeder Gruppe im Viertelfinale.', countries: ['nz', 'au', 'fj', 'jp'], tier: 1, half: 'all' },
];
export const cupById = (id: CupId): CupDef => CUPS.find(c => c.id === id)!;

export type NationCup = 'wc' | 'six' | 'rec';
export const NATION_CUPS: Record<NationCup, { name: string; info: string }> = {
  wc: { name: 'Weltmeisterschaft', info: 'Alle vier Jahre. 2027 erstmals mit 24 Mannschaften: sechs Gruppen zu vier, danach Achtelfinale bis Finale.' },
  six: { name: 'Six Nations', info: 'England, Frankreich, Irland, Italien, Schottland und Wales, jedes Jahr im Februar und März. Fünf Spieltage, Grand Slam bei fünf Siegen.' },
  rec: { name: 'Rugby-Europameisterschaft', info: 'Die stärksten Nationen Europas hinter den Six Nations, jedes Jahr im Februar und März, seit 2017 unter diesem Namen.' },
};

/** Nationalmannschaften (auch Nationen ohne eigene Liga im Spiel) mit Stärke 0–100 */
export const NATIONAL_TEAMS: Record<string, { name: string; flag: string; rating: number }> = {
  za: { name: 'Südafrika', flag: '🇿🇦', rating: 93 }, nz: { name: 'Neuseeland', flag: '🇳🇿', rating: 91 }, ie: { name: 'Irland', flag: '🇮🇪', rating: 90 },
  fr: { name: 'Frankreich', flag: '🇫🇷', rating: 90 }, en: { name: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', rating: 87 }, ar: { name: 'Argentinien', flag: '🇦🇷', rating: 84 },
  au: { name: 'Australien', flag: '🇦🇺', rating: 82 }, sc: { name: 'Schottland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', rating: 82 }, fj: { name: 'Fidschi', flag: '🇫🇯', rating: 78 },
  it: { name: 'Italien', flag: '🇮🇹', rating: 76 }, wa: { name: 'Wales', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿', rating: 74 }, ge: { name: 'Georgien', flag: '🇬🇪', rating: 74 },
  jp: { name: 'Japan', flag: '🇯🇵', rating: 72 }, ws: { name: 'Samoa', flag: '🇼🇸', rating: 66 }, to: { name: 'Tonga', flag: '🇹🇴', rating: 65 },
  us: { name: 'USA', flag: '🇺🇸', rating: 63 }, es: { name: 'Spanien', flag: '🇪🇸', rating: 64 }, pt: { name: 'Portugal', flag: '🇵🇹', rating: 66 },
  ro: { name: 'Rumänien', flag: '🇷🇴', rating: 61 }, uy: { name: 'Uruguay', flag: '🇺🇾', rating: 64 }, cl: { name: 'Chile', flag: '🇨🇱', rating: 60 },
  ca: { name: 'Kanada', flag: '🇨🇦', rating: 59 }, na: { name: 'Namibia', flag: '🇳🇦', rating: 56 }, hk: { name: 'Hongkong', flag: '🇭🇰', rating: 54 },
  de: { name: 'Deutschland', flag: '🇩🇪', rating: 52 }, nl: { name: 'Niederlande', flag: '🇳🇱', rating: 50 }, be: { name: 'Belgien', flag: '🇧🇪', rating: 51 },
  ch: { name: 'Schweiz', flag: '🇨🇭', rating: 48 }, zw: { name: 'Simbabwe', flag: '🇿🇼', rating: 52 },
};
export const nationLabel = (id: string): string => { const n = NATIONAL_TEAMS[id]; return n ? `${n.flag} ${n.name}` : id; };

export interface Title { year: number; label: string; winner: string; runnerUp: string; score?: string; note?: string }

/** Echte Weltmeister (Jahr der Endrunde) */
const WC_REAL: [number, string, string, string][] = [
  [1987, 'nz', 'fr', '29:9'], [1991, 'au', 'en', '12:6'], [1995, 'za', 'nz', '15:12 n. V.'], [1999, 'au', 'fr', '35:12'], [2003, 'en', 'au', '20:17 n. V.'],
  [2007, 'za', 'en', '15:6'], [2011, 'nz', 'fr', '8:7'], [2015, 'nz', 'au', '34:17'], [2019, 'za', 'en', '32:12'], [2023, 'za', 'nz', '12:11'],
];
/** Echte Six-Nations-Sieger (GS = Grand Slam) */
const SIX_REAL: [number, string, boolean][] = [
  [2000, 'en', false], [2001, 'en', false], [2002, 'fr', true], [2003, 'en', true], [2004, 'fr', true], [2005, 'wa', true], [2006, 'fr', false], [2007, 'fr', false],
  [2008, 'wa', true], [2009, 'ie', true], [2010, 'fr', true], [2011, 'en', false], [2012, 'wa', true], [2013, 'wa', false], [2014, 'ie', false], [2015, 'ie', false],
  [2016, 'en', true], [2017, 'en', false], [2018, 'ie', true], [2019, 'wa', true], [2020, 'en', false], [2021, 'wa', false], [2022, 'fr', true], [2023, 'ie', true],
  [2024, 'ie', false], [2025, 'fr', false],
];
/** Europameister seit 2017 (Rugby Europe Championship) */
const REC_REAL: [number, string][] = [[2017, 'ge'], [2018, 'ge'], [2019, 'ge'], [2020, 'ge'], [2021, 'ge'], [2022, 'ge'], [2023, 'ge'], [2024, 'ge'], [2025, 'ge']];

/** Zweiter einer echten Six-Nations-Saison ist nicht hinterlegt: weggelassen */
export function nationHistory(cup: NationCup): Title[] {
  if (cup === 'wc') return WC_REAL.map(([y, w, r, sc]) => ({ year: y, label: String(y), winner: w, runnerUp: r, score: sc }));
  if (cup === 'six') return SIX_REAL.map(([y, w, gs]) => ({ year: y, label: String(y), winner: w, runnerUp: '', note: gs ? 'Grand Slam' : undefined }));
  return REC_REAL.map(([y, w]) => ({ year: y, label: String(y), winner: w, runnerUp: '' }));
}

/* ---------- Vereine: Stärke über die Jahre ---------- */

const tierBase = (country: CountryId, tier: number): number => countryById(country).tiers[tier - 1]?.base ?? -20;
const levelOf = (id: string): number => { try { return teamById(id).level; } catch { return 0; } };
/** Stärke eines Vereins in einem Jahr: heutige Stärke plus eine langsame „Ära“ (gute und schlechte Jahrzehnte) */
export function eraStrength(id: string, country: CountryId, tier: number, year: number): number {
  const h = hash(id), phase = (h % 628) / 100, period = 9 + (h >>> 10) % 8;
  return tierBase(country, tier) + levelOf(id) + Math.sin((year / period) * Math.PI * 2 + phase) * 3;
}

function pick(ids: string[], w: (id: string) => number, r: Rng, not?: string): string {
  const list = ids.filter(x => x !== not), ws = list.map(w), sum = ws.reduce((a, b) => a + b, 0);
  let u = r.next() * sum;
  for (let i = 0; i < list.length; i++) { u -= ws[i]; if (u <= 0) return list[i]; }
  return list[list.length - 1];
}
const finalScore = (r: Rng): string => { const a = 13 + Math.floor(r.next() * 24), b = Math.max(3, a - 1 - Math.floor(r.next() * 14)); return `${a}:${b}`; };

/** Meister einer Liga in einer Saison (Spielwelt; die eigene Liga ab Spielbeginn steht in Club.hist) */
export function leagueTitle(country: CountryId, tier: number, year: number): Title {
  const ids = tierTeamIds(country, tier), r = new Rng(hash(`league:${country}:${tier}:${year}`));
  const w = (id: string) => Math.exp(eraStrength(id, country, tier, year) / 2.2);
  const winner = pick(ids, w, r), runnerUp = pick(ids, w, r, winner);
  return { year, label: label(year), winner, runnerUp, score: finalScore(r) };
}

/** Teilnehmer eines Vereinspokals in einer Saison */
export function cupEntrants(cup: CupId, year: number): string[] {
  const d = cupById(cup), out: string[] = [];
  for (const c of d.countries) {
    if (!COUNTRIES.some(x => x.id === c)) continue;
    const ids = tierTeamIds(c, 1).map(id => ({ id, s: eraStrength(id, c, 1, year) })).sort((a, b) => b.s - a.s);
    const n = ids.length, top = Math.ceil(n / 2);
    out.push(...(d.half === 'top' ? ids.slice(0, top) : d.half === 'bottom' ? ids.slice(top) : ids).map(x => x.id));
  }
  return out;
}
/** Land eines Vereins aus seiner ID (erzeugte Vereine: „en1-03“; die bekannte 14er-Liga: Frankreich) */
export const countryOfTeam = (id: string): CountryId => { const m = /^([a-z]{2})\d-/.exec(id); return (m && COUNTRIES.some(c => c.id === m[1]) ? m[1] : 'fr') as CountryId; };

export function cupTitle(cup: CupId, year: number): Title {
  const ids = cupEntrants(cup, year), r = new Rng(hash(`cup:${cup}:${year}`));
  const w = (id: string) => Math.exp(eraStrength(id, countryOfTeam(id), 1, year) / 2.2);
  const winner = pick(ids, w, r), runnerUp = pick(ids, w, r, winner);
  return { year, label: label(year), winner, runnerUp, score: finalScore(r) };
}

/* ---------- Spielstand: was in der eigenen Karriere passiert ---------- */

export interface SeasonRecord {
  year: number;
  /** Eigene Liga */
  league: { country: CountryId; tier: number; champion: string; runnerUp: string; score?: string };
  /** Eigene Platzierung nach der Hauptrunde */
  pos?: number;
  /** Vereinspokale und Länderturniere dieser Saison, falls im Spiel ausgetragen */
  cups?: Partial<Record<CupId, Title>>;
  nations?: Partial<Record<NationCup, Title>>;
  /** Versuche der eigenen Spieler (Name → Versuche) */
  tries?: Record<string, number>;
  /** Eigene Spiele: Gegner, eigene und gegnerische Punkte, Heimspiel */
  games?: { opp: string; own: number; other: number; home: boolean; stage: string }[];
}
export interface ClubHistory { seasons: SeasonRecord[] }

/** Alle Meister einer Liga: Spielwelt vor Spielbeginn, danach die gespielten Saisons */
export function leagueTitles(country: CountryId, tier: number, hist?: ClubHistory, upTo = GAME_FROM - 1): Title[] {
  const out: Title[] = [];
  for (let y = HISTORY_FROM; y <= upTo; y++) out.push(leagueTitle(country, tier, y));
  for (const s of hist?.seasons ?? []) {
    if (s.league.country === country && s.league.tier === tier) out.push({ year: s.year, label: label(s.year), winner: s.league.champion, runnerUp: s.league.runnerUp, score: s.league.score });
    else out.push(leagueTitle(country, tier, s.year));
  }
  return out.sort((a, b) => b.year - a.year);
}
export function cupTitles(cup: CupId, hist?: ClubHistory): Title[] {
  const out: Title[] = [];
  for (let y = HISTORY_FROM; y < GAME_FROM; y++) out.push(cupTitle(cup, y));
  for (const s of hist?.seasons ?? []) out.push(s.cups?.[cup] ?? cupTitle(cup, s.year));
  return out.sort((a, b) => b.year - a.year);
}
export function nationTitles(cup: NationCup, hist?: ClubHistory): Title[] {
  const out = nationHistory(cup);
  for (const s of hist?.seasons ?? []) { const t = s.nations?.[cup]; if (t) out.push(t); }
  return out.sort((a, b) => b.year - a.year);
}

/** Rekordsieger: Titel je Sieger, absteigend */
export function recordWinners(titles: Title[]): { id: string; titles: number; last: string; finals: number }[] {
  const m = new Map<string, { id: string; titles: number; last: string; finals: number; lastYear: number }>();
  for (const t of titles) {
    const w = m.get(t.winner) ?? { id: t.winner, titles: 0, last: '', finals: 0, lastYear: 0 };
    w.titles++; w.finals++; if (t.year > w.lastYear) { w.lastYear = t.year; w.last = t.label; }
    m.set(t.winner, w);
    if (t.runnerUp) { const ru = m.get(t.runnerUp) ?? { id: t.runnerUp, titles: 0, last: '', finals: 0, lastYear: 0 }; ru.finals++; m.set(t.runnerUp, ru); }
  }
  return [...m.values()].filter(x => x.titles > 0).sort((a, b) => b.titles - a.titles || b.lastYear - a.lastYear).map(({ id, titles, last, finals }) => ({ id, titles, last, finals }));
}

/* ---------- Ewige Try-Scorer ---------- */

export interface Legend { name: string; nat: string; tries: number; games: number; years: string }

/** Die besten Try-Scorer der Vereinsgeschichte (erfunden, immer gleich), mit den Versuchen der eigenen Karriere */
export function clubLegends(id: string, hist?: ClubHistory, current?: Record<string, number>): Legend[] {
  let t; try { t = teamById(id); } catch { return []; }
  const r = new Rng(hash(`legends:${id}`)), lv = t.level;
  const out: Legend[] = [];
  for (let i = 0; i < 10; i++) {
    const nat = (t.names === 'mix' ? (['fr', 'nz', 'za', 'en', 'fj', 'ar'] as NatId[])[Math.floor(r.next() * 6)] : t.names) as NatId;
    const from = 1975 + Math.floor(r.next() * 45), len = 5 + Math.floor(r.next() * 9);
    const tries = Math.round((25 + r.next() * 70) * (1 + lv / 20));
    out.push({ name: nationName(isNat(nat) ? nat : 'fr', `${id}:legend:${i}`), nat, tries, games: Math.round(tries * (2.2 + r.next() * 1.6)), years: `${from}–${Math.min(GAME_FROM - 1, from + len)}` });
  }
  // Eigene Spieler: Versuche aus allen gespielten Saisons (und der laufenden)
  const own = new Map<string, number>();
  for (const s of hist?.seasons ?? []) for (const [n, v] of Object.entries(s.tries ?? {})) own.set(n, (own.get(n) ?? 0) + v);
  for (const [n, v] of Object.entries(current ?? {})) own.set(n, (own.get(n) ?? 0) + v);
  for (const [n, v] of own) {
    const ex = out.find(x => x.name === n);
    if (ex) ex.tries += v; else out.push({ name: n, nat: '', tries: v, games: 0, years: `seit ${GAME_FROM}` });
  }
  return out.sort((a, b) => b.tries - a.tries).slice(0, 15);
}

/* ---------- Direktvergleich ---------- */

export interface H2H { games: number; won: number; drawn: number; lost: number; pf: number; pa: number; last: { label: string; own: number; other: number; home: boolean }[] }

/** Direktvergleich zweier Vereine einer Liga: Geschichte (erzeugt) plus die eigenen Spiele */
export function headToHead(a: string, b: string, country: CountryId, tier: number, hist?: ClubHistory, current?: { opp: string; own: number; other: number; home: boolean; date: string }[]): H2H {
  const key = [a, b].sort().join(':'), r = new Rng(hash(`h2h:${key}`)), flip = [a, b].sort()[0] !== a;
  const seasons = 6 + (hash(key) % 15);
  const out: H2H = { games: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0, last: [] };
  for (let k = 0; k < seasons; k++) {
    const y = GAME_FROM - seasons + k;
    for (const home of [true, false]) {
      const [x, z] = flip ? [b, a] : [a, b];
      const diff = eraStrength(x, country, tier, y) - eraStrength(z, country, tier, y) + (home ? 2.5 : -2.5);
      const ps = 18 + diff * 1.2 + (r.next() - 0.5) * 22, po = 18 - diff * 1.2 + (r.next() - 0.5) * 22;
      let s1 = Math.max(0, Math.round(ps)), s2 = Math.max(0, Math.round(po));
      if (flip) [s1, s2] = [s2, s1];
      const atHome = flip ? !home : home;
      add(out, s1, s2, label(y), atHome);
    }
  }
  for (const s of hist?.seasons ?? []) for (const g of s.games ?? []) if (g.opp === b) add(out, g.own, g.other, label(s.year), g.home);
  for (const g of current ?? []) if (g.opp === b) add(out, g.own, g.other, g.date.split('-').reverse().join('.'), g.home);
  out.last = out.last.slice(-6).reverse();
  return out;
}
function add(o: H2H, own: number, other: number, lbl: string, home: boolean): void {
  o.games++; o.pf += own; o.pa += other;
  if (own > other) o.won++; else if (own === other) o.drawn++; else o.lost++;
  o.last.push({ label: lbl, own, other, home });
}

/** Titel eines Vereins in allen Wettbewerben */
export function clubTitles(id: string, country: CountryId, tier: number, hist?: ClubHistory): { comp: string; years: string[] }[] {
  const out: { comp: string; years: string[] }[] = [];
  const lg = leagueTitles(country, tier, hist).filter(t => t.winner === id).map(t => t.label);
  if (lg.length) out.push({ comp: countryById(country).tiers[tier - 1].name, years: lg });
  for (const c of CUPS) { const ys = cupTitles(c.id, hist).filter(t => t.winner === id).map(t => t.label); if (ys.length) out.push({ comp: c.name, years: ys }); }
  return out;
}

/** Saison in die Vereinsgeschichte schreiben (beim Saisonwechsel) */
export function recordSeason(c: Club, rec: SeasonRecord): Club {
  const seasons = [...(c.hist?.seasons ?? []).filter(s => s.year !== rec.year), rec].sort((a, b) => a.year - b.year);
  return { ...c, hist: { seasons } };
}

/** Eigene Spiele der laufenden Saison (für den Direktvergleich) */
export const ownGames = (s: Season): { opp: string; own: number; other: number; home: boolean; date: string; stage: string }[] =>
  s.fixtures.filter(f => f.result && isUserFixture(s, f)).map(f => {
    const home = f.home === s.user;
    return { opp: home ? f.away : f.home, own: home ? f.result!.h : f.result!.a, other: home ? f.result!.a : f.result!.h, home, date: f.date, stage: f.stage };
  });

/** Versuche der eigenen Spieler in der laufenden Saison (Name → Versuche) */
export function ownTries(s: Season, c: Club): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.scorers)) {
    const [team, id] = k.split(':');
    if (team !== s.user || !v.tries) continue;
    const p = c.squad.players.find(x => x.id === id);
    if (p) out[p.name] = (out[p.name] ?? 0) + v.tries;
  }
  return out;
}

/** Abgeschlossene Saison als Eintrag der Vereinsgeschichte */
export function seasonRecord(s: Season, c: Club): SeasonRecord {
  const year = seasonEnd(s) - 1, lg = s.league ?? { country: 'fr' as CountryId, tier: 1 };
  const fin = s.fixtures.find(f => f.id === 'f1' && f.result);
  const champion = s.champion ?? table(s)[0].team;
  const runnerUp = fin ? (fin.home === champion ? fin.away : fin.home) : table(s)[1]?.team ?? '';
  const pos = table(s).findIndex(r => r.team === s.user) + 1;
  return { year, league: { country: lg.country, tier: lg.tier, champion, runnerUp, score: fin ? `${Math.max(fin.result!.h, fin.result!.a)}:${Math.min(fin.result!.h, fin.result!.a)}` : undefined }, pos,
    cups: Object.fromEntries((s.intl ?? []).filter(x => x.kind === 'club' && x.winner).map(x => [x.id, runTitle(x)!])), nations: Object.fromEntries((s.intl ?? []).filter(x => x.kind === 'nation' && x.winner).map(x => [x.id, runTitle(x)!])),
    tries: ownTries(s, c), games: ownGames(s).map(({ opp, own, other, home, stage }) => ({ opp, own, other, home, stage })) };
}
