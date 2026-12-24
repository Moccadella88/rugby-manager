/**
 * Spielertrainer: Der Manager spielt selbst mit. Er ist einer der ältesten Spieler im Kader, seine Werte liegen
 * in den besten 10 % der Mannschaft, er ist aber nie besser als der beste Spieler. Position und Nebenposition
 * wählt man selbst, die Werte richten sich nach den Spielern dieser Positionen. Er ersetzt den schwächsten Spieler.
 */
import { pcHead } from './staff.ts';
import { newDev, type Club } from '../club.ts';
import { RATING_KEYS, fromRatings, physique, type Ratings } from '../players.ts';
import { overall, type SquadPlayer } from '../squad.ts';
import type { Manager } from './manager.ts';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Kader-ID des Spielertrainers */
export const PC_ID_SUFFIX = 'pc';

/** Stärke eines Kaderspielers mit seinen aktuellen Werten im Verein */
const ovrIn = (c: Club, p: SquadPlayer) => overall({ ...p, rt: c.rt[p.id] ?? p.rt });

/** Durchschnittliche Werte der besten Spieler einer Position (Vorlage); fehlt die Position: bester Spieler */
function template(c: Club, pos: number): Ratings {
  const ps = c.squad.players.filter(p => p.natural === pos && !p.pc).sort((a, b) => ovrIn(c, b) - ovrIn(c, a)).slice(0, 2);
  const src = ps.length ? ps : [...c.squad.players].sort((a, b) => ovrIn(c, b) - ovrIn(c, a)).slice(0, 1);
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = src.reduce((a, p) => a + ((c.rt[p.id] ?? p.rt)?.[k] ?? 50), 0) / src.length;
  return out;
}

/** Zielstärke: oberhalb der 90-%-Marke des Kaders, aber unter dem besten Spieler */
export function pcTarget(c: Club, pos?: number): { target: number; p90: number; best: number } {
  const ovr = c.squad.players.filter(p => !p.pc).map(p => ovrIn(c, p)).sort((a, b) => b - a);
  const best = ovr[0] ?? 60, p90 = ovr[Math.max(0, Math.ceil(ovr.length * 0.1) - 1)] ?? best;
  // Auf seiner Position mindestens so gut wie der dortige Stammspieler (damit er auch spielt), aber unter dem Besten
  const atPos = pos ? Math.max(0, ...c.squad.players.filter(p => !p.pc && p.natural === pos).map(p => ovrIn(c, p))) : 0;
  return { target: Math.min(best - 1, Math.max(Math.round(p90 + (best - p90) * 0.4), atPos)), p90, best };
}

/** Werte bauen: Vorlage der Position, etwas von der Nebenposition, verschoben bis die Zielstärke erreicht ist */
function build(c: Club, pos: number, alt: number, target: number): Ratings {
  const a = template(c, pos), b = template(c, alt);
  let rt = {} as Ratings;
  for (const k of RATING_KEYS) rt[k] = a[k] * 0.78 + b[k] * 0.22;
  // Erfahrung: Spielverständnis und Disziplin eines alten Hasen
  rt.vis += 4; rt.dis += 3; rt.spd -= 3;
  for (let i = 0; i < 40; i++) {
    const r = Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(rt[k]), 1, 99)])) as Ratings;
    const d = target - overall({ natural: pos, rt: r } as SquadPlayer);
    if (d === 0) return r;
    const step = clamp(d, -3, 3) * 0.7;
    rt = Object.fromEntries(RATING_KEYS.map(k => [k, rt[k] + step])) as Ratings;
  }
  return Object.fromEntries(RATING_KEYS.map(k => [k, clamp(Math.round(rt[k]), 1, 99)])) as Ratings;
}

/**
 * Spielertrainer in den Kader aufnehmen: ersetzt den schwächsten Spieler (Kader, Werte, Trainingsstand, Vertrag).
 * Alter: so alt wie der älteste Spieler (mindestens 30, höchstens 38); das Managerprofil bekommt dasselbe Alter.
 */
export function addPlayerCoach(c0: Club): Club {
  const m = c0.mgr;
  if (!m?.pc) return c0;
  const c: Club = { ...c0, squad: { ...c0.squad, players: c0.squad.players.filter(p => !p.pc) }, rt: { ...c0.rt }, dev: { ...c0.dev } };
  const players = c.squad.players;
  if (!players.length) return c0;
  const weakest = [...players].sort((a, b) => ovrIn(c, a) - ovrIn(c, b))[0];
  const oldest = Math.max(...players.map(p => c.dev[p.id]?.age ?? p.age ?? 26));
  const age = clamp(oldest, 30, 38);
  const { pos, alt } = m.pc;
  const rt = build(c, pos, alt, pcTarget(c, pos).target);
  const id = `${c.squad.team}-${PC_ID_SUFFIX}`;
  const ph = physique(pos, m.name);
  const p: SquadPlayer = {
    ...fromRatings(rt), id, team: c.squad.team, name: m.name, natural: pos, alt: [alt], form: 62, ht: ph.ht, wt: ph.wt,
    nat: m.nat, age, salary: 0, pc: true, traits: ['leader', 'pro'], pot: overall({ natural: pos, rt } as SquadPlayer) + 1,
  } as SquadPlayer;
  // Schwächsten Spieler entfernen, Spielertrainer an seine Stelle
  const idx = players.indexOf(weakest);
  const list = [...players]; list.splice(idx, 1, p);
  delete c.rt[weakest.id]; delete c.dev[weakest.id];
  const n = newDev(p, age);
  c.rt[id] = rt; c.dev[id] = { ...n.dev, morale: 70 };
  let fin = c.fin;
  if (fin) {
    const contracts = { ...fin.contracts }; delete contracts[weakest.id];
    contracts[id] = { salary: 0, until: (m.job?.until ?? 2099), since: (m.job ? m.job.until - 1 : 2026) };
    const market = { ...fin.market }; delete market[weakest.id];
    fin = { ...fin, contracts, market, offers: (fin.offers ?? []).filter(o => o.player !== weakest.id) };
  }
  const mgr: Manager = { ...m, age, pc: { ...m.pc, id } };
  // Der Spielertrainer ist zugleich Cheftrainer
  if (fin) fin = pcHead(fin, mgr);
  return { ...c, squad: { ...c.squad, players: list }, fin, mgr };
}

/** Ist dieser Kaderspieler der Spielertrainer? */
export const isPlayerCoach = (p: Pick<SquadPlayer, 'pc'> | undefined): boolean => !!p?.pc;
