/** Nachrichten zwischen Client und Server (Socket.IO). */
import type { Command, MatchEvent, MatchState } from './match/types.ts';

export interface ServerToClient {
  'match:update': (msg: { state: MatchState; events: MatchEvent[] }) => void;
  'match:error': (msg: { message: string }) => void;
}

export interface ClientToServer {
  /** Neues Freundschaftsspiel gegen die KI anlegen; der Server stößt sofort an. */
  'match:create': (msg: { seed?: number }, ack: (res: { ok: true; matchId: string } | { ok: false; message: string }) => void) => void;
  'match:command': (msg: { matchId: string; command: Command }) => void;
}
