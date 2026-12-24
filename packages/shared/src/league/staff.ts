/**
 * Mitarbeiterstab: Trainer und Betreuer mit Kompetenz (20 bis 95) und Gehalt.
 * Kompetenz 50 ist Durchschnitt (kein Bonus), darüber gibt es Boni, darunter Abzüge. Fehlt eine Pflichtstelle
 * (Cheftrainer, Arzt, Physiotherapeut), kostet das spürbar. Wirkung: Trainingseffizienz je Bereich,
 * Verletzungsanfälligkeit, Verletzungsdauer, Regeneration und Stimmung.
 */
import { RuleError } from '../match/rules.ts';
import { Rng } from '../rng.ts';
import type { Finances } from './finance.ts';
import type { Season } from './season.ts';
import { costScale, stadiumOf } from './stadium.ts';
import type { Manager } from './manager.ts';

export type StaffRole = 'head' | 'assistant' | 'forwards' | 'backs' | 'sc' | 'analyst' | 'doctor' | 'physio' | 'psych' | 'scout';
export const STAFF_ROLES: StaffRole[] = ['head', 'assistant', 'forwards', 'backs', 'sc', 'analyst', 'doctor', 'physio', 'psych', 'scout'];

export interface RoleDef { label: string; effect: string; /** Gehaltsgewicht */ pay: number; /** Pflichtstelle (fehlt: Abzug) */ core?: boolean }
export const ROLE_DEF: Record<StaffRole, RoleDef> = {
  head: { label: 'Cheftrainer', effect: 'Trainingseffizienz in allen Bereichen', pay: 2.6, core: true },
  assistant: { label: 'Co-Trainer', effect: 'Trainingseffizienz in allen Bereichen (kleiner)', pay: 1.2 },
  forwards: { label: 'Sturmtrainer', effect: 'Standards, Gedränge und Gasse, Kontakt und Pods', pay: 1 },
  backs: { label: 'Hintermannschaftstrainer', effect: 'Ballhandling, Kicken und Spielzüge', pay: 1 },
  sc: { label: 'Athletiktrainer', effect: 'Kondition, Kraft und Schnelligkeit, etwas weniger Verletzungen', pay: 1 },
  analyst: { label: 'Videoanalyst', effect: 'Spielzüge und Standards (Taktik)', pay: 0.7 },
  doctor: { label: 'Mannschaftsarzt', effect: 'Kürzere Verletzungsdauer', pay: 1.3, core: true },
  physio: { label: 'Physiotherapeut', effect: 'Weniger Verletzungen, bessere Regeneration', pay: 0.8, core: true },
  psych: { label: 'Sportpsychologe', effect: 'Stimmung der Spieler', pay: 0.7 },
  scout: { label: 'Scout', effect: 'Beobachtet Gegner oder einzelne Spieler: genauere Werte statt Schätzungen (Spanne von 15 Punkten)', pay: 0.8 },
};

export interface StaffMember { id: string; name: string; role: StaffRole; skill: number; salary: number; until: number; /** Der Spielertrainer selbst (Cheftrainer ohne eigenes Gehalt) */ pc?: boolean }
export interface Staff { members: StaffMember[]; nextId: number }

const FIRST = ['Thomas', 'Michael', 'Andreas', 'Stefan', 'Jan', 'Sophie', 'Laura', 'Julia', 'Mark', 'Pierre', 'Sean', 'Rhys', 'Hamish', 'Ana', 'Lisa', 'Tom', 'Carlos', 'Kenji', 'Sione', 'Pieter'];
const LAST = ['Becker', 'Hoffmann', 'Lange', 'Wolf', 'Brennan', 'Dubois', 'Martin', 'Jones', 'Murray', 'Fischer', 'Kowalski', 'Fourie', 'Tanaka', 'Rossi', 'Morgan', 'Novak', 'Weber', 'Hart', 'Lemaire', 'Walsh'];
const r5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const seasonEndOf = (date: string) => { const [y, m] = date.split('-').map(Number); return m >= 7 ? y + 1 : y; };

/** Gehalt pro Jahr in T€ für eine Kompetenz */
export const staffSalary = (role: StaffRole, skill: number, scale: number): number => r5(scale * ROLE_DEF[role].pay * (12 + (skill * skill) / 90));

/** Gehaltsmaßstab: am Gehaltsniveau der Spieler (Schnitt / 60 T€), ohne Verträge am Stadion */
const scaleOf = (f: Pick<Finances, 'contracts'> | undefined, s: Pick<Season, 'user' | 'league'>): number => {
  const cs = f?.contracts ? Object.values(f.contracts) : [];
  if (!cs.length) return costScale(stadiumOf(undefined, s), s) * 1.6;
  return clamp(cs.reduce((a, c) => a + c.salary, 0) / cs.length / 60, 0.3, 8);
};

/** Neu gegründeter Verein: Es gibt noch keinen Stab, alle Stellen müssen erst besetzt werden */
export const foundedClub = (s: Pick<Season, 'user'> & Partial<Pick<Season, 'custom'>>): boolean => !!s.custom && s.custom.id === s.user;

export function initialStaff(s: Pick<Season, 'user' | 'league' | 'date' | 'seed'> & Partial<Pick<Season, 'custom'>>, f?: Pick<Finances, 'contracts'>): Staff {
  if (foundedClub(s)) return { members: [], nextId: 1 };
  const r = new Rng(hash(`${s.seed}:${s.user}:staff`)), sc = scaleOf(f, s), end = seasonEndOf(s.date);
  const tier = s.league?.tier ?? 1, base = 58 - (tier - 1) * 8;
  const have: StaffRole[] = ['head', 'assistant', 'sc', 'doctor', 'physio', ...(tier === 1 ? ['forwards' as StaffRole] : [])];
  const members = have.map((role, i) => {
    const skill = clamp(Math.round(base + (r.next() - 0.5) * 20), 25, 85);
    return { id: `st${i + 1}`, name: `${FIRST[Math.floor(r.next() * FIRST.length)]} ${LAST[Math.floor(r.next() * LAST.length)]}`, role, skill, salary: staffSalary(role, skill, sc), until: end + Math.floor(r.next() * 2) };
  });
  return { members, nextId: members.length + 1 };
}
export const staffOf = (f: Finances | undefined, s: Pick<Season, 'user' | 'league' | 'date' | 'seed'> & Partial<Pick<Season, 'custom'>>): Staff => f?.staff ?? initialStaff(s, f);

export const staffPayroll = (st: Staff): number => st.members.reduce((a, m) => a + m.salary, 0);
export const memberOf = (st: Staff | undefined, role: StaffRole): StaffMember | undefined => st?.members.find(m => m.role === role);

/** Kompetenz als Faktor −1 … +1 (50 = 0); fehlt die Stelle: Pflicht −0,6, sonst 0 */
const k = (st: Staff | undefined, role: StaffRole): number => {
  const m = memberOf(st, role);
  if (!m) return st && ROLE_DEF[role].core ? -0.6 : 0;
  return (m.skill - 50) / 50;
};

export interface StaffEffects {
  /** Faktor auf den Trainingszuwachs je Bereich */
  train: Record<string, number>;
  /** Faktor auf das Verletzungsrisiko */
  risk: number;
  /** Faktor auf die Verletzungsdauer */
  weeks: number;
  /** Zusätzliche Frische je Regenerationseinheit */
  regen: number;
  /** Stimmung (Moralpunkte) */
  morale: number;
}

const FWD = ['set', 'pod', 'contact'], BACKS = ['ball', 'kick', 'setplay'], ATH = ['cond', 'str', 'speed'], TACT = ['setplay', 'set'];
const AREAS = ['cond', 'str', 'speed', 'contact', 'ball', 'kick', 'set', 'setplay', 'pod'];

/** Wirkung des Stabs; ohne Stab (alte Stände, Demo ohne Finanzen) neutral */
export function staffEffects(st: Staff | undefined): StaffEffects {
  if (!st) return { train: Object.fromEntries(AREAS.map(a => [a, 1])), risk: 1, weeks: 1, regen: 0, morale: 0 };
  const all = 0.08 * k(st, 'head') + 0.04 * k(st, 'assistant');
  const train: Record<string, number> = {};
  for (const a of AREAS) {
    let f = 1 + all;
    if (FWD.includes(a)) f += 0.08 * k(st, 'forwards');
    if (BACKS.includes(a)) f += 0.08 * k(st, 'backs');
    if (ATH.includes(a)) f += 0.08 * k(st, 'sc');
    if (TACT.includes(a)) f += 0.06 * k(st, 'analyst');
    train[a] = Math.round(clamp(f, 0.75, 1.3) * 1000) / 1000;
  }
  return {
    train,
    risk: Math.round(clamp(1 - 0.08 * k(st, 'sc') - 0.15 * k(st, 'physio'), 0.7, 1.3) * 1000) / 1000,
    weeks: Math.round(clamp(1 - 0.3 * k(st, 'doctor'), 0.65, 1.3) * 1000) / 1000,
    regen: Math.round(2 * k(st, 'physio') * 10) / 10,
    morale: Math.round(3 * k(st, 'psych')),
  };
}

/** Bewerber für eine Stelle (wechseln jede Woche): drei mit unterschiedlicher Kompetenz und Gehaltsforderung */
export function staffCandidates(f: Finances | undefined, s: Season, role: StaffRole): StaffMember[] {
  const d = new Date(`${s.date}T12:00:00Z`), wk = Math.floor(d.getTime() / (7 * 864e5));
  const r = new Rng(hash(`${s.seed}:${role}:${wk}`)), sc = scaleOf(f, s), tier = s.league?.tier ?? 1;
  return [0, 1, 2].map(i => {
    const skill = clamp(Math.round(38 + i * 14 + r.next() * 14 - (tier - 1) * 4), 20, 95);
    const greed = 0.9 + r.next() * 0.3;
    return { id: `c${wk}-${role}-${i}`, name: `${FIRST[Math.floor(r.next() * FIRST.length)]} ${LAST[Math.floor(r.next() * LAST.length)]}`, role, skill, salary: r5(staffSalary(role, skill, sc) * greed), until: 0 };
  });
}

/** Abfindung: die Hälfte des Restgehalts bis Vertragsende */
export const severance = (m: StaffMember, s: Pick<Season, 'date'>): number => r5(m.salary * Math.max(1, m.until - seasonEndOf(s.date) + 1) * 0.5);

/** Kompetenz des Spielertrainers als Cheftrainer: vor allem Trainingslehre, dazu Taktik und Führung */
export const pcHeadSkill = (m: Pick<Manager, 'skills'>): number => clamp(Math.round((2 * m.skills.training + m.skills.tactics + m.skills.leadership) / 4), 20, 95);
export const PC_HEAD_ID = 'st-pc';

/**
 * Spielertrainer ist automatisch Cheftrainer: Er übernimmt die Stelle (ohne eigenes Gehalt, sein Managergehalt läuft weiter),
 * ein bisheriger Cheftrainer geht. Ohne Spielertrainer verschwindet der Eintrag wieder. Unverändert: dasselbe Objekt.
 */
export function pcHead(f: Finances, mgr: Pick<Manager, 'name' | 'skills' | 'pc'> | undefined): Finances {
  const st = f.staff;
  if (!st) return f;
  const cur = st.members.find(m => m.pc);
  if (!mgr?.pc) return cur ? { ...f, staff: { ...st, members: st.members.filter(m => !m.pc) } } : f;
  const skill = pcHeadSkill(mgr);
  if (cur && cur.name === mgr.name && cur.skill === skill && cur.role === 'head' && st.members.filter(m => m.role === 'head').length === 1) return f;
  const head: StaffMember = { id: PC_HEAD_ID, name: mgr.name, role: 'head', skill, salary: 0, until: 2099, pc: true };
  return { ...f, staff: { ...st, members: [head, ...st.members.filter(m => m.role !== 'head' && !m.pc)] } };
}

const noPc = (m: StaffMember | undefined, what: string) => { if (m?.pc) throw new RuleError(`Du bist als Spielertrainer selbst Cheftrainer: ${what}`); };

/** Einstellen (ersetzt den bisherigen auf der Stelle gegen Abfindung) */
export function hireStaff(f: Finances, s: Season, cand: StaffMember, years: number): { fin: Finances; text: string } {
  if (!(years >= 1 && years <= 4)) throw new RuleError('Verträge im Stab laufen 1 bis 4 Jahre.');
  const st = staffOf(f, s), old = memberOf(st, cand.role);
  noPc(old, 'Die Stelle ist besetzt.');
  const pay = old ? severance(old, s) : 0;
  if (pay > f.balance) throw new RuleError(`Die Abfindung für ${old!.name} (${pay} T€) ist nicht gedeckt.`);
  const m: StaffMember = { ...cand, id: `st${st.nextId}`, until: seasonEndOf(s.date) + years - 1 };
  const members = [...st.members.filter(x => x.role !== cand.role), m];
  const text = `${m.name} wird ${ROLE_DEF[m.role].label} (Kompetenz ${m.skill}, ${m.salary} T€ pro Jahr bis 30.6.${m.until})${old ? `, ${old.name} geht mit ${pay} T€ Abfindung` : ''}`;
  return { fin: { ...f, balance: f.balance - pay, staff: { members, nextId: st.nextId + 1 }, ledger: [{ date: s.date, text, amount: -pay }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}

/** Entlassen gegen Abfindung */
export function fireStaff(f: Finances, s: Season, id: string): { fin: Finances; text: string } {
  const st = staffOf(f, s), m = st.members.find(x => x.id === id);
  if (!m) throw new RuleError('Diesen Mitarbeiter gibt es nicht.');
  noPc(m, 'Entlassen geht nicht.');
  const pay = severance(m, s);
  if (pay > f.balance) throw new RuleError(`Die Abfindung (${pay} T€) ist nicht gedeckt.`);
  const text = `${m.name} (${ROLE_DEF[m.role].label}) entlassen, Abfindung ${pay} T€`;
  return { fin: { ...f, balance: f.balance - pay, staff: { ...st, members: st.members.filter(x => x.id !== id) }, ledger: [{ date: s.date, text, amount: -pay }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}

/** Neue Saison: abgelaufene Verträge enden, die Stelle ist dann frei */
export function staffSeason(f: Finances, s: Pick<Season, 'date'>): { fin: Finances; line: string } {
  const st = f.staff;
  if (!st) return { fin: f, line: '' };
  const end = seasonEndOf(s.date);
  const gone = st.members.filter(m => m.until < end);
  if (!gone.length) return { fin: f, line: '' };
  return { fin: { ...f, staff: { ...st, members: st.members.filter(m => m.until >= end) } }, line: `Verträge im Stab ausgelaufen: ${gone.map(m => `${m.name} (${ROLE_DEF[m.role].label})`).join(', ')}. Die Stellen sind frei (Mitarbeiter).` };
}

/** Vertrag eines Mitarbeiters verlängern: er will 5 % mehr je Kompetenzpunkt über 60, mindestens das bisherige Gehalt */
export function extendStaff(f: Finances, s: Season, id: string, years: number): { fin: Finances; text: string } {
  const st = staffOf(f, s), m = st.members.find(x => x.id === id);
  if (!m) throw new RuleError('Diesen Mitarbeiter gibt es nicht.');
  noPc(m, 'Einen Vertrag im Stab brauchst du nicht.');
  if (!(years >= 1 && years <= 4)) throw new RuleError('Verträge im Stab laufen 1 bis 4 Jahre.');
  const salary = r5(Math.max(m.salary, staffSalary(m.role, m.skill, scaleOf(f, s))) * 1.05);
  const until = Math.max(m.until, seasonEndOf(s.date)) + years;
  const members = st.members.map(x => x.id === id ? { ...x, salary, until } : x);
  return { fin: { ...f, staff: { ...st, members } }, text: `${m.name} verlängert bis 30.6.${until} für ${salary} T€ pro Jahr.` };
}
