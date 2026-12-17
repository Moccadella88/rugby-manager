/**
 * Spielzüge (Set-Plays) und Pod-System: Regeln und Prüfungen, die Client und Server gleich anwenden.
 */
import { dist } from '../geometry.ts';
import { passRange, type PlayerState, type TeamId } from '../players.ts';
import { RuleError, canPass, findPlayer, type MenuAction } from './rules.ts';
import type { MatchState, SetPlay } from './types.ts';

/** Loop: Partner höchstens so weit weg (kurzer Pass, damit das Herumlaufen klappt). */
export const LOOP_MAX = 12;
/** Crosslauf: Partner höchstens so weit weg. */
export const CROSS_MAX = 10;

/**
 * Pods im 1-3-3-1: zwei Dreiergruppen in der Mitte, je ein Stürmer an den Rändern (6 und 7).
 * Der erste Spieler ist der Pod-Führer, der den Ball vom Gedrängehalb bekommt.
 */
export const POD_GROUPS: readonly (readonly number[])[] = [[2, 1, 3], [8, 4, 5]];

/** Teamskill ab dem das Pod-System freigeschaltet ist (Mittel aller Fertigkeitswerte 0–3 der Spieler auf dem Feld). */
export const POD_SKILL_MIN = 1.6;
/**
 * Demo: Pods sind immer aktiv. Für später: auf false setzen, dann entscheidet der Teamskill
 * (siehe podSystem), z. B. Profi-Teams ja, schwache Breitensport-Teams nein.
 */
export const DEMO_PODS_ALWAYS = true;

const SKILLS = ['str', 'tck', 'pas', 'kck', 'sst', 'bsi', 'fng'] as const;

/** Teamskill: Mittelwert aller Fertigkeitswerte (ohne Tempo) der Spieler auf dem Feld, eine Nachkommastelle. */
export function teamSkill(players: PlayerState[]): number {
  const ps = players.filter(p => !p.off);
  if (!ps.length) return 0;
  const sum = ps.reduce((a, p) => a + SKILLS.reduce((b, k) => b + p[k], 0), 0);
  return Math.round((sum / (ps.length * SKILLS.length)) * 10) / 10;
}

export interface PodSystemInfo {
  skill: number;
  min: number;
  /** Teamskill reicht aus */
  unlocked: boolean;
  /** Pods werden tatsächlich gespielt (Demo: immer) */
  active: boolean;
}

export function podSystem(s: MatchState, team: TeamId = 'h'): PodSystemInfo {
  const skill = teamSkill(s.players.filter(p => p.team === team));
  const unlocked = skill >= POD_SKILL_MIN;
  return { skill, min: POD_SKILL_MIN, unlocked, active: DEMO_PODS_ALWAYS || unlocked };
}

/** Pod, zu dem ein Spieler gehört (Spieler-IDs, Führer zuerst), sonst null. */
export function podOf(id: string): string[] | null {
  const n = Number(id.slice(1));
  const g = POD_GROUPS.find(p => p.includes(n));
  return g ? g.map(k => id[0] + k) : null;
}

/** Freier Ballbesitz für Heim: kein Kontakt, kein Frei- oder Straftritt. */
export function canStartPlay(s: MatchState): boolean {
  const c = s.players.find(p => p.id === s.carrier);
  const f = s.flags;
  return !!c && c.team === 'h' && !c.off && s.ball.held === c.id && !f.contact && !f.pen && !f.fk;
}

export const loopPartners = (s: MatchState): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => canPass(c, p) && dist(c, p) <= Math.min(LOOP_MAX, passRange(c)));
};

export const crossPartners = (s: MatchState): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => canPass(c, p) && dist(c, p) <= CROSS_MAX);
};

/** Mögliche Empfänger außen beim Dummy mit Pass (nicht der Crossläufer). */
export const dummyPassTargets = (s: MatchState, partner: string): PlayerState[] => {
  const c = findPlayer(s, s.carrier);
  return s.players.filter(p => p.id !== partner && canPass(c, p));
};

/** Aktive Pods, wenn der Gedrängehalb nach dem Ruck den Ball hat. */
export function activePods(s: MatchState): string[][] {
  const f = s.flags;
  if (!f.pods || !canStartPlay(s)) return [];
  return f.pods;
}

/** Empfänger für Pop-Pass (Pod-Partner) oder Pass hinter den Pod (Hintermannschaft). */
export function podTargets(s: MatchState, pod: number, option: 'pop' | 'back'): PlayerState[] {
  const ids = activePods(s)[pod];
  if (!ids) return [];
  const lead = findPlayer(s, ids[0]);
  if (option === 'pop') return ids.slice(1).map(id => findPlayer(s, id)).filter(p => !p.off);
  return s.players.filter(p => p.team === 'h' && !p.off && p.n >= 9 && p.id !== s.carrier && p.x <= lead.x + 0.5 && dist(lead, p) <= passRange(lead) + 2);
}

/** Prüft einen Spielzug. Wirft RuleError mit deutscher Meldung. */
export function validateSetPlay(s: MatchState, sp: SetPlay): SetPlay {
  if (!canStartPlay(s)) throw new RuleError('Spielzüge gehen nur bei eigenem Ballbesitz ohne Kontakt, Frei- oder Penalty.');
  const has = (list: PlayerState[], id?: string) => !!id && list.some(p => p.id === id);
  switch (sp.play) {
    case 'loop':
      if (!has(loopPartners(s), sp.partner)) throw new RuleError(`Loop: Partner muss neben oder hinter dem Ballträger stehen, höchstens ${LOOP_MAX} m entfernt.`);
      return { play: 'loop', partner: sp.partner };
    case 'cross':
      if (!has(crossPartners(s), sp.partner)) throw new RuleError(`Crosslauf: Partner muss neben oder hinter dem Ballträger stehen, höchstens ${CROSS_MAX} m entfernt.`);
      if (!['give', 'dummy', 'dummyPass'].includes(sp.option)) throw new RuleError('Unbekannte Crosslauf-Option.');
      if (sp.option === 'dummyPass') {
        if (!has(dummyPassTargets(s, sp.partner), sp.to)) throw new RuleError('Dummy mit Pass: Wähle einen anspielbaren Mitspieler außen.');
        return { play: 'cross', partner: sp.partner, option: 'dummyPass', to: sp.to };
      }
      return { play: 'cross', partner: sp.partner, option: sp.option };
    case 'pod': {
      const pods = activePods(s);
      if (!pods.length) throw new RuleError('Pod-Spielzüge gibt es direkt nach einem gewonnenen Ruck.');
      if (s.carrier !== 'h9') throw new RuleError('Den Pod-Spielzug startet der Scrum-half.');
      if (!Number.isInteger(sp.pod) || !pods[sp.pod]) throw new RuleError('Diesen Pod gibt es nicht.');
      if (sp.option === 'crash') return { play: 'pod', pod: sp.pod, option: 'crash' };
      if (sp.option !== 'pop' && sp.option !== 'back') throw new RuleError('Unbekannte Pod-Option.');
      if (!has(podTargets(s, sp.pod, sp.option), sp.to)) throw new RuleError(sp.option === 'pop' ? 'Pop-Pass nur auf einen Partner im Pod.' : 'Pass hinter den Pod: Wähle einen Spieler der Hintermannschaft hinter dem Pod.');
      return { play: 'pod', pod: sp.pod, option: sp.option, to: sp.to };
    }
  }
  throw new RuleError('Unbekannter Spielzug.');
}

/** Spielzug-Knöpfe für die Aktionsleiste, wenn genau der Ballträger ausgewählt ist. */
export function setPlayActions(s: MatchState, ids: string[]): MenuAction[] {
  if (ids.length !== 1 || ids[0] !== s.carrier || !canStartPlay(s)) return [];
  const out: MenuAction[] = [];
  const pods = activePods(s);
  if (pods.length && s.carrier === 'h9') pods.forEach((g, i) => out.push({ id: `pod_${i}`, label: `Pod ${g.map(id => id.slice(1)).join('-')}` }));
  if (loopPartners(s).length) out.push({ id: 'play_loop', label: 'Spielzug: Loop' });
  if (crossPartners(s).length) out.push({ id: 'play_cross', label: 'Spielzug: Crosslauf' });
  return out;
}
