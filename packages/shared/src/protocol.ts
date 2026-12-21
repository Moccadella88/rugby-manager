/** Nachrichten zwischen Client und Server (Socket.IO). */
import type { Command, MatchEvent, MatchState } from './match/types.ts';
import type { ClubMatchData } from './club.ts';

export interface ServerToClient {
  'match:update': (msg: { state: MatchState; events: MatchEvent[] }) => void;
  'match:error': (msg: { message: string }) => void;
}

export interface ClientToServer {
  /** Neues Freundschaftsspiel gegen die KI anlegen; der Server stößt sofort an. Ungültige Aufstellung → ok: false. */
  'match:create': (msg: { seed?: number; /** Aufstellung des Heimteams (23 Kader-IDs), sonst Standard */ lineup?: string[]; /** Spieldauer in Minuten (10 bis 80, 10er-Schritte), Standard 80 */ minutes?: number; /** Trainingsstand des Vereins (Werte, Frische, Verletzte, Teamwerte) */ club?: ClubMatchData; /** Ligagegner (Team-ID), sonst Freundschaftsspiel */ opp?: string; /** Auswärtsspiel */ away?: boolean; /** Finale auf neutralem Platz */ final?: boolean; /** Eigener Verein (Team-ID), sonst der Demo-Verein */ user?: string; /** Selbst gegründeter Verein (Daten) */ custom?: unknown; /** Kader des Gegners mit Wechseln (wird geprüft) */ oppRoster?: unknown }, ack: (res: { ok: true; matchId: string } | { ok: false; message: string }) => void) => void;
  'match:command': (msg: { matchId: string; command: Command }) => void;
}
