/**
 * Mannschaftskapitän: Die Mannschaft wählt ihn (Führungsspieler, Erfahrung, Disziplin, Übersicht, Alter).
 * Der Trainer kann einen anderen einsetzen. Gegen den Willen der Mannschaft sinkt die Moral: alle −8,
 * der gewählte Kapitän −15. Wer später zur Wahl der Mannschaft zurückkehrt, gewinnt etwas Moral zurück (+3).
 */
import { xpLevel, type Club } from '../club.ts';
import { RuleError } from '../match/rules.ts';

export interface Captain { id: string; /** Wahl der Mannschaft (beim letzten Wahlgang) */ elected: string; /** Vom Trainer gegen die Wahl eingesetzt */ imposed?: boolean }

export const CAPTAIN_TEAM_MALUS = 8, CAPTAIN_SNUB_MALUS = 15, CAPTAIN_BACK_BONUS = 3;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Ansehen in der Kabine: so stimmt die Mannschaft ab */
export function captainScore(c: Club, id: string): number {
  const p = c.squad.players.find(x => x.id === id), d = c.dev[id], r = c.rt[id];
  if (!p || !d) return -1;
  return (p.traits?.includes('leader') ? 25 : 0) + xpLevel(d.xp ?? 0).level * 6 + (r?.dis ?? 50) * 0.4 + (r?.vis ?? 50) * 0.2
    + clamp(d.age ?? p.age ?? 24, 18, 34) * 0.5 + (p.pc ? 8 : 0) - (d.wants ? 15 : 0) - ((d.morale ?? 60) < 35 ? 10 : 0);
}

/** Kandidaten nach Stimmen der Mannschaft (bester zuerst) */
export const captainVote = (c: Club): string[] =>
  c.squad.players.map(p => p.id).filter(id => c.dev[id]).sort((a, b) => captainScore(c, b) - captainScore(c, a));

export const captainOf = (c: Pick<Club, 'captain' | 'squad'>): Captain | null =>
  c.captain && c.squad.players.some(p => p.id === c.captain!.id) ? c.captain : null;

/**
 * Ohne (gültigen) Kapitän wählt die Mannschaft: neuer Stand, abgegebener Kapitän, neue Saison (fresh).
 * Unverändert: dasselbe Objekt.
 */
export function ensureCaptain<C extends Club>(c: C, fresh = false): C {
  if (!fresh && captainOf(c) && c.squad.players.some(p => p.id === c.captain!.elected)) return c;
  const id = captainVote(c)[0];
  if (!id) return c;
  // Hält der Trainer an seinem eingesetzten Kapitän fest, bleibt er, die Wahl der Mannschaft wird nur aktualisiert
  const keep = !fresh && captainOf(c);
  return { ...c, captain: keep ? { ...keep, elected: id, imposed: keep.id !== id } : { id, elected: id } };
}

/** Kapitän bestimmen. Gegen die Wahl der Mannschaft: Moral sinkt. Liefert den Verein und eine Meldung. */
export function setCaptain<C extends Club>(c0: C, id: string): { club: C; text: string } {
  const c = ensureCaptain(c0);
  const cur = captainOf(c)!, p = c.squad.players.find(x => x.id === id);
  if (!p) throw new RuleError('Diesen Spieler gibt es nicht im Kader.');
  if (cur.id === id) return { club: c, text: `${p.name} ist schon Kapitän.` };
  const dev = { ...c.dev };
  const mood = (pid: string, dm: number) => { if (dev[pid]) dev[pid] = { ...dev[pid], morale: clamp((dev[pid].morale ?? 60) + dm, 0, 100) }; };
  const elected = c.squad.players.find(x => x.id === cur.elected);
  if (id === cur.elected) {
    for (const q of c.squad.players) mood(q.id, CAPTAIN_BACK_BONUS);
    return { club: { ...c, dev, captain: { id, elected: id } }, text: `${p.name} ist wieder Kapitän, wie es die Mannschaft wollte (+${CAPTAIN_BACK_BONUS} Moral).` };
  }
  // Nur der erste Bruch mit der Wahl kostet Moral; ein Wechsel zwischen eigenen Kandidaten kostet nichts weiter
  if (!cur.imposed) {
    for (const q of c.squad.players) mood(q.id, q.id === cur.elected ? -CAPTAIN_SNUB_MALUS : -CAPTAIN_TEAM_MALUS);
  }
  const text = cur.imposed
    ? `${p.name} ist neuer Kapitän. Die Mannschaft hätte weiter lieber ${elected?.name ?? 'ihren Kandidaten'}.`
    : `${p.name} ist Kapitän gegen den Willen der Mannschaft, die ${elected?.name ?? 'einen anderen'} gewählt hatte: Moral −${CAPTAIN_TEAM_MALUS} für alle, ${elected?.name ?? 'der Gewählte'} −${CAPTAIN_SNUB_MALUS}.`;
  return { club: { ...c, dev, captain: { id, elected: cur.elected, imposed: true } }, text };
}
