/**
 * Scouting: Werte fremder Spieler kennt der Verein nur ungefähr (Spanne von 15 Punkten, der echte Wert liegt irgendwo darin).
 * Ein Scout beobachtet entweder eine Mannschaft (Spielstil und Teamwerte, alle Spannen werden etwas kleiner)
 * oder einen einzelnen Spieler (sehr genau, die Mannschaft dabei nur grob).
 */
import { RuleError } from '../match/rules.ts';
import { RATING_KEYS, type RatingKey } from '../players.ts';
import { overall, type SquadPlayer } from '../squad.ts';
import type { Club } from '../club.ts';
import { memberOf, staffOf } from './staff.ts';
import type { Season } from './season.ts';
import { leagueSquad, teamById } from './teams.ts';

/** Breite der Spanne ohne Scouting */
export const RANGE = 15;

export type ScoutTask = { kind: 'team'; team: string } | { kind: 'player'; team: string; name: string };
export interface ScoutState {
  /** Wissen über Mannschaften 0–1 */
  teams: Record<string, number>;
  /** Wissen über einzelne Spieler 0–1 (Schlüssel „verein:name“) */
  players: Record<string, number>;
  task?: ScoutTask | null;
  /** Letzte Berichte, neueste zuerst */
  reports?: { date: string; text: string }[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
export const playerKey = (team: string, name: string): string => `${team}:${name}`;
export const scoutOf = (c: Club): ScoutState => c.scout ?? { teams: {}, players: {} };

/** Wissen über eine Mannschaft (eigener Verein: alles) */
export const teamKnowledge = (c: Club, s: Pick<Season, 'user'>, team: string): number => (team === s.user ? 1 : clamp(scoutOf(c).teams[team] ?? 0, 0, 1));
/** Wissen über einen Spieler: eigenes Scouting, sonst ein Teil des Mannschaftswissens */
export function playerKnowledge(c: Club, s: Pick<Season, 'user'>, team: string, name: string): number {
  if (team === s.user) return 1;
  const sc = scoutOf(c);
  return clamp(Math.max(sc.players[playerKey(team, name)] ?? 0, (sc.teams[team] ?? 0) * 0.6), 0, 1);
}

export interface Estimate { lo: number; hi: number; exact: boolean }
/** Spanne um einen echten Wert: Breite nach Wissen, Lage fest je Spieler und Wert (der echte Wert liegt immer darin) */
export function estimate(v: number, know: number, key: string): Estimate {
  const w = Math.round(RANGE * (1 - clamp(know, 0, 1)));
  if (w <= 0) return { lo: Math.round(v), hi: Math.round(v), exact: true };
  const off = hash(key) % (w + 1);
  let lo = Math.round(v) - off, hi = lo + w;
  if (lo < 1) { hi += 1 - lo; lo = 1; }
  if (hi > 100) { lo -= hi - 100; hi = 100; }
  return { lo: Math.max(1, lo), hi, exact: false };
}
export const estText = (e: Estimate): string => (e.exact ? String(e.lo) : `${e.lo}–${e.hi}`);

/** Geschätzte Werte eines fremden Spielers */
export function playerEstimate(c: Club, s: Pick<Season, 'user'>, team: string, p: SquadPlayer): { know: number; overall: Estimate; rt: Record<RatingKey, Estimate> } {
  const know = playerKnowledge(c, s, team, p.name), key = playerKey(team, p.name);
  const rt = Object.fromEntries(RATING_KEYS.map(k => [k, estimate(p.rt?.[k] ?? 50, know, `${key}:${k}`)])) as Record<RatingKey, Estimate>;
  return { know, overall: estimate(overall(p), know, `${key}:ovr`), rt };
}

/** Geschätzte Teamwerte (Stärke, Sturm, Backs, Bank) */
export const teamEstimate = (c: Club, s: Pick<Season, 'user'>, team: string, v: number, what: string): Estimate => estimate(v, teamKnowledge(c, s, team), `${team}:${what}`);

/** Spielstil einer Mannschaft aus ihrem Kader (Beschreibung des Scouts) */
export function playStyle(team: string): string[] {
  const sq = leagueSquad(team, 'g').players.slice(0, 23);
  const avg = (ns: number[], k: RatingKey) => { const ps = sq.filter(p => ns.includes(p.natural)); return ps.length ? ps.reduce((a, p) => a + (p.rt?.[k] ?? 50), 0) / ps.length : 50; };
  const out: string[] = [];
  const pack = avg([1, 2, 3, 4, 5, 6, 7, 8], 'str'), backsSpd = avg([11, 13, 14, 15], 'spd'), kick = avg([9, 10, 15], 'kck'), tck = avg([6, 7, 8, 12, 13], 'tck'), cre = avg([9, 10, 12], 'cre'), dis = sq.reduce((a, p) => a + (p.rt?.dis ?? 50), 0) / Math.max(1, sq.length);
  out.push(pack >= 75 ? 'Schwerer Sturm: sucht das Gedränge und Pick-and-Go nahe am Ruck.' : pack <= 60 ? 'Leichter Sturm: meidet lange Phasen im engen Kontakt.' : 'Ausgewogener Sturm.');
  out.push(backsSpd >= 85 ? 'Sehr schnelle Hintermannschaft: gefährlich über die Außen und nach Kontern.' : backsSpd <= 70 ? 'Hintermannschaft eher langsam: lieber über Centre und Kick-Chase.' : 'Hintermannschaft mit normalem Tempo.');
  out.push(kick >= 72 ? 'Starkes Kickspiel: viel Territorium über den Fuß, gute Kicker für Straftritte.' : 'Kickspiel nur durchschnittlich: spielt Bälle eher aus der Hand.');
  out.push(tck >= 75 ? 'Harte Verteidigung mit sicheren Tacklern.' : 'Verteidigung mit Lücken im Tackle.');
  out.push(cre >= 70 ? 'Kreative Halbspieler: rechnet mit Überraschungen in den Spielzügen.' : 'Eher vorhersehbare Spielzüge.');
  out.push(dis <= 52 ? 'Neigt zu Straftritten: Disziplin ist eine Schwäche.' : 'Diszipliniert, wenige Straftritte.');
  return out;
}

/** Scout beauftragen (null: Auftrag beenden) */
export function setScoutTask(c: Club, s: Pick<Season, 'user' | 'league' | 'date' | 'seed'>, task: ScoutTask | null): Club {
  if (task && !memberOf(staffOf(c.fin, s), 'scout')) throw new RuleError('Du hast keinen Scout. Stelle unter „Mitarbeiter“ einen Scout ein.');
  if (task && task.team === s.user) throw new RuleError('Die eigene Mannschaft kennst du schon genau.');
  return { ...c, scout: { ...scoutOf(c), task } };
}

export const taskLabel = (t: ScoutTask): string => (t.kind === 'team' ? `beobachtet ${teamById(t.team).name}` : `beobachtet ${t.name} (${teamById(t.team).name})`);

/** Wochenarbeit des Scouts (sonntags): Wissen wächst mit seiner Kompetenz */
export function scoutWeek(c: Club, s: Pick<Season, 'user' | 'league' | 'date' | 'seed'>): { club: Club; text: string | null } {
  const sc = scoutOf(c), m = memberOf(staffOf(c.fin, s), 'scout');
  if (!m || !sc.task) return { club: c, text: null };
  const t = sc.task, skill = m.skill / 100;
  const teams = { ...sc.teams }, players = { ...sc.players };
  let text: string;
  if (t.kind === 'team') {
    teams[t.team] = clamp((teams[t.team] ?? 0) + 0.25 + skill * 0.3, 0, 1);
    text = `Scout ${m.name} hat ${teamById(t.team).name} beobachtet: Spielstil und Teamwerte sind jetzt genauer (${Math.round(teams[t.team] * 100)} % Kenntnis).`;
  } else {
    const k = playerKey(t.team, t.name);
    players[k] = clamp((players[k] ?? 0) + 0.35 + skill * 0.4, 0, 1);
    teams[t.team] = clamp((teams[t.team] ?? 0) + 0.05 + skill * 0.05, 0, 1);
    text = players[k] >= 1 ? `Scout ${m.name}: Bericht über ${t.name} ist fertig, alle Werte sind genau bekannt.` : `Scout ${m.name} hat ${t.name} beobachtet (${Math.round(players[k] * 100)} % Kenntnis).`;
  }
  const done = t.kind === 'player' && (players[playerKey(t.team, t.name)] ?? 0) >= 1;
  return { club: { ...c, scout: { teams, players, task: done ? null : t, reports: [{ date: s.date, text }, ...(sc.reports ?? [])].slice(0, 20) } }, text };
}
