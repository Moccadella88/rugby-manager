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

export type Facility = 'seats' | 'catering' | 'scoreboard' | 'stewards' | 'parking' | 'roof' | 'lights' | 'shop' | 'fest';
export const FACILITIES: Facility[] = ['seats', 'catering', 'scoreboard', 'stewards', 'parking', 'roof', 'lights', 'shop', 'fest'];

export interface FacilityDef {
  label: string;
  info: string;
  /** Bezeichnung je Stufe (Länge = höchste Stufe überhaupt) */
  levels: string[];
  /** Baukosten je Stufe in T€ bei Maßstab 1 (Tribünen: siehe seatCost) */
  cost: number[];
  weeks: number[];
  /** Höchste Stufe je Fundament (Vereinsstadion, Modernes Stadion, Großes Stadion, Arena) */
  cap: number[];
  /** Betriebskosten je Stufe und Saison in T€ bei Maßstab 1 */
  upkeep: number;
  /** Anziehungskraft je Stufe (Anteil an der Nachfrage) */
  attract: number;
}

export const FACILITY_DEF: Record<Facility, FacilityDef> = {
  seats: { label: 'Tribünen', info: 'Mehr Plätze. Lohnt sich, wenn das Stadion oft voll ist.', levels: ['Zusatztribüne', 'Ausbau Gegengerade', 'Ausbau Kurven', 'Oberrang', 'Neue Haupttribüne', 'Arena-Ausbau', 'Zweiter Oberrang', 'Ecken schließen'], cost: [0, 0, 0, 0, 0, 0, 0, 0], weeks: [8, 10, 10, 14, 16, 20, 20, 16], cap: [3, 5, 6, 8], upkeep: 0, attract: 0 },
  catering: { label: 'Gastronomie', info: 'Essen und Getränke: mehr Anziehungskraft und Umsatz je Zuschauer.', levels: ['Imbissbuden', 'Gastro-Stände rundum', 'VIP-Bereich', 'Business-Logen', 'Premium-Restaurant'], cost: [60, 150, 400, 900, 1600], weeks: [2, 4, 8, 10, 12], cap: [2, 3, 4, 5], upkeep: 8, attract: 0.03 },
  scoreboard: { label: 'Anzeigetafel', info: 'Spielstand und Wiederholungen. Mehr Anziehungskraft, Bandenwerbung wird wertvoller.', levels: ['Anzeigetafel', 'Videowand', 'LED-Ring rundum'], cost: [80, 300, 900], weeks: [3, 6, 8], cap: [1, 2, 2, 3], upkeep: 5, attract: 0.025 },
  stewards: { label: 'Ordner und Sicherheit', info: 'Sicherheit und Service: Familien kommen lieber.', levels: ['Ordnerdienst', 'Sicherheitskonzept', 'Familienblock', 'Einlass mit Drehkreuzen und Kameras'], cost: [20, 60, 120, 350], weeks: [1, 2, 4, 6], cap: [2, 3, 3, 4], upkeep: 15, attract: 0.025 },
  parking: { label: 'Parkplätze und Anreise', info: 'Leichtere Anreise bringt Zuschauer aus dem Umland.', levels: ['Parkplätze', 'Shuttlebusse', 'Parkhaus', 'Eigene Bahnhaltestelle'], cost: [70, 160, 700, 1500], weeks: [4, 3, 16, 24], cap: [1, 2, 3, 4], upkeep: 6, attract: 0.03 },
  roof: { label: 'Tribünendach', info: 'Bei Regen bleiben die Leute nicht zu Hause.', levels: ['Dach Haupttribüne', 'Dach rundum', 'Schließbares Dach'], cost: [250, 600, 3000], weeks: [8, 14, 30], cap: [1, 2, 2, 3], upkeep: 4, attract: 0.04 },
  lights: { label: 'Flutlicht', info: 'Abendspiele und bessere Fernsehbilder (mehr TV-Geld).', levels: ['Flutlicht', 'TV-Flutlicht', 'LED-Lichtshow'], cost: [150, 350, 600], weeks: [4, 6, 6], cap: [1, 2, 2, 3], upkeep: 10, attract: 0.02 },
  fest: { label: 'Festplatz (Vereinsgelände)', info: 'Festwiese neben dem Stadion für Vereinsfeste und Spieltage. Mit dem Festzelt kannst du im Stadion als Kellnerin aushelfen.', levels: ['Festwiese mit kleinem Zelt', 'Festzelt', 'Großes Festzelt mit Blaskapelle'], cost: [90, 300, 800], weeks: [3, 6, 10], cap: [3, 3, 3, 3], upkeep: 5, attract: 0.015 },
  shop: { label: 'Fanshop', info: 'Verkauf von Fanartikeln im Stadion (siehe Fanartikel).', levels: ['Fanshop-Kiosk', 'Großer Fanshop', 'Megastore mit Museum'], cost: [40, 180, 600], weeks: [2, 5, 10], cap: [1, 2, 3, 3], upkeep: 6, attract: 0.01 },
};

/** Fundament: Neubau hebt Grundkapazität, Ausbaugrenzen und Anziehungskraft */
export interface StadiumTier { label: string; info: string; /** Mindestgröße als Vielfaches der Fans der Region */ mult: number; /** Mindestplätze */ min: number; weeks: number; /** Anziehungskraft des neuen Stadions */ attract: number }
export const STADIUM_TIERS: StadiumTier[] = [
  { label: 'Vereinsstadion', info: 'Gewachsenes Stadion mit begrenzten Ausbaumöglichkeiten.', mult: 1, min: 0, weeks: 0, attract: 0 },
  { label: 'Modernes Stadion', info: 'Neubau mit reinen Sitzplatztribünen, mehr Platz für Gastronomie und Parkhaus.', mult: 1.8, min: 6000, weeks: 40, attract: 0.08 },
  { label: 'Großes Stadion', info: 'Zweirangiges Stadion mit Logen, Megastore und großer Videowand.', mult: 3, min: 15000, weeks: 52, attract: 0.16 },
  { label: 'Arena', info: 'Multifunktionsarena mit schließbarem Dach, LED-Ring und eigener Bahnhaltestelle.', mult: 5, min: 30000, weeks: 70, attract: 0.25 },
];

export interface Build { what: Facility | 'new'; level: number; done: string; cost: number; /** Neubau: neue Grundkapazität */ base?: number }

export interface Stadium {
  /** Plätze vor dem Ausbau (nach einem Neubau: Plätze des neuen Stadions) */
  base: number;
  /** Fundament 1 bis 4 (fehlt: 1) */
  tier?: number;
  /** Fans der Region (Grundkapazität des alten Stadions; fehlt: base) */
  region?: number;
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
export const costScale = (st: Stadium, s: Pick<Season, 'league'>): number => clamp((st.region ?? st.base) / 5000, 0.4, 3) * refTicket(s) / 20;

/** Plätze je Ausbaustufe der Tribünen */
export const seatStep = (st: Stadium): number => Math.max(300, Math.round(st.base * 0.2 / 50) * 50);
/** Baukosten einer Tribünenstufe in T€ (je Platz rund 40 Eintrittspreise, jede weitere Stufe teurer) */
export const seatCost = (st: Stadium, s: Pick<Season, 'league'>): number => r5(seatStep(st) * refTicket(s) * 0.04 * (1 + st.level.seats * 0.15));

export function initialStadium(s: Pick<Season, 'user' | 'league'>): Stadium {
  const base = baseCapacity(s.user);
  const level: Record<Facility, number> = { seats: 0, catering: 1, scoreboard: base >= 5000 ? 1 : 0, stewards: 1, parking: base >= 3000 ? 1 : 0, roof: base >= 8000 ? 1 : 0, lights: base >= 3000 ? 1 : 0, shop: 1, fest: 0 };
  return { base, level, ticket: refTicket(s) };
}

/** Stadion des Vereins; alte Stände ohne neue Einrichtungen (Festplatz) bekommen Stufe 0 */
export const stadiumOf = (f: Finances | undefined, s: Pick<Season, 'user' | 'league'>): Stadium => {
  const st = f?.stadium;
  if (!st) return initialStadium(s);
  return FACILITIES.every(k => st.level[k] !== undefined) ? st : { ...st, level: Object.fromEntries(FACILITIES.map(k => [k, st.level[k] ?? 0])) as Record<Facility, number> };
};

export const capacityOf = (st: Stadium): number => st.base + st.level.seats * seatStep(st);

/** Anziehungskraft aus den Einrichtungen (Anteil, z. B. 0,12 = +12 %) */
export const tierOf = (st: Stadium): number => st.tier ?? 1;
/** Höchste Stufe einer Einrichtung beim jetzigen Fundament */
export const levelCap = (st: Stadium, k: Facility): number => Math.max(st.level[k], FACILITY_DEF[k].cap[tierOf(st) - 1]);
export const attraction = (st: Stadium): number => STADIUM_TIERS[tierOf(st) - 1].attract + FACILITIES.reduce((a, k) => a + st.level[k] * FACILITY_DEF[k].attract, 0);

/** Grundpopularität ohne Spielstand (wie im Jahresplan) */
export const basePop = (s: Pick<Season, 'user' | 'league'>): number => clamp(Math.round(30 + Math.sqrt(baseCapacity(s.user)) / 5 - ((s.league?.tier ?? 1) - 1) * 6), 15, 85);

/** Nachfrage bei Standardpreis: Fans der Region × Popularität × Anziehungskraft */
export const fanDemand = (st: Stadium, pop: number): number => (st.region ?? st.base) * 0.9 * Math.pow(clamp(pop, 1, 100) / 50, 0.7) * (1 + attraction(st));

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
  if (lv >= levelCap(st, what)) return null;
  const cost = what === 'seats' ? seatCost(st, s) : r5(def.cost[lv] * costScale(st, s));
  return { level: lv + 1, label: def.levels[lv], cost, weeks: def.weeks[lv] };
}

/** Bauauftrag: zahlt sofort, fertig nach der Bauzeit; immer nur eine Baustelle */
export function startBuild(f: Finances, s: Season, what: Facility): { fin: Finances; text: string } {
  const st = stadiumOf(f, s);
  if (st.build) throw new RuleError(`Es wird schon gebaut: ${buildLabel(st.build)} (fertig am ${dmy(st.build.done)}).`);
  const nx = nextLevel(st, s, what);
  if (!nx) throw new RuleError(`${FACILITY_DEF[what].label}: Mit diesem Fundament ist nicht mehr möglich.${tierOf(st) < 4 ? ' Ein Neubau schaltet weitere Stufen frei.' : ''}`);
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
  if (!f.stadium?.build || f.stadium.build.done > s.date) return { fin: f };
  const st = stadiumOf(f, s);
  const b = st.build!;
  let nst: Stadium, text: string;
  if (b.what === 'new') {
    // Neubau: neue Grundkapazität, Tribünenausbau beginnt von vorn, Grundausstattung des Fundaments
    const t = b.level, level = { ...st.level, seats: 0 };
    for (const k of ['catering', 'stewards', 'lights', 'shop', 'scoreboard', 'roof', 'parking'] as Facility[]) level[k] = Math.max(level[k], Math.min(t - 1, FACILITY_DEF[k].cap[t - 1]));
    nst = { ...st, base: b.base ?? st.base, region: st.region ?? st.base, tier: t, level };
    text = `Das neue Stadion (${STADIUM_TIERS[t - 1].label}) ist fertig: ${capacityOf(nst).toLocaleString('de-DE')} Plätze. Weitere Ausbaustufen sind freigeschaltet.`;
  } else {
    const level = { ...st.level, [b.what]: b.level };
    nst = { ...st, level };
    text = `${FACILITY_DEF[b.what].levels[b.level - 1]} ist fertig${b.what === 'seats' ? `: Das Stadion hat jetzt ${capacityOf(nst).toLocaleString('de-DE')} Plätze` : ''}.`;
  }
  delete nst.build;
  return { fin: { ...f, stadium: nst, ledger: [{ date: s.date, text, amount: 0 }, ...f.ledger].slice(0, 80) }, text };
}

/** Optik im 3D-Stadion: Ränge, Dach, Flutlicht und Anzeigetafel */
export const stadiumLook = (st: Stadium): { lights: number; scoreboard: number; roof: number } => ({ lights: Math.min(2, st.level.lights), scoreboard: Math.min(2, st.level.scoreboard), roof: Math.min(2, st.level.roof) });

/** Eigenes Stadion für ein Heimspiel (leagueCrowd): Plätze, Zuschauer und Ausbau */
export function venueOf(f: Finances | undefined, s: Pick<Season, 'user' | 'league'>, pop: number): { capacity: number; fans: number; look: { lights: number; scoreboard: number; roof: number } } {
  const st = stadiumOf(f, s);
  return { capacity: capacityOf(st), fans: attendance(st, s, pop), look: stadiumLook(st) };
}

/** Bezeichnung einer Baustelle */
export const buildLabel = (b: Build): string => b.what === 'new' ? `Neubau ${STADIUM_TIERS[b.level - 1].label}` : FACILITY_DEF[b.what].levels[b.level - 1];

/** Neubau auf einem höheren Fundament: Plätze, Kosten (je Platz rund 60 Eintrittspreise, größere Fundamente teurer), Bauzeit */
export function newStadiumOffer(st: Stadium, s: Pick<Season, 'league'>, tier: number): { tier: number; label: string; info: string; capacity: number; cost: number; weeks: number } | null {
  if (tier <= tierOf(st) || tier > STADIUM_TIERS.length) return null;
  const t = STADIUM_TIERS[tier - 1], region = st.region ?? st.base;
  const capacity = Math.round(Math.max(capacityOf(st) * 1.25, region * t.mult, t.min) / 500) * 500;
  const cost = r5(capacity * refTicket(s) * 0.06 * (1 + (tier - 2) * 0.25));
  return { tier, label: t.label, info: t.info, capacity, cost, weeks: t.weeks };
}

/** Neubau beauftragen: zahlt sofort, bis zur Fertigstellung wird im alten Stadion gespielt */
export function startNewStadium(f: Finances, s: Season, tier: number): { fin: Finances; text: string } {
  const st = stadiumOf(f, s);
  if (st.build) throw new RuleError(`Es wird schon gebaut: ${buildLabel(st.build)} (fertig am ${dmy(st.build.done)}).`);
  const o = newStadiumOffer(st, s, tier);
  if (!o) throw new RuleError('Dieser Neubau ist nicht möglich.');
  if (o.cost > f.balance) throw new RuleError(`Der Kontostand reicht nicht: ${o.cost.toLocaleString('de-DE')} T€ nötig.`);
  const done = addDays(s.date, o.weeks * 7);
  const text = `Neubau beauftragt: ${o.label} mit ${o.capacity.toLocaleString('de-DE')} Plätzen, fertig am ${dmy(done)}. Bis dahin wird im alten Stadion gespielt`;
  return { fin: { ...f, balance: f.balance - o.cost, stadium: { ...st, build: { what: 'new', level: tier, done, cost: o.cost, base: o.capacity } }, ledger: [{ date: s.date, text, amount: -o.cost }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}
