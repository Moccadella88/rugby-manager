/**
 * Arcade-Idle-Spiele im Stadion: Imbiss (Angebot nach Gastronomie-Stufe) und Festzelt (nach Festplatz-Stufe).
 * Gespielt wird um Taler (nur im Spiel selbst, für Verbesserungen); für den Verein gibt es Popularität, höchstens
 * ARCADE_WEEK_CAP je Spiel und Woche.
 */
import type { Club } from '../club.ts';
import type { Season } from './season.ts';
import { stadiumOf } from './stadium.ts';
import { popularityOf } from './planner.ts';
import { RuleError } from '../match/rules.ts';

export type ArcadeId = 'imbiss' | 'fest' | 'park';
export const ARCADES: ArcadeId[] = ['imbiss', 'fest', 'park'];

export interface ArcadeItem { id: string; icon: string; label: string; /** Sekunden je Stück */ time: number; /** Taler je Stück */ price: number }
export interface ArcadeSave { coins: number; up: Record<string, number>; best: number; shifts: number }
export interface ArcadeState { imbiss?: ArcadeSave; fest?: ArcadeSave; park?: ArcadeSave; /** Montag der laufenden Woche */ week?: string; gained?: Partial<Record<ArcadeId, number>> }

/** Popularität, die ein Spiel je Woche höchstens bringt */
export const ARCADE_WEEK_CAP = 1;
/** Dauer einer Schicht in Sekunden */
export const SHIFT_SECONDS = 90;

const ITEMS: Record<string, ArcadeItem> = {
  fries: { id: 'fries', icon: '🍟', label: 'Pommes', time: 2.2, price: 3 },
  wurst: { id: 'wurst', icon: '🌭', label: 'Bratwurst', time: 2.6, price: 3 },
  burger: { id: 'burger', icon: '🍔', label: 'Burger', time: 3.4, price: 5 },
  pizza: { id: 'pizza', icon: '🍕', label: 'Pizza', time: 4.2, price: 6 },
  drink: { id: 'drink', icon: '🥤', label: 'Getränke', time: 1.6, price: 2 },
  steak: { id: 'steak', icon: '🥩', label: 'Steak', time: 5, price: 9 },
  beer: { id: 'beer', icon: '🍺', label: 'Maß Bier', time: 1.5, price: 3 },
  brezn: { id: 'brezn', icon: '🥨', label: 'Brezn', time: 2.4, price: 3 },
  hendl: { id: 'hendl', icon: '🍗', label: 'Hendl', time: 4.5, price: 7 },
};

/** Angebot je Stufe: Imbiss nach Gastronomie (1–5), Festzelt nach Festplatz (1–3) */
const MENU: Record<ArcadeId, string[][]> = {
  imbiss: [['fries', 'wurst'], ['fries', 'wurst', 'burger'], ['fries', 'wurst', 'burger', 'pizza'], ['fries', 'wurst', 'burger', 'pizza', 'drink'], ['fries', 'wurst', 'burger', 'pizza', 'drink', 'steak']],
  fest: [['beer'], ['beer', 'brezn'], ['beer', 'brezn', 'hendl']],
  park: [[], [], [], []],
};
/** Ausgabestellen: Imbiss-Fenster bzw. Biertische */
const SPOTS: Record<ArcadeId, number[]> = { imbiss: [2, 3, 3, 4, 4], fest: [4, 8, 12], park: [0, 0, 0, 0] };
/** Parkplatz je Stufe: Rastergröße, Autos, Anteil Busse */
const LOTS: [number, number, number][] = [[6, 11, 0], [6, 12, 0.25], [7, 16, 0.25], [8, 21, 0.3]];

export const ARCADE_INFO: Record<ArcadeId, { label: string; icon: string; role: string; needs: string; levels: string[] }> = {
  imbiss: { label: 'Stadion-Imbiss', icon: '🍔', role: 'Du stehst selbst in der Imbissbude: Essen holen, an der Theke ausgeben.', needs: 'Gastronomie', levels: ['Imbissbuden', 'Gastro-Stände rundum', 'VIP-Bereich', 'Business-Logen', 'Premium-Restaurant'] },
  park: { label: 'Parkplatz-Chaos', icon: '🚗', role: 'Du bist Einweiser auf dem Parkplatz: Tippe Autos an, die frei in Pfeilrichtung herausfahren können. Blockierte Autos stoßen an und kosten Zeit.', needs: 'Parkplätze', levels: ['Parkplätze', 'Shuttlebusse', 'Parkhaus', 'Eigene Bahnhaltestelle'] },
  fest: { label: 'Festzelt', icon: '🍺', role: 'Du bist Kellnerin im Festzelt: Maßkrüge an der Schänke holen und an die Tische bringen.', needs: 'Festplatz', levels: ['Festwiese mit kleinem Zelt', 'Festzelt', 'Großes Festzelt mit Blaskapelle'] },
};

export interface UpgradeDef { key: string; label: string; info: string; max: number; base: number }
export const UPGRADES: Record<ArcadeId, UpgradeDef[]> = {
  imbiss: [
    { key: 'speed', label: 'Turnschuhe', info: 'Schneller laufen', max: 5, base: 20 },
    { key: 'carry', label: 'Großes Tablett', info: 'Mehr auf einmal tragen', max: 6, base: 25 },
    { key: 'cook', label: 'Bessere Geräte', info: 'Küche arbeitet schneller', max: 5, base: 30 },
    { key: 'helper', label: 'Aushilfe', info: 'Eine Aushilfe bringt selbstständig Essen zur Theke', max: 2, base: 120 },
    { key: 'smile', label: 'Freundlicher Service', info: 'Kunden warten länger', max: 4, base: 35 },
  ],
  fest: [
    { key: 'speed', label: 'Bequeme Haferlschuhe', info: 'Schneller laufen', max: 5, base: 20 },
    { key: 'carry', label: 'Starke Arme', info: 'Mehr Maßkrüge auf einmal tragen', max: 8, base: 25 },
    { key: 'cook', label: 'Zweiter Zapfhahn', info: 'Schänke und Küche arbeiten schneller', max: 5, base: 30 },
    { key: 'helper', label: 'Zweite Bedienung', info: 'Eine Kollegin bedient selbstständig Tische', max: 2, base: 120 },
    { key: 'smile', label: 'Blaskapelle', info: 'Gäste warten länger', max: 4, base: 35 },
  ],
  park: [
    { key: 'time', label: 'Mehr Ordner', info: '10 Sekunden mehr je Schicht', max: 4, base: 25 },
    { key: 'hint', label: 'Einweiser-Kelle', info: 'Freie Autos leuchten auf', max: 1, base: 60 },
    { key: 'tow', label: 'Abschleppwagen', info: 'Je Parkplatz ein Auto abschleppen', max: 2, base: 80 },
    { key: 'fee', label: 'Parkgebühr', info: 'Mehr Taler je Auto', max: 4, base: 30 },
  ],
};

export const upgradeCost = (u: UpgradeDef, lv: number): number => Math.round(u.base * Math.pow(1.7, lv) / 5) * 5;
export const emptySave = (): ArcadeSave => ({ coins: 0, up: {}, best: 0, shifts: 0 });
export const arcadeSave = (c: Club, id: ArcadeId): ArcadeSave => c.arcade?.[id] ?? emptySave();

/** Ausbaustufe des Spiels im Hauptspiel (0: noch nicht spielbar) */
export function arcadeLevel(c: Club, s: Season, id: ArcadeId): number {
  const st = stadiumOf(c.fin, s);
  return Math.min(MENU[id].length, id === 'imbiss' ? st.level.catering : id === 'park' ? st.level.parking : st.level.fest);
}

export interface ArcadeConfig {
  id: ArcadeId; level: number; items: ArcadeItem[]; spots: number;
  carry: number; speed: number; cookFactor: number; helpers: number; patience: number; seconds: number;
  /** Parkplatz: Rastergröße, Autos, Busanteil, Hilfen, Taler je Auto */
  lot: { size: number; cars: number; bus: number; hint: boolean; tow: number; fee: number };
}

/** Spielwerte aus Stufe und Verbesserungen */
export function arcadeConfig(id: ArcadeId, level: number, up: Record<string, number> = {}): ArcadeConfig {
  const lv = Math.max(1, Math.min(MENU[id].length, level));
  const u = (k: string) => up[k] ?? 0;
  return {
    id, level: lv, items: MENU[id][lv - 1].map(k => ITEMS[k]), spots: SPOTS[id][lv - 1],
    carry: (id === 'fest' ? 4 : 3) + u('carry'), speed: 165 * (1 + 0.12 * u('speed')), cookFactor: Math.pow(0.85, u('cook')),
    helpers: u('helper'), patience: (id === 'fest' ? 16 : 14) * (1 + 0.15 * u('smile')), seconds: SHIFT_SECONDS + (id === 'park' ? 10 * u('time') : 0),
    lot: { size: LOTS[Math.min(3, lv - 1)][0], cars: LOTS[Math.min(3, lv - 1)][1], bus: LOTS[Math.min(3, lv - 1)][2], hint: u('hint') > 0, tow: u('tow'), fee: 1 + u('fee') * 0.5 },
  };
}

/** Verbesserung mit Talern kaufen */
export function buyUpgrade(save: ArcadeSave, id: ArcadeId, key: string): ArcadeSave {
  const u = UPGRADES[id].find(x => x.key === key);
  if (!u) throw new RuleError('Unbekannte Verbesserung.');
  const lv = save.up[key] ?? 0;
  if (lv >= u.max) throw new RuleError(`${u.label} ist schon voll ausgebaut.`);
  const cost = upgradeCost(u, lv);
  if (cost > save.coins) throw new RuleError(`Dafür fehlen ${cost - save.coins} Taler.`);
  return { ...save, coins: save.coins - cost, up: { ...save.up, [key]: lv + 1 } };
}

/** Montag der Woche eines Datums */
export function weekOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Popularität aus einer Schicht vor der Wochengrenze: bis 1 bei voller Leistung */
export function shiftScore(served: number, missed: number, level: number, id: ArcadeId): number {
  const target = id === 'fest' ? 10 + level * 6 : id === 'park' ? 30 + level * 8 : 10 + level * 4;
  const v = (served - missed * (id === 'park' ? 1 : 0.5)) / target;
  return Math.round(Math.max(0, Math.min(1, v)) * 10) / 10;
}

export interface ShiftResult { served: number; missed: number; coins: number }

/** Schicht verbuchen: Taler ins Spiel, Popularität (Wochengrenze) in den Verein */
export function finishShift(c: Club, s: Season, id: ArcadeId, r: ShiftResult): { club: Club; pop: number; capped: boolean; text: string } {
  const level = arcadeLevel(c, s, id);
  if (!level) throw new RuleError(`${ARCADE_INFO[id].label}: Erst ${ARCADE_INFO[id].needs} bauen.`);
  const wk = weekOf(s.date), a = c.arcade ?? {};
  const gained = a.week === wk ? { ...(a.gained ?? {}) } : {};
  const left = Math.max(0, ARCADE_WEEK_CAP - (gained[id] ?? 0));
  const raw = shiftScore(r.served, r.missed, level, id);
  const pop = Math.round(Math.min(raw, left) * 10) / 10;
  gained[id] = Math.round(((gained[id] ?? 0) + pop) * 10) / 10;
  const sv = arcadeSave(c, id);
  const save: ArcadeSave = { ...sv, coins: sv.coins + Math.max(0, Math.round(r.coins)), best: Math.max(sv.best, r.served), shifts: sv.shifts + 1 };
  const popularity = Math.min(100, Math.round((popularityOf(c, s) + pop) * 10) / 10);
  const text = pop > 0
    ? `${ARCADE_INFO[id].label}: ${r.served} ${id === 'park' ? 'Autos eingewiesen' : 'Gäste bedient'}, Popularität +${pop.toLocaleString('de-DE')}.`
    : raw > 0 ? `${ARCADE_INFO[id].label}: ${r.served} ${id === 'park' ? 'Autos eingewiesen' : 'Gäste bedient'}. Diese Woche gibt es keinen weiteren Popularitätsbonus.` : `${ARCADE_INFO[id].label}: ${r.served} ${id === 'park' ? 'Autos eingewiesen' : 'Gäste bedient'}, zu wenig für einen Popularitätsbonus.`;
  return { club: { ...c, popularity, arcade: { ...a, week: wk, gained, [id]: save } }, pop, capped: raw > left, text };
}

/** Wie viel Bonus diese Woche noch drin ist */
export function weekLeft(c: Club, s: Season, id: ArcadeId): number {
  const a = c.arcade;
  return a?.week === weekOf(s.date) ? Math.max(0, Math.round((ARCADE_WEEK_CAP - (a.gained?.[id] ?? 0)) * 10) / 10) : ARCADE_WEEK_CAP;
}
