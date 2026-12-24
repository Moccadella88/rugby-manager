import type { Kit } from '../colors.ts';
import { Rng } from '../rng.ts';
import { defaultCrowd, type Crowd } from '../fans.ts';
import { SAMPLE_TEAMS, TEAM_NEUTRAL, type TeamId, type TeamInfo } from '../players.ts';
import { rollWind } from '../wind.ts';
import { kickoffFormation } from './formations.ts';
import { RuleError } from './rules.ts';
import { MATCH_MINUTES, type MatchState, type Toss, type TossChoice } from './types.ts';

/**
 * Legt ein neues Match an (vor dem Anstoß). Der erste Befehl ist { type: 'kickoff' }.
 * Gleicher Seed ergibt denselben Wind und, bei gleichen Befehlen, denselben Spielverlauf.
 */
export function createMatch(opts: { id: string; seed: number; teams?: Record<TeamId, TeamInfo>; minutes?: number; crowd?: Crowd; scrumNotice?: boolean; kickGame?: boolean; locker?: boolean; kits?: { h: Kit; g: Kit } }): MatchState {
  const minutes = opts.minutes ?? 80;
  if (!(MATCH_MINUTES as readonly number[]).includes(minutes)) throw new RuleError('Spieldauer: 10 bis 80 Minuten in 10er-Schritten.');
  const teams = opts.teams ?? SAMPLE_TEAMS;
  const rng = new Rng(opts.seed);
  const wind = rollWind(rng);
  const f = kickoffFormation();
  const players = (['h', 'g'] as const).flatMap(t =>
    teams[t].players.map(p => ({ ...p, x: f[p.id].x, y: f[p.id].y, lane: f[p.id].y, off: 0 })),
  );
  const k = players.find(p => p.id === 'g10')!;
  return {
    id: opts.id,
    seed: opts.seed,
    rngState: rng.state,
    phase: 0,
    score: { h: 0, g: 0 },
    teamNames: { h: teams.h.name, g: teams.g.name },
    ...(opts.kits ? { kits: opts.kits } : {}),
    players,
    ball: { x: k.x + 0.9, y: k.y - 0.9, held: k.id },
    carrier: k.id,
    wind,
    flags: { mark: null, fk: null, pen: null, adv: null, contact: null, pods: null },
    clock: { minutes, half: 1, ms: 0, over: false },
    team: { h: teamValues(teams.h), g: teamValues(teams.g) },
    toss: rollToss(opts.seed, wind),
    crowd: opts.crowd ?? defaultCrowd('h'),
    ...(opts.scrumNotice ? { scrumNotice: true } : {}),
    ...(opts.kickGame ? { kickGame: true } : {}),
    ...(opts.locker ? { locker: true } : {}),
    wind0: wind,
    bench: { h: (teams.h.bench ?? []).map(p => ({ ...p })), g: (teams.g.bench ?? []).map(p => ({ ...p })) },
    pendingSubs: [],
    subs: [],
  };
}

/**
 * Coin Toss (Law 12), fest aus dem Seed (ohne den Spiel-Zufall zu verbrauchen).
 * Gewinnt der Gast, nimmt er bei kräftigem Wind die Seite mit Rückenwind für die 1. Halbzeit, sonst meist den Kick-off.
 */
function rollToss(seed: number, wind: { a: number; s: number }): Toss {
  const h = Math.imul(seed ^ 0x5f3759df, 0x45d9f3b) >>> 0;
  const winner: TeamId = h & 1 ? 'h' : 'g';
  const strong = wind.s >= 15 && Math.abs(Math.cos(wind.a)) > 0.4;
  // Gast greift nach links an (−x): Rückenwind in der 1. Halbzeit, wenn der Wind nach links weht (sonst Seiten tauschen).
  // Mal nutzt er den Rückenwind gleich, mal spart er ihn für die 2. Halbzeit auf (etwa 60 zu 40).
  const tailFirst = ((h >>> 3) % 5) < 3;
  const guestSwap = tailFirst ? Math.cos(wind.a) > 0 : Math.cos(wind.a) <= 0;
  const guest: TossChoice = strong || (h >>> 1) % 3 === 0 ? { choice: 'end', swap: guestSwap } : { choice: 'kick' };
  return { winner, guest, guestSwap };
}

const teamValues = (t: TeamInfo) => ({ sync: t.sync ?? TEAM_NEUTRAL, setplay: t.setplay ?? TEAM_NEUTRAL, pod: t.pod ?? TEAM_NEUTRAL });
