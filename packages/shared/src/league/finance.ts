/**
 * Finanzen des eigenen Vereins: Verträge, Marktwerte, Vereinshistorie der Spieler, Budget,
 * Transferliste und Leihliste. Alle Beträge in Tausend Euro (T€).
 *
 * Grundstock für spätere Vertragsverhandlungen, Transfers und Leihgeschäfte: Verlängerungen
 * sind schon spielbar; Spieler auf der Transfer- oder Leihliste bekommen Interesse angezeigt,
 * Angebote anderer Vereine folgen in einer späteren Ausbaustufe.
 */
import { overall, salaryOf, type Squad, type SquadPlayer } from '../squad.ts';
import { RuleError } from '../match/rules.ts';
import { COUNTRIES, countryById } from './world.ts';
import { LEAGUE_TEAMS, teamById, tierTeamIds } from './teams.ts';
import type { Season } from './season.ts';
import { initialSponsors, sponsorIncome, type Sponsors } from './sponsors.ts';
import { basePop, capacityOf, fanDemand, gameIncome, initialStadium, stadiumOf, stadiumUpkeep, type Stadium } from './stadium.ts';
import { initialMerch, type Merch } from './merch.ts';
import { initialStaff, staffOf, staffPayroll, type Staff } from './staff.ts';

export interface Contract {
  /** Gehalt in T€ pro Jahr */
  salary: number;
  /** Vertrag läuft bis zum 30. Juni dieses Jahres */
  until: number;
  /** Im Verein seit (Jahr) */
  since: number;
  /** Ausstiegsklausel in T€ (nur bei manchen Verträgen) */
  clause?: number;
  /** Leihvertrag (eingeliehener Spieler): Gehalt ist der eigene Anteil */
  loan?: boolean;
  /** Erfolgsprämien: je Sieg und je Titel (Meisterschaft, Vereinspokal) in T€ */
  bonus?: PlayerBonus;
}
export interface PlayerBonus { win: number; title: number }
/** So viel ist dem Spieler die Prämie pro Jahr wert (er rechnet mit etwa neun Siegen und selten einem Titel) */
export const bonusWorth = (b?: PlayerBonus): number => (b ? b.win * 9 + b.title * 0.3 : 0);
const cleanBonus = (b?: PlayerBonus): PlayerBonus | undefined => {
  if (!b) return undefined;
  const win = Math.max(0, Math.round(Number(b.win) || 0)), title = Math.max(0, Math.round(Number(b.title) || 0));
  return win || title ? { win, title } : undefined;
};
export { cleanBonus };

/** Angebot eines anderen Vereins für einen eigenen Spieler */
export interface Offer {
  id: number;
  player: string;
  club: string;
  clubName: string;
  kind: 'transfer' | 'loan';
  /** Ablöse in T€ (Leihe: 0) */
  fee: number;
  /** Leihe: Anteil am Gehalt, den der andere Verein zahlt (0–1) */
  share: number;
  /** Leihe: Ende der Leihe (ISO-Datum) */
  until: string;
  date: string;
  /** Angebot gilt bis (ISO-Datum) */
  expires: string;
  /** Verdeckte Obergrenze des Vereins (Ablöse bzw. Gehaltsanteil) */
  max: number;
  /** Letztes Angebot: Nachverhandeln beendet die Gespräche */
  final?: boolean;
}

/** Laufende Leihe: eigener Spieler bei einem anderen Verein (out) oder fremder Spieler im eigenen Kader (in) */
export interface Loan {
  player: string;
  name: string;
  dir: 'out' | 'in';
  club: string;
  clubName: string;
  until: string;
  /** Gehaltsanteil, den der aufnehmende Verein zahlt */
  share: number;
  /** Leihe nach außen: Spieler, Trainingsstand und Alter für die Rückkehr */
  keep?: { p: SquadPlayer; rt: Record<string, number>; dev: unknown };
}

/** Wechsel zwischen zwei anderen Vereinen (Transfernews) */
export interface WorldMove { key: string; name: string; from: string; fromName: string; to: string; toName: string; fee: number; date: string; /** Verkaufter eigener Spieler (Stand beim Wechsel) */ p?: SquadPlayer }

/** Laufende Verhandlung um einen Spieler eines anderen Vereins */
/**
 * Verhandlung auf dem Transfermarkt: erst Einigung mit dem Spieler (agreed), dann Ablöse mit dem Verein (rounds, counter).
 * rival: Gehalt, mit dem der bisherige Verein bei auslaufendem Vertrag nachzieht.
 */
export interface Talk { rounds: number; counter?: number; closed?: boolean; agreed?: { years: number; salary: number; bonus?: PlayerBonus }; prounds?: number; rival?: number }
/** Vorvertrag eines neuen Spielers: kommt zur neuen Saison ablösefrei */
export interface Incoming { key: string; p: SquadPlayer; age: number; salary: number; years: number; fromName: string; date: string; bonus?: PlayerBonus }
/** Ein anderer Verein verhandelt mit einem eigenen Spieler mit auslaufendem Vertrag; der Verein darf bis expires nachziehen */
export interface Poach { club: string; clubName: string; salary: number; years: number; expires: string }

export type MarketStatus = 'transfer' | 'loan';
export const MARKET_LABEL: Record<MarketStatus, string> = { transfer: 'Transferliste', loan: 'Leihliste' };

export interface LedgerEntry { date: string; text: string; amount: number }

export interface Finances {
  v: 1;
  /** Kontostand T€ */
  balance: number;
  /** Gehaltsbudget pro Jahr T€ (Obergrenze für die Summe der Gehälter) */
  wageBudget: number;
  /** Transferbudget T€ */
  transferBudget: number;
  contracts: Record<string, Contract>;
  /** Spieler auf der Transfer- oder Leihliste */
  market: Record<string, MarketStatus>;
  /** Buchungen und Vertragsereignisse, neueste zuerst */
  ledger: LedgerEntry[];
  /** Offene Angebote anderer Vereine (fehlt in alten Ständen) */
  offers?: Offer[];
  /** Laufende Leihen */
  loans?: Loan[];
  /** Verhandlungen auf dem Transfermarkt je Marktschlüssel */
  talks?: Record<string, Talk>;
  /** Bereits verpflichtete Spieler (Marktschlüssel), damit niemand doppelt kommt */
  signed?: string[];
  /** Vorverträge: Spieler-ID → neuer Verein (geht am Saisonende ablösefrei) */
  leaving?: Record<string, string>;
  /** Wechsel unter anderen Vereinen, neueste zuerst */
  world?: WorldMove[];
  /** Fortlaufende Nummer für Angebote und neue Spieler-IDs */
  nextId?: number;
  /** Sponsorverträge und Angebote (fehlt in alten Ständen: wird angelegt) */
  sponsors?: Sponsors;
  /** Vorverträge neuer Spieler (kommen am 1. Juli) */
  incoming?: Incoming[];
  /** Fremde Angebote an eigene Spieler mit auslaufendem Vertrag */
  poach?: Record<string, Poach>;
  /** Stadion: Ausbau, Eintrittspreis, Baustelle */
  stadium?: Stadium;
  /** Fanartikel: Sortiment, Lager, Onlineshop */
  merch?: Merch;
  /** Mitarbeiterstab */
  staff?: Staff;
}

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r5 = (v: number) => Math.round(v / 5) * 5;

/** Jahr, in dem die laufende Saison endet (Saison 2026/27 → 2027) */
export function seasonEnd(s: Pick<Season, 'date'>): number {
  const [y, m] = s.date.split('-').map(Number);
  return m >= 7 ? y + 1 : y;
}

/** Restlaufzeit in Spielzeiten (0 = läuft am Saisonende aus) */
export const yearsLeft = (c: Contract, end: number): number => Math.max(0, c.until - end);

/** Vertrag bei Spielbeginn: Laufzeit 1 bis 4 Jahre, junge Talente und Stars länger gebunden */
export function initialContract(p: SquadPlayer, age: number, end: number): Contract {
  // Spielertrainer: spielt ohne eigenes Spielergehalt, solange er Manager ist
  if (p.pc) return { salary: 0, until: 2099, since: end - 1 };
  const h = hash(p.name + '#contract');
  const ovr = overall(p);
  const len = clamp(1 + (h % 3) + (age <= 23 || ovr >= 70 ? 1 : 0) - (age >= 32 ? 1 : 0), 1, 4);
  const until = end + len - 1;
  const since = Math.max(end - 1 - ((h >>> 4) % 6), end - 1 - Math.max(0, age - 19));
  const salary = p.salary ?? salaryOf(p, age, true);
  return { salary, until, since, ...(ovr >= 68 && h % 3 === 0 ? { clause: r5(salary * 6) } : {}) };
}

/**
 * Einnahmen pro Saison (Prognose) in T€: Zuschauer (Stadion, Eintrittspreis, Popularität), Gastronomie,
 * Sponsoren, TV/Verband (Flutlicht bringt etwas mehr). Fanartikel werden wöchentlich gebucht und stehen nicht hier.
 */
export function incomeForecast(season: Season, fin?: Finances, pop?: number): { label: string; amount: number }[] {
  const st = stadiumOf(fin, season), popularity = pop ?? basePop(season);
  const home = season.fixtures.filter(f => f.home === season.user && f.stage === 'league').length;
  const tier = season.league?.tier ?? 1, country = season.league?.country ?? 'fr';
  const c = countryById(country), tv = c.tiers[Math.min(tier, c.tiers.length) - 1].tv;
  const g = gameIncome(st, season, popularity);
  return [
    { label: `Zuschauer (${home} Heimspiele, ${g.fans.toLocaleString('de-DE')} von ${capacityOf(st).toLocaleString('de-DE')} im Schnitt, ${String(st.ticket).replace('.', ',')} €)`, amount: r5(g.tickets * home) },
    { label: 'Gastronomie im Stadion', amount: r5(g.catering * home) },
    ...(g.vip ? [{ label: 'VIP-Logen und Bankett (Vereinsheim)', amount: r5(g.vip * home) }] : []),
    ...sponsorIncome(fin, season),
    { label: `TV-Gelder und Verband${st.level.lights ? ' (mit Flutlicht)' : ''}`, amount: r5(tv * (1 + 0.05 * st.level.lights)) },
  ];
}

/** Kosten pro Saison ohne Spielergehälter: Mitarbeiterstab, Stadionbetrieb, Reisen und Verwaltung */
export function costForecast(season: Season, fin: Finances | undefined, income: number): { label: string; amount: number }[] {
  const st = stadiumOf(fin, season);
  return [
    { label: 'Mitarbeiterstab (Trainer, Ärzte, Betreuer)', amount: staffPayroll(staffOf(fin, season)) },
    { label: 'Stadionbetrieb', amount: stadiumUpkeep(st, season) },
    { label: 'Reisen und Verwaltung', amount: r5(income * 0.08) },
  ];
}

/** Gehaltssumme aller Verträge pro Jahr */
export const payroll = (f: Finances): number => {
  const all = Object.values(f.contracts).reduce((a, c) => a + c.salary, 0);
  // Verliehene Spieler: den Anteil des anderen Vereins spart man
  const saved = (f.loans ?? []).filter(l => l.dir === 'out').reduce((a, l) => a + (f.contracts[l.player]?.salary ?? 0) * l.share, 0);
  return Math.round(all - saved);
};

/** Finanzen bei Spielbeginn (oder für alte Spielstände): Verträge für alle Spieler, Budget nach Liga und Stadion */
export function createFinances(squad: Squad, ages: Record<string, number>, season: Season): Finances {
  const end = seasonEnd(season);
  const contracts: Record<string, Contract> = {};
  for (const p of squad.players) contracts[p.id] = initialContract(p, ages[p.id] ?? p.age ?? 26, end);
  const sum = Object.values(contracts).reduce((a, c) => a + c.salary, 0);
  const income = incomeForecast(season).reduce((a, x) => a + x.amount, 0);
  return {
    v: 1,
    balance: r5(Math.max(300, income * 0.25)),
    wageBudget: r5(sum * 1.08),
    transferBudget: r5(Math.max(100, income * 0.08)),
    contracts, market: {}, sponsors: initialSponsors(season), stadium: initialStadium(season), merch: initialMerch(fanDemand(initialStadium(season), basePop(season))), staff: initialStaff(season, { contracts }),
    ledger: [{ date: season.date, text: 'Saisonstart: Budget vom Vorstand freigegeben', amount: 0 }],
  };
}

/** Fehlende Verträge ergänzen (neue Spieler, alte Stände) */
export function syncFinances(f: Finances, squad: Squad, ages: Record<string, number>, season: Season): Finances {
  const end = seasonEnd(season);
  if (!f.sponsors) f = { ...f, sponsors: initialSponsors(season) };
  if (!f.stadium) f = { ...f, stadium: initialStadium(season) };
  if (!f.merch) f = { ...f, merch: initialMerch(fanDemand(stadiumOf(f, season), basePop(season))) };
  if (!f.staff) f = { ...f, staff: initialStaff(season, f) };
  const missing = squad.players.filter(p => !f.contracts[p.id]);
  if (!missing.length) return f;
  const contracts = { ...f.contracts };
  for (const p of missing) contracts[p.id] = initialContract(p, ages[p.id] ?? p.age ?? 26, end);
  return { ...f, contracts };
}

/**
 * Marktwert in T€: Qualität, Alter und Restlaufzeit. Ein auslaufender Vertrag drückt den Wert,
 * denn im Sommer kann der Spieler ablösefrei gehen.
 */
export function marketValue(p: SquadPlayer, age: number, c: Contract | undefined, end: number, ovr = overall(p)): number {
  const q = Math.max(0, ovr - 38);
  // Weltklasse (über 75) wird deutlich teurer: bei 95 rund das Dreieinhalbfache der reinen Kurve
  const base = (20 + q * q * 0.9) * (1 + Math.max(0, ovr - 75) / 8);
  const ageF = age <= 21 ? 1.3 : age <= 25 ? 1.2 : age <= 29 ? 1 : age <= 32 ? 0.75 : 0.35;
  const formF = 0.85 + (p.form / 100) * 0.3;
  const yl = c ? yearsLeft(c, end) : 1;
  const contractF = yl === 0 ? 0.35 : yl === 1 ? 0.75 : 1;
  return r5(base * ageF * formF * contractF);
}

/** Marktwert eines Spielers bei einem anderen Verein (Vertrag fest je Spieler 1 bis 3 Jahre), optional für eine geschätzte Stärke */
export function foreignValue(team: string, p: SquadPlayer, end: number, ovr?: number): number {
  return marketValue(p, p.age ?? 26, { salary: p.salary ?? 50, until: end + (hashStr(`${team}:${p.name}`) % 3), since: 0 }, end, ovr);
}
const hashStr = (s: string): number => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/** Loyalität 0–1 (fest je Spieler): wie leicht er sich bei Verhandlungen mit etwas weniger zufriedengibt */
export const loyaltyOf = (p: { name: string }): number => (hash(p.name + '#loyal') % 100) / 100;

/**
 * Gehaltsforderung für eine Verlängerung um years Jahre: Marktgehalt aus der aktuellen Stärke,
 * gute Form erhöht sie, ältere Spieler wollen für lange Verträge mehr Sicherheit (Aufschlag).
 */
export function salaryDemand(p: SquadPlayer, age: number, years: number): number {
  const base = salaryOf(p, age, true);
  const form = 1 + (p.form - 50) / 250;
  const long = age >= 30 && years >= 3 ? 1.1 : years >= 3 ? 0.97 : 1;
  return r5(base * form * long);
}

export type OfferAnswer = { ok: true; text: string } | { ok: false; text: string; demand: number };

/** Antwort auf ein Angebot: ab der Forderung sicher, bis 10 % darunter nur bei loyalen Spielern */
export function answerOffer(p: SquadPlayer, age: number, years: number, salary: number, morale = 60): OfferAnswer {
  // Unzufriedene Spieler wollen mehr Geld, frustrierte gar nicht verlängern; zufriedene kommen entgegen
  const demand = Math.round(salaryDemand(p, age, years) * (1 + Math.max(0, 55 - morale) / 150) / 5) * 5;
  if (morale < 25) return { ok: false, text: `${p.name} ist frustriert und will den Verein verlassen. Über eine Verlängerung redet er gerade nicht.`, demand };
  if (years < 1 || years > 5) return { ok: false, text: 'Verträge laufen 1 bis 5 Jahre.', demand };
  if (age >= 34 && years > 2) return { ok: false, text: `${p.name} will in seinem Alter höchstens noch zwei Jahre unterschreiben.`, demand };
  if (salary >= demand) return { ok: true, text: `${p.name} ist einverstanden und unterschreibt.` };
  const gap = salary / demand;
  if (gap >= 0.95 && morale >= 75) return { ok: true, text: `${p.name} fühlt sich wohl im Verein und unterschreibt etwas unter seiner Forderung.` };
  if (gap >= 0.9 && loyaltyOf(p) >= 0.5) return { ok: true, text: `${p.name} fühlt sich dem Verein verbunden und unterschreibt etwas unter seiner Forderung.` };
  return { ok: false, text: `${p.name} lehnt ab. Er fordert ${demand.toLocaleString('de-DE')} T€ pro Jahr.`, demand };
}

/** Vertrag verlängern: prüft Antwort des Spielers und Gehaltsbudget, liefert die neuen Finanzen */
export function extendContract(f: Finances, p: SquadPlayer, age: number, years: number, salary: number, season: Season, morale = 60, bonus0?: PlayerBonus): { fin: Finances; text: string } {
  const bonus = cleanBonus(bonus0);
  const c = f.contracts[p.id];
  if (!c) throw new RuleError('Kein Vertrag gefunden.');
  if (c.loan) throw new RuleError(`${p.name} ist nur ausgeliehen. Über einen festen Vertrag entscheidet sein Verein.`);
  if (f.leaving?.[p.id]) throw new RuleError(`${p.name} hat schon einen Vorvertrag bei ${f.leaving[p.id]} unterschrieben und geht im Sommer.`);
  const po = f.poach?.[p.id];
  // Ein anderer Verein bietet: der eigene Verein darf nachziehen, muss aber mindestens gleich viel zahlen
  if (po && salary < po.salary) throw new RuleError(`${po.clubName} bietet ${p.name} ${po.salary.toLocaleString('de-DE')} T€ pro Jahr. Um ihn zu halten, musst du mindestens so viel bieten.`);
  const ans = po && salary >= po.salary && years >= 1 && years <= 5 && !(age >= 34 && years > 2) ? { ok: true as const, text: `${p.name} bleibt: Du ziehst mit dem Angebot von ${po.clubName} gleich und er verlängert.` } : answerOffer(p, age, years, salary + bonusWorth(bonus), morale);
  if (!ans.ok) throw new RuleError(ans.text);
  const newSum = payroll(f) - c.salary + salary;
  if (newSum > f.wageBudget) throw new RuleError(`Das Gehaltsbudget reicht nicht: ${newSum.toLocaleString('de-DE')} von ${f.wageBudget.toLocaleString('de-DE')} T€ pro Jahr.`);
  const end = seasonEnd(season);
  const until = end + years;
  const contracts = { ...f.contracts, [p.id]: { ...c, salary, until, bonus } };
  const entry = { date: season.date, text: `Vertrag mit ${p.name} bis 30.6.${until} verlängert (${salary.toLocaleString('de-DE')} T€ pro Jahr)`, amount: 0 };
  const poach = { ...(f.poach ?? {}) }; delete poach[p.id];
  return { fin: { ...f, contracts, poach, ledger: [entry, ...f.ledger].slice(0, 50) }, text: ans.text };
}

/** Spieler auf die Transfer- oder Leihliste setzen bzw. herunternehmen (null) */
export function setMarket(f: Finances, p: SquadPlayer, status: MarketStatus | null, season: Season): Finances {
  if (p.pc && status) throw new RuleError('Den Spielertrainer kannst du nicht anbieten: Das bist du selbst.');
  const market = { ...f.market };
  const was = market[p.id];
  if (status) market[p.id] = status; else delete market[p.id];
  const text = status ? `${p.name} auf die ${MARKET_LABEL[status]} gesetzt` : `${p.name} von der ${MARKET_LABEL[was ?? 'transfer']} genommen`;
  return { ...f, market, ledger: [{ date: season.date, text, amount: 0 }, ...f.ledger].slice(0, 50) };
}

/** Wie viele Vereine einen gelisteten Spieler beobachten (fest je Spieler, mehr bei hohem Marktwert) */
export function interestOf(p: SquadPlayer, value: number): number {
  return clamp(Math.round(value / 400) + (hash(p.name + '#interest') % 3), 0, 6);
}

/* ---------- Vereinshistorie ---------- */

export interface CareerStep { from: number; to: number | null; club: string; games: number; tries: number; loan?: boolean }

/** Erfundene Vereine anderer Länder und Ligen für die Historie */
function pastClubs(): string[] {
  const out = LEAGUE_TEAMS.map(t => t.name);
  for (const c of COUNTRIES) for (let t = 1; t <= c.tiers.length; t++) {
    if (c.id === 'fr' && t === 1) continue;
    for (const id of tierTeamIds(c.id, t).slice(0, 4)) { try { out.push(teamById(id).name); } catch { /* übersprungen */ } }
  }
  return out;
}
let CLUBS: string[] | null = null;

/** Laufbahn: Profi ab etwa 19, davor bis zu drei frühere Vereine (eine Station oft als Leihe), dann der eigene Verein */
export function careerOf(p: SquadPlayer, age: number, c: Contract | undefined, end: number, userClub: string): CareerStep[] {
  CLUBS ??= pastClubs();
  const h = hash(p.name + '#career');
  const since = c?.since ?? end - 1;
  const start = since - Math.max(0, age - (end - since) - 19);
  const tryRate = p.natural >= 11 ? 0.35 : p.natural >= 9 ? 0.15 : p.natural === 8 || p.natural === 7 ? 0.12 : 0.05;
  const perYear = clamp(Math.round(8 + (overall(p) - 43) / 3), 4, 22);
  const steps: CareerStep[] = [];
  let y = start, i = 0;
  // Bis zu fünf Stationen von 1 bis 4 Jahren; die letzte reicht bis zum Wechsel zum eigenen Verein
  while (y < since && i < 5) {
    const len = i === 4 ? since - y : Math.min(since - y, 1 + ((h >>> (i * 4)) % 4));
    if (len <= 0) break;
    const club = CLUBS[(h >>> (i * 5 + 3)) % CLUBS.length];
    const games = Math.round(perYear * len * (0.6 + ((h >>> (i + 7)) % 5) / 10));
    steps.push({ from: y, to: y + len, club: club === userClub ? CLUBS[(h + 1) % CLUBS.length] : club, games, tries: Math.round(games * tryRate), loan: i === 0 && age <= 25 && len === 1 && h % 2 === 0 });
    y += len; i++;
  }
  const here = Math.round(perYear * Math.max(0, end - 1 - since));
  steps.push({ from: since, to: null, club: userClub, games: here, tries: Math.round(here * tryRate) });
  return steps.reverse();
}
