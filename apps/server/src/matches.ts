import { randomUUID } from 'node:crypto';
import { RuleError, applyCommand, createMatch, type Command, type CommandResult, type MatchState } from '@rugby/shared';

/**
 * Hält laufende Matches im Speicher. Später: Spielstand und Befehlsprotokoll in PostgreSQL,
 * damit Matches einen Neustart überstehen und sich aus Seed + Befehlen nachspielen lassen.
 */
export class MatchStore {
  private matches = new Map<string, { state: MatchState; commands: Command[] }>();

  create(seed = Math.floor(Math.random() * 2 ** 31)): CommandResult {
    const id = randomUUID();
    const initial = createMatch({ id, seed });
    const res = applyCommand(initial, { type: 'kickoff' });
    this.matches.set(id, { state: res.state, commands: [{ type: 'kickoff' }] });
    return res;
  }

  get(id: string): MatchState | undefined {
    return this.matches.get(id)?.state;
  }

  /** Führt einen Befehl aus. Wirft RuleError bei ungültigen Befehlen. */
  command(id: string, cmd: Command): CommandResult {
    const m = this.matches.get(id);
    if (!m) throw new RuleError('Match nicht gefunden.');
    const res = applyCommand(m.state, cmd);
    m.state = res.state;
    m.commands.push(cmd);
    return res;
  }
}
