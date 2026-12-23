/**
 * Eigene Kader importieren: JSON- oder CSV-Datei des Spielers mit Vereinen und Spielern.
 * Die Datei bleibt im Browser des Spielers; das Spiel selbst enthält nur erfundene Spieler.
 *
 * JSON: { "format": "rugby-manager-kader", "vereine": [ { "verein": "RC Rheintal" | "rhe", "name": "Neuer Vereinsname", "kurz": "ABC",
 *         "stadion": "Stade …", "stadt": "…", "plaetze": 19500, "wettbewerb": "Super Rugby" (fester Vereinspokal, optional),
 *         "spieler": [ { "name": "…", "position": 9 | "Gedrängehalb", "alter": 27, "nation": "fr", "staerke": 85, "nebenposition": [10, 15], "marktwert": 450 } ] } ] }
 * CSV (Trennzeichen ; oder ,): verein;name;position;alter;nation;staerke (eine Zeile je Spieler, Kopfzeile optional)
 */
import { COUNTRIES, type CountryId } from './world.ts';
import { baseSquad, baseTeamName, teamById, tierTeamIds, type ImportedClub, type ImportedPlayer } from './teams.ts';
import { isNat } from './nations.ts';
import { overall } from '../squad.ts';

/** Vereinspokal aus dem Import: Europapokal, Euro-Challenge, Super Rugby */
function parseCup(x: unknown): 'euro' | 'challenge' | 'pacific' | undefined {
  const v = String(x ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (!v) return undefined;
  if (/super rugby|pacific|pazifik/.test(v)) return 'pacific';
  if (/challenge/.test(v)) return 'challenge';
  if (/europa|champions|euro/.test(v)) return 'euro';
  return undefined;
}

export const ROSTER_FORMAT = 'rugby-manager-kader';

/** Positionsnamen (deutsch und englisch) → Rückennummer */
const POS_WORDS: [RegExp, number][] = [
  [/^(loose ?head|lh|pfeiler links|linker pfeiler)/, 1], [/^(tight ?head|th|pfeiler rechts|rechter pfeiler)/, 3], [/^(prop|pfeiler)/, 1],
  [/^(hooker|hakler)/, 2], [/^(lock|zweite reihe|2\. reihe|second row)/, 4],
  [/^(blind ?side|flanker links|6)/, 6], [/^(open ?side|flanker rechts|7)/, 7], [/^(flanker|flanke|back ?row|dritte reihe)/, 6],
  [/^(number ?8|no\.? ?8|nummer ?8|n8|achter)/, 8], [/^(scrum[- ]?half|gedrängehalb|halbspieler|demi de m[eê]l[eé]e)/, 9],
  [/^(fly[- ]?half|out[- ]?half|verbinder|stand[- ]?off|ouvreur|first five)/, 10],
  [/^(inside cent|innencenter|12|second five)/, 12], [/^(outside cent|außencenter|aussencenter|13)/, 13], [/^(cent|center|innen|mitte)/, 12],
  [/^(wing|flügel|fluegel|ailier)/, 11], [/^(full[- ]?back|schlussmann|arri[eè]re)/, 15],
];
export function parsePos(v: unknown): number | null {
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 15) return n;
  const s = String(v ?? '').trim().toLowerCase();
  for (const [re, p] of POS_WORDS) if (re.test(s)) return p;
  return null;
}

/** Alle Vereine des Spiels (für die Zuordnung per Name oder Kürzel) */
function allTeams(): { id: string; name: string; country: CountryId; tier: number }[] {
  const out: { id: string; name: string; country: CountryId; tier: number }[] = [];
  for (const c of COUNTRIES) for (let t = 1; t <= c.tiers.length; t++) for (const id of tierTeamIds(c.id, t)) out.push({ id, name: baseName(id), country: c.id, tier: t });
  return out;
}
/** Ursprünglicher (erfundener) Vereinsname, unabhängig von einem früheren Import */
const baseName = (id: string) => baseTeamName(id);

export interface RosterResult { clubs: Record<string, ImportedClub>; players: number; errors: string[]; warnings: string[] }

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Datei lesen (JSON oder CSV) und prüfen. Fehlerhafte Zeilen werden übersprungen und gemeldet. */
export function parseRoster(text: string): RosterResult {
  const errors: string[] = [], warnings: string[] = [];
  const teams = allTeams();
  const find = (v: unknown): string | null => {
    const s = norm(String(v ?? ''));
    if (!s) return null;
    return (teams.find(t => t.id === s) ?? teams.find(t => norm(t.name) === s) ?? teams.find(t => norm(teamById(t.id).name) === s))?.id ?? null;
  };
  const raw: { verein: unknown; name?: unknown; kurz?: unknown; stadion?: unknown; stadt?: unknown; plaetze?: unknown; wettbewerb?: unknown; spieler: unknown[] }[] = [];
  const t = text.trim().replace(/^\uFEFF/, '');
  if (t.startsWith('{') || t.startsWith('[')) {
    let j: unknown;
    try { j = JSON.parse(t); } catch (e) { return { clubs: {}, players: 0, errors: [`Kein gültiges JSON: ${(e as Error).message}`], warnings }; }
    const list = Array.isArray(j) ? j : (j as { vereine?: unknown[] }).vereine;
    if (!Array.isArray(list)) return { clubs: {}, players: 0, errors: ['Im JSON fehlt die Liste „vereine“.'], warnings };
    for (const v of list) {
      const o = v as Record<string, unknown>;
      raw.push({ verein: o.verein ?? o.id ?? o.club, name: o.name ?? o.vereinsname, kurz: o.kurz ?? o.short, stadion: o.stadion ?? o.stadium, stadt: o.stadt ?? o.city, plaetze: o.plaetze ?? o.plätze ?? o.capacity, wettbewerb: o.wettbewerb ?? o.cup, spieler: Array.isArray(o.spieler ?? o.players) ? (o.spieler ?? o.players) as unknown[] : [] });
    }
  } else {
    const lines = t.split(/\r?\n/).filter(l => l.trim());
    const sep = (lines[0]?.split(';').length ?? 0) >= (lines[0]?.split(',').length ?? 0) ? ';' : ',';
    const byClub = new Map<string, unknown[]>();
    lines.forEach((l, i) => {
      const c = l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
      if (i === 0 && /verein|club/i.test(c[0])) return;
      if (c.length < 3) { errors.push(`Zeile ${i + 1}: zu wenige Spalten.`); return; }
      const arr = byClub.get(c[0]) ?? []; byClub.set(c[0], arr);
      arr.push({ name: c[1], position: c[2], alter: c[3], nation: c[4], staerke: c[5] });
    });
    for (const [verein, spieler] of byClub) raw.push({ verein, spieler });
  }
  const clubs: Record<string, ImportedClub> = {};
  let players = 0;
  for (const r of raw) {
    const id = find(r.verein);
    if (!id) { errors.push(`Verein „${String(r.verein)}“ gibt es im Spiel nicht (Name oder Kürzel wie in der Vorlage).`); continue; }
    const ps: ImportedPlayer[] = [];
    r.spieler.forEach((x, k) => {
      const o = x as Record<string, unknown>;
      const name = String(o.name ?? '').trim().slice(0, 40), pos = parsePos(o.position ?? o.pos);
      if (name.length < 2) { errors.push(`${String(r.verein)}, Spieler ${k + 1}: Name fehlt.`); return; }
      if (!pos) { errors.push(`${name}: unbekannte Position „${String(o.position ?? '')}“.`); return; }
      const age = Number(o.alter ?? o.age), nat = String(o.nation ?? o.nat ?? '').trim().toLowerCase(), rating = Number(o.staerke ?? o.stärke ?? o.rating);
      const p: ImportedPlayer = { name, pos };
      if (Number.isFinite(age) && age >= 16 && age <= 45) p.age = Math.round(age);
      if (nat && isNat(nat)) p.nat = nat; else if (nat) warnings.push(`${name}: Nation „${nat}“ unbekannt, es gilt die des Vereins.`);
      if (Number.isFinite(rating) && rating >= 20 && rating <= 99) p.rating = Math.round(rating);
      // Nebenpositionen: Zahl, Positionsname oder Liste davon (auch „6, 8“ als Text)
      const altRaw = o.nebenposition ?? o.nebenpositionen ?? o.alt;
      if (altRaw !== undefined && altRaw !== '' && altRaw !== null) {
        const list = Array.isArray(altRaw) ? altRaw : typeof altRaw === 'string' ? altRaw.split(/[,;/]/) : [altRaw];
        const alt = [...new Set(list.map(x => parsePos(typeof x === 'string' ? x.trim() : x)).filter((n): n is number => !!n && n !== pos))].slice(0, 3);
        if (alt.length) p.alt = alt; else warnings.push(`${name}: Nebenposition „${String(altRaw)}“ unbekannt.`);
      }
      const pot = Number(o.talent ?? o.potenzial ?? o.pot);
      if (o.talent !== undefined && o.talent !== '' && Number.isFinite(pot) && pot >= 20 && pot <= 100) p.pot = Math.round(pot); else if (o.talent !== undefined && o.talent !== '') warnings.push(`${name}: Talent „${String(o.talent)}“ ungültig (Maximalstärke 20 bis 100).`);
      ps.push(p);
    });
    if (ps.length > 45) warnings.push(`${String(r.verein)}: nur die ersten 45 Spieler werden übernommen.`);
    if (ps.length && ps.length < 30) warnings.push(`${String(r.verein)}: ${ps.length} Spieler, der Rest bis 30 wird mit erfundenen Spielern aufgefüllt.`);
    const name = typeof r.name === 'string' && r.name.trim().length >= 3 ? r.name.trim().slice(0, 32) : undefined;
    const short = typeof r.kurz === 'string' && r.kurz.trim() ? r.kurz.trim().slice(0, 3).toUpperCase() : undefined;
    const stadium = typeof r.stadion === 'string' && r.stadion.trim().length >= 3 ? r.stadion.trim().slice(0, 40) : undefined;
    const city = typeof r.stadt === 'string' && r.stadt.trim().length >= 2 ? r.stadt.trim().slice(0, 30) : undefined;
    const cap = Number(r.plaetze);
    const capacity = Number.isFinite(cap) && cap >= 500 && cap <= 100000 ? Math.round(cap / 50) * 50 : undefined;
    if (r.plaetze !== undefined && r.plaetze !== '' && Number(r.plaetze) !== 0 && !capacity) warnings.push(`${String(r.verein)}: Plätze „${String(r.plaetze)}“ ungültig (500 bis 100.000).`);
    const cup = parseCup(r.wettbewerb);
    if (r.wettbewerb && !cup) warnings.push(`${String(r.verein)}: Wettbewerb „${String(r.wettbewerb)}“ unbekannt (Europapokal, Euro-Challenge oder Super Rugby).`);
    if (!ps.length && !name && !stadium && !capacity && !cup) continue;
    clubs[id] = { ...(name ? { name } : {}), ...(short ? { short } : {}), ...(stadium ? { stadium } : {}), ...(city ? { city } : {}), ...(capacity ? { capacity } : {}), ...(cup ? { cup } : {}), players: ps.slice(0, 45) };
    players += Math.min(45, ps.length);
  }
  if (!Object.keys(clubs).length && !errors.length) errors.push('Keine Vereine gefunden.');
  return { clubs, players, errors, warnings };
}

/** Vorlage: die Vereine einer Liga mit ihren aktuellen Kadern als JSON zum Bearbeiten */
export function rosterTemplate(country: CountryId, tier: number): string {
  const vereine = tierTeamIds(country, tier).map(id => {
    const sq = baseSquad(id, 'g');
    return {
      verein: baseName(id), name: '', kurz: '', stadion: '', stadt: '', plaetze: 0,
      spieler: sq.players.map(p => ({ name: p.name, position: p.natural, alter: p.age ?? 26, nation: p.nat ?? '', staerke: overall(p), talent: p.pot ?? '' })),
    };
  });
  return JSON.stringify({ format: ROSTER_FORMAT, version: 1, hinweis: 'verein: Name im Spiel (nicht ändern). name/kurz: optional neuer Vereinsname und Kürzel. stadion/stadt/plaetze: optional echtes Stadion (gilt für neue Spielstände). position: 1–15 (Rückennummer) oder Positionsname. staerke: 20–99. talent: mögliche Maximalstärke 40–100 (kein Talent bis 40, wenig 50, etwas 60, einiges 70, viel 80, großes 90, Megatalent 100), leer = aus dem Alter geschätzt.', vereine }, null, 1);
}
