/**
 * Besondere Ereignisse im Leben der Spieler (angelehnt an Fußballmanager wie „Anstoß 3“):
 * Sie wirken für einige Tage auf Moral, Konzentration und Frische oder fallen als kleine Verletzung aus.
 * Moral: + oder − auf alle Werte im Spiel (0,3 Bewertungspunkte je Moralpunkt).
 * Konzentration: − auf Passen, Fangen, Ballsicherheit und Kicktechnik (0,6 je Punkt).
 */
import type { Rng } from '../rng.ts';
import { RATING_KEYS, type Ratings } from '../players.ts';

/** Was ein Ereignis über den Spieler wissen muss, damit es logisch passt */
export interface EventCtx {
  /** Stärke auf seiner Position (1–100) */
  ovr: number;
  form: number;
  age: number;
  /** Spielklasse des Vereins (1 = höchste) */
  tier: number;
  /** Stammspieler auf seiner Position */
  starter: boolean;
  /** Kommt nicht aus dem Land der Liga */
  foreign: boolean;
  /** Disziplin 1–100 */
  dis: number;
  morale: number;
}

export interface PlayerEventDef {
  id: string;
  title: string;
  /** Text mit {name} als Platzhalter */
  text: string;
  /** Wirkung als Spannen [von, bis] (gewürfelt) */
  morale?: [number, number];
  focus?: [number, number];
  /** Sofortige Frische-Änderung in Prozentpunkten */
  fresh?: [number, number];
  /** Wie lange Moral und Konzentration wirken (Tage) */
  days: [number, number];
  /** Fällt verletzt oder krank aus (Wochen) */
  outWeeks?: [number, number];
  /** Häufigkeit im Vergleich zu den anderen Ereignissen */
  weight: number;
  /** Betrifft einen zweiten Spieler (z. B. Streit) */
  pair?: boolean;
  /** Nur für passende Spieler (Logik: keine Nationalmannschaft für schwache Spieler aus unteren Ligen) */
  who?: (c: EventCtx) => boolean;
  /** Bedingung für den zweiten Spieler (z. B. Mentor: junger Spieler) */
  other?: (c: EventCtx) => boolean;
  /** Varianten: anderer Text und andere Wirkung, ausgewählt per Zufall */
  variants?: Omit<PlayerEventDef, 'id' | 'title' | 'weight' | 'variants' | 'days' | 'who' | 'other'>[];
}

/** Ab dieser Stärke kommt ein Spieler je Spielklasse für die Nationalmannschaft infrage */
export const CALLUP_OVR = [72, 78, 84, 88];
const callupOvr = (tier: number) => CALLUP_OVR[Math.min(CALLUP_OVR.length - 1, Math.max(0, tier - 1))];

export const PLAYER_EVENTS: PlayerEventDef[] = [
  {
    id: 'baby', title: 'Nachwuchs', weight: 3, days: [8, 14], who: c => c.age >= 22,
    text: '{name} ist Vater geworden! Das ganze Team gratuliert. Die Freude ist riesig, aber die Nächte sind kurz.',
    morale: [6, 9], focus: [-6, -3], fresh: [-18, -10],
    variants: [
      { text: '{name} ist Vater geworden. Das Baby schläft erstaunlich gut durch, {name} schwebt auf Wolke sieben.', morale: [7, 10], focus: [-2, -1], fresh: [-5, -2] },
      { text: '{name} ist Vater geworden. Mutter und Kind sind wohlauf, aber {name} ist mit den Gedanken ganz woanders.', morale: [4, 6], focus: [-8, -6], fresh: [-12, -8] },
    ],
  },
  { id: 'wedding', title: 'Hochzeit', weight: 2, days: [7, 12], who: c => c.age >= 22, text: '{name} hat geheiratet. Die Feier ging bis in die frühen Morgenstunden.', morale: [5, 8], fresh: [-12, -6], focus: [-3, -1] },
  { id: 'party', title: 'Geburtstagsfeier', weight: 3, days: [2, 3], text: '{name} hat Geburtstag gefeiert, und das nicht zu knapp. Am nächsten Morgen im Training war nicht viel mit ihm los.', morale: [1, 3], fresh: [-22, -12], focus: [-5, -3] },
  { id: 'move', title: 'Umzug', weight: 2, days: [3, 5], text: '{name} zieht in ein neues Haus. Kisten schleppen statt Regeneration.', fresh: [-12, -6], focus: [-4, -2] },
  { id: 'cold', title: 'Erkältung', weight: 3, days: [2, 4], text: '{name} hat sich eine Erkältung eingefangen und trainiert nur eingeschränkt.', fresh: [-28, -15], focus: [-3, -1] },
  { id: 'praise', title: 'Lob in der Presse', weight: 3, days: [14, 21], who: c => c.form >= 58 && c.starter, text: 'Die Zeitung schwärmt von {name}: „Einer der besten Spieler auf seiner Position in der Liga“. Das gibt Selbstvertrauen.', morale: [4, 7] },
  { id: 'callup', title: 'Nominierung', weight: 2, days: [21, 30], who: c => c.ovr >= callupOvr(c.tier) && c.form >= 55 && c.age >= 19 && c.age <= 34, text: '{name} steht im erweiterten Kader der Nationalmannschaft. Ein großer Moment für ihn und den Verein.', morale: [6, 9] },
  { id: 'u20', title: 'U20-Nationalmannschaft', weight: 2, days: [14, 21], who: c => c.age <= 20 && c.ovr >= callupOvr(c.tier) - 18 && c.form >= 50, text: '{name} ist für die U20-Nationalmannschaft nominiert. Die Talentspäher haben ihn auf dem Zettel.', morale: [5, 8] },
  { id: 'critic', title: 'Kritik in der Presse', weight: 2, days: [5, 8], who: c => c.form <= 45, text: 'Ein Kommentator hat {name} nach dem letzten Spiel scharf kritisiert. Das nagt an ihm.', morale: [-6, -3] },
  { id: 'row', title: 'Streit im Training', weight: 2, days: [5, 8], pair: true, text: '{name} und {other} sind im Training aneinandergeraten. Die Stimmung zwischen den beiden ist frostig.', morale: [-6, -3] },
  { id: 'loss', title: 'Trauerfall', weight: 1, days: [10, 16], text: '{name} hat einen Trauerfall in der Familie. Der Verein gibt ihm alle Zeit, die er braucht.', morale: [-9, -6], focus: [-7, -4] },
  { id: 'sponsor', title: 'Werbevertrag', weight: 2, days: [21, 28], who: c => c.starter && c.ovr >= callupOvr(c.tier) - 14, text: '{name} hat einen Werbevertrag mit einem Sportartikelhersteller unterschrieben und ist bester Laune.', morale: [3, 5] },
  { id: 'school', title: 'Schulbesuch', weight: 2, days: [7, 10], text: '{name} hat mit Kindern einer Grundschule trainiert. Die Begeisterung der Kleinen hat abgefärbt.', morale: [2, 4] },
  { id: 'stairs', title: 'Missgeschick zu Hause', weight: 2, days: [1, 1], text: '{name} ist zu Hause unglücklich gestürzt und fällt aus.', outWeeks: [1, 2],
    variants: [{ text: '{name} hat sich beim Grillen die Hand verbrannt und fällt aus.', outWeeks: [1, 1] }, { text: '{name} ist beim Spielen mit seinem Hund umgeknickt und fällt aus.', outWeeks: [1, 3] }] },
  { id: 'flu', title: 'Grippe', weight: 2, days: [1, 1], text: '{name} liegt mit Grippe im Bett.', outWeeks: [1, 1], fresh: [-20, -10] },
  { id: 'exam', title: 'Prüfungsstress', weight: 1, days: [4, 7], who: c => c.age <= 26, text: '{name} studiert nebenbei und steckt mitten in den Prüfungen. Kopf voll, Beine schwer.', focus: [-5, -3], fresh: [-8, -4] },
  // Neue Ereignisse
  { id: 'potm', title: 'Spieler des Monats', weight: 2, days: [21, 30], who: c => c.form >= 65 && c.starter, text: 'Die Fans haben {name} zum Spieler des Monats gewählt. Er bekommt die Trophäe vor dem nächsten Heimspiel.', morale: [6, 9] },
  { id: 'fanclub', title: 'Eigener Fanclub', weight: 1, days: [28, 35], who: c => c.starter && c.form >= 55, text: 'Ein paar Anhänger haben einen Fanclub nur für {name} gegründet, mit Trikots und Banner. Er ist gerührt.', morale: [5, 8] },
  { id: 'tv', title: 'Talkshow-Auftritt', weight: 1, days: [10, 14], who: c => c.starter && c.ovr >= callupOvr(c.tier) - 10, text: '{name} war Gast in einer Sport-Talkshow und hat sich gut geschlagen. Die Nacht war allerdings kurz.', morale: [3, 5], fresh: [-8, -4], focus: [-2, -1] },
  { id: 'shitstorm', title: 'Ärger in den sozialen Netzwerken', weight: 2, days: [7, 10], text: 'Ein missverständlicher Beitrag von {name} sorgt in den sozialen Netzwerken für Wirbel. Er hat sich entschuldigt, aber es beschäftigt ihn.', morale: [-5, -3], focus: [-4, -2] },
  { id: 'nightout', title: 'Nachts erwischt', weight: 2, days: [5, 8], who: c => c.dis < 45, text: '{name} wurde um drei Uhr nachts in einer Bar gesehen, zwei Tage vor dem Spiel. Die Mitspieler sind nicht begeistert.', morale: [-3, -1], fresh: [-18, -10], focus: [-4, -2] },
  { id: 'homesick', title: 'Heimweh', weight: 2, days: [10, 14], who: c => c.foreign, text: '{name} vermisst seine Familie in der Heimat. Er wirkt im Training abwesend.', morale: [-5, -3], focus: [-3, -1] },
  { id: 'visit', title: 'Besuch aus der Heimat', weight: 2, days: [10, 14], who: c => c.foreign, text: 'Die Familie von {name} ist zu Besuch und sitzt beim nächsten Spiel auf der Tribüne. Er strahlt.', morale: [4, 6] },
  { id: 'mentor', title: 'Mentor', weight: 2, days: [21, 28], pair: true, who: c => c.age >= 29, other: c => c.age <= 22, text: '{name} hat {other} unter seine Fittiche genommen. Die beiden bleiben nach dem Training oft noch länger auf dem Platz.', morale: [3, 5] },
  { id: 'car', title: 'Neues Auto', weight: 1, days: [7, 10], who: c => c.age >= 21, text: '{name} hat sich ein neues Auto gegönnt und fährt stolz vor dem Trainingsgelände vor. Die Mitspieler ziehen ihn ordentlich auf.', morale: [2, 4] },
  { id: 'charity', title: 'Benefizaktion', weight: 2, days: [14, 21], text: '{name} hat einen Spendenlauf für das Kinderkrankenhaus organisiert. Der Verein ist stolz, die Stadt spricht davon.', morale: [3, 5] },
  { id: 'comeback', title: 'Kampfansage', weight: 1, days: [10, 14], who: c => !c.starter && c.morale >= 45 && c.age <= 30, text: '{name} hat sich vorgenommen, sich in die Startformation zu kämpfen. Er ist als Erster beim Training und als Letzter wieder weg.', morale: [2, 4], fresh: [-6, -3] },
];

export interface RolledEvent {
  def: PlayerEventDef;
  text: string;
  morale: number;
  focus: number;
  fresh: number;
  days: number;
  outWeeks: number;
}

const roll = (r: Rng, v?: [number, number]): number => (v ? Math.round(v[0] + r.next() * (v[1] - v[0])) : 0);

/** Wählt ein Ereignis (nur aus denen, die zum Spieler passen) und würfelt seine Wirkung */
export function rollPlayerEvent(r: Rng, fits: (e: PlayerEventDef) => boolean = () => true): RolledEvent {
  const pool = PLAYER_EVENTS.filter(fits), list = pool.length ? pool : PLAYER_EVENTS.filter(e => !e.who && !e.pair);
  const total = list.reduce((a, e) => a + e.weight, 0);
  let u = r.next() * total, def = list[0];
  for (const e of list) { u -= e.weight; if (u < 0) { def = e; break; } }
  const opts = [def, ...(def.variants ?? [])];
  const v = opts[Math.floor(r.next() * opts.length)] as PlayerEventDef;
  return {
    def, text: v.text, morale: roll(r, v.morale), focus: roll(r, v.focus), fresh: roll(r, v.fresh), days: roll(r, def.days), outWeeks: roll(r, v.outWeeks),
  };
}

/** Kurzbeschreibung der Wirkung, z. B. „Moral +7, Konzentration −4, Frische −14 %“ */
export function effectText(e: { morale: number; focus: number; fresh: number; days: number; outWeeks: number }): string {
  const s = (v: number) => (v > 0 ? `+${v}` : `−${Math.abs(v)}`);
  const parts: string[] = [];
  if (e.outWeeks) parts.push(`fällt ${e.outWeeks} Woche${e.outWeeks === 1 ? '' : 'n'} aus`);
  if (e.morale) parts.push(`Moral ${s(e.morale)}`);
  if (e.focus) parts.push(`Konzentration ${s(e.focus)}`);
  if (e.fresh) parts.push(`Frische ${s(e.fresh)} %`);
  if ((e.morale || e.focus) && e.days) parts.push(`für ${e.days} Tag${e.days === 1 ? '' : 'e'}`);
  return parts.join(', ');
}

/** Moral- und Konzentrationswirkung auf die Bewertungen (je Punkt) */
export const MORALE_RATING = 0.3;
export const FOCUS_RATING = 0.6;
export const FOCUS_KEYS = ['pas', 'fng', 'bsi', 'tec'] as const;

/** Moral und Konzentration auf die Bewertungen anwenden (für das Spiel) */
export function applyMods(rt: Ratings, m: { morale: number; focus: number } | undefined): Ratings {
  if (!m) return rt;
  const out = { ...rt };
  const mo = Math.max(-15, Math.min(15, Number(m.morale) || 0)), fo = Math.max(-15, Math.min(0, Number(m.focus) || 0));
  for (const k of RATING_KEYS) out[k] = Math.max(1, Math.min(100, Math.round(out[k] + mo * MORALE_RATING + ((FOCUS_KEYS as readonly string[]).includes(k) ? fo * FOCUS_RATING : 0))));
  return out;
}
