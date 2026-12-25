/**
 * Medien: Interviews vor und nach dem Spiel und der wöchentliche Pressespiegel.
 * Gibt der Manager das Interview, wählt er seine Antworten selbst. Manchmal fragt der Reporter stattdessen einen Spieler;
 * was der gesagt hat, erfährt man erst aus dem Pressespiegel. Antworten wirken auf Popularität, Medienklima,
 * Bekanntheit des Managers und die Stimmung in der Mannschaft.
 */
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import type { Manager } from './manager.ts';
import { addDays, table, type Fixture, type Season } from './season.ts';
import { baseTeamName } from './teams.ts';
import { buildPaper, type Newspaper } from './paper.ts';

export type Tone = 'pos' | 'neg' | 'neu';

/** Eintrag im Pressespiegel */
export interface PressItem {
  date: string;
  /** Wer spricht: Manager, ein Spieler oder die Zeitung selbst (Spielbericht) */
  who: 'mgr' | 'player' | 'paper';
  title: string;
  text: string;
  tone: Tone;
  /** Kader-ID des Spielers bei Spielerinterviews */
  player?: string;
}

/** Medienstand des Vereins */
export interface MediaState {
  /** Medienklima 1–100 (50 neutral): wie wohlwollend die Presse berichtet */
  climate: number;
  /** Einträge seit dem letzten Pressespiegel */
  press: PressItem[];
  /** Erledigte Interviews: Fixture-ID mit :pre oder :post */
  done: string[];
}

/** Wirkung einer Antwort */
export interface AnswerEffect {
  /** Popularität des Vereins */
  pop?: number;
  /** Medienklima */
  climate?: number;
  /** Bekanntheit des Managers */
  rep?: number;
  /** Moral aller Spieler im Kader */
  morale?: number;
}

export interface Answer { text: string; tone: Tone; effect: AnswerEffect; quote: string }
export interface Question { ask: string; answers: Answer[] }
export interface Interview { kind: 'pre' | 'post'; fixture: string; reporter: string; questions: Question[] }

export const mediaOf = (c: Club): MediaState => c.media ?? { climate: 50, press: [], done: [] };

const REPORTERS = ['Lena Hartmann (Sportkurier)', 'Tom Becker (Rugby Heute)', 'Mara Vogt (Lokalradio)', 'Jonas Keller (Abendzeitung)', 'Sofia Brandt (Rugby-Podcast)'];

interface Ctx { opp: string; home: boolean; pos: number; teams: number; us?: number; them?: number; streak: number }

function context(s: Season, f: Fixture): Ctx {
  const home = f.home === s.user, opp = baseTeamName(home ? f.away : f.home);
  const rows = table(s), pos = Math.max(1, rows.findIndex(r => r.team === s.user) + 1);
  const res = f.result ? { us: home ? f.result.h : f.result.a, them: home ? f.result.a : f.result.h } : {};
  // Serie: positive Zahl = Siege in Folge, negative = Niederlagen in Folge
  const past = s.fixtures.filter(x => x.result && !x.friendly && (x.home === s.user || x.away === s.user)).sort((a, b) => b.date.localeCompare(a.date));
  let streak = 0;
  for (const x of past) {
    const h = x.home === s.user, u = h ? x.result!.h : x.result!.a, t = h ? x.result!.a : x.result!.h;
    const w = u > t ? 1 : u < t ? -1 : 0;
    if (!w || (streak && Math.sign(streak) !== w)) break;
    streak += w;
  }
  return { opp, home, pos, teams: rows.length || 14, streak, ...res };
}

const A = (text: string, tone: Tone, effect: AnswerEffect, quote: string): Answer => ({ text, tone, effect, quote });

function preQuestions(c: Ctx, r: Rng): Question[] {
  const top = c.pos <= 3, bottom = c.pos > c.teams - 3;
  const qs: Question[] = [
    { ask: `Am Wochenende geht es ${c.home ? 'zu Hause' : 'auswärts'} gegen ${c.opp}. Was erwarten Sie?`, answers: [
      A('Wir respektieren den Gegner und konzentrieren uns auf unser Spiel.', 'neu', { climate: 1 }, `„Wir respektieren ${c.opp}, aber es zählt nur unser Spiel.“`),
      A('Wir gewinnen das. Punkt.', 'pos', { pop: 2, rep: 1, climate: -1, morale: 1 }, `„Wir gewinnen das. Punkt.“ – kämpferische Töne vor dem Duell mit ${c.opp}.`),
      A(`${c.opp} ist Favorit, für uns ist jeder Punkt ein Bonus.`, 'neu', { morale: -1, climate: 1 }, `Tiefstapeln vor ${c.opp}: „Für uns ist jeder Punkt ein Bonus.“`),
      A('Kein Kommentar.', 'neg', { climate: -2 }, 'Der Trainer will vor dem Spiel nichts sagen.'),
    ] },
    { ask: c.streak >= 2 ? `${c.streak} Siege in Folge. Wie halten Sie die Mannschaft auf dem Boden?` : c.streak <= -2 ? `${-c.streak} Niederlagen in Folge. Wackelt Ihr Stuhl?` : 'Wie ist die Stimmung in der Mannschaft?', answers: c.streak <= -2 ? [
      A('Die Mannschaft steht hinter mir, wir arbeiten uns da raus.', 'pos', { morale: 1, climate: 1 }, '„Wir arbeiten uns da raus“, sagt der Trainer trotz der Niederlagenserie.'),
      A('Darüber entscheidet der Vorstand, nicht die Presse.', 'neg', { climate: -2, rep: 1 }, 'Gereizte Stimmung: „Darüber entscheidet der Vorstand, nicht die Presse.“'),
      A('Ich übernehme die Verantwortung für die Ergebnisse.', 'neu', { climate: 2, morale: 1 }, 'Der Trainer stellt sich vor sein Team und übernimmt die Verantwortung.'),
    ] : [
      A('Hervorragend, die Jungs ziehen voll mit.', 'pos', { morale: 1, pop: 1 }, '„Die Jungs ziehen voll mit“, schwärmt der Trainer.'),
      A('Gut, aber wir müssen hungrig bleiben.', 'neu', { climate: 1 }, '„Wir müssen hungrig bleiben“, mahnt der Trainer.'),
      A('Einige müssen im Training mehr zeigen.', 'neg', { morale: -2, climate: 1, rep: 1 }, 'Kritik nach innen: „Einige müssen im Training mehr zeigen.“'),
    ] },
    { ask: top ? 'Sie stehen oben in der Tabelle. Ist der Titel das Ziel?' : bottom ? 'Ihr Team steht unten drin. Droht der Abstieg?' : 'Wohin geht die Reise in dieser Saison?', answers: [
      A(top ? 'Natürlich wollen wir den Titel.' : bottom ? 'Wir steigen nicht ab, dafür lege ich meine Hand ins Feuer.' : 'Wir wollen oben angreifen.', 'pos', { pop: 2, rep: 1, morale: 1, climate: -1 }, top ? '„Natürlich wollen wir den Titel“ – klare Ansage.' : bottom ? '„Wir steigen nicht ab, dafür lege ich meine Hand ins Feuer.“' : '„Wir wollen oben angreifen.“'),
      A('Wir denken von Spiel zu Spiel.', 'neu', { climate: 1 }, 'Der Trainer denkt „von Spiel zu Spiel“.'),
      A('Mit diesem Kader ist nicht mehr drin.', 'neg', { morale: -2, pop: -1, climate: 1 }, 'Spitze gegen die Vereinsführung? „Mit diesem Kader ist nicht mehr drin.“'),
    ] },
  ];
  return r.next() < 0.5 ? [qs[0], qs[1]] : [qs[0], qs[2]];
}

function postQuestions(c: Ctx): Question[] {
  const us = c.us ?? 0, them = c.them ?? 0, won = us > them, lost = us < them, big = Math.abs(us - them) >= 15;
  const score = `${us}:${them}`;
  const first: Question = won ? { ask: `${score} gegen ${c.opp}${big ? ', ein deutlicher Sieg' : ''}. Ihre Bilanz?`, answers: [
    A('Ein Sieg der ganzen Mannschaft, ich bin stolz auf die Jungs.', 'pos', { morale: 2, pop: 1, climate: 1 }, `Nach dem ${score}: „Ich bin stolz auf die Jungs.“`),
    A('Das war erst der Anfang, wir haben mehr drauf.', 'pos', { pop: 2, rep: 1, climate: -1 }, `„Das war erst der Anfang“ – Selbstbewusstsein nach dem ${score}.`),
    A('Ergebnis gut, Leistung mäßig. Wir müssen uns steigern.', 'neu', { morale: -1, climate: 1 }, `Trotz ${score}: Der Trainer ist mit der Leistung nicht zufrieden.`),
  ] } : lost ? { ask: `${score} gegen ${c.opp}. Was ist schiefgelaufen?`, answers: [
    A('Der Gegner war heute besser, Glückwunsch.', 'neu', { climate: 2 }, `Fair nach dem ${score}: „Der Gegner war heute besser.“`),
    A('Der Schiedsrichter hat das Spiel entschieden.', 'neg', { climate: -3, rep: 1, morale: 1 }, `Schiri-Schelte nach dem ${score}: „Der Schiedsrichter hat das Spiel entschieden.“`),
    A('Das war inakzeptabel, das wird Konsequenzen haben.', 'neg', { morale: -2, climate: 1, rep: 1 }, `Donnerwetter nach dem ${score}: „Das wird Konsequenzen haben.“`),
    A('Wir bleiben ruhig und arbeiten weiter.', 'neu', { morale: 1 }, `„Wir arbeiten weiter“ – Ruhe nach dem ${score}.`),
  ] } : { ask: `${score}, Unentschieden gegen ${c.opp}. Zufrieden?`, answers: [
    A('Ein Punkt ist ein Punkt, wir nehmen ihn gern mit.', 'neu', { climate: 1 }, `„Ein Punkt ist ein Punkt“ nach dem ${score}.`),
    A('Wir hätten gewinnen müssen.', 'neu', { morale: -1, rep: 1 }, `„Wir hätten gewinnen müssen“, ärgert sich der Trainer.`),
    A('Großer Kampf, die Moral stimmt.', 'pos', { morale: 1, pop: 1 }, `„Die Moral stimmt“ nach dem ${score}.`),
  ] };
  const second: Question = { ask: 'Wer hat Ihnen heute besonders gefallen?', answers: [
    A('Ich hebe niemanden heraus, das war Teamarbeit.', 'neu', { morale: 1 }, 'Der Trainer lobt die Teamarbeit.'),
    A('Die Stürmer haben heute die Grundlage gelegt.', 'pos', { morale: 1, climate: 1 }, 'Extralob für die Stürmer.'),
    A('Die Fans! Ohne sie geht nichts.', 'pos', { pop: 3, climate: 1 }, '„Ohne die Fans geht nichts“ – der Trainer bedankt sich bei den Anhängern.'),
  ] };
  return [first, second];
}

/** Interview für ein Spiel: entweder mit dem Manager (Fragen zum Beantworten) oder mit einem Spieler (Ergebnis erst im Pressespiegel) */
export function makeInterview(s: Season, club: Club, f: Fixture, kind: 'pre' | 'post', seed: number): { iv: Interview } | { item: PressItem; playerId: string; effect: AnswerEffect } {
  const r = new Rng((seed ^ (kind === 'pre' ? 0x51 : 0xa7)) >>> 0), c = context(s, f);
  const reporter = REPORTERS[Math.floor(r.next() * REPORTERS.length)];
  if (r.next() < 0.35) return { ...playerInterview(club, c, kind, r, s.date) };
  return { iv: { kind, fixture: f.id, reporter, questions: kind === 'pre' ? preQuestions(c, r) : postQuestions(c) } };
}

/** Ein Spieler spricht mit der Presse: Was er sagt, hängt von seiner Stimmung und seinen Einsätzen ab */
function playerInterview(club: Club, c: Ctx, kind: 'pre' | 'post', r: Rng, date: string): { item: PressItem; playerId: string; effect: AnswerEffect } {
  const ps = club.squad.players;
  const p = ps[Math.floor(r.next() * ps.length)];
  const mo = club.dev[p.id]?.morale ?? 60;
  const won = c.us !== undefined && c.us > (c.them ?? 0), lost = c.us !== undefined && c.us < (c.them ?? 0);
  type L = { tone: Tone; text: string; effect: AnswerEffect };
  const lines: L[] = mo < 40 ? [
    { tone: 'neg', text: `${p.name} ist unzufrieden: „Ich verstehe manche Entscheidungen des Trainers nicht.“`, effect: { morale: -1, climate: -1, pop: -1 } },
    { tone: 'neg', text: `${p.name} deutet einen Wechsel an: „Ich will spielen, notfalls woanders.“`, effect: { climate: -1, pop: -1 } },
  ] : mo > 70 ? [
    { tone: 'pos', text: `${p.name} schwärmt: „Die Stimmung in der Kabine ist so gut wie lange nicht.“`, effect: { pop: 2, climate: 1 } },
    { tone: 'pos', text: `${p.name} lobt den Trainer: „Er hat uns besser gemacht.“`, effect: { pop: 1, climate: 2, rep: 1 } },
  ] : [
    { tone: 'neu', text: `${p.name}: „Wir nehmen jedes Spiel, wie es kommt.“`, effect: { climate: 1 } },
    { tone: kind === 'pre' ? 'pos' : 'neu', text: kind === 'pre' ? `${p.name} vor dem Spiel gegen ${c.opp}: „Wir haben einen Plan, und den ziehen wir durch.“` : `${p.name}: „Wir schauen uns das Video an und lernen daraus.“`, effect: { pop: 1 } },
  ];
  if (kind === 'post' && won) lines.push({ tone: 'pos', text: `${p.name} nach dem Sieg gegen ${c.opp}: „Das hat richtig Spaß gemacht, die Fans waren der Wahnsinn.“`, effect: { pop: 2 } });
  if (kind === 'post' && lost) lines.push({ tone: 'neg', text: `${p.name} nach der Niederlage gegen ${c.opp}: „Einige haben heute nicht alles gegeben.“`, effect: { morale: -1, climate: -1 } });
  if (kind === 'pre' && r.next() < 0.3) lines.push({ tone: 'neg', text: `${p.name} provoziert vor dem Spiel: „${c.opp}? Die schlagen wir im Schlaf.“`, effect: { pop: 1, climate: -2 } });
  const l = lines[Math.floor(r.next() * lines.length)];
  return { playerId: p.id, effect: l.effect, item: { date, who: 'player', title: kind === 'pre' ? 'Spielerstimme vor dem Spiel' : 'Spielerstimme nach dem Spiel', text: l.text, tone: l.tone, player: p.id } };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Wirkung auf Verein und Manager anwenden; morale wirkt auf alle Spieler (beim Spielerinterview stärker auf den Sprecher) */
export function applyEffect(club: Club, mgr: Manager | undefined, e: AnswerEffect, speaker?: string): { club: Club; mgr?: Manager } {
  const m = mediaOf(club);
  let dev = club.dev;
  if (e.morale || speaker) {
    dev = { ...dev };
    for (const id of Object.keys(dev)) {
      const d = (e.morale ?? 0) * 2 + (speaker === id ? (e.morale ?? 0) * 2 : 0);
      if (d) dev[id] = { ...dev[id], morale: clamp((dev[id].morale ?? 60) + d, 0, 100) };
    }
  }
  const popularity = e.pop ? clamp((club.popularity ?? 50) + e.pop, 1, 100) : club.popularity;
  return {
    club: { ...club, dev, ...(popularity !== undefined ? { popularity } : {}), media: { ...m, climate: clamp(m.climate + (e.climate ?? 0), 1, 100) } },
    mgr: mgr && e.rep ? { ...mgr, rep: clamp(mgr.rep + e.rep, 0, 100) } : mgr,
  };
}

/** Antworten des Managers auswerten: Wirkungen summieren, Zitate in den Pressespiegel */
export function answerInterview(club: Club, mgr: Manager | undefined, iv: Interview, picks: number[], date: string): { club: Club; mgr?: Manager; lines: string[] } {
  const sum: AnswerEffect = {};
  const items: PressItem[] = [];
  iv.questions.forEach((q, i) => {
    const a = q.answers[picks[i] ?? 0] ?? q.answers[0];
    for (const k of ['pop', 'climate', 'rep', 'morale'] as const) if (a.effect[k]) sum[k] = (sum[k] ?? 0) + a.effect[k]!;
    items.push({ date, who: 'mgr', title: iv.kind === 'pre' ? 'Trainer vor dem Spiel' : 'Trainer nach dem Spiel', text: a.quote, tone: a.tone });
  });
  const r = applyEffect(club, mgr, sum);
  const m = mediaOf(r.club);
  const lines = [
    sum.pop ? `Popularität ${sum.pop > 0 ? '+' : ''}${sum.pop}` : '',
    sum.climate ? `Medienklima ${sum.climate > 0 ? '+' : ''}${sum.climate}` : '',
    sum.rep ? `Deine Bekanntheit ${sum.rep > 0 ? '+' : ''}${sum.rep}` : '',
    sum.morale ? `Stimmung im Team ${sum.morale > 0 ? 'besser' : 'schlechter'}` : '',
  ].filter(Boolean);
  return { club: { ...r.club, media: { ...m, press: [...m.press, ...items], done: [...m.done, `${iv.fixture}:${iv.kind}`].slice(-60) } }, mgr: r.mgr, lines };
}

/** Spielerinterview eintragen (ohne dass der Manager es sieht) */
export function addPlayerInterview(club: Club, mgr: Manager | undefined, fixture: string, kind: 'pre' | 'post', item: PressItem, effect: AnswerEffect): { club: Club; mgr?: Manager } {
  const r = applyEffect(club, mgr, effect, item.player);
  const m = mediaOf(r.club);
  return { club: { ...r.club, media: { ...m, press: [...m.press, item], done: [...m.done, `${fixture}:${kind}`].slice(-60) } }, mgr: r.mgr };
}

export const interviewDone = (club: Club, fixture: string, kind: 'pre' | 'post'): boolean => mediaOf(club).done.includes(`${fixture}:${kind}`);

/** Pressespiegel der Woche: Spielberichte der eigenen Spiele, Interviews, Medienklima. Leert die gesammelten Einträge. */
export function pressReview(s: Season, club: Club): { club: Club; title: string; text: string; paper: Newspaper } | null {
  const m = mediaOf(club), from = addDays(s.date, -6);
  const games = s.fixtures.filter(f => f.result && f.date >= from && f.date <= s.date && (f.home === s.user || f.away === s.user));
  if (!games.length && !m.press.length) return null;
  const tone = m.climate >= 60 ? 'wohlwollend' : m.climate <= 40 ? 'kritisch' : 'sachlich';
  const reports = games.map(f => {
    const home = f.home === s.user, us = home ? f.result!.h : f.result!.a, them = home ? f.result!.a : f.result!.h, opp = baseTeamName(home ? f.away : f.home);
    const head = us > them ? (us - them >= 15 ? `Souverän! Klarer ${us}:${them}-Erfolg gegen ${opp}` : `Arbeitssieg: ${us}:${them} gegen ${opp}`)
      : us < them ? (them - us >= 15 ? `Debakel: ${us}:${them} gegen ${opp}` : `Knapp daneben: ${us}:${them} gegen ${opp}`)
      : `Punkteteilung beim ${us}:${them} gegen ${opp}`;
    return `📰 ${head}`;
  });
  const quotes = m.press.map(p => `${p.who === 'player' ? '🗣' : '🎙'} ${p.title}: ${p.text}`);
  const text = [`Die Presse berichtet diese Woche ${tone} über den Verein (Medienklima ${Math.round(m.climate)}).`, ...reports, ...quotes].join('\n');
  const paper = buildPaper(s, club, m, (s.seed ^ Date.parse(s.date) / 864e5) >>> 0);
  return { club: { ...club, media: { ...m, press: [] } }, title: 'Pressespiegel der Woche', text, paper };
}
