import { io, type Socket } from 'socket.io-client';
import {
  RuleError, SAMPLE_SQUADS, USER_TEAM, userSquad, type LeagueTeam, applyCommand, clubTeam, createMatch, defaultLineup, leagueCrowd, leagueKits, opponentTeam, type ClubMatchData, type ClientToServer, type Lineup, type Command, type MatchEvent, type MatchState, type ServerToClient, type SquadPlayer,
} from '@rugby/shared';

/** Ligaspiel: Gegner (Team-ID), Auswärtsspiel, Finale */
export interface LeagueMatch { opp: string; away: boolean; final: boolean; /** Eigener Verein (fehlt: Demo-Verein) */ user?: string; /** Selbst gegründeter Verein */ custom?: LeagueTeam; /** Kader des Gegners mit Wechseln */ oppRoster?: SquadPlayer[]; /** Eigenes Stadion bei Heimspielen */ venue?: { capacity: number; fans: number; look?: { lights: number; scoreboard: number; roof: number } } }

export interface MatchUpdate {
  state: MatchState;
  events: MatchEvent[];
}

/** Verbindung zu einem Match: Befehle hin, Spielstand + Ereignisse zurück. */
export interface MatchClient {
  start(onUpdate: (u: MatchUpdate) => void, onError: (msg: string) => void): Promise<void>;
  send(cmd: Command): void;
  close(): void;
}

/** Normalbetrieb: Der Server führt die Engine aus und würfelt. */
export class SocketMatchClient implements MatchClient {
  private socket: Socket<ServerToClient, ClientToServer> | null = null;
  private matchId = '';

  /** lineup: Aufstellung des Heimteams aus dem Spielmenü */
  private lineup: Lineup | undefined;
  private minutes: number | undefined;
  private club: ClubMatchData | undefined;

  private league: LeagueMatch | undefined;

  constructor(lineup?: Lineup, minutes?: number, club?: ClubMatchData, league?: LeagueMatch) { this.lineup = lineup; this.minutes = minutes; this.club = club; this.league = league; }

  async start(onUpdate: (u: MatchUpdate) => void, onError: (msg: string) => void): Promise<void> {
    const socket: Socket<ServerToClient, ClientToServer> = io({ transports: ['websocket'] });
    this.socket = socket;
    socket.on('match:update', onUpdate);
    socket.on('match:error', e => onError(e.message));
    socket.on('connect_error', () => onError('Keine Verbindung zum Server. Läuft „pnpm dev“? Alternativ ?lokal an die Adresse hängen.'));
    await new Promise<void>((resolve, reject) => {
      socket.emit('match:create', { lineup: this.lineup, minutes: this.minutes, club: this.club, ...this.league }, res => {
        if (res.ok) { this.matchId = res.matchId; resolve(); }
        else { onError(res.message); reject(new Error(res.message)); }
      });
    });
  }

  send(cmd: Command): void {
    this.socket?.emit('match:command', { matchId: this.matchId, command: cmd });
  }

  close(): void {
    this.socket?.disconnect();
  }
}

/** Entwicklungsmodus ohne Server (?lokal): dieselbe Engine läuft im Browser. */
export class LocalMatchClient implements MatchClient {
  private state: MatchState | null = null;
  private onUpdate: (u: MatchUpdate) => void = () => {};
  private onError: (msg: string) => void = () => {};

  private lineup: Lineup | undefined;
  private minutes: number | undefined;
  /** Zeitpunkt des letzten Befehls (Spieluhr in Echtzeit) */
  private lastAt = 0;
  private club: ClubMatchData | undefined;
  private league: LeagueMatch | undefined;

  constructor(lineup?: Lineup, minutes?: number, club?: ClubMatchData, league?: LeagueMatch) { this.lineup = lineup; this.minutes = minutes; this.club = club; this.league = league; }

  async start(onUpdate: (u: MatchUpdate) => void, onError: (msg: string) => void): Promise<void> {
    this.onUpdate = onUpdate;
    this.onError = onError;
    const seed = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 2 ** 31);
    try {
      const lg = this.league, user = lg?.user ?? USER_TEAM, base = user === USER_TEAM ? SAMPLE_SQUADS.h : userSquad(user);
      this.state = createMatch({ id: 'lokal', seed, minutes: this.minutes, scrumNotice: true, kickGame: true, locker: true, teams: { h: clubTeam(base, this.lineup ?? defaultLineup(base), this.club), g: opponentTeam(lg?.opp, user, lg?.oppRoster) }, crowd: leagueCrowd(lg?.opp, lg?.away, lg?.final, user, lg?.venue), kits: leagueKits(lg?.opp, lg?.away, user) });
    } catch (err) { onError(err instanceof Error ? err.message : 'Fehler'); return; }
    this.lastAt = performance.now();
    // Vor dem Anstoß: Coin Toss, der Spieler entscheidet im Match-Bildschirm
    const st = this.state;
    queueMicrotask(() => this.onUpdate({ state: st, events: [] }));
  }

  send(cmd: Command): void {
    if (!this.state) return;
    try {
      const now = performance.now();
      const res = applyCommand(this.state, cmd, now - this.lastAt);
      this.lastAt = now;
      this.state = res.state;
      // asynchron wie beim Server
      queueMicrotask(() => this.onUpdate(res));
    } catch (err) {
      this.onError(err instanceof RuleError ? err.message : 'Interner Fehler');
      if (!(err instanceof RuleError)) console.error(err);
    }
  }

  close(): void {}
}
