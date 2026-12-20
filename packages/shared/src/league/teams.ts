/**
 * Erfundene Liga mit 14 Vereinen (Größe wie die französische Top 14). Kader mit 40 Spielern werden
 * aus dem Vereinsnamen erzeugt: gleiche Liga ergibt immer dieselben Spieler.
 */
import { POSITIONS, POSITION_BASE, fromRatings, jitter, physique, mentalBase, ratingsFrom, type Ratings, type TeamId, type TeamInfo } from '../players.ts';
import { MAX_SQUAD, SAMPLE_SQUADS, STARTERS, SQUAD_SIZE, lineupToTeam, overall, salaryOf, type Lineup, type Squad, type SquadPlayer } from '../squad.ts';
import { TRAITS, type TraitId } from '../traits.ts';
import { COUNTRIES, countryById, type Country, type CountryId } from './world.ts';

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

type NamePool = 'de' | 'fr' | 'en' | 'mix';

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
export function registerTeam(t: LeagueTeam): void { CUSTOM.set(t.id, t); }

/** Erzeugte Vereine je Spielklasse: id „de3-04“ = Deutschland, 3. Liga, Verein 4 */
const GEN_ID = /^(fr|de|en)([1-9])-(\d{2})$/;
const genCache = new Map<string, LeagueTeam>();

export const isTeam = (id: unknown): id is string => typeof id === 'string' && (LEAGUE_TEAMS.some(t => t.id === id) || CUSTOM.has(id) || (GEN_ID.test(id) && !!tryGen(id)));

function tryGen(id: string): LeagueTeam | null {
  const m = GEN_ID.exec(id);
  if (!m) return null;
  const c = COUNTRIES.find(x => x.id === m[1]), tier = Number(m[2]), i = Number(m[3]);
  if (!c || tier < 1 || tier > c.tiers.length || i < 1 || i > c.tiers[tier - 1].size) return null;
  if (c.id === 'fr' && tier === 1) return null;
  let t = genCache.get(id);
  if (!t) { t = generateTeam(c, tier, i); genCache.set(id, t); }
  return t;
}

export const teamById = (id: string): LeagueTeam => {
  const t = LEAGUE_TEAMS.find(x => x.id === id) ?? CUSTOM.get(id) ?? tryGen(id);
  if (!t) throw new Error(`Unbekanntes Team ${id}`);
  return t;
};

/** Vereine einer Spielklasse (Frankreich, 1. Liga: die bekannte 14er-Liga) */
export function tierTeamIds(country: CountryId, tier: number): string[] {
  if (country === 'fr' && tier === 1) return LEAGUE_TEAMS.map(t => t.id);
  const c = countryById(country);
  return Array.from({ length: c.tiers[tier - 1].size }, (_, i) => `${country}${tier}-${String(i + 1).padStart(2, '0')}`);
}

/* ---------- Erzeugte Vereine ---------- */

const CITY: Record<CountryId, { a: string[]; b: string[] }> = {
  de: { a: ['Sonn', 'Wald', 'Stein', 'Berg', 'Hohen', 'Linden', 'Eich', 'Rosen', 'Falken', 'Mühl', 'Kirch', 'Neu', 'Alt', 'Grün', 'Weiden', 'Buchen', 'Hasel', 'Tann'],
        b: ['dorf', 'feld', 'hausen', 'burg', 'au', 'bach', 'heim', 'berg', 'stedt', 'brück', 'tal', 'hagen'] },
  fr: { a: ['Saint-Clair', 'Belle', 'Mont', 'Val', 'Roche', 'Clair', 'Beau', 'Grand', 'Ville', 'Pont', 'Châtel', 'Fontaine', 'Mira', 'Lou', 'Sauve', 'Bois'],
        b: ['-sur-Lot', 'fort', 'mont', 'ville', 'lieu', '-les-Pins', 'bourg', 'vallon', 'sac', '-la-Rivière', 'champ', 'roc'] },
  en: { a: ['Ash', 'Brook', 'Kings', 'Mill', 'Stone', 'Thorn', 'Wick', 'Elm', 'Fair', 'Hollow', 'Red', 'Raven', 'North', 'Oak', 'Chester', 'Long'],
        b: ['ford', 'ton', 'bury', 'field', 'wood', 'ham', 'bridge', 'dale', 'mouth', 'ley', 'worth', 'stead'] },
};
const CLUB: Record<CountryId, ((c: string) => string)[]> = {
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
  const offset = c.tiers.slice(0, tier - 1).reduce((a, x) => a + x.size, 0) + i - 1;
  const cs = CITY[c.id];
  const city = cs.a[(offset * 7) % cs.a.length] + cs.b[(offset * 5 + Math.floor(offset / cs.a.length)) % cs.b.length];
  const h = hashOf(seed);
  const name = CLUB[c.id][h % CLUB[c.id].length](city);
  const [kit, color] = KIT_COLORS[(offset * 4 + tier) % KIT_COLORS.length];
  // Stärke um die Spielklasse verteilt: −5 bis +5 um den Mittelwert, der Erste stärker als der Letzte
  const spread = Math.round(5 - (10 * (i - 1)) / Math.max(1, t.size - 1)) + ((h >>> 3) % 3) - 1;
  const capacity = Math.max(300, Math.round((t.capacity * (0.6 + ((h >>> 6) % 9) / 10)) / 100) * 100);
  const short = city.replace(/[^A-Za-zÄÖÜäöüÉéÈèÂâÎîÔôÛû]/g, '').slice(0, 3).toUpperCase();
  return {
    id: `${c.id}${tier}-${String(i).padStart(2, '0')}`, name, short, city,
    stadium: c.id === 'fr' ? `Stade de ${city}` : c.id === 'en' ? `${city} Park` : `Sportpark ${city}`,
    capacity, level: t.base + spread, color, kit, names: c.id,
  };
}


const FIRST: Record<Exclude<NamePool, 'mix'>, string[]> = {
  de: ['Jonas', 'Lukas', 'Felix', 'Tim', 'Moritz', 'Paul', 'Max', 'Leon', 'Jan', 'Nico', 'Tobias', 'Fabian', 'Niklas', 'Simon', 'David', 'Florian', 'Erik', 'Lars', 'Malte', 'Hannes'],
  fr: ['Antoine', 'Louis', 'Hugo', 'Mathieu', 'Romain', 'Julien', 'Baptiste', 'Théo', 'Maxime', 'Clément', 'Pierre', 'Yann', 'Gaël', 'Bastien', 'Rémi', 'Thibault', 'Lucas', 'Arthur', 'Killian', 'Damien'],
  en: ['Callum', 'Rhys', 'Owen', 'Liam', 'Sean', 'Jack', 'Finn', 'Ewan', 'Connor', 'Harry', 'Josh', 'Aled', 'Rory', 'Tom', 'Jamie', 'Kieran', 'Gareth', 'Ross', 'Niall', 'Scott'],
};
const LAST: Record<Exclude<NamePool, 'mix'>, string[]> = {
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

function playerName(t: LeagueTeam, i: number, used: Set<string>): string {
  for (let k = 0; k < 50; k++) {
    const h = hashOf(`${t.id}:${i}:${k}`);
    let pool: Exclude<NamePool, 'mix'> = t.names === 'mix' ? (['de', 'fr', 'en'] as const)[h % 3] : t.names;
    // Ein paar Spieler aus Südafrika oder von den Pazifikinseln in jedem Kader
    const island = h % 9 === 0;
    if (t.names !== 'mix' && h % 5 === 0) pool = (['de', 'fr', 'en'] as const)[(h >>> 3) % 3];
    const first = FIRST[pool][(h >>> 5) % FIRST[pool].length];
    const last = island ? ISLANDS[(h >>> 9) % ISLANDS.length] : LAST[pool][(h >>> 9) % LAST[pool].length];
    const name = `${first[0]}. ${last}`;
    if (!used.has(name)) { used.add(name); return name; }
  }
  return `Spieler ${i + 1}`;
}

const POSITIVE: TraitId[] = (Object.keys(TRAITS) as TraitId[]).filter(t => !TRAITS[t].weak && t !== 'leader');
const NEGATIVE: TraitId[] = (Object.keys(TRAITS) as TraitId[]).filter(t => TRAITS[t].weak);

/** 40er-Kader eines Ligateams; side: Seite im Match ('g' für den Gegner des Managers). */
export function leagueSquad(id: string, side: TeamId = 'g'): Squad {
  if (id === USER_TEAM && side === 'h') return SAMPLE_SQUADS.h;
  const t = teamById(id), used = new Set<string>();
  let leaders = 0;
  const players: SquadPlayer[] = PLAN.slice(0, MAX_SQUAD).map(([natural, q], i) => {
    const name = playerName(t, i, used);
    const [spd, str, tck, pas, kck, sst, bsi, fng] = POSITION_BASE[natural];
    const ph = physique(natural, name);
    const base = ratingsFrom(name, { spd, str, tck, pas, kck, sst, bsi, fng, tec: ph.tec, ...mentalBase(natural) });
    // Stärkeunterschiede halb so groß wie die Angabe: Schon wenige Bewertungspunkte machen im Spiel viel aus
    const shift = Math.round(t.level * LEVEL_SCALE) + q;
    const rt = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Math.max(1, Math.min(99, Math.round(v + shift + jitter(name, 'lv' + k, 2))))])) as Ratings;
    const h = hashOf(name + t.id);
    const age = q < -2 ? 19 + (h % 6) : 22 + (h % 13);
    const traits: TraitId[] = [];
    if ((natural === 8 || natural === 10 || natural === 2 || natural === 12) && i < STARTERS && leaders < 2 && h % 3 === 0) { traits.push('leader'); leaders++; }
    if (h % 4 === 0) traits.push(POSITIVE[(h >>> 4) % POSITIVE.length]);
    else if (h % 7 === 0) traits.push(NEGATIVE[(h >>> 4) % NEGATIVE.length]);
    const p: SquadPlayer = {
      id: `${side}-${i + 1}`, team: side, name, natural, form: Math.max(1, Math.min(100, 50 + jitter(name, 'form', 25))),
      ht: ph.ht, wt: ph.wt, ...fromRatings(rt), traits, age,
    };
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
  const free = squad.players.filter(p => !out.has(p.id));
  const taken = new Set<string>();
  const near: Record<number, number[]> = { 1: [3], 3: [1], 2: [1, 3], 4: [5, 6], 5: [4, 6], 6: [7, 8, 4], 7: [6, 8], 8: [6, 7], 9: [10], 10: [12, 15, 9], 11: [14, 15], 12: [13, 10], 13: [12, 11, 14], 14: [11, 15], 15: [14, 11, 10] };
  const pick = (pos: number): string | null => {
    const cand = (ns: number[]) => free.filter(p => !taken.has(p.id) && ns.includes(p.natural)).sort((a, b) => score(b) - score(a))[0];
    const p = cand([pos]) ?? cand(near[pos]) ?? free.filter(x => !taken.has(x.id)).sort((a, b) => score(b) - score(a))[0];
    if (!p) return null;
    taken.add(p.id);
    return p.id;
  };
  const xv = Array.from({ length: STARTERS }, (_, i) => pick(i + 1));
  const bench = [1, 2, 3, 4, 7, 9, 10, 13].map(pick);
  const all = [...xv, ...bench];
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
  const avg = (ids: string[]) => Math.round(ids.reduce((a, id) => a + ratingsOf(by.get(id)!), 0) / Math.max(1, ids.length));
  return { overall: avg(l.slice(0, STARTERS)), forwards: avg(l.slice(0, 8)), backs: avg(l.slice(8, STARTERS)), bench: avg(l.slice(STARTERS)) };
}

/** Positionsname eines Kaderspielers */
export const posName = (p: SquadPlayer): string => POSITIONS[p.natural - 1];
