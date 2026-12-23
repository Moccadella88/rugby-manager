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

export type Facility = 'seats' | 'catering' | 'scoreboard' | 'stewards' | 'parking' | 'roof' | 'lights' | 'shop' | 'vip' | 'heim' | 'fest';
export const FACILITIES: Facility[] = ['seats', 'catering', 'scoreboard', 'stewards', 'parking', 'roof', 'lights', 'shop', 'vip', 'heim', 'fest'];

export interface FacilityDef {
  label: string;
  info: string;
  /** Bezeichnung je Stufe (Länge = höchste Stufe überhaupt; Tribünen: siehe levelsOf) */
  levels: string[];
  /** Baukosten je Stufe in T€ bei Maßstab 1 (Tribünen: siehe seatCost) */
  cost: number[];
  weeks: number[];
  /** Höchste Stufe je Stadiontyp (Sportplatz, Kleines, Mittleres, Großes, Modernes Stadion, Arena) */
  cap: number[];
  /** Betriebskosten je Stufe und Saison in T€ bei Maßstab 1 */
  upkeep: number;
  /** Anziehungskraft je Stufe (Anteil an der Nachfrage) */
  attract: number;
}

/** Die vier Seiten des Stadions: Ohne Tribüne ist eine Seite eine offene Kurve mit 500 Stehplätzen */
export const SIDES = ['Haupttribüne (West)', 'Gegentribüne (Ost)', 'Nordtribüne', 'Südtribüne'];
export const OPEN_SIDE = 500;
/** Sportplatz: Stehplatzwall für weitere 500 Zuschauer */
export const SPORTPLATZ_WALL = 500;

export const FACILITY_DEF: Record<Facility, FacilityDef> = {
  seats: { label: 'Tribünen', info: 'Je Seite eine Tribüne statt der offenen Kurve (500 Stehplätze). Lohnt sich, wenn das Stadion oft voll ist.', levels: SIDES, cost: [0, 0, 0, 0], weeks: [8, 10, 12, 12], cap: [1, 4, 4, 4, 4, 4], upkeep: 0, attract: 0 },
  catering: { label: 'Gastronomie', info: 'Essen und Getränke: mehr Anziehungskraft und Umsatz je Zuschauer.', levels: ['Imbissbuden', 'Gastro-Stände rundum', 'Food-Court', 'Stadionrestaurant', 'Premium-Restaurant'], cost: [60, 150, 400, 900, 1600], weeks: [2, 4, 8, 10, 12], cap: [1, 2, 3, 3, 4, 5], upkeep: 8, attract: 0.03 },
  scoreboard: { label: 'Anzeigetafel', info: 'Spielstand und Wiederholungen. Mehr Anziehungskraft, Bandenwerbung wird wertvoller.', levels: ['Anzeigetafel', 'Videowand', 'LED-Ring rundum'], cost: [80, 300, 900], weeks: [3, 6, 8], cap: [1, 1, 2, 2, 3, 3], upkeep: 5, attract: 0.025 },
  stewards: { label: 'Ordner und Sicherheit', info: 'Sicherheit und Service: Familien kommen lieber.', levels: ['Ordnerdienst', 'Sicherheitskonzept', 'Familienblock', 'Einlass mit Drehkreuzen und Kameras'], cost: [20, 60, 120, 350], weeks: [1, 2, 4, 6], cap: [1, 2, 3, 3, 4, 4], upkeep: 15, attract: 0.025 },
  parking: { label: 'Parkplätze und Anreise', info: 'Leichtere Anreise bringt Zuschauer aus dem Umland.', levels: ['Parkplätze', 'Shuttlebusse', 'Parkhaus', 'Eigene Bahnhaltestelle'], cost: [70, 160, 700, 1500], weeks: [4, 3, 16, 24], cap: [1, 1, 2, 3, 3, 4], upkeep: 6, attract: 0.03 },
  roof: { label: 'Tribünendach', info: 'Bei Regen bleiben die Leute nicht zu Hause.', levels: ['Dach Haupttribüne', 'Dach rundum', 'Schließbares Dach'], cost: [250, 600, 3000], weeks: [8, 14, 30], cap: [0, 1, 1, 2, 2, 3], upkeep: 4, attract: 0.04 },
  lights: { label: 'Flutlicht', info: 'Abendspiele und bessere Fernsehbilder (mehr TV-Geld).', levels: ['Flutlicht', 'TV-Flutlicht', 'LED-Lichtshow'], cost: [150, 350, 600], weeks: [4, 6, 6], cap: [1, 1, 2, 2, 3, 3], upkeep: 10, attract: 0.02 },
  shop: { label: 'Fanshop', info: 'Verkauf von Fanartikeln im Stadion (siehe Fanartikel).', levels: ['Fanshop-Kiosk', 'Großer Fanshop', 'Megastore mit Museum'], cost: [40, 180, 600], weeks: [2, 5, 10], cap: [1, 1, 2, 2, 3, 3], upkeep: 6, attract: 0.01 },
  vip: { label: 'VIP-Logen', info: 'Logen für Sponsoren und Firmenkunden, erst ab dem großen Stadion. Bringen je Heimspiel Geld.', levels: ['VIP-Logen (20 Logen)', 'Business-Logen-Ring (40 Logen)', 'Sky-Boxen (70 Logen)'], cost: [600, 1500, 3000], weeks: [10, 14, 20], cap: [0, 0, 0, 1, 2, 3], upkeep: 12, attract: 0.01 },
  heim: { label: 'Vereinsheim (Vereinsgelände)', info: 'Treffpunkt neben dem Stadion. Mit VIP-Raum und Bankettsaal kommen Sponsoren und Gäste vor und nach dem Spiel, das bringt je Heimspiel Geld.', levels: ['Vereinsheim', 'VIP-Raum im Vereinsheim', 'Bankettsaal'], cost: [60, 250, 700], weeks: [4, 6, 12], cap: [3, 3, 3, 3, 3, 3], upkeep: 5, attract: 0.01 },
  fest: { label: 'Festplatz (Vereinsgelände)', info: 'Festwiese neben dem Stadion für Vereinsfeste und Spieltage. Mit dem Festzelt kannst du im Stadion als Kellnerin aushelfen.', levels: ['Festwiese mit kleinem Zelt', 'Festzelt', 'Großes Festzelt mit Blaskapelle'], cost: [90, 300, 800], weeks: [3, 6, 10], cap: [3, 3, 3, 3, 3, 3], upkeep: 5, attract: 0.015 },
};

/** Stadiontyp: bestimmt Plätze je Tribüne, Höchstgröße und Ausbaugrenzen */
export interface StadiumTier { label: string; info: string; /** Höchstzahl an Plätzen */ max: number; /** Plätze je Tribüne (Sportplatz: keine Tribünen) */ stand: number; weeks: number; /** Anziehungskraft des Stadiontyps */ attract: number }
export const STADIUM_TIERS: StadiumTier[] = [
  { label: 'Sportplatz', info: 'Rasenplatz mit offenen Kurven: 500 Stehplätze je Seite, mit Stehplatzwall bis 2.500 Zuschauer.', max: 2500, stand: 0, weeks: 0, attract: 0 },
  { label: 'Kleines Stadion', info: 'Bis zu vier Tribünen mit je 2.500 Plätzen, bis 10.000 Zuschauer.', max: 10000, stand: 2500, weeks: 26, attract: 0.03 },
  { label: 'Mittleres Stadion', info: 'Tribünen mit je 7.500 Plätzen, bis 30.000 Zuschauer.', max: 30000, stand: 7500, weeks: 40, attract: 0.07 },
  { label: 'Großes Stadion', info: 'Zweirangige Tribünen mit je 12.500 Plätzen, bis 50.000 Zuschauer. Ab hier gibt es VIP-Logen.', max: 50000, stand: 12500, weeks: 52, attract: 0.12 },
  { label: 'Modernes Stadion', info: 'Neubau mit reinen Sitzplatztribünen zu je 17.500 Plätzen, bis 70.000 Zuschauer.', max: 70000, stand: 17500, weeks: 60, attract: 0.18 },
  { label: 'Arena', info: 'Multifunktionsarena mit Tribünen zu je 22.500 Plätzen, bis 90.000 Zuschauer, schließbarem Dach und eigener Bahnhaltestelle.', max: 90000, stand: 22500, weeks: 70, attract: 0.25 },
];
/** Kostenfaktor eines Neubaus je Stadiontyp */
const TIER_COST = [0, 0.8, 1, 1.25, 1.5, 1.8];

export interface Build { what: Facility | 'new'; level: number; done: string; cost: number; /** Neubau: Zahl der Tribünen im neuen Stadion */ base?: number }

export interface Stadium {
  /** Version 2: Stadiontypen Sportplatz bis Arena, Tribünen je Seite */
  v?: 2;
  /** Abweichung der echten Plätze von der Rechnung (nur das Ausgangsstadion; ein Neubau setzt sie auf 0) */
  base: number;
  /** Stadiontyp 1 (Sportplatz) bis 6 (Arena) */
  tier?: number;
  /** Fans der Region (Plätze des Ausgangsstadions) */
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
export const costScale = (st: Stadium, s: Pick<Season, 'league'>): number => clamp((st.region ?? 5000) / 5000, 0.4, 3) * refTicket(s) / 20;

export const tierOf = (st: Stadium): number => st.tier ?? 1;
/** Plätze nach Typ und Zahl der Tribünen (ohne die Abweichung des Ausgangsstadions) */
export function seatsFor(tier: number, stands: number): number {
  const t = STADIUM_TIERS[tier - 1];
  if (!t.stand) return 4 * OPEN_SIDE + Math.min(1, stands) * SPORTPLATZ_WALL;
  return stands * t.stand + (4 - stands) * OPEN_SIDE;
}
/** Kleinster Stadiontyp für so viele Plätze */
export const tierFor = (cap: number): number => Math.max(1, STADIUM_TIERS.findIndex(t => t.max >= cap) + 1 || STADIUM_TIERS.length);

export const capacityOf = (st: Stadium): number => Math.max(500, seatsFor(tierOf(st), st.level.seats) + (st.base ?? 0));
/** Plätze, die die nächste Tribünenstufe bringt */
export const seatStep = (st: Stadium): number => seatsFor(tierOf(st), st.level.seats + 1) - seatsFor(tierOf(st), st.level.seats);
/** Baukosten einer Tribüne in T€ (je Platz rund 40 Eintrittspreise, jede weitere Tribüne etwas teurer) */
export const seatCost = (st: Stadium, s: Pick<Season, 'league'>): number => r5(Math.max(300, seatStep(st)) * refTicket(s) * 0.04 * (1 + st.level.seats * 0.15));

/** Stufenbezeichnungen einer Einrichtung (Tribünen hängen vom Stadiontyp ab) */
export const levelsOf = (st: Stadium, k: Facility): string[] => (k === 'seats' && tierOf(st) === 1 ? ['Stehplatzwall'] : FACILITY_DEF[k].levels);

/** Stadion aus einer Platzzahl: passender Typ, Tribünen und eine Grundausstattung, wie sie ein solches Stadion meist hat */
export function stadiumFor(cap0: number, ticket: number): Stadium {
  const cap = Math.max(500, Math.round(cap0));
  const tier = tierFor(cap), t = STADIUM_TIERS[tier - 1];
  const seats = t.stand ? clamp(Math.round((cap - 4 * OPEN_SIDE) / (t.stand - OPEN_SIDE)), 1, 4) : cap > 4 * OPEN_SIDE ? 1 : 0;
  const level = {} as Record<Facility, number>;
  for (const k of FACILITIES) {
    const c = FACILITY_DEF[k].cap[tier - 1];
    level[k] = k === 'seats' ? seats : k === 'fest' ? 0 : k === 'heim' ? (tier >= 4 ? 2 : 1) : k === 'vip' ? c : tier >= 4 ? c : tier === 3 ? Math.max(Math.min(1, c), c - 1) : Math.min(1, c);
  }
  if (tier <= 2) level.roof = cap >= 8000 ? 1 : 0;
  return { v: 2, base: cap - seatsFor(tier, seats), tier, region: cap, level, ticket };
}

export function initialStadium(s: Pick<Season, 'user' | 'league'>): Stadium {
  return stadiumFor(baseCapacity(s.user), refTicket(s));
}

/** Alte Stände (vier Fundamente, Tribünen in Stufen) auf die Stadiontypen umrechnen: gleiche Plätze, Ausbau bleibt soweit möglich */
function migrate(old: Stadium & { level: Partial<Record<Facility, number>> }, s: Pick<Season, 'user' | 'league'>): Stadium {
  const oldStep = Math.max(300, Math.round(old.base * 0.2 / 50) * 50);
  const cap = old.base + (old.level.seats ?? 0) * oldStep;
  const st = stadiumFor(cap, old.ticket ?? refTicket(s));
  for (const k of FACILITIES) if (k !== 'seats') st.level[k] = Math.max(st.level[k], Math.min(old.level[k] ?? 0, FACILITY_DEF[k].cap[tierOf(st) - 1]));
  st.region = old.region ?? old.base;
  const b = old.build;
  if (b && b.what !== 'seats' && b.what !== 'new' && b.level > st.level[b.what] && b.level <= FACILITY_DEF[b.what].cap[tierOf(st) - 1]) st.build = b;
  else if (b && b.what === 'new' && tierOf(st) < STADIUM_TIERS.length) st.build = { ...b, level: tierOf(st) + 1, base: undefined };
  else if (b && b.what === 'seats' && st.level.seats < levelCap(st, 'seats')) st.build = { ...b, level: st.level.seats + 1 };
  return st;
}

/** Stadion des Vereins (alte Stände werden umgerechnet) */
export const stadiumOf = (f: Finances | undefined, s: Pick<Season, 'user' | 'league'>): Stadium => {
  const st = f?.stadium;
  if (!st) return initialStadium(s);
  if (st.v !== 2) return migrate(st, s);
  return FACILITIES.every(k => st.level[k] !== undefined) ? st : { ...st, level: Object.fromEntries(FACILITIES.map(k => [k, st.level[k] ?? 0])) as Record<Facility, number> };
};

/** Höchste Stufe einer Einrichtung beim jetzigen Fundament */
export const levelCap = (st: Stadium, k: Facility): number => Math.min(levelsOf(st, k).length, Math.max(st.level[k], FACILITY_DEF[k].cap[tierOf(st) - 1]));
/** Anziehungskraft aus Stadiontyp und Einrichtungen (Anteil, z. B. 0,12 = +12 %) */
export const attraction = (st: Stadium): number => STADIUM_TIERS[tierOf(st) - 1].attract + FACILITIES.reduce((a, k) => a + st.level[k] * FACILITY_DEF[k].attract, 0);

/** Grundpopularität ohne Spielstand (wie im Jahresplan) */
export const basePop = (s: Pick<Season, 'user' | 'league'>): number => clamp(Math.round(30 + Math.sqrt(baseCapacity(s.user)) / 5 - ((s.league?.tier ?? 1) - 1) * 6), 15, 85);

/** Nachfrage bei Standardpreis: Fans der Region × Popularität × Anziehungskraft */
export const fanDemand = (st: Stadium, pop: number): number => (st.region ?? capacityOf(st)) * 0.9 * Math.pow(clamp(pop, 1, 100) / 50, 0.7) * (1 + attraction(st));

/** Preiswirkung: 10 % teurer kostet etwa 12 % der Zuschauer */
export const priceFactor = (price: number, ref: number): number => Math.pow(ref / Math.max(1, price), 1.2);

/** Zuschauer je Heimspiel im Schnitt */
export function attendance(st: Stadium, s: Pick<Season, 'user' | 'league'>, pop: number, price = st.ticket): number {
  return Math.round(Math.min(capacityOf(st), fanDemand(st, pop) * priceFactor(price, refTicket(s))));
}

/** Umsatz je Zuschauer an Essen und Getränken (Gewinn in €) */
export const cateringSpend = (st: Stadium): number => 1 + st.level.catering * 1.5;

/** Einnahmen je Heimspiel in T€ */
export function gameIncome(st: Stadium, s: Pick<Season, 'user' | 'league'>, pop: number, price = st.ticket): { fans: number; tickets: number; catering: number; vip: number } {
  const fans = attendance(st, s, pop, price);
  return { fans, tickets: (fans * price) / 1000, catering: (fans * cateringSpend(st)) / 1000, vip: vipIncome(st, s) };
}

/** Logen je Ausbaustufe der VIP-Logen */
export const VIP_BOXES = [0, 20, 40, 70];
/** VIP-Logen und Vereinsheim (VIP-Raum, Bankettsaal) je Heimspiel in T€ */
export const vipIncome = (st: Stadium, s: Pick<Season, 'league'>): number =>
  (VIP_BOXES[Math.min(3, st.level.vip ?? 0)] * 0.8 + [0, 0, 3, 8][Math.min(3, st.level.heim ?? 0)]) * refTicket(s) / 20;

/** Betriebskosten des Stadions pro Saison in T€ */
export const stadiumUpkeep = (st: Stadium, s: Pick<Season, 'league'>): number =>
  r5(FACILITIES.reduce((a, k) => a + st.level[k] * FACILITY_DEF[k].upkeep, 0) * costScale(st, s) + capacityOf(st) * 0.004 * refTicket(s) / 20 * 5);

/** Kosten und Dauer der nächsten Stufe */
export function nextLevel(st: Stadium, s: Pick<Season, 'league'>, what: Facility): { level: number; label: string; cost: number; weeks: number } | null {
  const def = FACILITY_DEF[what], lv = st.level[what];
  if (lv >= levelCap(st, what)) return null;
  const cost = what === 'seats' ? seatCost(st, s) : r5(def.cost[lv] * costScale(st, s));
  return { level: lv + 1, label: levelsOf(st, what)[lv], cost, weeks: def.weeks[lv] };
}

/** Bauauftrag: zahlt sofort, fertig nach der Bauzeit; immer nur eine Baustelle */
export function startBuild(f: Finances, s: Season, what: Facility): { fin: Finances; text: string } {
  const st = stadiumOf(f, s);
  if (st.build) throw new RuleError(`Es wird schon gebaut: ${buildLabel(st.build)} (fertig am ${dmy(st.build.done)}).`);
  const nx = nextLevel(st, s, what);
  if (!nx) throw new RuleError(`${FACILITY_DEF[what].label}: Mit diesem Stadiontyp ist nicht mehr möglich.${tierOf(st) < STADIUM_TIERS.length ? ' Ein Neubau schaltet weitere Stufen frei.' : ''}`);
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
    const t = b.level, level = { ...st.level, seats: b.base ?? newStands(st, t) };
    // Grundausstattung des neuen Typs (wie bei einem neu gebauten Stadion dieser Größe)
    const fresh = stadiumFor(seatsFor(t, level.seats), st.ticket).level;
    for (const k of FACILITIES) if (k !== 'seats' && k !== 'fest' && k !== 'heim') level[k] = Math.max(level[k], Math.min(fresh[k], FACILITY_DEF[k].cap[t - 1]));
    nst = { ...st, base: 0, region: st.region ?? capacityOf(st), tier: t, level };
    text = `Das neue Stadion (${STADIUM_TIERS[t - 1].label}) ist fertig: ${capacityOf(nst).toLocaleString('de-DE')} Plätze. Weitere Ausbaustufen sind freigeschaltet.`;
  } else {
    const level = { ...st.level, [b.what]: b.level };
    nst = { ...st, level };
    text = `${levelsOf(st, b.what)[b.level - 1]} ist fertig${b.what === 'seats' ? `: Das Stadion hat jetzt ${capacityOf(nst).toLocaleString('de-DE')} Plätze` : ''}.`;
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
export const buildLabel = (b: Build): string => b.what === 'new' ? `Neubau ${STADIUM_TIERS[b.level - 1].label}` : b.what === 'seats' && b.level === 1 ? 'Tribüne oder Stehplatzwall' : FACILITY_DEF[b.what].levels[b.level - 1];

/** Tribünen im Neubau: so viele wie bisher (mindestens zwei), aber so viele, dass das Stadion größer ist als der kleinere Typ */
export function newStands(st: Stadium, tier: number): number {
  let k = Math.max(2, Math.min(4, st.level.seats));
  while (k < 4 && seatsFor(tier, k) <= Math.max(capacityOf(st), STADIUM_TIERS[tier - 2]?.max ?? 0)) k++;
  return k;
}

/** Neubau als größerer Stadiontyp: Plätze (die Tribünen werden größer neu gebaut, mindestens zwei), Kosten, Bauzeit */
export function newStadiumOffer(st: Stadium, s: Pick<Season, 'league'>, tier: number): { tier: number; label: string; info: string; capacity: number; cost: number; weeks: number } | null {
  if (tier <= tierOf(st) || tier > STADIUM_TIERS.length) return null;
  const t = STADIUM_TIERS[tier - 1];
  const capacity = seatsFor(tier, newStands(st, tier));
  const cost = r5(capacity * refTicket(s) * 0.06 * TIER_COST[tier - 1]);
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
  return { fin: { ...f, balance: f.balance - o.cost, stadium: { ...st, build: { what: 'new', level: tier, done, cost: o.cost, base: newStands(st, tier) } }, ledger: [{ date: s.date, text, amount: -o.cost }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}
