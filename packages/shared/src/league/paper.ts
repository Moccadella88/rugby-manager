/**
 * Pressespiegel als Zeitungsseite: Schlagzeile, Spielbericht, Interview-Auszüge, Stimmen aus der Kabine,
 * Nachrichten aus dem Kader, Liga-Rundschau, Tabelle, Kommentar und Zahl der Woche.
 */
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import type { MediaState } from './media.ts';
import { addDays, fixtureLabel, table, type Fixture, type Season } from './season.ts';
import { baseTeamName, teamById } from './teams.ts';

export type PaperImage = 'action' | 'crowd' | 'coach' | 'player' | 'trophy' | 'rain' | 'ball';

export interface PaperArticle {
  kind: 'match' | 'interview' | 'voices' | 'squad' | 'league' | 'table' | 'comment' | 'short' | 'number';
  kicker?: string;
  title: string;
  body: string[];
  img?: PaperImage;
  caption?: string;
  /** Tabelle: Platz, Team, Punkte, eigenes Team */
  rows?: { pos: number; team: string; played: number; pts: number; me?: boolean }[];
  /** Zitat groß hervorgehoben */
  quote?: { text: string; who: string };
  byline?: string;
}

export interface Newspaper {
  name: string;
  edition: string;
  date: string;
  issue: number;
  price: string;
  headline: string;
  sub: string;
  lead?: PaperArticle;
  articles: PaperArticle[];
}

const REPORTERS = ['Lena Hartmann', 'Tom Becker', 'Mara Vogt', 'Jonas Keller', 'Sofia Brandt', 'Paul Wegner', 'Ida Krause'];

const pick = <T>(r: Rng, a: T[]): T => a[Math.floor(r.next() * a.length)];
const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
/** Nur das wörtliche Zitat („…“) aus einem Pressetext */
const spoken = (t: string) => t.match(/„([^“]+)“/)?.[1] ?? t;
const firstSentence = (t: string) => (t.split(/(?<=[.!?])\s/)[0] ?? t).trim();

const HEAD = {
  winBig: ['{short} überrollt {opp}', 'Gala! {us}:{them} gegen {opp}', '{opp} ohne Chance', 'Machtdemonstration von {short}', 'Ein Fest für die Fans'],
  win: ['{short} beißt sich durch', 'Arbeitssieg gegen {opp}', 'Zittern bis zum Schluss', 'Knapp, aber verdient', '{short} jubelt in letzter Minute'],
  draw: ['Punkteteilung gegen {opp}', 'Remis-Krimi', 'Keiner will verlieren', 'Unentschieden nach Abnutzungskampf'],
  loss: ['Knapp vorbei gegen {opp}', 'Bittere Pleite für {short}', 'Am Ende fehlte die Kraft', 'Lehrgeld gegen {opp}'],
  lossBig: ['Debakel gegen {opp}!', '{opp} zerlegt {short}', 'Schwarzer Tag für {short}', 'Ein Spiel zum Vergessen'],
};
const INTRO = {
  winBig: ['{team} hat {where} einen deutlichen {us}:{them}-Erfolg gegen {opp} gefeiert.', 'Mit {us}:{them} schickte {team} {where} den Gegner {opp} nach Hause.'],
  win: ['{team} hat {where} ein enges Spiel gegen {opp} mit {us}:{them} für sich entschieden.', 'Es war kein Glanzstück, aber {team} gewann {where} mit {us}:{them} gegen {opp}.'],
  draw: ['{team} und {opp} trennten sich {where} mit {us}:{them}.', 'Nach 80 umkämpften Minuten stand es {where} {us}:{them} zwischen {team} und {opp}.'],
  loss: ['{team} hat {where} knapp mit {us}:{them} gegen {opp} verloren.', 'Am Ende fehlten {team} {where} nur wenige Punkte: {us}:{them} gegen {opp}.'],
  lossBig: ['{team} ging {where} mit {us}:{them} gegen {opp} unter.', 'Eine deutliche {us}:{them}-Niederlage musste {team} {where} gegen {opp} hinnehmen.'],
};
const MOOD = {
  good: ['Die Fans feierten ihre Mannschaft noch lange nach dem Abpfiff.', 'In der Kabine wurde laut gesungen.', 'Auf den Rängen herrschte beste Stimmung.'],
  bad: ['Viele Zuschauer verließen das Stadion schon vor dem Abpfiff.', 'Mit hängenden Köpfen schlichen die Spieler vom Platz.', 'Pfiffe begleiteten die Mannschaft in die Kabine.'],
  even: ['Beide Teams schenkten sich nichts.', 'Ein echtes Abnutzungsduell, wie es Rugbyfans lieben.'],
};

/** Ergebnisgruppe aus eigener Sicht */
const bucket = (us: number, them: number) => {
  const d = us - them;
  return d >= 15 ? 'winBig' : d > 0 ? 'win' : d === 0 ? 'draw' : d > -15 ? 'loss' : 'lossBig';
};

const names = (club: Club) => new Map(club.squad.players.map(p => [p.id, p.name]));

/** Spielbericht eines eigenen Spiels */
function matchReport(s: Season, club: Club, f: Fixture, r: Rng, pos: number): { art: PaperArticle; head: string; b: string } {
  const home = f.home === s.user, res = f.result!;
  const us = home ? res.h : res.a, them = home ? res.a : res.h, tu = home ? res.th : res.ta, tt = home ? res.ta : res.th;
  const oppId = home ? f.away : f.home, opp = baseTeamName(oppId), team = teamById(s.user).name, short = baseTeamName(s.user);
  const b = bucket(us, them), v = { team, short, opp, us, them, where: home ? 'vor heimischem Publikum' : `bei ${opp}` };
  const body: string[] = [fill(pick(r, INTRO[b as keyof typeof INTRO]), v) + ` ${tu ? `${tu} Versuch${tu === 1 ? '' : 'e'} standen` : 'Kein Versuch stand'} am Ende auf der Habenseite, ${tt || 'keiner'} beim Gegner.`.replace('1 Versuch standen', 'Ein Versuch stand')];
  const nm = names(club), rep = Object.entries(f.report ?? {}).map(([id, x]) => ({ n: nm.get(id), ...x })).filter(x => x.n);
  const tries = rep.filter(x => x.tries > 0).sort((a, c) => c.tries - a.tries);
  if (tries.length) body.push(`Die Versuche legten ${tries.map(x => `${x.n}${x.tries > 1 ? ` (${x.tries})` : ''}`).join(', ').replace(/, ([^,]*)$/, ' und $1')}.`);
  const top = [...rep].sort((a, c) => c.points - a.points)[0];
  if (top && top.points >= 5) body.push(`Bester Punktesammler war ${top.n} mit ${top.points} Punkten${top.tries ? '' : ', alle vom Kicking-Tee'}.`);
  const bonus: string[] = [];
  if (f.stage === 'league' && tu >= 4) bonus.push('den Offensivbonus für vier oder mehr Versuche');
  if (f.stage === 'league' && us < them && them - us <= 7) bonus.push('einen Defensivbonus');
  if (bonus.length) body.push(`Dazu gab es ${bonus.join(' und ')}.`);
  body.push(pick(r, b.startsWith('win') ? MOOD.good : b === 'draw' ? MOOD.even : MOOD.bad) + (f.stage === 'league' && pos ? ` In der Tabelle steht ${short} nun auf Platz ${pos}.` : ''));
  const opts = HEAD[b as keyof typeof HEAD], head = fill(pick(r, opts), v);
  const title = fill(pick(r, opts.filter(x => fill(x, v) !== head)), v);
  return {
    head, b,
    art: { kind: 'match', kicker: `${fixtureLabel(f)} · ${teamById(f.home).name} ${res.h}:${res.a} ${teamById(f.away).name}`, title, body, img: b.startsWith('win') ? 'action' : b === 'draw' ? 'ball' : 'rain',
      caption: b.startsWith('win') ? `Durchbruch: ${short} setzt sich gegen ${opp} durch.` : b === 'draw' ? 'Hart umkämpft: Kein Team konnte sich absetzen.' : `Enttäuschung bei ${short}.`, byline: pick(r, REPORTERS) },
  };
}

/** Zeitung zur Woche bauen */
export function buildPaper(s: Season, club: Club, m: MediaState, seed: number): Newspaper {
  const r = new Rng(seed >>> 0), from = addDays(s.date, -6), short = baseTeamName(s.user);
  const games = s.fixtures.filter(f => f.result && f.date >= from && f.date <= s.date && (f.home === s.user || f.away === s.user)).sort((a, b) => a.date.localeCompare(b.date));
  const rows = table(s), pos = rows.findIndex(x => x.team === s.user) + 1;
  const articles: PaperArticle[] = [];
  let lead: PaperArticle | undefined, headline = '', sub = '';
  // Spielberichte
  const reps = games.map(f => matchReport(s, club, f, r, pos));
  if (reps.length) { const last = reps[reps.length - 1]; lead = last.art; headline = last.head; articles.push(...reps.slice(0, -1).map(x => x.art)); }
  // Interviews: Trainer
  const mgr = m.press.filter(p => p.who === 'mgr'), coach = club.mgr?.name ?? 'Der Trainer';
  if (mgr.length) {
    const q = mgr.find(p => p.title.includes('nach')) ?? mgr[0], said = spoken(q.text);
    articles.push({ kind: 'interview', kicker: 'Interview', title: pick(r, ['Das sagt der Trainer', 'Klare Worte vom Trainer', `${coach} im Gespräch`]),
      body: mgr.map(p => `${p.title.replace(/^Trainer v/, 'V').replace(/^Trainer n/, 'N')}: ${p.text}`), quote: { text: said, who: coach }, img: 'coach', byline: pick(r, REPORTERS) });
    if (!sub) sub = `${coach}: „${said.length > 90 ? said.slice(0, 87).replace(/\s\S*$/, '') + ' …' : said}“`;
  }
  // Stimmen aus der Kabine
  const voices = m.press.filter(p => p.who === 'player');
  if (voices.length) articles.push({ kind: 'voices', kicker: 'Exklusiv', title: pick(r, ['Stimmen aus der Kabine', 'Das sagen die Spieler', 'Was die Profis denken']), body: voices.map(p => p.text), img: 'player' });
  // Aus dem Kader: Spielerereignisse der Woche
  const evs = s.events.filter(e => e.date >= from && e.date <= s.date);
  const squad = evs.filter(e => e.kind === 'player');
  if (squad.length) articles.push({ kind: 'squad', kicker: 'Aus dem Kader', title: squad[0].title, body: squad.slice(0, 4).map((e, i) => (i ? `${e.title}: ` : '') + e.text) });
  // Liga-Rundschau
  const mine = new Set(rows.map(x => x.team));
  const others = s.fixtures.filter(f => f.result && f.date >= from && f.date <= s.date && f.home !== s.user && f.away !== s.user && mine.has(f.home)).slice(0, 7);
  if (others.length) {
    const big = [...others].sort((a, b) => Math.abs(b.result!.h - b.result!.a) - Math.abs(a.result!.h - a.result!.a))[0];
    const bw = big.result!.h >= big.result!.a ? big.home : big.away, bl = bw === big.home ? big.away : big.home;
    articles.push({ kind: 'league', kicker: 'Liga-Rundschau', title: pick(r, ['Die anderen Spiele', 'Rund um die Liga', 'Ergebnisse der Woche']),
      body: [`Den deutlichsten Sieg feierte ${teamById(bw).name} gegen ${teamById(bl).name}.`, ...others.map(f => `${teamById(f.home).name} ${f.result!.h}:${f.result!.a} ${teamById(f.away).name}`)] });
  }
  // Tabelle
  if (rows.length && rows.some(x => x.played)) {
    const show = rows.map((x, i) => ({ x, i })).filter(({ x, i }) => i < 5 || x.team === s.user);
    articles.push({ kind: 'table', kicker: 'Tabelle', title: s.league?.name ?? 'Liga', body: [], rows: show.map(({ x, i }) => ({ pos: i + 1, team: baseTeamName(x.team), played: x.played, pts: x.points, me: x.team === s.user })) });
    if (!headline && pos) headline = pos === 1 ? `${short} grüßt von der Spitze` : pos > rows.length - 2 ? `${short} steckt im Keller fest` : `${short} auf Platz ${pos}`;
  }
  // Kommentar nach Medienklima
  const cl = m.climate, lastB = reps.length ? reps[reps.length - 1].b : '';
  const comment = cl >= 60
    ? [`Man darf sich freuen über das, was bei ${short} gerade wächst.`, lastB.startsWith('loss') ? 'Auch eine Niederlage ändert nichts daran, dass die Richtung stimmt.' : 'Die Mannschaft spielt mutig, der Trainer findet die richtigen Worte.', 'Weiter so!']
    : cl <= 40
      ? [`Bei ${short} knirscht es.`, lastB.startsWith('win') ? 'Ein Sieg allein macht noch keinen Frühling.' : 'Die Leistungen reichen nicht, die Ausreden werden lauter.', 'Die Verantwortlichen müssen sich fragen, wohin die Reise gehen soll.']
      : [`Bei ${short} ist noch nicht alles Gold, was glänzt, aber vieles auf einem guten Weg.`, 'Die nächsten Wochen werden zeigen, wohin es geht.'];
  articles.push({ kind: 'comment', kicker: 'Kommentar', title: cl >= 60 ? 'Die Richtung stimmt' : cl <= 40 ? 'Zeit für Antworten' : 'Abwarten', body: comment, byline: pick(r, REPORTERS) });
  // Kurz notiert: übrige Meldungen der Woche
  const skip = /^(Sieg!|Niederlage|Unentschieden|Ergebnisse|Pressespiegel)/;
  const shorts = evs.filter(e => e.kind === 'info' && !skip.test(e.title) && !e.fixture).slice(-5);
  if (shorts.length) articles.push({ kind: 'short', kicker: 'Kurz notiert', title: 'Meldungen', body: shorts.map(e => `${e.title}: ${firstSentence(e.text)}`) });
  // Zahl der Woche
  const season = s.fixtures.filter(f => f.result && !f.friendly && (f.home === s.user || f.away === s.user));
  const tries = season.reduce((a, f) => a + (f.home === s.user ? f.result!.th : f.result!.ta), 0);
  if (season.length) articles.push({ kind: 'number', kicker: 'Zahl der Woche', title: String(tries), body: [`So viele Versuche hat ${short} in ${season.length} Pflichtspiel${season.length === 1 ? '' : 'en'} dieser Saison gelegt.`] });
  if (!headline) headline = squad.length ? squad[0].title : `Neues aus ${teamById(s.user).city ?? short}`;
  if (!sub) sub = pos ? `${short} steht auf Platz ${pos} von ${rows.length}` : '';
  const week = Math.max(1, Math.round((Date.parse(s.date) - Date.parse(s.fixtures[0]?.date ?? s.date)) / 6048e5) + 1);
  return { name: 'Rugby Rundschau', edition: s.league?.name ?? 'Sportzeitung', date: s.date, issue: week, price: '1,80 €', headline, sub, lead, articles };
}
