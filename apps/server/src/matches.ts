import { randomUUID } from 'node:crypto';
import {
  RuleError, SAMPLE_SQUADS, USER_TEAM, applyCommand, isTeam, registerTeam, sanitizeCustomTeam, userSquad, clubTeam, createMatch, defaultLineup, leagueCrowd, leagueKits, opponentTeam, type ClubMatchData, type Command, type CommandResult, type MatchState,
} from '@rugby/shared';

/**
 * Hält laufende Matches im Speicher. Später: Spielstand und Befehlsprotokoll in PostgreSQL,
 * damit Matches einen Neustart überstehen und sich aus Seed + Befehlen nachspielen lassen.
 */
export class MatchStore {
  private matches = new Map<string, { state: MatchState; commands: { cmd: Command; dt: number }[]; lastAt: number }>();

  /** Legt ein Match an. lineup = Aufstellung des Heimteams; wirft RuleError, wenn sie ungültig ist. */
  create(seed = Math.floor(Math.random() * 2 ** 31), lineup?: unknown, minutes?: unknown, club?: unknown, league?: { opp?: unknown; away?: unknown; final?: unknown; user?: unknown; custom?: unknown; oppRoster?: unknown; venue?: unknown }): CommandResult {
    const id = randomUUID();
    // Eigener Verein: übernommener Ligaverein oder selbst gegründeter (wird hier bekannt gemacht), sonst der Demo-Verein
    const custom = sanitizeCustomTeam(league?.custom);
    if (custom) registerTeam(custom);
    const user = isTeam(league?.user) ? league.user : USER_TEAM;
    const base = user === USER_TEAM ? SAMPLE_SQUADS.h : userSquad(user);
    const teams = {
      h: clubTeam(base, lineup === undefined ? defaultLineup(base) : (lineup as string[]), club && typeof club === 'object' ? (club as ClubMatchData) : null),
      g: opponentTeam(league?.opp, user, league?.oppRoster),
    };
    const initial = createMatch({ id, seed, teams, scrumNotice: true, crowd: leagueCrowd(league?.opp, league?.away, league?.final, user, league?.venue), kits: leagueKits(league?.opp, league?.away, user), minutes: minutes === undefined ? undefined : Number(minutes) });
    // Vor dem Anstoß steht der Coin Toss: Der Client schickt den Kick-off mit der Entscheidung
    this.matches.set(id, { state: initial, commands: [], lastAt: Date.now() });
    return { state: initial, events: [] };
  }

  get(id: string): MatchState | undefined {
    return this.matches.get(id)?.state;
  }

  /** Führt einen Befehl aus. Wirft RuleError bei ungültigen Befehlen. */
  command(id: string, cmd: Command): CommandResult {
    const m = this.matches.get(id);
    if (!m) throw new RuleError('Match nicht gefunden.');
    // Spieluhr in Echtzeit: die Zeit seit dem letzten Befehl läuft mit (für das Nachspielen protokolliert)
    const now = Date.now(), dt = now - m.lastAt;
    const res = applyCommand(m.state, cmd, dt);
    m.state = res.state;
    m.lastAt = now;
    m.commands.push({ cmd, dt });
    return res;
  }
}
