/**
 * Sponsoren: Hauptsponsor (Trikotbrust), Ausrüster, Ärmel, Rücken/Hose, Bandenwerbung und Stadionname.
 *
 * Man holt Angebote ein (drei Firmen je Werbefläche), sie fallen unterschiedlich aus: Grundwert aus Liga und Stadion,
 * dazu Popularität, Tabellenplatz und Stadiongröße. Jede Firma hat eine verdeckte Obergrenze; Nachverhandeln über ihr
 * führt zu einem letzten Angebot, ein zweites Mal Pokern lässt sie abspringen.
 * Laufende Verträge zahlen pro Saison (Abrechnung am Saisonende), Siegprämien je Ligasieg.
 */
import { RuleError } from '../match/rules.ts';
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import { countryById } from './world.ts';
import { seasonEnd, type Finances } from './finance.ts';
import { isUserFixture, table, teamsOf, type Season } from './season.ts';
import { teamById } from './teams.ts';
import { popularityOf } from './planner.ts';
import { FACILITY_DEF, capacityOf, stadiumOf } from './stadium.ts';

export type SponsorSlot = 'main' | 'kit' | 'sleeve' | 'back' | 'boards' | 'naming';
export const SPONSOR_SLOTS: SponsorSlot[] = ['main', 'kit', 'sleeve', 'back', 'boards', 'naming'];
export const SLOT_DEF: Record<SponsorSlot, { label: string; share: number; stadium: number; info: string }> = {
  main: { label: 'Hauptsponsor (Trikotbrust)', share: 0.4, stadium: 0.2, info: 'Größte Werbefläche, im Fernsehen und auf jedem Foto.' },
  kit: { label: 'Ausrüster', share: 0.15, stadium: 0.1, info: 'Trikots, Bälle und Trainingskleidung plus Geld.' },
  sleeve: { label: 'Trikotärmel', share: 0.1, stadium: 0.2, info: 'Kleiner Schriftzug am Ärmel.' },
  back: { label: 'Rücken und Hose', share: 0.1, stadium: 0.2, info: 'Unter der Rückennummer und auf der Hose.' },
  boards: { label: 'Bandenwerbung', share: 0.25, stadium: 0.6, info: 'Viele regionale Partner, hängt stark an Stadion und Zuschauern.' },
  naming: { label: 'Stadionname', share: 0.2, stadium: 0.8, info: 'Namensrecht am Stadion, nur bei größeren Stadien wirklich lukrativ.' },
};
/** Ohne Vertrag bringen kleine Partner auf der Fläche noch diesen Anteil (Stadionname: nichts) */
const OPEN_SHARE: Record<SponsorSlot, number> = { main: 0.2, kit: 0.2, sleeve: 0.25, back: 0.25, boards: 0.4, naming: 0 };

export interface SponsorDeal {
  slot: SponsorSlot;
  company: string;
  /** T€ pro Saison */
  amount: number;
  /** T€ je Ligasieg */
  winBonus: number;
  /** Letzte Saison (Jahr des Saisonendes) */
  until: number;
  /** Erste Saison des Vertrags und Anteil darin (Abschluss mitten in der Saison: anteilig) */
  from: number;
  firstShare: number;
}
export interface SponsorOffer {
  id: number;
  slot: SponsorSlot;
  company: string;
  industry: string;
  amount: number;
  winBonus: number;
  years: number;
  date: string;
  expires: string;
  /** Verdeckte Obergrenze der Firma (T€ pro Saison) */
  max: number;
  rounds: number;
  final?: boolean;
  /** Anschlussvertrag ab der nächsten Saison */
  next?: boolean;
}
export interface Sponsors {
  deals: Partial<Record<SponsorSlot, SponsorDeal>>;
  /** Anschlussverträge ab der nächsten Saison */
  next: Partial<Record<SponsorSlot, SponsorDeal>>;
  offers: SponsorOffer[];
  /** Letzte Anfrage je Fläche (Datum) */
  asked: Partial<Record<SponsorSlot, string>>;
  nextId: number;
}

const r5 = (v: number) => Math.round(v / 5) * 5;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const fmt = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const dmy = (iso: string) => iso.split('-').reverse().join('.');
const addD = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Wartezeit bis zur nächsten Anfrage je Fläche, Gültigkeit der Angebote */
export const ASK_EVERY = 14, OFFER_DAYS = 14;

const capOf = (id: string) => { try { return teamById(id).capacity; } catch { return 10000; } };

/** Gesamtwert aller Werbeflächen ohne Stadionname pro Saison (wie früher „Sponsoren und Trikotwerbung“) */
export function sponsorPool(s: Season): number {
  const cap = capOf(s.user), tier = s.league?.tier ?? 1, c = countryById(s.league?.country ?? 'fr');
  const tv = c.tiers[Math.min(tier, c.tiers.length) - 1].tv;
  return cap * 0.35 + tv * 0.5;
}

/** Einflüsse auf den Wert: Popularität, Tabellenplatz, Stadiongröße (gegenüber dem Ligaschnitt), Sponsorenabend */
export function sponsorFactors(s: Season, club: Club, slot: SponsorSlot): { label: string; f: number }[] {
  const pop = popularityOf(club, s);
  const out = [{ label: `Popularität ${Math.round(pop)}`, f: 0.7 + (pop / 100) * 0.6 }];
  const tbl = table(s), played = tbl.some(r => r.played > 0);
  if (played) {
    const pos = tbl.findIndex(r => r.team === s.user) + 1, n = tbl.length;
    out.push({ label: `Tabellenplatz ${pos}`, f: 1.15 - (0.3 * (pos - 1)) / Math.max(1, n - 1) });
  }
  const ids = teamsOf(s), avg = ids.reduce((a, id) => a + capOf(id), 0) / Math.max(1, ids.length), st = stadiumOf(club.fin, s), cap = capacityOf(st);
  out.push({ label: `Stadion ${cap.toLocaleString('de-DE')} Plätze`, f: Math.pow(cap / Math.max(1000, avg), SLOT_DEF[slot].stadium) });
  // Anzeigetafel und Videowand werten die Werbung im Stadion auf, ein volles Haus ebenso
  if (st.level.scoreboard && (slot === 'boards' || slot === 'naming')) out.push({ label: FACILITY_DEF.scoreboard.levels[st.level.scoreboard - 1], f: 1 + 0.06 * st.level.scoreboard });
  if (s.sponsorBoost && s.sponsorBoost.until >= s.date) out.push({ label: 'Sponsorenabend', f: 1 + s.sponsorBoost.bonus });
  return out.map(x => ({ ...x, f: Math.round(x.f * 100) / 100 }));
}

/** Marktwert einer Werbefläche pro Saison in T€ */
export function slotValue(s: Season, club: Club, slot: SponsorSlot): number {
  return sponsorPool(s) * SLOT_DEF[slot].share * sponsorFactors(s, club, slot).reduce((a, x) => a * x.f, 1);
}

/* ---------- Firmen ---------- */

const INDUSTRY: Record<SponsorSlot, string[]> = {
  main: ['Versicherung', 'Bank', 'Energieversorger', 'Telekommunikation', 'Autohersteller', 'Fluggesellschaft', 'Brauerei'],
  kit: ['Sportartikel'],
  sleeve: ['Logistik', 'Software', 'Baufirma', 'Reiseveranstalter', 'Getränke'],
  back: ['Autohaus', 'Steuerberatung', 'Baumarkt', 'Bäckerei', 'Optiker', 'Sanitätshaus'],
  boards: ['Werbegemeinschaft'],
  naming: ['Bank', 'Versicherung', 'Energieversorger', 'Immobilien', 'Elektronik'],
};
const NAMES = ['Hofmann', 'Lindqvist', 'Brandt', 'Ferrand', 'Albrecht', 'Moreau', 'Keller', 'Delacroix', 'Wagner', 'Okafor', 'Sommer', 'Leclerc', 'Berger', 'Novak', 'Hartmann', 'Rossi'];
const BRANDS = ['Kairos Sport', 'Ovalis', 'Nordwind Sportswear', 'Scrumline', 'Valtra Athletics', 'Ironbark', 'Tryzone', 'Altis Rugby'];
const WORDS = ['Nova', 'Atlas', 'Helix', 'Vireo', 'Orbis', 'Lumen', 'Arkon', 'Solea', 'Meridian', 'Castell', 'Riva', 'Terra'];
function companyName(industry: string, city: string, r: Rng): string {
  const n = NAMES[Math.floor(r.next() * NAMES.length)], w = WORDS[Math.floor(r.next() * WORDS.length)];
  switch (industry) {
    case 'Sportartikel': return BRANDS[Math.floor(r.next() * BRANDS.length)];
    case 'Werbegemeinschaft': return `Werbegemeinschaft ${city}`;
    case 'Brauerei': return `Brauerei ${n}`;
    case 'Autohaus': return `Autohaus ${n}`;
    case 'Bäckerei': return `Bäckerei ${n}`;
    case 'Steuerberatung': return `${n} & Partner`;
    case 'Bank': return r.next() < 0.5 ? `${w} Bank` : `Sparkasse ${city}`;
    case 'Versicherung': return `${w} Versicherung`;
    case 'Energieversorger': return r.next() < 0.5 ? `Stadtwerke ${city}` : `${w} Energie`;
    case 'Telekommunikation': return `${w}Tel`;
    case 'Autohersteller': return `${w} Motors`;
    case 'Fluggesellschaft': return `${w} Air`;
    case 'Logistik': return `${n} Logistik`;
    case 'Software': return `${w} Software`;
    case 'Baufirma': return `${n} Bau`;
    case 'Reiseveranstalter': return `${w} Reisen`;
    case 'Getränke': return `${w} Quelle`;
    case 'Baumarkt': return `${w} Baumarkt`;
    case 'Optiker': return `Optik ${n}`;
    case 'Sanitätshaus': return `Sanitätshaus ${n}`;
    case 'Immobilien': return `${w} Immobilien`;
    case 'Elektronik': return `${w} Electronics`;
    default: return `${w} ${industry}`;
  }
}

/* ---------- Zustand ---------- */

/** Sponsoren bei Spielbeginn (oder für alte Stände): die üblichen Flächen sind vergeben, teils laufen sie zum Saisonende aus; Stadionname frei */
export function initialSponsors(s: Season): Sponsors {
  const end = seasonEnd(s), city = (() => { try { return teamById(s.user).city; } catch { return 'Stadt'; } })();
  const r = new Rng(hash(s.user + '#sponsors'));
  const len: Record<SponsorSlot, number> = { main: 1, kit: 2, sleeve: 0, back: 0, boards: 0, naming: -1 };
  const deals: Partial<Record<SponsorSlot, SponsorDeal>> = {};
  for (const slot of SPONSOR_SLOTS) {
    if (len[slot] < 0) continue;
    const ind = INDUSTRY[slot][Math.floor(r.next() * INDUSTRY[slot].length)];
    deals[slot] = { slot, company: companyName(ind, city, r), amount: r5(sponsorPool(s) * SLOT_DEF[slot].share), winBonus: 0, until: end + len[slot], from: end, firstShare: 1 };
  }
  return { deals, next: {}, offers: [], asked: {}, nextId: 1 };
}

export const sponsorsOf = (f: Finances, s: Season): Sponsors => f.sponsors ?? initialSponsors(s);

/** Fläche darf verhandelt werden: frei (ab sofort) oder Vertrag läuft zum Saisonende aus (Anschlussvertrag) */
export function slotStatus(sp: Sponsors, s: Season, slot: SponsorSlot): 'open' | 'expiring' | 'running' | 'renewed' {
  const end = seasonEnd(s), d = sp.deals[slot];
  if (sp.next[slot]) return 'renewed';
  if (!d) return 'open';
  return d.until <= end ? 'expiring' : 'running';
}

/** Angebote einholen: drei Firmen, unterschiedliche Summen, Laufzeiten und Siegprämien */
export function requestSponsorOffers(f: Finances, s: Season, club: Club, slot: SponsorSlot): Finances {
  const sp = structuredClone(sponsorsOf(f, s));
  const st = slotStatus(sp, s, slot);
  if (st === 'running') throw new RuleError(`${SLOT_DEF[slot].label}: Der Vertrag läuft noch über diese Saison hinaus.`);
  if (st === 'renewed') throw new RuleError(`${SLOT_DEF[slot].label}: Für die nächste Saison ist schon unterschrieben.`);
  const last = sp.asked[slot];
  if (last && addD(last, ASK_EVERY) > s.date) throw new RuleError(`Neue Angebote für diese Fläche erst ab ${dmy(addD(last, ASK_EVERY))}.`);
  const r = new Rng(hash(`${s.user}:${slot}:${s.date}:${sp.nextId}`));
  const city = (() => { try { return teamById(s.user).city; } catch { return 'Stadt'; } })();
  const value = slotValue(s, club, slot);
  const used = new Set(Object.values(sp.deals).map(d => d?.company));
  sp.offers = sp.offers.filter(o => o.slot !== slot);
  for (let i = 0; i < 3; i++) {
    const industry = INDUSTRY[slot][Math.floor(r.next() * INDUSTRY[slot].length)];
    let company = companyName(industry, city, r);
    for (let k = 0; k < 4 && used.has(company); k++) company = companyName(industry, city, r);
    used.add(company);
    const years = 1 + Math.floor(r.next() * 3);
    // Mit Siegprämie fällt der feste Betrag niedriger aus; lange Verträge etwas günstiger je Jahr
    const withBonus = r.next() < 0.45;
    const base = value * (0.78 + r.next() * 0.3) * (years === 3 ? 0.95 : 1) * (withBonus ? 0.85 : 1);
    const amount = r5(Math.max(5, base));
    const winBonus = withBonus ? Math.max(1, Math.round((value * (0.012 + r.next() * 0.01)))) : 0;
    sp.offers.push({ id: sp.nextId++, slot, company, industry, amount, winBonus, years, date: s.date, expires: addD(s.date, OFFER_DAYS), max: r5(amount * (1.04 + r.next() * 0.16)), rounds: 0, ...(st === 'expiring' ? { next: true } : {}) });
  }
  sp.asked[slot] = s.date;
  return { ...f, sponsors: sp, ledger: [{ date: s.date, text: `Angebote für ${SLOT_DEF[slot].label} eingeholt`, amount: 0 }, ...f.ledger].slice(0, 80) };
}

/** Anteil der restlichen Saison (für Abschlüsse mitten in der Saison) */
function restShare(s: Season): number {
  const own = s.fixtures.filter(f => isUserFixture(s, f) && f.stage === 'league');
  if (!own.length) return 1;
  return Math.round((own.filter(f => !f.result).length / own.length) * 100) / 100;
}

/** Angebot annehmen */
export function acceptSponsor(f: Finances, s: Season, club: Club, id: number): { fin: Finances; text: string } {
  const sp = structuredClone(sponsorsOf(f, s));
  const o = sp.offers.find(x => x.id === id);
  if (!o) throw new RuleError('Das Angebot gibt es nicht mehr.');
  if (o.expires < s.date) throw new RuleError('Das Angebot ist abgelaufen.');
  const end = seasonEnd(s);
  const from = o.next ? end + 1 : end, share = o.next ? 1 : restShare(s);
  const deal: SponsorDeal = { slot: o.slot, company: o.company, amount: o.amount, winBonus: o.winBonus, from, until: from + o.years - 1, firstShare: share };
  if (o.next) sp.next[o.slot] = deal; else sp.deals[o.slot] = deal;
  sp.offers = sp.offers.filter(x => x.slot !== o.slot);
  const text = `${o.company} wird ${SLOT_DEF[o.slot].label}: ${fmt(o.amount)} pro Saison${o.winBonus ? ` plus ${fmt(o.winBonus)} je Sieg` : ''}, bis 30.6.${deal.until}${o.next ? ' (ab der nächsten Saison)' : share < 1 ? ` (diese Saison anteilig ${Math.round(share * 100)} %)` : ''}.`;
  return { fin: { ...f, sponsors: sp, ledger: [{ date: s.date, text: `Sponsorvertrag: ${o.company} (${SLOT_DEF[o.slot].label})`, amount: 0 }, ...f.ledger].slice(0, 80) }, text };
}

/** Nachverhandeln: Forderung bis zur Obergrenze wird angenommen, darüber kommt ein letztes Angebot, danach springt die Firma ab */
export function counterSponsor(f: Finances, s: Season, club: Club, id: number, ask: number): { fin: Finances; text: string; signed: boolean } {
  const sp = structuredClone(sponsorsOf(f, s));
  const o = sp.offers.find(x => x.id === id);
  if (!o) throw new RuleError('Das Angebot gibt es nicht mehr.');
  if (!(ask > o.amount)) throw new RuleError(`Die Forderung muss über dem Angebot von ${fmt(o.amount)} liegen.`);
  ask = r5(ask);
  if (ask <= o.max) {
    o.amount = ask;
    const fin = { ...f, sponsors: sp };
    const res = acceptSponsor(fin, s, club, id);
    return { ...res, text: `${o.company} geht auf ${fmt(ask)} ein. ${res.text}`, signed: true };
  }
  if (o.final || ask > o.max * 1.35) {
    sp.offers = sp.offers.filter(x => x.id !== id);
    return { fin: { ...f, sponsors: sp }, text: `${o.company} hält die Forderung für überzogen und zieht das Angebot zurück.`, signed: false };
  }
  o.amount = o.max; o.final = true; o.rounds++;
  return { fin: { ...f, sponsors: sp }, text: `${o.company} legt nach: ${fmt(o.max)} pro Saison, mehr geht nicht. Das ist das letzte Angebot.`, signed: false };
}

/** Täglich: abgelaufene Angebote entfernen */
export function sponsorDay(f: Finances, s: Season): Finances {
  if (!f.sponsors?.offers.some(o => o.expires < s.date)) return f;
  return { ...f, sponsors: { ...f.sponsors, offers: f.sponsors.offers.filter(o => o.expires >= s.date) } };
}

/** Siege der eigenen Mannschaft in der Liga (für Siegprämien) */
export const leagueWins = (s: Season): number => s.fixtures.filter(x => x.result && isUserFixture(s, x)).filter(x => (x.home === s.user ? x.result!.h > x.result!.a : x.result!.a > x.result!.h)).length;

/** Sponsoreneinnahmen der Saison (Prognose bzw. Abrechnung): Verträge, freie Flächen, Siegprämien */
export function sponsorIncome(f: Finances | undefined, s: Season): { label: string; amount: number }[] {
  if (!f?.sponsors) return [{ label: 'Sponsoren und Trikotwerbung', amount: r5(sponsorPool(s)) }];
  const end = seasonEnd(s), sp = f.sponsors;
  let deals = 0, open = 0, bonus = 0;
  for (const slot of SPONSOR_SLOTS) {
    const d = sp.deals[slot];
    if (d && d.until >= end) { deals += d.amount * (d.from === end ? d.firstShare : 1); bonus += d.winBonus; if (d.from === end && d.firstShare < 1) open += sponsorPool(s) * SLOT_DEF[slot].share * OPEN_SHARE[slot] * (1 - d.firstShare); }
    else open += sponsorPool(s) * SLOT_DEF[slot].share * OPEN_SHARE[slot];
  }
  const wins = leagueWins(s);
  const out = [{ label: 'Sponsorverträge', amount: r5(deals) }];
  if (open > 0) out.push({ label: 'Kleine Werbepartner auf freien Flächen', amount: r5(open) });
  if (bonus && wins) out.push({ label: `Siegprämien der Sponsoren (${wins} Siege)`, amount: Math.round(bonus * wins) });
  return out;
}

/** Saisonwechsel: ausgelaufene Verträge enden, Anschlussverträge beginnen */
export function sponsorSeason(f: Finances, prev: Season, next: Season): { fin: Finances; lines: string[] } {
  if (!f.sponsors) return { fin: f, lines: [] };
  const sp = structuredClone(f.sponsors), end = seasonEnd(next), lines: string[] = [];
  for (const slot of SPONSOR_SLOTS) {
    const d = sp.deals[slot], n = sp.next[slot];
    if (n) { sp.deals[slot] = n; delete sp.next[slot]; lines.push(`${n.company} ist neuer ${SLOT_DEF[slot].label}`); }
    else if (d && d.until < end) { delete sp.deals[slot]; lines.push(`Vertrag mit ${d.company} (${SLOT_DEF[slot].label}) ausgelaufen, Fläche frei`); }
  }
  sp.offers = []; sp.asked = {};
  void prev;
  return { fin: { ...f, sponsors: sp }, lines };
}
