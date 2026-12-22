/**
 * Spielstände im Browser (localStorage): der laufende Stand (wird bei jeder Änderung geschrieben),
 * fünf Speicherplätze, ein Platz für automatisches Speichern und die Einstellungen.
 */
import { longDate, registerTeam, sanitizeCustomTeam, setImported, teamById, type ImportedClub, type Club, type Lineup, type Season } from '@rugby/shared';

/**
 * Spielversion und Server-Version speichern unter „rugby-manager.“, die Testversion (Demo) getrennt unter
 * „rugby-demo.“, damit Tests in der Demo nie den echten Spielstand verändern. Beim ersten Start übernimmt
 * die Demo einmalig einen vorhandenen Stand.
 */
const OLD = 'rugby-manager.';
const PREFIX = import.meta.env.VITE_DEMO && !import.meta.env.VITE_PLAY ? 'rugby-demo.' : OLD;
/** Testversion (Demo) oder Spielversion */
export const IS_TEST = PREFIX !== OLD;
try {
  if (PREFIX !== OLD && !localStorage.getItem(`${PREFIX}season.v1`) && localStorage.getItem(`${OLD}season.v1`)) {
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(OLD)) localStorage.setItem(PREFIX + k.slice(OLD.length), localStorage.getItem(k)!); }
  }
} catch { /* kein Speicher */ }

export const KEYS = {
  lineup: `${PREFIX}lineup.h`,
  minutes: `${PREFIX}minutes`,
  club: `${PREFIX}club.v3`,
  season: `${PREFIX}season.v1`,
  drillStop: `${PREFIX}drillstop`,
} as const;
const SAVES_KEY = `${PREFIX}saves.v1`;
const SETTINGS_KEY = `${PREFIX}settings.v1`;
const ROSTER_KEY = `${PREFIX}roster.v1`;

/** Eigene Kader (Import): geprüfte Vereine, gelten für alle Spielstände in diesem Browser */
export function loadRoster(): Record<string, ImportedClub> | null { return read<Record<string, ImportedClub>>(ROSTER_KEY); }
export function saveRoster(clubs: Record<string, ImportedClub> | null): boolean {
  if (!clubs) { try { localStorage.removeItem(ROSTER_KEY); } catch { /* egal */ } setImported(null); return true; }
  setImported(clubs);
  return write(ROSTER_KEY, clubs);
}

export const SLOTS = ['1', '2', '3', '4', '5'] as const;
export type SlotId = (typeof SLOTS)[number] | 'auto';

export interface Snapshot {
  v: 1;
  /** Zeitpunkt des Speicherns (ISO) */
  savedAt: string;
  /** Verein und Spieldatum für die Liste */
  label: string;
  club: Club;
  season: Season;
  lineup: Lineup;
  minutes: number;
}

export type AutoCycle = 'day' | 'week' | 'month' | 'match';
export interface Settings { autosave: boolean; cycle: AutoCycle }
export const CYCLE_LABEL: Record<AutoCycle, string> = { day: 'Jeden Tag', week: 'Jede Woche (sonntags)', month: 'Jeden Monat', match: 'Nach jedem eigenen Spiel' };
const DEFAULT_SETTINGS: Settings = { autosave: true, cycle: 'week' };

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
/** Schreiben; false, wenn der Speicher voll oder gesperrt ist */
const write = (k: string, v: unknown): boolean => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } };

export function loadSettings(): Settings {
  const s = read<Partial<Settings>>(SETTINGS_KEY);
  const cycle = s?.cycle && s.cycle in CYCLE_LABEL ? s.cycle : DEFAULT_SETTINGS.cycle;
  return { autosave: typeof s?.autosave === 'boolean' ? s.autosave : DEFAULT_SETTINGS.autosave, cycle };
}
export const saveSettings = (s: Settings): boolean => write(SETTINGS_KEY, s);

/** Eigenen Verein eines Spielstands bekannt machen (Name, Farben, Stadion) */
export function registerSeason(s: Season | null | undefined): void {
  const c = sanitizeCustomTeam(s?.custom);
  if (c) registerTeam(c);
}

const valid = (x: Snapshot | null | undefined): x is Snapshot => !!x && x.v === 1 && !!x.club && !!x.season && Array.isArray(x.season.fixtures) && Array.isArray(x.lineup);

/** Gibt es ein laufendes Spiel? */
export const hasCurrent = (): boolean => !!read<Season>(KEYS.season)?.fixtures;

/** Laufender Stand als Spielstand (zum Speichern) */
export function currentSnapshot(): Snapshot | null {
  const season = read<Season>(KEYS.season), club = read<Club>(KEYS.club), lineup = read<Lineup>(KEYS.lineup);
  if (!season || !club) return null;
  registerSeason(season);
  const minutes = Number(localStorage.getItem(KEYS.minutes)) || 20;
  return { v: 1, savedAt: new Date().toISOString(), label: labelOf(season), club, season, lineup: lineup ?? [], minutes };
}

export function labelOf(s: Season): string {
  let team = s.user;
  try { team = teamById(s.user).name; } catch { /* unbekannt */ }
  return `${team} · ${s.league?.name ?? 'Élite 1'} · ${longDate(s.date)}`;
}

/** Spielstand zum laufenden Stand machen (Laden, neues Spiel) */
export function applySnapshot(x: Pick<Snapshot, 'club' | 'season' | 'lineup' | 'minutes'>): boolean {
  registerSeason(x.season);
  return write(KEYS.season, x.season) && write(KEYS.club, x.club) && write(KEYS.lineup, x.lineup) && write(KEYS.minutes, String(x.minutes || 20));
}

export function listSaves(): Partial<Record<SlotId, Snapshot>> {
  const all = read<Record<string, Snapshot>>(SAVES_KEY) ?? {};
  const out: Partial<Record<SlotId, Snapshot>> = {};
  for (const k of ['auto', ...SLOTS] as SlotId[]) if (valid(all[k])) out[k] = all[k];
  return out;
}

/** Laufenden Stand in einen Platz schreiben; false bei vollem Speicher */
export function saveTo(slot: SlotId): boolean {
  const snap = currentSnapshot();
  if (!snap) return false;
  const all = read<Record<string, Snapshot>>(SAVES_KEY) ?? {};
  all[slot] = snap;
  return write(SAVES_KEY, all);
}

export function deleteSave(slot: SlotId): void {
  const all = read<Record<string, Snapshot>>(SAVES_KEY) ?? {};
  delete all[slot];
  write(SAVES_KEY, all);
}

export function loadFrom(slot: SlotId): boolean {
  const snap = listSaves()[slot];
  return !!snap && applySnapshot(snap);
}

/* ---------- Spielstand als Datei ---------- */

/** Laufenden Stand als Text (JSON) für eine Datei oder die Zwischenablage */
export function exportCurrent(): string | null {
  const snap = currentSnapshot();
  return snap ? JSON.stringify({ app: 'rugby-manager', ...snap }) : null;
}

/** Dateiname: Verein und Spieldatum */
export function exportName(): string {
  const s = read<Season>(KEYS.season);
  let team = 'spielstand';
  try { if (s) team = teamById(s.user).name; } catch { /* unbekannt */ }
  return `${team.replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, '-')}-${s?.date ?? 'stand'}.rugby.json`;
}

/** Spielstand aus Text übernehmen; liefert eine Fehlermeldung oder null */
export function importText(text: string): string | null {
  let x: Snapshot | null = null;
  try { x = JSON.parse(text.trim()) as Snapshot; } catch { return 'Das ist kein gültiger Spielstand (kein JSON).'; }
  if (!valid(x)) return 'Das ist kein gültiger Spielstand.';
  return applySnapshot(x) ? null : 'Der Speicher des Browsers ist voll. Lösche alte Spielstände.';
}
