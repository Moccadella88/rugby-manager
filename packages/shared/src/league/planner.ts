/**
 * Jahresplan: langfristig geplante Trainingslager und Vereinsereignisse.
 *
 * Trainingslager: je nach Entfernung mit An- und Abreisetag (ohne Training, Reisestrapazen), im Lager ein höherer
 * Trainingsfaktor und mehr Mannschaftsgefühl, dazu Ereignisse wie Heimweh, Zoff im Zimmer oder ein gelungener Teamabend.
 * Vereinsereignisse (Fanclubtreffen, Tag der offenen Tür, Mannschaftsabend, Weihnachtsfeier …) kosten etwas und wirken
 * auf Mannschaftsgefühl, Popularität und Stimmung.
 */
import { RuleError } from '../match/rules.ts';
import type { Rng } from '../rng.ts';
import type { Club, TrainOpts } from '../club.ts';
import type { Finances } from './finance.ts';
import { addDays, isUserFixture, weekday, type PlayerMod, type Season, type SeasonEvent } from './season.ts';
import { teamById } from './teams.ts';

type Ev = Omit<SeasonEvent, 'id'>;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export type CampId = 'home' | 'south' | 'alps' | 'overseas';
export interface CampDef {
  label: string;
  place: string;
  /** Reisetage je Richtung (0: Anreise am Morgen, Training am selben Tag) */
  travel: number;
  /** Kosten je Tag inkl. Reisetage in T€ (für eine Erstliga-Mannschaft; tiefere Ligen günstiger) */
  costDay: number;
  /** Mannschaftsgefühl je Lagertag */
  spirit: number;
  /** Trainingsfaktor im Lager */
  factor: number;
  /** Zusätzlicher Faktor auf Kondition */
  cond?: number;
  /** Grundchance je Lagertag für Heimweh eines Spielers */
  homesick: number;
  /** Frische bei der Rückkehr (Jetlag) */
  jetlag?: number;
  info: string;
}
export const CAMPS: Record<CampId, CampDef> = {
  home: { label: 'Trainingslager im Inland', place: 'Sportschule', travel: 0, costDay: 18, spirit: 1.2, factor: 1.1, homesick: 0.01, info: 'Keine Reisetage, günstig, kurze Wege. Etwas mehr Trainingsertrag und Teamgeist.' },
  south: { label: 'Warmwetter-Trainingslager', place: 'Algarve (Portugal)', travel: 1, costDay: 32, spirit: 1.8, factor: 1.15, homesick: 0.025, info: 'Je ein Anreise- und Abreisetag. Gute Plätze und Wetter, besonders im Winter.' },
  alps: { label: 'Höhentrainingslager', place: 'Tirol (Österreich)', travel: 1, costDay: 38, spirit: 1.8, factor: 1.12, cond: 1.35, homesick: 0.025, info: 'Je ein Anreise- und Abreisetag. Höhenluft: deutlich mehr Ertrag bei der Kondition.' },
  overseas: { label: 'Trainingslager in Übersee', place: 'Stellenbosch (Südafrika)', travel: 2, costDay: 60, spirit: 2.6, factor: 1.2, homesick: 0.05, jetlag: 8, info: 'Je zwei Reisetage, teuer. Größter Ertrag und Zusammenhalt, aber mehr Heimweh und Jetlag nach der Rückkehr.' },
};
export const CAMP_LENGTHS = [4, 7, 10];

export type ClubEventId = 'fanclub' | 'openday' | 'teamnight' | 'xmas' | 'gala' | 'charity' | 'autograph';
export interface ClubEventDef {
  label: string;
  cost: number;
  spirit: number;
  popularity: number;
  /** Stimmung aller Spieler für einige Tage */
  morale?: number;
  moraleDays?: number;
  /** Frische (z. B. langer Abend) */
  fresh?: number;
  /** Bonus auf Sponsorenangebote für 60 Tage */
  sponsor?: number;
  /** Nur in diesen Monaten (1–12) */
  months?: number[];
  info: string;
}
export const CLUB_EVENTS: Record<ClubEventId, ClubEventDef> = {
  fanclub: { label: 'Fanclubtreffen', cost: 3, spirit: 1, popularity: 2, morale: 2, moraleDays: 5, info: 'Die Mannschaft besucht die Fanclubs: Popularität +2, Stimmung leicht besser.' },
  openday: { label: 'Tag der offenen Tür', cost: 8, spirit: 0, popularity: 4, fresh: -3, info: 'Training öffentlich, Stadionführungen, Kinderprogramm: Popularität +4, kostet etwas Frische.' },
  autograph: { label: 'Autogrammstunde', cost: 1, spirit: 0, popularity: 1, info: 'Kleine Aktion in der Innenstadt: Popularität +1.' },
  charity: { label: 'Benefizaktion', cost: 2, spirit: 1, popularity: 3, info: 'Schulbesuche und Spendenlauf: Popularität +3, Mannschaftsgefühl +1.' },
  teamnight: { label: 'Mannschaftsabend', cost: 3, spirit: 4, popularity: 0, fresh: -2, morale: 2, moraleDays: 5, info: 'Bowling, Essen, Zusammensein: Mannschaftsgefühl +4. Der Abend wird lang (Frische −2).' },
  xmas: { label: 'Weihnachtsfeier', cost: 12, spirit: 6, popularity: 1, fresh: -3, morale: 4, moraleDays: 10, months: [11, 12], info: 'Nur im November und Dezember: Mannschaftsgefühl +6, gute Stimmung für zehn Tage.' },
  gala: { label: 'Sponsorenabend', cost: 10, spirit: 0, popularity: 1, sponsor: 0.05, info: 'Abend mit Partnern und Werbekunden: Sponsorenangebote der nächsten 60 Tage 5 % besser.' },
};

export interface Planned {
  id: number;
  kind: 'camp' | 'event';
  type: CampId | ClubEventId;
  /** Erster Tag (bei Lagern mit Anreise: der Anreisetag) */
  start: string;
  /** Tage im Lager ohne Reisetage (Ereignis: 1) */
  days: number;
  cost: number;
  /** Kosten gebucht */
  paid?: boolean;
}
export type PlanRole = 'out' | 'camp' | 'back' | 'event';
export const ROLE_TEXT: Record<PlanRole, string> = { out: 'Anreise', camp: 'Trainingslager', back: 'Abreise', event: 'Ereignis' };

export const planLabel = (p: Pick<Planned, 'kind' | 'type'>): string => (p.kind === 'camp' ? CAMPS[p.type as CampId].label : CLUB_EVENTS[p.type as ClubEventId].label);

/** Alle Tage eines Plans mit ihrer Rolle */
export function planDays(p: Pick<Planned, 'kind' | 'type' | 'start' | 'days'>): { date: string; role: PlanRole }[] {
  if (p.kind === 'event') return [{ date: p.start, role: 'event' }];
  const t = CAMPS[p.type as CampId].travel, out: { date: string; role: PlanRole }[] = [];
  let k = 0;
  for (let i = 0; i < t; i++) out.push({ date: addDays(p.start, k++), role: 'out' });
  for (let i = 0; i < p.days; i++) out.push({ date: addDays(p.start, k++), role: 'camp' });
  for (let i = 0; i < t; i++) out.push({ date: addDays(p.start, k++), role: 'back' });
  return out;
}
export const planEnd = (p: Pick<Planned, 'kind' | 'type' | 'start' | 'days'>): string => { const d = planDays(p); return d[d.length - 1].date; };

/** Was an einem Tag geplant ist */
export function plannedOn(s: Season, date: string): { plan: Planned; role: PlanRole } | null {
  for (const p of s.plans ?? []) { const d = planDays(p).find(x => x.date === date); if (d) return { plan: p, role: d.role }; }
  return null;
}

/** Kosten: Lager je Tag (Reisetage eingeschlossen), tiefere Ligen günstiger */
export function planCost(s: Season, kind: Planned['kind'], type: string, days: number): number {
  const tier = s.league?.tier ?? 1, scale = tier <= 1 ? 1 : tier === 2 ? 0.7 : 0.45;
  if (kind === 'camp') { const c = CAMPS[type as CampId]; return Math.round(c.costDay * (days + 2 * c.travel) * scale); }
  return Math.max(1, Math.round(CLUB_EVENTS[type as ClubEventId].cost * scale));
}

/** Letzter Tag der Saison (letztes eigenes Spiel bzw. Finale) */
export const seasonLast = (s: Season): string => s.fixtures.reduce((a, f) => (f.date > a ? f.date : a), s.date);

/** Prüft einen Plan: in der Zukunft, nicht an Spieltagen, keine Überschneidung, Monat passt. Liefert Kosten und Tage. */
export function checkPlan(s: Season, kind: Planned['kind'], type: string, start: string, days = 1): { cost: number; days: { date: string; role: PlanRole }[] } {
  if (kind === 'camp' && !(type in CAMPS)) throw new RuleError('Unbekanntes Trainingslager.');
  if (kind === 'event' && !(type in CLUB_EVENTS)) throw new RuleError('Unbekanntes Ereignis.');
  if (kind === 'camp' && !CAMP_LENGTHS.includes(days)) throw new RuleError(`Ein Trainingslager dauert ${CAMP_LENGTHS.join(', ')} Tage.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new RuleError('Bitte ein Datum wählen.');
  if (start <= s.date) throw new RuleError('Geplant werden kann erst ab morgen.');
  const p = { kind, type: type as CampId, start, days: kind === 'camp' ? days : 1 };
  const all = planDays(p);
  if (all[all.length - 1].date > seasonLast(s)) throw new RuleError('Das liegt nach dem Saisonende.');
  const ev = kind === 'event' ? CLUB_EVENTS[type as ClubEventId] : null;
  if (ev?.months && !ev.months.includes(Number(start.slice(5, 7)))) throw new RuleError(`${ev.label} geht nur im ${ev.months.map(m => ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][m - 1]).join(' oder ')}.`);
  for (const d of all) {
    const fx = s.fixtures.find(f => f.date === d.date && isUserFixture(s, f) && !f.result);
    if (fx) throw new RuleError(`Am ${d.date.split('-').reverse().join('.')} ist Spieltag (gegen ${teamById(fx.home === s.user ? fx.away : fx.home).name}).${kind === 'camp' ? ' Das Lager muss mit An- und Abreise zwischen zwei Spielen liegen.' : ''}`);
    const busy = plannedOn(s, d.date);
    if (busy) throw new RuleError(`Am ${d.date.split('-').reverse().join('.')} ist schon etwas geplant: ${planLabel(busy.plan)}.`);
  }
  return { cost: planCost(s, kind, type, p.days), days: all };
}

/** Plan eintragen (Kosten werden am ersten Tag gebucht) */
export function addPlan(s: Season, kind: Planned['kind'], type: string, start: string, days = 1): Season {
  const { cost } = checkPlan(s, kind, type, start, days);
  const plans = [...(s.plans ?? [])];
  const id = plans.reduce((a, p) => Math.max(a, p.id), 0) + 1;
  plans.push({ id, kind, type: type as CampId, start, days: kind === 'camp' ? days : 1, cost });
  plans.sort((a, b) => a.start.localeCompare(b.start));
  return { ...s, plans };
}

/** Absagen: kostenlos bis eine Woche vorher, danach wird die Hälfte fällig (Stornogebühr) */
export function cancelPlan(s: Season, club: Club, id: number): { season: Season; club: Club; fee: number } {
  const p = (s.plans ?? []).find(x => x.id === id);
  if (!p) throw new RuleError('Nicht gefunden.');
  if (p.start <= s.date) throw new RuleError('Das läuft schon oder ist vorbei.');
  const fee = p.start <= addDays(s.date, 7) ? Math.round(p.cost / 2) : 0;
  let c = club;
  if (fee && c.fin) c = { ...c, fin: book(c.fin, s.date, `Stornogebühr: ${planLabel(p)}`, -fee) };
  return { season: { ...s, plans: (s.plans ?? []).filter(x => x.id !== id) }, club: c, fee };
}

const book = (f: Finances, date: string, text: string, amount: number): Finances => ({ ...f, balance: f.balance + amount, ledger: [{ date, text, amount }, ...f.ledger].slice(0, 80) });

/** Mannschaftsgefühl und Popularität (mit Standardwerten für alte Stände) */
export const spiritOf = (c: Club): number => clamp(c.spirit ?? 50, 1, 100);
export function basePopularity(s: Season): number {
  let cap = 10000; try { cap = teamById(s.user).capacity; } catch { /* Standard */ }
  const tier = s.league?.tier ?? 1;
  return clamp(Math.round(30 + Math.sqrt(cap) / 5 - (tier - 1) * 6), 15, 85);
}
export const popularityOf = (c: Club, s: Season): number => clamp(c.popularity ?? basePopularity(s), 1, 100);

/**
 * Tag des Jahresplans (vor dem Training): Kosten buchen, Reisetage, Lagerereignisse, Vereinsereignisse.
 * Liefert die Trainingsoptionen des Tages.
 */
export function planDay(s: Season, club0: Club, r: Rng): { club: Club; train: TrainOpts; events: Ev[] } {
  const on = plannedOn(s, s.date);
  if (!on) return { club: club0, train: {}, events: [] };
  const { plan, role } = on;
  const c: Club = structuredClone(club0);
  const ev: Ev[] = [];
  let train: TrainOpts = {};
  const fit = c.squad.players.filter(p => !c.dev[p.id]?.injury);
  const mod = (m: PlayerMod) => { s.mods.push(m); };
  if (!plan.paid && c.fin) {
    c.fin = book(c.fin, s.date, `${planLabel(plan)}${plan.kind === 'camp' ? ` (${CAMPS[plan.type as CampId].place}, ${plan.days} Tage)` : ''}`, -plan.cost);
    plan.paid = true;
  }
  if (plan.kind === 'event') {
    const d = CLUB_EVENTS[plan.type as ClubEventId];
    c.spirit = clamp(spiritOf(c) + d.spirit, 1, 100);
    c.popularity = clamp(popularityOf(c, s) + d.popularity, 1, 100);
    for (const p of fit) {
      if (d.fresh) c.dev[p.id].fresh = clamp(c.dev[p.id].fresh + d.fresh, 0, 100);
      if (d.morale) mod({ player: p.id, until: addDays(s.date, (d.moraleDays ?? 5) - 1), morale: d.morale, focus: 0, label: d.label });
    }
    if (d.sponsor) s.sponsorBoost = { until: addDays(s.date, 60), bonus: d.sponsor };
    const fx = [d.spirit ? `Mannschaftsgefühl +${d.spirit}` : '', d.popularity ? `Popularität +${d.popularity}` : '', d.morale ? `Stimmung +${d.morale}` : '', d.fresh ? `Frische ${d.fresh}` : '', d.sponsor ? 'Sponsorenangebote +5 % für 60 Tage' : ''].filter(Boolean).join(', ');
    ev.push({ date: s.date, kind: 'info', title: d.label, pause: false, text: eventText(plan.type as ClubEventId, r), effect: fx });
    return { club: c, train, events: ev };
  }
  const cd = CAMPS[plan.type as CampId];
  const all = planDays(plan), first = all[0].date === s.date, last = all[all.length - 1].date === s.date;
  if (first) ev.push({ date: s.date, kind: 'info', title: `Abfahrt: ${cd.label}`, pause: false, text: `${cd.travel ? `Anreise nach ${cd.place}` : `Die Mannschaft bezieht die ${cd.place}`}. ${plan.days} Tage Lager${cd.travel ? `, je ${cd.travel} Reisetag${cd.travel > 1 ? 'e' : ''} hin und zurück` : ''}.` });
  if (role === 'out' || role === 'back') {
    // Reisetag: kein Training, Reisestrapazen
    train = { skip: true };
    for (const p of fit) c.dev[p.id].fresh = clamp(c.dev[p.id].fresh - 4, 0, 100);
    if (role === 'back' && last && cd.jetlag) for (const p of fit) c.dev[p.id].fresh = clamp(c.dev[p.id].fresh - cd.jetlag, 0, 100);
  } else {
    train = { factor: cd.factor, ...(cd.cond ? { cond: cd.cond } : {}) };
    c.spirit = clamp(r1(spiritOf(c) + cd.spirit), 1, 100);
    const dayNo = all.filter(x => x.role === 'camp').findIndex(x => x.date === s.date) + 1;
    // Ereignisse im Lager: Heimweh (junge und ausländische Spieler eher), Zoff, Teamabend, Lagerkoller nach vielen Tagen
    for (const p of fit) {
      const young = (c.dev[p.id].age ?? 25) <= 22 ? 2 : 1, abroad = p.nat && p.nat !== fit[0]?.nat ? 1.5 : 1;
      if (r.next() < cd.homesick * young * abroad * (dayNo >= 4 ? 1.5 : 1)) {
        mod({ player: p.id, until: addDays(s.date, 6), morale: -8, focus: -2, label: 'Heimweh' });
        ev.push({ date: s.date, kind: 'player', title: `Heimweh: ${p.name}`, pause: true, players: [p.id], text: `${p.name} vermisst Familie und Freunde und ist im Lager nicht recht bei der Sache.`, effect: 'Moral −8, Konzentration −2 für eine Woche' });
        break;
      }
    }
    const x = r.next();
    if (x < 0.1 && fit.length >= 2) {
      const a = fit[Math.floor(r.next() * fit.length)], b = fit.filter(q => q !== a)[Math.floor(r.next() * (fit.length - 1))];
      for (const q of [a, b]) mod({ player: q.id, until: addDays(s.date, 4), morale: -5, focus: 0, label: 'Zoff im Zimmer' });
      c.spirit = clamp(spiritOf(c) - 2, 1, 100);
      ev.push({ date: s.date, kind: 'player', title: 'Zoff im Zimmer', pause: true, players: [a.id, b.id], text: `${a.name} und ${b.name} geraten auf dem Zimmer aneinander. Die Stimmung leidet.`, effect: 'Moral −5 bei beiden, Mannschaftsgefühl −2' });
    } else if (x < 0.25) {
      c.spirit = clamp(spiritOf(c) + 2, 1, 100);
      ev.push({ date: s.date, kind: 'info', title: 'Gelungener Teamabend', pause: false, text: `Grillabend und Quiz in ${cd.place}: Die Mannschaft wächst zusammen.`, effect: 'Mannschaftsgefühl +2' });
    } else if (x < 0.32 && dayNo >= 6) {
      c.spirit = clamp(spiritOf(c) - 2, 1, 100);
      ev.push({ date: s.date, kind: 'info', title: 'Lagerkoller', pause: false, text: 'Nach vielen Tagen auf engem Raum gehen sich einige Spieler auf die Nerven.', effect: 'Mannschaftsgefühl −2' });
    }
  }
  if (last) ev.push({ date: s.date, kind: 'info', title: `Rückkehr aus dem ${cd.label}`, pause: true, text: `Das Lager in ${cd.place} ist vorbei. Mannschaftsgefühl jetzt ${Math.round(spiritOf(c))}.${cd.jetlag ? ' Die lange Reise steckt den Spielern in den Knochen (Jetlag).' : ''}` });
  return { club: c, train, events: ev };
}

function eventText(id: ClubEventId, r: Rng): string {
  const t: Record<ClubEventId, string[]> = {
    fanclub: ['Die Spieler besuchen die Fanclubs, schreiben Autogramme und stehen Rede und Antwort.', 'Beim Fanclubtreffen gibt es Fragen zur Saison, Fotos und ein gemeinsames Essen.'],
    openday: ['Tausende kommen zum Tag der offenen Tür: Schautraining, Stadionführungen und Kinderprogramm.', 'Volles Vereinsgelände: Kinder testen Pässe mit den Profis, die Fanartikel gehen weg.'],
    autograph: ['Lange Schlange in der Innenstadt: Die Spieler schreiben eine Stunde lang Autogramme.'],
    charity: ['Die Mannschaft besucht Schulen und läuft für den guten Zweck.', 'Spendenlauf und Schulbesuche: Die Lokalpresse berichtet ausführlich.'],
    teamnight: ['Bowling und Burger: Der Mannschaftsabend schweißt zusammen.', 'Gemeinsames Kochen mit Quiz, die Neuen müssen singen.'],
    xmas: ['Die Weihnachtsfeier wird ein voller Erfolg, inklusive Wichteln und Ansprache des Kapitäns.', 'Festliches Essen, Tombola und lange Gespräche: Alle gehen gut gelaunt in die Feiertage.'],
    gala: ['Beim Sponsorenabend knüpft die Vereinsführung neue Kontakte zu Werbepartnern.'],
  };
  const a = t[id]; return a[Math.floor(r.next() * a.length)];
}

/** Wochenrechnung (sonntags): Mannschaftsgefühl sinkt ohne Pflege langsam zur Mitte, Popularität folgt den Ergebnissen */
export function planWeek(c0: Club, s: Season): Club {
  const c = { ...c0 };
  const sp = spiritOf(c);
  c.spirit = r1(sp > 50 ? Math.max(50, sp - 1) : sp < 50 ? Math.min(50, sp + 1) : sp);
  const from = addDays(s.date, -6);
  const games = s.fixtures.filter(f => f.result && isUserFixture(s, f) && f.date >= from && f.date <= s.date);
  let pop = popularityOf(c, s);
  for (const f of games) { const own = f.home === s.user ? f.result!.h : f.result!.a, opp = f.home === s.user ? f.result!.a : f.result!.h; pop += own > opp ? 1 : own < opp ? -0.5 : 0; }
  const base = basePopularity(s);
  pop += pop > base ? -0.2 : pop < base ? 0.2 : 0;
  c.popularity = r1(clamp(pop, 1, 100));
  return c;
}

/** Wochentag-Kürzel für Anzeigen */
export const dayShort = (iso: string): string => ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][weekday(iso)];
