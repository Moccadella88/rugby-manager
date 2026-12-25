/**
 * Match-Engine: Ein Befehl rein, neuer Spielstand und Ereignisse raus.
 *
 * Die Engine rechnet alles sofort aus (inklusive Würfel) und schreibt dabei eine
 * Ereignisliste (Bewegungen, Ballflüge, Duelle, Spielbericht). Der Client spielt diese
 * Ereignisse nur noch als Animation ab. Gewürfelt wird ausschließlich hier, auf dem Server.
 */
import { kickSideMalus, passSideMalus } from './sides.ts';
import { POST_HALF, bestKickerOf, kickAim, kickResult } from './kickgame.ts';
import { talkEffect, type TalkId } from './teamtalk.ts';
import {
  ARM, H, HALFWAY, HIGH_TACKLE_CHANCE, MARK_LINE, OPP_22, OWN_POSTS, OWN_TRY, POSTS, REACT, RUCK_FOUL_CHANCE, TRY, W, YELLOW_CHANCE, YELLOW_PHASES, RED_OFF, RED_SHARE,
} from '../constants.ts';
import { clamp, dist, inField, nearest, stepToward, type Vec } from '../geometry.ts';
import { moraleBonus } from '../fans.ts';
import { fatigueFactor, leaderMorale, scrumTraitBonus, traitBonus, type TraitCtx, type TraitSituation } from '../traits.ts';
import { FATIGUE_KEYS, freshMalus, dropKickRange, jumpBonus, kickRange, packWeight, passRange, teamBonus, weightEdge, type PlayerState, type TeamId } from '../players.ts';
import { Rng } from '../rng.ts';
import { colorText } from '../colors.ts';
import { driftWind, goalWind, mirrorWind, windDrift, windText } from '../wind.ts';
import {
  aiPodRuckFormation, aiRuckFormation, conversionFormation, dropOutFormation, freeKickFormation, kickoffAim, kickoffFormation, mirrorFormation, podRuckFormation, ruckFormation, scrumFormation, boundSpots, COVER_DEPTH, type Formation,
} from './formations.ts';
import {
  POD_GROUPS, MAUL_COMMIT_MAX, RUCK_COMMIT_MAX, canSupport, commitHelpers, commitOptions, guestRuckers, maulDefenseBonus, podSystem, ruckDefenseBonus, validateSetPlay,
  blitzBallOption, breakPower, maulBreakers,
} from './plays.ts';
import { kickBlockChance, CRASH_BONUS, TACKLE_LOSS, TACKLE_LOSS_BIG, forwardPassRisk, INTERCEPT_NEED, interceptChance, MAX_CHAIN, RuleError, STAND_BONUS, PASS_BASE, passDifficulty, shortPassBonus, powerBonus, canOffload, catchPoint, findPlayer, normalizeOrders } from './rules.ts';
import { LINEOUT_COUNTS, LINEOUT_DEF_BONUS, lineoutLabel, TARGET_LABEL, THROW_NEED, throwResult, SYNC_NEED, groupSync, lineoutContest, lineoutFormation, lineoutGroups, lineoutTargets, type LineoutTarget } from './lineout.ts';
import { prefersStep, runLine, runStyle } from './runlines.ts';
import { fieldPos } from './fieldpos.ts';
import { KICK_WHAT, backfield, hasChaser, progressOf, guestStyle, kickChance, kickTarget, liveStyle, penaltyChoice, pickKick, zoneOf, ZONE_LABEL, type KickKind } from './kicking.ts';
import { culpritWeight, visOf, disOf, foulFactor, groupFoulFactor, visionOf } from './mental.ts';
import { emptyStats, type MatchStats, type StatKey, type TickerItem } from './stats.ts';
import { emptyPStats, type PStatKey } from './ratings.ts';
import { BIP_FACTOR, MAX_SUBS, engineMs, officialMinute, screenFlip, type BenchPlayer, type Command, type CommandResult, type CrossOption, type DuelSide, type Ease, type KickoffStyle, type LineoutSetup, type MatchEvent, type MatchState, type MaulState, type Order, type PodOption, type RuckDefense, type TossChoice } from './types.ts';

/**
 * Zeit, die zusätzlich zu den Animationen vergeht (Spielminuten in ms): Ruck und Maul bilden sich, Standards werden aufgestellt,
 * Erhöhung und Kicks werden vorbereitet. Echte Werte liegen etwas höher; das Spiel bleibt so flüssig.
 */
export const STOP = { ruck: 5_000, maul: 8_000, scrum: 30_000, lineout: 20_000, pen: 30_000, fk: 15_000, conversion: 60_000, dropout: 15_000 } as const;



interface DuelSpec {
  title: string;
  /** team: wessen Moral (Fans) zählt; a ist ohne Angabe Heim, b ohne Angabe kein Team (Schwierigkeit) */
  a: { who: string; stat: string; bonus: number; team?: TeamId };
  b: { who: string; stat?: string; bonus?: number; fixed?: number; team?: TeamId };
  /** Beteiligte Spieler für die Spielerstatistik (a: Ballträger/Passgeber/Kicker, b: Gegenspieler oder Passempfänger) */
  pa?: PlayerState;
  pb?: PlayerState;
  /** Wer bei Gleichstand gewinnt */
  tie: 'a' | 'b';
  win: string;
  lose: string;
}

interface DuelResult {
  win: boolean;
  ra: number;
  rb: number;
  ta: number;
  tb: number;
}

type CatchResult = 'clean' | 'secured' | 'knock';

/** Führt einen Befehl aus. Der übergebene Zustand bleibt unverändert. */
/**
 * Führt einen Befehl aus. Die Spieluhr läuft nur, solange sich Ball und Spieler bewegen (Animationen);
 * während der Zugauswahl steht sie. dtMs wird nicht mehr verwendet (nur noch für alte Aufrufer).
 */
export function applyCommand(state: MatchState, cmd: Command, _dtMs = 0): CommandResult {
  const s: MatchState = structuredClone(state);
  if (s.clock?.over) throw new RuleError('Abpfiff: Das Spiel ist vorbei.');
  const e = new MatchEngine(s);
  e.run(cmd);
  return { state: s, events: e.finish() };
}


/**
 * Gestoppter Maul (Law 16): Chance, dass der Ball nach „Use it“ noch gespielt wird (Play on) statt Scrum.
 * Viele bindende Verteidiger und ein klar verlorenes Duell halten den Ball eher fest.
 */
export function maulOutChance(binders: number, margin: number): number {
  return Math.max(0.75, Math.min(0.92, 0.92 - Math.max(0, binders - 4) * 0.02 - Math.max(0, margin - 1) * 0.015));
}
/** Freier Lauf: Der Ballträger läuft weiter, bis ein Gegner, der ihn noch angreifen kann, neu so nah herankommt (m) */
const FREE_NEAR = 5;
/** Welche Plätze nach einem Ruck zuerst leer bleiben, wenn Spieler am Ruck gebunden sind */
const SLOT_DROP = ['h7', 'h6', 'h11', 'h14', 'h13', 'h12', 'h5', 'h3', 'h8', 'h1', 'h4', 'h2', 'h15', 'h10'];

/** Verzögerung (in Phasen) eines Verteidigers, der einen Läufer ohne Ball verfolgt */
const DRAWN_DELAY = 0.3;
/** Abseits aus Erschöpfung: ab so vielen Phasen ohne Unterbrechung möglich, Chance je weitere Phase, Obergrenze */
/** Beschreibungen der Fouls: was passiert ist und welche Regel es verbietet (World Rugby Laws) */
const who = (t: string, p: PlayerState) => `${t} Nr. ${p.shirt ?? p.n} ${p.name}`;
const FOUL = {
  high: (d: PlayerState, c: PlayerState) => `${who('Gast', d)} tackelt Nr. ${c.shirt ?? c.n} ${c.name} zu hoch, über der Sanktionslinie. Tacklings müssen darunter bleiben, Kontakt mit Kopf oder Hals ist verboten (Law 9)`,
  offsideIn: (t: string, d: PlayerState) => `${who(t, d)} stand nach dem Ruck noch vor der Abseitslinie und greift ins Spiel ein. Wer nicht im Ruck gebunden ist, muss erst hinter den letzten Fuß des Rucks zurück (Law 15)`,
  offsideTackle: (t: string, d: PlayerState) => `${who(t, d)} tackelt aus dem Abseits. Nach dem Ruck stand dieser Spieler noch vor dem letzten Fuß des Rucks und hätte erst dahinter zurücklaufen müssen (Law 15)`,
  hands: (t: string, p: PlayerState) => `${who(t, p)} greift im Ruck mit den Händen nach dem Ball. Sobald ein Ruck gebildet ist, darf der Ball nur noch mit den Füßen gespielt werden (Law 15)`,
  ruckOffside: (t: string, p: PlayerState) => `${who(t, p)} steht am Ruck vor der Abseitslinie und behindert den Gegner. Wer nicht im Ruck gebunden ist, muss hinter dem letzten Fuß seiner Mitspieler im Ruck stehen (Law 15)`,
  earlyBreak: (t: string, p: PlayerState) => `${who(t, p)} löst sich zu früh aus dem Scrum, bevor die Nr. 9 den Ball gespielt hat. Alle Stürmer müssen gebunden bleiben, bis das Scrum endet (Law 19)`,
  tenMetre: (t: string, p: PlayerState) => `${who(t, p)} stand beim Kick vor dem eigenen Kicker und ist nicht aus dem 10-m-Kreis um den Fänger herausgegangen. Wer nach einem Kick im Abseits ist, muss sich von dort sofort entfernen und darf erst eingreifen, wenn ein Mitspieler von hinten an ihm vorbeigelaufen ist (Law 10)`,
  holdOn: (t: string, p: PlayerState, d: PlayerState) => `${who(t, p)} hält den Ball am Boden fest, obwohl ${d.team === 'g' ? 'Gast ' : ''}Nr. ${d.shirt ?? d.n} ${d.name} schon auf den Beinen über dem Ball steht und keine eigenen Helfer da sind. Der getackelte Spieler muss den Ball sofort freigeben, ablegen oder passen (Law 14)`,
  scrum: (t: string) => `Die ${t}-Packung bricht unter dem Druck ein und lässt das Scrum zusammenfallen. Ein Scrum muss stabil gehalten werden, Einknicken oder Zusammenbrechen wird bestraft (Law 19)`,
};

/** Ins Aus gehen lassen: Landepunkt höchstens so weit vor der Mallinie, Abstoßpunkt mindestens so viel weiter vorn, Mindestchance */
const LETGO_DEPTH = 10, LETGO_GAIN = 20, LETGO_MIN = 0.25;
/** Taktik: Verschiebung der Backs (m) und Bonus/Malus in der Probe */
const DEPTH_SHIFT = 2.5, DEPTH_EDGE = 0.5, RUCK_TEMPO = 0.5;
/** Banner, die im Ticker erscheinen */
const TICKER_KINDS = ['TRY', '+2 CONVERSION', '+3', 'DROP-GOAL GAST', 'PENALTY', 'FREE KICK', 'GELBE KARTE', 'ROTE KARTE', 'TURNOVER', 'INTERCEPT', '50:22', 'HALBZEIT', 'ABPFIFF', 'VORPASS', 'VORTEIL VORBEI', 'WECHSEL'];
/** Anspielstationen beim Fang eines Kicks: seitlicher Abstand zum Fänger und wie weit dahinter (Meter) */
const SUPPORT_W = 6, SUPPORT_BACK = 1.5;
/** Höchstens so viele Meter läuft die Angriffslinie während eines Passes nach vorn */
export const PASS_RUN_MAX = 4;
/** Freie Angreifer weichen für die Staffelung höchstens so weit zurück (sonst laufen alle mit nach vorn) */
const MAX_DROP = 1;
/** Welche Fähigkeiten in einer Probe zählen: [Spieler a (pa), Spieler b (pb)]. receive/jumpA: pb zählt für die Seite a */
function duelCtx(title: string): [TraitCtx | null, TraitCtx | 'jumpA' | null] {
  if (/^Offload/.test(title)) return ['offload', 'receive'];
  if (/Pass|Loop|Crosslauf|Dummy|Pod/.test(title)) return ['pass', 'receive'];
  if (title === 'Side-Step') return ['step', 'tackle'];
  if (/Tackling|Crash-Ball/.test(title)) return ['carry', 'tackle'];
  if (title === 'Box-Kick') return ['box', null];
  if (/Penalty aufs Tor|Drop-Goal|Conversion/.test(title)) return ['goal', null];
  if (/Kick|Grubber|Drop-out|Penalty zur Seitenlinie|Free Kick/.test(title)) return ['kick', null];
  if (title === 'Luftkampf') return ['catch', 'catch'];
  if (title === 'Fangen' || title === 'Ballsicherheit') return ['catch', null];
  if (title === 'Lineout') return ['jump', 'jump'];
  return [null, null];
}

/** Begründung mit Regel für ein Scrum (wie beim Penalty), nach dem Grund */
export function scrumLaw(why: string, feed: TeamId): string {
  const team = feed === 'h' ? 'Rot' : 'Weiß', other = feed === 'h' ? 'Weiß' : 'Rot';
  if (/Vorpass/.test(why)) return `Vorpass (Law 11): Der Ball darf nur seitlich oder nach hinten gepasst werden. Steht der Empfänger flach, besonders beim Pass in den Lauf, rutscht der Ball leichter nach vorn. Sanktion: Scrum für das andere Team, also ${team}.`;
  if (/Knock-on/.test(why)) return `Knock-on (Law 11): Der Ball ist ${other} nach vorn aus den Händen gefallen und hat den Boden oder einen anderen Spieler berührt. Kann der Gegner keinen Vorteil daraus ziehen, gibt es ein Scrum für das Team ohne Fehler, also ${team}.`;
  if (/Maul/.test(why)) return `Erfolgloser Maul (Law 16): Kommt ein Maul zum Stehen oder bewegt sich nicht mehr vorwärts und der Ball wird nicht in angemessener Zeit gespielt, bekommt das Team das Scrum, das beim Entstehen des Mauls nicht im Ballbesitz war, also ${team}.`;
  if (/Einwurf nicht gerade/.test(why)) return `Schiefer Einwurf (Law 18): Der Ball muss gerade über die Mittellinie der Gasse geworfen werden. Bei einem schiefen Wurf wählt der Gegner Lineout oder Scrum; ${team} nimmt das Scrum mit eigenem Einwurf.`;
  if (/10-m-Linie|Kick-off geht direkt ins Aus|Restart-Kick|22-m-Linie nicht/.test(why)) return `Restart-Fehler (Law 12): Der Kick-off muss die 10-m-Linie erreichen (auch nach dem Aufspringen) und darf nicht direkt ins Aus gehen, ein Drop-out muss die 22-m-Linie überqueren. Sonst wählt der Gegner, hier ${team}, unter anderem ein Scrum in der Mitte.`;
  if (/Malfeld|Abstoßpunkt/.test(why)) return `Ball im Malfeld tot (Law 21): Hat der Angreifer den Ball ins Malfeld gebracht und er geht dort ins Aus, wählt der Verteidiger den 22-m-Drop-out oder ein Scrum an der Stelle, wo der Ball getreten wurde. ${team} wirft ein.`;
  return '';
}

/** Neustart: Jäger des kickenden Teams sind die Spieler bis so weit seitlich vom Landepunkt (ohne Flügel und Fullback) */
const KO_RUSH_W = 22;
/** Ruck: So lange braucht der Tackler, um aufzustehen und den Ball zu spielen; so viel später darf der erste Helfer kommen */
export const TACKLER_UP = 1.0, SUPPORT_SLACK = 0.5, DEF_GATE = 0.5;
/**
 * Tempo der Unterstützung am Ruck: Je Sekunde, die der erste Helfer vor (+) oder nach (−) dem ersten Verteidiger
 * am Ball ist, gibt es diesen Bonus im Ruck-Duell (begrenzt auf ±RACE_MAX).
 */
export const RACE_PER_S = 1.2, RACE_MAX = 2;
export const raceBonus = (race: { tA: number; tD: number }): number => Math.round(clamp((race.tD - race.tA) * RACE_PER_S, -RACE_MAX, RACE_MAX) * 10) / 10;
/**
 * Ball nicht freigegeben (Law 14): Steht ein Verteidiger vor den Helfern über dem Ball, hält der Getackelte ihn oft zu lange fest.
 * Chance bis HOLD_MAX bei voller Verspätung (SUPPORT_SLACK), mal Disziplin-Faktor; ein Ballräuber provoziert es öfter.
 */
export const HOLD_MAX = 0.35;
/** So weit (m) hinter der Seitenlinie gilt ein Kick als „weit ins Aus“: kein schneller Einwurf */
export const FAR_TOUCH = 4;
/**
 * Box-Kick: kurzer, kontrollierter Kick des Gedrängehalbs, sein Spezialgebiet (Bonus auf die Kickprobe, Distanz zählt erst ab 20 m).
 * Verzieht er doch, landet der Ball nur bis 7 m neben dem Ziel.
 */
export const BOX_SKILL = 1.5, BOX_MISS = 7;
/**
 * Flugzeit eines Kick-offs oder Drop-outs: Kurze Neustarts werden steil getreten (bis 3,6 s in der Luft, die Jäger kommen unter den Ball),
 * je weiter der Kick, desto flacher und kürzer ist er in der Luft.
 */
export const restartHang = (dd: number, rmax = 55): number => kickFlight(dd, rmax, 'restart').T;

/** Art des Kicks für die Flugkurve: Grundwinkel beim kürzesten Kick */
/** Zusatzzeit der Jagdlinie (s): Sie läuft weiter, während der Fänger den Ball sichert */
export const CHASE_EXTRA = 0.5;
/** Weiteste Strecke (m), die ein aufspringender Ball zurückspringt */
export const BOUNCE_BACK_MAX = 2;
/** Bonus des ersten Tacklers gegen den Fänger eines Kicks (Jäger mit Anlauf gegen fast stehenden Fänger) */
export const CHASE_TACKLE = 1.5;
export type KickArc = 'restart' | 'box' | 'cross' | 'punt' | 'touch';
const ARC_ANGLE: Record<KickArc, number> = { restart: 76, box: 78, cross: 68, punt: 58, touch: 45 };
/** Abflugwinkel beim weitesten Kick (Grad, nahe der Kickweite des Kickers) */
export const ARC_MIN = 35;
const G = 9.81;
/**
 * Physikalische Flugkurve (Wurfparabel ohne Luftwiderstand): Je näher der Kick an die Kickweite des Kickers geht,
 * desto flacher wird der Abflugwinkel (vom Grundwinkel bis 35°, quadratisch mit dem Anteil an der Kickweite). Aus Weite und Winkel folgen Abfluggeschwindigkeit,
 * Flugzeit T = 2·v·sin(θ)/g und Scheitelhöhe v²·sin²(θ)/(2g).
 */
export function kickFlight(dd: number, rmax: number, arc: KickArc): { T: number; apex: number; angle: number } {
  const share = clamp(dd / Math.max(rmax, 10), 0, 1);
  // Kurze Kicks bleiben steil, erst gegen die Kickweite wird die Kurve deutlich flacher
  const deg = ARC_ANGLE[arc] - (ARC_ANGLE[arc] - ARC_MIN) * share * share, th = (deg * Math.PI) / 180;
  const v = Math.sqrt((Math.max(dd, 3) * G) / Math.sin(2 * th));
  const vy = v * Math.sin(th);
  return { T: clamp((2 * vy) / G, 0.8, 4.5), apex: (vy * vy) / (2 * G), angle: Math.round(deg) };
}
/** Erlaufener Raumgewinn, nach dem der Vorteil eines Straftritts vorbei ist (Meter) */
const ADV_GAIN = 30;
/** Beim Scrum-Vorteil (Knock-on) reicht weniger Raumgewinn, bis er vorbei ist */
const ADV_GAIN_SCRUM = 10;
/** Chance, dass ein aufspringender Kick nach vorn weiterspringt: 25 % bei Kicken 0 bis etwa 70 % bei Kicken 3,7 */
export const bounceForward = (kck: number): number => clamp(0.25 + kck * 0.12, 0.25, 0.7);
const advGain = (kind?: 'pen' | 'scrum') => (kind === 'scrum' ? ADV_GAIN_SCRUM : ADV_GAIN);
/** Wie weit (in Phasen Laufzeit) sich Spieler während eines Rucks neu formieren können */
const REFORM_REACH = 1;
/** Die 9 sprintet zu jedem Ruck: Sie darf bis zu zwei Phasen Laufweg zurücklegen, dafür bleibt der Ball etwas länger im Ruck */
const HALF_REACH = 2;
/** Drop-Kick-Malus in der Kickprobe (Ball springt vor dem Treffen auf) */
const DROP_MALUS = 1;
/** Chance, dass ein Abseitsspieler im 10-m-Kreis um den Fänger stehen bleibt und eingreift (Law 10.4) */
const TEN_M_FOUL = 0.25;
/** Kick-off zu kurz: Chance, dass ein deutlich früher ankommender Jäger den Ball versehentlich berührt (Law 12) */
const KO_TOUCH = 0.3;
/** Platzvergabe im offenen Spiel: Aufpreis (m²), wenn ein Stürmer einen Back-Platz füllt oder umgekehrt, und für fremde Spieler auf 10 und 15 */
const SLOT_SWITCH = 150, SLOT_KEY = 60;
/**
 * Müdigkeit je ganzes Spiel (unabhängig von der eingestellten Spiellänge): Grundverlust Stürmer bzw. Backs,
 * dazu je gelaufenem Meter und je Phase mit Kontakt. Halbzeit: Erholung.
 */
const FAT_FWD = 12, FAT_BACK = 8, FAT_METRE = 0.0032, FAT_CONTACT = 0.12, FAT_HALFTIME = 4;
/** Geöffnetes Scrum: Die übrigen Stürmer stehen erst auf und folgen mit diesem Anteil ihres Tempos */
const SCRUM_REST_SPEED = 0.5;
/** Hinterlaufen: Ballannahme so viele Meter hinter dem Pod; Verteidiger in diesem Abstand zum Pod bleiben am Schild hängen */
const POD_BEHIND_DEPTH = 2.5, POD_SHIELD = 3;
/** Chance je Scrum, dass sich ein Flanker zu früh löst (Freitritt, Law 19) */
const SCRUM_EARLY_BREAK = 0.02;
/** Ab diesem Vorsprung im Scrum-Duell bricht die unterlegene Packung ein (Penalty-Vorteil, Law 19) */
const SCRUM_DOMINANCE = 5;
/** Einwurf im Scrum: Timing der eigenen 9 und gerader Einwurf auf die eigene Seite (Law 19) */
export const SCRUM_FEED_BONUS = 3;
/** Ab so vielen Blitzen von Heim im Spiel liest der Gegner das Muster und kickt hinter die Linie */
export const BLITZ_READ = 3;
/** Für einen Kick lässt sich die 10 so tief hinter die 9 fallen (m) */
const POCKET_DEPTH = 9;
/** Weiter schieben im stabilen Scrum: höchstens so oft, dann ruft der Schiedsrichter „Use it“ */
export const SCRUM_PUSH_MAX = 2;
/** Raumgewinn je gewonnenem Schub im Scrum (m je Würfelpunkt Vorsprung, höchstens 4 m) */
const SCRUM_PUSH_M = 1;
/** Schneller Einwurf (Law 18): ein Spieler muss so nah an der Stelle sein, wo der Ball ins Aus ging; Ziel so weit im Feld (mindestens 5 m); Mindestwert der Wurfprobe; Chance, dass Weiß ihn nimmt */
/** Lauf zum Try: Ablegen, sobald ein Gegner so nah ist (m); Zeitschritt der Laufsimulation (Phasen) */
const TRY_CLOSE = 3, TRY_DT = 0.2;
const QT_REACH = 15, QT_DEPTH = 7, QT_NEED = 3, QT_GUEST = 0.3;
const TIRED_FROM = 4, TIRED_STEP = 0.05, TIRED_MAX = 0.3;

/** Kommazahlen in Texten: eine Nachkommastelle, deutsches Komma (z. B. 2,4) */
export const fmtNums = (t: string): string => t.replace(/\d+\.\d+/g, m => String(Math.round(Number(m) * 10) / 10).replace('.', ','));

const KICKOFF_TEXT: Record<KickoffStyle, string> = {
  splitTop: 'aufgeteilt (Stürmer oben)', splitBottom: 'aufgeteilt (Stürmer unten)', even: 'gleichmäßig verteilt',
};

/**
 * Aufsprung nach physikalischen Regeln: base = Rollweite nach vorn aus der waagerechten Geschwindigkeit beim Aufkommen.
 * Meist springt er nach vorn weiter (fwdP), sonst bleibt er fast liegen, verspringt zur Seite oder höchstens 2 m zurück.
 */
export function bounceRoll(fwdP: number, base: number, rnd: () => number): { ang: number; roll: number; how: string } {
  const u = rnd();
  if (u < fwdP) return { ang: (rnd() - 0.5) * 0.7, roll: base * (0.8 + rnd() * 0.6), how: base > 5 ? 'springt flach weiter nach vorn' : 'tickt kurz nach vorn' };
  const v = (u - fwdP) / (1 - fwdP);
  if (v < 0.4) return { ang: (rnd() - 0.5) * 1.2, roll: 0.5 + rnd() * 1.5, how: 'stellt sich auf und bleibt fast liegen' };
  if (v < 0.88) return { ang: (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7), roll: base * (0.35 + rnd() * 0.4), how: 'verspringt zur Seite' };
  return { ang: Math.PI + (rnd() - 0.5) * 0.8, roll: 0.5 + rnd() * BOUNCE_BACK_MAX, how: 'springt ein Stück zurück' };
}
/** Rollweite nach vorn (m) aus Kickweite und Flugzeit: flache Kicks rollen weit, hohe bleiben fast liegen */
export const bounceBase = (d0: number, T: number, grub = false): number => clamp((d0 / Math.max(0.6, T)) * (grub ? 0.9 : 0.55), 1.5, grub ? 22 : 16);

export class MatchEngine {
  s: MatchState;
  ev: MatchEvent[] = [];
  rng: Rng;
  /** Kontaktbonus aus einem gelungenen Spielzug (gilt für den laufenden Befehl) */
  edge = 0;
  /** Breitenposition der Lücke, die ausgespielte Verteidiger hinterlassen */
  hole: number | null = null;
  /** In dieser Phase am Ruck gebundene Spieler: keine Pods, keine Abwehraktion */
  bound = new Set<string>();
  /** Flanker, die sich aus dem geöffneten Scrum lösen und zum Ball sprinten */
  breakaway = new Set<string>();
  /** Übrige Stürmer aus dem geöffneten Scrum: noch gebunden, folgen langsam */
  scrumRest = new Set<string>();
  /** Pods der vorigen Phase (für die Pod-Unterstützung im Ruck) */
  prevPods: string[][] | null = null;
  /** Verteidiger, die von Läufern ohne Ball mitgezogen werden (reagieren später auf den Ballträger) */
  drawn = new Map<string, Vec>();
  /** Grund des letzten Fouls (für den Straftritt) */
  lastFoul = "";
  /** Pods des Gasts in der aktuellen Phase (Spieler-IDs, Führer zuerst) */
  aiPods: string[][] = [];
  /** Gast: Breitenposition der Lücke, in die der nächste Läufer nach einem Pop-Pass nach innen zielt */
  aimGap: number | null = null;
  /** Ballbesitz hat in diesem Befehl gewechselt (für die 22-Regel) */
  newPossession = false;
  /** Blitz der Heim-Abwehr für die nächste Angriffsphase des Gasts (nur innerhalb dieses Zugs) */
  blitz: { kind: 'space' | 'ball'; id?: string } | null = null;
  /** Durch einen missglückten Blitz ausgespielte Verteidiger (Lücke) und Druck der vorschießenden Linie im ersten Kontakt */
  blitzBeaten = new Set<string>();
  blitzPress = 0;
  /** Law 18: Wo die laufende Ballbesitz-Sequenz dieses Zugs begann (Heim: Zugbeginn, Gast: Beginn der Angriffsphase) */
  seqStart: { team: TeamId; x: number } | null = null;

  /** Kontakt nach einem Crash-Ball (Bonus beim Durchbrechen) bzw. Crash-Ball läuft gerade */
  crash = false;
  crashNow = false;
  /** Gelaufene Meter je Spieler seit der letzten Müdigkeits-Abrechnung */
  runM = new Map<string, number>();

  constructor(s: MatchState) {
    this.s = s;
    this.rng = new Rng(s.rngState);
  }

  finish(): MatchEvent[] {
    this.s.rngState = this.rng.state;
    return this.ev;
  }

  /* ---------- Befehle ---------- */

  run(cmd: Command): void {
    const f = this.s.flags;
    const c = this.P(this.s.carrier);
    const homeBall = c.team === 'h' && this.s.ball.held === c.id;
    this.edge = f.contact && f.edge ? f.edge : 0;
    this.crash = !!f.contact?.crash;
    if (f.ruckDef && cmd.type !== 'commit' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap')
      throw new RuleError(f.ruckDef.kind === 'ruck' ? 'Entscheide zuerst, wie viele Spieler in den Ruck gehen.' : 'Entscheide zuerst, wie viele Stürmer gegen den Maul binden.');
    if (f.lineoutSet && cmd.type !== 'lineout' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Entscheide zuerst über die Lineout.');
    if (f.maulOpt && cmd.type !== 'maul' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Entscheide zuerst: Maul schieben oder Ball zur Nr. 9.');
    if (f.quickThrow && cmd.type !== 'quickthrow' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Entscheide zuerst: schneller Einwurf oder Lineout.');
    if (f.letGo && cmd.type !== 'letgo' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Entscheide zuerst: Ball fangen oder ins Aus gehen lassen.');
    if (f.deadChoice && cmd.type !== 'deadball' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Wähle zuerst: Scrum am Abstoßpunkt oder 22-m-Drop-out.');
    if (f.shortKo && cmd.type !== 'shortko' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Wähle zuerst: Ball spielen, Scrum oder Kick-off wiederholen.');
    if (f.halftime && cmd.type !== 'halftime' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Die Mannschaft ist noch in der Kabine.');
    if (f.conv && cmd.type !== 'conv' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Tritt zuerst die Conversion.');
    if (f.notice && cmd.type !== 'ack' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError('Bestätige zuerst die Entscheidung des Schiedsrichters.');
    if (f.restart && cmd.type !== 'restart' && cmd.type !== 'tactic' && cmd.type !== 'sub' && cmd.type !== 'swap') throw new RuleError(f.restart.kind === 'kickoff' ? 'Wähle zuerst das Ziel des Kick-offs.' : 'Wähle zuerst das Ziel des Drop-outs.');
    switch (cmd.type) {
      case 'lineout': {
        const ls = f.lineoutSet;
        if (!ls) throw new RuleError('Gerade gibt es keine Lineout.');
        if (ls.thr === 'h' && !ls.count) {
          if (!LINEOUT_COUNTS.includes(cmd.count as 4 | 7)) throw new RuleError('Wähle eine 5er- oder 8er-Lineout.');
        } else {
          const ok = ls.thr === 'h' ? lineoutTargets(this.s.players, 'h', ls.count!) : [...lineoutTargets(this.s.players, 'g', ls.count!), 'none'];
          if (!cmd.target || !ok.includes(cmd.target as LineoutTarget)) throw new RuleError('Dieses Ziel gibt es in dieser Gasse nicht.');
        }
        this.act(() => this.lineoutCommand(ls, cmd));
        return;
      }
      case 'quickthrow': {
        const q = f.quickThrow;
        if (!q) throw new RuleError('Gerade gibt es keinen schnellen Einwurf.');
        f.quickThrow = null;
        this.act(() => (cmd.go ? this.quickThrow(q.x, q.edgeY, 'h') : this.lineoutStart(q.x, q.edgeY, 'h', q.why)));
        return;
      }
      case 'letgo': {
        const lg = f.letGo;
        if (!lg) throw new RuleError('Gerade fliegt kein Kick Richtung Malfeld.');
        f.letGo = null;
        this.act(() => {
          if (cmd.go) this.log('Rot lässt den Ball gehen.', 'ok');
          return this.flyAndLand(this.P(lg.kicker), lg.to, { grub: lg.grub, decided: true, letGo: cmd.go });
        });
        return;
      }
      case 'deadball': {
        const dc = f.deadChoice;
        if (!dc) throw new RuleError('Gerade gibt es keine Wahl nach Law 21.11.');
        f.deadChoice = null;
        this.act(() => (cmd.pick === 'scrum' ? this.scrum(dc.x, dc.y, 'h', 'Rot wählt das Scrum am Abstoßpunkt (Law 21.11).', false) : this.dropOut('h')));
        return;
      }
      case 'shortko': {
        const sk = f.shortKo;
        if (!sk) throw new RuleError('Gerade gibt es keinen zu kurzen Kick-off.');
        if (!['play', 'scrum', 'rekick'].includes(cmd.pick)) throw new RuleError('Unbekannte Wahl.');
        if (cmd.pick === 'play' && !sk.catcher) throw new RuleError('Kein eigener Spieler kann den Ball spielen.');
        f.shortKo = null;
        this.act(() => this.shortKoPick('h', sk, cmd.pick));
        return;
      }
      case 'sub': {
        const q = (this.s.pendingSubs ??= []);
        if (cmd.cancel) { this.s.pendingSubs = q.filter(x => x.slot !== cmd.slot); return; }
        const p = this.s.players.find(x => x.id === cmd.slot), b = this.s.bench?.h.find(x => x.id === cmd.bench);
        if (!p || p.team !== 'h') throw new RuleError('Wähle einen eigenen Spieler auf dem Feld.');
        if (!b || b.used || b.out) throw new RuleError('Dieser Spieler ist nicht mehr auf der Bank.');
        if (p.off) throw new RuleError('Ein Spieler mit Gelber oder Roter Karte kann nicht ersetzt werden (Law 3/9).');
        const done = (this.s.subs ?? []).filter(x => x.team === 'h').length;
        const planned = q.filter(x => x.slot !== cmd.slot && x.bench !== cmd.bench);
        if (done + planned.length + 1 > MAX_SUBS) throw new RuleError(`Höchstens ${MAX_SUBS} Wechsel pro Spiel (Law 3).`);
        this.s.pendingSubs = [...planned, { slot: cmd.slot, bench: cmd.bench }];
        // Ruht der Ball gerade (vor dem Anstoß, Standard, Straftritt), wird sofort gewechselt
        if (this.s.phase === 0 || f.restart || f.lineoutSet || f.pen || f.fk || f.notice || f.deadChoice || f.shortKo) this.applySubs();
        else this.log(`Wechsel geplant: ${b.name} kommt beim nächsten toten Ball für ${p.name}.`);
        return;
      }
      case 'swap': {
        const q = (this.s.pendingSwaps ??= []);
        const has = (x: { a: string; b: string }, id: string) => x.a === id || x.b === id;
        if (cmd.cancel) { this.s.pendingSwaps = q.filter(x => !has(x, cmd.a)); return; }
        const pa = this.s.players.find(x => x.id === cmd.a), pb = this.s.players.find(x => x.id === cmd.b);
        if (!pa || !pb || pa.team !== 'h' || pb.team !== 'h' || pa === pb) throw new RuleError('Wähle zwei verschiedene eigene Spieler auf dem Feld.');
        if (pa.off || pb.off) throw new RuleError('Ein Spieler mit Karte kann die Position nicht tauschen.');
        this.s.pendingSwaps = [...q.filter(x => !has(x, cmd.a) && !has(x, cmd.b)), { a: cmd.a, b: cmd.b }];
        if (this.s.phase === 0 || f.restart || f.lineoutSet || f.pen || f.fk || f.notice || f.deadChoice || f.shortKo || f.halftime) this.applySubs();
        else this.log(`Positionstausch geplant: ${pa.name} und ${pb.name} tauschen beim nächsten toten Ball die Positionen.`);
        return;
      }
      case 'scrumPush': {
        if (!f.scrumOpen || this.s.ball.held !== 'h9') throw new RuleError('Schieben geht nur, solange das eigene Scrum steht und die Nr. 9 den Ball noch nicht gespielt hat.');
        const pushes = f.scrumPushes ?? 0, bound = f.bound ?? [];
        if (pushes >= SCRUM_PUSH_MAX) throw new RuleError('Der Schiedsrichter ruft „Use it“: Der Ball muss jetzt raus (Law 19).');
        // Das Scrum bleibt gebunden: nicht öffnen, sondern schieben
        f.scrumOpen = null;
        this.act(() => this.scrumPush(bound, pushes));
        return;
      }
      case 'maul': {
        const mo = f.maulOpt;
        if (!mo) throw new RuleError('Gerade gibt es keinen Maul.');
        if (cmd.brk) {
          if (!mo.drives) throw new RuleError('Ausbrechen geht erst, wenn der Maul steht und geschoben hat.');
          const bp = maulBreakers(this.s, mo);
          if (!bp) throw new RuleError('Hinten am Maul sind keine zwei Spieler gebunden.');
          this.act(() => this.maulBreak(mo, bp, cmd.brk!.option, cmd.brk!.dir));
          return;
        }
        this.act(() => (cmd.push ? this.homeMaul(mo) : this.maulOut(mo)));
        return;
      }
      case 'commit': {
        const rd = f.ruckDef;
        if (!rd) throw new RuleError('Gerade gibt es keinen Ruck oder Maul des Gegners.');
        const max = commitOptions(this.s).length - 1;
        if (!Number.isInteger(cmd.n) || cmd.n < 0 || cmd.n > max) throw new RuleError(`Wähle 0 bis ${max} Spieler.`);
        if (cmd.blitz && cmd.blitz !== 'none' && (rd.kind !== 'ruck' || !['space', 'ball'].includes(cmd.blitz))) throw new RuleError('Blitz gibt es nur in der Abwehr nach einem Ruck: Raum oder Ball.');
        // Ohne eigene Wahl gilt die Grundeinstellung aus dem Taktikbildschirm
        const tb = this.s.tactics?.blitz;
        const bl = cmd.blitz === 'none' ? undefined : cmd.blitz ?? (rd.kind === 'ruck' && tb && tb !== 'none' ? tb : undefined);
        const bo = bl === 'ball' ? blitzBallOption(this.s) : null;
        const blz = bl === 'ball' && !bo ? undefined : bl;
        this.act(() => {
          this.blitz = blz ? { kind: blz, id: bo?.id } : null;
          if (blz) this.s.blitzSeen = (this.s.blitzSeen ?? 0) + 1;
          return rd.kind === 'ruck' ? this.ruckDefense(rd, cmd.n) : this.maulDefense(rd, cmd.n);
        });
        return;
      }
      case 'tactic': {
        if (cmd.kickoff !== undefined && !['splitTop', 'splitBottom', 'even'].includes(cmd.kickoff)) throw new RuleError('Unbekannte Kick-off-Aufstellung.');
        if (cmd.blitz !== undefined && !['none', 'space', 'ball'].includes(cmd.blitz)) throw new RuleError('Unbekannte Blitz-Einstellung.');
        if (cmd.depth !== undefined && !['deep', 'normal', 'flat'].includes(cmd.depth)) throw new RuleError('Unbekannte Tiefe der Hintermannschaft.');
        if (cmd.ruckSpeed !== undefined && !['fast', 'normal', 'slow'].includes(cmd.ruckSpeed)) throw new RuleError('Unbekanntes Ruck-Tempo.');
        if (cmd.kicking !== undefined && !['territory', 'balanced', 'possession'].includes(cmd.kicking)) throw new RuleError('Unbekanntes Kickspiel.');
        if (cmd.risk !== undefined && !['safe', 'normal', 'bold'].includes(cmd.risk)) throw new RuleError('Unbekannte Risikobereitschaft.');
        const prev = this.s.tactics ?? { kickoff: 'splitTop' as KickoffStyle };
        const next = { ...prev, ...Object.fromEntries(Object.entries({ kickoff: cmd.kickoff, blitz: cmd.blitz, depth: cmd.depth, ruckSpeed: cmd.ruckSpeed, kicking: cmd.kicking, risk: cmd.risk }).filter(([, v]) => v !== undefined)) };
        this.s.tactics = next as typeof prev;
        if (cmd.kickoff) {
          this.log(`Taktik: Kick-off-Aufstellung ${KICKOFF_TEXT[cmd.kickoff]}.`);
          // Wartet Heim gerade auf den eigenen Kick-off, stellt sich das Team sofort um
          if (f.restart?.kind === 'kickoff') this.anim(800, this.formationMoves(mirrorFormation(kickoffFormation(cmd.kickoff)), this.P(f.restart.kicker)));
        }
        if (cmd.blitz) this.log(`Taktik: Abwehr am Ruck ${cmd.blitz === 'none' ? 'ohne Blitz' : cmd.blitz === 'space' ? 'mit Blitz (Raum)' : 'mit Blitz (Ball)'}.`);
        if (cmd.depth) this.log(`Taktik: Hintermannschaft im Angriff ${cmd.depth === 'deep' ? 'tief' : cmd.depth === 'flat' ? 'flach' : 'normal'}.`);
        if (cmd.kicking) this.log(`Taktik: Kickspiel ${cmd.kicking === 'territory' ? 'auf Raumgewinn' : cmd.kicking === 'possession' ? 'auf Ballbesitz' : 'ausgewogen'}.`);
        if (cmd.risk) this.log(`Taktik: Risiko ${cmd.risk === 'safe' ? 'sicher' : cmd.risk === 'bold' ? 'mutig' : 'normal'}.`);
        if (cmd.ruckSpeed) this.log(`Taktik: Ball aus dem Ruck ${cmd.ruckSpeed === 'fast' ? 'schnell' : cmd.ruckSpeed === 'slow' ? 'langsam (sicher)' : 'normal'}.`);
        return;
      }
      case 'ack': {
        const n = f.notice;
        if (!n) throw new RuleError('Es gibt nichts zu bestätigen.');
        f.notice = null;
        this.act(() => (n.kind === 'pen' ? this.penaltyAwayGo(n.x, n.y) : n.kind === 'scrum' ? this.scrumGo(n.x, n.y, n.feed ?? 'h') : this.freeKickAwayGo(n.x, n.y)));
        return;
      }
      case 'restart': {
        const rs = f.restart;
        if (!rs) throw new RuleError('Gerade gibt es keinen eigenen Kick-off oder Drop-out.');
        if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) throw new RuleError('Ungültiges Ziel.');
        f.restart = null;
        this.act(() => this.restartKick(rs, { x: cmd.x, y: cmd.y }));
        return;
      }
      case 'kickoff':
        if (this.s.phase !== 0) throw new RuleError('Das Spiel läuft bereits.');
        this.act(() => this.coinToss(cmd.toss));
        return;
      case 'turn': {
        if (this.s.phase === 0) throw new RuleError('Erst der Kick-off.');
        const ord = new Map(normalizeOrders(this.s, cmd.orders).map(o => [o.player, o] as const));
        if (f.ground) {
          const g = f.ground, gk = ord.get(g.id);
          this.act(() => gk?.type === 'kick' ? this.groundGrub(g, gk) : this.pickupGround(g));
          return;
        }
        const ct = f.contact;
        this.act(() => this.resolve(ord, ct));
        return;
      }
      case 'goal':
        if (!homeBall || f.pen !== c.id) throw new RuleError('Kein Penalty.');
        this.act(() => this.goalKick(c, 'pen', false, cmd.aim));
        return;
      case 'halftime': {
        if (!f.halftime) throw new RuleError('Gerade ist keine Halbzeitpause.');
        this.act(() => this.secondHalf(cmd.talk));
        return;
      }
      case 'conv': {
        const cv = f.conv;
        if (!cv) throw new RuleError('Gerade gibt es keine Conversion.');
        this.act(() => this.convKick(this.P(cv.kicker), cv.spot, cmd.aim));
        return;
      }
      case 'drop':
        if (!homeBall || f.pen || f.fk || f.contact || dist(c, POSTS) > dropKickRange(c) || c.x >= TRY) throw new RuleError(`Drop-Goal ist hier nicht möglich (Reichweite Nr. ${c.shirt ?? c.n}: ${dropKickRange(c)} m).`);
        this.act(() => this.goalKick(c, 'drop'));
        return;
      case 'pscrum':
        if (!homeBall || f.pen !== c.id) throw new RuleError('Kein Penalty.');
        this.act(() => this.scrum(c.x, c.y, 'h', 'Heim wählt Scrum statt Penalty.', false));
        return;
      case 'play': {
        if (this.s.phase === 0) throw new RuleError('Erst der Kick-off.');
        const sp = validateSetPlay(this.s, cmd.setPlay);
        const pods = f.pods ?? [];
        const tap = f.pen === c.id ? 'Penalty' : f.fk === c.id ? 'Free Kick' : null, inContact = f.contact?.carrier === c.id, c0 = c;
        this.act(() => {
          if (tap) this.log(`Nr. ${c.shirt ?? c.n} ${c.name} tippt den ${tap} an und startet sofort den Spielzug.`, 'ok');
          if (inContact) this.log(`Nr. ${c.shirt ?? c.n} ${c.name} spielt den Spielzug noch vor dem Tackling.`);
          if (sp.play === 'pickgo') return this.pickGoPlay(c, this.P(sp.partner));
          if (sp.play === 'eight') return this.eightBreakPlay(c, this.P(sp.partner), sp.option, sp.dir);
          // Pass auf den Spieler, der den Spielzug startet (z. B. 9 auf 10, dann Loop)
          let k = c0;
          if ('via' in sp && sp.via) {
            const v = this.P(sp.via);
            this.log(`Nr. ${k.shirt ?? k.n} passt auf Nr. ${v.shirt ?? v.n}, der den Spielzug startet.`);
            if (!this.quickPass(k, v, { x: v.x, y: v.y }, [], 'Pass')) return;
            this.s.carrier = v.id;
            k = v;
          }
          if (sp.play === 'loop') this.loopPlay(k, this.P(sp.partner));
          else if (sp.play === 'cross') this.crossPlay(k, this.P(sp.partner), sp.option, sp.to ? this.P(sp.to) : null);
          else if (sp.play === 'crosskick') this.crossKickPlay(k, this.P(sp.partner), sp.x !== undefined && sp.y !== undefined ? { x: sp.x, y: sp.y } : undefined);
          else this.podPlay(pods[sp.pod].map(id => this.P(id)), sp.option, sp.to ? this.P(sp.to) : null);
        });
        return;
      }
      case 'markset':
        if (!homeBall || f.mark !== c.id || c.x > MARK_LINE) throw new RuleError('Kein Mark möglich.');
        this.freeKickSetup();
        return;
    }
  }

  /** Eine Phase: Sonderlagen zurücksetzen, ausführen, Phase weiterzählen. */
  act(fn: () => void): void {
    const f = this.s.flags;
    const before = this.homeBallX();
    this.newPossession = false;
    this.blitz = null; this.blitzBeaten = new Set(); this.blitzPress = 0;
    this.seqStart = before !== null ? { team: 'h', x: before } : null;
    this.bound = new Set(f.bound ?? []);
    this.breakaway = new Set(); this.scrumRest = new Set();
    if (f.scrumOpen) { f.scrumOpen = null; this.openScrum(); }
    this.prevPods = f.pods ?? null;
    this.drawn = new Map();
    f.scrumPushes = null; f.mark = null; f.fk = null; f.fkMark = null; f.pen = null; f.penWhy = null; f.contact = null; f.pods = null; f.edge = 0; f.bound = null; f.ruckDef = null; f.lineoutSet = null; f.maulOpt = null; f.conv = null; f.ground = null; f.quickThrow = null; f.ruckAt = null;
    fn();
    // Law 18: Hat Heim den Ball selbst in die eigene 22 (oder Hälfte) gebracht?
    const after = this.homeBallX();
    if (before !== null && after !== null && !this.newPossession) {
      if (before > MARK_LINE && after <= MARK_LINE) f.taken22 = true;
      if (before > HALFWAY && after <= HALFWAY) f.takenHalf = true;
    }
    this.s.phase++;
    this.endPhase();
  }

  /* ---------- Helfer ---------- */

  P(id: string): PlayerState { return findPlayer(this.s, id); }
  /** x des Heim-Ballträgers, wenn Heim den Ball hält, sonst null. */
  homeBallX(): number | null {
    const b = this.s.ball;
    if (!b.held) return null;
    const p = this.P(b.held);
    return p.team === 'h' ? p.x : null;
  }
  team(t: TeamId): PlayerState[] { return this.s.players.filter(p => p.team === t && !p.off); }
  rnd(): number { return this.rng.next(); }
  d6(): number { return this.rng.d6(); }
  /** Moralbonus eines Teams durch seine Fans (in jeder Probe) */
  /** Moral eines Teams: Fans und Führungsspieler (für Proben ohne eigenes Würfelfenster) */
  morale(t: TeamId): number { return moraleBonus(this.s.crowd, t) + leaderMorale(this.s.players, t) + (this.s.talk?.[t] ?? 0); }
  // Texte nennen die Teams nach ihren Farben (Rot, Weiß) statt Heim und Gast
  log(text: string, tone?: 'ok' | 'bad'): void {
    const t = colorText(fmtNums(text));
    this.ev.push({ type: 'log', text: t, tone, phase: this.s.flags.phaseNo ?? 1 });
    // Ticker: Die erste Erklärung nach einem Banner beschreibt das Ereignis
    if (this.tick && !t.startsWith('Warum?')) { this.tick.text = t; this.tick = null; }
    if (!t.startsWith('Warum?')) this.lastLog = t;
    // Linebreaks: Tackling durchbrochen oder mindestens 10 m ohne Gegnerkontakt
    const run = /läuft durch(?: die Lücke)?: (\d+) m/.exec(text);
    if (/bricht durch das Tackling/.test(text) || (run && Number(run[1]) >= 10)) {
      this.stat(text.startsWith('Gast') ? 'g' : 'h', 'linebreaks');
      this.ps(this.s.players.find(p => p.id === (this.s.ball.held ?? this.s.carrier)), 'linebreaks');
    }
  }
  banner(text: string): void {
    this.ev.push({ type: 'banner', text: colorText(text) });
    const kind = TICKER_KINDS.find(k => text.startsWith(k));
    if (!kind) return;
    const st = this.stats(), min = this.s.clock ? officialMinute(this.s.clock) : 0;
    const team: TeamId | undefined = /GAST|KARTE/.test(text) ? 'g' : /HALBZEIT|ABPFIFF|KICK-OFF|TURNOVER|INTERCEPT|SCRUM|LINEOUT/.test(text) ? undefined : 'h';
    const item = { min, team, kind: colorText(text), text: '' };
    st.ticker.push(item);
    if (st.ticker.length > 300) st.ticker.shift();
    // Beim Turnover steht die Erklärung meist schon davor (Ballverlust), sonst kommt sie danach
    if (kind === 'TURNOVER' && /Ballverlust|erobert|verliert/.test(this.lastLog)) { item.text = this.lastLog; return; }
    this.tick = item;
  }

  /* ---------- Statistik ---------- */

  /** Ticker-Eintrag, der noch auf seine Beschreibung (nächste Log-Zeile) wartet */
  private tick: TickerItem | null = null;
  private lastLog = '';

  stats(): MatchStats {
    return (this.s.stats ??= emptyStats());
  }

  stat(team: TeamId, key: StatKey, n = 1): void {
    this.stats()[team][key] += n;
  }

  /** Spielerstatistik (Grundlage der Bewertung): nur während der Spielzeit */
  ps(p: PlayerState | undefined | null, k: PStatKey, n = 1, to?: PlayerState): void {
    if (!p || !this.s.clock || this.s.clock.over || !n) return;
    const all = (this.stats().players ??= {});
    (all[p.id] ??= emptyPStats())[k] += n;
    this.ev.push({ type: 'ps', id: p.id, k, n: Math.round(n * 10) / 10, ...(to ? { to: to.id } : {}) });
  }
  /** Letzter angekommener Pass (für Try-Vorlagen) */
  private lastPass: { from: string; to: string } | null = null;
  /** Versuch: Punkte für den Ableger, Vorlage für den letzten Passgeber */
  psTry(c: PlayerState): void {
    this.ps(c, 'tries'); this.ps(c, 'points', 5);
    const lp = this.lastPass;
    if (lp && lp.to === c.id && lp.from !== c.id) { const f = this.s.players.find(p => p.id === lp.from); if (f && f.team === c.team) this.ps(f, 'assists'); }
    this.lastPass = null;
  }
  /** Penalty: Verursacher ist der erste genannte Spieler des bestraften Teams im Grund */
  psPenalty(team: TeamId, why: string): void {
    const m = /Nr\. (\d+)/.exec(why);
    if (!m) return;
    this.ps(this.s.players.find(p => p.team === team && p.n === Number(m[1])), 'penalties');
  }
  wait(ms: number): void { this.ev.push({ type: 'wait', ms }); }
  scoreEv(): void { this.ev.push({ type: 'score', h: this.s.score.h, g: this.s.score.g }); }
  setLanes(): void { for (const p of this.s.players) if (!p.off) p.lane = p.y; }

  /** Spieler (und optional den Ball) gleichzeitig bewegen. Zielpositionen werden vorher berechnet. */
  anim(ms: number, moves: [PlayerState, Vec][], ball?: { to: Vec; h: number }, ease?: Ease): void {
    // Statistik nach Spielzeit: Ballbesitz (wer den Ball hält) und Territorium (in wessen gegnerischer Hälfte der Ball ist)
    if (this.s.clock && !this.s.clock.over && ms > 0) {
      const hd = this.s.ball.held ? this.P(this.s.ball.held) : null, bx = hd ? hd.x : this.s.ball.x;
      if (hd) this.stat(hd.team, 'possession', ms);
      this.stat(bx > HALFWAY ? 'h' : 'g', 'territory', ms);
    }
    if (ball) this.loose();
    const run = !!this.s.clock && !this.s.clock.over && this.s.phase > 0;
    const mv = moves.map(([p, t]) => {
      if (run) this.runM.set(p.id, (this.runM.get(p.id) ?? 0) + Math.hypot(t.x - p.x, t.y - p.y));
      // Spielerstatistik: Meter mit dem Ball in der Hand Richtung gegnerische Mallinie
      if (run && this.s.ball.held === p.id) { const g = (t.x - p.x) * (p.team === 'h' ? 1 : -1); if (g > 0.5 && g < 60) this.ps(p, 'metres', g); }
      p.x = t.x; p.y = t.y; return { id: p.id, x: t.x, y: t.y };
    });
    if (ball) { this.s.ball.x = ball.to.x; this.s.ball.y = ball.to.y; }
    this.ev.push({ type: 'anim', ms, moves: mv, ball: ball ? { x: ball.to.x, y: ball.to.y, h: ball.h } : undefined, ease });
    // Spieluhr: Zeit vergeht nur, während gespielt wird (offizielle Dauer der Szene, unabhängig von der eingestellten Spieldauer)
    const c = this.s.clock;
    if (c && this.s.phase > 0 && !c.over) c.ms += engineMs(ms * BIP_FACTOR, c.minutes);
  }

  formationMoves(f: Formation, except?: PlayerState): [PlayerState, Vec][] {
    return this.s.players.filter(p => p !== except && f[p.id]).map(p => [p, f[p.id]] as [PlayerState, Vec]);
  }

  hold(id: string): void {
    const p = this.P(id);
    this.s.ball.held = id;
    this.s.ball.x = p.x + 0.9;
    this.s.ball.y = p.y - 0.9;
    this.ev.push({ type: 'hold', id });
  }

  loose(): void {
    const b = this.s.ball;
    if (!b.held) return;
    const h = this.P(b.held);
    b.x = h.x + 0.9; b.y = h.y - 0.9; b.held = null;
    this.ev.push({ type: 'hold', id: null, x: b.x, y: b.y });
  }

  /**
   * Wettlauf zum Ball nach dem Tackling (Law 14): Der Getackelte muss den Ball sofort freigeben. Kommt der erste Mitspieler
   * deutlich später an als der erste Gegner auf den Beinen (der Tackler braucht etwa 1 s zum Aufstehen), ist der Ball weg.
   */
  supportRace(c: PlayerState, tk: PlayerState | null): { lost: boolean; tA: number; tD: number; taker: PlayerState | null } {
    const t = c.team, dir = t === 'h' ? 1 : -1;
    const need = (p: PlayerState) => REACT + Math.max(0, dist(p, c) - 1) / Math.max(p.spd, 1);
    const own = this.team(t).filter(p => p !== c && !p.off && (p.x - c.x) * dir <= 1);
    const opp = this.team(t === 'h' ? 'g' : 'h').filter(p => !p.off && p !== tk);
    const tA = Math.min(99, ...own.map(need));
    // Andere Verteidiger müssen erst durch das Tor von ihrer Seite an den Ball (Law 15)
    const cand = opp.map(p => ({ p, t: need(p) + DEF_GATE }));
    if (tk) cand.push({ p: tk, t: TACKLER_UP });
    cand.sort((a, b) => a.t - b.t);
    const first = cand[0];
    const r1 = (v: number) => Math.round(v * 10) / 10;
    return { lost: !!first && tA > first.t + SUPPORT_SLACK, tA: r1(tA), tD: r1(first?.t ?? 99), taker: first?.p ?? null };
  }

  /**
   * Ball nicht freigegeben (Law 14): Kommt der erste Verteidiger vor den Helfern an, hält der Getackelte den Ball
   * mit wachsender Verspätung immer öfter zu lange fest. Undisziplinierte öfter, gegen einen Ballräuber (Jackal) auch.
   */
  holdingOn(c: PlayerState, race: { tA: number; tD: number; taker: PlayerState | null }): boolean {
    const late = race.tA - race.tD;
    if (late <= 0 || !race.taker) return false;
    const jackal = race.taker.traits?.includes('jackal') ? 1.5 : 1;
    const ch = HOLD_MAX * clamp(late / SUPPORT_SLACK, 0, 1) * foulFactor(disOf(c)) * jackal;
    if (this.rnd() >= ch) return false;
    this.ps(race.taker, 'turnovers');
    return true;
  }

  /**
   * Abwehrlinie von Rot (bis 15 m vor bzw. hinter dem Ball): Breite der Linie und größte Lücke zwischen zwei
   * Verteidigern (mindestens 9 m, höchstens 25 m vom Ball entfernt). Grundlage für das Breitmachen und den Pop-Pass.
   */
  defenceGaps(ball: Vec): { spread: number; gap: { y: number; w: number } | null } {
    const ys = this.team('h').filter(p => !p.off && !this.bound.has(p.id) && Math.abs(p.x - ball.x) <= 15).map(p => p.y).sort((a, b) => a - b);
    if (ys.length < 3) return { spread: 0, gap: null };
    let gap: { y: number; w: number } | null = null;
    for (let i = 1; i < ys.length; i++) {
      const w = ys[i] - ys[i - 1], y = (ys[i] + ys[i - 1]) / 2;
      if (w >= 9 && Math.abs(y - ball.y) <= 25 && Math.abs(y - ball.y) >= 4 && (!gap || w > gap.w)) gap = { y, w };
    }
    return { spread: ys[ys.length - 1] - ys[0], gap };
  }

  /** Lage für Fähigkeiten: liegt das Team zurück, ist es eine knappe Schlussphase? */
  situation(t: TeamId): TraitSituation {
    const sc = this.s.score, o: TeamId = t === 'h' ? 'g' : 'h';
    const min = this.s.clock ? officialMinute(this.s.clock) : 0;
    return { trailing: sc[t] < sc[o], clutch: min >= 65 && Math.abs(sc.h - sc.g) <= 7 };
  }

  /** Fähigkeit eines Spielers für eine Probe (Bonus und Anzeige) */
  trait(p: PlayerState | undefined, ctx: TraitCtx | null): { bonus: number; tags: string[] } {
    return p && ctx ? traitBonus(p, ctx, this.situation(p.team)) : { bonus: 0, tags: [] };
  }

  duel(o: DuelSpec): DuelResult {
    const fx = o.b.fixed ?? 0;
    const ra = this.d6(), rb = fx ? 0 : this.d6();
    // Boni mit einer Nachkommastelle (Werte 1–100 ergeben Kommaboni)
    const r1 = (v: number) => Math.round(v * 10) / 10;
    // Moralbonus der Fans (Law-unabhängig, Managerteil): je Team aus dem Fan-Faktor; dazu die Führungsspieler
    const ta0 = o.a.team ?? 'h', tb0 = !fx ? o.b.team : undefined;
    const fa = moraleBonus(this.s.crowd, ta0) + (this.s.talk?.[ta0] ?? 0), fb = tb0 ? moraleBonus(this.s.crowd, tb0) + (this.s.talk?.[tb0] ?? 0) : 0;
    const la = leaderMorale(this.s.players, ta0), lb = tb0 ? leaderMorale(this.s.players, tb0) : 0;
    // Besondere Fähigkeiten der beteiligten Spieler (nach Art der Probe)
    const [ca, cb] = duelCtx(o.title);
    const xa = this.trait(o.pa, ca), xbA = cb && (cb === 'receive' || cb === 'jumpA') ? this.trait(o.pb, cb === 'jumpA' ? 'jump' : cb) : { bonus: 0, tags: [] };
    const xb = cb && cb !== 'receive' && cb !== 'jumpA' && !fx ? this.trait(o.pb, cb) : { bonus: 0, tags: [] };
    const ma = fa + la, mb = fb + lb;
    const ba = r1(o.a.bonus + ma + xa.bonus + xbA.bonus), bb = r1((o.b.bonus ?? 0) + mb + xb.bonus);
    const ta = r1(ra + ba), tb = fx || r1(rb + bb);
    const win = o.tie === 'a' ? ta >= tb : ta > tb;
    const lead = (l: number) => (l > 0 ? '+Führung' : l < 0 ? '−Zu viele Führungsspieler' : '');
    const a: DuelSide = { who: colorText(fmtNums(o.a.who)), stat: o.a.stat + (fa ? '+Fans' : '') + lead(la) + [...xa.tags, ...xbA.tags].join(''), bonus: ba, roll: ra, total: ta };
    const b: DuelSide = fx ? { who: colorText(fmtNums(o.b.who)), fixed: fx, total: fx } : { who: colorText(fmtNums(o.b.who)), stat: (o.b.stat ?? '') + (fb ? '+Fans' : '') + lead(lb) + xb.tags.join(''), bonus: bb, roll: rb, total: tb };
    this.ev.push({ type: 'duel', title: o.title, a, b, win, text: colorText(win ? o.win : o.lose) });
    this.duelStats(o, win);
    return { win, ra, rb, ta, tb };
  }

  /** Taktik „flach“: Backs (ab Nr. 9) im Kontakt +0,5, weil die Abwehr weniger Zeit hat */
  flatEdge(c: PlayerState): number { return c.team === 'h' && c.n >= 9 && this.s.tactics?.depth === 'flat' ? DEPTH_EDGE : 0; }
  /** Taktik „tief“: Pässe auf Backs +0,5, weil der Empfänger mehr Zeit hat */
  deepEdge(r: PlayerState): number { return r.team === 'h' && r.n >= 9 && this.s.tactics?.depth === 'deep' ? DEPTH_EDGE : 0; }

  /** Eine Phase mit Ball: erlaufene Meter seit der letzten Phase */
  statPhase(t: TeamId, x: number): void {
    if (!this.s.clock || this.s.clock.over) return;
    this.statMetres(t, x);
  }

  /** Raumgewinn seit der letzten Phase desselben Teams (Kicks und Ballwechsel unterbrechen die Zählung) */
  statMetres(t: TeamId, x: number): void {
    const sp = this.s.statPos;
    if (sp && sp.team === t) {
      const m = (x - sp.x) * (t === 'h' ? 1 : -1);
      if (m > 0 && m < 60) {
        this.stat(t, 'metres', m);
      }
    }
    this.s.statPos = { team: t, x };
  }

  /** Statistik aus den Würfelproben: Pässe, Offloads, Kicks, Tackles, Rucks, Conversions */
  duelStats(o: DuelSpec, win: boolean): void {
    const A: TeamId = o.a.team ?? 'h', B: TeamId = o.b.team ?? (A === 'h' ? 'g' : 'h'), t = o.title;
    if (/Pass/.test(t) && !/Penalty/.test(t)) { this.stat(A, 'passes'); if (!win) this.stat(A, 'handlingErrors'); }
    else if (t === 'Offload') { this.stat(A, 'offloads'); if (!win) this.stat(A, 'handlingErrors'); }
    else if (t === 'Tackling' || t === 'Side-Step') { this.stat(A, 'carries'); this.stat(B, win ? 'missedTackles' : 'tackles'); }
    else if (/^(Kick|Grubber|Cross-Kick)$/.test(t)) this.stat(A, 'kicks');
    else if (t === 'Ruck') { this.stat(A, 'rucks'); if (win) this.stat(A, 'rucksWon'); }
    else if (t === 'Scrum') { for (const p of this.s.players) if (!p.off && p.n <= 8) this.ps(p, (p.team === 'h') === win ? 'scrumsWon' : 'scrumsLost'); }
    else if (t === 'Conversion' && win) this.stat(A, 'conversions');
    else if (t === 'Penalty aufs Tor' && win) this.stat(A, 'penaltyGoals');
    else if (t === 'Drop-Goal' && win) this.stat(A, 'dropGoals');
    if (t === 'Crash-Ball') { this.stat(A, 'carries'); this.stat(B, win ? 'missedTackles' : 'tackles'); }
    this.duelPStats(o, win);
  }

  /** Spielerstatistik aus den Würfelproben */
  duelPStats(o: DuelSpec, win: boolean): void {
    const a = o.pa, b = o.pb, t = o.title;
    if (!a) return;
    if (/Pass/.test(t) && !/Penalty/.test(t) || t === 'Offload') {
      this.ps(a, t === 'Offload' ? 'offloads' : 'passes', 1, b);
      if (win && b) this.lastPass = { from: a.id, to: b.id };
      else if (!win) this.ps(a, 'errors');
    } else if (t === 'Tackling' || t === 'Side-Step' || t === 'Crash-Ball') {
      this.ps(a, 'carries');
      if (win) { this.ps(a, 'beaten'); this.ps(b, 'missed'); } else this.ps(b, 'tackles');
    } else if (t === 'Conversion' || t === 'Penalty aufs Tor' || t === 'Drop-Goal') {
      this.ps(a, win ? 'goals' : 'goalsMissed');
      if (win) this.ps(a, 'points', t === 'Conversion' ? 2 : 3);
    } else if (/Kick|Grubber|Penalty zur Seitenlinie/.test(t)) {
      this.ps(a, 'kicks'); if (win) this.ps(a, 'kicksGood');
    } else if (t === 'Fangen') { if (win) this.ps(a, 'catches'); }
    else if (t === 'Ballsicherheit') this.ps(a, win ? 'catches' : 'errors');
    else if (t === 'Luftkampf') this.ps(win ? a : b, 'aerials');
    else if (t === 'Lineout') { if (win) this.ps(a, 'lineouts'); else this.ps(b, 'steals'); }
    else if (t === 'Blitz (Ball)' && win) this.ps(a, 'turnovers');
  }

  /* ---------- Phasenende: Vorteil und Strafbank ---------- */


  endPhase(): void {
    const f = this.s.flags;
    this.fatigue();
    // Statistik: Ballbesitz, Territorium und erlaufene Meter je Phase
    const hb = this.s.ball.held ? this.P(this.s.ball.held) : null;
    if (hb?.team === 'h') this.statPhase('h', hb.x);
    else if (hb) this.statMetres('g', hb.x);
    else this.s.statPos = null;
    // Der Wind dreht und schwankt während des Spiels leicht
    this.s.wind = driftWind(this.s.wind, this.s.seed, this.s.phase);
    // Law 7: Vorteil beim Straftritt ist erst nach 30 m erlaufenem Raumgewinn vorbei (gekickte Meter zählen nicht)
    const held = this.s.ball.held ? this.P(this.s.ball.held) : null;
    if (f.adv && held?.team === 'h' && held.x >= f.adv.x + advGain(f.adv.kind)) this.advOver('h', `Heim hat ${advGain(f.adv.kind)} m Raum gewonnen`);
    if (f.gadv && held?.team === 'g' && held.x <= f.gadv.x - advGain(f.gadv.kind)) this.advOver('g', `Gast hat ${advGain(f.gadv.kind)} m Raum gewonnen`);
    if (f.offside && --f.offside.n <= 0) f.offside = null;
    for (const p of this.s.players) {
      if (p.off && p.off < RED_OFF && --p.off === 0) {
        const b = this.s.ball.held ? this.P(this.s.ball.held) : this.s.ball;
        p.x = clamp(b.x + 12, 1, TRY); p.y = clamp(p.lane || 35, 2, 68);
        this.ev.push({ type: 'off', id: p.id, off: 0, x: p.x, y: p.y });
        this.log(`Gast Nr. ${p.shirt ?? p.n} ${p.name} kehrt nach der Gelben Karte zurück.`);
      }
    }
  }

  /**
   * Müdigkeit: Die Frische sinkt mit der Spielzeit (Stürmer stärker), mit jedem gelaufenen Meter und mit jedem Kontakt
   * (gebunden in Ruck, Scrum oder Maul, Tackling). Unter 70 % werden alle Werte schwächer (freshMalus), wie vor dem Spiel.
   * In der Halbzeit erholen sich alle etwas. Spieler auf der Strafbank laufen nicht, erholen sich aber auch nicht.
   */
  fatigue(): void {
    const c = this.s.clock;
    if (!c) return;
    const last = this.s.fatMs ?? 0, share = Math.max(0, c.ms - last) / (c.minutes * 60_000);
    this.s.fatMs = c.ms;
    const contact = new Set([...this.bound, ...(this.s.flags.bound ?? [])]);
    const ct = this.s.flags.contact;
    if (ct) { contact.add(ct.carrier); contact.add(ct.def); }
    for (const p of this.s.players) {
      if (p.off) continue;
      const loss = (p.n <= 8 ? FAT_FWD : FAT_BACK) * share + (this.runM.get(p.id) ?? 0) * FAT_METRE + (contact.has(p.id) ? FAT_CONTACT : 0);
      this.tire(p, loss * fatigueFactor(p));
    }
    this.runM.clear();
  }

  /** Frische senken (oder mit negativem Wert erholen) und die Werte an die Müdigkeit anpassen */
  tire(p: PlayerState, loss: number): void {
    if (p.fr0 === undefined) {
      p.fr0 = p.fr ?? 100;
      p.s0 = Object.fromEntries(FATIGUE_KEYS.filter(k => p[k] !== undefined).map(k => [k, p[k]]));
    }
    p.fr = Math.round(clamp((p.fr ?? 100) - loss, 0, 100) * 10) / 10;
    const m = Math.round(Math.max(0, freshMalus(p.fr) - freshMalus(p.fr0)) * 10) / 10, s0 = p.s0!;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    for (const k of FATIGUE_KEYS) {
      const v = s0[k];
      if (v === undefined) continue;
      p[k] = k === 'spd' ? r1(v * (1 - m / 2)) : Math.max(0, r1(v - m));
    }
  }

  /* ---------- Phasen und Standardsituationen ---------- */

  /**
   * Laufeffiziente Neuformierung: verteilt Spieler so auf Plätze, dass die Laufwege kurz bleiben
   * (Summe der quadrierten Wege, Tauschverfahren). Stürmer auf Back-Plätzen und umgekehrt kosten etwas extra,
   * Fly-half und Fullback bleiben möglichst auf ihren Plätzen. Liefert Spieler-ID → Platz-ID.
   */
  assignSlots(f: Formation, players: PlayerState[], slots: string[]): Map<string, string> {
    const ps = players;
    const sl = [...slots];
    // Start: jeder auf seinem eigenen Platz, falls vorhanden
    const asg: string[] = [];
    const rest = sl.filter(sid => !ps.some(p => p.id === sid));
    for (const p of ps) asg.push(sl.includes(p.id) ? p.id : rest.shift() ?? p.id);
    const cost = (p: PlayerState, sid: string) => {
      const t = f[sid];
      if (!t) return 1e6;
      const sn = Number(sid.slice(1));
      let c = (p.x - t.x) ** 2 + (p.y - t.y) ** 2;
      // Im offenen Spiel gibt es keine feste Reihenfolge: Wer nah ist, füllt den Platz. Stürmer und Backs bleiben
      // eher in ihrem Bereich, die Positionen 10 und 15 bevorzugt die gelernten Spieler, aber nicht um jeden Preis
      if ((sn <= 8) !== (p.n <= 8)) c += SLOT_SWITCH;
      if ((sn === 10 || sn === 15) && p.n !== sn) c += SLOT_KEY;
      return c;
    };
    for (let pass = 0, changed = true; changed && pass < 40; pass++) {
      changed = false;
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        if (cost(ps[i], asg[j]) + cost(ps[j], asg[i]) < cost(ps[i], asg[i]) + cost(ps[j], asg[j]) - 0.01) {
          [asg[i], asg[j]] = [asg[j], asg[i]];
          changed = true;
        }
      }
    }
    return new Map(ps.map((p, i) => [p.id, asg[i]]));
  }

  /**
   * Laufen ohne Ball: Ein Läufer, der mindestens 4 m in Richtung gegnerische Linie oder quer läuft, zieht den
   * nächsten Verteidiger (bis 10 m vom Laufweg) mit. Der reagiert dadurch später auf den Ballträger, so entstehen Lücken.
   */
  drawDefenders(ord: Map<string, Order>, c: PlayerState): void {
    for (const [id, o] of ord) {
      if (o.type !== 'run' || id === c.id) continue;
      const p = this.P(id);
      if (p.off || dist(p, o) < 4 || o.x < p.x - 1) continue;
      const mid = { x: (p.x + o.x) / 2, y: (p.y + o.y) / 2 };
      const d = this.team('g').filter(g => !g.off && !this.bound.has(g.id) && !this.drawn.has(g.id) && Math.min(dist(g, o), dist(g, mid)) <= 10)
        .sort((a, b) => dist(a, o) - dist(b, o))[0];
      if (!d) continue;
      this.drawn.set(d.id, { x: o.x + 1.5, y: o.y });
      this.log(`Laufen ohne Ball: Nr. ${p.shirt ?? p.n} ${p.name} zieht Gast Nr. ${d.shirt ?? d.n} mit.`);
    }
  }

  /** Pod-Partner eines Spielers aus dem Pod-Aufbau der vorigen Phase */
  podMates(id: string): string[] | null {
    return this.prevPods?.find(g => g.includes(id)) ?? null;
  }

  /** Spielzeit ohne Animation (Ruck, Gedränge, Lineout, Erhöhung …): Die Uhr läuft weiter, solange der Ball nicht tot ist bzw. bei Standards wie im echten Spiel */
  addTime(ms: number): void {
    const c = this.s.clock;
    if (c && this.s.phase > 0 && !c.over) c.ms += engineMs(ms, c.minutes);
  }

  /* ---------- Coin Toss und Seitenwahl (Law 12) ---------- */

  /**
   * Der Gewinner des Coin Toss wählt Kick-off oder Seite, der Gegner bekommt das andere.
   * Seite tauschen heißt: Heim spielt in der 1. Halbzeit auf das andere Tor; die Engine rechnet weiter mit Heim nach +x,
   * deshalb wird der Wind gespiegelt und das Feld gespiegelt dargestellt.
   */
  coinToss(choice?: TossChoice): void {
    const t = this.s.toss, w = this.s.wind;
    // Gast wählt seine Seite: Rückenwind gleich nutzen oder für die 2. Halbzeit aufsparen (beim Coin Toss festgelegt)
    const guestSwap = t?.guestSwap ?? Math.cos(w.a) > 0;
    let swap = false, first: TeamId = 'g';
    if (t && choice) {
      if (t.winner === 'h') {
        if (choice.choice === 'kick') { first = 'h'; swap = guestSwap; this.log(`Coin Toss: ${this.s.teamNames.h} gewinnt und wählt den Kick-off. ${this.s.teamNames.g} wählt die Seite${swap ? ' und tauscht' : ''}${this.guestWindNote(swap)}.`); }
        else { swap = choice.swap; this.log(`Coin Toss: ${this.s.teamNames.h} gewinnt und wählt die Seite${swap ? ' (getauscht)' : ''}. ${this.s.teamNames.g} stößt an.`); }
      } else if (t.guest.choice === 'kick') {
        swap = choice.choice === 'end' ? choice.swap : false;
        first = 'g';
        this.log(`Coin Toss: ${this.s.teamNames.g} gewinnt und wählt den Kick-off. ${this.s.teamNames.h} wählt die Seite${swap ? ' und tauscht' : ''}.`);
      } else {
        swap = t.guest.swap; first = 'h';
        this.log(`Coin Toss: ${this.s.teamNames.g} gewinnt und wählt die Seite${swap ? ' (getauscht)' : ''}${this.guestWindNote(swap)}. ${this.s.teamNames.h} stößt an.`);
      }
    }
    this.s.ends = { swap, first };
    if (swap) { this.s.wind = mirrorWind(this.s.wind); this.ev.push({ type: 'side', flip: screenFlip(this.s) }); }
    return first === 'h' ? this.homeKickoff() : this.kickoff(true);
  }

  /** Wie spielt der Gast in der 1. Halbzeit mit dieser Seitenwahl? */
  guestWindNote(swap: boolean): string {
    const w = this.s.wind0 ?? this.s.wind;
    if (w.s < 8) return '';
    const c = -Math.cos(w.a) * (swap ? -1 : 1);
    return c > 0.3 ? ', Rückenwind in der 1. Halbzeit' : c < -0.3 ? ', spart sich den Rückenwind für die 2. Halbzeit auf' : '';
  }

  /** Torkick des Gasts: Wind Richtung eigenes Tor, Moral der Gästefans. */
  guestGoalExtra(from: Vec): { pen: number; note: string } {
    // Moral der Gäste (Fans) senkt den Mindestwert wie ein Bonus in einer Probe
    const gw = goalWind(this.s.wind, from, OWN_POSTS), m = this.morale('g');
    return { pen: Math.round((gw.pen - m) * 100) / 100, note: `${gw.pen ? `, Wind +${gw.pen}` : ''}${m ? `, Fans −${String(m).replace('.', ',')}` : ''}` };
  }


  /* ---------- Spieluhr ---------- */

  /** Zeit der laufenden Halbzeit ist abgelaufen (die Halbzeit endet beim nächsten toten Ball) */
  timeUp(): boolean {
    const c = this.s.clock;
    if (!c || c.over) return false;
    const end = (c.minutes * 60_000) / (c.half === 1 ? 2 : 1);
    return c.ms >= end;
  }

  /**
   * Toter Ball nach Ablauf der Zeit (Law 5): Halbzeit mit Seitenwechsel oder Abpfiff.
   * Liefert true, wenn die Standardsituation dadurch entfällt.
   */
  deadBallClock(): boolean {
    if (!this.timeUp()) return false;
    const c = this.s.clock!, f = this.s.flags;
    f.mark = null; f.fk = null; f.pen = null; f.adv = null; f.gadv = null; f.contact = null; f.pods = null; f.edge = 0;
    f.bound = null; f.ruckDef = null; f.lineoutSet = null; f.maulOpt = null; f.ruckAt = null;
    if (c.half === 1) {
      c.half = 2;
      c.ms = (c.minutes * 60_000) / 2;
      this.banner('HALBZEIT');
      // Halbzeitpause: Alle erholen sich etwas
      for (const p of this.s.players) if (!p.off || p.off < RED_OFF) this.tire(p, -FAT_HALFTIME);
      this.log(`Halbzeit! ${this.s.teamNames.h} ${this.s.score.h} : ${this.s.score.g} ${this.s.teamNames.g}. Seitenwechsel.`);
      // Seitenwechsel: Die Teams tauschen die Seiten, der Wind kommt für sie jetzt aus der Gegenrichtung
      this.s.wind = mirrorWind(this.s.wind);
      this.ev.push({ type: 'side', flip: screenFlip(this.s) });
      this.log(windText(this.s.wind, screenFlip(this.s)));
      this.wait(1500);
      // Kabine: Das Spiel wartet auf die Halbzeitansprache (Taktik und Wechsel sind dort möglich)
      if (this.s.locker) { f.halftime = true; this.log('Die Mannschaften gehen in die Kabine.'); return true; }
      this.kickoffSecond();
      return true;
    }
    c.over = true;
    c.ms = c.minutes * 60_000;
    this.banner('ABPFIFF');
    const { h, g } = this.s.score;
    this.log(`Abpfiff! Endstand ${this.s.teamNames.h} ${h} : ${g} ${this.s.teamNames.g}. ${h > g ? 'Sieg!' : h < g ? 'Niederlage.' : 'Unentschieden.'}`, h >= g ? 'ok' : 'bad');
    return true;
  }

  /** Die zweite Halbzeit stößt das Team an, das die erste nicht angestoßen hat (Law 12) */
  kickoffSecond(): void {
    if (this.s.ends?.first === 'h') this.kickoff(false);
    else this.homeKickoff();
  }

  /** Aus der Kabine zurück: Halbzeitansprache wirkt auf die Moral, Wechsel und Positionstausch gelten sofort */
  secondHalf(talk?: TalkId): void {
    this.s.flags.halftime = null;
    if (talk) {
      const e = talkEffect(talk, this.s);
      if (e.bonus) this.s.talk = { ...this.s.talk, h: e.bonus };
      this.log(e.text, e.step > 0 ? 'ok' : e.step < 0 ? 'bad' : undefined);
    }
    this.applySubs();
    this.log('Die Mannschaften kommen zurück aufs Feld: Anstoß zur zweiten Halbzeit.');
    this.kickoffSecond();
  }

  /** Toter Ball: Die Sequenz endet, alle kommen wieder zu Atem und stehen onside. */
  /** Wechsel ausführen (Law 3): nur bei totem Ball. Der Einwechselspieler übernimmt Platz, Position und Rückennummer des Platzes. */
  applySubs(): void {
    this.applySwaps();
    const q = this.s.pendingSubs;
    if (!q?.length) return;
    this.s.pendingSubs = [];
    for (const { slot, bench } of q) {
      const p = this.s.players.find(x => x.id === slot), b = this.s.bench?.[p?.team ?? 'h']?.find(x => x.id === bench);
      if (!p || !b || b.used || b.out || p.off) continue;
      const min = this.s.clock ? Math.floor(this.s.clock.ms / 60_000) : 0;
      const outDef: BenchPlayer = { ...p, id: b.id, n: b.n, out: true, shirt: p.shirt ?? p.n };
      // Der ausgewechselte Spieler nimmt seine aktuelle Frische mit, seine Werte ohne Müdigkeits-Malus
      if (p.s0) Object.assign(outDef, p.s0);
      delete (outDef as PlayerState).s0; delete (outDef as PlayerState).fr0;
      for (const k of ['name', 'sid', 'spd', 'str', 'tck', 'pas', 'kck', 'sst', 'bsi', 'fng', 'ht', 'wt', 'tec', 'rt', 'fr', 'traits'] as const) (p as unknown as Record<string, unknown>)[k] = b[k];
      delete p.s0; delete p.fr0;
      // Der Einwechselspieler behält seine Rückennummer (z. B. die 19 auf dem Platz der 5)
      p.shirt = b.shirt ?? b.n;
      const list = this.s.bench![p.team];
      list.splice(list.indexOf(b), 1, { ...b, used: true }, outDef);
      // Die Bewertung bleibt beim Spieler: Der Ausgewechselte nimmt seine Zahlen unter der Bank-ID mit, der Neue startet bei null
      const ps = this.s.stats?.players;
      if (ps?.[p.id]) { ps[b.id] = ps[p.id]; delete ps[p.id]; }
      (this.s.subs ??= []).push({ team: p.team, slot, outName: outDef.name, inName: p.name, outSid: outDef.sid, inSid: p.sid, min, omin: this.s.clock ? officialMinute(this.s.clock) : 0 });
      this.ev.push({ type: 'sub', id: p.id, name: p.name });
      this.banner('WECHSEL');
      this.log(`Wechsel bei ${this.s.teamNames[p.team]}: Nr. ${p.shirt} ${p.name} kommt für Nr. ${outDef.shirt} ${outDef.name} (${p.pos}).`, p.team === 'h' ? 'ok' : undefined);
    }
  }

  /** Positionstausch auf dem Feld: Die Spieler tauschen Platz, Rolle und Bewertung; Rückennummer und Position gehören zum Platz. */
  applySwaps(): void {
    const q = this.s.pendingSwaps;
    if (!q?.length) return;
    this.s.pendingSwaps = [];
    const KEYS = ['name', 'sid', 'spd', 'str', 'tck', 'pas', 'kck', 'sst', 'bsi', 'fng', 'ht', 'wt', 'tec', 'rt', 'fr', 'fr0', 's0', 'traits', 'hand', 'foot', 'weak', 'dis', 'vis', 'cre', 'shirt'] as const;
    for (const { a, b } of q) {
      const pa = this.s.players.find(x => x.id === a), pb = this.s.players.find(x => x.id === b);
      if (!pa || !pb || pa.off || pb.off) continue;
      const ra = pa as unknown as Record<string, unknown>, rb = pb as unknown as Record<string, unknown>;
      // Die Rückennummer wandert mit dem Spieler
      pa.shirt ??= pa.n; pb.shirt ??= pb.n;
      for (const k of KEYS) { const t = ra[k]; ra[k] = rb[k]; rb[k] = t; if (ra[k] === undefined) delete ra[k]; if (rb[k] === undefined) delete rb[k]; }
      const ps = this.s.stats?.players;
      if (ps) { const t = ps[a]; if (ps[b]) ps[a] = ps[b]; else delete ps[a]; if (t) ps[b] = t; else delete ps[b]; }
      this.ev.push({ type: 'sub', id: pa.id, name: pa.name });
      this.ev.push({ type: 'sub', id: pb.id, name: pb.name });
      this.log(`Positionstausch bei ${this.s.teamNames.h}: ${pa.name} spielt jetzt ${pa.pos} (Nr. ${pa.shirt ?? pa.n}), ${pb.name} ${pb.pos} (Nr. ${pb.shirt ?? pb.n}).`, 'ok');
    }
  }

  deadBall(): void {
    this.applySubs();
    // Neue Sequenz nach einer Standardsituation: Phasenzähler zurück auf 1
    this.s.flags.phaseNo = 1;
    this.s.flags.seq = 0;
    this.s.flags.offside = null;
    this.s.flags.kickOff = null;
    this.showCard();
  }

  /** Gelbe oder Rote Karte erst bei der ersten Unterbrechung nach dem Foul (Law 9 mit Law 7: Vorteil läuft weiter). */
  showCard(): void {
    const card = this.s.flags.card;
    if (!card) return;
    this.s.flags.card = null;
    const d = this.P(card.id);
    if (card.red) {
      // Rote Karte: Platzverweis bis zum Spielende, kein Ersatz (Law 9). Auch wer gerade Gelb sitzt, bleibt draußen.
      d.off = RED_OFF;
      this.ev.push({ type: 'off', id: d.id, off: RED_OFF });
      this.banner('ROTE KARTE'); this.stat('g', 'red'); this.ps(d, 'red');
      this.log(`Unterbrechung: Rote Karte für Gast Nr. ${d.shirt ?? d.n} ${d.name}. Grund: ${card.why}. Platzverweis bis zum Spielende, Weiß spielt mit einem Spieler weniger.`, 'ok');
      this.explain('Rote Karte (Law 9): Bei einem besonders gefährlichen Foul muss der Spieler das Feld für den Rest des Spiels verlassen und darf nicht ersetzt werden. Wie die Gelbe Karte zeigt der Schiedsrichter sie erst, wenn das Spiel unterbrochen ist, ein laufender Vorteil wird zu Ende gespielt.');
      this.wait(900);
      return;
    }
    if (d.off) return;
    d.off = YELLOW_PHASES;
    this.ev.push({ type: 'off', id: d.id, off: YELLOW_PHASES });
    this.banner('GELBE KARTE'); this.stat('g', 'yellow'); this.ps(d, 'yellow');
    this.log(`Unterbrechung: Gelbe Karte für Gast Nr. ${d.shirt ?? d.n} ${d.name}. Grund: ${card.why}. ${YELLOW_PHASES} Phasen vom Feld.`, 'bad');
    this.wait(900);
  }

  /**
   * Nach jedem Ruck wächst die Sequenz. Bei langen Sequenzen bleibt manchmal ein erschöpfter Stürmer
   * der Verteidigung vor der Abseitslinie stehen (Law 15). Liefert ihn mit seinem Platz oder null.
   */
  tiredOffside(def: TeamId, bx: number, by: number, f: Formation, exclude: Set<string>): void {
    const fl = this.s.flags;
    fl.seq = (fl.seq ?? 0) + 1;
    fl.offside = null;
    const chance = clamp((fl.seq - TIRED_FROM + 1) * TIRED_STEP, 0, TIRED_MAX);
    if (chance <= 0) return;
    const at = { x: bx, y: by };
    const cand = this.team(def).filter(p => !p.off && p.n <= 8 && !exclude.has(p.id) && dist(p, at) <= 12);
    if (!cand.length) return;
    const p = nearest(cand, at), s = p.y >= by ? 1 : -1, dir = def === 'g' ? 1 : -1;
    // Disziplin: Ein disziplinierter Spieler schleppt sich auch erschöpft noch hinter die Abseitslinie
    if (this.rnd() >= chance * foulFactor(disOf(p))) return;
    // Vor der Abseitslinie, seitlich neben dem Ruck
    f[p.id] = inField({ x: bx + dir * 1.2, y: by + s * (3 + this.rnd() * 2) });
    fl.offside = { id: p.id, n: 3 };
    this.log(`Nach ${fl.seq} Phasen am Stück ist ${def === 'g' ? 'Gast ' : ''}Nr. ${p.shirt ?? p.n} ${p.name} erschöpft und kommt nicht rechtzeitig hinter die Abseitslinie.`, def === 'g' ? 'ok' : 'bad');
  }

  /** Greift der Spieler aus dem Abseits ins Spiel ein? Dann Vorteil für die angreifende Mannschaft (Heim). */
  offsideHome(d: PlayerState, c: PlayerState): boolean {
    const o = this.s.flags.offside;
    if (!o || o.id !== d.id) return false;
    this.s.flags.offside = null;
    this.advHome(c, FOUL.offsideIn('Gast', d));
    return true;
  }

  /** Erklärt, warum eine Situation entsteht (Regel und Grund), als eigene Zeile im Protokoll. */
  explain(text: string): void {
    this.log(`Warum? ${text}`);
  }

  /** Steht der Spieler nach einem Kick seines Teams noch im Abseits (Law 10)? */
  kickOffside(p: PlayerState): boolean {
    const ko = this.s.flags.kickOff;
    return !!ko && ko.team === p.team && ko.ids.includes(p.id);
  }

  /**
   * Law 10.7: Abseitsspieler nach einem Kick werden wieder onside, wenn der Kicker oder ein onside stehender
   * Mitspieler an ihnen vorbeiläuft. Seit 2024 heben Laufen (5 m) oder Passen des Gegners das Abseits nicht mehr auf.
   */
  kickOnside(): void {
    const ko = this.s.flags.kickOff;
    if (!ko) return;
    const a = ko.team === 'h' ? 1 : -1;
    const on = this.team(ko.team).filter(p => !p.off && !ko.ids.includes(p.id));
    const freed = ko.ids.map(id => this.P(id)).filter(p => on.some(q => (q.x - p.x) * a >= 0));
    if (freed.length) {
      ko.ids = ko.ids.filter(id => !freed.some(p => p.id === id));
      this.log(`${ko.team === 'g' ? 'Gast ' : ''}${freed.map(p => `Nr. ${p.shirt ?? p.n}`).join(', ')} wieder im Spiel: Ein onside stehender Mitspieler ist von hinten vorbeigelaufen (Law 10).`, ko.team === 'h' ? 'ok' : undefined);
    }
    if (!ko.ids.length) this.s.flags.kickOff = null;
  }

  /** Spieler eines Teams, der am Ruck das Foul begeht: der nächste (am Ruck) oder einer daneben (Abseits). */
  culprit(team: TeamId, at: Vec, aside = false): PlayerState {
    const cand = this.team(team).filter(p => !p.off && p.id !== this.s.carrier).sort((a, b) => dist(a, at) - dist(b, at));
    // Hitzkopf: Steht er in der Nähe (unter den nächsten vier), ist er meist der Schuldige
    const hot = cand.slice(0, 4).find(p => p.traits?.includes('hothead'));
    if (hot && this.rnd() < 0.6) return hot;
    // Disziplin: Unter den Spielern am Ruck (bzw. daneben) ist meist der Undisziplinierteste der Täter
    const pool = aside ? cand.slice(2, 6) : cand.slice(0, 3);
    if (!pool.length) return cand[0] ?? this.team(team)[0];
    const w = pool.map(p => culpritWeight(p) * (aside ? 1 : 1 / (1 + dist(p, at) / 3)));
    let u = this.rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { u -= w[i]; if (u <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  /**
   * Fouls am Ruck (Hände im Ruck, Abseits, Hineinfallen): Grundchance je Team mal Disziplin-Faktor
   * der Spieler bis 6 m am Ruck (ohne den Ballträger am Boden). Liefert [Foul Heim, Foul Gast].
   */
  ruckFouls(c: PlayerState): [boolean, boolean] {
    const near = (t: TeamId) => this.team(t).filter(p => !p.off && p.id !== c.id && dist(p, c) <= 6);
    return [this.rnd() < RUCK_FOUL_CHANCE * groupFoulFactor(near('h')), this.rnd() < RUCK_FOUL_CHANCE * groupFoulFactor(near('g'))];
  }

  /** Vorteil für Heim (Law 7): Das Spiel läuft weiter, solange Heim daraus etwas machen kann. */
  advHome(at: Vec, why: string, kind: 'pen' | 'scrum' = 'pen'): void {
    // Ein laufender Penalty-Vorteil ist mehr wert als ein Scrum-Vorteil und bleibt bestehen
    if (kind === 'scrum' && this.s.flags.adv && this.s.flags.adv.kind !== 'scrum') return;
    this.s.flags.adv = { x: at.x, y: at.y, why, kind };
    this.banner(kind === 'scrum' ? 'VORTEIL · SCRUM' : 'VORTEIL · PENALTY');
    this.log(`${kind === 'scrum' ? 'Fehler' : 'Foul'}: ${why}. Vorteil Heim (sonst ${kind === 'scrum' ? 'Scrum' : 'Penalty'}), es wird weitergespielt (vorbei nach ${advGain(kind)} m erlaufenem Raumgewinn).`, 'ok');
  }

  /** Vorteil ist vorbei (Law 7): Der Schiedsrichter sagt an, welche Sanktion damit entfällt. */
  advOver(t: TeamId, why: string): void {
    const f = this.s.flags, a = t === 'h' ? f.adv : f.gadv;
    if (!a) return;
    if (t === 'h') f.adv = null; else f.gadv = null;
    const sanc = a.kind === 'scrum' ? 'Scrum' : 'Penalty', team = t === 'h' ? 'Heim' : 'Gast';
    this.banner(`VORTEIL VORBEI · ${sanc.toUpperCase()}${t === 'g' ? ' GAST' : ''}`);
    this.log(`Vorteil vorbei - ${sanc} für ${team} (${a.why}) entfällt: ${why}.`, t === 'h' ? 'ok' : undefined);
  }

  /** Vorteil für Gast (Law 7). */
  advGuest(at: Vec, why: string, kind: 'pen' | 'scrum' = 'pen'): void {
    if (kind === 'scrum' && this.s.flags.gadv && this.s.flags.gadv.kind !== 'scrum') return;
    this.s.flags.gadv = { x: at.x, y: at.y, why, kind };
    this.banner(kind === 'scrum' ? 'VORTEIL GAST · SCRUM' : 'VORTEIL GAST · PENALTY');
    this.log(`${kind === 'scrum' ? 'Fehler' : 'Foul'}: ${why}. Vorteil Gast (sonst ${kind === 'scrum' ? 'Scrum' : 'Penalty'}), es wird weitergespielt.`, 'bad');
  }

  /** Heim verliert den Ball, während Vorteil läuft: zurück zum Straftritt mit allen Optionen. */
  advBackHome(what: string): boolean {
    const a = this.s.flags.adv;
    if (!a) return false;
    this.s.flags.adv = null;
    if (a.kind === 'scrum') { this.log(`${what} Kein Vorteil entstanden: zurück zum Scrum.`, 'ok'); this.scrum(a.x, a.y, 'h', a.why); return true; }
    this.log(`${what} Kein Vorteil entstanden: zurück zum Penalty.`, 'ok');
    this.penaltyHome(a.x, a.y, a.why);
    return true;
  }

  /** Gast verliert den Ball, während sein Vorteil läuft: zurück zum Straftritt für Gast. */
  advBackGuest(what: string): boolean {
    const a = this.s.flags.gadv;
    if (!a) return false;
    this.s.flags.gadv = null;
    if (a.kind === 'scrum') { this.log(`${what} Kein Vorteil für Gast entstanden: zurück zum Scrum.`, 'bad'); this.scrum(a.x, a.y, 'g', a.why); return true; }
    this.log(`${what} Kein Vorteil für Gast entstanden: zurück zum Penalty.`, 'bad');
    this.penaltyAway(a.x, a.y, a.why);
    return true;
  }

  /** Gedrängehalb am Ruck: die Nr. 9, wenn sie es im Sprint rechtzeitig schafft, sonst der nächste freie Spieler. */
  halfback(team: TeamId, at: Vec, exclude: Set<string>): PlayerState {
    const n9 = this.P(team + '9');
    // Die 9 nur, wenn sie den Ball in einer Phase erreicht; sonst übernimmt der nächste Spieler
    if (!n9.off && !exclude.has(n9.id) && dist(n9, at) <= n9.spd * HALF_REACH + 1.5) return n9;
    const cand = this.team(team).filter(p => !p.off && !exclude.has(p.id));
    const k = cand.length ? nearest(cand, at) : n9;
    if (k !== n9) this.log(`${team === 'g' ? 'Gast-' : ''}Nr. 9 ${n9.name} ${n9.off ? 'ist nicht auf dem Feld' : exclude.has(n9.id) ? 'liegt selbst im Ruck' : `ist ${Math.round(dist(n9, at))} m entfernt und schafft es nicht rechtzeitig`}: Nr. ${k.shirt ?? k.n} ${k.name} spielt den Ball.`);
    return k;
  }

  /** Die 9 als Gedrängehalb sprintet bis an den Ruck (bis zu HALF_REACH Phasen Laufweg) */
  halfSprint(mv: [PlayerState, Vec][], half: PlayerState, to: Vec | undefined): number {
    if (half.n !== 9 || !to) return 1000;
    const i = mv.findIndex(([p]) => p === half), v = inField(stepToward(half, to, half.spd * HALF_REACH));
    if (i >= 0) mv[i] = [half, v]; else mv.push([half, v]);
    // Längerer Sprint: Die Szene dauert entsprechend länger (langsamerer Ball aus dem Ruck)
    return Math.round(1000 * Math.max(1, dist(half, v) / (half.spd * REFORM_REACH)));
  }

  /** Bewegungen zur Aufstellung, aber nur so weit, wie jeder Spieler in reach Phasen laufen kann. */
  reachMoves(f: Formation, reach = 1.2): [PlayerState, Vec][] {
    return this.s.players.filter(p => f[p.id] && !p.off).map(p => [p, inField(stepToward(p, f[p.id], p.spd * reach))] as [PlayerState, Vec]);
  }

  /** Neue Phase nach gewonnenem Ruck. */
  reform(bx: number, by: number, bound: string[] = []): void {
    // Ruck oder Maul: Ab jetzt gelten deren Abseitslinien (Law 15/16), das Abseits nach dem Kick endet
    this.s.flags.kickOff = null;
    this.s.flags.ruckAt = { x: bx, y: by };
    const active = podSystem(this.s).active;
    const gBound = bound.filter(id => id[0] === 'g'), hBound = bound.filter(id => id[0] === 'h' && id !== 'h9');
    const all = POD_GROUPS.map(g => g.map(n => 'h' + n));
    // Gedrängehalb ist die Nr. 9, wenn sie in der Nähe ist, sonst der nächste freie Spieler
    const half = this.halfback('h', { x: bx, y: by }, new Set(hBound));
    // Vorlage mit allen Plätzen; gebundene Heim-Spieler stehen am Ruck, die anderen verteilen sich laufeffizient
    const t = { ...(active ? podRuckFormation(bx, by, all, gBound) : ruckFormation(bx, by, gBound)) };
    // Taktik: Hintermannschaft tief oder flach (Plätze der Backs ab Nr. 10, immer hinter dem Ball)
    const dsh = this.s.tactics?.depth === 'deep' ? -DEPTH_SHIFT : this.s.tactics?.depth === 'flat' ? DEPTH_SHIFT : 0;
    if (dsh) for (const sid of Object.keys(t)) if (sid[0] === 'h' && Number(sid.slice(1)) >= 10) t[sid] = { x: Math.min(t[sid].x + dsh, bx - 2), y: t[sid].y };
    const f: Formation = { ...t, ...boundSpots(bx, by, hBound) };
    const free = this.team('h').filter(p => !p.off && p !== half && !hBound.includes(p.id));
    let slots = this.team('h').map(p => p.id).filter(id => id !== 'h9');
    for (const d of SLOT_DROP) if (slots.length > free.length) slots = slots.filter(x => x !== d);
    slots = slots.slice(0, free.length);
    const owner = this.assignSlots(t, free, slots);
    for (const [pid, sid] of owner) f[pid] = t[sid];
    f[half.id] = t.h9;
    for (const p of this.team('h')) if (p.off) delete f[p.id];
    // Gast-Abwehrlinie: die freien Verteidiger nehmen die nächsten Plätze ein
    const gFree = this.team('g').filter(p => !p.off && !gBound.includes(p.id));
    for (const [pid, sid] of this.assignSlots(t, gFree, gFree.map(p => p.id))) f[pid] = t[sid];
    // Mann-gegen-Mann: Die Verteidiger stellen sich ihrem Gegenüber gegenüber (so weit sie es bis zum Ballspiel schaffen)
    const homeAt = new Map(this.reachMoves(Object.fromEntries(this.team('h').filter(p => f[p.id]).map(p => [p.id, f[p.id]])), REFORM_REACH).map(([p, v]) => [p.id, v as Vec]));
    const ruckPt = { x: bx, y: by };
    const gLine = gFree.filter(p => p.n !== 15);
    const atk = this.markTargets('h', ruckPt, homeAt).filter(a => a.id !== half.id && !hBound.includes(a.id));
    for (const [gid, m] of this.manMatch(gLine.map(p => ({ ...p, y: f[p.id]?.y ?? p.y })) as PlayerState[], atk, ruckPt)) {
      const slot = f[gid];
      if (slot) f[gid] = { x: Math.min(TRY, Math.max(slot.x, m.x + 2)), y: clamp(m.y, 2, 68) };
    }
    this.tiredOffside('g', clamp(bx, 14, 100), clamp(by, 8, 62), f, new Set(gBound));
    // Pods: wer auf den Pod-Plätzen steht, bildet den Pod (Führer zuerst)
    // Kontinuität: jeder läuft nur so weit, wie er es schafft, solange der Ruck dauert (etwa 2 Phasen), niemand springt übers Feld
    // Echtzeit: Jeder läuft nur so weit, wie er während des Rucks (etwa eine Phase) schafft, niemand wird versetzt
    // Taktik Ruck-Tempo: Bei schnellem Ball hat die Abwehr weniger Zeit, sich neu zu ordnen, bei langsamem mehr
    const rsp = this.s.tactics?.ruckSpeed, gReach = REFORM_REACH * (rsp === 'fast' ? 0.6 : rsp === 'slow' ? 1.3 : 1);
    const pick = (t0: string) => Object.fromEntries(Object.entries(f).filter(([id]) => id[0] === t0));
    const mv = [...this.reachMoves(pick('h'), REFORM_REACH), ...this.reachMoves(pick('g'), gReach)];
    const ms = this.halfSprint(mv, half, f[half.id]);
    const at = new Map(mv.map(([p, v]) => [p.id, v]));
    const bySlot = new Map([...owner].map(([pid, sid]) => [sid, pid]));
    // Pod: nur wer seinen Pod-Platz auch erreicht (bis 4 m), gehört dazu
    const pods = active ? all.map(g => g.filter(sid => bySlot.has(sid) && dist(at.get(bySlot.get(sid)!) ?? t[sid], t[sid]) <= 4).map(sid => bySlot.get(sid)!)).filter(g => g.length >= 2) : [];
    // Ballempfänger im Pod ist der durchbruchstärkste Spieler: Er tauscht den Platz vorne in der Mitte mit dem bisherigen Führer
    for (const g of pods) {
      const best = g.reduce((a, b) => (breakPower(this.P(b)) > breakPower(this.P(a)) ? b : a), g[0]);
      if (best === g[0]) continue;
      const ia = mv.findIndex(([p]) => p.id === g[0]), ib = mv.findIndex(([p]) => p.id === best);
      if (ia >= 0 && ib >= 0) {
        // Plätze tauschen, aber jeder läuft nur so weit, wie er es während des Rucks schafft
        const [pa, ta] = mv[ia], [pb, tb] = mv[ib];
        mv[ia] = [pa, inField(stepToward(pa, tb, pa.spd * REFORM_REACH))];
        mv[ib] = [pb, inField(stepToward(pb, ta, pb.spd * REFORM_REACH))];
      }
      g.splice(g.indexOf(best), 1); g.unshift(best);
    }
    this.anim(ms, mv);
    this.hold(half.id);
    this.s.carrier = half.id;
    this.setLanes();
    this.s.flags.bound = bound.length ? bound : null;
    if (active) {
      this.s.flags.pods = pods;
      const tied = hBound.map(id => id.slice(1));
      if (pods.length) this.log(`Neue Pods aus den Spielern in der Nähe: ${pods.map(g => g.map(id => id.slice(1)).join('-')).join(' und ')}.${tied.length ? ` Am Ruck gebunden: Nr. ${tied.join(', ')}.` : ''}`);
      else this.log(hBound.filter(id => Number(id.slice(1)) <= 8).length >= 4 ? 'Zu viele Stürmer sind am Ruck gebunden: kein Pod möglich.' : 'Die freien Stürmer stehen zu weit weg, um rechtzeitig einen Pod zu bilden.');
    }
  }

  kickoff(instant: boolean): void {
    this.deadBall();
    if (!instant && this.deadBallClock()) return;
    // Der Gast wählt seine Kick-off-Aufstellung: meist aufgeteilt (Stürmer auf eine Seite), sonst gleichmäßig
    const r = this.rnd(), style: KickoffStyle = r < 0.35 ? 'splitTop' : r < 0.7 ? 'splitBottom' : 'even';
    const k = this.bestKicker('g'), f = this.kickerSlot(kickoffFormation(style), k);
    if (instant) {
      for (const p of this.s.players) { p.x = f[p.id].x; p.y = f[p.id].y; }
      this.ev.push({ type: 'anim', ms: 0, moves: this.s.players.map(p => ({ id: p.id, x: p.x, y: p.y })) });
    } else this.anim(1000, this.formationMoves(f), { to: { x: f[k.id].x + 0.9, y: f[k.id].y - 0.9 }, h: 0 });
    this.setLanes();
    this.hold(k.id);
    this.s.carrier = k.id;
    this.banner('KICK-OFF');
    this.log(`Kick-off durch ${this.s.teamNames.g}, Aufstellung ${KICKOFF_TEXT[style]}. Heim fängt mit 2er-Pods im Sturm. ${windText(this.s.wind, screenFlip(this.s))}`);
    this.wait(800);
    const aim = kickoffAim(style, this.rnd(), this.rnd());
    const T = { x: HALFWAY - aim.depth, y: aim.y };
    const wd = windDrift(this.s.wind, k, T), sc = (6 - this.d6()) * 1.2, a = this.rnd() * Math.PI * 2;
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 1, 119), y: T.y + wd.y + Math.sin(a) * sc };
    if (L.y >= 0 && L.y <= H && L.x > HALFWAY - 10) return this.shortKickoff(k, L);
    if (L.y < 0 || L.y > H) {
      this.anim(1500, [], { to: { x: L.x, y: clamp(L.y, -1.5, H + 1.5) }, h: 3 });
      return this.scrum(HALFWAY, 35, 'h', 'Der Kick-off geht direkt ins Aus.');
    }
    return this.flyAndLand(k, L, { restart: true });
  }

  /** Hohes Tackling (Law 9/14): natürliche 1 des Verteidigers, dann prüft der Schiedsrichter. */
  tackleFoul(r: DuelResult, d: PlayerState, c: PlayerState): 'pen' | 'adv' | null {
    if (r.rb !== 1 || this.rnd() >= HIGH_TACKLE_CHANCE * foulFactor(disOf(d))) return null;
    this.log(`Hohes Tackling von Nr. ${d.shirt ?? d.n} ${d.name}!`, 'bad');
    // Die Karte zeigt der Schiedsrichter erst, wenn das Spiel ruht (Law 7: Vorteil, Law 9: Sanktion), nie während einer laufenden Aktion
    const why = FOUL.high(d, c);
    if (this.rnd() < YELLOW_CHANCE * (d.traits?.includes('hothead') ? 1.6 : 1) * (d.traits?.includes('calm') ? 0.6 : 1) * foulFactor(disOf(d))) {
      // Hoher Grad an Gefahr (direkter, harter Kontakt zum Kopf): Rot statt Gelb
      const red = this.rnd() < RED_SHARE;
      this.s.flags.card = red
        ? { id: d.id, red, why: `hohes Tackling gegen Nr. ${c.shirt ?? c.n} mit direktem, hartem Kontakt zum Kopf und hohem Grad an Gefahr. Dafür gibt es zusätzlich zum Straftritt die Rote Karte (Law 9)` }
        : { id: d.id, why: `gefährliches hohes Tackling gegen Nr. ${c.shirt ?? c.n} mit Kontakt zum Kopf. Bei hohem Risiko für den Getroffenen gibt es zusätzlich zum Straftritt eine Gelbe Karte (Law 9)` };
    }
    this.lastFoul = why;
    if (!r.win) return 'pen';
    this.advHome(c, why);
    if (this.s.flags.card) this.log('Der Schiedsrichter merkt sich das Foul für eine Karte bei der nächsten Unterbrechung.');
    return 'adv';
  }

  penaltyHome(x: number, y: number, why: string): void {
    this.stat('g', 'penalties'); this.psPenalty('g', why);
    this.addTime(STOP.pen);
    this.deadBall();
    this.s.flags.adv = null; this.s.flags.gadv = null;
    x = clamp(x, 15, 105); y = clamp(y, 5, 65);
    this.banner('PENALTY');
    this.log(`Penalty für ${this.s.teamNames.h}, ${fieldPos(x)}. Grund: ${why}.`, 'ok');
    this.s.flags.penWhy = why;
    const k = this.bestKicker('h');
    this.log(`Nr. ${k.shirt ?? k.n} ${k.name} führt aus (beste Kickwerte im Team).`);
    this.anim(Math.max(600, (dist(k, { x, y }) / k.spd) * 600), [[k, { x, y }]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.homeGains();
    this.anim(1000, this.formationMoves(freeKickFormation(k, this.team('h')), k));
    this.setLanes();
    this.s.flags.pen = k.id;
    this.log('Gast geht 10 m zurück. Wähle: Seitenlinie, Tor, Antippen oder Scrum.');
  }

  penaltyAway(x: number, y: number, why: string): void {
    this.stat('h', 'penalties'); this.psPenalty('h', why);
    this.addTime(STOP.pen);
    this.deadBall();
    this.s.flags.adv = null; this.s.flags.gadv = null;
    this.banner('PENALTY GAST');
    this.log(`Penalty für ${this.s.teamNames.g}. Grund: ${why}.`, 'bad');
    // Der Manager liest erst, wofür es den Penalty gab, und bestätigt; dann führt Weiß aus
    this.s.flags.notice = { kind: 'pen', x, y, why };
  }

  /** Penalty des Gasts nach der Bestätigung ausführen. */
  penaltyAwayGo(x: number, y: number): void {
    const k = this.bestKicker('g');
    // Spielintelligenz: aufs Tor in Reichweite; kurz vor Schluss mit Rückstand oder als mutiges Team nahe am Malfeld lieber ins Aus (Lineout und Maul)
    const pick = penaltyChoice(this.s, 'g', zoneOf('g', x), dist({ x, y }, OWN_POSTS), liveStyle(guestStyle(this.s), this.s, 'g'));
    if (pick === 'goal' && !k.off) {
      const ge = this.guestGoalExtra({ x, y });
      const d = dist({ x, y }, OWN_POSTS), diff = 2 + Math.floor(d / 10) + Math.floor(Math.abs(y - 35) / 12) + ge.pen;
      this.log(`Penalty für ${this.s.teamNames.g}, ${fieldPos(x)}: Kick aufs Tor${ge.note}.`, 'bad');
      this.anim(600, [[k, { x, y }]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
      this.hold(k.id);
      const gt = this.trait(k, 'goal'), roll = this.d6(), tot = Math.round((roll + k.kck + gt.bonus) * 10) / 10, ok = tot >= diff;
      this.ps(k, ok ? 'goals' : 'goalsMissed'); if (ok) this.ps(k, 'points', 3);
      this.log(`Gast-Kicker: W6 ${roll} + Kicken ${k.kck}${gt.tags.join('')} = ${tot} gegen Mindestwert ${diff}.`);
      this.anim(700 + d * 15, [], { to: { x: 9, y: ok ? 35 : 41 }, h: 2 });
      if (ok) {
        this.s.score.g += 3; this.scoreEv(); this.stat('g', 'penaltyGoals');
        this.log('Penalty des Gasts sitzt: +3 für Gast.', 'bad');
        this.wait(700);
        return this.homeKickoff();
      }
      this.log('Gast verfehlt, der Ball ist im Malfeld tot: 22-m-Drop-out für Heim.');
      return this.dropOut('h');
    }
    this.log(`Penalty für ${this.s.teamNames.g}, ${fieldPos(x)}: Kick to Touch.`, 'bad');
    // Der Kick ist zu sehen: Kicker an die Marke, dann fliegt der Ball diagonal nach vorn über die Seitenlinie
    const lx = Math.max(x - 25, 15), side = y < 35 ? 0 : H;
    if (!k.off) {
      this.anim(600, [[k, { x: x + 1.2, y }]], { to: { x: x + 0.3, y }, h: 0 });
      this.hold(k.id);
      this.log(`Gast-Nr. ${k.shirt ?? k.n} ${k.name} kickt den Penalty zur Seitenlinie.`, 'bad');
      const fl = kickFlight(dist({ x, y }, { x: lx, y: side }), kickRange(k) + 15, 'touch');
      this.anim(Math.max(900, 500 + fl.T * 700), [], { to: { x: lx, y: side === 0 ? -1.5 : H + 1.5 }, h: clamp(fl.apex / 6, 0.5, 2.6) });
      const oy = side === 0 ? -1.5 : H + 1.5;
      this.s.ball = { x: lx, y: oy, held: null };
      this.ev.push({ type: 'hold', id: null, x: lx, y: oy });
    }
    return this.lineout(lx, side, 'g', 'Kick to Touch nach dem Penalty (Law 20): Weiß kickt den Penalty ins Aus und wirft selbst ein. Die Lineout wird gebildet, ein schneller Einwurf ist nach dem Penalty nicht möglich.');
  }

  /** Straftritt aufs Tor oder Drop-Goal: Mindestwert nach Entfernung, Winkel und Wind. */
  goalKick(c: PlayerState, kind: 'pen' | 'drop', stand = false, aim?: number): void {
    let k = c;
    if (kind === 'pen') {
      k = this.bestKicker('h');
      if (k !== c) {
        this.anim(500, [[k, { x: c.x - 0.5, y: c.y }], [c, inField({ x: c.x - 3, y: c.y + 3 })]]);
        this.hold(k.id);
      }
    }
    if (aim !== undefined && kind === 'pen') return this.aimedGoal(k, aim);
    const gw = goalWind(this.s.wind, k), d = dist(k, POSTS), side = Math.abs(k.y - 35);
    const diff = 2 + Math.floor(d / 10) + Math.floor(side / 12) + (kind === 'drop' ? 1 : 0) + gw.pen;
    const r = this.duel({
      title: kind === 'pen' ? 'Penalty aufs Tor' : 'Drop-Goal', pa: k,
      a: { who: `Nr. ${k.shirt ?? k.n} ${k.name}`, stat: stand ? 'Kicken+im Stand' : 'Kicken', bonus: k.kck + (stand ? STAND_BONUS : 0) },
      b: { who: `${Math.round(d)} m bis zum Tor${gw.pen ? `, Wind +${gw.pen}` : ''}`, fixed: diff },
      tie: 'a', win: 'Zwischen den Stangen! +3', lose: 'Vorbei!',
    });
    const miss = (gw.wd.y >= 0 ? 1 : -1) * (4 + this.rnd() * 3);
    this.anim(700 + d * 15, [], { to: { x: TRY + 1.5, y: 35 + (r.win ? clamp(gw.wd.y * 0.3, -2, 2) : miss) }, h: 2 });
    const name = kind === 'pen' ? 'Penalty' : 'Drop-Goal';
    if (r.win) {
      this.s.score.h += 3; this.scoreEv();
      this.banner(kind === 'pen' ? '+3 PENALTY' : '+3 DROP-GOAL');
      this.log(`${name} von Nr. ${k.shirt ?? k.n} ${k.name} sitzt. +3`, 'ok');
      this.wait(900);
      return this.kickoff(false);
    }
    this.log(`${name} verfehlt.`, 'bad');
    this.log('Der Ball ist im Malfeld tot: 22-m-Drop-out für Gast (Law 21).');
    return this.dropOut('g');
  }

  /** Kick-Minispiel: Ergebnis aus der Pfeilstellung, dem Wind und etwas Streuung (je weniger Kicktechnik, desto mehr). */
  aimedKick(k: PlayerState, from: Vec, aim: number): { ok: boolean; text: string; to: Vec } {
    const a = kickAim(k, from, this.s.wind), tec = k.rt?.tec ?? ((k.tec ?? 1.5) / 3) * 100;
    const noise = (this.rnd() - 0.5) * (1 - tec / 100) * 1.2;
    const r = kickResult(a, aim, noise);
    const side = r.off < 0 ? 'links' : 'rechts';
    const text = r.short ? `zu kurz (${Math.round(a.dist)} m, Reichweite ${Math.round(a.reach)} m)`
      : r.ok ? `${Math.abs(r.off) < 0.6 ? 'genau mittig' : `${Math.abs(r.off).toFixed(1)} m ${side} der Mitte`} zwischen die Stangen`
      : `${(Math.abs(r.off) - a.half).toFixed(1)} m ${side} vorbei`;
    this.log(`Kick-Minispiel: Pfeil ${aim < -0.05 ? 'links' : aim > 0.05 ? 'rechts' : 'mittig'} gestoppt, Wind versetzt ${Math.abs(a.drift) < 0.2 ? 'kaum' : `${Math.abs(a.drift).toFixed(1)} m nach ${a.drift < 0 ? 'links' : 'rechts'}`}: ${text}.`, r.ok ? 'ok' : 'bad');
    // Blick zum Tor (+x): links = kleineres y
    const y = clamp(POSTS.y + r.off, POSTS.y - 12, POSTS.y + 12);
    return { ok: r.ok, text, to: { x: r.short ? TRY - 3 : TRY + 1.5, y } };
  }

  /** Penalty aufs Tor im Kick-Minispiel */
  aimedGoal(k: PlayerState, aim: number): void {
    const r = this.aimedKick(k, k, aim), d = dist(k, POSTS);
    this.anim(700 + d * 15, [], { to: r.to, h: r.to.x > TRY ? 2 : 0.5 });
    if (r.ok) {
      this.s.score.h += 3; this.scoreEv();
      this.banner('+3 PENALTY');
      this.log(`Penalty von Nr. ${k.shirt ?? k.n} ${k.name} sitzt. +3`, 'ok');
      this.wait(900);
      return this.kickoff(false);
    }
    this.log('Penalty verfehlt.', 'bad');
    if (r.to.x < TRY) { this.log('Der Ball landet vor der Mallinie im Feld: Gast nimmt auf und spielt weiter.'); return this.turnover(r.to.x, r.to.y, 'Der Penalty ist zu kurz.', true); }
    this.log('Der Ball ist im Malfeld tot: 22-m-Drop-out für Gast (Law 21).');
    return this.dropOut('g');
  }

  /** Gedränge (Law 19): Einwurf für das nicht schuldige Team. */
  /**
   * Scrum (Law 19) nach einem Fehler: Wie beim Penalty sieht der Manager erst, wofür es das Scrum gibt (mit Regel), und bestätigt.
   * ask = false: Das Team hat das Scrum selbst gewählt (statt Penalty, Drop-out oder Neustart), dann ohne Rückfrage.
   */
  scrum(x: number, y: number, feed: TeamId, why: string, ask = true): void {
    this.addTime(STOP.scrum);
    this.s.flags.kickOff = null;
    this.deadBall();
    if (this.timeUp()) { this.log(why); this.deadBallClock(); return; }
    const f = this.s.flags;
    if (feed === 'g' && f.adv) { this.advBackHome(why); return; }
    if (feed === 'h' && f.gadv) { this.advBackGuest(why); return; }
    x = clamp(x, 15, 105); y = clamp(y, 5, 65);
    this.banner('SCRUM');
    this.log(`${why} Scrum ${fieldPos(x)}, Einwurf ${this.s.teamNames[feed]}.`);
    const law = scrumLaw(why, feed);
    if (law) this.explain(law);
    if (!ask || !this.s.scrumNotice) return this.scrumGo(x, y, feed);
    this.s.flags.notice = { kind: 'scrum', x, y, why: `${why.replace(/\.$/, '')}.${law ? ' ' + law : ''}`, feed };
  }

  /** Scrum nach der Bestätigung aufbauen und ausspielen. */
  scrumGo(x: number, y: number, feed: TeamId): void {
    const fm = scrumFormation(x, y, feed), fe = feed + '9';
    this.anim(900, this.formationMoves(fm), { to: { x: fm[fe].x + 0.9, y: fm[fe].y - 0.9 }, h: 0 });
    this.hold(fe);
    this.setLanes();
    this.wait(300);
    // Packungskraft plus Gewichtsvorteil der schwereren Packung
    const kg = { h: packWeight(this.team('h')), g: packWeight(this.team('g')) };
    this.log(`Gewicht der Packungen: Heim ${kg.h} kg, Gast ${kg.g} kg.`);
    const pack = (t: TeamId) => this.scrumPack(t);
    let r: DuelResult = this.scrumDuel(feed, pack);
    if (r.ra === 1 && r.rb === 1) {
      this.log('Das Scrum bricht zusammen: Neuaufbau, gleicher Einwurf.');
      r = this.scrumDuel(feed, pack);
    }
    const dir = r.win ? 1 : -1;
    this.anim(450, this.s.players.filter(p => p.n <= 8 && !p.off).map(p => [p, { x: p.x + dir * 1.2, y: p.y }] as [PlayerState, Vec]));
    // Überlegenheit der Packungen ohne den Einwurf-Vorteil (der entscheidet über den Ball, nicht über Einbrechen und Schieben)
    const m = r.ta - r.tb - (feed === 'h' ? SCRUM_FEED_BONUS : -SCRUM_FEED_BONUS);
    // Dominante Packung: Der Gegner bricht ein (Law 19). Der Ball ist trotzdem spielbar: Vorteil
    if (m >= SCRUM_DOMINANCE) this.advHome({ x, y }, FOUL.scrum('Gast'));
    if (m <= -SCRUM_DOMINANCE) this.advGuest({ x, y }, FOUL.scrum('Heim'));
    // Der Ball wird durch die Packung nach hinten gehakt und kommt bei der Nr. 8 heraus; dort nimmt die 9 auf
    const wt: TeamId = r.win ? 'h' : 'g', back = wt === 'h' ? -1 : 1, w9 = this.P(wt + '9');
    const pack8 = this.team(wt).filter(p => p.n <= 8 && !p.off);
    const n8 = pack8.find(p => p.n === 8) ?? pack8.reduce((a, b) => ((b.x - a.x) * back > 0 ? b : a), pack8[0]);
    const spot = inField({ x: n8.x + back * 0.8, y: n8.y });
    this.anim(500, [], { to: spot, h: 0 });
    this.anim(350, [[w9, { x: spot.x + back * 0.5, y: spot.y + (spot.y < 35 ? 0.8 : -0.8) }]]);
    this.hold(w9.id);
    this.log(`Der Ball kommt hinten bei Nr. ${n8.shirt ?? n8.n} ${n8.name} heraus, Nr. 9 ${w9.name} nimmt auf.`);
    const scrumPack = this.s.players.filter(p => p.n <= 8 && !p.off).map(p => p.id);
    // Ein Flanker löst sich zu früh (Law 19): Freitritt für den Gegner
    const flank = (t: TeamId) => this.team(t).filter(p => (p.n === 6 || p.n === 7) && !p.off);
    const fH = groupFoulFactor(flank('h')), fG = groupFoulFactor(flank('g'));
    if (this.rnd() < SCRUM_EARLY_BREAK * (fH + fG) / 2) {
      // Disziplin: Die Flanker mit weniger Disziplin lösen sich öfter zu früh
      const t: TeamId = this.rnd() < fH / (fH + fG) ? 'h' : 'g';
      const fl = flank(t);
      if (fl.length) {
        const p = fl[Math.floor(this.rnd() * fl.length)];
        this.anim(400, [[p, inField({ x: p.x - (t === 'h' ? -2 : 2), y: p.y + (p.y < y ? -1.5 : 1.5) })]]);
        const why = FOUL.earlyBreak(t === 'h' ? 'Heim' : 'Gast', p);
        return t === 'g' ? this.freeKickHome(spot.x, spot.y, why) : this.freeKickAway(spot.x, spot.y, why);
      }
    }
    if (r.win) {
      this.s.carrier = 'h9';
      this.homeGains();
      this.log(feed === 'h' ? 'Heim sichert das eigene Scrum. Deine Entscheidung!' : 'Heim erobert den Ball im Scrum!', 'ok');
      // Law 19: Das Scrum bleibt gebunden, bis die 9 den Ball gespielt hat
      this.s.flags.bound = scrumPack;
      this.s.flags.scrumOpen = true;
      this.log('Die Stürmer bleiben im Scrum gebunden, bis die Nr. 9 den Ball spielt. Dann öffnet sich das Scrum.');
      return;
    }
    // Dominante Gast-Packung: Sie schiebt das stabile Scrum weiter nach vorn, bevor die 9 den Ball spielt
    if (-m >= 2) {
      const gain = Math.min(4, -m * SCRUM_PUSH_M);
      this.shiftAll(-gain, 'lin');
      this.log(`Die Gast-Packung schiebt das Scrum ${Math.round(gain)} m nach vorn. Alle anderen rücken mit: Angreifer nach, Verteidiger mit der Abseitslinie zurück.`, 'bad');
      const g8 = this.P('g8');
      if (g8.x <= OWN_TRY && !g8.off) return this.aiTry(g8, false);
    }
    // Law 19: Das Scrum bleibt gebunden, bis die 9 den Ball gespielt hat; die Stürmer fehlen in dieser Phase
    this.bound = new Set(scrumPack);
    this.openScrum();
    return this.turnover(w9.x, w9.y, feed === 'g' ? 'Gast sichert das eigene Scrum.' : 'Gast erobert den Ball im Scrum!', feed === 'h');
  }

  /** Packungskraft im Scrum: Kraft der Stürmer plus Gewichtsvorteil */
  scrumPack(t: TeamId): number {
    const kg = { h: packWeight(this.team('h')), g: packWeight(this.team('g')) };
    return Math.floor(this.team(t).filter(p => p.n <= 8).reduce((a, p) => a + p.str, 0) / 4) + weightEdge(kg[t], kg[t === 'h' ? 'g' : 'h']);
  }

  /**
   * Standard rollt (Scrum, Maul): Alle Spieler verschieben sich um dx. Die Packungen schieben, die übrigen Angreifer
   * rücken nach, die Verteidiger weichen mit ihrer Abseitslinie (hinterster Fuß, Law 16/19) zurück.
   */
  shiftAll(dx: number, ease?: Ease): void {
    const held = this.s.ball.held ? this.P(this.s.ball.held) : null, ball = { x: this.s.ball.x, y: this.s.ball.y };
    // Die weichenden Verteidiger abseits des Pakets gehen höchstens bis auf die eigene Mallinie zurück (Abseitslinie)
    const back = dx > 0 ? 'g' : 'h';
    const to = (p: PlayerState): Vec => {
      const x = p.x + dx;
      if (p.team !== back || dist(p, ball) < 5) return inField({ x, y: p.y });
      return inField({ x: back === 'g' ? Math.min(x, Math.max(p.x, TRY)) : Math.max(x, Math.min(p.x, OWN_TRY)), y: p.y });
    };
    this.anim(Math.max(500, Math.abs(dx) * 140), this.s.players.filter(p => !p.off).map(p => [p, to(p)] as [PlayerState, Vec]),
      held ? undefined : { to: { x: this.s.ball.x + dx, y: this.s.ball.y }, h: 0 }, ease);
    if (held) this.hold(held.id);
  }

  /** Eigenes Scrum steht stabil: weiter schieben (Law 19). Gewinnt die Packung den Schub, rollt das Scrum nach vorn. */
  scrumPush(bound: readonly string[], pushes: number): void {
    this.addTime(4000);
    const r = this.duel({
      title: `Scrum, ${pushes + 2}. Schub`,
      a: { who: 'Heim-Packung schiebt', stat: 'Kraft+Gewicht' + (pushes ? `−${pushes} (müde)` : ''), bonus: this.scrumPack('h') - pushes },
      b: { team: 'g', who: 'Gast-Packung hält', stat: 'Kraft+Gewicht', bonus: this.scrumPack('g') },
      tie: 'b', win: 'Das Scrum rollt!', lose: 'Das Scrum steht!',
    });
    this.s.carrier = 'h9';
    this.hold('h9');
    if (r.win) {
      const gain = Math.min(4, (r.ta - r.tb) * SCRUM_PUSH_M + 1);
      this.shiftAll(gain, 'lin');
      this.log(`Das Scrum rollt ${Math.round(gain)} m nach vorn. Die Hintermannschaft rückt nach, die Verteidigung weicht mit der Abseitslinie zurück.`, 'ok');
      // Pushover Try: Der Ball liegt am Fuß der Nr. 8, sie legt ihn im Malfeld ab
      const h8 = this.P('h8');
      if (h8.x >= TRY && !h8.off) { this.log('Pushover Try! Die Packung schiebt das Scrum über die Linie, die Nr. 8 legt ab.', 'ok'); return this.tryScored(h8, false); }
    } else {
      const back = Math.min(2, Math.max(0, r.tb - r.ta));
      if (back >= 1) this.shiftAll(-back, 'lin');
      this.log(back >= 1 ? `Die Gast-Packung hält dagegen und drückt das Scrum ${back} m zurück. Der Ball muss jetzt raus.` : 'Das Scrum steht. Der Schiedsrichter ruft „Use it“: Der Ball muss raus.', 'bad');
    }
    this.s.flags.bound = [...bound];
    this.s.flags.scrumOpen = true;
    this.s.flags.scrumPushes = r.win ? pushes + 1 : SCRUM_PUSH_MAX;
    this.log('Die Stürmer bleiben gebunden, bis die Nr. 9 den Ball spielt. Deine Entscheidung!');
  }

  /**
   * Die 9 spielt den Ball: Das Scrum öffnet sich (Law 19). Die Flanker (6, 7) beider Teams lösen sich sofort und sprinten zum Ball,
   * um am nächsten Ruck zu unterstützen bzw. den Ballträger zu stellen. Die übrigen Stürmer stehen erst auf und folgen langsamer.
   */
  openScrum(): void {
    const fl = [...this.bound].map(id => this.P(id)).filter(p => (p.n === 6 || p.n === 7) && !p.off);
    if (!fl.length) return;
    for (const p of fl) { this.bound.delete(p.id); this.breakaway.add(p.id); }
    for (const id of this.bound) if (this.P(id).n <= 8) this.scrumRest.add(id);
    const names = (t: TeamId) => fl.filter(p => p.team === t).map(p => `Nr. ${p.shirt ?? p.n}`).join(' und ');
    this.log(`Das Scrum öffnet sich: Die Flanker lösen sich sofort und sprinten zum Ball (Rot ${names('h') || '-'}, Weiß ${names('g') || '-'}). Die übrigen Stürmer folgen langsamer.`);
  }

  /** Stürmer aus dem geöffneten Scrum: stehen erst auf und folgen dem Ball mit halbem Tempo (bleiben in dieser Phase gebunden). */
  scrumFollow(team: TeamId, to: Vec, E: number, back: number): [PlayerState, Vec][] {
    return [...this.scrumRest].map(id => this.P(id)).filter(p => p.team === team && !p.off)
      .map(p => [p, inField(stepToward(p, { x: to.x + back * 3, y: to.y + (p.n % 2 ? -3 : 3) }, p.spd * E * SCRUM_REST_SPEED))] as [PlayerState, Vec]);
  }

  /**
   * Scrum (Law 19): Die einwerfende Mannschaft hat einen großen Vorteil. Ihre 9 gibt das Timing vor und wirft den Ball
   * gerade in den Tunnel, der Hakler steht mit der Schulter am Tunnel auf der eigenen Seite. Real gewinnt das
   * einwerfende Team rund 90 % seiner Scrums; nur eine klar stärkere Packung erobert den Ball.
   */
  scrumDuel(feed: TeamId, pack: (t: TeamId) => number): DuelResult {
    return this.duel({
      title: 'Scrum',
      a: { who: 'Heim-Packung', stat: (feed === 'h' ? 'Kraft+Gewicht+Einwurf (Timing, eigene Seite)' : 'Kraft+Gewicht') + (scrumTraitBonus(this.s.players, 'h') ? '+Gedrängespezialist' : ''), bonus: pack('h') + (feed === 'h' ? SCRUM_FEED_BONUS : 0) + scrumTraitBonus(this.s.players, 'h') },
      b: { team: 'g', who: 'Gast-Packung', stat: (feed === 'g' ? 'Kraft+Gewicht+Einwurf (Timing, eigene Seite)' : 'Kraft+Gewicht') + (scrumTraitBonus(this.s.players, 'g') ? '+Gedrängespezialist' : ''), bonus: pack('g') + (feed === 'g' ? SCRUM_FEED_BONUS : 0) + scrumTraitBonus(this.s.players, 'g') },
      tie: feed === 'h' ? 'a' : 'b', win: 'Heim gewinnt das Scrum!', lose: 'Gast gewinnt das Scrum!',
    });
  }

  /** Ruck (Law 15): Unterstützer im Umkreis von 5 m zählen, dazu Disziplin-Proben beider Teams. */
  ruck(c: PlayerState, extra = 0, hb = 0): void {
    this.addTime(STOP.ruck);
    this.s.flags.phaseNo = (this.s.flags.phaseNo ?? 1) + 1;
    // Law 18: Nach einem Tackling oder Ruck in der eigenen 22 (Hälfte) zählt der Raumgewinn wieder
    if (c.x <= MARK_LINE) this.s.flags.taken22 = false;
    if (c.x <= HALFWAY) this.s.flags.takenHalf = false;
    const [fh, fg] = this.ruckFouls(c);
    // Foul des Gasts am Heim-Ruck: Heim hat den Ball, das Spiel läuft mit Vorteil weiter
    if (fg && !fh) this.advHome(c, FOUL.hands('Gast', this.culprit('g', c)));
    if (fh && !fg) return this.penaltyAway(c.x, c.y, FOUL.ruckOffside('Heim', this.culprit('h', c, true)));
    // Pod-System: Pod-Partner sind eingespielt und zählen bis 9 m als Unterstützer
    const pod = podSystem(this.s).active ? this.podMates(c.id) : null;
    const sup = this.team('h').filter(p => p !== c && !p.off && p.x <= c.x + 1 && (dist(p, c) <= 5 || (!!pod?.includes(p.id) && dist(p, c) <= 9))).sort((a, b) => dist(a, c) - dist(b, c)).slice(0, 3);
    // Weitere Heim-Spieler, die es in 3 Sekunden zum Ruck schaffen (falls Weiß viele hineinschickt)
    const late = this.team('h').filter(p => p !== c && !p.off && !sup.includes(p) && p.x <= c.x + 1 && canSupport(p, c)).sort((a, b) => dist(a, c) - dist(b, c));
    const podHelp = !!pod && sup.some(p => pod.includes(p.id) && dist(p, c) > 5);
    if (podHelp) this.log('Pod-Unterstützung: Die Pod-Partner sind sofort am Ruck.', 'ok');
    // Gast: der Tackler liegt am Ruck; die KI wägt ab, wie viele Spieler sie zusätzlich hineinschickt
    // Nur wer den Ruck in 3 Sekunden erreicht, kann helfen (Law 15: von der eigenen Seite)
    const near = this.team('g').filter(p => !p.off && canSupport(p, c)).sort((a, b) => dist(a, c) - dist(b, c));
    const tk = near[0] && dist(near[0], c) <= 5 ? near[0] : null;
    // Kein Rot-Spieler kann den Ruck rechtzeitig erreichen (Law 14): Der Getackelte muss loslassen, der erste Weiß-Verteidiger hat freies Spiel
    const race = this.supportRace(c, tk);
    if (race.lost) {
      const taker = race.taker ?? near[0];
      this.bound = new Set([c.id]);
      this.ps(taker, 'turnovers');
      this.log(`Kein Rot-Spieler ist rechtzeitig zur Unterstützung da (erster Helfer nach ${race.tA} s, Weiß nach ${race.tD} s): Nr. ${c.shirt ?? c.n} muss den Ball am Boden loslassen, Gast Nr. ${taker.shirt ?? taker.n} ${taker.name} nimmt ihn auf.`, 'bad');
      this.explain('Tackling ohne Unterstützung (Law 14): Der getackelte Spieler muss den Ball sofort loslassen oder ablegen. Ist kein Mitspieler da, um einen Ruck zu bilden, darf der erste Gegner auf den Beinen den Ball von seiner Seite aufnehmen. Unterstützer sollten deshalb in der Nähe des Ballträgers bleiben.');
      return this.turnover(c.x, c.y, 'Ohne Unterstützung am Boden.');
    }
    // Ball nicht freigegeben (Law 14): Der Verteidiger war vor den Helfern über dem Ball
    if (this.holdingOn(c, race)) return this.penaltyAway(c.x, c.y, FOUL.holdOn('Heim', c, race.taker!));
    const want = c.x >= OPP_22 ? 2 : c.x >= HALFWAY ? (this.rnd() < 0.5 ? 1 : 2) : this.rnd() < 0.4 ? 0 : 1;
    // Zusätzliche Gast-Spieler dürfen nur von ihrer Seite (onside) in den Ruck
    const joiners = near.slice(1).filter(p => !p.off && p.x >= c.x - 1);
    const gk = tk ? Math.min(want + (sup.length <= 1 ? 1 : 0), 2, joiners.length) : 0;
    const gBound = tk ? [tk, ...joiners.slice(0, gk)] : [];
    if (gk) this.log(`${this.s.teamNames.g} schickt ${gk} Spieler zusätzlich in den Ruck.`);
    // Heim antwortet in den 3 Sekunden mit weiteren Unterstützern, um den Ball zu sichern (zusammen höchstens 4)
    const more = late.slice(0, Math.max(0, Math.min(4 - sup.length, Math.ceil(gBound.length / 2) + 1 - sup.length)));
    if (more.length) { this.log(`${this.s.teamNames.h} schickt Nr. ${more.map(p => p.n).join(', ')} nach, um den Ball zu sichern.`, 'ok'); sup.push(...more); }
    const bound = [c, ...sup, ...gBound].map(p => p.id);
    // Ruck-Tempo aus der Taktik: schnell ist riskanter, langsam sicherer (und kostet Zeit)
    const rs = this.s.tactics?.ruckSpeed, rsb = rs === 'fast' ? -RUCK_TEMPO : rs === 'slow' ? RUCK_TEMPO : 0;
    if (rs === 'slow') this.addTime(STOP.ruck / 2);
    // Wer zuerst am Ball ist, hat im Ruck die bessere Position
    const rb0 = raceBonus(race);
    if (rb0 >= 1.5) this.log(`Die Unterstützung von Rot ist schnell da (${race.tA} s, Weiß nach ${race.tD} s): Vorteil im Ruck +${rb0}.`, 'ok');
    else if (rb0 <= -0.6) this.log(`Weiß ist zuerst über dem Ball (${race.tD} s, Rot erst nach ${race.tA} s): Rot hat es im Ruck schwer (${rb0}).`, 'bad');
    const hs = Math.round((sup.length + hb + rsb + rb0) * 10) / 10;
    const jk = this.trait(tk ?? undefined, 'jackal');
    const gs = gBound.length + extra + jk.bonus;
    const r = this.duel({
      title: 'Ruck',
      a: { who: hb ? 'Heim-Unterstützer (+1 Ballpräsentation)' : 'Heim-Unterstützer', stat: 'Bonus', bonus: hs },
      b: { team: 'g', who: extra ? 'Gast-Verteidiger (+1 Gleichgewicht)' : 'Gast-Verteidiger', stat: 'Bonus' + jk.tags.map(t => `${t} Nr. ${tk!.shirt ?? tk!.n}`).join(''), bonus: gs },
      tie: 'a', win: 'Ball gesichert, neue Phase.', lose: 'Ballgewinn für Gast!',
    });
    if (r.win) { this.log(`Ruck gewonnen (${sup.length} Unterstützer). Heim baut neu auf.`, 'ok'); return this.reform(c.x, c.y, bound); }
    this.bound = new Set(bound);
    this.ps(nearest(this.team('g').filter(p => !p.off), c), 'turnovers');
    this.explain(`Ruck verloren (Law 15): Weiß war über dem Ball stärker (${gs} gegen ${hs}${sup.length <= 1 ? ', Rot hatte zu wenig Unterstützer am Ruck' : ''}) und hat den Ball erobert.`);
    return this.turnover(c.x, c.y, 'Ruck verloren.');
  }

  /** Bester Kicker eines Teams auf dem Feld (Kicken, Kicktechnik, Kraft). Er führt Standard-Kicks aus, außer nach einem Mark. */
  bestKicker(team: TeamId): PlayerState {
    return bestKickerOf(this.s, team);
  }

  /** Formation mit dem Kicker auf dem Platz der Nr. 10 (die 10 tauscht mit ihm). */
  kickerSlot(f: Formation, k: PlayerState): Formation {
    const slot = k.team + '10';
    if (k.id === slot || !f[slot] || !f[k.id]) return f;
    return { ...f, [slot]: f[k.id], [k.id]: f[slot] };
  }

  /** Freitritt für Heim nach einem Vergehen des Gasts (Law 20): Die 9 führt aus, Gast geht 10 m zurück. */
  freeKickHome(x: number, y: number, why: string): void {
    // Lief schon ein Penalty-Vorteil für Heim, gilt die härtere Sanktion: Penalty statt Free Kick (am günstigeren Ort)
    const a = this.s.flags.adv;
    if (a?.kind === 'pen') {
      this.log(`Weiteres Vergehen (${why}), aber der Penalty-Vorteil lief noch: Es gilt die härtere Sanktion, Penalty statt Free Kick (Law 8).`, 'ok');
      this.s.flags.adv = null;
      return a.x >= x ? this.penaltyHome(a.x, a.y, a.why) : this.penaltyHome(x, y, why);
    }
    this.addTime(STOP.fk);
    this.deadBall();
    this.s.flags.adv = null; this.s.flags.gadv = null;
    const k = this.bestKicker('h');
    this.anim(Math.max(400, (dist(k, { x, y }) / k.spd) * 600), [[k, inField({ x, y })]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.homeGains();
    this.banner('FREE KICK');
    this.log(`Free Kick für ${this.s.teamNames.h}. Grund: ${why}.`, 'ok');
    this.anim(1000, this.formationMoves(freeKickFormation(k, this.team('h')), k));
    this.setLanes();
    this.s.flags.fk = k.id;
    this.s.flags.penWhy = why;
  }

  /** Freitritt für Gast: die KI tippt schnell an und spielt weiter. */
  freeKickAway(x: number, y: number, why: string): void {
    const a = this.s.flags.gadv;
    if (a?.kind === 'pen') {
      this.log(`Weiteres Vergehen (${why}), aber der Penalty-Vorteil für Gast lief noch: Es gilt die härtere Sanktion, Penalty statt Free Kick (Law 8).`, 'bad');
      this.s.flags.gadv = null;
      return a.x <= x ? this.penaltyAway(a.x, a.y, a.why) : this.penaltyAway(x, y, why);
    }
    this.addTime(STOP.fk);
    this.deadBall();
    this.s.flags.adv = null; this.s.flags.gadv = null;
    this.banner('FREE KICK GAST');
    this.log(`Free Kick für ${this.s.teamNames.g}. Grund: ${why}.`, 'bad');
    this.s.flags.notice = { kind: 'fk', x, y, why };
  }

  /** Free Kick des Gasts nach der Bestätigung: schnell antippen und weiterspielen. */
  freeKickAwayGo(x: number, y: number): void {
    const k = this.P('g9').off ? nearest(this.team('g'), { x, y }) : this.P('g9');
    this.anim(400, [[k, inField({ x, y })]], { to: { x: x + 0.9, y: y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.newPossession = true;
    this.log(`${this.s.teamNames.g} tippt den Free Kick schnell an.`);
    return this.aiAttack({ x, y }, 0, true);
  }

  freeKickSetup(): void {
    const c = this.P(this.s.carrier);
    this.s.flags.mark = null;
    this.banner('FREE KICK');
    this.log(`Mark! Free Kick für Nr. ${c.shirt ?? c.n} ${c.name}. Neue Aufstellung: Der Gast geht 10 m zurück und deckt den Raum tief ab.`, 'ok');
    this.anim(1000, this.formationMoves(freeKickFormation(c, this.team('h')), c));
    this.setLanes();
    this.s.flags.fk = c.id;
    // Law 17: Den Free Kick nach einer Mark führt der Spieler aus, der den Ball gefangen hat
    this.s.flags.fkMark = true;
  }

  /**
   * Lineout (Law 18): Aufstellung bilden, dann auf die Entscheidung warten.
   * Eigener Einwurf: Heim wählt die Zahl der Spieler (4 oder 7) und danach das Ziel (vorne, Mitte, hinten).
   * Einwurf des Gasts: der Gast wählt Zahl und Ziel, Heim wählt, wo es hebt.
   */
  lineout(x: number, edgeY: number, thr: TeamId, why?: string, quick = false): void {
    this.s.flags.kickOff = null;
    // Ballverlust durch Kick ins Aus während des Vorteils: zurück zum Straftritt
    if (thr === 'g' && this.advBackHome('Der Ball ist im Aus, Einwurf Gast.')) return;
    if (thr === 'h' && this.advBackGuest('Der Ball ist im Aus, Einwurf Heim.')) return;
    this.deadBall();
    if (this.deadBallClock()) return;
    x = clamp(x, 15, 105);
    // Schneller Einwurf (Law 18): nach einem Kick ins Aus, solange keine Lineout gebildet ist und ein Spieler am Ball ist
    const qt = quick ? this.quickThrower(x, edgeY, thr) : null;
    if (qt) {
      if (thr === 'h') {
        this.s.flags.quickThrow = { x, edgeY, why, thrower: qt.id };
        this.log(`Der Ball ist im Aus. Nr. ${qt.shirt ?? qt.n} ${qt.name} ist am Ball: schneller Einwurf, bevor sich die Abwehr sortiert, oder Lineout bilden?`, 'ok');
        if (why) this.explain(why);
        return;
      }
      if (this.rnd() < QT_GUEST) return this.quickThrow(x, edgeY, 'g');
    }
    return this.lineoutStart(x, edgeY, thr, why);
  }

  /** Spieler, der den schnellen Einwurf ausführen kann: der nächste Mitspieler in Reichweite der Stelle, wo der Ball ins Aus ging */
  quickThrower(x: number, edgeY: number, thr: TeamId): PlayerState | null {
    const mates = this.team(thr).filter(p => !p.off);
    if (mates.length < 2) return null;
    const mark = { x, y: edgeY <= 0 ? 0 : H }, p = nearest(mates, mark);
    return dist(p, mark) <= QT_REACH ? p : null;
  }

  /**
   * Schneller Einwurf (Law 18): von der Stelle, wo der Ball ins Aus ging, oder dahinter (Richtung eigene Mallinie),
   * parallel zur Seitenlinie oder nach hinten, mindestens bis zur 5-m-Linie. Die Abwehr ist noch nicht formiert.
   * Misslingt der Wurf (zu kurz oder nach vorn), wirft der Gegner an der Stelle ein (Lineout statt Scrum).
   */
  quickThrow(x: number, edgeY: number, thr: TeamId): void {
    const opp: TeamId = thr === 'h' ? 'g' : 'h', e = edgeY <= 0 ? 0 : H, sd = edgeY <= 0 ? 1 : -1, back = thr === 'h' ? -1 : 1;
    const t = this.quickThrower(x, edgeY, thr) ?? nearest(this.team(thr).filter(p => !p.off), { x, y: e });
    const tx = clamp(x + back, 2, W - 2);
    const spot = { x: tx + back * 2, y: e + sd * QT_DEPTH };
    const r = nearest(this.team(thr).filter(p => !p.off && p !== t), spot);
    // Der Empfänger läuft zur Anspielstelle: mindestens 5 m im Feld und nicht vor der Einwurfstelle
    const go = Math.min(dist(r, spot), r.spd * 1.5), to = stepToward(r, spot, go);
    const at = { x: back < 0 ? Math.min(to.x, tx) : Math.max(to.x, tx), y: e + sd * Math.max(5.5, Math.abs(to.y - e)) };
    const ms = Math.max(600, (Math.max(dist(t, { x: tx, y: e }), dist(r, at)) / Math.max(t.spd, r.spd)) * 900);
    this.banner('SCHNELLER EINWURF');
    this.anim(Math.min(1600, ms), [[t, { x: tx, y: e }], [r, at]], { to: { x: tx, y: e - sd * 0.3 }, h: 0 });
    this.hold(t.id);
    this.s.carrier = t.id;
    const roll = this.d6(), tot = roll + t.pas + this.morale(thr), ok = roll === 6 || (roll !== 1 && tot >= QT_NEED);
    this.log(`Schneller Einwurf: ${thr === 'g' ? 'Gast ' : ''}Nr. ${t.shirt ?? t.n} ${t.name} wirft auf Nr. ${r.shirt ?? r.n} ${r.name} (W6 ${roll} + Passen ${t.pas} gegen ${QT_NEED}).`, thr === 'h' ? 'ok' : 'bad');
    this.explain('Schneller Einwurf (Law 18): Nach dem Aus darf das einwerfende Team sofort einwerfen, solange sich noch keine Lineout gebildet hat und nur der Einwerfer den Ball berührt hat. Geworfen wird an der Stelle, wo der Ball ins Aus ging, oder weiter hinten, parallel zur Seitenlinie oder nach hinten, und der Ball muss die 5-m-Linie erreichen. Die Abwehr steht dann noch nicht sortiert.');
    if (!ok) {
      this.anim(400, [], { to: inField({ x: tx + back * 1.5, y: e + sd * 3 }), h: 0.4 });
      this.log(`Der schnelle Einwurf ${roll <= 2 ? 'erreicht die 5-m-Linie nicht' : 'geht nach vorn'}: Einwurf für ${this.s.teamNames[opp]} (Law 18).`, thr === 'h' ? 'bad' : 'ok');
      return this.lineoutStart(x, edgeY, opp, 'Misslungener schneller Einwurf (Law 18): Erreicht der Ball die 5-m-Linie nicht oder geht er nach vorn, darf der Gegner wählen zwischen Lineout und Scrum an der Stelle. Hier nimmt er die Lineout.');
    }
    this.anim(Math.max(300, dist({ x: tx, y: e }, at) * 40), [], { to: { x: at.x + 0.9, y: at.y - 0.9 }, h: 0.3 }, 'lin');
    this.hold(r.id);
    this.s.carrier = r.id;
    this.setLanes();
    if (thr === 'h') {
      this.homeGains();
      this.log(`Nr. ${r.shirt ?? r.n} ${r.name} hat den Ball, die Abwehr von ${this.s.teamNames.g} ist noch nicht formiert. Deine Entscheidung!`, 'ok');
      return;
    }
    this.newPossession = true;
    return this.aiAttack(at, 0, true);
  }

  /** Lineout bilden (ohne schnellen Einwurf) und auf die Entscheidung warten */
  lineoutStart(x: number, edgeY: number, thr: TeamId, why?: string): void {
    this.addTime(STOP.lineout);
    this.banner('LINEOUT');
    this.log(`Lineout ${fieldPos(x)}, Einwurf ${this.s.teamNames[thr]}.`);
    if (why) this.explain(why);
    const count = thr === 'g' ? (this.rnd() < 0.7 ? 7 : 4) : 7;
    this.lineoutForm(x, edgeY, thr, count);
    if (thr === 'h') {
      this.s.flags.lineoutSet = { x, edgeY, thr, why };
      this.log('Wie viele Spieler stellst du in die Gasse? Danach wählst du das Ziel des Einwurfs.');
    } else {
      this.s.flags.lineoutSet = { x, edgeY, thr, count, why };
      this.log(`${this.s.teamNames.g} bildet eine ${lineoutLabel(count)} (${count} in der Gasse und der Hooker als Einwerfer). Wo hebst du, um den Einwurf zu kontern? Das ist ein Ratespiel: Hebst du genau dort, wo eingeworfen wird, bekommst du im Luftkampf +${LINEOUT_DEF_BONUS}.`);
    }
  }

  lineoutForm(x: number, edgeY: number, thr: TeamId, count: number): void {
    const f = lineoutFormation(x, edgeY, thr, this.s.players, count), thrower = this.P(thr + '2');
    this.anim(900, this.formationMoves(f), { to: { x: f[thrower.id].x + 0.9, y: f[thrower.id].y - 0.9 }, h: 0 });
    this.hold(thrower.id);
    this.s.carrier = thrower.id;
    this.setLanes();
  }

  /** Befehl zur offenen Lineout. */
  lineoutCommand(ls: LineoutSetup, cmd: { count?: number; target?: string }): void {
    if (ls.thr === 'h' && !ls.count) {
      // Schritt 1: Zahl der Spieler (Gruppen aus Fänger und zwei Liftern, dazu ein Schlussmann)
      this.lineoutForm(ls.x, ls.edgeY, 'h', cmd.count!);
      this.s.flags.lineoutSet = { ...ls, count: cmd.count };
      this.log(`Heim bildet eine ${lineoutLabel(cmd.count!)} (${cmd.count} in der Gasse und der Hooker als Einwerfer), der Gegner zieht gleich. Wohin wirfst du ein?`);
      return;
    }
    const count = ls.count!;
    const tg = lineoutTargets(this.s.players, ls.thr, count);
    let target: LineoutTarget, guess: LineoutTarget | 'none';
    if (ls.thr === 'h') {
      target = cmd.target as LineoutTarget;
      // Der Gegner rät, wo der Ball hinkommt: meist vorne, selten hinten
      const r = this.rnd();
      guess = r < 0.15 ? 'none' : tg.includes('middle') ? (r < 0.55 ? 'front' : r < 0.85 ? 'middle' : 'back') : (r < 0.7 ? 'front' : 'back');
    } else {
      guess = cmd.target as LineoutTarget | 'none';
      const r = this.rnd();
      target = tg.includes('middle') ? (r < 0.45 ? 'front' : r < 0.8 ? 'middle' : 'back') : (r < 0.75 ? 'front' : 'back');
      // Fehlen Spieler (Gelbe Karte), gibt es manche Gruppe nicht
      if (!tg.includes(target)) target = tg[0];
    }
    return this.throwIn(ls, count, target, guess);
  }

  /** Einwurf, Luftkampf an der Zielstelle (falls der Gegner dort hebt), danach Maul-Option oder Ballverlust. */
  throwIn(ls: LineoutSetup, count: number, target: LineoutTarget, guess: LineoutTarget | 'none'): void {
    const thr = ls.thr, opp: TeamId = thr === 'h' ? 'g' : 'h';
    const e = ls.edgeY <= 0 ? 0 : H, sd = ls.edgeY <= 0 ? 1 : -1;
    const ga = lineoutGroups(this.s.players, thr, count).find(g => g.target === target)!;
    const gd = lineoutGroups(this.s.players, opp, count).find(g => g.target === guess);
    const catcher = this.P(ga.catcher), hooker = this.P(thr + '2');
    this.log(`${this.s.teamNames[thr]} wirft ${TARGET_LABEL[target]} ein, ${this.s.teamNames[opp]} hebt ${guess === 'none' ? 'nicht' : TARGET_LABEL[guess]}.`);
    // Heben: der Fänger geht hoch (und der Gegner an der geratenen Stelle)
    const jy = catcher.y;
    const lift: [PlayerState, Vec][] = [[catcher, { x: catcher.x, y: jy }]];
    if (gd) { const d = this.P(gd.catcher); lift.push([d, { x: d.x, y: d.y }]); }
    this.anim(300, lift);
    const roll = this.d6(), pas = (hooker.off ? 0 : hooker.pas) + this.morale(thr);
    this.anim(600, [], { to: { x: ls.x, y: jy - 0.4 * sd }, h: ga.lifters.length ? 1.1 : 0.7 });
    const tr = throwResult(roll, pas, target);
    if (tr === 'crooked') {
      this.log(`Einwurf nicht gerade (W6 ${roll} + Passen ${pas} + 1 gegen ${THROW_NEED[target]}): Scrum für ${this.s.teamNames[opp]} (Law 18).`, thr === 'h' ? 'bad' : 'ok');
      return this.scrum(ls.x, e + sd * 15, opp, `Einwurf nicht gerade: Hooker Nr. ${hooker.shirt ?? hooker.n} ${hooker.name} wirft schief.`);
    }
    if (tr === 'miss') {
      // Gerade, aber zu kurz oder zu lang: Der Fänger kommt nicht ran, der Ball fällt in die Gasse und wird erkämpft
      this.log(`Der Einwurf von Nr. ${hooker.shirt ?? hooker.n} ist gerade, aber ${roll <= 2 ? 'zu kurz' : 'zu lang'} (W6 ${roll} + Passen ${pas} + 1 gegen ${THROW_NEED[target]}): Nr. ${catcher.shirt ?? catcher.n} erreicht den Ball nicht!`, thr === 'h' ? 'bad' : 'ok');
      return this.lineoutScramble(thr, { x: ls.x, y: jy + sd * (roll <= 2 ? -2 : 3) }, 4);
    }
    // Abstimmung der Gruppe (Fänger und Lifter): Ein guter Einwurf hilft nichts, wenn das Timing in der Gruppe nicht passt
    const sync = groupSync(this.s.players, ga, teamBonus(this.s.team?.[thr].sync) + this.morale(thr)), sr = this.d6();
    if (sr + sync < SYNC_NEED) {
      this.log(`Abstimmung in der Gruppe passt nicht (W6 ${sr} + Abstimmung ${sync} gegen ${SYNC_NEED}): ${ga.lifters.length ? `Nr. ${catcher.shirt ?? catcher.n} wird ${sr <= 2 ? 'zu früh' : 'zu spät'} gehoben` : `Nr. ${catcher.shirt ?? catcher.n} springt ${sr <= 2 ? 'zu früh' : 'zu spät'}`} und bekommt den Ball nicht sauber.`, thr === 'h' ? 'bad' : 'ok');
      this.explain('Abstimmung in der Gasse: Fänger und Lifter müssen genau im Moment des Einwurfs gemeinsam hochgehen. Das hängt vom Fangen des Fängers und von der Kraft der Lifter ab (zwei Lifter sind sicherer als einer) und von der trainierten Lineout-Abstimmung des Teams, nicht vom Hooker. Klappt es nicht, fällt der Ball frei in die Gasse.');
      // Hebt der Gegner an derselben Stelle, ist er näher am freien Ball
      return this.lineoutScramble(thr, { x: ls.x, y: jy + sd * 0.5 }, gd && guess === target ? 5 : 4);
    }
    let win = true;
    if (gd && guess === target) {
      const c = lineoutContest(this.s.players, thr, count, target)!;
      const d = this.P(gd.catcher);
      const r = this.duel({
        title: 'Lineout', pa: catcher, pb: d,
        a: { team: thr, who: `${this.s.teamNames[thr]}: Fänger Nr. ${catcher.shirt ?? catcher.n} (${catcher.ht} cm)${ga.lifters.length ? ', gehoben' : ''}`, stat: 'Fangen+Größe+Heben+Timing', bonus: c.atk },
        b: { team: opp, who: `${this.s.teamNames[opp]}: Nr. ${d.shirt ?? d.n} (${d.ht} cm) kontert`, stat: `Fangen+Größe+Heben +${LINEOUT_DEF_BONUS} richtig geraten`, bonus: c.def },
        tie: 'a', win: 'Ball gefangen!', lose: 'Der Gegner klaut den Einwurf!',
      });
      win = r.win;
    } else this.log(`Nr. ${catcher.shirt ?? catcher.n} ${catcher.name} fängt ungestört.`);
    const homeWon = (thr === 'h') === win;
    if (homeWon) {
      const c = win ? catcher : this.P(gd!.catcher);
      this.hold(c.id);
      this.s.carrier = c.id;
      this.homeGains();
      this.s.flags.maulOpt = { jumper: c.id, drives: 0, pack: [], def: [] };
      this.log(`${thr === 'h' ? 'Heim sichert die eigene Lineout' : 'Heim klaut die gegnerische Lineout'}: Nr. ${c.shirt ?? c.n} hat den Ball. Maul bilden oder schnell zur Nr. 9?`, 'ok');
      return;
    }
    const jg = win ? catcher : this.P(gd!.catcher);
    // Driving Maul (Law 16): in Reichweite der Heim-Mallinie bindet der Gast gern seine Packung um den Springer
    if (ls.x <= 45 && !this.s.flags.adv && this.rnd() < 0.55) return this.aiMaul(jg, thr === 'h');
    const w9 = this.P('g9');
    this.anim(400, [], { to: { x: w9.x + 0.9, y: w9.y - 0.9 }, h: 0.2 });
    this.hold(w9.id);
    return this.turnover(w9.x, w9.y, thr === 'g' ? 'Gast gewinnt die eigene Lineout.' : 'Gast klaut die Heim-Lineout!', thr === 'h');
  }

  /** Freier Ball in der Gasse (Wurf verfehlt oder Abstimmung misslungen): Gerangel, ab W6 own sichert das einwerfende Team. */
  lineoutScramble(thr: TeamId, spot: Vec, ownNeed: number): void {
    const opp: TeamId = thr === 'h' ? 'g' : 'h';
    this.anim(350, [], { to: spot, h: 0 });
    const scramble = this.d6(), own = scramble >= ownNeed;
    const team: TeamId = own ? thr : opp;
    const fw = this.team(team).filter(p => !p.off && p.n <= 8);
    const p = fw.length ? nearest(fw, spot) : nearest(this.team(team).filter(q => !q.off), spot);
    this.anim(350, [[p, inField(spot)]], { to: { x: spot.x + 0.6, y: spot.y }, h: 0 });
    this.log(`Gerangel um den freien Ball (W6 ${scramble}, einwerfendes Team braucht ${ownNeed}): ${team === 'h' ? 'Rot' : 'Weiß'} Nr. ${p.shirt ?? p.n} ${p.name} sichert ihn${own ? '' : ', Ballverlust für das einwerfende Team'}.`, team === 'h' ? 'ok' : 'bad');
    if (team === 'h') {
      this.hold(p.id);
      this.s.carrier = p.id;
      this.homeGains();
      this.setLanes();
      this.log(`Kein Maul möglich, der Ball ist frei gespielt. Deine Entscheidung!`);
      return;
    }
    this.hold(p.id);
    this.s.carrier = p.id;
    return this.turnover(p.x, p.y, thr === 'g' ? 'Gast sichert den verunglückten Einwurf.' : 'Gast schnappt sich den verunglückten Einwurf!', thr === 'h');
  }

  /** Eigener Maul nach gewonnener Gasse (Law 16): ein Schub, danach weiter schieben oder Ball raus. */
  homeMaul(mo: MaulState): void {
    this.addTime(STOP.maul);
    const j = this.P(mo.jumper);
    let pack = mo.pack.map(id => this.P(id)).filter(p => !p.off), def = mo.def.map(id => this.P(id)).filter(p => !p.off);
    if (!mo.drives) {
      this.banner('MAUL');
      pack = this.team('h').filter(p => p.n <= 8 && !p.off && p !== j && dist(p, j) <= 16).sort((a, b) => dist(a, j) - dist(b, j)).slice(0, 7);
      const cand = this.team('g').filter(p => p.n <= 8 && !p.off && dist(p, j) <= 16).sort((a, b) => dist(a, j) - dist(b, j));
      // Der Gegner wägt ab: nahe der eigenen Mallinie bindet er alle, sonst einen Teil
      const want = j.x >= OPP_22 ? 6 : j.x >= HALFWAY ? 4 + Math.floor(this.rnd() * 2) : 2 + Math.floor(this.rnd() * 3);
      def = cand.slice(0, Math.min(Math.max(2, want), cand.length, pack.length + 1));
      const s = j.y < 35 ? 1 : -1;
      this.anim(600, [
        ...pack.map((p, i) => [p, inField({ x: j.x - 1 - (i % 3) * 0.9, y: j.y + s * (Math.floor(i / 3) - 0.8) * 1.2 })] as [PlayerState, Vec]),
        ...def.map((p, i) => [p, inField({ x: j.x + 1 + (i % 3) * 0.9, y: j.y + s * (Math.floor(i / 3) - 0.8) * 1.2 })] as [PlayerState, Vec]),
      ]);
      this.log(`Heim bildet einen Maul um Nr. ${j.shirt ?? j.n} mit ${pack.length} Stürmern, ${this.s.teamNames.g} bindet ${def.length}.`);
    }
    const kg = (ps: PlayerState[]) => ps.reduce((a, p) => a + p.wt, 0);
    const drive = Math.min(4, pack.length - 2) + 2 + weightEdge(kg([j, ...pack]), kg(def)) - mo.drives;
    const stop = def.length;
    const r = this.duel({
      title: `Maul, ${mo.drives + 1}. Schub`,
      a: { who: `Heim: ${pack.length + 1} im Maul`, stat: 'Packung+Gewicht', bonus: drive },
      b: { team: 'g', who: `${this.s.teamNames.g}: ${def.length} binden`, stat: 'Stürmer', bonus: stop },
      tie: 'a', win: 'Der Maul rollt!', lose: 'Der Maul steht!',
    });
    if (!r.win) {
      // Law 16: Kommt der Maul zum Stehen, ruft der Schiedsrichter „Use it“. Meist bekommt die 9 den Ball noch heraus
      // und es geht weiter (Play on). Nur wenn der Ball festgehalten wird, gibt es Scrum für die Verteidiger.
      if (this.rnd() < maulOutChance(def.length, r.tb - r.ta)) {
        this.log('Maul gestoppt: Der Rot-Maul steht, der Schiedsrichter ruft „Use it“. Der Ball kommt noch heraus, Play on (Law 16).', 'ok');
        return this.maulOut({ jumper: j.id, drives: Math.max(1, mo.drives), pack: pack.map(p => p.id), def: def.map(p => p.id) });
      }
      return this.scrum(j.x, j.y, 'g', 'Maul gestoppt: Der Rot-Maul steht und der Ball kommt nicht heraus.');
    }
    const gain = (r.ta - r.tb) * 2 + 1, to = Math.min(TRY + 1, j.x + gain);
    // Der ganze Maul rollt; die übrigen Angreifer rücken nach, die Verteidiger weichen mit der Abseitslinie zurück
    this.shiftAll(to - j.x, 'lin');
    this.hold(j.id);
    if (j.x >= TRY) return this.tryScored(j, false);
    const next: MaulState = { jumper: j.id, drives: mo.drives + 1, pack: pack.map(p => p.id), def: def.map(p => p.id) };
    this.log(`Der Maul schiebt ${Math.round(gain)} m.`, 'ok');
    if (next.drives >= 3) { this.log('Der Schiedsrichter ruft „Use it“: Der Ball muss raus (Law 16).'); return this.maulOut(next); }
    this.s.flags.maulOpt = next;
    this.s.carrier = j.id;
    this.log('Weiter schieben oder Ball raus zur Nr. 9?');
  }

  /**
   * Ausbruch aus dem Maul (Law 16): Der Ball wird nach hinten durchgereicht, der letzte Spieler bricht wie die 8 im Scrum
   * links oder rechts aus, ein zweiter hinten gebundener Spieler löst sich mit ihm. Alle übrigen im Maul fehlen in der Phase.
   */
  maulBreak(mo: MaulState, bp: { carrier: string; partner: string }, option: 'pass' | 'dummy', dir?: -1 | 1): void {
    const j = this.P(mo.jumper), c = this.P(bp.carrier), m = this.P(bp.partner);
    this.addTime(4);
    const spot = inField({ x: j.x - 2.2, y: j.y });
    // Ball durch die Hände nach hinten zum letzten Mann
    this.anim(450, [[c, spot], [m, inField({ x: spot.x + 0.2, y: spot.y + (j.y < 35 ? 1 : -1) * 0.9 })]], { to: spot, h: 0.6 });
    this.hold(c.id);
    this.s.carrier = c.id;
    this.s.flags.maulOpt = null;
    this.s.flags.bound = [j.id, ...mo.pack, ...mo.def].filter(id => id !== c.id && id !== m.id);
    this.bound = new Set(this.s.flags.bound);
    this.setLanes();
    this.log(`Der Ball wandert im Maul nach hinten zu Nr. ${c.shirt ?? c.n} ${c.name}.`);
    return this.eightBreakPlay(m, c, option, dir, true);
  }

  /** Ball aus Gasse oder Maul zur 9. Im Maul gebundene Spieler fehlen in der nächsten Phase. */
  maulOut(mo: MaulState): void {
    const j = this.P(mo.jumper), n9 = this.halfback('h', j, new Set([j.id, ...mo.pack]));
    const depth = mo.drives ? 2.8 : 1.5;
    const spot = inField({ x: j.x - depth - 1, y: j.y + (j.y < 35 ? 1.5 : -1.5) });
    this.anim(Math.max(400, (dist(n9, spot) / n9.spd) * 1000), [[n9, spot]], { to: { x: j.x - depth, y: j.y }, h: mo.drives ? 0 : 0.4 });
    this.hold(n9.id);
    this.s.carrier = n9.id;
    this.setLanes();
    if (mo.drives) {
      this.s.flags.bound = [j.id, ...mo.pack, ...mo.def];
      this.log(`Nr. 9 ${n9.name} nimmt den Ball hinten am Maul auf. Die Spieler im Maul fehlen in dieser Phase. Deine Entscheidung!`, 'ok');
    } else this.log(`Nr. ${j.shirt ?? j.n} spielt den Ball schnell zur Nr. 9 ${n9.name}. Deine Entscheidung!`, 'ok');
  }

  /* ---------- Laufen, Abwehr, Kontakt ---------- */

  /**
   * Mann-gegen-Mann: Jeder Verteidiger der Linie übernimmt einen Angreifer (die ballnächsten zuerst),
   * zugeordnet in der Reihenfolge quer übers Feld, damit niemand durch die eigene Linie läuft.
   * Mehr Angreifer als Verteidiger: Die äußersten bleiben frei (Überzahl, die sich der Angriff erarbeitet hat).
   */
  manMatch(defs: PlayerState[], atk: { id: string; x: number; y: number }[], ball: Vec): Map<string, { id: string; x: number; y: number }> {
    const out = new Map<string, { id: string; x: number; y: number }>();
    if (!defs.length || !atk.length) return out;
    const picked = [...atk].sort((a, b) => Math.abs(a.y - ball.y) - Math.abs(b.y - ball.y)).slice(0, defs.length).sort((a, b) => a.y - b.y);
    // Bei mehr Verteidigern: die Verteidiger, die quer am nächsten an den Angreifern stehen
    let ds = [...defs].sort((a, b) => a.y - b.y);
    while (ds.length > picked.length) {
      const lo = Math.abs(ds[0].y - picked[0].y), hi = Math.abs(ds[ds.length - 1].y - picked[picked.length - 1].y);
      ds = lo > hi ? ds.slice(1) : ds.slice(0, -1);
    }
    ds.forEach((d, i) => out.set(d.id, picked[i]));
    return out;
  }

  /** Zweiter Abdecker hinten: der Flügel, der am tiefsten (mindestens 8 m) hinter dem Ball steht, sonst niemand */
  coverWing(dt: TeamId, ball: Vec, tackler: PlayerState | null, chasers: PlayerState[]): PlayerState | null {
    const dir = dt === 'g' ? 1 : -1;
    const ws = this.team(dt).filter(g => (g.n === 11 || g.n === 14) && !g.off && !this.bound.has(g.id) && g !== tackler && !chasers.includes(g) && (g.x - ball.x) * dir >= 8);
    return ws.sort((a, b) => (b.x - a.x) * dir)[0] ?? null;
  }

  /** Angreifer, die ein Verteidiger decken muss: nicht gebunden, auf dem Feld, nicht weit hinter dem Ball (Schlussmann tief) */
  markTargets(at: TeamId, ball: Vec, pos?: Map<string, Vec>): { id: string; x: number; y: number }[] {
    const back = at === 'h' ? -1 : 1;
    return this.team(at).filter(p => !this.bound.has(p.id)).map(p => ({ id: p.id, ...(pos?.get(p.id) ?? { x: p.x, y: p.y }) }))
      .filter(p => (p.x - ball.x) * back < 18);
  }

  /**
   * Abwehr nach echter Laufzeit: Ein Verteidiger stellt den Ballträger nur, wenn er einen Punkt
   * des Laufwegs (mit Reaktionszeit) früher erreicht als der Ballträger. 1 Phase = 1 Zeiteinheit.
   */
  defend(s: Vec, e: Vec, cspd: number, skip?: (g: PlayerState) => boolean, dt: TeamId = 'g') {
    const len = dist(s, e), T = len > 0.01 ? Math.min(1, len / cspd) : 0;
    // dir: Richtung, in der die Verteidiger ihre eigene Mallinie haben (Gast rechts, Heim links)
    const dir = dt === 'g' ? 1 : -1;
    let tk: { def: PlayerState; tc: number; pt: Vec } | null = null;
    // Abseits nach einem Kick (Law 10): Wer vor dem Kicker stand, darf nicht tackeln, bis er wieder onside ist
    this.kickOnside();
    const koff = (g: PlayerState) => this.kickOffside(g);
    for (const g of this.team(dt)) {
      if ((skip && skip(g)) || this.bound.has(g.id) || koff(g)) continue;
      let hit: { def: PlayerState; tc: number; pt: Vec } | null = null;
      for (let i = 0; i <= 24 && !hit; i++) {
        const f = i / 24, pt = { x: s.x + (e.x - s.x) * f, y: s.y + (e.y - s.y) * f }, tc = T * f;
        const need = REACT + (this.drawn.has(g.id) ? DRAWN_DELAY : 0) + Math.max(0, dist(g, pt) - ARM) / g.spd;
        if (need <= tc) hit = { def: g, tc, pt };
      }
      // Nach seinem Lauf steht der Ballträger am Ziel bis zum Ende der Phase
      if (!hit) {
        const need = REACT + Math.max(0, dist(g, e) - ARM) / g.spd;
        if (need <= 1) hit = { def: g, tc: Math.max(need, T), pt: { x: e.x, y: e.y } };
      }
      if (hit && (!tk || hit.tc < tk.tc)) tk = hit;
    }
    const E = tk ? Math.max(0.2, tk.tc) : 1, stop = tk ? tk.pt : e, plans = new Map<string, Vec>();
    const near2 = this.team(dt).filter(g => (!tk || g !== tk.def) && !this.bound.has(g.id) && !koff(g)).sort((a, b) => dist(a, stop) - dist(b, stop)).slice(0, 2);
    // Flanker aus dem geöffneten Scrum jagen immer den Ball
    const chasers = [...new Set([...near2, ...this.team(dt).filter(g => this.breakaway.has(g.id) && (!tk || g !== tk.def) && !koff(g))])];
    const follow = new Map(this.scrumFollow(dt, stop, E, dir).map(([p, v]) => [p.id, v]));
    // Übrige Linie: Mann-gegen-Mann gegen die Angreifer (außer Ballträger, den Tackler und Jäger übernehmen)
    const at: TeamId = dt === 'g' ? 'h' : 'g', carrierId = this.s.ball.held;
    // Hinteres Feld: Schlussmann und ein Flügel, der schon tief steht, bleiben als Abdecker hinten (Kicks, Durchbrüche)
    const cover = this.coverWing(dt, e, tk?.def ?? null, chasers);
    // Die 9 deckt keinen Mann: sie steht als Wächter direkt hinter dem Ball (onside), um bei Rucks und Turnovers sofort zu spielen
    const guard = this.team(dt).find(g => g.n === 9 && g !== cover && !this.bound.has(g.id) && !koff(g) && !this.drawn.has(g.id) && (!tk || g !== tk.def) && !chasers.includes(g)) ?? null;
    const line = this.team(dt).filter(g => g.n !== 15 && g !== cover && g !== guard && !this.bound.has(g.id) && !koff(g) && !this.drawn.has(g.id) && (!tk || g !== tk.def) && !chasers.includes(g));
    const marks = this.manMatch(line, this.markTargets(at, e).filter(a => a.id !== carrierId), e);
    for (const g of this.team(dt)) {
      let t: Vec;
      if (this.bound.has(g.id)) { plans.set(g.id, follow.get(g.id) ?? { x: g.x, y: g.y }); continue; }
      // Abseits nach einem Kick (Law 10.4): Wer weiter als 10 m vom Fänger weg ist, bleibt stehen, bis er wieder onside ist; im 10-m-Kreis geht er heraus
      if (koff(g)) { const d = dist(g, s) || 1; plans.set(g.id, d >= 10 ? { x: g.x, y: g.y } : inField(stepToward(g, { x: s.x + ((g.x - s.x) / d) * 10.5, y: s.y + ((g.y - s.y) / d) * 10.5 }, g.spd * E * 0.9))); continue; }
      const dr = this.drawn.get(g.id);
      if (dr && (!tk || g !== tk.def) && !chasers.includes(g)) { plans.set(g.id, inField(stepToward(g, dr, g.spd * E))); continue; }
      if (tk && g === tk.def) { const d = dist(g, stop) || 1; t = { x: stop.x + ((g.x - stop.x) / d) * ARM, y: stop.y + ((g.y - stop.y) / d) * ARM }; }
      else if (chasers.includes(g)) { const d = dist(g, stop); t = d > 2.5 ? stepToward(g, stop, Math.min(g.spd * E, d - 2.5)) : { x: g.x, y: g.y }; }
      else if (g === guard) t = stepToward(g, { x: clamp(stop.x + 2.5 * dir, OWN_TRY, TRY), y: clamp(stop.y + (35 - stop.y > 0 ? 1.5 : -1.5), 3, 67) }, (g.spd + 1) * E);
      else if (g.n === 15) {
        // Schlussmann: Er bleibt als letzter Mann im Rückraum (Durchbrüche, Kicks). Ist die Linie durchbrochen (kein Mitspieler
        // mehr zwischen Ball und Mallinie) oder kommt der Läufer auf 12 m heran, rückt er auf und tackelt, statt im Malfeld zu warten
        const ahead = this.team(dt).some(o => o !== g && !this.bound.has(o.id) && !koff(o) && (o.x - e.x) * dir > 1);
        const depth = (g.x - e.x) * dir;
        if (!ahead || depth < 12) t = stepToward(g, e, g.spd * E);
        else t = stepToward(g, { x: clamp(e.x + 20 * dir, OWN_TRY + 2, TRY - 2), y: (35 + e.y) / 2 }, g.spd * E);
      }
      else if (g === cover) t = stepToward(g, { x: clamp(e.x + COVER_DEPTH * dir, OWN_TRY, TRY), y: clamp(g.y * 0.7 + e.y * 0.3, 6, 64) }, g.spd * E);
      else {
        const m = marks.get(g.id);
        // Gegenüber bleiben: vor dem eigenen Mann, nicht hinter der Linie des Ballträgers
        t = m ? stepToward(g, { x: clamp(dir > 0 ? Math.max(m.x, e.x) + 2.5 : Math.min(m.x, e.x) - 2.5, OWN_TRY, TRY), y: m.y }, g.spd * E)
          : stepToward(g, { x: clamp(e.x + 6 * dir, OWN_TRY, TRY), y: g.lane * 0.7 + e.y * 0.3 }, g.spd * E);
      }
      plans.set(g.id, inField(t));
    }
    return { plans, tk, E, stop };
  }

  /** Bewegungen der eigenen Spieler für den Zeitanteil E der Phase; Stürmer ohne Befehl unterstützen. */
  homeMoves(ord: Map<string, Order>, c: PlayerState, to: Vec, E: number): [PlayerState, Vec][] {
    const mv: [PlayerState, Vec][] = [];
    for (const [id, o] of ord) {
      const p = this.P(id);
      if (o.type === 'run' && p !== c && !p.off && !this.bound.has(p.id)) mv.push([p, inField(stepToward(p, o, p.spd * E))]);
    }
    // Spieler ohne Befehl laufen automatisch in taktisch kluge Positionen:
    // die drei nächsten Stürmer (und Pod-Partner, schneller) unterstützen den Ballträger,
    // die übrigen Stürmer formieren sich hinter dem Ball für die nächste Phase,
    // die Backs halten Tiefe und Breite hinter dem Ball (immer onside), der Fullback sichert tief.
    const pod = podSystem(this.s).active ? this.podMates(c.id) : null;
    const free = this.team('h').filter(p => p !== c && !p.off && !ord.has(p.id) && !this.bound.has(p.id));
    const fwd = free.filter(p => p.n <= 8).sort((a, b) => dist(a, to) - dist(b, to));
    const support = new Set([...fwd.slice(0, 3), ...fwd.filter(p => pod?.includes(p.id) || this.breakaway.has(p.id))].map(p => p.id));
    const open = to.y < 35 ? 1 : -1;
    for (const p of free) {
      let t: Vec, spd = p.spd;
      if (support.has(p.id)) {
        if (dist(p, to) <= 3) continue;
        t = { x: to.x - 2.5, y: to.y + (p.n % 2 ? -2.5 : 2.5) };
        if (pod?.includes(p.id)) spd += 2;
        // Flanker aus dem Scrum: so schnell wie möglich zum Ball
        if (this.breakaway.has(p.id)) spd += 1;
      } else if (p.n <= 8) {
        t = { x: to.x - 6, y: clamp(p.lane * 0.5 + (to.y + open * 8) * 0.5, 4, 66) };
      } else if (p.n === 9) {
        // Die 9 bleibt immer direkt am Ball: schnell am nächsten Ruck und bei Turnovers sofort zur Stelle
        t = { x: to.x - 2, y: to.y };
        spd += 1;
      } else if (p.n === 15) {
        t = { x: to.x - 18, y: clamp((35 + to.y) / 2, 8, 62) };
      } else {
        // Diagonale Staffelung: je weiter außen, desto tiefer (Raum zum Anlaufen)
        const ty = clamp(p.lane * 0.85 + to.y * 0.15, 3, 67);
        const depth = clamp(4 + Math.abs(ty - to.y) * 0.35, 5, 15);
        t = { x: Math.min(to.x - depth, p.x + p.spd), y: ty };
      }
      // Im Angriff läuft man nach vorn: für die Staffelung höchstens 1 m zurückweichen, wenn man schon hinter dem Ball ist
      if (p.x <= to.x - 1 && p.n !== 9) t = { x: Math.max(t.x, p.x - MAX_DROP), y: t.y };
      // Hinter dem Ball bleiben (onside), nicht über das Ziel hinauslaufen
      t = { x: Math.min(t.x, to.x - 1), y: t.y };
      mv.push([p, inField(stepToward(p, t, spd * E))]);
    }
    mv.push(...this.scrumFollow('h', to, E, -1).filter(([p]) => !ord.has(p.id)));
    return mv;
  }

  /**
   * Angriff in Bewegung: Während der Pass fliegt, laufen Passgeber, Empfänger und die freien Mitspieler
   * Richtung gegnerisches Malfeld (bis 4 m, höchstens bis 2,5 m vor einen Gegner). Niemand läuft dabei vor den Ball,
   * niemand weicht zurück. Der Pass bleibt relativ zum Passgeber seitlich oder nach hinten (Law 11).
   */
  passRun(from: PlayerState, r: PlayerState, at: Vec, ms: number, skip: ReadonlySet<string> = new Set()): { moves: [PlayerState, Vec][]; at: Vec } {
    const t = from.team, dir = t === 'h' ? 1 : -1;
    const opp = this.team(t === 'h' ? 'g' : 'h').filter(p => !p.off);
    const room = (q: Vec) => opp.reduce((m, g) => { const ahead = (g.x - q.x) * dir; return ahead > -1 && Math.abs(g.y - q.y) < 4 ? Math.min(m, Math.max(0, ahead - 2.5)) : m; }, 99);
    const sec = ms / 1000, step = (p: PlayerState, q: Vec) => Math.max(0, Math.min(p.spd * sec * 0.55, PASS_RUN_MAX, room(q)));
    const adv = step(r, at);
    const nat = inField({ x: at.x + dir * adv, y: at.y });
    const moves: [PlayerState, Vec][] = [[r, nat]];
    const fa = Math.min(adv, step(from, from));
    if (!this.bound.has(from.id)) moves.push([from, inField({ x: from.x + dir * fa, y: from.y })]);
    for (const p of this.team(t)) {
      if (p === from || p === r || p.off || this.bound.has(p.id) || skip.has(p.id)) continue;
      // Wer vor dem Ball steht, wartet; alle anderen laufen mit, bleiben aber hinter dem Ball
      const behind = (nat.x - p.x) * dir;
      if (behind < 1) continue;
      const a = Math.min(step(p, p), behind - 1);
      if (a > 0.2) moves.push([p, inField({ x: p.x + dir * a, y: p.y })]);
    }
    return { moves, at: nat };
  }

  /** Vorpass (Law 11): Der Pass geht versehentlich nach vorn. Dann Scrum für den Gegner am Ort des Passes. */
  forwardPass(from: PlayerState, to: PlayerState, at: Vec, inRun: boolean): boolean {
    const risk = forwardPassRisk(from, at, from.team, inRun);
    if (!risk || this.rnd() >= risk) return false;
    const opp: TeamId = from.team === 'h' ? 'g' : 'h', fx = from.team === 'h' ? 1 : -1;
    this.anim(Math.max(300, 250 + dist(from, at) * 22), [], { to: inField({ x: at.x + fx * 1.2, y: at.y }), h: 0.12 }, 'lin');
    this.banner(from.team === 'h' ? 'VORPASS' : 'VORPASS GAST');
    this.log(`Vorpass! ${from.team === 'g' ? 'Gast ' : ''}Nr. ${from.shirt ?? from.n} spielt den Ball ${inRun ? 'in den Lauf von' : 'auf'} Nr. ${to.shirt ?? to.n} nach vorn (Risiko ${Math.round(risk * 100)} %).`, from.team === 'h' ? 'bad' : 'ok');
    if (from.team === 'h' ? this.advBackHome('Vorpass.') : this.advBackGuest('Vorpass.')) return true;
    this.scrum(from.x, from.y, opp, `Vorpass von ${from.team === 'g' ? 'Gast ' : ''}Nr. ${from.shirt ?? from.n} ${from.name} auf Nr. ${to.shirt ?? to.n}.`);
    return true;
  }

  resolve(ord: Map<string, Order>, ct: { carrier: string; def: string } | null): void {
    let c = this.P(this.s.carrier);
    const first = c;
    this.drawDefenders(ord, c);
    const co = ord.get(c.id);
    if (co?.type === 'kick') return this.doKick(c, co);
    if (ct && ct.carrier === c.id && co?.type !== 'pass') {
      return this.contact(c, this.P(ct.def), co?.type === 'contact' ? co : { player: c.id, type: 'contact', how: 'power' }, ord, false);
    }
    // Pass-Kette (z. B. 9 → 10 → 12): Ein Empfänger mit eigenem Passbefehl fängt im Stand und spielt direkt weiter
    const recvIds = new Set([...ord.values()].flatMap(o => o.type === 'pass' ? [o.to] : []));
    const ordStill = new Map([...ord].filter(([id]) => !recvIds.has(id)));
    let pc = co, chain = 0;
    while (pc?.type === 'pass' && chain < MAX_CHAIN) {
      chain++;
      const r = this.P(pc.to), ro0 = ord.get(r.id), inRun = !!ro0 && (ro0.type === 'run' || ro0.type === 'step');
      const cp = inRun && ro0 && 'x' in ro0 ? catchPoint(c, r, ro0) : { x: r.x, y: r.y };
      const dd = dist(c, cp), near = this.team('g').some(g => dist(g, cp) < 6) || (!!ct && chain === 1);
      // Folgepass der Kette: im Stand gefangen, der Ball ist leichter zu kontrollieren
      const stand = chain > 1 ? STAND_BONUS : 0;
      if (this.forwardPass(c, r, cp, inRun)) return;
      const res = this.duel({
        title: chain > 1 ? `${chain}. Pass der Kette` : inRun ? 'Pass in den Lauf' : 'Pass', pa: c, pb: r,
        a: { who: `Nr. ${c.shirt ?? c.n} → Nr. ${r.shirt ?? r.n}`, stat: 'Grundsicherheit+Passen+Ballsich.' + (stand ? '+im Stand' : '') + (shortPassBonus(dd) ? '+kurz' : '') + (this.deepEdge(r) ? '+tief' : ''), bonus: PASS_BASE + c.pas + r.bsi + stand + shortPassBonus(dd) + this.deepEdge(r) },
        b: { who: near ? 'Gegnerdruck' : 'Passschwierigkeit', stat: (inRun ? 'Distanz/Druck/Lauf' : 'Distanz/Druck') + (passSideMalus(c, c.team, c, cp) ? '+schwache Hand' : ''), bonus: passDifficulty(dd) + (near ? 1 : 0) + (inRun ? 1 : 0) + passSideMalus(c, c.team, c, cp) },
        tie: 'a', win: 'Pass kommt an!', lose: 'Fallen gelassen: Knock-on!',
      });
      if (inRun) this.anim(300 + dd * 22, [[r, cp]], { to: { x: cp.x + 0.9, y: cp.y - 0.9 }, h: 0.12 }, 'lin');
      else {
        // Auch der Pass „im Stand“ wird im Vorwärtslaufen gespielt: Die ganze Linie läuft mit (Spieler mit eigenem Befehl ausgenommen)
        const pr = this.passRun(c, r, cp, 300 + dd * 22, new Set(ord.keys()));
        this.anim(300 + dd * 22, pr.moves, { to: { x: pr.at.x + 0.9, y: pr.at.y - 0.9 }, h: 0.12 }, 'lin');
      }
      if (!res.win) { this.log(`Pass von Nr. ${c.shirt ?? c.n} auf Nr. ${r.shirt ?? r.n} misslingt.`, 'bad'); return this.scrum(r.x, r.y, 'g', `Knock-on: Nr. ${r.shirt ?? r.n} ${r.name} lässt den Pass von Nr. ${c.shirt ?? c.n} fallen.`); }
      this.hold(r.id);
      this.s.carrier = r.id;
      this.log(`Nr. ${c.shirt ?? c.n} passt ${Math.round(dd)} m ${inRun ? 'in den Lauf von' : 'auf'} Nr. ${r.shirt ?? r.n}.`, 'ok');
      c = r;
      if (inRun) break;
      // Im Stand gefangen: Die Abwehr rückt nur während des Passflugs heran; danach entscheidet der Empfänger
      const rk = ord.get(r.id), Ep = clamp(0.25 + dd / 40, 0.25, 0.6);
      const next = rk?.type === 'pass' && chain < MAX_CHAIN;
      const mv: [PlayerState, Vec][] = this.team('g').filter(g => !g.off && !this.bound.has(g.id)).map(g => {
        const d = dist(g, r);
        return [g, inField(stepToward(g, d > 1.5 ? r : g, Math.max(0, Math.min(g.spd * Ep, d - 1.5))))] as [PlayerState, Vec];
      });
      mv.push(...this.homeMoves(next ? ordStill : ord, r, r, Ep));
      this.anim(Math.max(300, 600 * Ep), mv);
      if (next) { this.log(`Nr. ${r.shirt ?? r.n} fängt im Stand und passt weiter.`); pc = rk; continue; }
      if (rk?.type === 'kick' && rk.drop) { this.log(`Nr. ${r.shirt ?? r.n} fängt im Stand und tritt sofort einen Drop Kick aufs Tor.`); return this.goalKick(r, 'drop', true); }
      if (rk?.type === 'kick') { this.log(`Nr. ${r.shirt ?? r.n} fängt im Stand und kickt sofort.`); return this.doKick(r, rk, false, true); }
      const pr = this.team('g').filter(g => !g.off && dist(g, r) <= 2).sort((a, b) => dist(a, r) - dist(b, r))[0];
      if (pr) { this.s.flags.contact = { carrier: r.id, def: pr.id }; this.log(`Nr. ${r.shirt ?? r.n} fängt im Stand, Weiß Nr. ${pr.shirt ?? pr.n} ist sofort da. Kontakt: deine Entscheidung!`); return; }
      this.log(`Nr. ${r.shirt ?? r.n} ${r.name} fängt im Stand und hat Zeit. Deine Entscheidung!`, 'ok');
      return;
    }
    const ro = ord.get(c.id), isStep = ro?.type === 'step';
    const start = { x: c.x, y: c.y }, near0 = this.within3(c);
    let end = ro && (ro.type === 'run' || ro.type === 'step') ? { x: ro.x, y: ro.y } : { ...start };
    // Ballträger mit Laufbefehl nach vorn: Der Klick gibt nur die Richtung vor, er läuft so weit er kann
    // (Läufe quer oder zurück, etwa um Platz für einen Kick zu schaffen, enden am angeklickten Punkt)
    if (c === first && ro?.type === 'run' && (end.x - start.x) / (dist(start, end) || 1) > 0.2) end = inField(stepToward(start, { x: start.x + (end.x - start.x) * 100, y: start.y + (end.y - start.y) * 100 }, c.spd));
    const { plans, tk, E, stop } = this.defend(start, end, c.spd), ms = Math.max(350, 1000 * E);
    const moves = this.homeMoves(ord, c, stop, E);
    for (const g of this.team('g')) moves.push([g, plans.get(g.id)!]);
    moves.push([c, { x: stop.x, y: stop.y }]);
    this.anim(ms, moves);
    if (c.x >= TRY) return this.tryScored(c);
    if (!tk) {
      if (dist(start, end) <= 0.5) return;
      this.log(`Nr. ${c.shirt ?? c.n} läuft durch: ${Math.round(dist(start, end))} m ohne Gegnerkontakt.`, 'ok');
      return this.autoRun(c, { x: end.x - start.x, y: end.y - start.y }, new Set(), near0);
    }
    const d = tk.def;
    if (isStep) return this.contact(c, d, { player: c.id, type: 'contact', how: 'step' }, ord, true);
    this.s.flags.contact = { carrier: c.id, def: d.id };
    this.log(`Nr. ${d.shirt ?? d.n} ${d.name} stellt Nr. ${c.shirt ?? c.n} nach ${Math.round(dist(start, stop))} m. Kontakt: deine Entscheidung!`);
  }

  /** Kontaktsituation: Der Manager hat entschieden, was der Ballträger tut. */
  contact(c: PlayerState, d: PlayerState, co: Extract<Order, { type: 'contact' }>, ord: Map<string, Order>, now: boolean): void {
    if (!now) {
      const E = 0.5, mv = this.homeMoves(ord, c, c, E);
      this.team('g').filter(g => g !== d).sort((a, b) => dist(a, c) - dist(b, c)).forEach((g, i) => {
        const dd = dist(g, c);
        const t = i < 2
          ? (dd > 2.5 ? stepToward(g, c, Math.min(g.spd * E, dd - 2.5)) : { x: g.x, y: g.y })
          : stepToward(g, { x: Math.min(c.x + 6, TRY), y: g.lane * 0.7 + c.y * 0.3 }, g.spd * E);
        mv.push([g, inField(t)]);
      });
      this.anim(500, mv);
    }
    const offs = this.offsideHome(d, c);
    switch (co.how) {
      case 'ground':
        this.log(`Nr. ${c.shirt ?? c.n} geht kontrolliert zu Boden und präsentiert den Ball.`);
        return this.ruck(c, 0, 1);
      case 'offload': {
        const r = co.to ? this.P(co.to) : null;
        if (!r || r.off || !canOffload(c, r)) { this.log(`Offload nicht mehr möglich, Nr. ${c.shirt ?? c.n} geht zu Boden.`); return this.ruck(c); }
        const res = this.duel({
          title: 'Offload', pa: c, pb: r,
          a: { who: `Nr. ${c.shirt ?? c.n} → Nr. ${r.shirt ?? r.n}`, stat: this.edge ? 'Passen+Ballsich.+Spielzug' : 'Passen+Ballsich.', bonus: c.pas + r.bsi + this.edge },
          b: { team: 'g', who: `Nr. ${d.shirt ?? d.n} ${d.name}`, stat: 'Tackletechnik+1', bonus: d.tck + 1 },
          tie: 'b', win: 'Offload kommt an!', lose: 'Ball geht verloren: Knock-on!',
        });
        this.anim(300, [], { to: { x: r.x + 0.9, y: r.y - 0.9 }, h: 0.05 });
        if (!res.win) return this.scrum(r.x, r.y, 'g', `Knock-on: Der Offload von Nr. ${c.shirt ?? c.n} auf Nr. ${r.shirt ?? r.n} ${r.name} geht verloren.`);
        this.hold(r.id);
        this.s.carrier = r.id;
        this.log(`Nr. ${c.shirt ?? c.n} wird getackelt, legt aber auf Nr. ${r.shirt ?? r.n} ab!`, 'ok');
        return this.breakRun(r, new Set([d.id]));
      }
      case 'step': {
        const r = this.duel({
          title: 'Side-Step', pa: c, pb: d,
          a: { who: `Nr. ${c.shirt ?? c.n} ${c.name}`, stat: (this.edge ? 'Side-Step+Spielzug' : 'Side-Step') + (this.flatEdge(c) ? '+flach' : ''), bonus: c.sst + this.edge + this.flatEdge(c) },
          b: { team: 'g', who: `Nr. ${d.shirt ?? d.n} ${d.name}`, stat: 'Tackletechnik', bonus: d.tck },
          tie: 'b', win: 'Side-Step! Verteidiger ausgespielt.', lose: 'Erwischt, aus dem Gleichgewicht.',
        });
        // Side-Step (Law 9): Das Duell entscheidet nur, ob der Ballträger vorbeikommt; daraus folgt keine Strafe
        if (!r.win && offs) { this.log('Das Tackling aus dem Abseits stoppt den Angriff, kein Vorteil.', 'ok'); this.s.flags.adv = null; return this.penaltyHome(c.x, c.y, FOUL.offsideTackle('Gast', d)); }
        if (!r.win) { this.log(`Side-Step von Nr. ${c.shirt ?? c.n} misslingt, Nr. ${d.shirt ?? d.n} ${d.name} bringt ihn zu Boden.`, 'bad'); return this.ruck(c, 1); }
        const sy = d.y > c.y ? -1 : 1;
        this.log(`Nr. ${c.shirt ?? c.n} lässt Nr. ${d.shirt ?? d.n} mit einem Side-Step stehen!`, 'ok');
        this.anim(400, [[d, inField({ x: d.x, y: d.y - sy * 2 })], [c, inField({ x: c.x + 2, y: c.y + sy * 2 })]]);
        return this.breakRun(c, new Set([d.id]));
      }
      case 'power': {
        const crash = this.crash ? CRASH_BONUS : 0;
        const pb = powerBonus(c, d, this.edge + crash);
        const r = this.duel({
          title: this.crash ? 'Crash-Ball' : 'Tackling', pa: c, pb: d,
          a: { who: `Nr. ${c.shirt ?? c.n} ${c.name}`, stat: `Kraft+Tempo${pb.weight > 0 ? '+Gewicht' : ''}${this.edge ? '+Spielzug' : ''}${crash ? '+Crash' : ''}${this.flatEdge(c) ? '+flach' : ''}`, bonus: pb.a + this.flatEdge(c) },
          b: { team: 'g', who: `Nr. ${d.shirt ?? d.n} ${d.name}`, stat: `Kraft+Tackletechnik+Technik${pb.weight < 0 ? '+Gewicht' : ''}`, bonus: pb.b },
          tie: 'b', win: 'Durchbruch!', lose: 'Sauber getackelt.',
        });
        if (this.tackleFoul(r, d, c) === 'pen') return this.penaltyHome(c.x, c.y, this.lastFoul);
        if (!r.win && offs) { this.log('Das Tackling aus dem Abseits stoppt den Angriff, kein Vorteil.', 'ok'); this.s.flags.adv = null; return this.penaltyHome(c.x, c.y, FOUL.offsideTackle('Gast', d)); }
        if (!r.win) {
          // Risiko beim Durchbrechen: Im harten Tackling kann der Ball verloren gehen (Knock-on oder vom Tackler erobert)
          if (this.rnd() < (r.tb - r.ta >= 3 ? TACKLE_LOSS_BIG : TACKLE_LOSS)) {
            if (this.rnd() < 0.5) {
              this.log(`Nr. ${d.shirt ?? d.n} ${d.name} trifft Nr. ${c.shirt ?? c.n} hart, der Ball springt nach vorn aus den Händen!`, 'bad');
              this.ps(c, 'errors');
              return this.scrum(c.x, c.y, 'g', `Knock-on im Tackling: Nr. ${c.shirt ?? c.n} ${c.name} verliert den Ball nach vorn.`);
            }
            this.log(`Nr. ${d.shirt ?? d.n} ${d.name} reißt Nr. ${c.shirt ?? c.n} den Ball im Tackling aus den Händen!`, 'bad');
            this.stat('g', 'turnovers'); this.ps(d, 'turnovers');
            return this.turnover(c.x, c.y, 'Ball im Tackling verloren.');
          }
          this.log(`Nr. ${d.shirt ?? d.n} ${d.name} stoppt Nr. ${c.shirt ?? c.n}.`);
          return this.ruck(c);
        }
        this.log(`Nr. ${c.shirt ?? c.n} bricht durch das Tackling von Nr. ${d.shirt ?? d.n}!`, 'ok');
        this.anim(400, [[c, inField({ x: c.x + 2, y: c.y })]]);
        return this.breakRun(c, new Set([d.id]));
      }
    }
  }

  /** Nach einem Durchbruch läuft der Ballträger selbstständig weiter, bis ihn ein Verteidiger wirklich erreicht. */
  breakRun(c: PlayerState, beaten: Set<string>): void {
    return this.autoRun(c, { x: 1, y: 0 }, beaten, this.within3(c));
  }

  /**
   * Gast-Spieler, die den Ballträger noch angreifen können, im Umkreis von FREE_NEAR (5 m).
   * Wer hinter ihm herläuft und langsamer ist, holt ihn nicht mehr ein und zählt nicht.
   */
  within3(c: Vec & { spd?: number }): Set<string> {
    return new Set(this.team('g').filter(g => !g.off && !this.bound.has(g.id) && dist(g, c) <= FREE_NEAR && (g.x >= c.x - 1 || g.spd > (c.spd ?? 0))).map(g => g.id));
  }

  /**
   * Weiterlaufen mit Ball: Solange kein Gegner, der ihn noch angreifen kann, neu in den Umkreis von 5 m kommt
   * und niemand tackelt, läuft der Ballträger automatisch in Richtung seines Laufs weiter (nur bei Läufen nach vorn),
   * notfalls bis ins Malfeld. Kommt ein Gegner neu auf 5 m heran, entscheidet der Manager wieder.
   */
  autoRun(c: PlayerState, head: Vec, beaten: Set<string>, near: Set<string>): void {
    const n = Math.hypot(head.x, head.y) || 1;
    let hx = head.x / n, hy = head.y / n;
    // Nur Läufe nach vorn werden fortgesetzt; wer quer oder zurück läuft (z. B. um zu kicken), bleibt stehen
    if (hx <= 0.2) { this.log(`Nr. ${c.shirt ?? c.n} hat seinen Laufweg beendet. Deine Entscheidung!`); return; }
    // Wer schon beim Losrennen nah dran war, löst keine neue Entscheidung aus
    let inside = new Set([...near, ...this.within3(c)]);
    for (let i = 0; i < 40; i++) {
      if (c.x >= TRY) return this.tryScored(c);
      // An der Seitenlinie geradeaus weiter
      if ((c.y < 3 && hy < 0) || (c.y > H - 3 && hy > 0)) { hx = 1; hy = 0; }
      const s = { x: c.x, y: c.y };
      let e = inField({ x: Math.min(c.x + hx * c.spd, 116), y: c.y + hy * c.spd });
      // Backs weichen beim Weiterlaufen den Verteidigern aus und suchen die Lücke (Richtung bleibt nach vorn)
      if (runStyle(c) === 'evade') e = inField(runLine(c, 1, c.spd, this.team('g').filter(g => !g.off && !beaten.has(g.id) && !this.bound.has(g.id)), 'evade', e.y, visionOf(c), () => this.rnd()));
      e = { x: Math.min(e.x, 116), y: e.y };
      const { plans, tk, E, stop } = this.defend(s, e, c.spd, g => beaten.has(g.id));
      const mv: [PlayerState, Vec][] = [[c, stop]];
      for (const g of this.team('g')) mv.push([g, beaten.has(g.id) ? inField(stepToward(g, stop, g.spd * E * 0.5)) : plans.get(g.id)!]);
      for (const p of this.team('h')) {
        if (p === c) continue;
        // Stürmer unterstützen, die Backs folgen mit Tiefe
        if (p.n <= 8 && dist(p, stop) > 3) mv.push([p, inField(stepToward(p, { x: stop.x - 2.5, y: stop.y + (p.n % 2 ? -2.5 : 2.5) }, p.spd * E))]);
        else if (p.n > 8 && p.x < stop.x - 6) mv.push([p, inField(stepToward(p, { x: stop.x - 6, y: p.y }, p.spd * E * 0.8))]);
      }
      this.anim(Math.max(350, 800 * E), mv);
      if (c.x >= TRY) return this.tryScored(c);
      if (tk) {
        this.s.flags.contact = { carrier: c.id, def: tk.def.id };
        this.log(`Nr. ${tk.def.shirt ?? tk.def.n} ${tk.def.name} stellt Nr. ${c.shirt ?? c.n}. Kontakt: deine Entscheidung!`);
        return;
      }
      this.log(`Nr. ${c.shirt ?? c.n} läuft weiter (${Math.round(dist(s, stop))} m).`, 'ok');
      const now = this.within3(c), fresh = [...now].filter(id => !inside.has(id));
      if (fresh.length) {
        const g = this.P(fresh[0]);
        this.log(`Gast Nr. ${g.shirt ?? g.n} ${g.name} kommt auf 5 m an Nr. ${c.shirt ?? c.n} heran. Deine Entscheidung!`);
        return;
      }
      if (dist(s, stop) < 1) return;
      inside = now;
    }
    this.log(`Nr. ${c.shirt ?? c.n} ist frei durch. Deine Entscheidung!`, 'ok');
  }

  /* ---------- Spielzüge (Set-Plays) und Pods ---------- */

  /** Kurzer Pass innerhalb eines Spielzugs; moves laufen gleichzeitig mit dem Ballflug. Bei Knock-on: Gedränge Gast. */
  quickPass(from: PlayerState, to: PlayerState, at: Vec, moves: [PlayerState, Vec][] = [], title = 'Pass', drill = 0, kind: 'set' | 'pod' = drill ? 'pod' : 'set', inRun = false): boolean {
    const dd = dist(from, at), near = this.team('g').some(g => dist(g, at) < 4);
    // Teamwert aus dem Training (Set-Plays bzw. Pod-Play): Bonus oder Malus bis ±1
    const td = this.drillBonus(from.team, kind);
    if (this.forwardPass(from, to, at, inRun)) return false;
    const res = this.duel({
      title, pa: from, pb: to,
      a: { who: `Nr. ${from.shirt ?? from.n} → Nr. ${to.shirt ?? to.n}`, stat: (drill ? 'Grundsicherheit+Passen+Ballsich.+Pod' : 'Grundsicherheit+Passen+Ballsich.') + (td > 0 ? '+Einstudiert' : td < 0 ? '−Uneingespielt' : '') + (shortPassBonus(dd) ? '+kurz' : ''), bonus: PASS_BASE + from.pas + to.bsi + drill + td + shortPassBonus(dd) },
      // Einstudierter Spielzug: kurze Pässe ohne Grundschwierigkeit, nur Distanz und Gegnerdruck zählen
      b: { who: near ? 'Gegnerdruck' : 'Passschwierigkeit', stat: (inRun ? 'Distanz/Druck/Lauf' : 'Distanz/Druck') + (passSideMalus(from, from.team, from, at) ? '+schwache Hand' : ''), bonus: Math.max(0, passDifficulty(dd) - 1) + (near ? 1 : 0) + (inRun ? 1 : 0) + passSideMalus(from, from.team, from, at) },
      tie: 'a', win: 'Pass kommt an!', lose: 'Fallen gelassen: Knock-on!',
    });
    this.anim(Math.max(300, 250 + dd * 22), [...moves, [to, at]], { to: { x: at.x + 0.9, y: at.y - 0.9 }, h: 0.1 }, 'lin');
    if (!res.win) { this.log(`Pass von Nr. ${from.shirt ?? from.n} auf Nr. ${to.shirt ?? to.n} misslingt.`, 'bad'); this.scrum(to.x, to.y, 'g', `Knock-on: Nr. ${to.shirt ?? to.n} ${to.name} lässt den Pass von Nr. ${from.shirt ?? from.n} fallen.`); return false; }
    this.hold(to.id);
    this.s.carrier = to.id;
    return true;
  }

  /**
   * Täuschungsprobe: W6 + Spielzug-Bonus gegen W6 + beste Tackletechnik der zwei nächsten Verteidiger.
   * Bei Gleichstand liest die Abwehr den Spielzug.
   */
  /** Teamwert Set-Plays oder Pod-Play als Würfelbonus (±1) */
  drillBonus(team: TeamId, kind: 'set' | 'pod'): number {
    const t = this.s.team?.[team];
    return teamBonus(kind === 'pod' ? t?.pod : t?.setplay);
  }

  readDuel(title: string, who: string, bonus: number, at: Vec): boolean {
    const ds = this.team('g').sort((a, b) => dist(a, at) - dist(b, at)).slice(0, 2);
    const read = ds.length ? Math.max(...ds.map(d => d.tck)) : 0;
    return this.duel({
      title,
      a: { who, stat: 'Spielzug', bonus },
      b: { team: 'g', who: 'Abwehr liest den Spielzug', stat: 'Tackletechnik', bonus: read },
      tie: 'b', win: 'Die Abwehr fällt auf die Täuschung herein!', lose: 'Die Abwehr liest den Spielzug.',
    }).win;
  }

  /** Verteidiger, die auf einen Lockläufer hereinfallen: je Lockpunkt der nächste noch freie Verteidiger. */
  biters(decoys: Vec[], per = 1): Set<string> {
    const out = new Set<string>();
    for (const d of decoys) {
      this.team('g').filter(g => !out.has(g.id)).sort((a, b) => dist(a, d) - dist(b, d)).slice(0, per).forEach(g => out.add(g.id));
    }
    const ys = [...out].map(id => this.P(id).y);
    this.hole = ys.length ? ys.reduce((a, y) => a + y, 0) / ys.length : null;
    return out;
  }

  /** Verteidiger gehen auf ihre Lockläufer zu (sie sind für diesen Lauf aus dem Spiel). */
  biteMoves(bit: Set<string>, decoys: Vec[]): [PlayerState, Vec][] {
    return [...bit].map(id => {
      const g = this.P(id), d = decoys.reduce((a, p) => (dist(g, p) < dist(g, a) ? p : a));
      return [g, inField(stepToward(g, d, Math.max(0, Math.min(g.spd * 0.6, dist(g, d) - 1.5))))] as [PlayerState, Vec];
    });
  }

  /** Lauf des Ballträgers am Ende eines Spielzugs; ausgespielte Verteidiger können nicht tackeln. */
  carryRun(c: PlayerState, end: Vec, beaten: Set<string>, decoys: [PlayerState, Vec][] = []): void {
    const start = { x: c.x, y: c.y }, near0 = this.within3(c);
    // Gelungene Täuschung: Der Ballträger zielt in die Lücke, die die ausgespielten Verteidiger hinterlassen
    if (beaten.size && this.hole !== null) end = inField(stepToward(c, { x: c.x + 30, y: clamp(this.hole, c.y - c.spd * 0.7, c.y + c.spd * 0.7) }, c.spd));
    const { plans, tk, E, stop } = this.defend(start, end, c.spd, g => beaten.has(g.id));
    const moved = new Set(decoys.map(([p]) => p.id));
    const moves = this.homeMoves(new Map(), c, stop, E).filter(([p]) => !moved.has(p.id));
    for (const [p, t] of decoys) moves.push([p, inField(stepToward(p, t, p.spd * E))]);
    for (const g of this.team('g')) moves.push([g, beaten.has(g.id) ? { x: g.x, y: g.y } : plans.get(g.id)!]);
    moves.push([c, { x: stop.x, y: stop.y }]);
    this.anim(Math.max(350, 1000 * E), moves);
    if (c.x >= TRY) return this.tryScored(c);
    if (!tk) {
      if (dist(start, end) <= 0.5) return;
      this.log(`Nr. ${c.shirt ?? c.n} läuft durch die Lücke: ${Math.round(dist(start, stop))} m ohne Gegnerkontakt.`, 'ok');
      return this.autoRun(c, { x: end.x - start.x, y: end.y - start.y }, beaten, near0);
    }
    this.s.flags.contact = this.crashNow ? { carrier: c.id, def: tk.def.id, crash: true } : { carrier: c.id, def: tk.def.id };
    this.log(`Nr. ${tk.def.shirt ?? tk.def.n} ${tk.def.name} stellt Nr. ${c.shirt ?? c.n} nach ${Math.round(dist(start, stop))} m. Kontakt: deine Entscheidung!`);
    if (beaten.size) {
      this.s.flags.edge = 1;
      this.log(`Nr. ${tk.def.shirt ?? tk.def.n} kommt nach der Täuschung nicht sauber in den Kontakt: +1 für Nr. ${c.shirt ?? c.n} im Kontakt.`, 'ok');
    }
  }

  /**
   * Loop (z. B. 10-12-10): A passt auf B, läuft hinter ihm herum und bekommt den Ball außen zurück.
   * Die ganze Linie läuft dabei weiter nach vorn, die Abwehr rückt auf. B zieht nach innen; fällt sein Gegenspieler
   * darauf herein, geht er mit nach innen und öffnet außen von sich eine Lücke für A. Rückt von außen ein weiterer
   * Verteidiger ein, um die Lücke zu schließen, entsteht ganz außen eine Überzahl.
   */
  loopPlay(a: PlayerState, b: PlayerState): void {
    const sg = Math.sign(b.y - a.y) || 1;
    this.banner('LOOP');
    this.log(`Spielzug Loop: Nr. ${a.shirt ?? a.n} ${a.name} passt auf Nr. ${b.shirt ?? b.n} ${b.name} und läuft um ihn herum (${a.n}-${b.n}-${a.n}).`);
    // Die übrigen Angreifer der Linie laufen weiter an, die Abwehr rückt auf
    const line = this.team('h').filter(p => !p.off && p !== a && p !== b && !this.bound.has(p.id) && p.x <= b.x + 3 && Math.abs(p.x - b.x) < 15 && Math.abs(p.y - b.y) < 30);
    const defs = this.team('g').filter(g => !g.off && !this.bound.has(g.id) && Math.abs(g.x - b.x) < 12);
    const fwd = (p: PlayerState, d: number): [PlayerState, Vec] => [p, inField({ x: p.x + d, y: p.y })];
    const behind = inField({ x: b.x - 0.6, y: b.y });
    if (!this.quickPass(a, b, { x: b.x + 1, y: b.y }, [[a, behind], ...line.map(p => fwd(p, 1.5))], 'Loop: erster Pass')) return;
    // B greift an und zieht nach innen, A kommt außen herum in den Raum hinter Bs Gegenspieler
    const bF = inField({ x: b.x + 2, y: b.y - sg * 2 });
    const won = this.readDuel('Spielzug: Loop', `Nr. ${a.shirt ?? a.n} + Nr. ${b.shirt ?? b.n}`, a.pas + 1 + this.drillBonus('h', 'set'), bF);
    const bit = won ? this.biters([bF, bF]) : new Set<string>();
    // Die Lücke liegt außen von den mitgehenden Verteidigern
    const gapY = won && bit.size ? [...bit].map(id => this.P(id).y).reduce((m, y) => (sg > 0 ? Math.max(m, y) : Math.min(m, y)), b.y) + sg * 2.5 : b.y + sg * 3;
    const outside = inField({ x: bF.x - 0.4, y: gapY });
    const moves: [PlayerState, Vec][] = [[b, bF], [a, outside], ...this.biteMoves(bit, [bF]), ...line.map(p => fwd(p, 2))];
    for (const g of defs) if (!bit.has(g.id)) moves.push([g, inField({ x: g.x - 1.2, y: g.y - sg * 0.6 })]);
    this.anim(600, moves);
    if (won) { this.hole = gapY; this.log(`Nr. ${b.shirt ?? b.n} zieht nach innen, ${bit.size} Verteidiger gehen mit: außen davon öffnet sich eine Lücke für Nr. ${a.shirt ?? a.n}.`, 'ok'); }
    if (!this.quickPass(b, a, { x: a.x, y: a.y }, [], 'Loop: Rückpass')) return;
    // Rückt von außen ein Verteidiger ein, um die Lücke zu schließen, steht ganz außen ein Angreifer frei
    if (won) {
      const outDef = this.team('g').filter(g => !g.off && !bit.has(g.id) && !this.bound.has(g.id) && (g.y - a.y) * sg > 0 && Math.abs(g.x - a.x) < 15)
        .sort((p, q) => dist(p, a) - dist(q, a))[0];
      const outAtk = this.team('h').filter(p => !p.off && p !== a && p !== b && (p.y - a.y) * sg > 2 && Math.abs(p.x - a.x) < 12);
      if (outDef && dist(outDef, a) < outDef.spd * 1.6 && this.rnd() < 0.6) {
        const into = inField(stepToward(outDef, { x: a.x + 1.5, y: a.y }, Math.min(outDef.spd * 0.6, Math.max(0, dist(outDef, a) - 1.2))));
        this.anim(400, [[outDef, into], ...outAtk.map(p => [p, inField({ x: p.x + 2, y: p.y + sg * 0.5 })] as [PlayerState, Vec])]);
        const free = outAtk.length ? outAtk.reduce((m, p) => ((p.y - m.y) * sg > 0 ? p : m)) : null;
        this.log(`${this.s.teamNames.g} Nr. ${outDef.shirt ?? outDef.n} rückt von außen ein, um die Lücke zu schließen${free ? `: Überzahl ganz außen, Nr. ${free.shirt ?? free.n} ${free.name} steht frei!` : '.'}`, 'ok');
      }
    }
    this.carryRun(a, inField({ x: a.x + a.spd, y: a.y + sg * 1.5 }), bit, [[b, inField({ x: b.x + 2, y: b.y - sg * 0.5 })]]);
  }

  /** Crosslauf: B kreuzt hinter A; A gibt ab, täuscht nur an und läuft selbst oder täuscht an und passt nach außen. */
  /**
   * Cross-Kick: Der Kicker schlägt den Ball hoch in den freien Raum vor den Jäger (meist den Flügel).
   * Der Jäger kennt den Spielzug und steht flach (knapp hinter dem Kicker, also onside) statt tief, damit er den Ball erläuft.
   */
  crossKickPlay(c: PlayerState, w: PlayerState, to?: Vec): void {
    const flat = inField({ x: Math.min(c.x - 0.5, w.x + w.spd * 0.6), y: w.y });
    this.anim(450, [[w, flat]]);
    this.log(`Spielzug Cross-Kick: Nr. ${w.shirt ?? w.n} ${w.name} steht flach und startet, Nr. ${c.shirt ?? c.n} schlägt den Ball hoch in den Raum vor ihn.`);
    const depth = clamp(w.spd * 1.5, 8, 18);
    // Platziert: Der Kicker zielt auf den gewählten Punkt (in Kickweite), sonst in den Raum vor den Jäger
    const aim = stepToward(c, to ?? { x: clamp(w.x + depth, 1, W - 1), y: clamp(w.y + (w.y < c.y ? 2 : -2), 2, H - 2) }, kickRange(c));
    return this.doKick(c, { player: c.id, type: 'kick', x: aim.x, y: aim.y }, true);
  }

  /** Ball am Boden: Heim-Spieler nimmt ihn auf (W6 + Ballsicherheit gegen 4). */
  pickupGround(g: { id: string; kicker: string }): void {
    const p = this.P(g.id), k = this.P(g.kicker), at = { x: p.x, y: p.y };
    const pm = this.morale(p.team), pr = this.d6(), ok = pr + p.bsi + pm >= 4;
    this.log(`Nr. ${p.shirt ?? p.n} ${p.name} nimmt den Ball vom Boden auf: W6 ${pr} + Ballsicherheit ${p.bsi}${pm ? ` + Fans ${pm}` : ''} gegen 4.`, ok ? 'ok' : 'bad');
    if (ok) this.hold(p.id);
    return this.gathered(p, k, at, ok ? 'secured' : 'knock');
  }

  /** Ball am Boden: Heim-Spieler kickt ihn per Grubber weiter (flacher Kick, springt unberechenbar). */
  groundGrub(g: { id: string; kicker: string }, o: Extract<Order, { type: 'kick' }>): void {
    const p = this.P(g.id);
    this.s.carrier = p.id;
    return this.doKick(p, o);
  }

  crossPlay(a: PlayerState, b: PlayerState, option: CrossOption, out: PlayerState | null): void {
    const sg = Math.sign(b.y - a.y) || 1;
    this.banner('CROSSLAUF');
    this.log(`Spielzug Crosslauf: Nr. ${b.shirt ?? b.n} ${b.name} kreuzt hinter Nr. ${a.shirt ?? a.n} ${a.name}.`);
    const A2 = inField({ x: a.x + 2, y: a.y + sg * 2 }), X = inField({ x: A2.x - 0.6, y: A2.y }), B2 = inField({ x: A2.x + 2.5, y: A2.y - sg * 5 });
    this.anim(600, [[a, A2], [b, X]], undefined, 'lin');
    if (option === 'give') {
      // Die Abwehr erwartet, dass A weiter nach außen zieht
      const won = this.readDuel('Spielzug: Crosslauf', `Nr. ${a.shirt ?? a.n} gibt an Nr. ${b.shirt ?? b.n}`, a.pas + 1 + this.drillBonus('h', 'set'), A2);
      const decoy = inField({ x: A2.x + 2, y: A2.y + sg * 3 });
      const bit = won ? this.biters([decoy, decoy]) : new Set<string>();
      if (!this.quickPass(a, b, X, [], 'Crosslauf: Übergabe')) return;
      this.anim(400, [[b, B2], [a, decoy], ...this.biteMoves(bit, [decoy])]);
      if (won) this.log(`Die Abwehr läuft mit Nr. ${a.shirt ?? a.n} nach außen, Nr. ${b.shirt ?? b.n} schneidet nach innen!`, 'ok');
      return this.carryRun(b, inField({ x: B2.x + b.spd, y: B2.y - sg * 2 }), bit, [[a, inField({ x: decoy.x + 2, y: decoy.y + sg * 2 })]]);
    }
    // Dummy: A täuscht den Pass auf den Crossläufer nur an
    this.log(`Nr. ${a.shirt ?? a.n} täuscht den Pass auf Nr. ${b.shirt ?? b.n} an …`);
    const won = this.readDuel('Spielzug: Dummy', `Nr. ${a.shirt ?? a.n} Dummy`, a.sst + 1 + this.drillBonus('h', 'set'), B2);
    const bit = won ? this.biters([B2, B2]) : new Set<string>();
    const A3 = inField({ x: A2.x + 1.5, y: A2.y + sg * 1.5 });
    this.anim(400, [[b, B2], [a, A3], ...this.biteMoves(bit, [B2])]);
    if (won) this.log(`Die Abwehr beißt auf den Crossläufer Nr. ${b.shirt ?? b.n}, es öffnet sich eine Lücke!`, 'ok');
    const decoys: [PlayerState, Vec][] = [[b, inField({ x: B2.x + 3, y: B2.y - sg * 2 })]];
    if (option === 'dummyPass' && out) {
      const cp = inField({ x: Math.min(out.x + 2, a.x + 0.3), y: out.y });
      if (!this.quickPass(a, out, cp, [], 'Dummy: Pass nach außen')) return;
      return this.carryRun(out, inField({ x: out.x + out.spd, y: out.y + sg }), bit, decoys);
    }
    return this.carryRun(a, inField({ x: a.x + a.spd, y: a.y + sg * 2 }), bit, decoys);
  }

  /** Pick & Go: Ein Stürmer nimmt den Ball hinten am Ruck auf und geht sofort in den Kontakt (kurz, tief, ohne Pass). */
  pickGoPlay(nine: PlayerState, f: PlayerState): void {
    this.banner('PICK & GO');
    this.log(`Pick & Go: Nr. ${f.shirt ?? f.n} ${f.name} nimmt den Ball hinten am Ruck auf und geht direkt in den Kontakt.`, 'ok');
    const spot = { x: this.s.ball.x, y: this.s.ball.y };
    this.anim(Math.max(300, (dist(f, spot) / f.spd) * 800), [[f, inField({ x: spot.x - 0.3, y: spot.y })]], { to: spot, h: 0 });
    this.hold(f.id);
    this.s.carrier = f.id;
    this.bound.delete(f.id);
    return this.carryRun(f, inField({ x: f.x + Math.min(4, f.spd), y: f.y }), new Set<string>());
  }

  /**
   * Ausbruch der Nr. 8 aus dem Scrum: Die 8 nimmt den Ball auf und läuft schräg zur Seite mit weniger Verteidigern,
   * die 9 löst sich vom Ruck und rückt außen als Anspielstation heraus. So entsteht ein 2 gegen 1 gegen den
   * ballnächsten Verteidiger (meist den Flanker): Er muss sich entscheiden. Pass: Die 8 bindet ihn und spielt auf die 9.
   * Dummy: Die 8 täuscht den Pass an und geht selbst, wenn der Verteidiger auf die 9 geht.
   */
  /**
   * Ausbruch vom Fuß eines Scrums oder hinten aus dem Maul: Der Ballträger (eight) bricht links oder rechts aus,
   * der Partner (nine) läuft außen als Anspielstation mit. Pass oder Dummy, der Verteidiger muss raten.
   */
  eightBreakPlay(nine: PlayerState, eight: PlayerState, option: 'pass' | 'dummy', dir?: -1 | 1, maul = false): void {
    const spot = { x: this.s.ball.x, y: this.s.ball.y };
    const free = this.team('g').filter(g => !g.off && !this.bound.has(g.id));
    const near = (sg: number) => free.filter(g => (g.y - spot.y) * sg > 0 && Math.abs(g.y - spot.y) < 15 && Math.abs(g.x - spot.x) < 10).length;
    // Seite mit weniger Verteidigern; bei Gleichstand zur Feldmitte (mehr Platz)
    let sg: number = dir ?? (near(1) < near(-1) ? 1 : near(-1) < near(1) ? -1 : (spot.y < 35 ? 1 : -1));
    if ((spot.y < 6 && sg < 0) || (spot.y > 64 && sg > 0)) sg = -sg;
    const A = `Nr. ${eight.shirt ?? eight.n}`, B = `Nr. ${nine.shirt ?? nine.n}`;
    this.banner(maul ? 'AUSBRUCH AUS DEM MAUL' : '8 BRICHT AUS');
    if (maul) this.log(`${A} ${eight.name} hat den Ball hinten am Maul und bricht aus, ${B} ${nine.name} löst sich mit ihm als Anspielstation.`, 'ok');
    else this.log(`${A} ${eight.name} nimmt den Ball am Fuß des Scrums auf und bricht aus, ${B} ${nine.name} rückt außen als Anspielstation heraus.`, 'ok');
    this.anim(Math.max(300, (dist(eight, spot) / eight.spd) * 800), [[eight, inField({ x: spot.x - 0.3, y: spot.y })]], { to: spot, h: 0 });
    this.hold(eight.id);
    this.s.carrier = eight.id;
    this.bound.delete(eight.id); this.bound.delete(nine.id); this.scrumRest.delete(eight.id);
    const P8 = inField({ x: spot.x + 1.5, y: spot.y + sg * 3 }), N9 = inField({ x: spot.x - 0.3, y: spot.y + sg * 6.5 });
    const df = free.sort((a, b) => dist(a, P8) - dist(b, P8))[0];
    this.anim(550, [[eight, P8], [nine, N9], ...(df ? [[df, inField(stepToward(df, { x: P8.x + 1, y: P8.y + sg * 1.5 }, Math.min(df.spd * 0.5, Math.max(0, dist(df, P8) - 2))))] as [PlayerState, Vec]] : [])], undefined, 'lin');
    if (df) this.log(`${df.team === 'g' ? 'Gast ' : ''}Nr. ${df.shirt ?? df.n} ${df.name} steht allein gegen ${A} und ${B} und muss sich entscheiden.`);
    const drill = this.drillBonus('h', 'set');
    if (option === 'pass') {
      // Die 8 läuft auf den Verteidiger zu, bindet ihn und spielt im letzten Moment auf die 9
      const won = this.readDuel(maul ? `Maul-Ausbruch: Pass auf ${B}` : '8 bricht aus: Pass auf die 9', `${A} bindet, Pass auf ${B}`, eight.pas + 1 + drill, P8);
      const bit = won && df ? new Set([df.id]) : new Set<string>();
      if (won) this.hole = N9.y;
      const cp = inField({ x: Math.min(N9.x + 1.5, P8.x - 0.3), y: N9.y });
      const bite: [PlayerState, Vec][] = df && won ? [[df, inField(stepToward(df, P8, Math.max(0, Math.min(df.spd * 0.6, dist(df, P8) - 1.2))))]] : [];
      if (!this.quickPass(eight, nine, cp, bite, `${eight.n} auf ${nine.n}`)) return;
      if (won) this.log(`${df!.team === 'g' ? 'Gast ' : ''}Nr. ${df!.shirt ?? df!.n} geht auf ${A}, ${B} ${nine.name} hat freie Bahn!`, 'ok');
      return this.carryRun(nine, inField({ x: cp.x + nine.spd, y: cp.y + sg * 1.5 }), bit, [[eight, inField({ x: P8.x + 1.5, y: P8.y })]]);
    }
    // Dummy: Die 8 täuscht den Pass auf die 9 an und zieht selbst nach innen durch
    this.log(`${A} täuscht den Pass auf ${B} an …`);
    const won = this.readDuel(`${maul ? 'Maul-Ausbruch' : '8 bricht aus'}: Dummy`, `${A} Dummy auf ${B}`, eight.sst + 1 + drill, P8);
    const bit = won && df ? new Set([df.id]) : new Set<string>();
    if (won && df) { this.hole = P8.y; this.anim(350, [[df, inField(stepToward(df, N9, Math.max(0, Math.min(df.spd * 0.6, dist(df, N9) - 1.5))))], [nine, inField({ x: N9.x + 1.5, y: N9.y + sg })]]); this.log(`${df.team === 'g' ? 'Gast ' : ''}Nr. ${df.shirt ?? df.n} geht auf ${B}, ${A} bricht durch die Lücke!`, 'ok'); }
    return this.carryRun(eight, inField({ x: P8.x + eight.spd, y: P8.y - sg * 0.5 }), bit, [[nine, inField({ x: N9.x + 3, y: N9.y + sg })]]);
  }

  /** Pod-Spielzug: Der Gedrängehalb passt auf den Pod-Führer; der Gegner weiß nicht, welche der Optionen kommt. */
  podPlay(pod: PlayerState[], option: PodOption, to: PlayerState | null): void {
    const nine = this.P(this.s.carrier), lead = pod[0], mates = pod.slice(1).filter(p => !p.off);
    const label = pod.map(p => p.n).join('-');
    this.banner('POD');
    this.log(`Pod-Spielzug mit Pod ${label}: ${option === 'crash' ? 'Nr. ' + lead.n + ' rennt selbst rein' : option === 'pop' ? 'Pop-Pass im Pod' : `Pass hinter den Pod, Nr. ${to?.shirt ?? to?.n} hinterläuft den Pod`}.`);
    // Der ganze Pod läuft gleichzeitig an: drei mögliche Ballträger
    const up = (p: PlayerState, dx = 1.5): Vec => inField({ x: Math.min(p.x + dx, nine.x - 0.2), y: p.y });
    if (!this.quickPass(nine, lead, up(lead), mates.map(p => [p, up(p)] as [PlayerState, Vec]), 'Pass auf den Pod', 0, 'pod')) return;
    const fwd = (p: PlayerState, d = 3): Vec => inField({ x: p.x + d, y: p.y });
    // Crash-Ball: keine Täuschung, der Führer rennt mit Schwung direkt in die Abwehr (Bonus beim Durchbrechen)
    if (option === 'crash') {
      this.log(`Crash-Ball: Nr. ${lead.shirt ?? lead.n} ${lead.name} rennt mit Schwung in die Abwehr, die Pod-Partner direkt dahinter.`);
      this.crashNow = true;
      this.carryRun(lead, inField({ x: lead.x + lead.spd, y: lead.y }), new Set<string>(), mates.map(p => [p, fwd(p, 4)] as [PlayerState, Vec]));
      this.crashNow = false;
      return;
    }
    const bonus = 1 + mates.length + lead.pas + this.drillBonus('h', 'pod');
    const won = this.readDuel('Pod: Welche Option?', `Pod ${label} (${mates.length + 1} Optionen)`, bonus, lead);
    const r = to!;
    if (option === 'pop') {
      const others = pod.filter(p => p !== r);
      const bit = won ? this.biters(others.map(p => fwd(p))) : new Set<string>();
      if (won) { this.anim(350, this.biteMoves(bit, others.map(p => fwd(p)))); this.log(`Die Abwehr geht auf Nr. ${lead.shirt ?? lead.n}, Nr. ${r.shirt ?? r.n} kommt mit Tempo!`, 'ok'); }
      const cp = inField({ x: Math.min(r.x + 1, lead.x), y: r.y + (r.y > lead.y ? -0.5 : 0.5) });
      if (!this.quickPass(lead, r, cp, [], 'Pop-Pass', 1)) return;
      return this.carryRun(r, inField({ x: r.x + r.spd + 1, y: r.y }), bit, others.map(p => [p, fwd(p, 4)] as [PlayerState, Vec]));
    }
    // Hinter den Pod: Der Back kommt von der Ballseite, hinterläuft den Pod und spielt auf der anderen Seite weiter
    return this.podBehind(pod, r, won);
  }

  /**
   * Hinter dem Pod hinterlaufen: Der Back läuft hinter den Stürmern quer, der Pod-Führer legt ihm den Ball in den Lauf.
   * Der Pod läuft weiter an und dient als Schild: Verteidiger, die auf den Pod gehen, kommen nicht an den Back heran.
   * Die Phase endet mit dem Back am Ball hinter dem Pod, ohne Kontakt: Er führt die nächste Aktion selbst aus.
   */
  podBehind(pod: PlayerState[], r: PlayerState, won: boolean): void {
    const lead = pod[0];
    const fwd = (p: PlayerState, d = 3): Vec => inField({ x: p.x + d, y: p.y });
    const ys = pod.map(p => p.y), cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    const backX = Math.min(...pod.map(p => p.x)) - POD_BEHIND_DEPTH;
    const side = r.y >= cy ? -1 : 1, edge = side > 0 ? Math.max(...ys) : Math.min(...ys);
    // Ballannahme hinter der Mitte des Pods, dann weiter bis knapp hinter den Rand des Pods
    const cp = inField({ x: Math.min(backX, lead.x - 1), y: cy });
    const end = inField({ x: cp.x + 1.5, y: edge + side * 3 });
    const bit = won ? this.biters(pod.map(p => fwd(p))) : new Set<string>();
    if (won) this.log(`Die Abwehr geht auf die Pod-Stürmer: Nr. ${r.shirt ?? r.n} läuft ungesehen hinter dem Pod entlang.`, 'ok');
    const podMoves = pod.map(p => [p, fwd(p)] as [PlayerState, Vec]);
    if (!this.quickPass(lead, r, cp, [...podMoves, ...this.biteMoves(bit, pod.map(p => fwd(p)))], 'Pass in den Lauf hinter dem Pod', 1, 'pod', true)) return;
    // Schild: Wer vor dem Pod steht oder gebissen hat, kommt in dieser Phase nicht an den Back heran
    const blocked = (g: PlayerState) => bit.has(g.id) || pod.some(p => dist(g, fwd(p)) < POD_SHIELD);
    const { plans } = this.defend(cp, end, r.spd, () => true);
    const moves: [PlayerState, Vec][] = [[r, end], ...podMoves];
    for (const g of this.team('g')) {
      const t = plans.get(g.id)!;
      // Abgeschirmte Verteidiger bleiben am Pod hängen, die übrigen halten Abstand zum Ballträger
      moves.push([g, blocked(g) ? { x: g.x, y: g.y } : inField(dist(t, end) < POD_SHIELD ? stepToward(end, t, POD_SHIELD) : t)]);
    }
    const moved = new Set(moves.map(([p]) => p.id));
    moves.push(...this.homeMoves(new Map(), r, end, 0.6).filter(([p]) => !moved.has(p.id)));
    this.anim(800, moves);
    this.log(`Nr. ${r.shirt ?? r.n} ${r.name} hat den Ball hinter dem Pod, der Pod schirmt ihn ab. Deine nächste Aktion!`, 'ok');
  }

  /* ---------- Kicks, Fangen, Ballverlust ---------- */

  /** Fangprobe: W6 + Fangen; misslingt sie, rettet eventuell W6 + Ballsicherheit (Nachfassen). */
  catchBall(c: PlayerState, L: Vec): CatchResult {
    const pr = Math.min(2, this.s.players.filter(p => !p.off && p.team !== c.team && dist(p, L) <= 5).length);
    const r = this.duel({
      title: 'Fangen', pa: c,
      a: { team: c.team, who: `Nr. ${c.shirt ?? c.n} ${c.name}`, stat: 'Fangen', bonus: c.fng },
      b: { who: pr ? 'Hoher Ball + Gegnerdruck' : 'Hoher Ball', stat: pr ? 'Höhe+Druck' : 'Höhe', bonus: 1 + pr },
      tie: 'a', win: 'Sicher gefangen!', lose: 'Der Ball springt aus den Händen …',
    });
    if (r.win) { this.hold(c.id); return 'clean'; }
    const r2 = this.duel({
      title: 'Ballsicherheit', pa: c,
      a: { team: c.team, who: `Nr. ${c.shirt ?? c.n} ${c.name}`, stat: 'Ballsicherheit', bonus: c.bsi },
      b: { who: 'Nachfassen', fixed: 5 },
      tie: 'a', win: 'Nachgefasst, Ball gesichert.', lose: 'Knock-on!',
    });
    if (r2.win) { this.hold(c.id); return 'secured'; }
    this.s.ball.held = null; this.s.ball.x = L.x; this.s.ball.y = L.y;
    this.ev.push({ type: 'hold', id: null, x: L.x, y: L.y });
    return 'knock';
  }

  doKick(c: PlayerState, o: Extract<Order, { type: 'kick' }>, cross = false, stand = false): void {
    const dd = dist(c, o), free = !!o.free, pen = !!o.pen, grub = !!o.grub;
    // Box-Kick: Der Halbspieler kickt direkt am Ruck (gebundene Spieler in 4 m)
    const box = !free && !pen && !grub && !cross && [...this.bound].some(id => id !== c.id && dist(this.P(id), c) <= 4);
    // Charge-down: Ein naher Verteidiger kann den Kick aus dem Spiel blocken
    if (!free && !pen) {
      const ch = kickBlockChance(this.s, c, grub, [...this.bound]);
      if (ch && this.rnd() < ch) return this.chargeDown(c, grub, ch);
    }
    if (pen) this.log(`Nr. ${c.shirt ?? c.n} ${c.name} kickt den Penalty zur Seitenlinie.`, 'ok');
    const r = this.duel({
      pa: c,
      title: pen ? 'Penalty zur Seitenlinie' : free ? 'Free Kick' : grub ? 'Grubber' : cross ? 'Cross-Kick' : box ? 'Box-Kick' : 'Kick',
      a: { who: `Nr. ${c.shirt ?? c.n} ${c.name}`, stat: (stand ? 'Kicken+im Stand' : 'Kicken') + (box ? '+Box-Kick-Technik' : ''), bonus: c.kck + (stand ? STAND_BONUS : 0) + (box ? BOX_SKILL : 0) },
      b: { who: free ? 'Free Kick ohne Druck' : 'Wind & Distanz', stat: 'Distanz' + (kickSideMalus(c, c.team, c, o) ? '+schwacher Fuß' : ''), bonus: Math.floor(dd / (free ? 25 : box ? 20 : 15)) + kickSideMalus(c, c.team, c, o) },
      tie: 'a', win: 'Präziser Kick!', lose: 'Der Kick verzieht.',
    });
    const m = r.ta - r.tb, sc = m >= 2 ? 1.5 : m >= 0 ? 5 : box ? BOX_MISS : 11, a = this.rnd() * Math.PI * 2;
    const wd = windDrift(this.s.wind, c, o);
    const L = { x: clamp(o.x + wd.x + Math.cos(a) * sc, 0.5, W - 0.5), y: o.y + wd.y + Math.sin(a) * sc };
    if (Math.hypot(wd.x, wd.y) >= 3) this.log(`Der Wind versetzt den Ball um ${Math.round(Math.hypot(wd.x, wd.y))} m.`);
    this.log(`Nr. ${c.shirt ?? c.n} ${grub ? 'setzt einen flachen Grubber' : cross ? 'schlägt den Cross-Kick' : box ? 'schlägt den Box-Kick so hoch wie möglich' : 'kickt'} ${Math.round(dd)} m${sc > 2 ? `, ${Math.round(sc)} m neben das Ziel` : ''}.`);
    return this.flyAndLand(c, grub ? { x: L.x, y: clamp(L.y, 0.5, H - 0.5) } : L, { free, pen, grub, cross, box });
  }

  /* ---------- Ballbesitz, Gast-Angriff, Kicks mit Aufsprung ---------- */

  /** Heim bekommt den Ball neu (Fang, Set-Piece, Turnover): Herkunft für Law 18 zurücksetzen. */
  homeGains(): void {
    if (this.s.flags.kickOff?.team === 'h') this.s.flags.kickOff = null;
    this.s.flags.taken22 = false;
    this.s.flags.takenHalf = false;
    this.newPossession = true;
  }

  /** Ballverlust Heim: Der Gast hat den Ball und entscheidet selbst, ob er kickt oder angreift. */
  turnover(x: number, y: number, why: string, loss = true, carry = false, kick = false): void {
    const f = this.s.flags;
    if (loss && f.adv) { this.advBackHome(why); return; }
    if (f.kickOff?.team === 'g') f.kickOff = null;
    this.newPossession = true;
    // Ein gekickter Ball, den der Gegner aufnimmt, ist ein normaler Ballwechsel und kein Turnover
    this.log(loss && !kick ? `${why} Ballverlust: ${this.s.teamNames.g} ist in Ballbesitz.` : `${why} ${this.s.teamNames.g} ist in Ballbesitz.`, kick ? undefined : 'bad');
    if (loss && !kick) { this.banner('TURNOVER'); this.stat('g', 'turnovers'); }
    const p = inField({ x, y }), k = nearest(this.team('g'), p);
    this.anim(Math.max(450, (dist(k, p) / k.spd) * 1000), [[k, p]], { to: { x: p.x + 0.9, y: p.y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.wait(300);
    return this.aiAttack(p, 0, carry);
  }

  /**
   * Gast-Angriff (KI): Je Phase wägt der Gast nach Feldposition ab, ob er kickt, ein Drop-Goal versucht
   * oder mit Läufen und Pässen angreift. Heim verteidigt automatisch nach echter Laufzeit (wie der Gast).
   */
  aiAttack(start: Vec, phase = 0, carry = false): void {
    const at = { x: start.x, y: start.y };
    this.seqStart = { team: 'g', x: at.x };
    // Nach einem Ruck nimmt erst der Gedrängehalb den Ball auf (Aufstellung nur so weit, wie jeder laufen kann);
    // im offenen Spiel (Fang, Konter) behält ihn der Ballträger
    const kickNow = (fn: () => void) => {
      if (this.blitz) { this.log('Weiß kickt: Der Blitz läuft ins Leere.'); this.blitz = null; }
      if (!carry) this.aiReform(at.x, at.y);
      return fn();
    };
    // Spielintelligenz (kicking.ts): Eigene 22 befreien, eigene Hälfte Raumgewinn, gegnerische Hälfte geduldig Phasen spielen
    // und nur in freien Raum kicken; in der gegnerischen 22 droht beim sauberen Fang eine Mark
    const style = liveStyle(guestStyle(this.s), this.s, 'g'), zone = zoneOf('g', at.x), bf = backfield(this.s, 'g', at);
    // Viele Phasen ohne Raumgewinn in der eigenen Hälfte: dann doch kicken
    if (phase >= 12 && (zone === 'own22' || zone === 'ownHalf')) return kickNow(() => this.aiKick(this.P(this.s.carrier), at));
    // Blitzt Heim oft, erkennt der Gegner den Raum hinter der vorschießenden Linie: Chip oder Grubber dahinter, die Jäger laufen nach
    const seen = this.s.blitzSeen ?? 0;
    if (this.blitz && seen >= BLITZ_READ && zone !== 'own22' && this.rnd() < Math.min(0.45, 0.1 * (seen - BLITZ_READ + 1))) {
      const kind: KickKind = at.x < 45 && this.rnd() < 0.5 ? 'grubber' : 'chip';
      this.log(`Weiß hat das viele Blitzen erkannt (${seen}× in diesem Spiel): ${kind === 'chip' ? 'Chip' : 'Grubber'} in den Raum hinter der vorschießenden Linie, die Jäger laufen hinterher.`, 'bad');
      this.blitz = null;
      if (!carry) this.aiReform(at.x, at.y);
      return this.aiKick(this.P(this.s.carrier), at, kind);
    }
    const kickP = kickChance(zone, phase, style, bf.open);
    const dgK = this.P('g10');
    if (phase > 0 && at.x <= 40 && !dgK.off && dist(at, OWN_POSTS) <= 35 && this.rnd() < 0.07) return kickNow(() => this.aiDropGoal(at, phase));
    if (this.rnd() < kickP) return kickNow(() => this.aiKick(this.P(this.s.carrier), at));
    return this.aiPhase(at, phase, carry);
  }

  /** Gast stellt sich nach dem Ruck neu auf (gespiegelte Ruck-Aufstellung, Heim verteidigt). */
  aiReform(bx: number, by: number): void {
    this.s.flags.kickOff = null;
    // Der Gast spielt mit Pods: am Ruck, in der Mitte und weit draußen (nicht nur direkt am Ruck)
    const podIds = POD_GROUPS.map(g => g.map(n => 'g' + n));
    const t = aiPodRuckFormation(bx, by, podIds, [...this.bound]), f: Formation = { ...t };
    let owner = new Map<string, string>();
    // Gedrängehalb: Nr. 9 in der Nähe, sonst der nächste Spieler am Ball
    const half = this.halfback('g', { x: bx, y: by }, this.bound);
    // Beide Teams verteilen sich laufeffizient auf die Plätze, die in der Nähe stehen, rücken nach
    for (const team of ['g', 'h'] as TeamId[]) {
      const free = this.team(team).filter(p => !p.off && !this.bound.has(p.id) && p !== half);
      const slots = free.map(p => p.id);
      // Der Platz der Nr. 9 (am Ruck) ist vergeben; ihr Spieler bekommt den freien Platz des Gedrängehalbs
      if (team === 'g' && half.id !== 'g9') { const i = slots.indexOf('g9'); if (i >= 0) slots[i] = half.id; }
      const asg = this.assignSlots(t, free, slots);
      if (team === 'g') owner = asg;
      for (const [pid, sid] of asg) f[pid] = t[sid];
    }
    f[half.id] = t.g9;
    // Gebundene Spieler (Ruck, Maul, Scrum) bleiben dort, wo sie gerade gebunden sind
    for (const id of this.bound) { const p = this.P(id); f[id] = { x: p.x, y: p.y }; }
    this.tiredOffside('h', clamp(bx, 20, 106), clamp(by, 8, 62), f, this.bound);
    const mv = this.reachMoves(f, REFORM_REACH);
    this.anim(this.halfSprint(mv, half, f[half.id]), mv);
    // Pods des Gasts: wer seinen Pod-Platz wirklich erreicht hat (bis 4 m)
    const at = new Map(mv.map(([p, v]) => [p.id, v]));
    const bySlot = new Map([...owner].map(([pid, sid]) => [sid, pid]));
    const planned = podIds.map(g => g.filter(sid => bySlot.has(sid) && dist(at.get(bySlot.get(sid)!) ?? t[sid], t[sid]) <= 4).map(sid => bySlot.get(sid)!)).filter(g => g.length >= 2);
    // Dazu Pods aus Stürmern, die gerade nah beieinander stehen (wo auch immer auf dem Feld)
    const used = new Set(planned.flat());
    const fw = this.team('g').filter(p => p.n <= 8 && !p.off && !this.bound.has(p.id) && p !== half && !used.has(p.id)).sort((a, b) => dist(a, { x: bx, y: by }) - dist(b, { x: bx, y: by }));
    const extra: string[][] = [];
    for (const p of fw) {
      if (used.has(p.id)) continue;
      const mates = fw.filter(q => q !== p && !used.has(q.id) && dist(q, p) <= 4.5).slice(0, 2);
      if (!mates.length) continue;
      const g = [p, ...mates].map(q => q.id);
      g.forEach(id => used.add(id));
      extra.push(g);
    }
    const ruck = { x: bx, y: by };
    this.aiPods = [...planned, ...extra].sort((a, b) => dist(this.P(a[0]), ruck) - dist(this.P(b[0]), ruck));
    this.hold(half.id);
    this.s.carrier = half.id;
    this.setLanes();
  }

  /**
   * Eine Angriffsphase des Gasts: Pass vom Scrum-half auf einen Läufer, Lauf gegen die Heim-Abwehr,
   * Tackling, Ruck. Liefert den neuen Ruck-Punkt oder null, wenn der Gast den Ball nicht mehr hat.
   */
  aiPhase(at: Vec, phase = 0, carry = false): void {
    // Statistik: jede Angriffsphase des Gasts zählt als Ballbesitz, Raumgewinn seit der letzten Phase als erlaufene Meter
    this.statPhase('g', at.x);
    // Offenes Spiel (z. B. Fang nach einem Kick): Der Ballträger behält den Ball und läuft selbst, kein Ruck-Aufbau
    if (carry) return this.aiRun(this.P(this.s.carrier), phase, 'Konter');
    this.aiReform(at.x, at.y);
    const nine = this.P(this.s.carrier);
    // Angriffslinie: freie Spieler hinter dem Ball (Law 11: Pässe nur nach hinten oder flach; Gast greift nach links an)
    const free = (p: PlayerState) => !p.off && !this.bound.has(p.id) && p !== nine && p.x >= nine.x - 0.3;
    const line = this.team('g').filter(free);
    if (!line.length) return this.aiRun(nine, phase, 'Lauf des Gedrängehalbs');
    // Zwischen zwei Spielern stehende Mitspieler (seitlich dazwischen): realistisch wird höchstens einer überspielt
    const between = (a: PlayerState, b: PlayerState) => line.filter(q => q !== a && q !== b && (q.y - a.y) * (q.y - b.y) < 0 && Math.abs(q.x - (a.x + b.x) / 2) < 8).length;
    const direct = (a: PlayerState, b: PlayerState) => dist(a, b) <= passRange(a) && between(a, b) <= 1 && b.x >= a.x - 0.3;
    // Weg zum Läufer: direkt oder über eine Station (höchstens zwei Pässe)
    const route = (run: PlayerState): PlayerState[] | null => {
      if (direct(nine, run)) return [run];
      const links = line.filter(l => l !== run && direct(nine, l) && direct(l, run)).sort((a, b) => Math.abs(b.y - nine.y) - Math.abs(a.y - nine.y));
      return links.length ? [links[0], run] : null;
    };
    // Abwechslungsreiche Spielzüge: Pick-and-Go, Pod am Ruck, Pod weiter draußen (auch Pop-Pass im Pod), erste Linie, außen
    const pods = this.aiPods.map(g => g.map(id => this.P(id)).filter(free)).filter(g => g.length);
    const near = (n: number) => line.filter(p => p.n <= 8).sort((a, b) => dist(a, nine) - dist(b, nine))[n];
    const opts: { kind: string; run: PlayerState | undefined; w: number }[] = [
      { kind: 'Pick-and-Go der Stürmer', run: near(0), w: 0.18 },
      { kind: 'Pod am Ruck', run: pods[0]?.[0], w: 0.2 },
      { kind: 'Pop-Pass im Pod am Ruck', run: pods[0]?.[1], w: 0.08 },
      { kind: 'Pod weiter draußen', run: pods.slice(1).find(g => dist(g[0], nine) > 8)?.[0], w: 0.26 },
      { kind: 'Pop-Pass im äußeren Pod', run: pods.slice(1).find(g => dist(g[0], nine) > 8)?.[1], w: 0.06 },
      { kind: 'Angriff über die erste Linie', run: line.find(p => p.n === 10) ?? line.find(p => p.n === 12), w: 0.14 },
      { kind: 'Angriff über die Innencenter', run: line.find(p => p.n === 12), w: 0.08 },
      { kind: 'Angriff über außen', run: [13, 11, 14, 15].map(n => line.find(p => p.n === n)).filter(Boolean)[Math.floor(this.rnd() * 3)], w: 0.1 },
    ];
    // Spielintelligenz: Steht die Abwehr eng, zieht Weiß das Spiel breit. Ist sie auseinandergezogen, sucht der Spielmacher
    // (Spielübersicht) die Lücke und schickt einen Läufer mit einem Pop-Pass nach innen hinein
    const look = this.defenceGaps(nine);
    if (look.spread < 40) for (const o of opts) if (o.kind === 'Angriff über außen' || o.kind === 'Pod weiter draußen') o.w *= 2;
    if (look.gap) {
      const g = look.gap, maker = line.find(p => p.n === 10) ?? nine;
      // Läufer: frei, steht seitlich außerhalb der Lücke und kann mit einer inneren Linie hineinlaufen
      const runner = line.filter(p => p.n !== 10 && Math.abs(p.y - g.y) <= 12 && Math.abs(p.y - nine.y) >= Math.abs(g.y - nine.y) - 2)
        .sort((a, b) => Math.abs(a.y - g.y) - Math.abs(b.y - g.y))[0];
      if (runner) opts.push({ kind: 'Pop-Pass nach innen in die Lücke', run: runner, w: 0.15 * clamp(visOf(maker) / 68, 0.4, 1.4) * clamp(g.w / 10, 0.7, 1.5) });
    }
    const valid = opts.filter(o => o.run && route(o.run));
    if (!valid.length) return this.aiRun(nine, phase, 'Lauf des Gedrängehalbs');
    let pick = this.rnd() * valid.reduce((a, o) => a + o.w, 0), choice = valid[0];
    for (const o of valid) { pick -= o.w; if (pick <= 0) { choice = o; break; } }
    const run = choice.run!, path = route(run)!;
    // Blitz der Heim-Abwehr: Sobald der Ball den Ruck verlässt, schießen Verteidiger vor (kostet Kondition)
    if (this.blitz) {
      const bl = this.blitz;
      this.blitz = null;
      this.s.flags.seq = (this.s.flags.seq ?? 0) + 2;
      if (bl.kind === 'ball') { if (this.blitzBall(nine, choice.kind.startsWith('Pick') ? null : path[0], bl.id)) return; }
      else this.blitzSpace(nine, path, run);
    }
    // Pässe: W6 + Passen + Ballsicherheit gegen Distanz, je Station
    let from = nine;
    for (const to of path) {
      if (this.forwardPass(from, to, to, to === run)) return;
      const pd = dist(from, to), pr = this.d6(), need = 1 + passDifficulty(pd) - shortPassBonus(pd) + passSideMalus(from, 'g', from, to);
      { const pr = this.passRun(from, to, to, Math.max(300, 250 + pd * 20)); this.anim(Math.max(300, 250 + pd * 20), pr.moves, { to: { x: pr.at.x + 0.9, y: pr.at.y - 0.9 }, h: 0.1 }, 'lin'); }
      this.stat('g', 'passes'); this.ps(from, 'passes', 1, to);
      if (pr !== 6 && pr + from.pas + to.bsi + this.morale('g') + this.trait(from, 'pass').bonus + this.trait(to, 'receive').bonus < need) {
        this.stat('g', 'handlingErrors'); this.ps(from, 'errors');
        this.log(`Gast: Pass von Nr. ${from.shirt ?? from.n} auf Nr. ${to.shirt ?? to.n} fällt herunter (W6 ${pr}, ${Math.round(pd)} m).`, 'ok');
        return this.scrum(to.x, to.y, 'h', `Knock-on des Gasts: Nr. ${to.shirt ?? to.n} ${to.name} lässt den Pass von Nr. ${from.shirt ?? from.n} fallen.`);
      }
      this.hold(to.id);
      this.lastPass = { from: from.id, to: to.id };
      from = to;
    }
    if (path.length > 1) this.log(`Gast: Nr. ${nine.shirt ?? nine.n} → Nr. ${path[0].shirt ?? path[0].n} → Nr. ${run.shirt ?? run.n}.`);
    this.s.carrier = run.id;
    if (choice.kind.startsWith('Pop-Pass nach innen') && look.gap) {
      this.aimGap = look.gap.y;
      this.log(`Gast: Die Abwehr von Rot ist auseinandergezogen, zwischen den Verteidigern klafft eine Lücke von ${Math.round(look.gap.w)} m. Nr. ${run.shirt ?? run.n} ${run.name} kommt auf einer Linie nach innen.`, 'bad');
    }
    return this.aiRun(run, phase, choice.kind);
  }

  /**
   * Blitz (Ball): Ein Verteidiger läuft auf den ersten Pass und versucht ihn rauszufangen (Entfernung + Tempo + Ballsicherheit).
   * Gelingt es, hat Heim den Ball. Sonst ist er vorbeigelaufen und fehlt: eine Lücke, wo er stand. Liefert true bei Ballgewinn.
   */
  blitzBall(nine: PlayerState, to: PlayerState | null, id?: string): boolean {
    const avail = this.team('h').filter(p => !this.bound.has(p.id));
    if (!to) {
      const b = (id && avail.find(p => p.id === id)) || nearest(avail, nine);
      this.log(`Blitz (Ball): Nr. ${b.shirt ?? b.n} schießt raus, aber Weiß spielt gar keinen Pass (Pick-and-Go). Er fehlt jetzt in der Linie.`, 'bad');
      this.anim(400, [[b, inField(stepToward(b, nine, b.spd * 0.6))]]);
      this.blitzBeaten.add(b.id);
      return false;
    }
    // Der gewählte Verteidiger, falls er noch frei ist, sonst der mit der besten Chance auf diesen Pass
    const cand = avail.map(p => ({ p, ic: interceptChance(p, nine, to, this.s.crowd) })).sort((a, b) => b.ic.chance - a.ic.chance || a.ic.dist - b.ic.dist);
    const pick = (id && cand.find(c => c.p.id === id)) || cand[0];
    if (!pick) return false;
    const { p: b, ic } = pick;
    const r = this.duel({
      title: 'Blitz (Ball)', pa: b,
      a: { team: 'h', who: `Nr. ${b.shirt ?? b.n} ${b.name}`, stat: `Ballsich.+Tempo−Distanz (${Math.round(ic.dist)} m)`, bonus: ic.bonus - this.morale('h') },
      b: { who: 'Pass rausfangen', fixed: INTERCEPT_NEED },
      tie: 'a', win: 'Abgefangen!', lose: 'Zu spät, der Pass ist durch.',
    });
    if (r.win) {
      this.anim(Math.max(350, (ic.dist / b.spd) * 900), [[b, inField(ic.at)]], { to: { x: ic.at.x + 0.9, y: ic.at.y - 0.9 }, h: 0.1 }, 'lin');
      this.hold(b.id);
      this.s.carrier = b.id;
      this.banner('INTERCEPT'); this.stat('h', 'turnovers');
      this.log(`Blitz! Nr. ${b.shirt ?? b.n} ${b.name} fängt den Pass von Nr. ${nine.shirt ?? nine.n} auf Nr. ${to.shirt ?? to.n} raus. Ballgewinn für Rot!`, 'ok');
      this.homeGains();
      this.setLanes();
      return true;
    }
    // Vorbeigelaufen: Er steht jetzt vor seiner Linie und fehlt in dieser Phase
    this.anim(400, [[b, inField({ x: ic.at.x + 1.5, y: ic.at.y })]]);
    this.blitzBeaten.add(b.id);
    this.log(`Blitz misslungen: Nr. ${b.shirt ?? b.n} ${b.name} ist am Ball vorbeigelaufen. Wo er stand, ist jetzt eine Lücke.`, 'bad');
    return false;
  }

  /**
   * Blitz (Raum): Die Linie schießt geschlossen vor, macht den Raum eng und drängt die Angreifer zurück (+0,5 im ersten Kontakt).
   * Geht der Ball mit zwei Pässen nach außen, wird die vorgeschossene Linie außen überspielt: Der äußerste Verteidiger fehlt.
   */
  blitzSpace(nine: PlayerState, path: PlayerState[], run: PlayerState): void {
    const line = this.team('h').filter(p => !this.bound.has(p.id) && p.n !== 15 && dist(p, nine) <= 30);
    this.anim(450, line.map(p => [p, inField({ x: Math.min(p.x + 4, Math.max(p.x, run.x - 1.5)), y: p.y })] as [PlayerState, Vec]));
    this.blitzPress = 0.5;
    this.log('Blitz (Raum): Die Linie von Rot schießt vor und macht den Raum eng.', 'ok');
    if (path.length > 1) {
      const side = Math.sign(run.y - nine.y) || 1;
      const outer = line.filter(p => (p.y - nine.y) * side > 0).sort((a, b) => (b.y - a.y) * side)[0];
      if (outer) { this.blitzBeaten.add(outer.id); this.log(`Weiß spielt den Ball mit zwei Pässen nach außen: Die vorgeschossene Linie ist überspielt, Nr. ${outer.shirt ?? outer.n} kommt nicht mehr hin.`, 'bad'); }
    }
  }

  /** Gast-Ballträger läuft (bis zu 4 Abschnitte) bis zum Tackling; Mitspieler unterstützen. */
  aiRun(run: PlayerState, phase: number, kind: string): void {
    const style = runStyle(run);
    this.log(`Gast: ${kind}, Nr. ${run.shirt ?? run.n} ${run.name} läuft an und ${style === 'evade' ? 'sucht die Lücke' : 'sucht den Kontakt'}.`);
    const beaten = new Set<string>(this.blitzBeaten);
    // Ein Durchbruch wird bis zum nächsten Kontakt weitergelaufen (bis zu 6 Abschnitte, etwa 55 m)
    for (let leg = 0; leg < 6; leg++) {
      const s0 = { x: run.x, y: run.y };
      // Backs laufen in die Lücke, Stürmer auf den nächsten Verteidiger zu
      const center = leg === 0 && this.aimGap !== null ? this.aimGap : clamp(run.y + (this.rnd() - 0.5) * 3, 3, 67);
      const defs = this.team('h').filter(h => !h.off && !this.bound.has(h.id) && !beaten.has(h.id));
      // Spielübersicht und Kreativität des Ballträgers bestimmen, ob er die Lücke sieht und wie er sie anläuft
      // Nach dem Pop-Pass läuft auch ein Stürmer in die Lücke statt in den Kontakt
      const e = inField(runLine(run, -1, run.spd, defs, leg === 0 && this.aimGap !== null ? 'evade' : style, center, visionOf(run), () => this.rnd()));
      this.aimGap = null;
      const { plans, tk, E, stop } = this.defend(s0, e, run.spd, g => beaten.has(g.id), 'h');
      const mv: [PlayerState, Vec][] = [[run, stop]];
      for (const h of this.team('h')) mv.push([h, plans.get(h.id)!]);
      for (const g of this.team('g')) if (g !== run && g.n <= 8 && !this.bound.has(g.id) && dist(g, stop) > 3) mv.push([g, inField(stepToward(g, { x: stop.x + 2.5, y: stop.y + (g.n % 2 ? -2.5 : 2.5) }, (g.spd + (this.breakaway.has(g.id) ? 1 : 0)) * E))]);
      mv.push(...this.scrumFollow('g', stop, E, 1));
      // Die 9 folgt dem Ball, um am nächsten Kontakt wieder den Ball zu spielen
      const g9 = this.P('g9');
      if (g9 !== run && !g9.off && !this.bound.has(g9.id) && dist(g9, stop) > 2) mv.push([g9, inField(stepToward(g9, { x: stop.x + 2, y: stop.y }, (g9.spd + 1) * E))]);
      // Die Hintermannschaft läuft mit dem Ball mit und formiert sich gestaffelt dahinter für die nächste Phase
      for (const g of this.team('g')) {
        if (g === run || g === g9 || g.n <= 8 || g.off || this.bound.has(g.id)) continue;
        const depth = g.n === 15 ? 16 : g.n === 11 || g.n === 14 ? 9 : 6 + (g.n - 10) * 1.5;
        const to = { x: stop.x + depth, y: clamp(stop.y + (g.y - stop.y) * 0.85, 4, H - 4) };
        if (dist(g, to) > 1) mv.push([g, inField(stepToward(g, to, g.spd * E))]);
      }
      this.anim(Math.max(350, 900 * E), mv);
      if (run.x <= OWN_TRY) return this.aiTry(run);
      if (!tk) { this.log(`Gast: Nr. ${run.shirt ?? run.n} findet eine Lücke, ${Math.round(dist(s0, stop))} m Raumgewinn.`, 'bad'); continue; }
      // Kontakt: Der Gast wählt seine Stärke (Kraft oder Side-Step) gegen den Heim-Tackler
      // Durchbrechen wie beim Heimteam: Kraft + Tempo + Gewicht gegen Kraft + Tackletechnik + Technikbonus + Gewicht
      const d = tk.def, pb = powerBonus(run, d), step = prefersStep(run, run.sst - d.tck, pb.a - pb.b);
      const ra = this.d6(), rb = this.d6();
      // Konter nach einem Kick: Der Fänger steht nach dem Fangen fast, die Jäger kommen mit vollem Tempo (Bonus für den ersten Tackler)
      const chaseHit = kind === 'Konter' && leg === 0 ? CHASE_TACKLE : 0;
      const ta = Math.round((ra + (step ? run.sst : pb.a) + this.morale('g') + this.trait(run, 'carry').bonus) * 10) / 10, tb = Math.round((rb + (step ? d.tck : pb.b) + this.morale('h') + this.blitzPress + this.trait(d, 'tackle').bonus + chaseHit) * 10) / 10;
      this.blitzPress = 0;
      const tackled = tb >= ta;
      this.stat('g', 'carries'); this.stat('h', tackled ? 'tackles' : 'missedTackles');
      this.ps(run, 'carries'); if (tackled) this.ps(d, 'tackles'); else { this.ps(d, 'missed'); this.ps(run, 'beaten'); }
      const offs = this.s.flags.offside?.id === d.id;
      if (offs) this.s.flags.offside = null;
      this.log(`Tackling: Heim Nr. ${d.shirt ?? d.n} ${d.name} (W6 ${rb} + ${Math.round((tb - rb) * 10) / 10}) gegen Gast Nr. ${run.shirt ?? run.n} (W6 ${ra} + ${Math.round((ta - ra) * 10) / 10}, ${step ? 'Side-Step' : 'Durchbrechen'}).`, tackled ? 'ok' : 'bad');
      if (offs && tackled) {
        return this.penaltyAway(run.x, run.y, FOUL.offsideTackle('Heim', d));
      }
      // Wie beim Heimteam: Im harten Tackling kann der Ball verloren gehen (Knock-on oder vom Tackler erobert)
      if (tackled && this.rnd() < (tb - ta >= 3 ? TACKLE_LOSS_BIG : TACKLE_LOSS)) {
        if (this.rnd() < 0.5) {
          this.stat('g', 'handlingErrors'); this.ps(run, 'errors');
          this.log(`Heim Nr. ${d.shirt ?? d.n} ${d.name} trifft Gast Nr. ${run.shirt ?? run.n} hart, der Ball springt nach vorn aus den Händen!`, 'ok');
          return this.scrum(run.x, run.y, 'h', `Knock-on des Gasts im Tackling: Nr. ${run.shirt ?? run.n} ${run.name} verliert den Ball nach vorn.`);
        }
        this.log(`Heim Nr. ${d.shirt ?? d.n} ${d.name} reißt Gast Nr. ${run.shirt ?? run.n} den Ball im Tackling aus den Händen!`, 'ok');
        this.stat('h', 'turnovers'); this.ps(d, 'turnovers');
        this.hold(d.id); this.s.carrier = d.id;
        this.banner('TURNOVER');
        this.homeGains();
        this.setLanes();
        return;
      }
      if (!tackled) {
        beaten.add(d.id);
        this.log(`Gast: Nr. ${run.shirt ?? run.n} bricht durch das Tackling von Nr. ${d.shirt ?? d.n}!`, 'bad');
        if (offs) this.advGuest(run, FOUL.offsideIn('Heim', d));
        continue;
      }
      return this.askRuck(run, d, phase);
    }
    return this.askRuck(run, nearest(this.team('h').filter(h => !h.off), run), phase);
  }

  /**
   * Tackling gegen den Gast: Ballträger und Tackler sind gebunden. Heim entscheidet,
   * wie viele Spieler zusätzlich in den Ruck gehen (mehr Turnover-Chance, aber Lücken in der nächsten Abwehrlinie).
   */
  askRuck(c: PlayerState, tk: PlayerState, phase: number): void {
    this.hold(c.id);
    this.s.carrier = c.id;
    const rd: RuckDefense = { kind: 'ruck', carrier: c.id, tackler: tk.id, x: c.x, y: c.y, phase, max: RUCK_COMMIT_MAX };
    this.s.flags.ruckDef = rd;
    this.s.flags.bound = [c.id, tk.id];
    const max = commitOptions(this.s).length - 1;
    if (max <= 0) { this.s.flags.ruckDef = null; this.s.flags.bound = null; this.bound = new Set([c.id, tk.id]); return this.ruckDefense(rd, 0); }
    this.log(`Ruck: Nr. ${tk.shirt ?? tk.n} ${tk.name} bringt Gast Nr. ${c.shirt ?? c.n} zu Boden. Wie viele Spieler schickst du in den Ruck?`);
  }

  /** Heim-Abwehr am Ruck des Gasts mit n zusätzlichen Spielern. */
  ruckDefense(rd: RuckDefense, n: number): void {
    // Werte vor dem Bewegen berechnen (gleiche Auswahl wie im Menü)
    const snap = { ...this.s, flags: { ...this.s.flags, ruckDef: rd } };
    const helpers = commitHelpers(snap, n), bonus = ruckDefenseBonus(snap, n);
    const c = this.P(rd.carrier), tk = this.P(rd.tackler!);
    // Wettlauf um den Ball vor dem Hineinlaufen der Helfer (sie kommen erst in ihrer echten Laufzeit an)
    const race = this.supportRace(c, tk);
    if (helpers.length) {
      this.anim(500, helpers.map((p, i) => [p, inField({ x: c.x - 1.6 - (i === 2 ? 1 : 0), y: c.y + [-1, 1, 0][i % 3] })] as [PlayerState, Vec]));
      this.log(`Heim schickt ${helpers.length} Spieler in den Ruck (Nr. ${helpers.map(p => p.n).join(', ')}). Sie fehlen in der nächsten Abwehrlinie.`);
    } else this.log('Heim hält die Linie: nur der Tackler kämpft um den Ball.');
    const res = this.aiRuck(c, helpers, tk, bonus, race);
    if (res) return this.aiAttack(res, rd.phase + 1);
  }

  /** Driving Maul des Gasts nach gewonnener Lineout: Heim entscheidet, wie viele Stürmer binden. */
  aiMaul(jumper: PlayerState, stolen: boolean): void {
    this.addTime(STOP.maul);
    this.newPossession = true;
    if (stolen) this.banner('TURNOVER');
    this.banner('MAUL');
    const fw = this.team('g').filter(p => p.n <= 8 && !p.off && p !== jumper);
    const s = jumper.y < 35 ? 1 : -1;
    this.anim(700, [[jumper, jumper], ...fw.map((p, i) => [p, inField({ x: jumper.x + 1 + (i % 3) * 0.9, y: jumper.y + s * (-1.2 + Math.floor(i / 3) * 1.2) })] as [PlayerState, Vec])]);
    this.hold(jumper.id);
    this.s.carrier = jumper.id;
    this.s.flags.ruckDef = { kind: 'maul', carrier: jumper.id, x: jumper.x, y: jumper.y, phase: 0, max: MAUL_COMMIT_MAX };
    this.s.flags.bound = [jumper.id, ...fw.map(p => p.id)];
    this.log(`${this.s.teamNames.g} bildet einen Driving Maul um Nr. ${jumper.shirt ?? jumper.n} ${jumper.name}. Wie viele Stürmer binden gegen den Maul?`, 'bad');
  }

  /** Maul (Law 16): Gast schiebt, Heim stemmt sich mit n Stürmern dagegen. */
  maulDefense(rd: RuckDefense, n: number): void {
    const snap = { ...this.s, flags: { ...this.s.flags, ruckDef: rd } };
    const helpers = commitHelpers(snap, n), b = maulDefenseBonus(snap, n);
    const c = this.P(rd.carrier);
    const gfw = this.team('g').filter(p => p.n <= 8 && !p.off);
    if (helpers.length) this.anim(500, helpers.map((p, i) => [p, inField({ x: c.x - 1.2 - (i % 3) * 0.9, y: c.y + (Math.floor(i / 3) - 0.5) * 1.4 })] as [PlayerState, Vec]));
    this.log(helpers.length ? `Heim bindet ${helpers.length} Stürmer gegen den Maul (Nr. ${helpers.map(p => p.n).join(', ')}).` : 'Heim bindet nicht: Der Maul kommt kaum gebremst voran.');
    let gain: number;
    if (helpers.length) {
      const r = this.duel({
        title: 'Maul',
        a: { who: `Heim: ${helpers.length} Stürmer`, stat: 'Stürmer', bonus: b.home },
        b: { team: 'g', who: 'Gast-Packung schiebt', stat: 'Packung+Gewicht', bonus: b.guest },
        tie: 'b', win: 'Maul gestoppt!', lose: 'Der Maul rollt weiter …',
      });
      if (r.win) {
        // Law 16: Maul kommt zum Stehen. Meist kommt der Ball nach „Use it“ noch heraus (Play on), sonst Scrum für Heim
        this.anim(300, []);
        if (this.rnd() >= maulOutChance(helpers.length, r.ta - r.tb)) return this.scrum(c.x, c.y, 'h', 'Maul gestoppt: Der Weiß-Maul steht und der Ball kommt nicht heraus.');
        this.log('Maul gestoppt! Der Schiedsrichter ruft „Use it“, die Gast-9 holt den Ball noch heraus: Play on (Law 16).');
        gain = 0;
      } else gain = (r.tb - r.ta) * 2 + 1;
    } else gain = 5 + this.d6();
    const to = Math.max(OWN_TRY - 1, c.x - gain);
    const pack = [c, ...gfw.filter(p => p !== c), ...helpers];
    this.shiftAll(to - c.x, 'lin');
    if (to <= OWN_TRY) return this.aiTry(c, false);
    if (gain > 0) this.log(`Der Maul schiebt ${Math.round(c.x - to)} m. Der Scrum-half nimmt den Ball.`, 'bad');
    const g9 = this.P('g9');
    this.anim(350, [[g9, inField({ x: c.x + 1.8, y: c.y })]], { to: { x: c.x + 2.7, y: c.y - 0.9 }, h: 0 });
    this.hold(g9.id);
    this.s.carrier = g9.id;
    // Die Gast-Packung und die bindenden Heim-Stürmer fehlen in der nächsten Phase
    this.bound = new Set([...gfw, ...helpers].map(p => p.id));
    return this.aiAttack({ x: c.x, y: c.y }, rd.phase + 1);
  }

  /** Ruck nach einem Gast-Angriff: Heim kann den Ball erobern (Jackal), Fouls beider Teams möglich. */
  aiRuck(c: PlayerState, helpers: PlayerState[], tk: PlayerState, bonus: { home: number; guest: number }, race0?: ReturnType<MatchEngine['supportRace']>): Vec | null {
    this.addTime(STOP.ruck);
    this.s.flags.phaseNo = (this.s.flags.phaseNo ?? 1) + 1;
    const [fh, fg] = this.ruckFouls(c);
    if (fg && !fh) return this.penaltyHome(c.x, c.y, FOUL.ruckOffside('Gast', this.culprit('g', c, true))), null;
    // Foul von Heim am Gast-Ruck: der Gast hat den Ball, Vorteil Gast
    if (fh && !fg) this.advGuest(c, FOUL.hands('Heim', this.culprit('h', c)));
    // Der Gast hat den Ball und präsentiert ihn (+2); Heim kämpft mit Tackler (Jackal) und den geschickten Spielern
    // Ballräuber oder Kampfgeist des Heim-Tacklers über dem Ball
    const jk = this.trait(tk, 'jackal');
    if (jk.tags.length) this.log(`Nr. ${tk.shirt ?? tk.n} ${tk.name} (${jk.tags.map(t => t.slice(1)).join(', ')}) kämpft über dem Ball.`, 'ok');
    let gs = bonus.guest, hs = bonus.home + jk.bonus;
    const gSup = guestRuckers(this.s, c, helpers.length);
    // Kein Unterstützer rechtzeitig da (Law 14): Der Getackelte muss den Ball loslassen, der erste Verteidiger auf den Beinen nimmt ihn auf
    const race = race0 ?? this.supportRace(c, tk);
    if (!gSup.length || race.lost) {
      if (this.advBackGuest('Heim erobert den Ball am Ruck.')) return null;
      const taker = race.taker ?? helpers[0] ?? tk;
      this.banner('TURNOVER');
      this.stat('h', 'turnovers'); this.stat('g', 'rucks'); this.ps(taker, 'turnovers');
      this.log(`Kein Weiß-Spieler ist rechtzeitig zur Unterstützung da (erster Helfer nach ${race.tA} s, Rot nach ${race.tD} s): Gast Nr. ${c.shirt ?? c.n} muss den Ball am Boden loslassen, Nr. ${taker.shirt ?? taker.n} ${taker.name} nimmt ihn auf. Ballgewinn für Rot!`, 'ok');
      this.explain('Tackling ohne Unterstützung (Law 14): Der getackelte Spieler muss den Ball sofort loslassen oder ablegen. Ist kein Mitspieler da, um einen Ruck zu bilden, darf der erste Gegner auf den Beinen den Ball von seiner Seite aufnehmen.');
      this.homeGains();
      this.reform(c.x, c.y, [c, tk, ...helpers].filter(p => p !== taker).map(p => p.id));
      return null;
    }
    // Ball nicht freigegeben (Law 14): Ein Rot-Verteidiger war vor den Weiß-Helfern über dem Ball
    if (this.holdingOn(c, race)) {
      if (this.advBackGuest('Penalty für Heim am Ruck.')) return null;
      return this.penaltyHome(c.x, c.y, FOUL.holdOn('Gast', c, race.taker!)), null;
    }
    const bound = [c, tk, ...helpers, ...gSup].map(p => p.id);
    // Tempo der Unterstützung: Wer zuerst am Ball ist, hat im Ruck die bessere Position
    const rb0 = raceBonus(race);
    if (rb0 < 0) hs += -rb0;
    if (rb0 <= -0.6) { this.log(`Rot ist zuerst über dem Ball (${race.tD} s, Weiß erst nach ${race.tA} s): Vorteil im Ruck +${-rb0}.`, 'ok'); }
    else if (rb0 > 0) gs += rb0;
    const ra = this.d6(), rb = this.d6(), mh = this.morale('h'), mg = this.morale('g');
    // Gast hat den Ball (+1 Ballpräsentation) und gewinnt bei Gleichstand
    if (rb + hs + mh > ra + gs + mg) {
      if (this.advBackGuest(`Heim erobert den Ball am Ruck.`)) return null;
      this.banner('TURNOVER');
      this.stat('h', 'turnovers'); this.stat('g', 'rucks'); this.ps(tk, 'turnovers');
      this.log(`Heim erobert den Ball am Ruck (W6 ${rb} + ${hs} gegen W6 ${ra} + ${gs})!`, 'ok');
      this.homeGains();
      this.reform(c.x, c.y, bound);
      return null;
    }
    this.stat('g', 'rucks'); this.stat('g', 'rucksWon');
    this.log(`Gast sichert den Ruck (W6 ${ra} + ${gs} gegen W6 ${rb} + ${hs}).`);
    this.bound = new Set(bound);
    return { x: c.x, y: c.y };
  }

  /** Versuch des Gasts, Conversion, danach Kick-off durch Heim (das Team, das den Versuch kassiert hat). */
  aiTry(c: PlayerState, run = true): void {
    if (run) this.runToPosts(c);
    this.addTime(STOP.conversion);
    this.advOver('g', 'der Try zählt'); this.s.flags.adv = null; this.s.flags.gadv = null;
    this.s.score.g += 5; this.scoreEv(); this.stat('g', 'tries'); this.psTry(c);
    this.banner('TRY GAST');
    this.log(`Try für ${this.s.teamNames.g}: Nr. ${c.shirt ?? c.n} ${c.name} legt ab. +5`, 'bad');
    this.wait(1000);
    const k = this.bestKicker('g'), gy = clamp(c.y, 5, 65), spot = { x: OWN_TRY + 15, y: gy };
    this.anim(900, [[k, spot]], { to: { x: spot.x - 0.9, y: spot.y }, h: 0 });
    const ge = this.guestGoalExtra(spot), diff = 4 + Math.floor(Math.abs(gy - 35) / 9) + ge.pen;
    const gt = this.trait(k, 'goal'), roll = this.d6(), ok = roll + k.kck + gt.bonus >= diff;
    this.ps(k, ok ? 'goals' : 'goalsMissed'); if (ok) this.ps(k, 'points', 2);
    this.log(`Conversion Gast: W6 ${roll} + Kicken ${k.kck}${gt.tags.join('')} gegen Mindestwert ${diff}${ge.note}.`);
    this.anim(900, [], { to: { x: OWN_TRY - 2, y: ok ? 35 : 41 }, h: 2.2 });
    if (ok) { this.s.score.g += 2; this.scoreEv(); this.stat('g', 'conversions'); this.log('Conversion des Gasts sitzt. +2', 'bad'); }
    else this.log('Conversion des Gasts verfehlt.', 'ok');
    this.wait(600);
    return this.homeKickoff();
  }

  /** Drop-Goal-Versuch des Gasts. */
  aiDropGoal(at: Vec, phase = 1): void {
    const c = this.P(this.s.carrier), k = this.aiKickerByPass(c, ['g10']);
    // Ohne anspielbaren Kicker versucht der Ballträger es nur selbst, wenn er gut kicken kann
    if (k === c && c.n !== 10 && c.kck < 2.5) return this.aiRun(c, phase, 'Lauf statt Drop-Goal');
    const ge = this.guestGoalExtra(k), d = dist(k, OWN_POSTS), diff = 3 + Math.floor(d / 10) + Math.floor(Math.abs(k.y - 35) / 12) + ge.pen;
    const gt = this.trait(k, 'goal'), roll = this.d6(), ok = roll + k.kck + gt.bonus >= diff;
    this.ps(k, ok ? 'goals' : 'goalsMissed'); if (ok) this.ps(k, 'points', 3);
    this.log(`Drop-Goal-Versuch von Gast Nr. ${k.shirt ?? k.n} ${k.name}: W6 ${roll} + Kicken ${k.kck}${gt.tags.join('')} gegen Mindestwert ${diff}${ge.note}.`, 'bad');
    this.anim(800 + d * 12, [], { to: { x: OWN_TRY - 1.5, y: ok ? 35 : 42 }, h: 2 });
    if (ok) {
      this.s.score.g += 3; this.scoreEv(); this.stat('g', 'dropGoals');
      this.banner('DROP-GOAL GAST');
      this.log('Drop-Goal des Gasts sitzt: +3 für Gast.', 'bad');
      this.wait(700);
      return this.homeKickoff();
    }
    this.log('Drop-Goal vorbei, der Ball ist im Malfeld tot: 22-m-Drop-out für Heim (Law 21).', 'ok');
    return this.dropOut('h');
  }

  /**
   * Gast will kicken: Ein bevorzugter Kicker übernimmt nur per Pass, wenn er anspielbar ist
   * (nicht vor dem Ball, in Passreichweite, nicht gebunden, nicht im Abseits). Sonst kickt der Ballträger selbst.
   */
  aiKickerByPass(c: PlayerState, prefer: string[]): PlayerState {
    if (prefer.includes(c.id)) return c;
    const ok = (p: PlayerState) => !p.off && p !== c && !this.bound.has(p.id) && !this.kickOffside(p) && p.x >= c.x - 0.3 && dist(c, p) <= passRange(c)
      && this.team('h').every(h => dist(h, p) > 3);
    const k = prefer.map(id => this.P(id)).find(ok);
    if (!k) return c;
    // Die 10 steht sonst versetzt; für einen Kick lässt sie sich tief hinter die 9 fallen (Platz und Zeit für den Kick)
    if (k.n === 10 && c.n === 9 && Math.abs(k.y - c.y) > 4) {
      const pocket = inField({ x: c.x + POCKET_DEPTH, y: c.y + (k.y > c.y ? 2 : -2) });
      this.anim(Math.max(350, (dist(k, pocket) / k.spd) * 1000), [[k, pocket]]);
      this.log(`Gast Nr. 10 ${k.name} lässt sich tief hinter die 9 fallen, um Platz für den Kick zu haben.`);
    }
    const dd = dist(c, k);
    this.anim(300 + dd * 22, [], { to: { x: k.x + 0.9, y: k.y - 0.9 }, h: 0.12 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.log(`Gast Nr. ${c.shirt ?? c.n} passt ${Math.round(dd)} m auf Nr. ${k.shirt ?? k.n} ${k.name}, der kicken soll.`);
    return k;
  }

  /** Kick des Gasts aus dem Spiel: Befreiung zur Seitenlinie, hoher Kick zum Erobern oder langer Raumkick. */
  aiKick(k: PlayerState, at: Vec, force?: KickKind): void {
    // Im offenen Spiel kickt, wer den Ball hat. Ein Kicker (10 oder 15) übernimmt nur, wenn er anspielbar steht und angespielt wird
    const kicker = this.aiKickerByPass(k, ['g10', 'g15']);
    const ch = kickBlockChance(this.s, kicker, false, [...this.bound]);
    if (ch && this.rnd() < ch) return this.chargeDown(kicker, false, ch);
    const style = liveStyle(guestStyle(this.s), this.s, 'g'), zone = zoneOf('g', kicker.x), bf = backfield(this.s, 'g', kicker);
    const kind: KickKind = force ?? pickKick(zone, style, bf.open, kicker, this.rnd(), progressOf('g', kicker.x), hasChaser(this.s, 'g', kicker, bf.side));
    let T: Vec = kickTarget(kind, 'g', kicker, bf, () => this.rnd());
    const what = KICK_WHAT[kind];
    if (kind === 'long') {
      // Langer Kick dorthin, wo kein Heim-Spieler steht (Breite), Länge wie gewählt
      const ys = [12, 35, 58], best = ys.reduce((a, y) => (Math.min(...this.team('h').map(p => dist(p, { x: T.x, y }))) > Math.min(...this.team('h').map(p => dist(p, { x: T.x, y: a }))) ? y : a));
      T = { x: T.x, y: best + (this.rnd() - 0.5) * 10 };
    }
    this.log(`Gast in der ${ZONE_LABEL[zone]}: ${zone === 'own22' ? 'Befreiungskick.' : zone === 'ownHalf' ? 'Kick für den Raumgewinn.' : bf.open ? 'Das Hinterfeld von Rot ist offen, Kick in den freien Raum.' : 'Taktischer Kick.'}`);
    // Nur Grubber, Chip und Cross-Kick zielen bewusst bis ins Malfeld, andere Kicks sollen im Feld landen
    T = { x: clamp(T.x, kind === 'grubber' || kind === 'chip' || kind === 'cross' ? 2 : OWN_TRY + 6, 118), y: T.y };
    const grub = kind === 'grubber';
    this.stat('g', 'kicks');
    const box = what.includes('Box-Kick');
    const dd = dist(kicker, T), roll = this.d6(), tot = roll + kicker.kck + this.morale(kicker.team) + (box ? BOX_SKILL : 0) + this.trait(kicker, box ? 'box' : 'kick').bonus, diff = (box ? Math.floor(dd / 20) : 1 + Math.floor(dd / 15)) + kickSideMalus(kicker, 'g', kicker, T);
    this.ps(kicker, 'kicks'); if (tot >= diff) this.ps(kicker, 'kicksGood');
    const sc = tot - diff >= 2 ? 1.5 : tot >= diff ? 5 : box ? BOX_MISS : 11, a = this.rnd() * Math.PI * 2;
    const wd = grub ? { x: 0, y: 0 } : windDrift(this.s.wind, kicker, T);
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 0.5, W - 0.5), y: T.y + wd.y + Math.sin(a) * sc };
    this.log(`Gast Nr. ${kicker.shirt ?? kicker.n} ${kicker.name} ${what} (W6 ${roll} + Kicken ${kicker.kck}).`, 'bad');
    return this.flyAndLand(kicker, L, { grub, box: box || kind === 'chip', cross: kind === 'cross' });
  }

  /**
   * Kick abgeblockt (Charge-down): Der Ball prallt nach hinten ab und liegt frei. Wer zuerst dort ist, hat ihn.
   * Das Abblocken eines Kicks ist kein Knock-on (Law 11), das Spiel läuft weiter.
   */
  chargeDown(k: PlayerState, grub: boolean, chance: number): void {
    const opp = this.s.players.filter(p => p.team !== k.team && !p.off && !this.bound.has(p.id));
    const b = nearest(opp, k), back = k.team === 'h' ? -1 : 1;
    const spot = inField({ x: k.x + back * (3 + this.rnd() * 5), y: k.y + (this.rnd() - 0.5) * 6 });
    this.banner('ABGEBLOCKT');
    this.log(`${k.team === 'g' ? 'Gast ' : ''}Nr. ${k.shirt ?? k.n} ${k.name} will ${grub ? 'den Grubber setzen' : 'kicken'}, aber ${b.team === 'g' ? 'Gast ' : ''}Nr. ${b.shirt ?? b.n} ${b.name} blockt den Kick ab (Risiko ${Math.round(chance * 100)} %)! Der Ball prallt nach hinten.`, k.team === 'h' ? 'bad' : 'ok');
    this.explain('Charge-down: Steht ein Verteidiger nah genug am Kicker, kann er den Kick mit dem Körper oder den Armen blocken. Je näher er ist, desto größer das Risiko. Das Abblocken ist kein Knock-on (Law 11), der Ball bleibt im Spiel und gehört dem, der zuerst dort ist.');
    this.anim(450, [], { to: spot, h: 0.4 });
    const cand = this.s.players.filter(p => !p.off && !this.bound.has(p.id));
    const t = (p: PlayerState) => dist(p, spot) / p.spd + (p === k ? 0.25 : 0) + (p === b ? 0.15 : 0);
    const w = cand.reduce((a, p) => (t(p) < t(a) ? p : a));
    this.anim(Math.min(1500, Math.max(400, t(w) * 900)), [[w, spot]], { to: { x: spot.x + 0.9, y: spot.y - 0.9 }, h: 0 });
    this.hold(w.id);
    this.s.carrier = w.id;
    this.setLanes();
    if (w.team === 'h') {
      if (k.team === 'g') this.homeGains();
      this.log(`Nr. ${w.shirt ?? w.n} ${w.name} ist zuerst am Ball und sichert ihn. Deine Entscheidung!`, 'ok');
      return;
    }
    this.log(`Gast Nr. ${w.shirt ?? w.n} ${w.name} ist zuerst am Ball.`, k.team === 'h' ? 'bad' : undefined);
    if (k.team === 'h') return this.turnover(spot.x, spot.y, 'Kick abgeblockt.', true);
    return this.aiAttack(spot, 0, true);
  }

  /** 22-m-Drop-out (Law 12): das verteidigende Team kickt von seiner 22-m-Linie, der Gegner fängt. */
  dropOut(team: TeamId): void {
    this.addTime(STOP.dropout);
    // Erklärung kommt nach dem Vorteils-Check
    const why = `22-m-Drop-out (Law 12/21): Der Ball ist im Malfeld von ${team === 'h' ? 'Rot' : 'Weiß'} tot geworden, nachdem der Gegner ihn dorthin gebracht hat (oder ${team === 'h' ? 'Rot' : 'Weiß'} hat ihn dort abgelegt). Deshalb startet ${team === 'h' ? 'Rot' : 'Weiß'} mit einem Drop-Kick von der eigenen 22 neu.`;
    if (team === 'g' && this.advBackHome('Der Ball ist im Malfeld tot, Drop-out Gast.')) return;
    if (team === 'h' && this.advBackGuest('Der Ball ist im Malfeld tot, Drop-out Heim.')) return;
    this.deadBall();
    if (this.deadBallClock()) return;
    const k = this.bestKicker(team), x = team === 'h' ? MARK_LINE - 1 : OPP_22 + 1;
    this.banner('22 DROP-OUT');
    this.explain(why);
    const f = this.kickerSlot(dropOutFormation(team, this.s.players), k);
    this.anim(900, this.formationMoves(f), { to: { x: f[k.id].x + 0.9, y: f[k.id].y - 0.9 }, h: 0 });
    this.hold(k.id);
    this.s.carrier = k.id;
    this.setLanes();
    if (team === 'h') {
      this.homeGains();
      this.log(`22-m-Drop-out ${this.s.teamNames.h}: Nr. 10 ${k.name} tritt. Wähle das Ziel des Drop-Kicks.`);
      this.s.flags.restart = { kind: 'dropout', kicker: k.id };
      return;
    }
    const dir = -1;
    const T = { x: x + dir * (28 + this.rnd() * 14), y: 35 + (this.rnd() - 0.5) * 36 };
    const wd = windDrift(this.s.wind, k, T);
    this.log(`22-m-Drop-out ${this.s.teamNames[team]}: Nr. 10 ${k.name} kickt.`);
    return this.flyAndLand(k, { x: clamp(T.x + wd.x, 1, 119), y: T.y + wd.y }, { restart: true });
  }

  /** Kick-off durch Heim nach Punkten des Gasts (Law 12): Heim an der Mittellinie, der Gast fängt. */
  homeKickoff(): void {
    this.deadBall();
    if (this.deadBallClock()) return;
    const style = this.s.tactics?.kickoff ?? 'splitTop';
    const k = this.bestKicker('h'), f = this.kickerSlot(mirrorFormation(kickoffFormation(style)), k);
    this.anim(1000, this.formationMoves(f), { to: { x: f[k.id].x + 0.9, y: f[k.id].y - 0.9 }, h: 0 });
    this.setLanes();
    this.hold(k.id);
    this.s.carrier = k.id;
    this.homeGains();
    this.banner('KICK-OFF');
    this.log(`Kick-off durch ${this.s.teamNames.h}, Aufstellung ${KICKOFF_TEXT[style]}. Wähle das Ziel des Drop-Kicks.`);
    this.s.flags.restart = { kind: 'kickoff', kicker: k.id };
  }

  /**
   * Eigener Kick-off oder 22-m-Drop-out als Drop-Kick (Law 12): Der Ball springt vor dem Treffen auf.
   * Malus gegenüber einem Kick aus der Hand: kürzere Reichweite, −1 in der Probe, größere Streuung,
   * und bei einer natürlichen 1 verspringt der Ball beim Aufsetzen.
   */
  restartKick(rs: { kind: 'kickoff' | 'dropout'; kicker: string }, aim: Vec): void {
    const k = this.P(rs.kicker), ko = rs.kind === 'kickoff';
    const T = inField(stepToward(k, aim, dropKickRange(k)));
    T.y = aim.y < 0 || aim.y > H ? clamp(aim.y, -2, H + 2) : T.y;
    const dd = dist(k, T);
    const r = this.duel({
      pa: k,
      title: ko ? 'Kick-off (Drop-Kick)' : '22-m-Drop-out (Drop-Kick)',
      a: { who: `Nr. ${k.shirt ?? k.n} ${k.name}`, stat: 'Kicken−1 (Drop-Kick)', bonus: k.kck - DROP_MALUS },
      b: { who: 'Wind & Distanz', stat: 'Distanz', bonus: Math.floor(dd / 15) },
      tie: 'a', win: 'Sauber getroffen!', lose: 'Der Drop-Kick verzieht.',
    });
    let sc = r.ta - r.tb >= 2 ? 2 : r.win ? 5 : 10;
    if (r.ra === 1) {
      sc += 8;
      this.log('Der Ball verspringt beim Aufsetzen: Der Drop-Kick wird ungenau.', 'bad');
    }
    const wd = windDrift(this.s.wind, k, T), a = this.rnd() * Math.PI * 2;
    const L = { x: clamp(T.x + wd.x + Math.cos(a) * sc, 1, 119), y: T.y + wd.y + Math.sin(a) * sc };
    this.log(`Nr. ${k.shirt ?? k.n} tritt den ${ko ? 'Kick-off' : 'Drop-out'} ${Math.round(dd)} m${sc > 3 ? `, ${Math.round(sc)} m neben das Ziel` : ''}.`);
    if (ko && L.y >= 0 && L.y <= H && L.x < HALFWAY + 10) return this.shortKickoff(k, L);
    if (!ko && L.x <= MARK_LINE) {
      this.anim(1200, [], { to: L, h: 2 });
      return this.scrum(MARK_LINE, 35, 'g', 'Der Drop-out überquert die 22-m-Linie nicht (Law 12).');
    }
    if (ko && (L.y < 0 || L.y > H)) {
      this.anim(1500, [], { to: { x: L.x, y: clamp(L.y, -1.5, H + 1.5) }, h: 3 });
      return this.scrum(HALFWAY, 35, 'g', 'Der Kick-off geht direkt ins Aus (Law 12).');
    }
    return this.flyAndLand(k, L, { restart: true });
  }

  /**
   * Flug und Landung eines Kicks. Wer den Landepunkt rechtzeitig erreicht (Tempo, Reaktionszeit, Flugzeit), fängt.
   * Erreicht ihn niemand, springt der Ball auf und rollt je nach Kickstärke und Aufsprung weiter (bounce).
   */
  flyAndLand(k: PlayerState, L: Vec, o: { free?: boolean; pen?: boolean; restart?: boolean; grub?: boolean; cross?: boolean; box?: boolean; decided?: boolean; letGo?: boolean }): void {
    const kt = k.team, dir = kt === 'h' ? 1 : -1, kx = k.x, from = { x: k.x, y: k.y };
    // Law 21.11: Langer Kick von Weiß Richtung Rot-Malfeld. Rot darf den Ball fangen oder ihn ins Aus gehen lassen.
    // Die Wahl gibt es nur, wenn der Ball wirklich tot werden kann und das Rot einen Vorteil bringt (Scrum am weit entfernten Abstoßpunkt).
    if (kt === 'g' && !o.restart && !o.decided && !o.free && !o.pen && L.y >= 0 && L.y <= H) {
      const lg = this.letGoOption(k, L, o);
      if (lg) {
        this.s.flags.letGo = lg;
        this.s.ball = { x: k.x, y: k.y, held: null };
        const c = this.P(lg.catcher);
        this.log(`Der Kick fliegt Richtung Rot-Malfeld (Landepunkt ${Math.round(Math.max(0, L.x - OWN_TRY))} m vor der Mallinie). Nr. ${c.shirt ?? c.n} ${c.name} kann fangen, oder Rot lässt den Ball ins Aus gehen (~${Math.round(lg.chance * 100)} %). Deine Entscheidung!`);
        return;
      }
    }
    // Kick-offs und Drop-outs werden hoch getreten: längere Flugzeit, die Jäger können den Ball erreichen
    const high = !!o.restart || !!o.cross || !!o.box;
    // Box-Kick: so hoch wie möglich für die geplante Entfernung, damit die Jäger unter den Ball kommen
    // Flugkurve nach Physik: je weiter der Kick im Verhältnis zur Kickweite, desto flacher (Grubber rollt flach)
    const dd = dist(k, L), rmax = o.restart ? dropKickRange(k) : kickRange(k) + (o.free || o.pen ? 15 : 0);
    const arc: KickArc = o.restart ? 'restart' : o.box ? 'box' : o.cross ? 'cross' : o.pen || o.free ? 'touch' : 'punt';
    const fl = o.grub ? null : kickFlight(dd, rmax, arc);
    const T = fl ? fl.T : 0.35 + dd / 60;
    if (fl && dd >= 8) this.log(`Flugkurve: ${fl.angle}° Abflugwinkel, ${String(Math.round(fl.T * 10) / 10).replace('.', ',')} s in der Luft, bis ${Math.round(fl.apex)} m hoch.`);
    const out = L.y < 0 || L.y > H;
    // Abseits beim Kick (Law 10): Mitspieler vor dem Kicker dürfen den Ball nicht spielen
    const offs = new Set(this.team(kt).filter(p => p !== k && !p.off && (p.x - kx) * dir > 0.5).map(p => p.id));
    const active = this.s.players.filter(p => !p.off && p !== k);
    // Box-Kick (Law 10.7, 15): Der Ruck ist mit dem Kick vorbei und löst sich auf. Die 9 läuft ihrem Kick hinterher und
    // stellt die Spieler aus dem Ruck, an denen sie vorbeiläuft, wieder onside; sie rücken mit der Jagdlinie auf.
    let nineTo: Vec | null = null;
    if (o.box && !out) {
      const run = Math.max(0, T - REACT) * k.spd * 0.8;
      nineTo = inField({ x: kx + dir * run, y: k.y + clamp(L.y - k.y, -3, 3) });
      const freed = [...offs].map(id => this.P(id)).filter(p => (p.x - kx) * dir <= run - 0.5);
      for (const p of freed) offs.delete(p.id);
      const own = [...this.bound].filter(id => this.P(id).team === kt).length;
      this.bound = new Set(); this.s.flags.bound = null;
      this.log(`Der Ruck löst sich auf: ${own ? `Die ${own} Spieler aus dem Ruck` : 'Die Stürmer'} rücken mit der Jagdlinie auf${freed.length ? `, Nr. ${k.shirt ?? k.n} läuft hinterher und stellt ${freed.length === 1 ? `Nr. ${freed[0].shirt ?? freed[0].n}` : `${freed.length} Spieler`} wieder onside` : ''}.`, kt === 'h' ? 'ok' : 'bad');
    }
    // Ein Kick des Gegners hebt ein bestehendes Abseits auf (Law 10.7); neu im Abseits sind die Spieler vor diesem Kicker
    this.s.flags.kickOff = !o.restart && offs.size ? { team: kt, ids: [...offs] } : null;
    if (this.s.flags.kickOff) {
      const ids = [...offs].map(id => `Nr. ${this.P(id).shirt ?? this.P(id).n}`);
      this.explain(`Abseits nach dem Kick (Law 10): ${kt === 'h' ? 'Rot' : 'Weiß'} ${ids.length > 4 ? `${ids.length} Spieler` : ids.join(', ')} ${ids.length === 1 ? 'stand vor dem Kicker. Er darf nicht zum Ball laufen, muss aus 10 m um den Fänger heraus und ist erst wieder im Spiel, wenn der Kicker oder ein Mitspieler von hinten an ihm vorbeiläuft' : 'standen vor dem Kicker. Sie dürfen nicht zum Ball laufen, müssen aus 10 m um den Fänger heraus und sind erst wieder im Spiel, wenn der Kicker oder ein Mitspieler von hinten an ihnen vorbeiläuft'}. Laufen oder Passen des Gegners hebt das nicht auf, ein Kick des Gegners schon.`);
    }
    // Wer ist rechtzeitig am Landepunkt? Bei gleicher Zeit hat das fangende (nicht kickende) Team Vorrang.
    const need = (p: PlayerState, pt: Vec) => REACT + Math.max(0, dist(p, pt) - 1.5) / p.spd;
    let best: PlayerState | null = null, bt = 1e9;
    // Bester Fänger je Team (für den Luftkampf beim Kick-off)
    const first: Partial<Record<TeamId, { p: PlayerState; t: number }>> = {};
    if (!out && !o.grub) {
      for (const p of active) {
        if (offs.has(p.id)) continue;
        // Rot lässt den Ball bewusst ins Aus gehen: niemand von Rot spielt ihn
        if (o.letGo && p.team !== kt) continue;
        const t = need(p, L) - (p.team !== kt ? 0.05 : 0);
        if (t <= T && t < bt) { bt = t; best = p; }
        if (t <= T && (!first[p.team] || t < first[p.team]!.t)) first[p.team] = { p, t };
      }
    }
    const rec = first[kt === 'h' ? 'g' : 'h']?.p;
    // Kick-off und Drop-out: Die Spieler auf der Seite, zu der gekickt wird, sprinten sofort dem Ball hinterher
    // (Flügel und Fullback bleiben hinten und decken den Raum). Wer rechtzeitig unter dem Ball ist, geht in den Luftkampf:
    // je weiter der Kick (längerer Weg) und je flacher (kürzere Flugzeit), desto seltener
    const koRush = o.restart && !out ? active.filter(p => p.team === kt && !offs.has(p.id) && p.n !== 11 && p.n !== 14 && p.n !== 15 && Math.abs(p.y - L.y) <= KO_RUSH_W) : [];
    const koFirst = koRush.map(p => ({ p, t: need(p, L) })).filter(x => x.t <= T).sort((a, b) => a.t - b.t)[0];
    const chase = o.restart ? koFirst?.p : first[kt]?.p;
    // Beim Neustart erreicht vom kickenden Team nur ein Jäger den Ball, Flügel und Fullback bleiben hinten
    if (o.restart && best?.team === kt && !koRush.includes(best)) best = chase ?? null;
    if (koRush.length) this.log(`${kt === 'h' ? 'Rot' : 'Weiß'} jagt den Neustart: ${koRush.map(p => `Nr. ${p.shirt ?? p.n}`).join(', ')} sprinten zum Ball${chase ? `, Nr. ${chase.shirt ?? chase.n} ist rechtzeitig unter dem Ball` : ', aber niemand kommt rechtzeitig an'}. Flügel und Fullback bleiben hinten.`, kt === 'h' ? 'ok' : 'bad');
    let lifted = false;
    if (high && rec) {
      // 2er-Pod: Steht ein Mitspieler dicht beim Fänger, hebt er ihn (+1 im Luftkampf)
      lifted = !!o.restart && active.some(q => q !== rec && q.team === rec.team && q.n <= 8 && dist(q, rec) <= 2.5);
      best = rec;
    }
    // Nicht alle laufen zum Ball: Nur die nächsten Spieler beider Teams gehen hin (Unterstützer beim Fänger, Jäger beim Kicker),
    // der Rest stellt sich breit und gestaffelt für die nächsten Spielzüge auf bzw. bildet die Jagdlinie
    const near = (team: TeamId, n: number, skip: (p: PlayerState) => boolean) =>
      new Set(active.filter(p => p.team === team && p !== best && p !== chase && !skip(p)).sort((a, b) => dist(a, L) - dist(b, L)).slice(0, n).map(p => p.id));
    const recTeam: TeamId = kt === 'h' ? 'g' : 'h';
    const helpers = near(recTeam, 3, () => false), chasers = near(kt, 3, p => offs.has(p.id));
    // Jeder Kick wird gejagt (Law 10): Die zwei schnellsten Spieler, die nicht im Abseits stehen, laufen dem Ball hinterher,
    // der erste bis unter den Ball. Beim Box-Kick geht er in den Luftkampf
    // Box-Kick: Erster Jäger ist ein Flügel (der onside Flügel, der am schnellsten unter dem Ball ist), der zweite der nächstschnellste.
    // Fullback und der andere Flügel bleiben tief und decken den Raum gegen den Konter.
    const onside = (p: PlayerState) => p.team === kt && !offs.has(p.id);
    const byNeed = (a: PlayerState, b: PlayerState) => need(a, L) - need(b, L);
    const wingChase = o.box && !out ? active.filter(p => onside(p) && (p.n === 11 || p.n === 14)).sort(byNeed)[0] : undefined;
    const backWing = wingChase ? active.find(p => p.team === kt && (p.n === 11 || p.n === 14) && p !== wingChase) : undefined;
    const boxChase = !out && !o.grub && !o.restart
      ? (wingChase ? [wingChase, ...active.filter(p => onside(p) && p !== wingChase && p !== backWing && p.n !== 15).sort(byNeed).slice(0, 1)]
        : active.filter(p => onside(p) && p.n !== 15).sort(byNeed).slice(0, 2))
      : [];
    const boxCover = new Set(o.box ? [backWing, active.find(p => p.team === kt && p.n === 15)].filter((p): p is PlayerState => !!p && !boxChase.includes(p)).map(p => p.id) : []);
    if (boxChase.length) {
      for (const p of boxChase) chasers.delete(p.id);
      for (const id of boxCover) chasers.delete(id);
      if (o.box) this.log(`${boxChase.map(p => `Nr. ${p.shirt ?? p.n} ${p.name}`).join(' und ')} ${boxChase.length > 1 ? 'jagen' : 'jagt'} dem Box-Kick hinterher${boxCover.size ? `, ${[...boxCover].map(id => `Nr. ${this.P(id).shirt ?? this.P(id).n}`).join(' und ')} ${boxCover.size > 1 ? 'decken' : 'deckt'} den Raum dahinter` : ''}.`, kt === 'h' ? 'ok' : 'bad');
    }
    // Offenes Spiel (Überkick): Die zwei nächsten Mitspieler des Fängers laufen sich schon im Flug auf seiner Höhe anspielbar frei,
    // links und rechts etwas hinter ihm (der Pass muss nach hinten gehen). Andere Spieler übernehmen ihre bisherigen Positionen
    // und decken den Raum gegen einen Konter ab.
    const support = new Map<string, Vec>(), cover = new Map<string, Vec>();
    const catcher = first[recTeam]?.p;
    if (catcher && !o.restart && !o.grub) {
      // Anspielbar ist nur, wer im Flug auf Höhe des Fängers oder dahinter kommt: Spieler weit vor dem Fänger scheiden aus
      const reach = (p: PlayerState) => Math.max(0, T - REACT) * p.spd * 0.95;
      const ahead = (p: PlayerState) => Math.max((L.x - p.x) * dir - reach(p), dist(p, L) - reach(p) - 2);
      const sup = active.filter(p => p.team === recTeam && p !== catcher && p.n !== 9 && !offs.has(p.id) && ahead(p) <= SUPPORT_BACK)
        .sort((a, b) => dist(a, L) - dist(b, L)).slice(0, 2);
      const room = (y: number) => y >= 4 && y <= H - 4;
      const sides: number[] = sup.map(q => (q.y >= L.y ? 1 : -1));
      if (sides.length === 2 && sides[0] === sides[1]) sides[1] = -sides[0];
      sup.forEach((q, i) => {
        let side = sides[i];
        if (!room(L.y + side * SUPPORT_W)) side = -side;
        const wide = sup.length === 2 && !room(L.y + sides[1 - i] * SUPPORT_W) ? 2 : 1;
        support.set(q.id, inField({ x: L.x + dir * SUPPORT_BACK, y: clamp(L.y + side * SUPPORT_W * wide, 3, H - 3) }));
        helpers.delete(q.id);
      });
      const free = active.filter(p => p.team === recTeam && p !== catcher && !support.has(p.id) && !helpers.has(p.id) && p.n !== 9 && !offs.has(p.id));
      for (const q of sup) {
        const c = free.filter(p => !cover.has(p.id)).sort((a, b) => dist(a, q) - dist(b, q))[0];
        if (c) cover.set(c.id, { x: q.x, y: q.y });
      }
      if (sup.length) this.log(`${recTeam === 'h' ? 'Rot' : 'Weiß'}: ${sup.map(q => `Nr. ${q.shirt ?? q.n}`).join(' und ')} ${sup.length === 1 ? 'bietet sich' : 'bieten sich'} neben Nr. ${catcher.shirt ?? catcher.n} an${cover.size ? `, ${[...cover.keys()].map(id => `Nr. ${this.P(id).shirt ?? this.P(id).n}`).join(' und ')} ${cover.size === 1 ? 'deckt' : 'decken'} den Raum dahinter ab` : ''}.`);
    }
    // Jagdlinie des kickenden Teams (Kick aus dem Spiel): Die übrigen Spieler fächern sich quer über das Feld auf, rund um den
    // Landepunkt und bis zur nahen Seitenlinie, damit der Fänger nicht außen durchläuft. Reihenfolge nach Breite (keine Kreuzungen).
    const fan = new Map<string, number>();
    if (!out && !o.restart && !o.grub) {
      const line = active.filter(p => p.team === kt && p.n !== 15 && p !== k && !offs.has(p.id) && !boxChase.includes(p) && !boxCover.has(p.id) && !chasers.has(p.id) && p !== best)
        .sort((a, b) => a.y - b.y);
      if (line.length) {
        const half = Math.max(16, line.length * 3.2);
        let lo = clamp(L.y - half, 4, H - 4), hi = clamp(L.y + half, 4, H - 4);
        if (L.y < 22) lo = 4; if (L.y > H - 22) hi = H - 4;
        // Außen nicht offen lassen: Die nahe Seitenlinie bekommt immer einen Mann
        line.forEach((p, i) => fan.set(p.id, line.length === 1 ? L.y : lo + ((hi - lo) * i) / (line.length - 1)));
      }
    }
    const moves: [PlayerState, Vec][] = active.map(p => {
      // Fänger und (beim Luftkampf) der Jäger laufen unter den Ball
      const contest = high && !!rec && p === chase;
      if (boxChase[0] === p && !contest) return [p, inField(stepToward(p, { x: L.x - dir * 0.7, y: L.y }, p.spd * T * 0.95))] as [PlayerState, Vec];
      if (boxChase[1] === p) return [p, inField(stepToward(p, { x: L.x - dir * 2.5, y: L.y + (p.y >= L.y ? 2 : -2) }, p.spd * T * 0.95))] as [PlayerState, Vec];
      if (best === p) return [p, inField(L)] as [PlayerState, Vec];
      if (contest) return [p, inField({ x: L.x + dir * 0.7, y: L.y })] as [PlayerState, Vec];
      let toward: Vec;
      const side = p.y >= L.y ? 1 : -1;
      if (support.has(p.id)) toward = support.get(p.id)!;
      else if (cover.has(p.id)) toward = cover.get(p.id)!;
      else if (helpers.has(p.id)) toward = { x: L.x + dir * 2.5, y: L.y + side * 2.5 };
      // Die 9 des fangenden Teams läuft zum Fänger, um nach dem nächsten Kontakt den Ball zu spielen
      else if (p.team === recTeam && p.n === 9 && !offs.has(p.id)) toward = { x: L.x + dir * 3, y: L.y };
      else if (koRush.includes(p)) {
        // Neustart-Jäger: volles Tempo zum Landepunkt, gestaffelt um den Ball
        const i = koRush.indexOf(p);
        return [p, inField(stepToward(p, { x: L.x - dir * (1.5 + (i % 3)), y: L.y + side * (1 + (i % 2) * 2) }, p.spd * Math.max(0, T - REACT)))] as [PlayerState, Vec];
      }
      else if (o.restart && p.team === kt && (p.n === 11 || p.n === 14)) toward = { x: L.x - dir * 18, y: clamp(p.y, 6, H - 6) };
      else if (boxCover.has(p.id)) toward = p.n === 15 ? { x: L.x - dir * 30, y: (35 + L.y) / 2 } : { x: L.x - dir * 20, y: clamp(p.y, 8, H - 8) };
      else if (chasers.has(p.id)) toward = { x: L.x - dir * 4, y: L.y + side * 3 };
      else if (p.team === recTeam) {
        // Fangendes Team: breit aufgestellt, Stürmer näher, Backs diagonal tiefer, Fullback ganz hinten
        const wide = Math.abs(p.y - L.y);
        const depth = p.n === 15 ? 22 : p.n <= 8 ? 5 : clamp(8 + wide * 0.3, 8, 18);
        toward = { x: L.x + dir * depth, y: clamp(L.y + (p.y - L.y) * 1.15, 3, 67) };
      } else {
        // Kickendes Team: Jagdlinie quer über das Feld, der Fullback bleibt tief
        toward = p.n === 15 ? { x: L.x - dir * 30, y: (35 + L.y) / 2 } : { x: L.x - dir * (3 + Math.min(6, Math.abs((fan.get(p.id) ?? p.y) - L.y) * 0.12)), y: fan.get(p.id) ?? clamp(p.y, 3, 67) };
        // Die Jagdlinie läuft weiter, während der Fänger den Ball sichert (etwa eine halbe Sekunde)
        if (fan.has(p.id)) return [p, inField(stepToward(p, toward, p.spd * (T + CHASE_EXTRA) * 0.95))] as [PlayerState, Vec];
      }
      if (offs.has(p.id)) {
        // Abseits (Law 10.4): nicht zum Ball oder nach vorn laufen. Wer im 10-m-Kreis um den Landepunkt steht, geht sofort heraus,
        // alle anderen bleiben stehen, bis sie wieder onside sind (Kicker oder ein onside Mitspieler läuft an ihnen vorbei)
        const d = dist(p, L) || 1;
        if (d >= 10.5) return [p, { x: p.x, y: p.y }] as [PlayerState, Vec];
        const away = { x: L.x + ((p.x - L.x) / d) * 10.5 - dir * 2, y: L.y + ((p.y - L.y) / d) * 10.5 };
        return [p, inField(stepToward(p, away, p.spd * Math.max(0, T - REACT) * 0.9))] as [PlayerState, Vec];
      }
      return [p, inField(stepToward(p, toward, p.spd * T * 0.95))] as [PlayerState, Vec];
    });
    if (nineTo) moves.push([k, nineTo]);
    const shown = out ? { x: L.x, y: clamp(L.y, -FAR_TOUCH - 2, H + FAR_TOUCH + 2) } : L;
    this.anim(Math.max(700, 500 + T * 700), moves, { to: shown, h: fl ? clamp(fl.apex / 6, 0.5, 2.6) : 0.15 });
    if (out) return this.directTouch(k, from, L, o);
    this.kickOnside();
    // 10-m-Regel (Law 10.4): Wer es nicht rechtzeitig aus dem 10-m-Kreis um den Fänger schafft und dort bleibt, wird bestraft
    const ko = this.s.flags.kickOff;
    if (ko && best && best.team !== kt) {
      const in10 = ko.ids.map(id => this.P(id)).filter(p => dist(p, L) < 10).sort((a, b) => dist(a, L) - dist(b, L))[0];
      if (in10 && this.rnd() < TEN_M_FOUL * foulFactor(disOf(in10))) {
        const why = FOUL.tenMetre(kt === 'g' ? 'Gast' : 'Heim', in10);
        if (kt === 'g') this.advHome(L, why); else this.advGuest(L, why);
      }
    }
    if (high && rec && chase) {
      // Luftkampf (Law 12 beim Restart, beim Cross-Kick im offenen Spiel): Fänger springt (ggf. gehoben) gegen den heranlaufenden Jäger
      const r = this.duel({
        title: 'Luftkampf', pa: rec, pb: chase,
        a: { team: rec.team, who: `${this.s.teamNames[rec.team]} Nr. ${rec.shirt ?? rec.n} ${rec.name}${lifted ? ' (gehoben)' : ''}`, stat: lifted ? 'Fangen+Größe+Heben' : 'Fangen+Größe', bonus: rec.fng + jumpBonus(rec) + (lifted ? 1 : 0) },
        b: { team: chase.team, who: `${this.s.teamNames[chase.team]} Nr. ${chase.shirt ?? chase.n} ${chase.name} (Jäger)`, stat: 'Fangen+Größe', bonus: chase.fng + jumpBonus(chase) },
        tie: 'a', win: 'Der Fänger holt sich den Ball!', lose: o.cross ? 'Der Jäger fängt den Cross-Kick!' : 'Der Jäger erobert den Kick-off!',
      });
      this.log(`Luftkampf ${o.cross ? 'beim Cross-Kick' : 'beim Neustart'}: Nr. ${rec.shirt ?? rec.n} gegen Jäger Nr. ${chase.shirt ?? chase.n}.`);
      const w = r.win ? rec : chase;
      this.hold(w.id);
      return this.gathered(w, k, L, 'secured', !!o.restart);
    }
    if (best) {
      const res = this.catchBall(best, L);
      return this.gathered(best, k, L, res, o.restart);
    }
    if (o.letGo) this.log('Rot lässt den Ball fallen und hofft, dass er im Malfeld ins Aus geht.');
    return this.bounce(k, from, L, T, offs, o);
  }

  /**
   * Law 18: Hat das kickende Team den Ball selbst in die eigene 22 (half = Hälfte) gebracht, etwa durch einen Pass oder Lauf zurück?
   * Heim: über mehrere Züge gemerkt (bis Ruck/Tackling dort oder neuer Ballbesitz) und innerhalb des Zugs; Gast: innerhalb der Angriffsphase.
   */
  carriedBack(kt: TeamId, fromX: number, half: boolean): boolean {
    const sq = this.seqStart?.team === kt ? this.seqStart : null;
    if (kt === 'h') {
      const line = half ? HALFWAY : MARK_LINE;
      return !!(half ? this.s.flags.takenHalf : this.s.flags.taken22) || (!!sq && !this.newPossession && sq.x > line && fromX <= line);
    }
    const line = half ? HALFWAY : OPP_22;
    return !!sq && sq.x < line && fromX >= line;
  }

  /** Kick direkt ins Aus (Law 18): Lineout-Ort je nach eigener 22 und ob der Ball in die 22 zurückgebracht wurde. */
  directTouch(k: PlayerState, from: Vec, L: Vec, o: { free?: boolean; pen?: boolean; restart?: boolean }): void {
    const kt = k.team, opp: TeamId = kt === 'h' ? 'g' : 'h', side = L.y < 0 ? 0 : H;
    // Weit ins Publikum gekickt: Der Ball ist weg, ein schneller Einwurf ist nicht möglich (Law 18 verlangt denselben Ball)
    const far = L.y < -FAR_TOUCH || L.y > H + FAR_TOUCH;
    if (far && !o.pen && !o.restart) this.log('Der Ball fliegt weit über die Seitenlinie ins Publikum: kein schneller Einwurf, das Spiel beruhigt sich.');
    if (o.restart) return this.scrum(kt === 'h' ? HALFWAY + 10 : HALFWAY - 10, 35, opp, 'Der Restart-Kick geht direkt ins Aus.');
    if (o.pen) { this.log('Penalty ins Aus: Lineout mit eigenem Einwurf.', kt === 'h' ? 'ok' : 'bad'); return this.lineout(L.x, side, kt, `Kick to Touch nach einem Penalty (Law 20): Wer einen Penalty ins Aus kickt, behält den Ball und wirft selbst ein. So kann ${kt === 'h' ? 'Rot' : 'Weiß'} Raum gewinnen, ohne den Ballbesitz abzugeben. Die Lineout wird gebildet: Die Angreifer stehen hinter der Marke, die Verteidiger an der Seitenlinie, ein schneller Einwurf ist nicht möglich.`); }
    // Crossing-Punkt auf der Seitenlinie
    const cy = side, t = (cy - from.y) / ((L.y - from.y) || 1e-9), cx = clamp(from.x + (L.x - from.x) * clamp(t, 0, 1), 1, 119);
    const in22 = kt === 'h' ? from.x <= MARK_LINE : from.x >= OPP_22;
    const back = this.carriedBack(kt, from.x, false);
    const gain = in22 && !back;
    // Ohne Raumgewinn: Lineout auf Höhe des Kicks oder wo der Ball ins Aus ging, je nachdem was näher an der eigenen Mallinie liegt
    const lx = gain ? cx : kt === 'h' ? Math.min(from.x, cx) : Math.max(from.x, cx);
    if (gain) this.log('Direkt ins Aus aus der eigenen 22: Raumgewinn zählt, Lineout, wo der Ball ins Aus ging.');
    else if (in22 && back) {
      this.log(`Direkt ins Aus, aber ${this.s.teamNames[kt]} hat den Ball selbst in die eigene 22 gebracht: kein Raumgewinn, Lineout auf Höhe des Kicks (Law 18).`, kt === 'h' ? 'bad' : 'ok');
      return this.lineout(lx, side, opp, `Kick direkt ins Aus, aber der Ball wurde vom kickenden Team selbst in die eigene 22 gebracht, etwa durch einen Pass oder Lauf zurück (Law 18): Dann zählt der Raumgewinn nicht, die Lineout ist auf Höhe des Kicks. Der Gegner wirft ein.`, !far);
    }
    else this.log('Direkt ins Aus von außerhalb der eigenen 22: kein Raumgewinn, Lineout auf Höhe des Kicks (Law 18).', kt === 'h' ? 'bad' : 'ok');
    return this.lineout(lx, side, opp, gain
      ? `Kick direkt ins Aus aus der eigenen 22 (Law 18): Der Raumgewinn zählt, die Lineout ist dort, wo der Ball ins Aus ging. Der Gegner wirft ein, weil ${kt === 'h' ? 'Rot' : 'Weiß'} zuletzt am Ball war.`
      : `Kick direkt ins Aus von außerhalb der eigenen 22 (Law 18): Ohne Aufsprung im Feld gibt es keinen Raumgewinn, die Lineout ist auf Höhe des Kicks. Der Gegner wirft ein.`, !far);
  }

  /**
   * Option „ins Aus gehen lassen“ (Law 21.11): Nur wenn ein Rot-Spieler den Kick fangen könnte, der Ball tief Richtung
   * Malfeld fliegt, der Abstoßpunkt mindestens 20 m weiter vorn liegt (Scrum dort ist ein Vorteil) und der Ball mit
   * mindestens 25 % unberührt im Malfeld tot wird. Die Chance wird mit eigenem Zufall geschätzt (ändert das Spiel nicht).
   */
  letGoOption(k: PlayerState, L: Vec, o: { grub?: boolean }): NonNullable<MatchState['flags']['letGo']> | null {
    if (L.x > OWN_TRY + LETGO_DEPTH || k.x - L.x < LETGO_GAIN) return null;
    const dd = dist(k, L), T = o.grub ? 0.35 + dd / 60 : clamp(0.7 + dd / 40, 0.8, 2.2);
    const need = (p: PlayerState) => REACT + Math.max(0, dist(p, L) - 1.5) / p.spd;
    const catcher = this.team('h').filter(p => !p.off && need(p) <= T).sort((a, b) => need(a) - need(b))[0];
    if (!catcher) return null;
    // Jäger von Weiß (nicht im Abseits) laufen während des Flugs zum Landepunkt
    const chasers = this.team('g').filter(p => p !== k && !p.off && p.x - k.x <= 0.5).map(p => ({ p, at: stepToward(p, L, p.spd * T * 0.95) }));
    const rng = new Rng((this.s.seed * 7919 + this.s.phase * 104729 + Math.round(L.x * 13 + L.y * 17)) | 0);
    const d0 = dist(k, L) || 1, ux = (L.x - k.x) / d0, uy = (L.y - k.y) / d0;
    const fwdP = bounceForward(k.kck);
    let dead = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const { ang, roll } = bounceRoll(fwdP, bounceBase(d0, T, o.grub), () => rng.next());
      const vx = ux * Math.cos(ang) - uy * Math.sin(ang), vy = ux * Math.sin(ang) + uy * Math.cos(ang), Tr = 0.25 + roll / 18;
      for (let j = 1; j <= 20; j++) {
        const f = j / 20, pt = { x: L.x + vx * roll * f, y: L.y + vy * roll * f };
        if (pt.x <= 0 || ((pt.y <= 0 || pt.y >= H) && pt.x <= OWN_TRY)) { dead++; break; }
        if (pt.y <= 0 || pt.y >= H) break;
        const tb = Tr * (1 - Math.sqrt(1 - f)) + 0.15;
        if (chasers.some(c => REACT + Math.max(0, dist(c.at, pt) - 1) / c.p.spd <= tb)) break;
      }
    }
    const chance = dead / N;
    if (chance < LETGO_MIN) return null;
    return { kicker: k.id, from: { x: k.x, y: k.y }, to: { x: L.x, y: L.y }, catcher: catcher.id, chance, grub: o.grub };
  }

  /** Law 21.11: Ball vom Gegner ins Malfeld gekickt und tot. Rot wählt selbst, Weiß (KI) nimmt das Scrum, wenn der Abstoßpunkt weit weg ist. */
  deadKick(def: TeamId, from: Vec): void {
    // Lief ein Vorteil für das kickende Team, ist er mit dem toten Ball nicht entstanden: zurück zur ursprünglichen Sanktion
    if (def === 'h' && this.advBackGuest('Der Ball ist im Rot-Malfeld tot.')) return;
    if (def === 'g' && this.advBackHome('Der Ball ist im Weiß-Malfeld tot.')) return;
    this.deadBall();
    const why = `Law 21.11: ${def === 'h' ? 'Weiß' : 'Rot'} hat den Ball ins Malfeld des Gegners gekickt, dort ist er ohne Berührung tot geworden. Das verteidigende Team wählt: Scrum mit eigenem Einwurf dort, wo gekickt wurde, oder 22-m-Drop-out.`;
    this.explain(why);
    if (def === 'h') {
      this.s.flags.deadChoice = { x: from.x, y: from.y };
      this.log(`Der Ball geht im Rot-Malfeld ins Aus. Rot wählt: Scrum ${fieldPos(from.x)} (Abstoßpunkt) oder 22-m-Drop-out.`, 'ok');
      return;
    }
    // Weiß verteidigt: Scrum, wenn der Abstoßpunkt außerhalb der eigenen 22 liegt
    if (from.x < OPP_22) {
      this.log(`Der Ball geht im Weiß-Malfeld ins Aus. Weiß wählt das Scrum am Abstoßpunkt.`, 'bad');
      return this.scrum(from.x, from.y, 'g', 'Der Ball ist im Weiß-Malfeld ins Aus gegangen, Weiß wählt das Scrum am Abstoßpunkt.', false);
    }
    this.log('Der Ball geht im Weiß-Malfeld ins Aus. Weiß wählt den 22-m-Drop-out.', 'bad');
    return this.dropOut('g');
  }

  /** Ball wurde gefangen oder aufgenommen: Malfeld, Knock-on, Ballbesitz. */
  gathered(p: PlayerState, k: PlayerState, at: Vec, res: CatchResult, restart = false): void {
    const kt = k.team;
    if (res === 'knock') {
      // Knock-on (Law 11): Nimmt ein Gegner den Ball direkt auf, läuft Vorteil (sonst Scrum)
      const opp: TeamId = p.team === 'h' ? 'g' : 'h';
      const why = `${p.team === 'g' ? 'Gast ' : ''}Nr. ${p.shirt ?? p.n} lässt den Ball fallen (Knock-on)`;
      const pick = this.team(opp).filter(q => !q.off && !this.kickOffside(q) && dist(q, at) <= 5).sort((a, b) => dist(a, at) - dist(b, at))[0];
      if (!pick) return this.scrum(at.x, at.y, opp, `${why}.`);
      this.anim(Math.max(350, (dist(pick, at) / pick.spd) * 1000), [[pick, inField(at)]], { to: { x: at.x + 0.9, y: at.y - 0.9 }, h: 0 });
      this.hold(pick.id);
      this.s.carrier = pick.id;
      if (opp === 'g') { this.advGuest(at, why, 'scrum'); this.log(`Gast Nr. ${pick.shirt ?? pick.n} nimmt den Ball auf.`, 'bad'); return this.aiAttack(at, 0, true); }
      this.advHome(at, why, 'scrum');
      this.homeGains();
      this.setLanes();
      this.log(`Nr. ${pick.shirt ?? pick.n} ${pick.name} nimmt den Ball auf. Deine Entscheidung!`, 'ok');
      return;
    }
    // Malfeld (Law 21)
    if (p.team === 'h' && at.x >= TRY) return this.tryScored(p);
    if (p.team === 'g' && at.x <= OWN_TRY) return this.aiTry(p);
    if (p.team === 'g' && at.x >= TRY) { this.log(`Gast Nr. ${p.shirt ?? p.n} legt den Ball im eigenen Malfeld ab: 22-m-Drop-out für Gast (Law 21).`); return this.dropOut('g'); }
    if (p.team === 'h' && at.x <= OWN_TRY) { this.log(`Nr. ${p.shirt ?? p.n} legt den Ball im eigenen Malfeld ab: 22-m-Drop-out für Heim (Law 21).`); return this.dropOut('h'); }
    if (p.team === 'g') {
      if (kt === 'g' && this.s.flags.gadv) this.s.flags.gadv.x += at.x - k.x;
      if (kt === 'h') return this.turnover(at.x, at.y, `Gast nimmt den Kick auf (Nr. ${p.shirt ?? p.n}).`, true, true, true);
      this.log(`Gast Nr. ${p.shirt ?? p.n} sichert den eigenen Kick wieder!`, 'bad');
      this.hold(p.id);
      this.s.carrier = p.id;
      return this.aiAttack(at, 0, true);
    }
    if (kt === 'g' && this.advBackGuest(`Heim nimmt den Kick des Gasts auf.`)) return;
    // Gekickte Meter zählen nicht zum Raumgewinn des Vorteils
    if (kt === 'h' && this.s.flags.adv) this.s.flags.adv.x += at.x - k.x;
    this.hold(p.id);
    this.s.carrier = p.id;
    this.homeGains();
    this.setLanes();
    // Mark nur nach einem Kick aus dem Spiel, nicht nach Kick-off oder Drop-out
    if (kt === 'g' && res === 'clean' && p.x <= MARK_LINE && !restart) {
      this.s.flags.mark = p.id;
      this.log(`Nr. ${p.shirt ?? p.n} ${p.name} fängt sauber in der eigenen 22: Mark möglich!`, 'ok');
      return;
    }
    const pr = this.team('g').filter(g => dist(g, p) <= 3 && !this.kickOffside(g)).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (pr) {
      this.s.flags.contact = { carrier: p.id, def: pr.id };
      this.log(`Nr. ${p.shirt ?? p.n} ${p.name} hat den Ball, Gast Nr. ${pr.shirt ?? pr.n} ist sofort da. Kontakt: deine Entscheidung!`);
    } else this.log(`Nr. ${p.shirt ?? p.n} ${p.name} ${kt === 'h' ? 'sichert den Kick' : 'hat den Ball'}. Deine Entscheidung!`, 'ok');
  }

  /**
   * Aufsprung (ovaler Ball): W6 entscheidet, ob er liegen bleibt, weiterrollt, seitlich wegspringt oder zurückspringt.
   * Die Rollweite hängt von Kickweite und Kicken ab. Der erste Spieler, der den rollenden Ball erreicht, nimmt ihn auf
   * (W6 + Ballsicherheit, Mindestwert 4). Rollt er vorher ins Aus oder über die Tot-Linie, gelten Law 18 und 21.
   */
  bounce(k: PlayerState, from: Vec, L: Vec, T: number, offs: Set<string>, o: { restart?: boolean; grub?: boolean; letGo?: boolean }): void {
    const kt = k.team, opp: TeamId = kt === 'h' ? 'g' : 'h';
    const d0 = dist(from, L) || 1, ux = (L.x - from.x) / d0, uy = (L.y - from.y) / d0;
    // Physik: Beim Aufkommen bleibt die waagerechte Geschwindigkeit des Balls zum Großteil erhalten, Gras und Reibung bremsen ihn.
    // Ein flacher, langer Kick (oder Grubber) rollt weit nach vorn, ein hoher Kick (Box-Kick, Up-and-under) kommt steil herunter
    // und bleibt fast liegen. Der ovale Ball verspringt, aber zurück geht es höchstens ein, zwei Meter.
    const fwdP = bounceForward(k.kck), { ang, roll, how } = bounceRoll(fwdP, bounceBase(d0, T, o.grub), () => this.rnd());
    const vx = ux * Math.cos(ang) - uy * Math.sin(ang), vy = ux * Math.sin(ang) + uy * Math.cos(ang);
    this.log(`Niemand ist rechtzeitig da: Der Ball kommt auf und ${how} (nach vorn: ${Math.round(fwdP * 100)} % bei Kicken ${k.kck}).`);
    const Tr = 0.25 + roll / 18;
    // Spieler setzen zum Zeitpunkt der Landung an (die Bewegung im Flug ist schon gelaufen)
    const active = this.s.players.filter(p => !p.off);
    let hit: { p: PlayerState; pt: Vec; f: number } | null = null, edge: { pt: Vec; why: 'touch' | 'dead' } | null = null;
    for (let i = 1; i <= 20 && !hit; i++) {
      const f = i / 20, pt = { x: L.x + vx * roll * f, y: L.y + vy * roll * f };
      if (pt.y <= 0 || pt.y >= H) { edge = { pt: { x: pt.x, y: pt.y <= 0 ? 0 : H }, why: pt.x > OWN_TRY && pt.x < TRY ? 'touch' : 'dead' }; break; }
      if (pt.x <= 0 || pt.x >= W) { edge = { pt: { x: clamp(pt.x, 0, W), y: pt.y }, why: 'dead' }; break; }
      const tb = Tr * (1 - Math.sqrt(1 - f)) + 0.15;
      let bestT = 1e9;
      for (const p of active) {
        if (offs.has(p.id) && p.team === kt) continue;
        if (o.letGo && p.team !== kt) continue;
        const t = REACT + Math.max(0, dist(p, pt) - 1) / p.spd;
        if (t <= tb && t < bestT) { bestT = t; hit = { p, pt, f }; }
      }
    }
    const end = hit ? hit.pt : edge ? edge.pt : { x: L.x + vx * roll, y: L.y + vy * roll };
    if (!hit && !edge) {
      // Ball bleibt liegen: Wer zuerst da ist, nimmt ihn auf
      const p = active.filter(q => !(offs.has(q.id) && q.team === kt)).reduce((a, q) => (dist(q, end) / q.spd < dist(a, end) / a.spd ? q : a));
      hit = { p, pt: end, f: 1 };
    }
    const mv: [PlayerState, Vec][] = active.map(p => [p, inField(stepToward(p, end, p.spd * Tr * (hit?.p === p ? 2 : 0.8)))] as [PlayerState, Vec]);
    if (hit) mv.push([hit.p, { x: clamp(hit.pt.x, 0.5, W - 0.5), y: clamp(hit.pt.y, 0.5, H - 0.5) }]);
    this.anim(Math.max(450, 350 + Tr * 600), mv, { to: { x: end.x, y: edge?.why === 'touch' ? (end.y <= 0 ? -1.2 : H + 1.2) : end.y }, h: 0.35 }, 'out');
    if (edge) {
      if (edge.why === 'dead') {
        // Law 21.11: Ball vom Gegner ins Malfeld gekickt und tot → das verteidigende Team wählt Scrum am Abstoßpunkt oder 22-m-Drop-out
        const defTeam: TeamId = edge.pt.x >= W / 2 ? 'g' : 'h';
        if (defTeam !== kt && !o.restart) return this.deadKick(defTeam, from);
        this.log(`Der Ball rollt im Malfeld ins Aus oder über die Tot-Linie: 22-m-Drop-out für ${this.s.teamNames[defTeam]} (Law 21).`);
        return this.dropOut(defTeam);
      }
      const side = edge.pt.y <= 0 ? 0 : H;
      // 50:22 (Law 18): Kick aus der eigenen Hälfte, Aufsprung im Feld, ins Aus in der gegnerischen 22, kein Restart
      const ownHalf = kt === 'h' ? from.x <= HALFWAY : from.x >= HALFWAY;
      const opp22 = kt === 'h' ? edge.pt.x >= OPP_22 : edge.pt.x <= MARK_LINE;
      // Hat das kickende Team den Ball selbst in die eigene Hälfte gebracht (z. B. Pass zurück), gibt es kein 50:22 (Law 18)
      const notBack = !this.carriedBack(kt, from.x, true);
      if (!o.restart && ownHalf && opp22 && !notBack) this.log(`Kein 50:22: ${this.s.teamNames[kt]} hat den Ball selbst in die eigene Hälfte gebracht (Law 18).`);
      if (!o.restart && ownHalf && opp22 && notBack) {
        this.banner('50:22');
        this.log(`50:22! Der Ball springt in der gegnerischen 22 ins Aus: Einwurf ${this.s.teamNames[kt]}.`, kt === 'h' ? 'ok' : 'bad');
        return this.lineout(edge.pt.x, side, kt, `50:22 (Law 18): ${kt === 'h' ? 'Rot' : 'Weiß'} hat aus der eigenen Hälfte gekickt, der Ball ist im Feld aufgesprungen und in der gegnerischen 22 ins Aus gegangen. Als Belohnung für diesen Kick wirft ausnahmsweise das kickende Team ein, nicht der Gegner.`, true);
      }
      this.log('Der Ball springt ins Seitenaus: Lineout, wo er ins Aus ging, Einwurf für das nicht kickende Team.');
      return this.lineout(edge.pt.x, side, opp, `Seitenaus nach einem Kick (Law 18): ${kt === 'h' ? 'Rot' : 'Weiß'} hat den Ball zuletzt gespielt, deshalb wirft der Gegner ein. Die Lineout ist dort, wo der Ball ins Aus ging, weil er vorher im Feld aufgesprungen ist.`, true);
    }
    const h = hit!;
    return this.pickUp(h.p, k, h.pt);
  }

  /** Spieler erreicht den Ball am Boden. Heim entscheidet: aufnehmen oder per Grubber weiterkicken; Gast nimmt ihn mit einer Probe auf. */
  pickUp(p: PlayerState, k: PlayerState, pt: Vec, restart = false): void {
    if (p.team === 'h' && pt.x > OWN_TRY && pt.x < TRY) {
      this.s.carrier = p.id;
      this.s.ball = { x: pt.x, y: pt.y, held: null };
      this.s.flags.ground = { id: p.id, kicker: k.id };
      this.log(`Nr. ${p.shirt ?? p.n} ${p.name} ist am Ball, der am Boden liegt: aufnehmen oder per Grubber weiterkicken? Deine Entscheidung!`, 'ok');
      return;
    }
    const hm = this.morale(p.team), pr = this.d6(), ok = pr + p.bsi + hm >= 4;
    this.log(`Nr. ${p.shirt ?? p.n} ${p.team === 'h' ? '' : '(Gast) '}${p.name} nimmt den springenden Ball auf: W6 ${pr} + Ballsicherheit ${p.bsi}${hm ? ` + Fans ${hm}` : ''} gegen 4.`, ok === (p.team === 'h') ? 'ok' : 'bad');
    if (ok) this.hold(p.id);
    return this.gathered(p, k, pt, ok ? 'secured' : 'knock', restart);
  }

  /**
   * Kick-off landet vor der 10-m-Linie (Law 12). Der Ball darf aber noch aufspringen und so die Linie überqueren: dann ist er gültig.
   * Bleibt er davor, darf das fangende Team ihn trotzdem spielen (das Spiel läuft weiter) oder die Sanktion wählen:
   * Scrum in der Mitte mit eigenem Einwurf oder Kick-off wiederholen. Berührt das kickende Team den Ball vorher, gibt es sofort die Sanktion.
   */
  shortKickoff(k: PlayerState, L: Vec): void {
    const kt = k.team, rec: TeamId = kt === 'h' ? 'g' : 'h', dir = kt === 'h' ? 1 : -1, line = HALFWAY + dir * 10;
    // Aufsprung: Mit guter Technik springt der Ball eher nach vorn weiter
    const fwd = this.rnd() < bounceForward(k.kck);
    const ang = fwd ? (this.rnd() - 0.5) * 0.6 : (this.rnd() < 0.5 ? -1 : 1) * (0.8 + this.rnd() * 1.6);
    const roll = fwd ? 3 + this.rnd() * 9 : 1 + this.rnd() * 3;
    const d0 = dist(k, L) || 1, ux = (L.x - k.x) / d0, uy = (L.y - k.y) / d0;
    const vx = ux * Math.cos(ang) - uy * Math.sin(ang), vy = ux * Math.sin(ang) + uy * Math.cos(ang);
    const B = { x: clamp(L.x + vx * roll, 1, 119), y: clamp(L.y + vy * roll, 1, H - 1) };
    const crossed = (B.x - line) * dir >= 0;
    const T = 1.6 + roll / 18;
    const active = this.s.players.filter(p => !p.off && p !== k);
    const t = (p: PlayerState) => REACT + Math.max(0, dist(p, B) - 1) / p.spd;
    const first = (team: TeamId) => active.filter(p => p.team === team).sort((a, b) => t(a) - t(b))[0];
    const rp = first(rec), cp = first(kt);
    const moves: [PlayerState, Vec][] = [rp, cp].filter(Boolean).map(p => [p, inField(stepToward(p, B, p.spd * Math.max(0, T - REACT)))]);
    this.anim(1300, moves.map(([p, v]) => [p, { x: p.x + (v.x - p.x) * 0.7, y: p.y + (v.y - p.y) * 0.7 }]), { to: L, h: 3 });
    this.anim(Math.max(400, 300 + roll * 40), moves, { to: B, h: 0.3 });
    const tn = this.s.teamNames;
    if (crossed) {
      this.log(`Der Kick-off landet ${Math.round(Math.abs(L.x - HALFWAY))} m hinter der Mittellinie, springt aber noch über die 10-m-Linie: gültig, das Spiel läuft weiter (Law 12).`);
      this.explain('Kick-off (Law 12): Der Ball muss die 10-m-Linie erreichen. Er darf dafür auch aufspringen und rollen. Erst wenn er davor liegen bleibt, gibt es eine Sanktion.');
      const p = t(rp) <= t(cp) - 0.05 ? rp : cp;
      return this.pickUp(p, k, B, true);
    }
    const why = `Der Kick-off von ${tn[kt]} erreicht die 10-m-Linie nicht (Law 12)`;
    this.log(`${why}: Der Ball bleibt ${Math.round(Math.abs(line - B.x))} m davor.`, kt === 'h' ? 'bad' : 'ok');
    // Ein Jäger des kickenden Teams kommt deutlich früher an und berührt den Ball versehentlich: sofort Sanktion
    if (cp && rp && t(cp) < t(rp) - 0.4 && this.rnd() < KO_TOUCH) {
      this.log(`Nr. ${cp.shirt ?? cp.n} ${cp.name} (${tn[kt]}) berührt den Ball vor der 10-m-Linie. Jetzt pfeift der Schiedsrichter.`, kt === 'h' ? 'bad' : 'ok');
      return this.shortKoSanction(rec, k, `${why}, und ${tn[kt]} hat ihn vorher berührt`);
    }
    const catcher = rp && (!cp || t(rp) <= t(cp) + 0.3) ? rp : null;
    this.explain('Kick-off zu kurz (Law 12): Das fangende Team darf den Ball trotzdem spielen, dann läuft das Spiel weiter. Sonst wählt es: Scrum in der Mitte mit eigenem Einwurf oder Kick-off wiederholen. Berührt das kickende Team den Ball zuerst, gibt es die Sanktion sofort.');
    if (rec === 'h') {
      this.s.ball = { x: B.x, y: B.y, held: null };
      this.s.flags.shortKo = { x: B.x, y: B.y, catcher: catcher?.id ?? null, kicker: k.id, why };
      this.log(catcher ? `Nr. ${catcher.shirt ?? catcher.n} ${catcher.name} könnte den Ball spielen. Deine Entscheidung: spielen, Scrum oder neuer Kick-off?` : 'Kein eigener Spieler kommt vor den Jägern an den Ball. Wähle: Scrum oder neuer Kick-off.', 'ok');
      return;
    }
    // Gast entscheidet: spielt den Ball, wenn er ihn sicher vor den Jägern bekommt, sonst Scrum
    const pick = catcher && t(catcher) < (cp ? t(cp) - 0.3 : 99) && this.rnd() < 0.6 ? 'play' : 'scrum';
    return this.shortKoPick('g', { x: B.x, y: B.y, catcher: catcher?.id ?? null, kicker: k.id, why }, pick);
  }

  /** Sanktion beim zu kurzen Kick-off: Heim wählt selbst, der Gast nimmt das Scrum. */
  shortKoSanction(rec: TeamId, k: PlayerState, why: string): void {
    if (rec === 'h') {
      this.s.ball = { x: this.s.ball.x, y: this.s.ball.y, held: null };
      this.s.flags.shortKo = { x: this.s.ball.x, y: this.s.ball.y, catcher: null, kicker: k.id, why };
      this.log('Rot wählt: Scrum in der Mitte oder neuer Kick-off.', 'ok');
      return;
    }
    return this.shortKoPick('g', { x: HALFWAY, y: 35, catcher: null, kicker: k.id, why }, 'scrum');
  }

  /** Wahl des fangenden Teams beim zu kurzen Kick-off (Law 12). */
  shortKoPick(rec: TeamId, sk: { x: number; y: number; catcher: string | null; kicker: string; why: string }, pick: 'play' | 'scrum' | 'rekick'): void {
    const tn = this.s.teamNames, k = this.P(sk.kicker);
    if (pick === 'play' && sk.catcher) {
      this.log(`${tn[rec]} spielt den Ball trotzdem: Das Spiel läuft weiter (Law 12).`, rec === 'h' ? 'ok' : 'bad');
      return this.pickUp(this.P(sk.catcher), k, { x: sk.x, y: sk.y }, true);
    }
    if (pick === 'rekick') {
      this.log(`${tn[rec]} lässt den Kick-off wiederholen (Law 12).`);
      return k.team === 'h' ? this.homeKickoff() : this.kickoff(false);
    }
    return this.scrum(HALFWAY, 35, rec, `${sk.why}. ${tn[rec]} wählt das Scrum in der Mitte.`, rec === 'g');
  }

  /** Versuch (5) und sichtbare Erhöhung in Linie mit der Ablage (Law 8), danach Anstoß. */
  /**
   * Durchbruch zum Try: Der Ballträger läuft im Malfeld so weit wie möglich Richtung Mitte (Erhöhung in Linie mit der Ablage, Law 8),
   * bis ein Gegner auf 3 m herankommt oder er vor den Stangen ist. Dann legt er ab.
   */
  runToPosts(c: PlayerState): void {
    const t = c.team, dir = t === 'h' ? 1 : -1, line = t === 'h' ? TRY : OWN_TRY;
    const opp = this.s.players.filter(p => p.team !== t && !p.off && !this.bound.has(p.id));
    const close = () => opp.some(p => dist(p, c) <= TRY_CLOSE);
    if (close() || Math.abs(c.y - H / 2) < 1) return;
    const target = { x: line + dir * clamp(Math.abs(c.x - line) + 3, 1.5, 8), y: H / 2 };
    const start = new Map([c, ...opp].map(p => [p, { x: p.x, y: p.y }])), pos = new Map(start);
    let steps = 0;
    for (; steps < 24; steps++) {
      const cp = pos.get(c)!;
      if (dist(cp, target) < 0.8) break;
      if (opp.some(p => dist(pos.get(p)!, cp) <= TRY_CLOSE)) break;
      pos.set(c, stepToward(cp, target, c.spd * TRY_DT));
      for (const p of opp) pos.set(p, stepToward(pos.get(p)!, pos.get(c)!, p.spd * TRY_DT));
    }
    if (!steps) return;
    const end = pos.get(c)!;
    this.log(`Nr. ${c.shirt ?? c.n} ${c.name} läuft im Malfeld noch Richtung Stangen, damit die Erhöhung leichter wird.`, t === 'h' ? 'ok' : 'bad');
    this.anim(Math.round(steps * TRY_DT * 1000), [...pos].filter(([p]) => p !== c || dist(start.get(p)!, end) > 0.1).map(([p, v]) => [p, inField(v)] as [PlayerState, Vec]));
  }

  tryScored(c: PlayerState, run = true): void {
    if (run) this.runToPosts(c);
    this.addTime(STOP.conversion);
    this.advOver('h', 'der Try zählt'); this.s.flags.adv = null; this.s.flags.gadv = null;
    this.s.score.h += 5; this.scoreEv(); this.stat('h', 'tries'); this.psTry(c);
    this.banner('TRY!');
    this.log(`Try! Nr. ${c.shirt ?? c.n} ${c.name} legt ab. +5`, 'ok');
    this.wait(1200);
    const gy = clamp(c.y, 5, 65), spot = { x: TRY - 15, y: gy }, k = this.bestKicker('h');
    const f = conversionFormation(spot, k.id, this.team('h'), this.team('g'));
    this.anim(1100, this.formationMoves(f), { to: spot, h: 0 });
    const gw = goalWind(this.s.wind, spot), off = Math.abs(gy - 35), diff = 4 + Math.floor(off / 9) + gw.pen;
    this.log(`Conversion in Linie mit der Ablage, ${Math.round(off)} m neben der Mitte. ${windText(this.s.wind, screenFlip(this.s))}`);
    this.hold(k.id);
    if (this.s.kickGame) { this.s.flags.conv = { kicker: k.id, spot }; this.log('Du trittst die Conversion selbst: Stoppe den Pfeil.'); return; }
    return this.convKick(k, spot);
  }

  /** Conversion treten: mit Pfeilstellung aus dem Kick-Minispiel oder gewürfelt */
  convKick(k: PlayerState, spot: Vec, aim?: number): void {
    this.s.flags.conv = null;
    const gw = goalWind(this.s.wind, spot), off = Math.abs(spot.y - 35), diff = 4 + Math.floor(off / 9) + gw.pen;
    if (aim !== undefined) {
      const a = this.aimedKick(k, spot, aim);
      this.anim(420, [[k, { x: spot.x - 0.7, y: spot.y - 0.4 }]], undefined, 'in');
      this.anim(950, [], { to: a.to, h: a.to.x > TRY ? 2.2 : 0.5 });
      if (a.ok) { this.s.score.h += 2; this.scoreEv(); this.stat('h', 'conversions'); this.banner('+2 CONVERSION'); }
      this.log(a.ok ? 'Conversion erfolgreich. +2' : 'Conversion verfehlt.', a.ok ? 'ok' : undefined);
      this.wait(700);
      return this.kickoff(false);
    }
    const r = this.duel({
      title: 'Conversion', pa: k,
      a: { who: `Nr. 10 ${k.name}`, stat: 'Kicken', bonus: k.kck },
      b: { who: `Winkel ${Math.round(off)} m${gw.pen ? `, Wind +${gw.pen}` : ''}`, fixed: diff },
      tie: 'a', win: 'Conversion sitzt! +2', lose: 'Conversion verfehlt.',
    });
    this.anim(420, [[k, { x: spot.x - 0.7, y: spot.y - 0.4 }]], undefined, 'in');
    const miss = (gw.wd.y >= 0 ? 1 : -1) * (4 + this.rnd() * 3);
    this.anim(950, [], { to: { x: TRY + 2, y: 35 + (r.win ? clamp(gw.wd.y * 0.3, -2, 2) : miss) }, h: 2.2 });
    if (r.win) { this.s.score.h += 2; this.scoreEv(); this.banner('+2 CONVERSION'); }
    this.log(r.win ? 'Conversion erfolgreich. +2' : 'Conversion verfehlt.', r.win ? 'ok' : undefined);
    this.wait(700);
    return this.kickoff(false);
  }
}
