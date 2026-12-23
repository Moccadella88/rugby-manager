/**
 * Sondertraining: zusätzliche Einheiten für einzelne Spieler, neben dem Vereinstraining.
 * Ziel ist eine neue Spezialität (Stärke), das Abtrainieren einer Schwäche, ein einzelner Wert
 * oder die schwache Hand bzw. der schwache Fuß. Jede Einheit kostet Frische und Geld (Sondertrainer),
 * der Fortschritt hängt von Alter, Moral, Trainingsfleiß und dem passenden Trainer im Stab ab.
 * Abgerechnet wird sonntags mit dem Wochenabschluss.
 */
import { clamp } from '../geometry.ts';
import { POSITION_WEIGHT, RATING_KEYS } from '../players.ts';
import { Rng } from '../rng.ts';
import { TRAIN_LABEL, WEAK_GAIN, moraleTrain, unitGain, SESSION_FACTOR, type Club, type TrainKey } from '../club.ts';
import { TRAITS, conflicts, traitFits, trainFactor, injuryFactor, type TraitId } from '../traits.ts';
import { memberOf, staffOf } from './staff.ts';
import type { Season, SeasonEvent } from './season.ts';

export type SpecialGoal =
  | { kind: 'trait'; trait: TraitId }
  | { kind: 'fix'; trait: TraitId }
  | { kind: 'value'; key: TrainKey }
  | { kind: 'weak'; side: 'hand' | 'foot' };

export interface Special {
  goal: SpecialGoal;
  /** Zusätzliche Einheiten pro Woche (1 bis 3) */
  sessions: number;
  /** Fortschritt 0–100 (Spezialität, Schwäche, schwache Seite) */
  progress: number;
  /** Begonnen am (ISO-Datum) */
  since: string;
}

/** Kosten je Zusatzeinheit in T€ (Sondertrainer, Platz, Material) */
export const SPECIAL_COST = 3;
/** Frische-Verlust je Zusatzeinheit (%) */
export const SPECIAL_FRESH = 4;
/** Gleichzeitig höchstens so viele Spieler im Sondertraining */
export const SPECIAL_MAX = 8;
export const SPECIAL_SESSIONS = [1, 2, 3] as const;
/** Höchstens so viele Stärken je Spieler */
export const MAX_STRENGTHS = 3;
/** Fortschritt je Einheit: neue Spezialität bzw. Schwäche abtrainieren (vor Alter, Moral, Fleiß und Trainer) */
const TRAIT_RATE = 6, FIX_RATE = 5;
/** Kopfsache: diese Schwächen lassen sich nur langsam abtrainieren (Sportpsychologe hilft) */
const MENTAL: TraitId[] = ['hothead', 'nervous', 'diva', 'lazy', 'selfish'];
/** Nicht trainierbar: Führung entsteht nicht im Sondertraining, Konstitution kaum */
const NOT_TRAINABLE: TraitId[] = ['leader', 'iron'];

const ageRate = (age: number) => (age <= 21 ? 1.3 : age <= 25 ? 1.1 : age <= 29 ? 1 : age <= 32 ? 0.75 : 0.5);

export const specialOf = (c: Club, id: string): Special | undefined => c.special?.[id];

/** Was ein Spieler im Sondertraining angehen kann */
export function specialOptions(c: Club, id: string): { develop: TraitId[]; fix: TraitId[]; values: TrainKey[]; weak: ('hand' | 'foot')[] } {
  const p = c.squad.players.find(x => x.id === id);
  if (!p) return { develop: [], fix: [], values: [], weak: [] };
  const own = p.traits ?? [], strengths = own.filter(t => !TRAITS[t].weak).length;
  const holder = { natural: p.natural, rt: c.rt[id] ?? p.rt, ht: p.ht, name: p.name };
  const develop = strengths >= MAX_STRENGTHS ? [] : (Object.keys(TRAITS) as TraitId[]).filter(t =>
    !TRAITS[t].weak && !own.includes(t) && !NOT_TRAINABLE.includes(t) && !own.some(o => !TRAITS[o].weak && conflicts(o, t)) && traitFits(t, holder));
  const fix = own.filter(t => TRAITS[t].weak);
  // Werte nach Bedeutung für die Position, die schwächsten zuerst
  const w = POSITION_WEIGHT[p.natural] ?? [];
  const rt = c.rt[id] ?? p.rt!;
  const values = ([...RATING_KEYS, 'cond'] as TrainKey[]).sort((a, b) => {
    const va = a === 'cond' ? c.dev[id]?.cond ?? 60 : rt[a], vb = b === 'cond' ? c.dev[id]?.cond ?? 60 : rt[b];
    const wa = a === 'cond' ? 1 : w[RATING_KEYS.indexOf(a)] ?? 1, wb = b === 'cond' ? 1 : w[RATING_KEYS.indexOf(b)] ?? 1;
    return va - wa * 10 - (vb - wb * 10);
  });
  const d = c.dev[id], weak: ('hand' | 'foot')[] = [];
  if ((p.hand ?? 'R') !== 'B' && (d?.weak?.hand ?? 0) < 100) weak.push('hand');
  if ((p.foot ?? 'R') !== 'B' && (d?.weak?.foot ?? 0) < 100) weak.push('foot');
  return { develop, fix, values, weak };
}

export const goalLabel = (g: SpecialGoal): string =>
  g.kind === 'trait' ? `Spezialität „${TRAITS[g.trait].label}“`
  : g.kind === 'fix' ? `Schwäche „${TRAITS[g.trait].label}“ abtrainieren`
  : g.kind === 'value' ? `${TRAIN_LABEL[g.key]} gezielt`
  : g.side === 'hand' ? 'Schwache Hand' : 'Schwacher Fuß';

/** Sondertraining ansetzen oder ändern. Wirft bei unpassendem Ziel. */
export function setSpecial(c: Club, id: string, goal: SpecialGoal, sessions: number, date: string): Club {
  const p = c.squad.players.find(x => x.id === id);
  if (!p) throw new Error('Der Spieler steht nicht im Kader.');
  const n = clamp(Math.round(sessions), 1, 3);
  const o = specialOptions(c, id);
  const ok = goal.kind === 'trait' ? o.develop.includes(goal.trait) : goal.kind === 'fix' ? o.fix.includes(goal.trait)
    : goal.kind === 'value' ? o.values.includes(goal.key) : o.weak.includes(goal.side);
  if (!ok) throw new Error(goal.kind === 'trait' ? 'Diese Spezialität passt nicht zu Position und Werten des Spielers.' : 'Dieses Ziel gibt es für den Spieler nicht.');
  const cur = c.special?.[id];
  if (!cur && Object.keys(c.special ?? {}).length >= SPECIAL_MAX) throw new Error(`Höchstens ${SPECIAL_MAX} Spieler gleichzeitig im Sondertraining.`);
  const same = cur && JSON.stringify(cur.goal) === JSON.stringify(goal);
  const progress = same ? cur.progress : goal.kind === 'weak' ? (c.dev[id]?.weak?.[goal.side] ?? 0) : 0;
  return { ...c, special: { ...(c.special ?? {}), [id]: { goal, sessions: n, progress, since: same ? cur.since : date } } };
}

export function stopSpecial(c: Club, id: string): Club {
  const sp = { ...(c.special ?? {}) };
  delete sp[id];
  return { ...c, special: sp };
}

/** Faktor des passenden Trainers im Stab (Sturm-, Hintermannschafts-, Athletiktrainer, Sportpsychologe): 1 bis 1,3 */
function coachFactor(c: Club, s: Pick<Season, 'user' | 'league' | 'date' | 'seed'>, natural: number, g: SpecialGoal): number {
  const st = staffOf(c.fin, s);
  const role = g.kind === 'fix' && MENTAL.includes(g.trait) ? 'psych'
    : g.kind === 'value' && (g.key === 'cond' || g.key === 'str' || g.key === 'spd') ? 'sc'
    : natural <= 8 ? 'forwards' : 'backs';
  const m = memberOf(st, role) ?? memberOf(st, 'assistant');
  return 1 + (m ? m.skill / 100 : 0) * 0.3;
}

/** Fortschritt pro Woche (Vorschau für die Anzeige) */
export function specialRate(c: Club, s: Pick<Season, 'user' | 'league' | 'date' | 'seed'>, id: string, sp: Special): number {
  const p = c.squad.players.find(x => x.id === id), d = c.dev[id];
  if (!p || !d) return 0;
  const g = sp.goal;
  const base = g.kind === 'trait' ? TRAIT_RATE : g.kind === 'fix' ? FIX_RATE * (MENTAL.includes(g.trait) ? 0.7 : 1) : g.kind === 'weak' ? WEAK_GAIN * 2.5 : 0;
  return Math.round(base * sp.sessions * ageRate(d.age) * trainFactor(p) * moraleTrain(d) * coachFactor(c, s, p.natural, g) * 10) / 10;
}

/** Wochenabschluss: Fortschritt, Frische, Kosten, kleine Verletzungsgefahr. Fertige Ziele enden mit einer Meldung. */
export function specialWeek(club: Club, s: Season): { club: Club; events: Omit<SeasonEvent, 'id'>[] } {
  if (!Object.keys(club.special ?? {}).length) return { club, events: [] };
  const c: Club = structuredClone(club);
  const entries = Object.entries(c.special!);
  const events: Omit<SeasonEvent, 'id'>[] = [];
  const rng = new Rng((c.rng ^ 0x5bec) >>> 0);
  let sessions = 0;
  for (const [id, sp] of entries) {
    const p = c.squad.players.find(x => x.id === id), d = c.dev[id];
    if (!p || !d) { delete c.special![id]; continue; }
    if (d.injury) continue;
    sessions += sp.sessions;
    d.fresh = Math.max(0, d.fresh - SPECIAL_FRESH * sp.sessions);
    if (rng.next() < 0.002 * sp.sessions * injuryFactor(p)) {
      d.injury = { what: 'Zerrung im Sondertraining', weeks: 1 + Math.floor(rng.next() * 2) };
      events.push({ date: s.date, kind: 'player', title: 'Verletzung im Sondertraining', text: `${p.name} hat sich im Sondertraining eine Zerrung zugezogen (${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'}). Das Sondertraining ruht so lange.`, pause: true, players: [id] });
      continue;
    }
    const g = sp.goal;
    if (g.kind === 'value') {
      const k = g.key, v = k === 'cond' ? d.cond : c.rt[id][k];
      const gain = unitGain(d, v, k, sp.sessions * SESSION_FACTOR * trainFactor(p) * moraleTrain(d) * coachFactor(c, s, p.natural, g), k === 'cond' || k === 'str');
      if (k === 'cond') d.cond = clamp(d.cond + gain, 1, 100); else c.rt[id][k] = clamp(c.rt[id][k] + gain, 1, 100);
      d.peak[k] = Math.max(d.peak[k] ?? 0, k === 'cond' ? d.cond : c.rt[id][k]);
      sp.progress = Math.round((sp.progress + gain) * 100) / 100;
      continue;
    }
    sp.progress = Math.min(100, sp.progress + specialRate(c, s, id, sp));
    if (g.kind === 'weak') {
      d.weak = { hand: d.weak?.hand ?? 0, foot: d.weak?.foot ?? 0 };
      d.weak[g.side] = Math.round(sp.progress);
    }
    if (sp.progress < 100) continue;
    // Ziel erreicht
    const sq = c.squad.players.find(x => x.id === id)!;
    if (g.kind === 'trait') sq.traits = [...(sq.traits ?? []).filter(t => !conflicts(t, g.trait)), g.trait];
    if (g.kind === 'fix') sq.traits = (sq.traits ?? []).filter(t => t !== g.trait);
    d.morale = clamp((d.morale ?? 60) + 4, 0, 100);
    events.push({ date: s.date, kind: 'player', title: `Sondertraining geschafft: ${p.name}`, pause: true, players: [id],
      text: g.kind === 'trait' ? `${p.name} hat sich die Spezialität „${TRAITS[g.trait].label}“ erarbeitet: ${TRAITS[g.trait].info}`
        : g.kind === 'fix' ? `${p.name} hat die Schwäche „${TRAITS[g.trait].label}“ abgelegt.`
        : `${p.name} ist jetzt mit ${g.side === 'hand' ? 'beiden Händen' : 'beiden Füßen'} gleich gut.` });
    delete c.special![id];
  }
  const cost = sessions * SPECIAL_COST;
  if (cost && c.fin) c.fin = { ...c.fin, balance: Math.round((c.fin.balance - cost) * 10) / 10, ledger: [{ date: s.date, text: `Sondertraining (${sessions} Einheiten)`, amount: -cost }, ...c.fin.ledger].slice(0, 80) };
  return { club: c, events };
}
