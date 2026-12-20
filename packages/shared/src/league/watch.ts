/**
 * Players to watch: kurze, abwechslungsreiche Beschreibungen für die Spielvorschau.
 * Aus Position, auffälligstem Wert, Besonderheiten, Alter, Form und Saisonzahlen entsteht ein Satz
 * wie im Matchday-Programm. Die Auswahl ist deterministisch (gleiches Spiel, gleicher Text).
 */
import { RATING_KEYS, type RatingKey, type Ratings } from '../players.ts';
import type { SquadPlayer } from '../squad.ts';
import type { TraitId } from '../traits.ts';

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const pick = <T,>(list: readonly T[], seed: string): T => list[hash(seed) % list.length];

/** Rolle nach Stammposition (1–15), mehrere Varianten */
const ROLE: Record<number, string[]> = {
  1: ['Der Anker im Gedränge', 'Fels in der ersten Reihe', 'Schiebt im Scrum wie ein Bulldozer'],
  2: ['Das Herz der ersten Reihe', 'Wirft in der Lineout punktgenau ein', 'Der Hakler, der jeden Ball sichert'],
  3: ['Der Anker im Gedränge', 'Trägt im Scrum die halbe Last', 'Der schwerste Arbeiter auf dem Platz'],
  4: ['Turm in der Lineout', 'Lufthoheit an der Seitenlinie', 'Räumt am Ruck alles weg'],
  5: ['Turm in der Lineout', 'Der Ruhepol im Sturm', 'Gewinnt die Bälle, die sonst keiner holt'],
  6: ['Arbeitstier am Ruck', 'Tackelt, bis keiner mehr steht', 'Immer als Erster am Boden'],
  7: ['Der Jäger am Boden', 'Klaut Bälle, wo andere zuschauen', 'Unermüdlich zwischen den Rucks unterwegs'],
  8: ['Der Motor im Gedränge', 'Nimmt den Ball von hinten am Scrum und walzt los', 'Verbindet Sturm und Hintermannschaft'],
  9: ['Taktgeber hinter dem Gedränge', 'Das schnelle Hirn am Ruck', 'Gibt das Tempo vor'],
  10: ['Spielmacher und Kopf des Teams', 'Dirigent mit der Nummer 10', 'Entscheidet, wohin die Reise geht'],
  11: ['Vollstrecker auf dem Flügel', 'Pfeilschneller Außen', 'Der Mann für die letzten fünf Meter'],
  12: ['Durchbruchspezialist in der Mitte', 'Rammbock im Zentrum', 'Hält die Mitte zusammen'],
  13: ['Sucht die Lücke in der Mitte', 'Gefährlich in jedem Eins-gegen-eins', 'Der Fallensteller im Zentrum'],
  14: ['Vollstrecker auf dem Flügel', 'Der Sprinter an der Seitenlinie', 'Riecht jede Lücke außen'],
  15: ['Letzter Mann und Konterspezialist', 'Fängt alles, was hoch kommt', 'Startet Konter aus der eigenen Hälfte'],
};

/** Auffälligster Wert (im Vergleich zu den eigenen übrigen Werten) */
const STAT: Record<RatingKey, ((v: number) => string)[]> = {
  spd: [v => `mit Tempo ${v} ist er weg, wenn man ihm Raum gibt`, v => `Tempo ${v}: Hinterherlaufen lohnt sich kaum`],
  str: [v => `Kraft ${v}, es braucht zwei Tackler, um ihn zu stoppen`, v => `ein Kraftpaket (Kraft ${v}), das jeden Kontakt sucht`],
  sst: [v => `sein Side-Step (${v}) lässt Verteidiger ins Leere greifen`, v => `mit einem Haken (Side-Step ${v}) ist er an jedem vorbei`],
  tck: [v => `seine Tackles (${v}) tun weh, an ihm kommt selten jemand vorbei`, v => `Tackletechnik ${v}: ein Bollwerk in der Abwehr`],
  pas: [v => `zieht mit seinen Pässen (${v}) die Fäden`, v => `seine Pässe (${v}) öffnen Lücken, die keiner gesehen hat`],
  kck: [v => `ein Fuß (Kicken ${v}), der das Team 50 m nach vorn bringt`, v => `kickt weit (${v}) und drückt den Gegner tief in die eigene Hälfte`],
  tec: [v => `seine präzisen Kicks (Technik ${v}) entscheiden enge Spiele`, v => `Kicktechnik ${v}: Er legt den Ball auf den Punkt`],
  bsi: [v => `verliert so gut wie nie den Ball (Ballsicherheit ${v})`, v => `der Ball klebt an ihm (Ballsicherheit ${v}), auch im dicksten Gewühl`],
  fng: [v => `holt jeden hohen Ball aus der Luft (Fangen ${v})`, v => `sichere Hände (Fangen ${v}) unter dem höchsten Kick`],
  dis: [v => `der Schiedsrichter hat mit ihm nie Ärger (Disziplin ${v})`, v => `diszipliniert bis in die Haarspitzen (${v}), Straftritte verursacht er kaum`],
  vis: [v => `sieht Lücken, bevor sie entstehen (Spielübersicht ${v})`, v => `Spielübersicht ${v}: Er findet immer den freien Mann`],
  cre: [v => `macht aus dem Nichts eine Chance (Kreativität ${v})`, v => `seine Laufwege (Kreativität ${v}) lesen nicht einmal die Mitspieler vorher`],
};

/** Besonderheiten als Nachsatz (Stärken und Schwächen) */
const TRAIT: Partial<Record<TraitId, string>> = {
  jackal: 'Als Ballräuber am Ruck ein ständiger Störenfried.',
  power: 'Eine echte Abrissbirne beim Crash-Ball.',
  offload: 'Offloads aus dem Nichts sind seine Spezialität.',
  goalkick: 'Vor den Stangen hat er Nerven aus Stahl.',
  leader: 'Führt die Mannschaft auf dem Feld an.',
  fighter: 'Gibt nie auf, wenn sein Team zurückliegt.',
  boxkick: 'Seine Box-Kicks landen genau, wo er will.',
  hands: 'Was in seine Nähe fliegt, fängt er.',
  jumper: 'In der Lineout kaum zu verteidigen.',
  engine: 'Läuft in der 80. Minute noch wie in der ersten.',
  hothead: 'Aber Vorsicht: Hitzkopf, eine Karte ist nie weit.',
  nervous: 'Wackelt allerdings, wenn es in der Schlussphase eng wird.',
  butter: 'Nur die Hände sind manchmal unsicher.',
  unfit: 'Nach einer Stunde geht ihm allerdings oft die Luft aus.',
  armtackle: 'In der Abwehr ist er die Schwachstelle.',
  selfish: 'Spielt allerdings gern auf eigene Faust.',
};

export interface WatchInfo {
  /** Aktuelle Werte (mit Trainingsstand) */
  rt?: Ratings;
  age?: number;
  /** Rang im Kader nach Gesamtstärke (1 = bester) */
  rank: number;
  overall: number;
  tries: number;
  points: number;
  /** Für die Abwechslung: Spiel-ID */
  seed: string;
}

/** Beschreibung für einen Spieler im Blick (ein bis zwei Sätze) */
export function watchText(p: SquadPlayer, w: WatchInfo, reason: 'tries' | 'kick' | 'best'): string {
  const seed = `${p.id}:${w.seed}`;
  const rt = w.rt ?? p.rt;
  let first: string;
  if (reason === 'tries') {
    first = pick([
      `${w.tries} Versuch${w.tries === 1 ? '' : 'e'} in dieser Saison, ein Vollstrecker mit Torinstinkt`,
      `Hat schon ${w.tries}-mal abgelegt und will mehr`,
      `${w.tries} Versuch${w.tries === 1 ? '' : 'e'}: Wenn er den Ball an der 22 bekommt, wird es gefährlich`,
    ], seed);
  } else if (reason === 'kick') {
    first = pick([
      `${w.points} Punkte, der Kicker vom Dienst`,
      `${w.points} Punkte vom Kicking-Tee, trifft aus fast jeder Lage`,
      `Sammelt Punkte mit dem Fuß (${w.points} in dieser Saison)`,
    ], seed);
  } else {
    const role = pick(ROLE[p.natural] ?? ['Leistungsträger'], seed);
    first = role;
    if (rt) {
      const avg = RATING_KEYS.reduce((a, k) => a + rt[k], 0) / RATING_KEYS.length;
      const top = RATING_KEYS.reduce((a, k) => (rt[k] - avg > rt[a] - avg ? k : a));
      first += `, ${pick(STAT[top], seed + top)(Math.round(rt[top]))}`;
    }
    if (w.rank === 1) first = `Der Star des Teams. ${first}`;
  }
  const extra: string[] = [];
  const trait = (p.traits ?? []).map(t => TRAIT[t]).filter(Boolean) as string[];
  if (trait.length) extra.push(pick(trait, seed + 't'));
  if (w.age !== undefined && w.age <= 21) extra.push(pick([`Erst ${w.age} und schon gesetzt.`, `Mit ${w.age} Jahren das größte Talent im Kader.`, `Ein Youngster mit ${w.age}, von dem man noch viel hören wird.`], seed + 'a'));
  else if (w.age !== undefined && w.age >= 33) extra.push(pick([`Mit ${w.age} Jahren der erfahrene Kopf.`, `Ein Routinier mit ${w.age}, der jeden Trick kennt.`], seed + 'a'));
  if (p.form >= 72) extra.push(pick(['Gerade in Topform.', 'Strotzt vor Selbstvertrauen.'], seed + 'f'));
  else if (p.form <= 35) extra.push(pick(['Sucht derzeit seine Form.', 'Zuletzt allerdings formschwach.'], seed + 'f'));
  return `${first}.${extra.length ? ' ' + pick(extra, seed + 'x') : ''}`.replace(/\.\./g, '.');
}
