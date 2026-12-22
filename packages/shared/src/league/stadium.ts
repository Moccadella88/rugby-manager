/**
 * Stadion: Ausbau (Plätze und Einrichtungen), Eintrittspreise und Zuschauerzahl.
 * Jede Einrichtung hat Stufen mit Baukosten, Bauzeit, jährlichen Betriebskosten und einem Bonus auf die
 * Anziehungskraft. Die Zuschauerzahl folgt der Nachfrage (Stadiongröße der Region, Popularität, Anziehungskraft)
 * und dem Preis: billigere Karten bringen mehr Leute, aber weniger Geld je Platz.
 */
import { RuleError } from '../match/rules.ts';
import type { Finances } from './finance.ts';
import type { Season } from './season.ts';
import { teamById } from './teams.ts';
import { countryById } from './world.ts';

export type Facility = 'seats' | 'catering' | 'scoreboard' | 'stewards' | 'parking' | 'roof' | 'lights' | 'shop';
export const FACILITIES: Facility[] = ['seats', 'catering', 'scoreboard', 'stewards', 'parking', 'roof', 'lights', 'shop'];

export interface FacilityDef {
  label: string;
  info: string;
  /** Bezeichnung je Stufe (Länge = höchste Stufe) */
  levels: string[];
  /** Baukosten je Stufe in T€ bei Maßstab 1 (Tribünen: je Platz, siehe seatCost) */
  cost: number[];
  weeks: number[];
  /** Betriebskosten je Stufe und Saison in T€ bei Maßstab 1 */
  upkeep: number;
  /** Anziehungskraft je Stufe (Anteil an der Nachfrage) */
  attract: number;
}

export const FACILITY_DEF: Record<Facility, FacilityDef> = {
  seats: { label: 'Tribünen', info: 'Mehr Plätze. Lohnt sich, wenn das Stadion oft voll ist.', levels: ['Zusatztribüne', 'Ausbau Gegengerade', 'Ausbau Kurven', 'Oberrang', 'Neue Haupttribüne', 'Arena-Ausbau'], cost: [0, 0, 0, 0, 0, 0], weeks: [8, 10, 10, 14, 16, 20], upkeep: 0, attract: 0 },
  catering: { label: 'Gastronomie', info: 'Essen und Getränke: mehr Anziehungskraft und Umsatz je Zuschauer.', levels: ['Imbissbuden', 'Gastro-Stände rundum', 'VIP-Bereich'], cost: [60, 150, 400], weeks: [2, 4, 8], upkeep: 8, attract: 0.03 },
  scoreboard: { label: 'Anzeigetafel', info: 'Spielstand und Wiederholungen. Mehr Anziehungskraft, Bandenwerbung wird wertvoller.', levels: ['Anzeigetafel', 'Videowand'], cost: [80, 300], weeks: [3, 6], upkeep: 5, attract: 0.025 },
  stewards: { label: 'Ordner und Sicherheit', info: 'Sicherheit und Service: Familien kommen lieber.', levels: ['Ordnerdienst', 'Sicherheitskonzept', 'Familienblock'], cost: [20, 60, 120], weeks: [1, 2, 4], upkeep: 15, attract: 0.025 },
  parking: { label: 'Parkplätze und Anreise', info: 'Leichtere Anreise bringt Zuschauer aus dem Umland.', levels: ['Parkplätze', 'Shuttlebusse'], cost: [70, 160], weeks: [4, 3], upkeep: 6, attract: 0.03 },
  roof: { label: 'Tribünendach', info: 'Bei Regen bleiben die Leute nicht zu Hause.', levels: ['Dach Haupttribüne', 'Dach rundum'], cost: [250, 600], weeks: [8, 14], upkeep: 4, attract: 0.04 },
  lights: { label: 'Flutlicht', info: 'Abendspiele und bessere Fernsehbilder (mehr TV-Geld).', levels: ['Flutlicht', 'TV-Flutlicht'], cost: [150, 350], weeks: [4, 6], upkeep: 10, attract: 0.02 },
  shop: { label: 'Fanshop', info: 'Verkauf von Fanartikeln im Stadion (siehe Fanartikel).', levels: ['Fanshop-Kiosk', 'Großer Fanshop'], cost: [40, 180], weeks: [2, 5], upkeep: 6, attract: 0.01 },
};

export interface Build { what: Facility; level: number; done: string; cost: number }

export interface Stadium {
  /** Plätze vor dem Ausbau */
  base: number;
  level: Record<Facility, number>;
  /** Eintrittspreis im Schnitt in € */
  ticket: number;
  /** Laufende Baustelle (immer nur eine) */
  build?: Build;
}

const r5 = (v: number) => Math.round(v / 5) * 5;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = (iso: string) => iso.split('-').reverse().join('.');

/** Standard-Eintrittspreis des Landes in € */
export const refTicket = (s: Pick<Season, 'league'>): number => countryById(s.league?.country ?? 'fr').ticket;
const baseCapacity = (user: string): number => { try { return teamById(user).capacity; } catch { return 5000; } };

/** Kostenmaßstab: größere Vereine und teurere Länder bauen teurer */
export const costScale = (st: Stadium, s: Pick<Season, 'league'>): number => clamp(st.base / 5000, 0.4, 3) * refTicket(s) / 20;

/** Plätze je Ausbaustufe der Tribünen */
export const seatStep = (st: Stadium): number => Math.max(300, Math.round(st.base * 0.2 / 50) * 50);
/** Baukosten einer Tribünenstufe in T€ (rund 40 % eines Eintrittspreises je Platz und Spiel … mal 100) */
export const seatCost = (st: Stadium, s: Pick<Season, 'league'>): number => r5(seatStep(st) * refTicket(s) * 0.04 * (1 + st.level.seats * 0.15));

export function initialStadium(s: Pick<Season, 'user' | 'league'>): Stadium {
  const base = baseCapacity(s.user);
  const level: Record<Facility, number> = { seats: 0, catering: 1, scoreboard: base >= 5000 ? 1 : 0, stewards: 1, parking: base >= 3000 ? 1 : 0, roof: base >= 8000 ? 1 : 0, lights: base >= 3000 ? 1 : 0, shop: 1 };
  return { base, level, ticket: refTicket(s) };
}

export const stadiumOf = (f: Finances | undefined, s: Pick<Season, 'user' | 'league'>): Stadium => f?.stadium ?? initialStadium(s);

export const capacityOf = (st: Stadium): number => st.base + st.level.seats * seatStep(st);

/** Anziehungskraft aus den Einrichtungen (Anteil, z. B. 0,12 = +12 %) */
export const attraction = (st: Stadium): number => FACILITIES.reduce((a, k) => a + st.level[k] * FACILITY_DEF[k].attract, 0);

/** Grundpopularität ohne Spielstand (wie im Jahresplan) */
export const basePop = (s: Pick<Season, 'user' | 'league'>): number => clamp(Math.round(30 + Math.sqrt(baseCapacity(s.user)) / 5 - ((s.league?.tier ?? 1) - 1) * 6), 15, 85);

/** Nachfrage bei Standardpreis: Fans der Region × Popularität × Anziehungskraft */
export const fanDemand = (st: Stadium, pop: number): number => st.base * 0.9 * Math.pow(clamp(pop, 1, 100) / 50, 0.7) * (1 + attraction(st));

/** Preiswirkung: 10 % teurer kostet etwa 12 % der Zuschauer */
export const priceFactor = (price: number, ref: number): number => Math.pow(ref / Math.max(1, price), 1.2);

/** Zuschauer je Heimspiel im Schnitt */
export function attendance(st: Stadium, s: Pick<Season, 'user' | 'league'>, pop: number, price = st.ticket): number {
  return Math.round(Math.min(capacityOf(st), fanDemand(st, pop) * priceFactor(price, refTicket(s))));
}

/** Umsatz je Zuschauer an Essen und Getränken (Gewinn in €) */
export const cateringSpend = (st: Stadium): number => 1 + st.level.catering * 1.5;

/** Einnahmen je Heimspiel in T€ */
export function gameIncome(st: Stadium, s: Pick<Season, 'user' | 'league'>, pop: number, price = st.ticket): { fans: number; tickets: number; catering: number } {
  const fans = attendance(st, s, pop, price);
  return { fans, tickets: (fans * price) / 1000, catering: (fans * cateringSpend(st)) / 1000 };
}

/** Betriebskosten des Stadions pro Saison in T€ */
export const stadiumUpkeep = (st: Stadium, s: Pick<Season, 'league'>): number =>
  r5(FACILITIES.reduce((a, k) => a + st.level[k] * FACILITY_DEF[k].upkeep, 0) * costScale(st, s) + capacityOf(st) * 0.004 * refTicket(s) / 20 * 5);

/** Kosten und Dauer der nächsten Stufe */
export function nextLevel(st: Stadium, s: Pick<Season, 'league'>, what: Facility): { level: number; label: string; cost: number; weeks: number } | null {
  const def = FACILITY_DEF[what], lv = st.level[what];
  if (lv >= def.levels.length) return null;
  const cost = what === 'seats' ? seatCost(st, s) : r5(def.cost[lv] * costScale(st, s));
  return { level: lv + 1, label: def.levels[lv], cost, weeks: def.weeks[lv] };
}

/** Bauauftrag: zahlt sofort, fertig nach der Bauzeit; immer nur eine Baustelle */
export function startBuild(f: Finances, s: Season, what: Facility): { fin: Finances; text: string } {
  const st = stadiumOf(f, s);
  if (st.build) throw new RuleError(`Es wird schon gebaut: ${FACILITY_DEF[st.build.what].levels[st.build.level - 1]} (fertig am ${dmy(st.build.done)}).`);
  const nx = nextLevel(st, s, what);
  if (!nx) throw new RuleError(`${FACILITY_DEF[what].label}: schon voll ausgebaut.`);
  if (nx.cost > f.balance) throw new RuleError(`Der Kontostand reicht nicht: ${nx.cost.toLocaleString('de-DE')} T€ nötig.`);
  const done = addDays(s.date, nx.weeks * 7);
  const build: Build = { what, level: nx.level, done, cost: nx.cost };
  const text = `Bauauftrag: ${nx.label}${what === 'seats' ? ` (+${seatStep(st).toLocaleString('de-DE')} Plätze)` : ''}, fertig am ${dmy(done)}`;
  return { fin: { ...f, balance: f.balance - nx.cost, stadium: { ...st, build }, ledger: [{ date: s.date, text, amount: -nx.cost }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}

/** Eintrittspreis festlegen (40 % bis 300 % des Landesschnitts, auf 0,50 € gerundet) */
export function setTicket(f: Finances, s: Season, price: number): Finances {
  const ref = refTicket(s), st = stadiumOf(f, s);
  if (!Number.isFinite(price)) throw new RuleError('Gib einen Preis an.');
  const p = clamp(Math.round(price * 2) / 2, Math.ceil(ref * 0.4 * 2) / 2, ref * 3);
  return { ...f, stadium: { ...st, ticket: p } };
}

/** Tag: Baustelle fertig? */
export function stadiumDay(f: Finances, s: Season): { fin: Finances; text?: string } {
  const st = f.stadium;
  if (!st?.build || st.build.done > s.date) return { fin: f };
  const b = st.build, def = FACILITY_DEF[b.what];
  const level = { ...st.level, [b.what]: b.level };
  const nst: Stadium = { ...st, level };
  delete nst.build;
  const text = `${def.levels[b.level - 1]} ist fertig${b.what === 'seats' ? `: Das Stadion hat jetzt ${capacityOf(nst).toLocaleString('de-DE')} Plätze` : ''}.`;
  return { fin: { ...f, stadium: nst, ledger: [{ date: s.date, text, amount: 0 }, ...f.ledger].slice(0, 80) }, text };
}

/** Optik im 3D-Stadion: Ränge, Dach, Flutlicht und Anzeigetafel */
export const stadiumLook = (st: Stadium): { lights: number; scoreboard: number; roof: number } => ({ lights: st.level.lights, scoreboard: st.level.scoreboard, roof: st.level.roof });

/** Eigenes Stadion für ein Heimspiel (leagueCrowd): Plätze, Zuschauer und Ausbau */
export function venueOf(f: Finances | undefined, s: Pick<Season, 'user' | 'league'>, pop: number): { capacity: number; fans: number; look: { lights: number; scoreboard: number; roof: number } } {
  const st = stadiumOf(f, s);
  return { capacity: capacityOf(st), fans: attendance(st, s, pop), look: stadiumLook(st) };
}
