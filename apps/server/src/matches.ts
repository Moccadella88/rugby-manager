import { randomUUID } from 'node:crypto';
import {
  RuleError, SAMPLE_SQUADS, applyCommand, clubTeam, createMatch, defaultLineup, leagueCrowd, leagueKits, opponentTeam, type ClubMatchData, type Command, type CommandResult, type MatchState,
} from '@rugby/shared';

/**
 * Hält laufende Matches im Speicher. Später: Spielstand und Befehlsprotokoll in PostgreSQL,
 * damit Matches einen Neustart überstehen und sich aus Seed + Befehlen nachspielen lassen.
 */
export class MatchStore {
  private matches = new Map<string, { state: MatchState; commands: { cmd: Command; dt: number }[]; lastAt: number }>();

  /** Legt ein Match an. lineup = Aufstellung des Heimteams; wirft RuleError, wenn sie ungültig ist. */
  create(seed = Math.floor(Math.random() * 2 ** 31), lineup?: unknown, minutes?: unknown, club?: unknown, league?: { opp?: unknown; away?: unknown; final?: unknown }): CommandResult {
    const id = randomUUID();
    const teams = {
      h: clubTeam(SAMPLE_SQUADS.h, lineup === undefined ? defaultLineup(SAMPLE_SQUADS.h) : (lineup as string[]), club && typeof club === 'object' ? (club as ClubMatchData) : null),
      g: opponentTeam(league?.opp),
    };
    const initial = createMatch({ id, seed, teams, scrumNotice: true, crowd: leagueCrowd(league?.opp, league?.away, league?.final), kits: leagueKits(league?.opp, league?.away), minutes: minutes === undefined ? undefined : Number(minutes) });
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
