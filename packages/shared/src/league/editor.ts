/**
 * Editormodus: Spieler des eigenen Vereins von Hand bearbeiten oder neu anlegen.
 * Jede Position bringt eine Voreinstellung der Werte mit (typischer Spieler dieser Rückennummer), die frei verändert werden kann.
 */
import { RuleError } from '../match/rules.ts';
import { KICK_TECH, KMH_BASE, KMH_MAX, KMH_PER_M, POSITION_BASE, POSITION_BODY, RATING_KEYS, SKILL_BASE, SKILL_STEP, mentalBase, type Ratings } from '../players.ts';
import { MAX_SQUAD, salaryOf, type SquadPlayer } from '../squad.ts';
import { COND_BASE, addPlayer, newDev, syncSquad, type Club, type TrainKey } from '../club.ts';
import { payroll, seasonEnd } from './finance.ts';
import type { Season } from './season.ts';
import { KIT_COLORS, baseSquad, importedClub, teamById, type ImportedClub, type ImportedPlayer } from './teams.ts';

/** Bearbeitbare Angaben eines Spielers (Bewertungen 1–100) */
export interface PlayerDraft {
  name: string;
  /** Stammposition als Rückennummer 1–15 */
  natural: number;
  age: number;
  nat: string;
  ht: number;
  wt: number;
  hand: 'L' | 'R' | 'B';
  foot: 'L' | 'R' | 'B';
  rt: Ratings;
  /** Kondition 1–100 */
  cond: number;
  /** Konstitution 1–100 */
  kon: number;
  /** Talent: mögliche Maximalstärke 40–100 (fehlt: aus dem Alter geschätzt) */
  pot?: number;
  /** Nebenpositionen (Rückennummern; fehlt: typische Wechsel je Position) */
  alt?: number[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(v) ? v : lo)));
export const EDIT_AGE: [number, number] = [16, 42];
export const EDIT_HT: [number, number] = [160, 215];
export const EDIT_WT: [number, number] = [60, 150];

/** Voreinstellung der Bewertungen je Rückennummer (ohne Streuung): typischer Profi dieser Position */
export function presetRatings(natural: number): Ratings {
  const [spd, str, tck, pas, kck, sst, bsi, fng] = POSITION_BASE[natural] ?? POSITION_BASE[12];
  const v: Record<string, number> = { str, tck, pas, kck, sst, bsi, fng, tec: KICK_TECH[natural] ?? 1, ...mentalBase(natural) };
  const rt = {} as Ratings;
  for (const k of RATING_KEYS) rt[k] = k === 'spd' ? clamp(((KMH_BASE + (spd - 5) * KMH_PER_M) * 100) / KMH_MAX, 1, 100) : clamp(SKILL_BASE + v[k] * SKILL_STEP, 1, 100);
  return rt;
}

/** Vollständige Voreinstellung eines neuen Spielers auf dieser Position */
export function presetDraft(natural: number, keep?: Partial<PlayerDraft>): PlayerDraft {
  const [ht, wt] = POSITION_BODY[natural] ?? [185, 100];
  return { name: '', age: 24, nat: 'de', hand: 'R', foot: 'R', ...keep, natural, ht, wt, rt: presetRatings(natural), cond: COND_BASE[natural] ?? 65, kon: 65 };
}

/** Angaben eines Kaderspielers für den Editor */
export function draftOf(c: Club, id: string): PlayerDraft {
  const p = c.squad.players.find(x => x.id === id), d = c.dev[id];
  if (!p || !d) throw new RuleError('Der Spieler steht nicht im Kader.');
  const rt = Object.fromEntries(RATING_KEYS.map(k => [k, Math.round(c.rt[id]?.[k] ?? p.rt?.[k] ?? 50)])) as Ratings;
  return { name: p.name, natural: p.natural, age: d.age, nat: p.nat ?? 'de', ht: p.ht, wt: p.wt, hand: p.hand ?? 'R', foot: p.foot ?? 'R', rt, cond: Math.round(d.cond), kon: Math.round(d.kon), ...(p.alt ? { alt: p.alt } : {}) };
}

/** Angaben prüfen und in gültige Bereiche bringen. Wirft RuleError bei fehlendem Namen oder falscher Position. */
export function cleanDraft(d: PlayerDraft): PlayerDraft {
  const name = d.name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (name.length < 2) throw new RuleError('Gib dem Spieler einen Namen (mindestens 2 Zeichen).');
  if (!(d.natural >= 1 && d.natural <= 15)) throw new RuleError('Wähle eine Position (Rückennummer 1 bis 15).');
  const side = (v: string) => (v === 'L' || v === 'B' ? v : 'R') as 'L' | 'R' | 'B';
  const rt = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(d.rt[k], 1, 100)])) as Ratings;
  return {
    name, natural: Math.round(d.natural), age: clamp(d.age, ...EDIT_AGE), nat: (d.nat || 'de').slice(0, 3), ht: clamp(d.ht, ...EDIT_HT), wt: clamp(d.wt, ...EDIT_WT),
    hand: side(d.hand), foot: side(d.foot), rt, cond: clamp(d.cond, 1, 100), kon: clamp(d.kon, 1, 100),
    ...(d.pot ? { pot: clamp(d.pot, 20, 100) } : {}),
    ...(d.alt ? { alt: [...new Set(d.alt.map(Math.round).filter(n => n >= 1 && n <= 15 && n !== Math.round(d.natural)))].slice(0, 3) } : {}),
  };
}

/** Talent (verdeckter Höchstwert) nie unter dem eingestellten Wert */
function lift(talent: Record<TrainKey, number>, rt: Ratings, cond: number): Record<TrainKey, number> {
  const t = { ...talent };
  for (const k of RATING_KEYS) t[k] = Math.max(t[k] ?? 0, rt[k]);
  t.cond = Math.max(t.cond ?? 0, cond);
  return t;
}

/** Vorhandenen Spieler mit den Angaben aus dem Editor überschreiben */
export function editPlayer(c: Club, id: string, draft: PlayerDraft): Club {
  const d0 = c.dev[id], p0 = c.squad.players.find(x => x.id === id);
  if (!p0 || !d0) throw new RuleError('Der Spieler steht nicht im Kader.');
  const d = cleanDraft(draft);
  const { alt: _a, ...rest } = p0; void _a;
  const p: SquadPlayer = { ...rest, name: d.name, natural: d.natural, nat: d.nat, ht: d.ht, wt: d.wt, hand: d.hand, foot: d.foot, ...(d.alt ? { alt: d.alt } : {}) };
  const peak = { ...d0.peak, ...d.rt, cond: d.cond };
  const dev = { ...d0, age: d.age, cond: d.cond, kon: d.kon, peak, talent: lift(d0.talent, d.rt, d.cond) };
  return syncSquad({ ...c, squad: { ...c.squad, players: c.squad.players.map(x => (x.id === id ? p : x)) }, rt: { ...c.rt, [id]: d.rt }, dev: { ...c.dev, [id]: dev } });
}

/** Neuen Spieler anlegen: Vertrag über zwei Jahre mit passendem Gehalt (das Gehaltsbudget wächst mit) */
export function createPlayer(c: Club, s: Pick<Season, 'date'>, draft: PlayerDraft): { club: Club; id: string } {
  if (c.squad.players.length >= MAX_SQUAD) throw new RuleError(`Der Kader ist mit ${MAX_SQUAD} Spielern voll. Gib zuerst einen Spieler ab.`);
  const d = cleanDraft(draft);
  let n = c.edNext ?? 1;
  while (c.squad.players.some(x => x.id === `ed${n}`) || c.fin?.contracts[`ed${n}`]) n++;
  const id = `ed${n}`;
  const p: SquadPlayer = { id, team: c.squad.team, name: d.name, natural: d.natural, form: 55, ht: d.ht, wt: d.wt, nat: d.nat, hand: d.hand, foot: d.foot, spd: 0, str: 0, tck: 0, pas: 0, kck: 0, sst: 0, bsi: 0, fng: 0, rt: d.rt, ...(d.alt ? { alt: d.alt } : {}) };
  const base = newDev(p, d.age);
  const dev = { ...base.dev, cond: d.cond, kon: d.kon, peak: { ...base.dev.peak, ...d.rt, cond: d.cond }, talent: lift(base.dev.talent, d.rt, d.cond), joined: s.date, morale: 65 };
  let fin = c.fin;
  if (fin) {
    const salary = salaryOf(p, d.age, false), end = seasonEnd(s);
    fin = { ...fin, contracts: { ...fin.contracts, [id]: { salary, until: end + 2, since: end - 1 } } };
    fin = { ...fin, wageBudget: Math.max(fin.wageBudget, payroll(fin)), ledger: [{ date: s.date, text: `${d.name} im Editor angelegt (Vertrag bis 30.6.${end + 2})`, amount: 0 }, ...fin.ledger].slice(0, 80) };
  }
  const club = addPlayer({ ...c, fin, edNext: n + 1 }, p, d.age, { rt: d.rt, dev });
  return { club, id };
}

/**
 * Eigene Spieler, die aus der Kaderdatei stammen, mit den aktuell berechneten Werten neu belegen (Bewertungen, Alter, Größe, Gewicht).
 * Frische, Verletzungen, Moral, Vertrag und Einsätze bleiben. Zugeordnet wird über den Namen.
 */
export function refreshFromImport(c: Club, teamId: string): { club: Club; n: number } {
  if (!importedClub(teamId)?.players.length) throw new RuleError('Für deinen Verein ist keine Kaderdatei geladen.');
  const fresh = new Map(baseSquad(teamId, c.squad.team).players.map(p => [p.name, p]));
  const rt = { ...c.rt }, dev = { ...c.dev };
  let n = 0;
  const players = c.squad.players.map(p => {
    const q = fresh.get(p.name);
    if (!q?.rt || !dev[p.id]) return p;
    n++;
    const age = q.age ?? dev[p.id].age, nd = newDev({ ...q, id: p.id }, age).dev;
    rt[p.id] = { ...q.rt };
    dev[p.id] = { ...dev[p.id], age, talent: nd.talent, peak: { ...nd.peak, cond: dev[p.id].cond } };
    return { ...p, ht: q.ht, wt: q.wt, traits: q.traits };
  });
  return { club: syncSquad({ ...c, squad: { ...c.squad, players }, rt, dev }), n };
}

/* ---------- Editor im Startmenü: Kaderdaten (gelten für neue Spiele, Gegner und Transfermarkt) ---------- */

/** Angaben eines Spielers aus einem Vereinskader (ohne Trainingsstand) */
export function draftOfPlayer(p: SquadPlayer): PlayerDraft {
  const rt = Object.fromEntries(RATING_KEYS.map(k => [k, Math.round(p.rt?.[k] ?? 50)])) as Ratings;
  return { name: p.name, natural: p.natural, age: p.age ?? 26, nat: p.nat ?? 'de', ht: p.ht, wt: p.wt, hand: p.hand ?? 'R', foot: p.foot ?? 'R', rt, cond: COND_BASE[p.natural] ?? 65, kon: 65, ...(p.pot ? { pot: p.pot } : {}), ...(p.alt ? { alt: p.alt } : {}) };
}

const exact = (d: PlayerDraft): ImportedPlayer => ({ name: d.name, pos: d.natural, age: d.age, nat: d.nat, rt: { ...d.rt }, ht: d.ht, wt: d.wt, hand: d.hand, foot: d.foot, ...(d.pot ? { pot: d.pot } : {}), ...(d.alt ? { alt: d.alt } : {}) });

/** Kaderdaten eines Vereins mit allen Spielern, wie sie im Spiel erscheinen (fehlende werden mit ihren genauen Werten ergänzt) */
function fullEntry(clubs: Record<string, ImportedClub>, id: string): ImportedClub {
  const cur = clubs[id] ?? importedClub(id);
  const sq = baseSquad(id, 'g').players;
  const players = sq.map((p, i) => cur?.players[i] ?? exact(draftOfPlayer(p)));
  return { ...(cur ?? {}), players };
}

/** Spieler eines Vereins speichern (index: Platz im Kader, null: neu anlegen). Liefert die neuen Kaderdaten und den Platz. */
export function rosterSavePlayer(clubs: Record<string, ImportedClub>, id: string, index: number | null, draft: PlayerDraft): { clubs: Record<string, ImportedClub>; index: number } {
  const d = cleanDraft(draft), e = fullEntry(clubs, id);
  if (index === null && e.players.length >= MAX_SQUAD) throw new RuleError(`Der Kader ist mit ${MAX_SQUAD} Spielern voll. Entferne zuerst einen Spieler.`);
  const players = [...e.players], i = index ?? players.length;
  if (i < 0 || i > players.length) throw new RuleError('Diesen Spieler gibt es nicht.');
  players[i] = exact(d);
  return { clubs: { ...clubs, [id]: { ...e, players } }, index: i };
}

/** Spieler aus den Kaderdaten eines Vereins entfernen (mindestens 30 bleiben) */
export function rosterRemovePlayer(clubs: Record<string, ImportedClub>, id: string, index: number): Record<string, ImportedClub> {
  const e = fullEntry(clubs, id);
  if (e.players.length <= 30) throw new RuleError('Ein Verein braucht mindestens 30 Spieler.');
  return { ...clubs, [id]: { ...e, players: e.players.filter((_, i) => i !== index) } };
}

/** Bearbeitbare Vereinsdaten */
export interface ClubDraft { name: string; short: string; city: string; stadium: string; capacity: number; color: number; cup: '' | 'euro' | 'challenge' | 'pacific' }

/** Vereinsdaten, wie sie im Spiel gelten (mit eigenen Kaderdaten) */
export function clubDraftOf(id: string): ClubDraft {
  const t = teamById(id), im = importedClub(id);
  const color = Math.max(0, KIT_COLORS.findIndex(([, c]) => c.toLowerCase() === t.color.toLowerCase()));
  return { name: t.name, short: t.short, city: t.city, stadium: t.stadium, capacity: t.capacity, color, cup: im?.cup ?? '' };
}

/** Vereinsdaten prüfen. Wirft RuleError. */
export function cleanClubDraft(d: ClubDraft): ClubDraft {
  const name = d.name.trim().slice(0, 32), city = d.city.trim().slice(0, 28), stadium = d.stadium.trim().slice(0, 40);
  if (name.length < 3) throw new RuleError('Der Vereinsname braucht mindestens 3 Zeichen.');
  if (city.length < 2) throw new RuleError('Bitte eine Stadt angeben.');
  if (stadium.length < 3) throw new RuleError('Bitte einen Stadionnamen angeben (mindestens 3 Zeichen).');
  const cap = Number(d.capacity);
  if (!(cap >= 100 && cap <= 90000)) throw new RuleError('Plätze: 100 bis 90.000.');
  const short = (d.short.trim() || name).replace(/[^A-Za-zÄÖÜäöü]/g, '').slice(0, 3).toUpperCase() || 'NEU';
  return { name, short, city, stadium, capacity: Math.round(cap / 50) * 50, color: Math.abs(Math.round(d.color)) % KIT_COLORS.length, cup: d.cup };
}

/** Vereinsdaten in den eigenen Kaderdaten speichern (Spieler bleiben, wie sie sind) */
export function rosterSaveClub(clubs: Record<string, ImportedClub>, id: string, draft: ClubDraft): Record<string, ImportedClub> {
  const d = cleanClubDraft(draft), cur = clubs[id] ?? importedClub(id);
  const e: ImportedClub = { ...(cur ?? {}), players: cur?.players ?? [], name: d.name, short: d.short, city: d.city, stadium: d.stadium, capacity: d.capacity, color: d.color };
  if (d.cup) e.cup = d.cup; else delete e.cup;
  return { ...clubs, [id]: e };
}
