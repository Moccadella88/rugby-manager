/**
 * Aufstellungsvorlagen: Der Manager speichert Aufstellungen unter einem Namen (Stammformation, Nachwuchs, Rotation …)
 * und lädt sie später wieder. Beim Laden bleibt jeder Spieler auf seinem Platz, der noch im Kader und fit ist;
 * Lücken füllt der beste freie Spieler (repairLineup).
 */
import type { Club } from './club.ts';
import { RuleError } from './match/rules.ts';
import { repairLineup } from './league/teams.ts';
import type { Lineup, SquadPlayer } from './squad.ts';

export interface LineupTemplate { name: string; ids: string[]; /** Spieldatum beim Speichern */ at?: string }

export const MAX_TEMPLATES = 12;
export const TEMPLATE_IDEAS = ['Stammformation', 'Nachwuchs', 'Potenzial', 'Rotation', 'Pokal'];

export const templatesOf = (c: Pick<Club, 'lineups'>): LineupTemplate[] => c.lineups ?? [];

/** Vorlage speichern (gleicher Name: überschreiben) */
export function saveTemplate<C extends Club>(c: C, name: string, lineup: Lineup, at?: string): C {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!n) throw new RuleError('Gib der Vorlage einen Namen.');
  const list = templatesOf(c).filter(t => t.name.toLowerCase() !== n.toLowerCase());
  if (list.length >= MAX_TEMPLATES) throw new RuleError(`Höchstens ${MAX_TEMPLATES} Vorlagen. Lösche zuerst eine.`);
  return { ...c, lineups: [...list, { name: n, ids: [...lineup], ...(at ? { at } : {}) }] };
}

export function deleteTemplate<C extends Club>(c: C, name: string): C {
  return { ...c, lineups: templatesOf(c).filter(t => t.name !== name) };
}

/** Vorlage anwenden: Wer fehlt (abgegeben, verletzt), wird ersetzt. missing: so viele Plätze wurden neu besetzt */
export function applyTemplate(c: Club, name: string, out: ReadonlySet<string> = new Set(), score?: (p: SquadPlayer) => number): { lineup: Lineup; missing: number } {
  const t = templatesOf(c).find(x => x.name === name);
  if (!t) throw new RuleError('Diese Vorlage gibt es nicht.');
  const lineup = repairLineup(c.squad, t.ids, out, score);
  return { lineup, missing: lineup.filter((id, i) => id !== t.ids[i]).length };
}
