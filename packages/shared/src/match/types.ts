import type { Vec } from '../geometry.ts';
import type { PlayerState, TeamId } from '../players.ts';
import type { Wind } from '../wind.ts';

export interface MatchFlags {
  /** Spieler darf Mark (Freitritt) wählen */
  mark: string | null;
  /** Spieler führt einen Freitritt aus */
  fk: string | null;
  /** Spieler führt einen Straftritt aus */
  pen: string | null;
  /** Laufender Vorteil für Heim: Ort des Fouls und verbleibende Phasen */
  adv: { x: number; y: number; n: number } | null;
  /** Kontaktsituation: Ballträger gegen Verteidiger */
  contact: { carrier: string; def: string } | null;
  /** Pods der neuen Phase nach einem Ruck (Spieler-IDs, Pod-Führer zuerst); null = keine Pods aufgestellt */
  pods?: string[][] | null;
  /** Nach gelungener Täuschung im Spielzug: Bonus des Ballträgers im folgenden Kontakt */
  edge?: number;
  /** Heim hat den Ball selbst in die eigene 22 gebracht (Law 18: Kick direkt ins Aus ohne Raumgewinn) */
  taken22?: boolean;
  /** Heim hat den Ball selbst in die eigene Hälfte gebracht (kein 50:22) */
  takenHalf?: boolean;
  /**
   * Spieler, die nach Tackling, Ruck oder Maul in der Situation gebunden sind (Ballträger, Tackler, Ruck-Spieler).
   * Sie stehen am Ruck, nehmen in der folgenden Phase nicht an Pods teil und fehlen in der Abwehr.
   */
  bound?: string[] | null;
  /** Heim verteidigt: Gast-Ballträger ist im Tackling oder Maul, Heim entscheidet, wie viele Spieler dazukommen */
  ruckDef?: RuckDefense | null;
}

/** Offene Entscheidung der Heim-Abwehr bei einem Ruck oder Maul des Gasts */
export interface RuckDefense {
  kind: 'ruck' | 'maul';
  /** Gast-Ballträger */
  carrier: string;
  /** Heim-Tackler (nur Ruck) */
  tackler?: string;
  x: number;
  y: number;
  /** Angriffsphase des Gasts (für den weiteren Angriff) */
  phase: number;
  /** Höchstzahl zusätzlicher Spieler */
  max: number;
}

/** Kick-off-Aufstellung: Stürmer auf einer Seite (oben oder unten), Hintermannschaft auf der anderen, oder gleichmäßig verteilt */
export type KickoffStyle = 'splitTop' | 'splitBottom' | 'even';

export interface Tactics {
  kickoff: KickoffStyle;
}

export interface MatchState {
  id: string;
  seed: number;
  rngState: number;
  phase: number;
  score: Record<TeamId, number>;
  teamNames: Record<TeamId, string>;
  players: PlayerState[];
  ball: { x: number; y: number; held: string | null };
  /** Ballträger von Heim (oder zuletzt beteiligter Spieler) */
  carrier: string;
  wind: Wind;
  flags: MatchFlags;
  /** Taktik-Einstellungen von Heim (fehlt bei älteren Spielständen: Standardwerte) */
  tactics?: Tactics;
}

/* ---------- Befehle des Managers (Heim) ---------- */

export type ContactHow = 'power' | 'step' | 'ground' | 'offload';

export type Order =
  | { player: string; type: 'run'; x: number; y: number }
  /** Lauf mit geplantem Side-Step beim Kontakt */
  | { player: string; type: 'step'; x: number; y: number }
  | { player: string; type: 'pass'; to: string }
  /** free = Frei- oder Straftritt (ohne Druck, +15 m), pen = Straftritt zur Seitenlinie */
  | { player: string; type: 'kick'; x: number; y: number; free?: boolean; pen?: boolean }
  | { player: string; type: 'contact'; how: ContactHow; to?: string };

/* ---------- Spielzüge (Set-Plays) ---------- */

/** Crosslauf: Ball an den Crossläufer geben, nur antäuschen und selbst laufen, oder antäuschen und nach außen passen. */
export type CrossOption = 'give' | 'dummy' | 'dummyPass';
/** Pod-Spielzug: Pod-Führer rennt selbst rein, legt kurz auf einen Pod-Partner ab oder passt hinter den Pod. */
export type PodOption = 'crash' | 'pop' | 'back';

export type SetPlay =
  /** 10-12-10: A passt auf B, läuft um ihn herum und bekommt den Ball zurück */
  | { play: 'loop'; partner: string }
  /** Crosslauf mit Dummy-Option; to = Empfänger außen bei dummyPass */
  | { play: 'cross'; partner: string; option: CrossOption; to?: string }
  /** Spielzug über einen Pod nach dem Ruck; to = Empfänger bei pop/back */
  | { play: 'pod'; pod: number; option: PodOption; to?: string };

export type Command =
  | { type: 'kickoff' }
  | { type: 'turn'; orders: Order[] }
  /** Straftritt aufs Tor */
  | { type: 'goal' }
  | { type: 'drop' }
  /** Gedränge statt Straftritt */
  | { type: 'pscrum' }
  /** Mark ausrufen: Freitritt-Aufstellung */
  | { type: 'markset' }
  /** Spielzug ausführen (ersetzt die Einzelbefehle dieses Zugs) */
  | { type: 'play'; setPlay: SetPlay }
  /** Abwehr bei Ruck oder Maul des Gasts: so viele zusätzliche Spieler schickt Heim hinein */
  | { type: 'commit'; n: number }
  /** Taktik ändern (kostet keine Phase) */
  | { type: 'tactic'; kickoff: KickoffStyle };

/* ---------- Ereignisse für die Darstellung ---------- */

export interface DuelSide {
  who: string;
  stat?: string;
  bonus?: number;
  roll?: number;
  /** Fester Mindestwert statt Würfel */
  fixed?: number;
  total: number;
}

export type Ease = 'io' | 'lin' | 'in' | 'out';

export type MatchEvent =
  /** Spieler und/oder Ball gleichzeitig bewegen; h = Flughöhe des Balls (0 = flach) */
  | { type: 'anim'; ms: number; moves: { id: string; x: number; y: number }[]; ball?: Vec & { h: number }; ease?: Ease }
  /** Ballbesitz wechselt; id null = Ball liegt frei an x/y */
  | { type: 'hold'; id: string | null; x?: number; y?: number }
  | { type: 'duel'; title: string; a: DuelSide; b: DuelSide; win: boolean; text: string }
  | { type: 'log'; text: string; tone?: 'ok' | 'bad'; phase: number }
  | { type: 'banner'; text: string }
  | { type: 'wait'; ms: number }
  | { type: 'score'; h: number; g: number }
  /** Strafbank: off > 0 = vom Feld, 0 = zurück an Position x/y */
  | { type: 'off'; id: string; off: number; x?: number; y?: number };

export interface CommandResult {
  state: MatchState;
  events: MatchEvent[];
}
