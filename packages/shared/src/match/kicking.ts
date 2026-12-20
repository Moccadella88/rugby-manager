/**
 * Spielintelligenz beim Kicken: Wann ein Team kickt und welchen Kick es wählt, hängt von der Feldzone,
 * der Taktik (Kickspiel, Risiko), dem Spielstand, der Restzeit und dem freien Raum hinter der Abwehr ab.
 *
 * - Eigene 22: befreien, meist direkt ins Aus (Law 18: Nur aus der eigenen 22 zählt der direkte Kick ins Aus mit Raumgewinn).
 * - Eigene Hälfte: Kicks für den Raumgewinn (lang ins Feld oder Box-Kick zum Erobern).
 * - Gegnerische Hälfte: selten, nur taktisch klug in freien Raum (Grubber, Chip, Cross-Kick).
 * - Gegnerische 22: fast nie, denn ein sauber gefangener Kick erlaubt dort eine Mark (Law 17); höchstens Grubber und Cross-Kick.
 */
import { H, MARK_LINE, OPP_22, OWN_TRY, TRY } from '../constants.ts';
import type { PlayerState, TeamId } from '../players.ts';
import type { MatchState } from './types.ts';

/** Kickspiel: Raumgewinn (viel kicken), ausgewogen, Ballbesitz (wenig kicken) */
export type KickTactic = 'territory' | 'balanced' | 'possession';
/** Risikobereitschaft: sicher, normal, mutig */
export type RiskTactic = 'safe' | 'normal' | 'bold';
export interface PlayStyle { kicking: KickTactic; risk: RiskTactic }
export const DEFAULT_STYLE: PlayStyle = { kicking: 'balanced', risk: 'normal' };

export type Zone = 'own22' | 'ownHalf' | 'oppHalf' | 'opp22';
export const ZONE_LABEL: Record<Zone, string> = { own22: 'eigene 22', ownHalf: 'eigene Hälfte', oppHalf: 'gegnerische Hälfte', opp22: 'gegnerische 22' };

/** Meter von der eigenen Mallinie (0) bis zur gegnerischen (100) */
export const progressOf = (team: TeamId, x: number): number => (team === 'h' ? x - OWN_TRY : TRY - x);
export function zoneOf(team: TeamId, x: number): Zone {
  const p = progressOf(team, x);
  return p <= 22 ? 'own22' : p <= 50 ? 'ownHalf' : p < 78 ? 'oppHalf' : 'opp22';
}

/** Spielstand aus Sicht eines Teams und Anteil der verbleibenden Spielzeit (1 = Anpfiff, 0 = Schluss) */
export function situation(s: MatchState, team: TeamId): { lead: number; left: number } {
  const lead = team === 'h' ? s.score.h - s.score.g : s.score.g - s.score.h;
  const c = s.clock, left = c ? Math.max(0, 1 - c.ms / (c.minutes * 60000)) : 1;
  return { lead, left };
}

/**
 * Taktik eines Teams in dieser Spielsituation: Wer kurz vor Schluss zurückliegt, behält den Ball und geht Risiko,
 * wer knapp führt, spielt sicher und sucht Raumgewinn (der Gegner soll weit weg vom eigenen Malfeld spielen).
 */
export function liveStyle(base: PlayStyle, s: MatchState, team: TeamId): PlayStyle {
  const { lead, left } = situation(s, team);
  if (left < 0.15 && lead < 0) return { kicking: 'possession', risk: lead < -7 ? 'bold' : base.risk === 'safe' ? 'normal' : base.risk };
  if (left < 0.15 && lead > 0 && lead <= 7) return { kicking: 'territory', risk: 'safe' };
  return base;
}

/** Gast-Taktik: fest je Verein (aus dem Namen), damit jeder Gegner seinen eigenen Stil hat */
export function guestStyle(s: MatchState): PlayStyle {
  if (s.aiTactics) return s.aiTactics;
  let h = 7;
  for (const ch of s.teamNames.g) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const kicking: KickTactic[] = ['territory', 'balanced', 'balanced', 'possession'];
  const risk: RiskTactic[] = ['safe', 'normal', 'normal', 'bold'];
  return { kicking: kicking[h % 4], risk: risk[(h >>> 3) % 4] };
}
export const homeStyle = (s: MatchState): PlayStyle => ({ kicking: s.tactics?.kicking ?? 'balanced', risk: s.tactics?.risk ?? 'normal' });

/**
 * Freier Raum hinter der Abwehr: Steht kein Gegner mindestens 12 m hinter dem Ball, ist das Hinterfeld offen
 * (Schlussmann steht mit in der Linie). Liefert auch die offenere Feldseite für einen Cross-Kick.
 */
export function backfield(s: MatchState, team: TeamId, ball: { x: number; y: number }): { open: boolean; side: number } {
  const dir = team === 'h' ? 1 : -1;
  const opp = s.players.filter(p => p.team !== team && !p.off);
  const deep = opp.filter(p => (p.x - ball.x) * dir >= 12);
  const wide = (lo: number, hi: number) => opp.filter(p => p.y >= lo && p.y <= hi && (p.x - ball.x) * dir >= 2).length;
  const side = wide(0, 15) <= wide(H - 15, H) ? 8 : H - 8;
  return { open: deep.length === 0, side };
}

const KICK_BASE: Record<Zone, number> = { own22: 0.5, ownHalf: 0.13, oppHalf: 0.035, opp22: 0.015 };
const STYLE_MULT: Record<KickTactic, number> = { territory: 1.5, balanced: 1, possession: 0.5 };

/**
 * Wahrscheinlichkeit, dass ein Team in dieser Phase kickt.
 * phase: Phasen in der Sequenz. In der eigenen Hälfte steigt die Lust zu kicken, wenn der Angriff nicht vorankommt;
 * in der gegnerischen Hälfte bleibt man geduldig und spielt Phasen.
 */
export function kickChance(zone: Zone, phase: number, style: PlayStyle, open: boolean): number {
  let p = KICK_BASE[zone] * (zone === 'own22' ? 0.7 + 0.3 * STYLE_MULT[style.kicking] : STYLE_MULT[style.kicking]);
  if (zone === 'own22' || zone === 'ownHalf') p += Math.min(0.3, phase * 0.03) * STYLE_MULT[style.kicking];
  // Taktisch kluger Kick in den freien Raum hinter einer aufgerückten Abwehr
  if (open && (zone === 'oppHalf' || zone === 'ownHalf')) p += style.risk === 'bold' ? 0.22 : style.risk === 'safe' ? 0.08 : 0.15;
  if (open && zone === 'opp22') p += style.risk === 'bold' ? 0.12 : 0.05;
  return Math.min(0.9, p);
}

export type KickKind = 'touch' | 'long' | 'box' | 'grubber' | 'chip' | 'cross';
export const KICK_WHAT: Record<KickKind, string> = {
  touch: 'kickt zur Seitenlinie',
  long: 'kickt lang in den freien Raum',
  box: 'schlägt einen hohen Box-Kick zum Erobern',
  grubber: 'setzt einen flachen Grubber hinter die Abwehr',
  chip: 'lupft einen Chip-Kick über die aufgerückte Linie',
  cross: 'schlägt einen Cross-Kick auf den Flügel',
};

/** Wahl des Kicks nach Zone, Taktik und Raum (u: Zufallszahl 0–1) */
export function pickKick(zone: Zone, style: PlayStyle, open: boolean, kicker: { n: number }, u: number, prog = 0, chaser = false): KickKind {
  const halfback = kicker.n === 9;
  // Befreiungskick: meist ins Aus, um das Spiel zu beruhigen und einen Konter zu verhindern
  if (zone === 'own22') return u < 0.8 ? 'touch' : halfback ? 'box' : 'long';
  if (zone === 'ownHalf') {
    if (open && u < 0.4) return 'long';
    if (halfback) return u < 0.8 ? 'box' : 'long';
    return style.kicking === 'territory' ? (u < 0.7 ? 'long' : 'box') : (u < 0.55 ? 'long' : u < 0.85 ? 'box' : 'grubber');
  }
  if (zone === 'oppHalf') {
    // Kurz vor der 22: Ein hoher Kick würde in der 22 landen und der Fänger ruft die Mark (Law 17). Hoch nur mit Jäger
    const near22 = prog >= 64;
    if (open) return u < 0.45 ? 'chip' : u < 0.8 || near22 ? 'grubber' : 'long';
    if (near22) return chaser && u < 0.35 ? 'cross' : 'grubber';
    return chaser && u < 0.4 ? 'box' : u < 0.75 ? 'grubber' : chaser ? 'cross' : 'grubber';
  }
  // Gegnerische 22: nur Kicks, die der Gegner nicht sauber fangen kann (keine Mark) oder ein Jäger erläuft
  return chaser && u >= 0.55 ? 'cross' : 'grubber';
}

/**
 * Ziel eines Kicks (in Angriffsrichtung dir) für Kicks aus dem Spiel. Lange Kicks landen vor der gegnerischen 22,
 * damit der Fänger keine Mark rufen kann (Law 17). Nur Grubber, Chip und Cross-Kick gehen bewusst tiefer.
 */
export function kickTarget(kind: KickKind, team: TeamId, from: { x: number; y: number }, open: { side: number }, u: () => number): { x: number; y: number } {
  const dir = team === 'h' ? 1 : -1;
  const limit = (x: number) => (team === 'h' ? Math.min(x, OPP_22 - 2) : Math.max(x, MARK_LINE + 2));
  const inGoal = (x: number) => (team === 'h' ? Math.min(x, TRY + 6) : Math.max(x, OWN_TRY - 6));
  const cy = (y: number, m = 8) => Math.max(m, Math.min(H - m, y));
  switch (kind) {
    // Befreiungskick weit ins Aus (ins Publikum): kein schneller Einwurf, das Spiel beruhigt sich
    case 'touch': return { x: from.x + dir * (28 + u() * 14), y: from.y < H / 2 ? -7 : H + 7 };
    case 'long': return { x: limit(from.x + dir * (35 + u() * 15)), y: cy(from.y + (u() - 0.5) * 30, 10) };
    case 'box': return { x: limit(from.x + dir * (20 + u() * 8)), y: cy(from.y + (u() - 0.5) * 16, 6) };
    case 'grubber': return { x: inGoal(from.x + dir * (10 + u() * 8)), y: cy(from.y + (u() - 0.5) * 14, 6) };
    case 'chip': return { x: inGoal(from.x + dir * (8 + u() * 5)), y: cy(from.y + (u() - 0.5) * 6, 5) };
    case 'cross': return { x: inGoal(from.x + dir * (12 + u() * 10)), y: open.side + (u() - 0.5) * 4 };
  }
}

/**
 * Straftritt: aufs Tor, ins Aus (Lineout mit Maul-Chance) oder schnell ausführen (Tap).
 * dist: Entfernung zu den Stangen, zone: Feldzone. Wer kurz vor Schluss mehr als 3 Punkte zurückliegt, braucht einen Versuch.
 */
export function penaltyChoice(s: MatchState, team: TeamId, zone: Zone, dist: number, style: PlayStyle): 'goal' | 'touch' | 'tap' {
  const { lead, left } = situation(s, team);
  const late = left < 0.15;
  if (late && lead < -3) return zone === 'opp22' && style.risk !== 'safe' ? 'tap' : 'touch';
  if (dist > 42 || zone === 'own22' || zone === 'ownHalf') return 'touch';
  // Mutige Teams gehen nahe am Malfeld auf den Versuch (Lineout und Maul), solange es nicht eng um 3 Punkte geht
  if (zone === 'opp22' && style.risk === 'bold' && !(late && lead >= 0 && lead < 3)) return 'touch';
  return 'goal';
}

/**
 * Jäger: ein schneller Mitspieler (Flügel, Schlussmann, Center) in der Nähe der Zielseite, der den hohen Ball erlaufen kann.
 * Ohne Jäger gibt ein hoher Kick den Ball nur ab und riskiert die Mark des Fängers.
 */
export function hasChaser(s: MatchState, team: TeamId, ball: { x: number; y: number }, side: number): boolean {
  const dir = team === 'h' ? 1 : -1;
  return s.players.some(p => p.team === team && !p.off && (p.n === 11 || p.n === 14 || p.n === 15 || p.n === 13) && p.spd >= 8
    && Math.abs(p.y - side) <= 20 && (p.x - ball.x) * dir >= -4);
}

/** Kicker für taktische Kicks: wer den Ball hat, sonst bevorzugt die 10 */
export const kicksWell = (p: PlayerState): boolean => p.n === 9 || p.n === 10 || p.n === 12 || p.n === 15;
