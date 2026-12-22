/**
 * Jugendmannschaft (U20) des eigenen Vereins: Talente entwickeln sich jede Woche Richtung ihres Potenzials,
 * schneller in einer besseren Akademie. Man kann sie in den Profikader hochziehen (erster Profivertrag),
 * Talente anderer Akademien weltweit abwerben (Ausbildungsentschädigung) und die Akademie ausbauen.
 * Zur neuen Saison kommt ein neuer Jahrgang, wer 20 wird, muss hochgezogen werden oder geht.
 */
import { Rng } from '../rng.ts';
import { RuleError } from '../match/rules.ts';
import { RATING_KEYS, fromRatings, type Ratings } from '../players.ts';
import { fitTraits, type TraitId } from '../traits.ts';
import { MAX_SQUAD, SQUAD_SIZE, overall, salaryOf, type SquadPlayer } from '../squad.ts';
import { addPlayer, newDev, type Club } from '../club.ts';
import { payroll, seasonEnd, type Finances } from './finance.ts';
import { weekStart, type Season, type SeasonEvent } from './season.ts';
import { mgrEffects } from './manager.ts';
import { makePlayer, nationName, teamById, tierTeamIds } from './teams.ts';
import { COUNTRIES } from './world.ts';
import { FOREIGN, isNat, type NatId } from './nations.ts';

type Ev = Omit<SeasonEvent, 'id'>;

export interface YouthPlayer {
  id: string;
  name: string;
  nat: string;
  natural: number;
  age: number;
  ht: number;
  wt: number;
  /** Aktuelle Werte mit Nachkommastellen */
  rt: Ratings;
  /** Verdecktes Potenzial (Gesamtstärke, die er erreichen kann) */
  pot: number;
  traits: TraitId[];
  /** Seit (ISO-Datum) */
  joined: string;
  /** Abgeworben von */
  from?: string;
}

export interface Youth {
  /** Akademiestufe 1–5: Entwicklungstempo, Qualität des Jahrgangs, Einschätzung des Potenzials */
  level: number;
  players: YouthPlayer[];
  nextId: number;
  /** Abgeworbene Talente (Marktschlüssel) */
  signed?: string[];
}

export const YOUTH_MAX = 24;
/** Ab diesem Alter (zur neuen Saison) ist man kein Jugendspieler mehr */
export const YOUTH_AGE = 20;
export const ACADEMY_LABEL = ['', 'Einfach', 'Solide', 'Gut', 'Sehr gut', 'Spitzenklasse'];
/** Kosten für den Ausbau auf Stufe n (T€) */
export const ACADEMY_COST = [0, 0, 250, 500, 900, 1500];

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r5 = (v: number) => Math.max(0, Math.round(v / 5) * 5);
const fmtT = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const log = (f: Finances, date: string, text: string, amount = 0) => [{ date, text, amount }, ...f.ledger].slice(0, 80);

export const youthOvr = (y: Pick<YouthPlayer, 'rt'>): number => RATING_KEYS.reduce((a, k) => a + y.rt[k], 0) / RATING_KEYS.length;

/** Heimatnation des eigenen Vereins */
function homeNat(s: Season): NatId {
  try { const n = teamById(s.user).names; if (isNat(n)) return n; } catch { /* Standard */ }
  const c = s.league?.country;
  return c && isNat(c) ? c : 'fr';
}

function pickNat(home: NatId, h: number): NatId {
  if (h % 6 !== 0) return home;
  const sum = FOREIGN.reduce((a, [, w]) => a + w, 0);
  let w = (h >>> 4) % sum;
  for (const [n, x] of FOREIGN) { if (w < x) return n; w -= x; }
  return home;
}

/** Ein Jugendspieler: jünger und schwächer, aber mit Luft nach oben (mehr in einer guten Akademie) */
export function makeYouth(key: string, nat: NatId, natural: number, age: number, level: number, date: string): YouthPlayer {
  const h = hash(key);
  const shift = -15 + level * 1.5 + (h % 7) - 3 - (19 - age) * 2;
  const p = makePlayer({ id: key, team: 'h', name: nationName(nat, key), nat, natural, shift, age, salt: key });
  const ovr = overall(p);
  const pot = clamp(Math.round(ovr + 8 + level * 3 + ((h >>> 8) % 18)), 40, 92);
  return { id: key, name: p.name, nat, natural, age, ht: p.ht, wt: p.wt, rt: { ...p.rt! }, pot, traits: p.traits ?? [], joined: date };
}

/** Jugend des Vereins (wird beim ersten Aufruf angelegt: 14 Spieler von 16 bis 19, Akademie nach Vereinsgröße) */
export function youthOf(c: Club, s: Season): Youth {
  if (c.youth) {
    // Fähigkeiten stimmig zu Position und Werten (alte Stände)
    const fixed = c.youth.players.map(y => ({ ...y, traits: fitTraits(y.traits, { natural: y.natural, rt: y.rt, ht: y.ht, name: y.name }) }));
    return fixed.some((y, i) => y.traits.join() !== c.youth!.players[i].traits.join()) ? { ...c.youth, players: fixed } : c.youth;
  }
  let cap = 5000;
  try { cap = teamById(s.user).capacity; } catch { /* Standard */ }
  const level = cap >= 12000 ? 3 : cap >= 4000 ? 2 : 1, home = homeNat(s);
  const players = Array.from({ length: 14 }, (_, i) => {
    const key = `${s.user}:y${i}`, h = hash(key);
    return { ...makeYouth(key, pickNat(home, h), 1 + (i % 15), 16 + (h % 4), level, s.date), id: `y${i + 1}` };
  });
  return { level, players, nextId: 15 };
}

/** Wöchentliche Entwicklung (sonntags): Richtung Potenzial, schneller in einer besseren Akademie */
export function youthWeek(c: Club): Club {
  if (!c.youth) return c;
  const rate = 0.011 * (0.7 + c.youth.level * 0.15) * (c.mgr ? mgrEffects(c.mgr).youth : 1);
  const players = c.youth.players.map(y => {
    const gain = Math.max(0, y.pot - youthOvr(y)) * rate;
    return { ...y, rt: Object.fromEntries(RATING_KEYS.map(k => [k, Math.min(99, y.rt[k] + gain)])) as Ratings };
  });
  return { ...c, youth: { ...c.youth, players } };
}

/** Einschätzung des Potenzials in Sternen (1–5): je besser die Akademie, desto genauer */
export function potentialStars(y: YouthPlayer, level: number): number {
  const err = ((hash(y.name + 'pot') % 11) - 5) * (5 - level) * 0.8;
  return clamp(Math.round(((y.pot + err - 45) / 9) * 2) / 2, 0.5, 5);
}

/** Erster Profivertrag (T€ pro Jahr) */
export const rookieSalary = (y: YouthPlayer): number => r5(Math.max(15, salaryOf(toSquad(y, 'tmp', 'h'), y.age, false) * 0.8));

function toSquad(y: YouthPlayer, id: string, team: SquadPlayer['team']): SquadPlayer {
  const rt = Object.fromEntries(RATING_KEYS.map(k => [k, Math.round(y.rt[k])])) as Ratings;
  return { id, team, name: y.name, natural: y.natural, form: 55, ht: y.ht, wt: y.wt, ...fromRatings(rt), traits: fitTraits(y.traits, { natural: y.natural, rt, ht: y.ht, name: y.name }), nat: y.nat };
}

/** Jugendspieler in den Profikader hochziehen: erster Profivertrag über drei Jahre, Talent bleibt erhalten */
export function promoteYouth(club: Club, s: Season, id: string): { club: Club; text: string } {
  const yt = youthOf(club, s), y = yt.players.find(x => x.id === id);
  if (!y) throw new RuleError('Diesen Jugendspieler gibt es nicht.');
  if (club.squad.players.length >= MAX_SQUAD) throw new RuleError(`Der Profikader ist mit ${MAX_SQUAD} Spielern voll.`);
  const pid = `j${yt.nextId}`;
  const p = toSquad(y, pid, club.squad.team);
  const n = newDev(p, y.age, Math.max(0, Math.round(y.pot - youthOvr(y) - 10)));
  const salary = rookieSalary(y), end = seasonEnd(s);
  let fin = club.fin;
  if (fin) {
    if (payroll(fin) + salary > fin.wageBudget) throw new RuleError(`Das Gehaltsbudget reicht nicht für den Profivertrag (${fmtT(salary)} pro Jahr).`);
    fin = { ...fin, contracts: { ...fin.contracts, [pid]: { salary, until: end + 2, since: end - 1 } } };
    fin = { ...fin, ledger: log(fin, s.date, `${y.name} aus der Jugend in den Profikader hochgezogen (bis 30.6.${end + 2})`) };
  }
  const c = addPlayer({ ...club, fin }, p, y.age, { rt: n.rt, dev: { ...n.dev, joined: s.date, morale: 70 } });
  return { club: { ...c, youth: { ...yt, nextId: yt.nextId + 1, players: yt.players.filter(x => x.id !== id) } }, text: `${y.name} bekommt seinen ersten Profivertrag (${fmtT(salary)} pro Jahr, bis 30.6.${end + 2}) und gehört ab sofort zum Kader.` };
}

/** Jugendspieler entlassen */
export function releaseYouth(club: Club, s: Season, id: string): Club {
  const yt = youthOf(club, s);
  return { ...club, youth: { ...yt, players: yt.players.filter(x => x.id !== id) } };
}

/** Akademie ausbauen (bezahlt vom Kontostand) */
export function upgradeAcademy(club: Club, s: Season): { club: Club; text: string } {
  const yt = youthOf(club, s), f = club.fin;
  if (yt.level >= 5) throw new RuleError('Die Akademie ist schon in der Spitzenklasse.');
  const cost = ACADEMY_COST[yt.level + 1];
  if (!f || f.balance < cost) throw new RuleError(`Der Ausbau kostet ${fmtT(cost)}, so viel ist nicht auf dem Konto.`);
  const fin = { ...f, balance: f.balance - cost, ledger: log(f, s.date, `Jugendakademie auf Stufe ${yt.level + 1} ausgebaut`, -cost) };
  return { club: { ...club, fin, youth: { ...yt, level: yt.level + 1 } }, text: `Die Akademie ist jetzt „${ACADEMY_LABEL[yt.level + 1]}“ (Stufe ${yt.level + 1}). Talente entwickeln sich schneller, neue Jahrgänge werden besser.` };
}

/* ---------- Talentsuche ---------- */

export interface YouthTarget { key: string; y: YouthPlayer; club: string; clubName: string; fee: number; academy: number }

/** Talente anderer Akademien weltweit (wechselt jede Woche): Ausbildungsentschädigung nach Potenzial */
export function youthScouting(s: Season, c: Club): YouthTarget[] {
  const wk = weekStart(s.date), r = new Rng(hash(`${s.seed}:youth:${wk}`));
  const done = new Set(c.youth?.signed ?? []), out: YouthTarget[] = [];
  const all: string[] = [];
  for (const co of COUNTRIES) for (let t = 1; t <= Math.min(2, co.tiers.length); t++) all.push(...tierTeamIds(co.id, t).filter(id => id !== s.user));
  for (let i = 0; i < 10; i++) {
    const club = all[Math.floor(r.next() * all.length)], key = `yt:${club}:${wk}:${i}`;
    if (done.has(key)) continue;
    const t = teamById(club), nat = isNat(t.names) ? t.names : 'fr';
    const academy = 1 + (hash(club + 'acad') % 5);
    const y = makeYouth(key, pickNat(nat as NatId, hash(key)), 1 + Math.floor(r.next() * 15), 16 + Math.floor(r.next() * 3), academy, s.date);
    out.push({ key, y, club, clubName: t.name, academy, fee: r5(10 + Math.max(0, y.pot - 50) ** 2 * 0.35) });
  }
  return out.sort((a, b) => b.y.pot - a.y.pot);
}

/** Wechselt das Talent? Eine Akademie mindestens so gut wie seine bisherige überzeugt ihn, sonst nur jeder Dritte */
export const youthWilling = (t: YouthTarget, level: number): boolean => level >= t.academy || hash(t.key + 'will') % 3 === 0;

export function poachYouth(club: Club, s: Season, t: YouthTarget): { club: Club; text: string } {
  const yt = youthOf(club, s), f = club.fin;
  if (yt.players.length >= YOUTH_MAX) throw new RuleError(`Die Jugend ist mit ${YOUTH_MAX} Spielern voll.`);
  if ((yt.signed ?? []).includes(t.key)) throw new RuleError(`${t.y.name} ist schon bei dir.`);
  if (!youthWilling(t, yt.level)) throw new RuleError(`${t.y.name} bleibt lieber in der Akademie von ${t.clubName} (Stufe ${t.academy}). Eine bessere eigene Akademie würde ihn überzeugen.`);
  if (!f || t.fee > f.transferBudget || t.fee > f.balance) throw new RuleError(`Die Ausbildungsentschädigung von ${fmtT(t.fee)} übersteigt dein Transferbudget.`);
  const fin = { ...f, balance: f.balance - t.fee, transferBudget: f.transferBudget - t.fee, ledger: log(f, s.date, `Talent ${t.y.name} von ${t.clubName} abgeworben`, -t.fee) };
  const y: YouthPlayer = { ...t.y, id: `y${yt.nextId}`, joined: s.date, from: t.clubName };
  return { club: { ...club, fin, youth: { ...yt, nextId: yt.nextId + 1, players: [...yt.players, y], signed: [...(yt.signed ?? []), t.key] } }, text: `${y.name} wechselt von ${t.clubName} in deine Jugend (Ausbildungsentschädigung ${fmtT(t.fee)}).` };
}

/* ---------- Saisonwechsel ---------- */

/** Neue Saison: alle ein Jahr älter, wer 20 wird, verlässt die Jugend, ein neuer Jahrgang kommt (mehr bei guter Akademie) */
export function youthSeason(c: Club, s: Season): { club: Club; events: Ev[] } {
  const yt = youthOf(c, s), home = homeNat(s), ev: Ev[] = [];
  const aged = yt.players.map(y => ({ ...y, age: y.age + 1 }));
  const out = aged.filter(y => y.age >= YOUTH_AGE), stay = aged.filter(y => y.age < YOUTH_AGE);
  let next = yt.nextId;
  const count = Math.min(YOUTH_MAX - stay.length, 3 + yt.level);
  const intake = Array.from({ length: Math.max(0, count) }, (_, i) => {
    const key = `${s.user}:${s.label}:${i}`, h = hash(key);
    return { ...makeYouth(key, pickNat(home, h), 1 + (h % 15), 16, yt.level, s.date), id: `y${next++}` };
  });
  if (out.length) ev.push({ date: s.date, kind: 'player', title: 'Jugend: Abschied', pause: false, text: `Zu alt für die U20 und nicht hochgezogen: ${out.map(y => y.name).join(', ')} verlassen den Verein.` });
  if (intake.length) ev.push({ date: s.date, kind: 'player', title: 'Jugend: neuer Jahrgang', pause: true, text: `${intake.length} neue 16-Jährige kommen in die Akademie: ${intake.map(y => y.name).join(', ')}. Die Talentsicht im Bereich Jugend zeigt, wer Potenzial hat.` });
  return { club: { ...c, youth: { ...yt, nextId: next, players: [...stay, ...intake] } }, events: ev };
}

/** Fehlende Kaderplätze (unter 23) mit den besten Jugendspielern auffüllen */
export function ensureSquad(c0: Club, s: Season): { club: Club; events: Ev[] } {
  let c = c0;
  const names: string[] = [];
  while (c.squad.players.length < SQUAD_SIZE) {
    let yt = youthOf(c, s);
    if (!yt.players.length) {
      const key = `${s.user}:${s.label}:fill${c.squad.players.length}`;
      yt = { ...yt, nextId: yt.nextId + 1, players: [{ ...makeYouth(key, homeNat(s), 1 + (hash(key) % 15), 19, yt.level, s.date), id: `y${yt.nextId}` }] };
      c = { ...c, youth: yt };
    }
    const best = [...yt.players].sort((a, b) => youthOvr(b) - youthOvr(a))[0];
    const fin = c.fin ? { ...c.fin, wageBudget: Math.max(c.fin.wageBudget, payroll(c.fin) + rookieSalary(best)) } : c.fin;
    c = promoteYouth({ ...c, fin }, s, best.id).club;
    names.push(best.name);
  }
  return { club: c, events: names.length ? [{ date: s.date, kind: 'player', title: 'Kader aufgefüllt', pause: true, text: `Der Kader hatte weniger als ${SQUAD_SIZE} Spieler. Aus der Jugend hochgezogen: ${names.join(', ')}.` }] : [] };
}
