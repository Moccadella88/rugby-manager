import { Rng } from '../rng.ts';
import { SAMPLE_TEAMS, TEAM_NEUTRAL, type TeamId, type TeamInfo } from '../players.ts';
import { rollWind } from '../wind.ts';
import { kickoffFormation } from './formations.ts';
import { RuleError } from './rules.ts';
import { MATCH_MINUTES, type MatchState } from './types.ts';

/**
 * Legt ein neues Match an (vor dem Anstoß). Der erste Befehl ist { type: 'kickoff' }.
 * Gleicher Seed ergibt denselben Wind und, bei gleichen Befehlen, denselben Spielverlauf.
 */
export function createMatch(opts: { id: string; seed: number; teams?: Record<TeamId, TeamInfo>; minutes?: number }): MatchState {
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
    players,
    ball: { x: k.x + 0.9, y: k.y - 0.9, held: k.id },
    carrier: k.id,
    wind,
    flags: { mark: null, fk: null, pen: null, adv: null, contact: null, pods: null },
    clock: { minutes, half: 1, ms: 0, over: false },
    team: { h: teamValues(teams.h), g: teamValues(teams.g) },
  };
}

const teamValues = (t: TeamInfo) => ({ sync: t.sync ?? TEAM_NEUTRAL, setplay: t.setplay ?? TEAM_NEUTRAL, pod: t.pod ?? TEAM_NEUTRAL });
