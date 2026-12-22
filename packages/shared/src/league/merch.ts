/**
 * Fanartikel: Sortiment, Verkaufspreise und Lagerbestand, verkauft im Fanshop im Stadion und/oder online.
 * Ware wird eingekauft (Mengenrabatt), verkauft wird wöchentlich: der Fanshop vor allem in Wochen mit Heimspiel,
 * der Onlineshop gleichmäßig und mit größerer Reichweite, kostet aber Einrichtung, Gebühren und Versand.
 */
import { RuleError } from '../match/rules.ts';
import type { Rng } from '../rng.ts';
import type { Finances } from './finance.ts';
import type { Season } from './season.ts';
import { costScale, fanDemand, stadiumOf } from './stadium.ts';

export type MerchItem = 'jersey' | 'hoodie' | 'scarf' | 'cap' | 'ball' | 'mug' | 'flag';
export const MERCH_ITEMS: MerchItem[] = ['jersey', 'hoodie', 'scarf', 'cap', 'ball', 'mug', 'flag'];

/** Einkaufspreis und üblicher Verkaufspreis in €, Käufe je Fan und Saison beim üblichen Preis */
export const MERCH_DEF: Record<MerchItem, { label: string; cost: number; price: number; rate: number }> = {
  jersey: { label: 'Heimtrikot', cost: 28, price: 70, rate: 0.3 },
  hoodie: { label: 'Kapuzenpulli', cost: 22, price: 55, rate: 0.18 },
  scarf: { label: 'Schal', cost: 5, price: 18, rate: 0.45 },
  cap: { label: 'Mütze', cost: 6, price: 20, rate: 0.25 },
  ball: { label: 'Rugbyball', cost: 9, price: 25, rate: 0.15 },
  mug: { label: 'Tasse', cost: 3, price: 12, rate: 0.2 },
  flag: { label: 'Fahne', cost: 4, price: 15, rate: 0.12 },
};

export interface MerchStock { on: boolean; price: number; stock: number; sold: number }
export interface Merch {
  items: Record<MerchItem, MerchStock>;
  /** Onlineshop eingerichtet */
  online: boolean;
  /** Umsatz und Gewinn dieser Saison in T€ */
  revenue: number;
  profit: number;
  /** Verkäufe der letzten Woche */
  last?: { date: string; units: number; revenue: number };
}

/** Einrichtung des Onlineshops (T€ bei Maßstab 1), Gebühr vom Umsatz und Versand je Stück */
export const ONLINE_SETUP = 25, ONLINE_FEE = 0.08, SHIPPING = 2.5;

/** Start: Trikot, Schal und Mütze im Angebot, Lager für etwa sechs Wochen */
export function initialMerch(fans = 3000): Merch {
  const on = (k: MerchItem) => ['jersey', 'scarf', 'cap'].includes(k);
  const items = Object.fromEntries(MERCH_ITEMS.map(k => [k, { on: on(k), price: MERCH_DEF[k].price, stock: on(k) ? Math.round(fans * MERCH_DEF[k].rate * 0.15 / 10) * 10 : 0, sold: 0 }])) as Record<MerchItem, MerchStock>;
  return { items, online: false, revenue: 0, profit: 0 };
}
export const merchOf = (f: Finances | undefined): Merch => f?.merch ?? initialMerch();

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Mengenrabatt beim Einkauf */
export const bulkDiscount = (qty: number): number => (qty >= 2000 ? 0.2 : qty >= 500 ? 0.1 : 0);
/** Einkaufskosten in T€ */
export const orderCost = (item: MerchItem, qty: number): number => Math.round(qty * MERCH_DEF[item].cost * (1 - bulkDiscount(qty))) / 1000;

/** Vertriebswege: Fanshop-Stufe im Stadion (0 = keiner) und Onlineshop */
export function channels(f: Finances, s: Pick<Season, 'user' | 'league'>): { shop: number; online: boolean } {
  return { shop: stadiumOf(f, s).level.shop, online: merchOf(f).online };
}

/**
 * Nachfrage pro Woche: Fans × Käufe je Fan × Preiswirkung × Vertriebsweg.
 * Fanshop: Kiosk 60 %, großer Shop 100 %, in Heimspielwochen dreimal so viel; online 70 % gleichmäßig.
 */
export function weeklyDemand(f: Finances, s: Pick<Season, 'user' | 'league'>, pop: number, item: MerchItem, homeGame: boolean, price?: number): number {
  const m = merchOf(f), it = m.items[item], def = MERCH_DEF[item], ch = channels(f, s);
  if (!it.on) return 0;
  const fans = fanDemand(stadiumOf(f, s), pop);
  const pf = Math.pow(def.price / Math.max(1, price ?? it.price), 1.6);
  const shop = ch.shop ? (ch.shop >= 2 ? 1 : 0.6) * (homeGame ? 1.9 : 0.6) : 0;
  const online = ch.online ? 0.7 : 0;
  return (fans * def.rate / 30) * pf * (shop + online);
}

export function setMerchItem(f: Finances, item: MerchItem, patch: Partial<Pick<MerchStock, 'on' | 'price'>>): Finances {
  const m = merchOf(f), it = { ...m.items[item] }, def = MERCH_DEF[item];
  if (patch.on !== undefined) it.on = patch.on;
  if (patch.price !== undefined) {
    if (!Number.isFinite(patch.price)) throw new RuleError('Gib einen Preis an.');
    it.price = clamp(Math.round(patch.price), Math.ceil(def.cost), def.price * 3);
  }
  return { ...f, merch: { ...m, items: { ...m.items, [item]: it } } };
}

/** Ware bestellen: zahlt sofort, kommt sofort ins Lager */
export function orderMerch(f: Finances, s: Season, item: MerchItem, qty: number): { fin: Finances; text: string } {
  qty = Math.round(qty);
  if (!(qty >= 10 && qty <= 20000)) throw new RuleError('Bestelle zwischen 10 und 20.000 Stück.');
  const cost = orderCost(item, qty), m = merchOf(f);
  if (cost > f.balance) throw new RuleError(`Der Kontostand reicht nicht: ${cost.toLocaleString('de-DE')} T€ nötig.`);
  const it = { ...m.items[item], stock: m.items[item].stock + qty, on: true };
  const text = `${qty.toLocaleString('de-DE')} × ${MERCH_DEF[item].label} bestellt${bulkDiscount(qty) ? ` (${bulkDiscount(qty) * 100} % Mengenrabatt)` : ''}`;
  return { fin: { ...f, balance: Math.round((f.balance - cost) * 10) / 10, merch: { ...m, items: { ...m.items, [item]: it }, profit: m.profit - cost }, ledger: [{ date: s.date, text, amount: -cost }, ...f.ledger].slice(0, 80) }, text: `${text}.` };
}

/** Onlineshop einrichten (einmalig) oder schließen */
export function setOnline(f: Finances, s: Season, on: boolean): { fin: Finances; text: string } {
  const m = merchOf(f);
  if (on === m.online) return { fin: f, text: '' };
  if (!on) return { fin: { ...f, merch: { ...m, online: false } }, text: 'Onlineshop geschlossen.' };
  const cost = Math.round(ONLINE_SETUP * costScale(stadiumOf(f, s), s));
  if (cost > f.balance) throw new RuleError(`Der Kontostand reicht nicht: ${cost} T€ nötig.`);
  return { fin: { ...f, balance: f.balance - cost, merch: { ...m, online: true, profit: m.profit - cost }, ledger: [{ date: s.date, text: 'Onlineshop eingerichtet', amount: -cost }, ...f.ledger].slice(0, 80) }, text: `Der Onlineshop ist eingerichtet (${cost} T€). Er verkauft jede Woche, Gebühren ${ONLINE_FEE * 100} % und ${SHIPPING.toFixed(2).replace('.', ',')} € Versand je Stück.` };
}

/** Wochenverkauf (sonntags): Umsatz und Gewinn sofort aufs Konto */
export function merchWeek(f: Finances, s: Season, pop: number, homeGame: boolean, r: Rng): Finances {
  const m = merchOf(f), ch = channels(f, s);
  if (!ch.shop && !ch.online) return f;
  const items = { ...m.items };
  let units = 0, revenue = 0, net = 0;
  for (const k of MERCH_ITEMS) {
    const it = items[k];
    if (!it.on || it.stock <= 0) continue;
    const want = weeklyDemand(f, s, pop, k, homeGame) * (0.85 + r.next() * 0.3);
    const n = Math.min(it.stock, Math.round(want));
    if (!n) continue;
    // Anteil online (für Gebühren und Versand)
    const shopW = ch.shop ? (ch.shop >= 2 ? 1 : 0.6) * (homeGame ? 1.9 : 0.6) : 0, onW = ch.online ? 0.7 : 0;
    const onShare = onW / (shopW + onW || 1);
    const rev = n * it.price, cost = n * onShare * (it.price * ONLINE_FEE + SHIPPING);
    items[k] = { ...it, stock: it.stock - n, sold: it.sold + n };
    units += n; revenue += rev; net += rev - cost;
  }
  if (!units) return { ...f, merch: { ...m, last: { date: s.date, units: 0, revenue: 0 } } };
  const t = Math.round(net) / 1000;
  return { ...f, balance: Math.round((f.balance + t) * 10) / 10,
    merch: { ...m, items, revenue: m.revenue + revenue / 1000, profit: m.profit + t, last: { date: s.date, units, revenue: revenue / 1000 } } };
}

/** Neue Saison: Zähler zurück, das Vorjahrestrikot verliert an Wert (Abverkauf zum halben Preis) */
export function merchSeason(f: Finances): { fin: Finances; line: string } {
  const m = merchOf(f);
  const line = m.revenue ? `Fanartikel: Umsatz ${Math.round(m.revenue).toLocaleString('de-DE')} T€, Gewinn ${Math.round(m.profit).toLocaleString('de-DE')} T€` : '';
  const items = Object.fromEntries(MERCH_ITEMS.map(k => [k, { ...m.items[k], sold: 0 }])) as Record<MerchItem, MerchStock>;
  const old = items.jersey.stock;
  items.jersey = { ...items.jersey, stock: 0 };
  const sale = Math.round(old * MERCH_DEF.jersey.price * 0.5) / 1000;
  return { fin: { ...f, balance: f.balance + sale, merch: { ...m, items, revenue: 0, profit: 0 } }, line: line + (old ? `${line ? '. ' : ''}${old} Vorjahrestrikots zum halben Preis abverkauft (${sale.toLocaleString('de-DE')} T€), das neue Trikot muss bestellt werden` : '') };
}
