import type { Kit } from '../colors.ts';
import type { Crowd } from '../fans.ts';
import type { Vec } from '../geometry.ts';
import type { PlayerDef, PlayerState, TeamId } from '../players.ts';
import type { Wind } from '../wind.ts';
import type { MatchStats } from './stats.ts';
import type { PStatKey } from './ratings.ts';
import type { KickTactic, PlayStyle, RiskTactic } from './kicking.ts';

export interface MatchFlags {
  /** Spieler darf Mark (Freitritt) wählen */
  mark: string | null;
  /** Spieler führt einen Freitritt aus */
  fk: string | null;
  /** Spieler führt einen Straftritt aus */
  pen: string | null;
  /** Grund des Straftritts (für die Anzeige im Penalty-Menü) */
  penWhy?: string | null;
  /** Laufender Vorteil für Heim (Law 8): Ort und Grund des Fouls; vorbei nach 30 m erlaufenem Raumgewinn */
  adv: Advantage | null;
  /** Laufender Vorteil für Gast */
  gadv?: Advantage | null;
  /** Kontaktsituation: Ballträger gegen Verteidiger */
  /** Ballträger im Kontakt; crash = nach einem Crash-Ball (Bonus beim Durchbrechen) */
  contact: { carrier: string; def: string; crash?: boolean } | null;
  /** Pods der neuen Phase nach einem Ruck (Spieler-IDs, Pod-Führer zuerst); null = keine Pods aufgestellt */
  pods?: string[][] | null;
  /** Ball liegt am Boden, ein Heim-Spieler ist dran: aufnehmen oder per Grubber weiterkicken. kicker = wer den Ball zuletzt gekickt hat */
  ground?: { id: string; kicker: string } | null;
  /** Nach gelungener Täuschung im Spielzug: Bonus des Ballträgers im folgenden Kontakt */
  edge?: number;
  /** Free Kick nach einer Mark: Nur der Fänger führt aus (Law 17) */
  fkMark?: boolean | null;
  /** Heim hat den Ball selbst in die eigene 22 gebracht (Law 18: Kick direkt ins Aus ohne Raumgewinn) */
  taken22?: boolean;
  /** Heim hat den Ball selbst in die eigene Hälfte gebracht (kein 50:22) */
  takenHalf?: boolean;
  /**
   * Spieler, die nach Tackling, Ruck oder Maul in der Situation gebunden sind (Ballträger, Tackler, Ruck-Spieler).
   * Sie stehen am Ruck, nehmen in der folgenden Phase nicht an Pods teil und fehlen in der Abwehr.
   */
  bound?: string[] | null;
  /** Position des letzten Rucks (für Pick & Go, solange der Ball dort liegt) */
  ruckAt?: { x: number; y: number } | null;
  /** Heim verteidigt: Gast-Ballträger ist im Tackling oder Maul, Heim entscheidet, wie viele Spieler dazukommen */
  ruckDef?: RuckDefense | null;
  /** Offene Lineout: Heim wählt Spielerzahl und Einwurfziel (eigener Einwurf) oder wo es hebt (Einwurf Gast) */
  lineoutSet?: LineoutSetup | null;
  /** Schneller Einwurf möglich (Law 18): Heim entscheidet, ob es ihn nimmt oder eine Lineout bildet */
  quickThrow?: { x: number; edgeY: number; why?: string; thrower: string } | null;
  /** Phase der laufenden Sequenz: beginnt nach jeder Standardsituation bei 1, jeder Ruck zählt eine Phase weiter */
  phaseNo?: number;
  /** Heim hat die Gasse gewonnen und den Ball im Maul: weiter schieben oder Ball zur 9 */
  maulOpt?: MaulState | null;
  /** Conversion wartet auf den Kick (Kick-Minispiel): Kicker und Abstoßpunkt */
  conv?: { kicker: string; spot: Vec } | null;
  /** Halbzeit: Die Mannschaften sind in der Kabine */
  halftime?: boolean | null;
  /** Heim tritt Kick-off oder 22-m-Drop-out: wartet auf das Ziel */
  restart?: { kind: 'kickoff' | 'dropout'; kicker: string } | null;
  /**
   * Weiß kickt lang Richtung Rot-Malfeld: Rot darf den Ball fangen oder ins Aus gehen lassen (Law 21.11).
   * chance = geschätzte Wahrscheinlichkeit, dass der Ball unberührt im Malfeld tot wird.
   */
  letGo?: { kicker: string; from: Vec; to: Vec; catcher: string; chance: number; grub?: boolean } | null;
  /** Ball von Weiß ins Rot-Malfeld gekickt und tot (Law 21.11): Rot wählt Scrum am Abstoßpunkt oder 22-m-Drop-out */
  deadChoice?: { x: number; y: number } | null;
  /**
   * Kick-off erreicht die 10-m-Linie nicht (Law 12): Rot als nicht schuldiges Team wählt.
   * catcher = Rot-Spieler, der den Ball spielen kann (dann läuft das Spiel weiter); kicker = Kicker von Weiß.
   */
  shortKo?: { x: number; y: number; catcher: string | null; kicker: string; why: string } | null;
  /** Scrum gewonnen: Sobald die 9 den Ball spielt, öffnet sich das Scrum und die Flanker sprinten zum Ball */
  scrumOpen?: boolean | null;
  /** Eigenes Scrum steht noch: so oft wurde schon weiter geschoben (Law 19: bis „Use it“) */
  scrumPushes?: number | null;
  /** Penalty oder Free Kick für Gast: Grund wird angezeigt und muss bestätigt werden */
  /** Entscheidung des Schiedsrichters, die der Manager erst liest und bestätigt (Penalty/Free Kick für Weiß, jedes Scrum nach einem Fehler) */
  notice?: { kind: 'pen' | 'fk' | 'scrum'; x: number; y: number; why: string; feed?: TeamId } | null;
  /** Phasen seit dem letzten toten Ball (lange Sequenzen machen müde) */
  seq?: number;
  /** Erschöpfter Spieler, der nach dem Ruck noch im Abseits steht; n = verbleibende Phasen */
  offside?: { id: string; n: number } | null;
  /**
   * Abseits nach einem Kick im offenen Spiel (Law 10): Spieler, die beim Kick vor dem Kicker standen.
   * Sie bleiben im Abseits, bis der Kicker oder ein Mitspieler von hinten an ihnen vorbeiläuft oder der Gegner kickt.
   */
  kickOff?: { team: TeamId; ids: string[] } | null;
  /** Gelbe Karte, die der Schiedsrichter bei der nächsten Unterbrechung zeigt (Spieler-ID) */
  card?: { id: string; why: string; red?: boolean } | null;
}

export interface Advantage {
  x: number;
  y: number;
  /** Grund des Straftritts, z. B. "Hände im Ruck (Law 15)" */
  why: string;
  /** Worauf es ohne Vorteil zurückgeht: Penalty (Foul) oder Scrum (z. B. Knock-on); ohne Angabe Penalty */
  kind?: 'pen' | 'scrum';
}

export interface LineoutSetup {
  x: number;
  edgeY: number;
  thr: TeamId;
  /** Spieler in der Gasse; fehlt, solange Heim beim eigenen Einwurf noch wählt */
  count?: number;
  /** Warum es diese Lineout gibt und wer warum einwirft */
  why?: string;
}

export interface MaulState {
  /** Ballträger im Maul (der Fänger) */
  jumper: string;
  /** Bisherige Schübe */
  drives: number;
  /** Heim-Spieler im Maul */
  pack: string[];
  /** Gegner, die gegen den Maul binden */
  def: string[];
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

/** Coin Toss (Law 12): Der Gewinner wählt Kick-off oder Seite, der Gegner bekommt das andere. */
export type TossChoice = { choice: 'kick' } | { choice: 'end'; swap: boolean };
export interface Toss {
  winner: TeamId;
  /** Entscheidung des Gasts, falls er gewinnt: Kick-off oder Seite (swap = Seiten getauscht) */
  guest: TossChoice;
  /** Seite, die der Gast nimmt, wenn er wählen darf (Rückenwind gleich nutzen oder für die 2. Halbzeit aufsparen) */
  guestSwap?: boolean;
}

/** Grundeinstellung der Abwehr am gegnerischen Ruck */
export type BlitzTactic = 'none' | 'space' | 'ball';
/** Tiefe der eigenen Hintermannschaft im Angriff */
export type DepthTactic = 'deep' | 'normal' | 'flat';
/** Tempo, mit dem der Ball aus dem eigenen Ruck gespielt wird */
export type RuckSpeedTactic = 'fast' | 'normal' | 'slow';

/** Spieler auf der Ersatzbank */
export interface BenchPlayer extends PlayerDef {
  /** Rückennummer eines Ausgewechselten (seine Nummer auf dem Feld) */
  shirt?: number;
  used?: boolean;
  out?: boolean;
}

/** Höchstzahl der Wechsel je Team (Law 3: bis zu 8 Ersatzspieler) */
export const MAX_SUBS = 8;

export interface Tactics {
  kickoff: KickoffStyle;
  blitz?: BlitzTactic;
  depth?: DepthTactic;
  ruckSpeed?: RuckSpeedTactic;
  /** Kickspiel: Raumgewinn, ausgewogen oder Ballbesitz (für Autopilot und Grafik-Ticker) */
  kicking?: KickTactic;
  /** Risikobereitschaft: sicher, normal oder mutig */
  risk?: RiskTactic;
}

export interface MatchState {
  /** Taktik des Gasts (fehlt: aus dem Vereinsnamen abgeleitet) */
  aiTactics?: PlayStyle;
  /** Trikots beider Teams (fehlt: Heim Rot, Gast Weiß). Die Engine-Texte nennen Rot/Weiß, die Anzeige ersetzt sie mit kitText */
  kits?: { h: Kit; g: Kit };
  /** Teamwerte aus dem Training: Lineout-Abstimmung (Bonus der Gruppen) und eingespielte Spielzüge (Bonus im Pass-Duell) */
  team?: Record<TeamId, { sync: number; setplay: number; pod: number }>;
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
  /** Spieluhr in Echtzeit (fehlt bei älteren Spielständen: ohne Uhr) */
  clock?: MatchClock;
  /** Ersatzbank je Team; used = eingewechselt, out = ausgewechselter Spieler (darf nicht zurück) */
  bench?: Record<TeamId, BenchPlayer[]>;
  /** Wechsel, die beim nächsten toten Ball ausgeführt werden (Law 3) */
  pendingSubs?: { slot: string; bench: string }[];
  /** Geplanter Positionstausch zweier eigener Spieler auf dem Feld (beim nächsten toten Ball) */
  pendingSwaps?: { a: string; b: string }[];
  /** Ausgeführte Wechsel mit Spielminute */
  subs?: { team: TeamId; slot: string; outName: string; inName: string; outSid?: string; inSid?: string; min: number; /** Angezeigte (offizielle) Spielminute */ omin?: number }[];
  /** Spieluhr-Stand der letzten Müdigkeits-Abrechnung */
  fatMs?: number;
  /** Spielstatistik und Ticker (fehlt bei älteren Spielständen) */
  stats?: MatchStats;
  /** Für die Meter-Statistik: wer zuletzt am Phasenende den Ball hatte und wo */
  statPos?: { team: TeamId; x: number } | null;
  /** Ergebnis des Coin Toss (vor dem Anstoß) */
  toss?: Toss;
  /** Zuschauer: daraus der Moralbonus beider Teams in jeder Probe */
  crowd?: Crowd;
  /** Jedes Scrum nach einem Fehler erst mit Begründung zeigen und bestätigen lassen (wie beim Penalty) */
  scrumNotice?: boolean;
  /** Selbst gespielt: Penalty und Conversion als Kick-Minispiel (Pfeil stoppen), sonst würfelt die Engine */
  kickGame?: boolean;
  /** Kabine zur Halbzeit: Das Spiel wartet auf die Halbzeitansprache (Befehl halftime) */
  locker?: boolean;
  /** So oft hat Heim in diesem Spiel am Ruck geblitzt: Der Gegner liest das und kickt öfter in den Raum dahinter */
  blitzSeen?: number;
  /** Moralbonus aus der Halbzeitansprache (zweite Halbzeit) */
  talk?: Partial<Record<TeamId, number>>;
  /** Seitenwahl: swap = Heim spielt in der 1. Halbzeit auf das andere Tor (Bildschirm gespiegelt); first = wer die 1. Halbzeit anstößt */
  ends?: { swap: boolean; first: TeamId };
  /** Wind zu Spielbeginn aus Sicht des Bildschirms (ungespiegelt), für die Seitenwahl */
  wind0?: Wind;
}

/** Wird das Feld gerade gespiegelt dargestellt (Heim spielt nach links)? */
export const screenFlip = (s: Pick<MatchState, 'clock' | 'ends'>): boolean => (s.clock?.half === 2) !== !!s.ends?.swap;

export interface MatchClock {
  /** Spieldauer in Minuten (10 bis 80, in 10er-Schritten), je Halbzeit die Hälfte */
  minutes: number;
  half: 1 | 2;
  /** Gespielte Zeit in ms seit Anpfiff (in der 2. Halbzeit ab minutes/2) */
  ms: number;
  /** Abpfiff */
  over: boolean;
}

/** Wählbare Spieldauern in Minuten */
export const MATCH_MINUTES = [10, 20, 30, 40, 50, 60, 70, 80] as const;
/** Offizielle Spieldauer (Law 5). Die gewählte Spieldauer ist die echte Zeit; angezeigt wird immer auf 80 Minuten hochgerechnet */
export const OFFICIAL_MINUTES = 80;
/** Angezeigte Spielzeit (ms) zur Engine-Zeit: Faktor 80 / gewählte Minuten (bei 10 Minuten zählt jede echte Minute als 8 Spielminuten) */
export const officialMs = (ms: number, minutes: number): number => (ms * OFFICIAL_MINUTES) / (minutes || OFFICIAL_MINUTES);
/**
 * Realistisches Spieltempo (World Rugby, RWC 2019: rund 36 Minuten Ball im Spiel, 176 Rucks, 40 Punkte, 6 Tries je Spiel):
 * Jede Szene zählt mit ihrer offiziellen Dauer, egal wie lang das Spiel eingestellt ist. Eine Phase dauert so etwa 10 bis 12 Sekunden.
 * Laufzeit im Spiel (Animation) zählt mit dem Faktor BIP_FACTOR als offizielle Spielzeit.
 */
export const BIP_FACTOR = 1.2;
/** Engine-Zeit (ms, auf die gewählte Spieldauer bezogen) für eine offizielle Dauer */
export const engineMs = (official: number, minutes: number): number => (official * (minutes || OFFICIAL_MINUTES)) / OFFICIAL_MINUTES;
/** Echte Animationsdauer eines ganzen Spiels bei normalem Tempo (Minuten, gemessen) */
export const REAL_PLAY_MINUTES = 20;
/** Abspieltempo der Animationen: Kurze Spiele laufen schneller ab, damit trotzdem ein ganzes Spiel hineinpasst */
export const playRate = (minutes: number): number => Math.min(2.5, Math.max(1, REAL_PLAY_MINUTES / (minutes || OFFICIAL_MINUTES)));
/** Angezeigte Spielminute (0 bis 80) */
export const officialMinute = (c: Pick<MatchClock, 'ms' | 'minutes'>): number => Math.floor(officialMs(c.ms, c.minutes) / 60_000);

/* ---------- Befehle des Managers (Heim) ---------- */

export type ContactHow = 'power' | 'step' | 'ground' | 'offload';

export type Order =
  | { player: string; type: 'run'; x: number; y: number }
  /** Lauf mit geplantem Side-Step beim Kontakt */
  | { player: string; type: 'step'; x: number; y: number }
  | { player: string; type: 'pass'; to: string }
  /** free = Frei- oder Straftritt (ohne Druck, +15 m), pen = Straftritt zur Seitenlinie */
  | { player: string; type: 'kick'; x: number; y: number; free?: boolean; pen?: boolean; grub?: boolean; drop?: boolean }
  | { player: string; type: 'contact'; how: ContactHow; to?: string };

/* ---------- Spielzüge (Set-Plays) ---------- */

/** Crosslauf: Ball an den Crossläufer geben, nur antäuschen und selbst laufen, oder antäuschen und nach außen passen. */
export type CrossOption = 'give' | 'dummy' | 'dummyPass';
/**
 * Pod-Spielzug: Pod-Führer rennt selbst rein, legt kurz auf einen Pod-Partner ab, passt hinter den Pod
 * (back): Ein Back von der Ballseite hinterläuft den Pod und bekommt den Ball im Lauf, der Pod dient als Schild. behind ist dasselbe (älterer Name).
 */
export type PodOption = 'crash' | 'pop' | 'back' | 'behind';

/**
 * Spielzüge. via: Der Ballträger (z. B. die 9 am Ruck) passt zuerst auf diesen Spieler (z. B. die 10), der dann den Spielzug startet.
 */
export type SetPlay =
  /** 10-12-10: A passt auf B, läuft um ihn herum und bekommt den Ball zurück */
  | { play: 'loop'; partner: string; via?: string }
  /** Crosslauf mit Dummy-Option; to = Empfänger außen bei dummyPass */
  | { play: 'cross'; partner: string; option: CrossOption; to?: string; via?: string }
  /** Cross-Kick: hoher Kick in den freien Raum auf einen flach stehenden Jäger (meist den Flügel) */
  | { play: 'crosskick'; partner: string; x?: number; y?: number; via?: string }
  /** Pick & Go: Ein Stürmer nimmt den Ball hinten am Ruck auf und geht direkt in den Kontakt */
  | { play: 'pickgo'; partner: string }
  /** Nr. 8 bricht am Scrum oder Ruck aus, die 9 rückt außen als Anspielstation heraus (2 gegen 1): Pass auf die 9 oder Dummy und selbst */
  | { play: 'eight'; partner: string; option: 'pass' | 'dummy'; /** Ausbruchsrichtung quer übers Feld: −1 = zu kleineren y, 1 = zu größeren y (fehlt: Seite mit weniger Verteidigern) */ dir?: -1 | 1 }
  /** Spielzug über einen Pod nach dem Ruck; to = Empfänger bei pop/back */
  | { play: 'pod'; pod: number; option: PodOption; to?: string };

export type Command =
  /** Anstoß; toss = Entscheidung von Heim nach dem Coin Toss (fehlt: Gast stößt an, Seiten wie gewohnt) */
  | { type: 'kickoff'; toss?: TossChoice }
  | { type: 'turn'; orders: Order[] }
  /** Straftritt aufs Tor */
  /** aim: Pfeilstellung -1 … 1 aus dem Kick-Minispiel (ohne: Würfel) */
  | { type: 'goal'; aim?: number }
  /** Conversion treten (Kick-Minispiel: aim -1 … 1, ohne: Würfel) */
  | { type: 'conv'; aim?: number }
  /** Aus der Kabine: Halbzeitansprache (ohne: keine), dann Anstoß zur zweiten Halbzeit */
  | { type: 'halftime'; talk?: import('./teamtalk.ts').TalkId }
  | { type: 'drop' }
  /** Gedränge statt Straftritt */
  | { type: 'pscrum' }
  /** Mark ausrufen: Freitritt-Aufstellung */
  | { type: 'markset' }
  /** Spielzug ausführen (ersetzt die Einzelbefehle dieses Zugs) */
  | { type: 'play'; setPlay: SetPlay }
  /** Abwehr bei Ruck oder Maul des Gasts: so viele zusätzliche Spieler schickt Heim hinein */
  | { type: 'commit'; n: number; blitz?: 'space' | 'ball' | 'none' }
  /** Lineout: eigene Spielerzahl (count) oder Einwurfziel (target); beim Einwurf des Gasts: wo Heim hebt (target oder none) */
  | { type: 'lineout'; count?: number; target?: 'front' | 'middle' | 'back' | 'none' }
  /** Maul nach gewonnener Gasse: schieben (push) oder Ball zur 9 */
  /** brk: Ausbruch des letzten Spielers hinten am Maul (wie die 8 im Scrum), links (-1) oder rechts (1) */
  | { type: 'maul'; push: boolean; brk?: { option: 'pass' | 'dummy'; dir?: -1 | 1 } }
  /** Eigenes Scrum steht stabil: weiter nach vorn schieben, bevor die 9 den Ball spielt */
  | { type: 'scrumPush' }
  /** Auswechslung (Law 3): Spieler auf Platz slot (z. B. h12) gegen den Bankspieler bench (z. B. hb3); wird beim nächsten toten Ball ausgeführt. cancel nimmt einen geplanten Wechsel zurück. */
  | { type: 'sub'; slot: string; bench: string; cancel?: boolean }
  /** Positionstausch zweier eigener Spieler auf dem Feld (kein Wechsel, zählt nicht gegen das Limit); cancel nimmt ihn zurück */
  | { type: 'swap'; a: string; b: string; cancel?: boolean }
  /** Langer Kick von Weiß Richtung Malfeld: fangen (go = false) oder ins Aus gehen lassen (go = true) */
  | { type: 'letgo'; go: boolean }
  /** Schnellen Einwurf nehmen (go) oder Lineout bilden */
  | { type: 'quickthrow'; go: boolean }
  /** Nach Law 21.11: Scrum am Abstoßpunkt oder 22-m-Drop-out */
  | { type: 'deadball'; pick: 'scrum' | 'dropout' }
  /** Kick-off zu kurz (Law 12): Ball spielen, Scrum in der Mitte oder Kick-off wiederholen */
  | { type: 'shortko'; pick: 'play' | 'scrum' | 'rekick' }
  /** Taktik ändern (kostet keine Phase) */
  | { type: 'tactic'; kickoff?: KickoffStyle; blitz?: BlitzTactic; depth?: DepthTactic; ruckSpeed?: RuckSpeedTactic; kicking?: KickTactic; risk?: RiskTactic }
  /** Eigener Kick-off oder 22-m-Drop-out: Ziel des Drop-Kicks */
  | { type: 'restart'; x: number; y: number }
  /** Entscheidung des Schiedsrichters gegen Heim (Penalty oder Free Kick für Gast) gelesen und bestätigt */
  | { type: 'ack' };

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
  /** Seitenwechsel zur Halbzeit: Darstellung spiegeln (Heim spielt auf dem Bildschirm nach links) */
  | { type: 'side'; flip: boolean }
  | { type: 'wait'; ms: number }
  /** Wechsel: Name auf dem Platz id hat sich geändert */
  | { type: 'sub'; id: string; name: string }
  | { type: 'score'; h: number; g: number }
  /** Spielerstatistik: Zähler k von Spieler id steigt um n (für Bewertung und Textkommentar) */
  | { type: 'ps'; id: string; k: PStatKey; n: number; to?: string }
  /** Strafbank: off > 0 = vom Feld, 0 = zurück an Position x/y */
  | { type: 'off'; id: string; off: number; x?: number; y?: number };

export interface CommandResult {
  state: MatchState;
  events: MatchEvent[];
}
