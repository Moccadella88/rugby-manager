/**
 * Neues Spiel: einen bestehenden Verein übernehmen oder einen eigenen gründen.
 * Ein neuer Verein beginnt in der untersten Spielklasse des gewählten Landes und ersetzt dort einen Verein (gewählt, sonst den letzten).
 */
import { RuleError } from '../match/rules.ts';
import type { Squad } from '../squad.ts';
import { createSeason, type Season } from './season.ts';
import { KIT_COLORS, isTeam, leagueSquad, registerTeam, teamById, tierTeamIds, type LeagueTeam } from './teams.ts';
import { COUNTRIES, bottomTier, countryById, type CountryId } from './world.ts';
import { isNat } from './nations.ts';

/** ID des selbst gegründeten Vereins */
export const CUSTOM_TEAM = 'usr';

export interface FoundInput {
  name: string;
  /** Kürzel (3 Buchstaben), sonst aus dem Namen */
  short?: string;
  city: string;
  /** Index in KIT_COLORS */
  color: number;
  country: CountryId;
  /** Verein der untersten Liga, den der neue Verein ersetzt (fehlt: der letzte) */
  replace?: string;
  stadium?: string;
  capacity?: number;
}

export type NewGame =
  | { mode: 'takeover'; country: CountryId; tier: number; team: string }
  | { mode: 'found'; club: FoundInput };

/** Eigener Verein: klein, etwas schwächer als der Durchschnitt der untersten Liga */
export function foundClub(inp: FoundInput): LeagueTeam {
  const c = countryById(inp.country), t = c.tiers[bottomTier(c) - 1];
  const name = String(inp.name ?? '').trim().slice(0, 32), city = String(inp.city ?? '').trim().slice(0, 28);
  if (name.length < 3) throw new RuleError('Der Vereinsname braucht mindestens 3 Zeichen.');
  if (city.length < 2) throw new RuleError('Bitte eine Stadt angeben.');
  const [kit, color] = KIT_COLORS[Math.abs(Math.floor(inp.color)) % KIT_COLORS.length];
  const short = (inp.short?.trim() || name.replace(/^(RC|SC|TSV|RG|US|AS|FC)\s+/i, '')).replace(/[^A-Za-zÄÖÜäöü]/g, '').slice(0, 3).toUpperCase() || 'NEU';
  const stadium = String(inp.stadium ?? '').trim().slice(0, 40) || (c.id === 'fr' ? `Stade de ${city}` : c.id === 'en' ? `${city} Park` : `Sportplatz ${city}`);
  const cap = Number(inp.capacity);
  const capacity = Number.isFinite(cap) && cap >= 100 ? Math.min(90000, Math.round(cap / 50) * 50) : Math.round(t.capacity * 0.5 / 100) * 100;
  return { id: CUSTOM_TEAM, name, short, city, stadium, capacity, level: t.base - 2, color, kit, names: c.id };
}

/** Kader des eigenen Vereins (der Demo-Verein hat den bekannten Beispielkader) */
export const userSquad = (id: string): Squad => leagueSquad(id, 'h');

/** Saison und Kader für ein neues Spiel */
export function startGame(ng: NewGame, seed: number): { season: Season; squad: Squad } {
  if (ng.mode === 'takeover') {
    const c = countryById(ng.country);
    if (!(ng.tier >= 1 && ng.tier <= c.tiers.length)) throw new RuleError('Diese Spielklasse gibt es nicht.');
    const ids = tierTeamIds(c.id, ng.tier);
    if (!ids.includes(ng.team) || !isTeam(ng.team)) throw new RuleError('Dieser Verein spielt nicht in der gewählten Liga.');
    const season = createSeason(seed, ng.team, { teams: ids, league: { country: c.id, tier: ng.tier, name: c.tiers[ng.tier - 1].name } });
    return { season, squad: userSquad(ng.team) };
  }
  const club = foundClub(ng.club), c = countryById(ng.club.country), tier = bottomTier(c);
  registerTeam(club);
  // Der neue Verein ersetzt den gewählten (sonst den letzten) Verein der untersten Liga
  const all = tierTeamIds(c.id, tier), gone = ng.club.replace && all.includes(ng.club.replace) ? ng.club.replace : all[all.length - 1];
  const ids = all.map(id => (id === gone ? club.id : id));
  const season = createSeason(seed, club.id, { teams: ids, league: { country: c.id, tier, name: c.tiers[tier - 1].name }, custom: club });
  return { season, squad: userSquad(club.id) };
}

/** Kurzinfo für die Vereinswahl: Liga-Vereine mit Stärke */
export function tierChoices(country: CountryId, tier: number): LeagueTeam[] {
  return tierTeamIds(country, tier).map(teamById);
}


/** Selbst gegründeten Verein aus fremden Daten (Spielstand, Netzwerk) prüfen und bereinigen */
export function sanitizeCustomTeam(x: unknown): LeagueTeam | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const num = (v: unknown, lo: number, hi: number, d: number) => { const k = Number(v); return Number.isFinite(k) ? Math.max(lo, Math.min(hi, k)) : d; };
  const names = isNat(o.names) ? o.names : 'de';
  const color = typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#c0392b';
  const name = str(o.name, 32), city = str(o.city, 28);
  if (o.id !== CUSTOM_TEAM || name.length < 3 || city.length < 2) return null;
  return {
    id: CUSTOM_TEAM, name, city, short: str(o.short, 3).toUpperCase() || 'NEU', stadium: str(o.stadium, 40) || `Sportplatz ${city}`,
    capacity: Math.round(num(o.capacity, 100, 90000, 1000)), level: Math.round(num(o.level, -30, 10, -20)), color, kit: str(o.kit, 16) || 'Rot', names,
  };
}
