/**
 * Erfundene Liga mit 14 Vereinen (Größe wie die französische Top 14). Kader mit 40 Spielern werden
 * aus dem Vereinsnamen erzeugt: gleiche Liga ergibt immer dieselben Spieler.
 */
import { POSITIONS, POSITION_BASE, fromRatings, shiftShare, jitter, physique, mentalBase, ratingsFrom, type Ratings, type TeamId, type TeamInfo } from '../players.ts';
import { posFit } from '../positions.ts';
import { BASE_SQUAD, SAMPLE_SQUADS, STARTERS, SQUAD_SIZE, lineupToTeam, overall, salaryOf, slotFit, type Lineup, type Squad, type SquadPlayer } from '../squad.ts';
import { TRAITS, cleanTraits, fitTraits, traitFits, type TraitId } from '../traits.ts';
import { COUNTRIES, countryById, type Country, type CountryId, type Tier } from './world.ts';
import { CITIES, CLUBS, FOREIGN, NAMES, type NatId } from './nations.ts';

export interface LeagueTeam {
  id: string;
  name: string;
  /** Kürzel für Tabellen (3 Buchstaben) */
  short: string;
  city: string;
  stadium: string;
  capacity: number;
  /** Stärke gegenüber dem Durchschnitt in Bewertungspunkten (−8 bis +8) */
  level: number;
  /** Vereinsfarbe für Wappen und Tabellen */
  color: string;
  /** Name der Vereinsfarbe: so heißt das Team im Spiel (Ticker, Kommentar) */
  kit: string;
  /** Herkunft der Spielernamen */
  names: NamePool;
}

type NamePool = NatId | 'mix';

/** Eigener Verein des Managers */
export const USER_TEAM = 'rhe';

export const LEAGUE_TEAMS: LeagueTeam[] = [
  { id: 'rhe', name: 'RC Rheintal', short: 'RHE', city: 'Rheinau', stadium: 'Rheinwiesen-Stadion', capacity: 14000, level: 0, color: '#c0392b', kit: 'Rot', names: 'de' },
  { id: 'haf', name: 'Hafen Wanderers', short: 'HAF', city: 'Hafenstadt', stadium: 'Kaiarena', capacity: 16000, level: 1, color: '#2c6fb7', kit: 'Blau', names: 'mix' },
  { id: 'mon', name: 'Stade Montclair', short: 'MON', city: 'Montclair', stadium: 'Stade des Tilleuls', capacity: 24000, level: 7, color: '#d4a017', kit: 'Gold', names: 'fr' },
  { id: 'nor', name: 'Nordsee Mariners', short: 'NOR', city: 'Nordhafen', stadium: 'Deichpark', capacity: 12000, level: -3, color: '#1b2f5c', kit: 'Marine', names: 'de' },
  { id: 'cot', name: 'Côte Sauvage RC', short: 'CSR', city: 'Port-Sauvage', stadium: 'Stade de la Falaise', capacity: 18000, level: 4, color: '#16a085', kit: 'Türkis', names: 'fr' },
  { id: 'eis', name: 'Eisenstadt Titans', short: 'EIS', city: 'Eisenstadt', stadium: 'Hüttenarena', capacity: 15000, level: 2, color: '#6c7a89', kit: 'Grau', names: 'de' },
  { id: 'alb', name: 'Racing Saint-Albrecht', short: 'RSA', city: 'Saint-Albrecht', stadium: 'Parc des Vignes', capacity: 30000, level: 8, color: '#7d3c98', kit: 'Lila', names: 'mix' },
  { id: 'ber', name: 'Union Bergland', short: 'UBE', city: 'Bergen am See', stadium: 'Alpenblick-Stadion', capacity: 11000, level: -2, color: '#27ae60', kit: 'Grün', names: 'de' },
  { id: 'lun', name: 'AS Port-Lune', short: 'APL', city: 'Port-Lune', stadium: 'Stade de la Marée', capacity: 17000, level: 3, color: '#5dade2', kit: 'Himmelblau', names: 'fr' },
  { id: 'arc', name: 'Ardennes XV', short: 'ARD', city: 'Ardenville', stadium: 'Forêt-Arena', capacity: 13000, level: -1, color: '#8e5a2b', kit: 'Braun', names: 'fr' },
  { id: 'wal', name: 'SC Waldeck', short: 'SCW', city: 'Waldeck', stadium: 'Tannenpark', capacity: 10000, level: -5, color: '#145a32', kit: 'Tannengrün', names: 'de' },
  { id: 'bla', name: 'Blauwasser Pirates', short: 'BWP', city: 'Blauwasser', stadium: 'Lagunen-Stadion', capacity: 12500, level: -4, color: '#e67e22', kit: 'Orange', names: 'en' },
  { id: 'riv', name: 'Olympique Rivière', short: 'OLR', city: 'Rivière-Haute', stadium: 'Stade du Pont', capacity: 20000, level: 5, color: '#7b1e3a', kit: 'Bordeaux', names: 'fr' },
  { id: 'hig', name: 'Highland Thistles', short: 'HTH', city: 'Glenmoor', stadium: 'Moorside Park', capacity: 9000, level: -6, color: '#c2185b', kit: 'Pink', names: 'en' },
];

/** Selbst gegründete Vereine (Spielmodus „Eigener Verein“), werden mit dem Spielstand gespeichert */
const CUSTOM = new Map<string, LeagueTeam>();
/** Eigenen Verein bekannt machen (nach dem Laden eines Spielstands oder auf dem Server für ein Match) */
export function registerTeam(t: LeagueTeam): void { CUSTOM.set(t.id, t); baseCache.clear(); }

/* ---------- Eigene Kader (Import aus einer Datei des Spielers) ---------- */

export interface ImportedPlayer {
  name: string; pos: number; age?: number; nat?: string; rating?: number;
  /** Mögliche Maximalstärke 40–100 (Talent) */
  pot?: number;
  /** Nebenpositionen (Rückennummern) */
  alt?: number[];
  /** Genaue Werte aus dem Editor (statt der Stärke): Bewertungen 1–100, Größe, Gewicht, starke Hand und Fuß */
  rt?: Ratings; ht?: number; wt?: number; hand?: 'L' | 'R' | 'B'; foot?: 'L' | 'R' | 'B';
}
export interface ImportedClub { name?: string; short?: string; stadium?: string; city?: string; capacity?: number; /** Vereinsfarbe (Index in KIT_COLORS) */ color?: number; /** Fester Vereinspokal (euro, challenge, pacific) */ cup?: 'euro' | 'challenge' | 'pacific'; players: ImportedPlayer[] }
const IMPORTED = new Map<string, ImportedClub>();
/** Importierte Kader und Vereinsnamen setzen (ersetzt den bisherigen Import) */
export function setImported(clubs: Record<string, ImportedClub> | null | undefined): void {
  IMPORTED.clear();
  for (const [id, c] of Object.entries(clubs ?? {})) IMPORTED.set(id, c);
  baseCache.clear();
}
export const importedClub = (id: string): ImportedClub | undefined => IMPORTED.get(id);
/** Ursprünglicher Vereinsname (ohne Umbenennung aus einem Import) */
export const baseTeamName = (id: string): string => (LEAGUE_TEAMS.find(x => x.id === id) ?? CUSTOM.get(id) ?? tryGen(id))?.name ?? id;

/** Erzeugte Vereine je Spielklasse: id „de3-04“ = Deutschland, 3. Liga, Verein 4 */
const GEN_ID = /^([a-z]{2})([1-9])-(\d{2})$/;
const genCache = new Map<string, LeagueTeam>();

export const isTeam = (id: unknown): id is string => typeof id === 'string' && (LEAGUE_TEAMS.some(t => t.id === id) || CUSTOM.has(id) || (GEN_ID.test(id) && !!tryGen(id)));

function tryGen(id: string): LeagueTeam | null {
  const m = GEN_ID.exec(id);
  if (!m) return null;
  const c = COUNTRIES.find(x => x.id === m[1]), tier = Number(m[2]), i = Number(m[3]);
  if (!c || tier < 1 || tier > c.tiers.length || i < 1 || i > Math.max(c.tiers[tier - 1].size, c.tiers[tier - 1].legacy ?? 0)) return null;
  if (c.id === 'fr' && tier === 1) return null;
  let t = genCache.get(id);
  if (!t) { t = generateTeam(c, tier, i); genCache.set(id, t); }
  return t;
}

export const teamById = (id: string): LeagueTeam => {
  const t = LEAGUE_TEAMS.find(x => x.id === id) ?? CUSTOM.get(id) ?? tryGen(id);
  if (!t) throw new Error(`Unbekanntes Team ${id}`);
  const im = IMPORTED.get(id);
  if (!im) return t;
  return {
    ...t, ...(im.name ? { name: im.name } : {}), ...(im.short ? { short: im.short } : {}),
    ...(im.color !== undefined && KIT_COLORS[im.color] ? { kit: KIT_COLORS[im.color][0], color: KIT_COLORS[im.color][1] } : {}),
    ...(im.stadium ? { stadium: im.stadium } : {}), ...(im.city ? { city: im.city } : {}), ...(im.capacity ? { capacity: im.capacity } : {}),
  };
};

/** Vereine einer Spielklasse (Frankreich, 1. Liga: die bekannte 14er-Liga) */
export function tierTeamIds(country: CountryId, tier: number): string[] {
  if (country === 'fr' && tier === 1) return LEAGUE_TEAMS.map(t => t.id);
  const c = countryById(country);
  return Array.from({ length: c.tiers[tier - 1].size }, (_, i) => `${country}${tier}-${String(i + 1).padStart(2, '0')}`);
}

/** Staffeln einer Spielklasse (eine Staffel ohne Namen, wenn die Liga nicht geteilt ist) */
export function tierGroups(country: CountryId, tier: number): { name: string; teams: string[] }[] {
  const ids = tierTeamIds(country, tier), g = countryById(country).tiers[tier - 1]?.groups;
  if (!g?.length) return [{ name: '', teams: ids }];
  const n = Math.ceil(ids.length / g.length);
  return g.map((name, i) => ({ name, teams: ids.slice(i * n, (i + 1) * n) }));
}

/* ---------- Erzeugte Vereine ---------- */

const CITY: Record<string, { a: string[]; b: string[] }> = {
  de: { a: ['Sonn', 'Wald', 'Stein', 'Berg', 'Hohen', 'Linden', 'Eich', 'Rosen', 'Falken', 'Mühl', 'Kirch', 'Neu', 'Alt', 'Grün', 'Weiden', 'Buchen', 'Hasel', 'Tann'],
        b: ['dorf', 'feld', 'hausen', 'burg', 'au', 'bach', 'heim', 'berg', 'stedt', 'brück', 'tal', 'hagen'] },
  fr: { a: ['Saint-Clair', 'Belle', 'Mont', 'Val', 'Roche', 'Clair', 'Beau', 'Grand', 'Ville', 'Pont', 'Châtel', 'Fontaine', 'Mira', 'Lou', 'Sauve', 'Bois'],
        b: ['-sur-Lot', 'fort', 'mont', 'ville', 'lieu', '-les-Pins', 'bourg', 'vallon', 'sac', '-la-Rivière', 'champ', 'roc'] },
  en: { a: ['Ash', 'Brook', 'Kings', 'Mill', 'Stone', 'Thorn', 'Wick', 'Elm', 'Fair', 'Hollow', 'Red', 'Raven', 'North', 'Oak', 'Chester', 'Long'],
        b: ['ford', 'ton', 'bury', 'field', 'wood', 'ham', 'bridge', 'dale', 'mouth', 'ley', 'worth', 'stead'] },
};
const CLUB: Record<string, ((c: string) => string)[]> = {
  de: [c => `RC ${c}`, c => `SC ${c}`, c => `RG ${c}`, c => `TSV ${c}`, c => `Rugby ${c}`, c => `${c} Wölfe`, c => `${c} Adler`],
  fr: [c => `Stade ${c}`, c => `RC ${c}`, c => `US ${c}`, c => `AS ${c}`, c => `Racing ${c}`, c => `Olympique ${c}`, c => `${c} XV`],
  en: [c => `${c} RFC`, c => `${c} Wanderers`, c => `${c} Rovers`, c => `${c} Lions`, c => `${c} Knights`, c => `${c} Falcons`, c => `${c} Harriers`],
};
/** Vereinsfarben (Name, Farbe) für erzeugte Vereine */
export const KIT_COLORS: [string, string][] = [
  ['Rot', '#c0392b'], ['Blau', '#2c6fb7'], ['Gold', '#d4a017'], ['Marine', '#1b2f5c'], ['Türkis', '#16a085'], ['Grau', '#6c7a89'], ['Lila', '#7d3c98'],
  ['Grün', '#27ae60'], ['Himmelblau', '#5dade2'], ['Braun', '#8e5a2b'], ['Tannengrün', '#145a32'], ['Orange', '#e67e22'], ['Bordeaux', '#7b1e3a'], ['Pink', '#c2185b'], ['Schwarz', '#22262b'],
];

function generateTeam(c: Country, tier: number, i: number): LeagueTeam {
  const t = c.tiers[tier - 1], seed = `${c.id}${tier}-${i}`;
  // Städtenamen innerhalb eines Landes eindeutig: Index fortlaufend über alle Ligen des Landes
  // Plätze, die es früher schon gab, behalten ihren Index; neue Plätze kommen hinter alle alten
  const old = (x: Tier) => x.legacy ?? x.size, extra = (x: Tier) => Math.max(0, x.size - old(x));
  const offset = i <= old(t) ? c.tiers.slice(0, tier - 1).reduce((a, x) => a + old(x), 0) + i - 1
    : c.tiers.reduce((a, x) => a + old(x), 0) + c.tiers.slice(0, tier - 1).reduce((a, x) => a + extra(x), 0) + i - old(t) - 1;
  const cs = CITY[c.id] ?? CITIES[c.id];
  const city = cs.a[(offset * 7) % cs.a.length] + cs.b[(offset * 5 + Math.floor(offset / cs.a.length)) % cs.b.length];
  const h = hashOf(seed);
  const clubs = CLUB[c.id] ?? CLUBS[c.id];
  const name = clubs[h % clubs.length](city);
  const [kit, color] = KIT_COLORS[(offset * 4 + tier) % KIT_COLORS.length];
  // Stärke um die Spielklasse verteilt: −5 bis +5 um den Mittelwert, der Erste stärker als der Letzte
  const spread = Math.round(5 - (10 * (Math.min(i, t.size) - 1)) / Math.max(1, t.size - 1)) + ((h >>> 3) % 3) - 1;
  const capacity = Math.max(300, Math.round((t.capacity * (0.6 + ((h >>> 6) % 9) / 10)) / 100) * 100);
  const short = city.replace(/[^A-Za-zÄÖÜäöüÉéÈèÂâÎîÔôÛû]/g, '').slice(0, 3).toUpperCase();
  return {
    id: `${c.id}${tier}-${String(i).padStart(2, '0')}`, name, short, city,
    stadium: c.id === 'fr' ? `Stade de ${city}` : c.id === 'de' ? `Sportpark ${city}` : c.id === 'ar' ? `Estadio ${city}` : c.id === 'it' ? `Stadio di ${city}` : `${city} Park`,
    capacity, level: t.base + spread, color, kit, names: c.id,
  };
}


const FIRST: Record<'de' | 'fr' | 'en', string[]> = {
  de: ['Jonas', 'Lukas', 'Felix', 'Tim', 'Moritz', 'Paul', 'Max', 'Leon', 'Jan', 'Nico', 'Tobias', 'Fabian', 'Niklas', 'Simon', 'David', 'Florian', 'Erik', 'Lars', 'Malte', 'Hannes'],
  fr: ['Antoine', 'Louis', 'Hugo', 'Mathieu', 'Romain', 'Julien', 'Baptiste', 'Théo', 'Maxime', 'Clément', 'Pierre', 'Yann', 'Gaël', 'Bastien', 'Rémi', 'Thibault', 'Lucas', 'Arthur', 'Killian', 'Damien'],
  en: ['Callum', 'Rhys', 'Owen', 'Liam', 'Sean', 'Jack', 'Finn', 'Ewan', 'Connor', 'Harry', 'Josh', 'Aled', 'Rory', 'Tom', 'Jamie', 'Kieran', 'Gareth', 'Ross', 'Niall', 'Scott'],
};
const LAST: Record<'de' | 'fr' | 'en', string[]> = {
  de: ['Albrecht', 'Brenner', 'Dietrich', 'Engel', 'Falk', 'Graf', 'Haas', 'Jäger', 'Kern', 'Lindner', 'Marx', 'Nowak', 'Ott', 'Pohl', 'Reuter', 'Sauer', 'Thiel', 'Ulrich', 'Voigt', 'Wendt', 'Ziegler', 'Arnold', 'Berger', 'Frey', 'Götz', 'Horn', 'Kraft', 'Lenz', 'Maier', 'Petersen', 'Roth', 'Seifert', 'Stein', 'Unger', 'Vogt', 'Winkler', 'Böhm', 'Kuhn', 'Brand', 'Scholz'],
  fr: ['Bernard', 'Lacroix', 'Mercier', 'Rousseau', 'Faure', 'Blanc', 'Guerin', 'Chevalier', 'Gauthier', 'Perrot', 'Roux', 'Lemoine', 'Marchand', 'Dumas', 'Barbier', 'Leclerc', 'Fabre', 'Vidal', 'Picard', 'Renaud', 'Arnaud', 'Brun', 'Caron', 'Durand', 'Etienne', 'Fournier', 'Gaillard', 'Hamon', 'Joly', 'Laurent', 'Masson', 'Noël', 'Olivier', 'Poirier', 'Rey', 'Sanchez', 'Tessier', 'Vasseur', 'Bouvier', 'Collet'],
  en: ['Evans', 'Davies', 'Price', 'Hughes', 'Morgan', 'Fraser', 'Campbell', 'Stewart', 'McLeod', 'Murray', 'Gallagher', 'Brennan', 'Doherty', 'Kavanagh', 'Lynch', 'Parry', 'Rees', 'Powell', 'Lloyd', 'Turner', 'Barrett', 'Carter', 'Dalton', 'Ellis', 'Fletcher', 'Grant', 'Harper', 'Irvine', 'Jenkins', 'Kerr', 'Logan', 'Mason', 'Nash', 'Owens', 'Pritchard', 'Quinn', 'Reid', 'Shaw', 'Tait', 'Walker'],
};
const ISLANDS = ['Tuilagi', 'Vainikolo', 'Fifita', 'Taufa', 'Naholo', 'Ravai', 'Leota', 'Moala', 'Tupou', 'Kolisi', 'Nkosi', 'Van Wyk', 'Etzebeth', 'Du Plessis', 'Pretorius', 'Sanchez', 'Bosch', 'Sopoaga', 'Matera', 'Nakarawa'];

/**
 * Kaderplan nach Stammposition: 15 Starter (Nr. 1 bis 15), 8 Bankspieler (5-3-Aufteilung wie üblich) und 17 Ergänzungsspieler.
 * Qualität: Starter am besten, Bank etwas schwächer, Ergänzungsspieler (oft junge Talente) noch etwas schwächer.
 */
const PLAN: [number, number][] = [
  ...Array.from({ length: 15 }, (_, i) => [i + 1, 1] as [number, number]),
  [2, 0], [1, 0], [3, 0], [4, 0], [7, 0], [9, 0], [10, 0], [13, 0],
  [1, -3], [3, -3], [2, -4], [4, -3], [5, -3], [6, -2], [8, -3], [7, -4], [9, -4], [10, -4], [12, -2], [11, -3], [14, -3], [15, -3], [13, -4], [12, -5], [5, -5],
];

/** Wirkung der Vereinsstärke auf die Bewertungen */
export const LEVEL_SCALE = 0.35;

const hashOf = (s: string): number => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/** Nationalität der Inselnamen in alten Kadern (Reihenfolge wie ISLANDS) */
const ISLAND_NAT: NatId[] = ['ws', 'to', 'to', 'to', 'fj', 'fj', 'ws', 'to', 'to', 'za', 'za', 'za', 'za', 'za', 'za', 'ar', 'ar', 'ws', 'ar', 'fj'];
const OLD_POOLS = new Set<NamePool>(['de', 'fr', 'en', 'mix']);
const FOREIGN_SUM = FOREIGN.reduce((a, [, w]) => a + w, 0);

function namesOf(n: NatId): { first: string[]; last: string[] } {
  return n === 'de' || n === 'fr' || n === 'en' ? { first: FIRST[n], last: LAST[n] } : NAMES[n];
}

/** Name und Nationalität eines Spielers. Frankreich, Deutschland, England: wie bisher (Spielstände bleiben gleich). */
/**
 * Name und Nationalität eines Spielers. name = voll ausgeschriebener Vorname und Nachname (Anzeige),
 * key = alte Kurzform „V. Nachname“: Alle Werte, Alter und Eigenschaften hängen weiter an key, damit Spielstände gleich bleiben.
 */
function playerName(t: LeagueTeam, i: number, used: Set<string>): { name: string; key: string; nat: NatId } {
  for (let k = 0; k < 50; k++) {
    const h = hashOf(`${t.id}:${i}:${k}`);
    if (OLD_POOLS.has(t.names)) {
      let pool: 'de' | 'fr' | 'en' = t.names === 'mix' ? (['de', 'fr', 'en'] as const)[h % 3] : t.names as 'de' | 'fr' | 'en';
      // Ein paar Spieler aus Südafrika oder von den Pazifikinseln in jedem Kader
      const island = h % 9 === 0;
      if (t.names !== 'mix' && h % 5 === 0) pool = (['de', 'fr', 'en'] as const)[(h >>> 3) % 3];
      const first = FIRST[pool][(h >>> 5) % FIRST[pool].length];
      const li = (h >>> 9) % (island ? ISLANDS.length : LAST[pool].length);
      const last = island ? ISLANDS[li] : LAST[pool][li];
      const key = `${first[0]}. ${last}`;
      if (!used.has(key)) { used.add(key); return { name: `${first} ${last}`, key, nat: island ? ISLAND_NAT[li] : pool }; }
      continue;
    }
    // Neue Nationen: vier von fünf Spielern aus dem Land, die übrigen Legionäre (oft Pazifikinseln, Südafrika, Argentinien)
    let nat = t.names as NatId;
    if (h % 5 === 0) {
      let w = (h >>> 3) % FOREIGN_SUM;
      for (const [n, x] of FOREIGN) { if (w < x) { nat = n; break; } w -= x; }
    }
    const pool = namesOf(nat);
    const first = pool.first[(h >>> 5) % pool.first.length], last = pool.last[(h >>> 11) % pool.last.length];
    const key = `${first[0]}. ${last}`;
    if (!used.has(key)) { used.add(key); return { name: `${first} ${last}`, key, nat }; }
  }
  return { name: `Spieler ${i + 1}`, key: `Spieler ${i + 1}`, nat: (OLD_POOLS.has(t.names) ? 'de' : t.names) as NatId };
}

const POSITIVE: TraitId[] = (Object.keys(TRAITS) as TraitId[]).filter(t => !TRAITS[t].weak && t !== 'leader');
const NEGATIVE: TraitId[] = (Object.keys(TRAITS) as TraitId[]).filter(t => TRAITS[t].weak);

/**
 * Einen Spieler erzeugen (immer gleich für gleiche Angaben): Grundwerte der Position, Maße, Streuung,
 * Stärke über shift (Bewertungspunkte), Eigenschaften aus dem Namen.
 */
/**
 * Anteil eines Spielers an einer Stärkeänderung je Wert: Positionsgewicht (etwas abgeflacht) mal persönliches Profil 0,45–1,55.
 * So hat nicht jeder starke Stürmer Kraft und Tackle 99, sondern eigene Stärken und Schwächen.
 */
export function playerShare(natural: number, name: string): Record<string, number> {
  const pos = shiftShare(natural), out: Record<string, number> = {};
  for (const k of Object.keys(pos)) out[k] = (1 + 0.3 * (pos[k] - 1)) * (0.45 + (hashOf(name + ':prof:' + k) % 111) / 100);
  const m = Object.values(out).reduce((a, b) => a + b, 0) / Object.keys(out).length;
  for (const k of Object.keys(out)) out[k] /= m;
  return out;
}

/** Weiche Obergrenze: über 76 wird es immer schwerer, 99 erreicht kaum jemand */
export const softTop = (v: number): number => (v <= 76 ? v : 76 + 23 * (1 - Math.exp(-(v - 76) / 18)));

const BASE_MID = 58, BASE_SPREAD = 0.75;

export function makePlayer(o: { id: string; team: TeamId; name: string; nat: string; natural: number; shift: number; age: number; leader?: boolean; salt?: string; /** Grundlage für Werte und Zufall (fehlt: name) */ seed?: string }): SquadPlayer {
  const { natural } = o, name = o.seed ?? o.name;
  const [spd, str, tck, pas, kck, sst, bsi, fng] = POSITION_BASE[natural];
  const ph = physique(natural, name);
  const raw = ratingsFrom(name, { spd, str, tck, pas, kck, sst, bsi, fng, tec: ph.tec, ...mentalBase(natural) });
  // Grundprofil der Position etwas abmildern: Spezialwerte nicht schon von Haus aus nahe 90, schwache Werte nicht bei 30
  const base = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, k === 'spd' ? v : Math.round(BASE_MID + (v - BASE_MID) * BASE_SPREAD)])) as Ratings;
  // Stärke wächst vor allem in den Werten, auf die es auf der Position ankommt
  // Jeder Spieler hat sein eigenes Profil: Der eine Prop ist ein Brecher im Scrum, der andere ein mobiler Tackler
  const share = playerShare(natural, name);
  const spread = 2 + Math.min(6, Math.abs(o.shift) / 4);
  // Tempo ist Körperbau: auch ein Weltklasse-Lock wird nur wenig schneller als ein durchschnittlicher
  const cap = (k: string, v: number, b: number) => (k === 'spd' ? Math.min(v, b + 8, 99) : softTop(v));
  const rt = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Math.max(1, Math.round(cap(k, v + o.shift * (share[k] ?? 1) + jitter(name, 'lv' + k, spread), v)))])) as Ratings;
  const h = hashOf(name + (o.salt ?? ''));
  const traits: TraitId[] = [];
  // Nur Fähigkeiten, die zu Position und Werten passen (kein Box-Kick-Spezialist in der Zweiten Reihe)
  const who = { natural, rt, ht: ph.ht, name };
  const pos = POSITIVE.filter(t => traitFits(t, who)), neg = NEGATIVE.filter(t => traitFits(t, who));
  if (o.leader) traits.push('leader');
  if (h % 4 === 0) traits.push(pos[(h >>> 4) % pos.length]);
  else if (h % 7 === 0) traits.push(neg[(h >>> 4) % neg.length]);
  // Manche haben eine Stärke und eine Schwäche (nie widersprüchlich)
  if (h % 4 === 0 && (h >>> 12) % 4 === 0) traits.push(neg[(h >>> 14) % neg.length]);
  return {
    id: o.id, team: o.team, name: o.name, natural, form: Math.max(1, Math.min(100, 50 + jitter(name, 'form', 25))),
    ht: ph.ht, wt: ph.wt, ...fromRatings(rt), traits: fitTraits(traits, who), age: o.age, nat: o.nat,
  };
}

/**
 * Kader aus einem Import: Name, Position, Alter, Nation und Stärke (Durchschnitt der Bewertungen) wie in der Datei,
 * Größe, Gewicht und Einzelwerte passend zur Position. Fehlen Spieler (weniger als 30), füllt der Verein mit eigenen auf.
 */
/** Alter, wenn die Datei keins angibt: zufällig, aber fest je Spieler (18–35, meist Mitte 20; Ergänzungsspieler jünger) */
export function guessAge(key: string, index: number): number {
  const h = hashOf(key + ':age');
  const a = 19 + (h % 9) + ((h >>> 8) % 9);
  return Math.max(18, Math.min(35, index >= 30 ? a - 3 : index >= 23 ? a - 1 : a));
}

function importedSquad(id: string, side: TeamId, im: ImportedClub): Squad {
  const t = teamById(id), lv = Math.round(t.level * LEVEL_SCALE);
  const players: SquadPlayer[] = im.players.slice(0, 45).map((x, i) => {
    const age = x.age ?? guessAge(x.name + t.id, i), nat = x.nat ?? (t.names === 'mix' ? 'fr' : t.names);
    const base = makePlayer({ id: `${side}-${i + 1}`, team: side, name: x.name, nat, natural: x.pos, shift: 0, age, salt: t.id });
    if (x.rt) {
      // Im Editor festgelegt: genau diese Werte
      const rt = { ...x.rt }, ht = x.ht ?? base.ht;
      const p: SquadPlayer = { ...base, ht, wt: x.wt ?? base.wt, ...(x.hand ? { hand: x.hand } : {}), ...(x.foot ? { foot: x.foot } : {}), ...fromRatings(rt), traits: fitTraits(base.traits, { natural: x.pos, rt, ht, name: x.name }) };
      return { ...p, salary: salaryOf(p, age, i < SQUAD_SIZE), ...(x.pot ? { pot: x.pot } : {}), ...(x.alt?.length ? { alt: x.alt } : {}) };
    }
    let shift = x.rating ? x.rating - overall(base) : lv + (i < 23 ? 1 : -3), p = base;
    // Einzelwerte stoßen an 1 bzw. 99: nachjustieren, bis der Schnitt passt
    for (let k = 0; k < 8 && shift; k++) {
      p = makePlayer({ id: `${side}-${i + 1}`, team: side, name: x.name, nat, natural: x.pos, shift, age, salt: t.id });
      const miss = x.rating ? x.rating - overall(p) : 0;
      if (!miss) break;
      shift += miss;
    }
    return { ...p, salary: salaryOf(p, age, i < SQUAD_SIZE), ...(x.pot ? { pot: x.pot } : {}), ...(x.alt?.length ? { alt: x.alt } : {}) };
  });
  const used = new Set(players.map(p => p.name));
  for (let i = players.length; i < 30; i++) {
    const [natural, q] = PLAN[i];
    const { name, key, nat } = playerName(t, i, used);
    const age = 20 + (hashOf(key) % 10);
    const p = makePlayer({ id: `${side}-${i + 1}`, team: side, name, seed: key, nat, natural, shift: lv + q, age, salt: t.id });
    players.push({ ...p, salary: salaryOf(p, age, i < SQUAD_SIZE) });
  }
  return { team: side, name: t.name, players };
}

/** Zufälliger Name einer Nation (für vereinslose Spieler und Jugendliche) */
export function nationName(nat: NatId, seed: string): string {
  const h = hashOf(seed), pool = namesOf(nat);
  return `${pool.first[(h >>> 5) % pool.first.length]} ${pool.last[(h >>> 11) % pool.last.length]}`;
}

/** Wechsel zwischen Vereinen: je Verein abgegebene Kaderplätze (Index im Grundkader) und Neuzugänge */
export interface SquadMoves { out: Record<string, number[]>; add: Record<string, SquadPlayer[]> }
let MOVES: SquadMoves = { out: {}, add: {} };
let MOVE_VER = 0;
/** Wechsel bekannt machen (Spielstand geladen, Transfer erfolgt); Kader aller Vereine richten sich danach */
export function setSquadMoves(m: SquadMoves): void {
  const key = JSON.stringify(m);
  if (key === JSON.stringify(MOVES)) return;
  MOVES = JSON.parse(key) as SquadMoves; MOVE_VER++;
}
export const moveVersion = (): number => MOVE_VER;

/** 40er-Kader eines Ligateams mit allen Wechseln; side: Seite im Match ('g' für den Gegner des Managers). */
export function leagueSquad(id: string, side: TeamId = 'g'): Squad {
  const sq = baseSquad(id, side);
  const out = MOVES.out[id], add = MOVES.add[id];
  if (!out?.length && !add?.length) return sq;
  // Abgänge nur, solange mindestens 30 Spieler bleiben
  const gone = new Set((out ?? []).slice(0, Math.max(0, sq.players.length - 30)));
  const players = sq.players.filter((_, i) => !gone.has(i));
  (add ?? []).forEach((p, k) => players.push({ ...p, id: `${side}-m${k + 1}`, team: side }));
  return { ...sq, players };
}

const baseCache = new Map<string, Squad>();
/** Grundkader eines Vereins ohne Wechsel (immer gleich, zwischengespeichert) */
export function baseSquad(id: string, side: TeamId = 'g'): Squad {
  const k = `${id}:${side}`;
  let q = baseCache.get(k);
  if (!q) {
    q = makeBaseSquad(id, side);
    if (baseCache.size > 400) baseCache.clear();
    baseCache.set(k, q);
  }
  return { ...q, players: q.players.map(p => ({ ...p, traits: [...(p.traits ?? [])] })) };
}

function makeBaseSquad(id: string, side: TeamId): Squad {
  const im = IMPORTED.get(id);
  if (im?.players.length) return importedSquad(id, side, im);
  if (id === USER_TEAM && side === 'h') return SAMPLE_SQUADS.h;
  const t = teamById(id), used = new Set<string>();
  let leaders = 0;
  const players: SquadPlayer[] = PLAN.slice(0, BASE_SQUAD).map(([natural, q], i) => {
    const { name, key, nat } = playerName(t, i, used);
    const h = hashOf(key + t.id);
    const leader = (natural === 8 || natural === 10 || natural === 2 || natural === 12) && i < STARTERS && leaders < 2 && h % 3 === 0;
    if (leader) leaders++;
    const age = q < -2 ? 19 + (h % 6) : 22 + (h % 13);
    const p = makePlayer({ id: `${side}-${i + 1}`, team: side, name, seed: key, nat, natural, shift: Math.round(t.level * LEVEL_SCALE) + q, age, leader, salt: t.id });
    return { ...p, salary: salaryOf(p, age, i < SQUAD_SIZE) };
  });
  return { team: side, name: t.name, players };
}

/**
 * Beste Aufstellung: je Position der stärkste verfügbare Spieler mit passender Stammposition (sonst der beste Ersatz),
 * dazu eine Bank mit 2 Pfeilern, Hakler, Lock, Flanker, Gedrängehalb, Verbinder und einem Dreiviertel.
 * out: nicht verfügbare Spieler (verletzt).
 */
export function autoLineup(squad: Squad, out: ReadonlySet<string> = new Set(), score: (p: SquadPlayer) => number = overall): Lineup {
  return fillLineup(squad, [], out, score);
}

/** Positionen der Bankplätze (Spieltagskader 16 bis 23) */
const BENCH_POS = [1, 2, 3, 4, 7, 9, 10, 13];

/**
 * Aufstellung reparieren statt neu bauen: Wer noch im Kader und einsatzfähig ist, bleibt auf seinem Platz.
 * Nur Lücken (abgegebene, verletzte, gesperrte Spieler) füllt der beste freie Spieler für diese Position.
 */
export function repairLineup(squad: Squad, lineup: readonly unknown[] | null | undefined, out: ReadonlySet<string> = new Set(), score: (p: SquadPlayer) => number = overall): Lineup {
  return fillLineup(squad, Array.isArray(lineup) ? lineup : [], out, score);
}

function fillLineup(squad: Squad, keep: readonly unknown[], out: ReadonlySet<string>, score: (p: SquadPlayer) => number): Lineup {
  const ids = new Set(squad.players.map(p => p.id));
  const free = squad.players.filter(p => !out.has(p.id));
  const taken = new Set<string>();
  const all: (string | null)[] = Array.from({ length: SQUAD_SIZE }, (_, i) => {
    const id = keep[i];
    if (typeof id !== 'string' || !ids.has(id) || out.has(id) || taken.has(id)) return null;
    taken.add(id);
    return id;
  });
  const near: Record<number, number[]> = { 1: [3], 3: [1], 2: [1, 3], 4: [5, 6], 5: [4, 6], 6: [7, 8, 4], 7: [6, 8], 8: [6, 7], 9: [10], 10: [12, 15, 9], 11: [14, 15], 12: [13, 10], 13: [12, 11, 14], 14: [11, 15], 15: [14, 11, 10] };
  const pick = (pos: number): string | null => {
    const best = (xs: SquadPlayer[]) => xs.sort((a, b) => score(b) - score(a))[0];
    const open = () => free.filter(p => !taken.has(p.id));
    // Startelf: Stammposition, dann Nebenposition, dann die Nachbarn; Bank: nach Stammposition
    const p = best(open().filter(x => x.natural === pos))
      ?? best(open().filter(x => posFit(x, pos) === 'natural'))
      ?? best(open().filter(x => posFit(x, pos) === 'alt'))
      ?? best(open().filter(x => near[pos].includes(x.natural))) ?? best(open());
    if (!p) return null;
    taken.add(p.id);
    return p.id;
  };
  for (let i = 0; i < SQUAD_SIZE; i++) if (!all[i]) all[i] = pick(i < STARTERS ? i + 1 : BENCH_POS[i - STARTERS]);
  // Fehlt jemand (zu wenige Gesunde), bleibt die Lücke mit einem beliebigen Spieler gefüllt
  for (let i = 0; i < all.length; i++) if (!all[i]) { const p = squad.players.find(x => !taken.has(x.id)); if (p) { taken.add(p.id); all[i] = p.id; } }
  return all as Lineup;
}

/** Matchteam eines Ligagegners mit seiner besten Aufstellung */
export const leagueTeamInfo = (id: string, side: TeamId = 'g'): TeamInfo => {
  const sq = leagueSquad(id, side);
  return lineupToTeam(sq, autoLineup(sq));
};

/** Mannschaftsstärke: Durchschnitt der besten 15, getrennt nach Sturm und Hintermannschaft, dazu die Tiefe (Bank) */
export interface Strength { overall: number; forwards: number; backs: number; bench: number }

export function squadStrength(squad: Squad, out: ReadonlySet<string> = new Set(), ratingsOf: (p: SquadPlayer) => number = overall): Strength {
  const l = autoLineup(squad, out, ratingsOf), by = new Map(squad.players.map(p => [p.id, p]));
  // Startelf mit Malus für Neben- und fremde Positionen (etwa 3 bzw. 9 Punkte Gesamtstärke)
  const at = (id: string, slot: number) => { const p = by.get(id)!, f = slotFit(p, slot); return ratingsOf(p) - (f === 'alt' ? 3 : f === 'off' ? 9 : 0); };
  const avg = (ids: string[], from: number) => Math.round(ids.reduce((a, id, i) => a + at(id, from + i), 0) / Math.max(1, ids.length));
  return { overall: avg(l.slice(0, STARTERS), 0), forwards: avg(l.slice(0, 8), 0), backs: avg(l.slice(8, STARTERS), 8), bench: avg(l.slice(STARTERS), STARTERS) };
}

/** Positionsname eines Kaderspielers */
export const posName = (p: SquadPlayer): string => POSITIONS[p.natural - 1];
