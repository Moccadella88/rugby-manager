import type { PlayerState, TeamId } from './players.ts';

/**
 * Besondere Fähigkeiten (Stärken) und Schwächen der Spieler. Jeder Spieler hat keine bis zwei davon.
 * Sie wirken als kleiner Bonus oder Malus auf bestimmte Würfelproben, auf die Müdigkeit oder auf die Moral des Teams.
 */
export type TraitId =
  | 'fighter' | 'leader' | 'boxkick' | 'goalkick' | 'jackal' | 'hands' | 'jumper' | 'power' | 'offload' | 'engine'
  | 'tackler' | 'sidestep' | 'tactician' | 'bigmatch' | 'scrummer' | 'iron' | 'pro' | 'teamplayer' | 'calm'
  | 'hothead' | 'nervous' | 'butter' | 'unfit' | 'armtackle' | 'selfish' | 'kickshy' | 'brittle' | 'lazy' | 'diva';

export interface TraitDef { label: string; weak: boolean; info: string }

export const TRAITS: Record<TraitId, TraitDef> = {
  fighter: { label: 'Kampfgeist', weak: false, info: 'Liegt sein Team zurück, +0,5 in jedem Kontakt (Tragen, Tackeln, Ruck).' },
  leader: { label: 'Führungsstärke', weak: false, info: 'Ein oder zwei Führungsspieler auf dem Feld: +0,25 Moral für das ganze Team. Ab drei gibt es Reibereien: −0,25.' },
  boxkick: { label: 'Box-Kick-Spezialist', weak: false, info: '+1 auf Box-Kicks.' },
  goalkick: { label: 'Nervenstarker Kicker', weak: false, info: '+1 auf Kicks aufs Tor (Erhöhung, Penalty, Drop-Goal).' },
  jackal: { label: 'Ballräuber', weak: false, info: '+1 beim Kampf um den Ball am Ruck, wenn er als Tackler über dem Ball steht.' },
  hands: { label: 'Sichere Hände', weak: false, info: '+0,5 beim Fangen hoher Bälle und im Luftkampf, +0,3 als Passempfänger.' },
  jumper: { label: 'Lineout-Springer', weak: false, info: '+0,5 als Fänger in der Lineout.' },
  power: { label: 'Abrissbirne', weak: false, info: '+0,5 beim Durchbrechen und beim Crash-Ball.' },
  offload: { label: 'Offload-Künstler', weak: false, info: '+0,75 auf Offloads.' },
  engine: { label: 'Dauerläufer', weak: false, info: 'Wird 30 % langsamer müde.' },
  tackler: { label: 'Tackle-Maschine', weak: false, info: '+0,5 beim Tackeln.' },
  sidestep: { label: 'Haken-Schläger', weak: false, info: '+0,75 beim Side-Step (Ausweichen im Lauf).' },
  tactician: { label: 'Kick-Taktiker', weak: false, info: '+0,5 auf taktische Kicks aus der Hand (Raumkicks, Grubber, Kicks ins Aus).' },
  bigmatch: { label: 'Big-Game-Spieler', weak: false, info: 'In den letzten 15 Minuten eines knappen Spiels +0,5 auf Pässe, Kicks und beim Tragen.' },
  scrummer: { label: 'Gedrängespezialist', weak: false, info: 'In der ersten Reihe +0,3 für das eigene Scrum (höchstens +0,6 für das Team).' },
  iron: { label: 'Eisenhart', weak: false, info: 'Verletzt sich 40 % seltener.' },
  pro: { label: 'Musterprofi', weak: false, info: 'Trainiert 15 % effektiver, seine Moral ist stabiler.' },
  teamplayer: { label: 'Teamplayer', weak: false, info: 'Nimmt Bankrollen und Rückschläge gelassener (negative Moral-Einflüsse halbiert), stärkt die Stimmung im Team.' },
  calm: { label: 'Ruhepol', weak: false, info: 'Ist bei Fouls am Ruck seltener der Schuldige, sieht seltener Karten.' },
  hothead: { label: 'Hitzkopf', weak: true, info: 'Ist bei Fouls am Ruck öfter der Schuldige und sieht bei hohen Tacklings eher eine Karte.' },
  nervous: { label: 'Nervenschwach', weak: true, info: 'In den letzten 15 Minuten eines knappen Spiels (höchstens 7 Punkte Abstand) −0,75 auf Kicks und Pässe.' },
  butter: { label: 'Unsichere Hände', weak: true, info: '−0,5 beim Fangen und als Passempfänger.' },
  unfit: { label: 'Konditionsschwach', weak: true, info: 'Wird 35 % schneller müde.' },
  armtackle: { label: 'Tackleschwäche', weak: true, info: '−0,5 beim Tackeln.' },
  selfish: { label: 'Egoist', weak: true, info: '−0,5 auf eigene Pässe und Offloads.' },
  kickshy: { label: 'Kickschwach', weak: true, info: '−0,5 auf Kicks aus der Hand und Box-Kicks.' },
  brittle: { label: 'Verletzungsanfällig', weak: true, info: 'Verletzt sich 50 % häufiger.' },
  lazy: { label: 'Trainingsfaul', weak: true, info: 'Trainiert 20 % weniger effektiv.' },
  diva: { label: 'Diva', weak: true, info: 'Reagiert auf Bankrollen und Kritik doppelt so empfindlich und bringt Unruhe ins Team.' },
};

export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

/** Stärken und Schwächen, die sich widersprechen und nie zusammen vorkommen */
export const TRAIT_CONFLICTS: [TraitId, TraitId][] = [
  ['goalkick', 'nervous'], ['bigmatch', 'nervous'], ['hands', 'butter'], ['engine', 'unfit'], ['tackler', 'armtackle'],
  ['leader', 'selfish'], ['leader', 'diva'], ['teamplayer', 'selfish'], ['teamplayer', 'diva'], ['offload', 'selfish'],
  ['iron', 'brittle'], ['pro', 'lazy'], ['calm', 'hothead'], ['kickshy', 'goalkick'], ['kickshy', 'boxkick'], ['kickshy', 'tactician'],
];
export const conflicts = (a: TraitId, b: TraitId): boolean => TRAIT_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/** Doppelte und widersprüchliche Eigenschaften entfernen (die zuerst genannte bleibt) */
export function cleanTraits(ts: readonly TraitId[] | undefined): TraitId[] {
  const out: TraitId[] = [];
  for (const t of ts ?? []) if (isTraitId(t) && !out.includes(t) && !out.some(o => conflicts(o, t))) out.push(t);
  return out;
}
const isTraitId = (t: unknown): t is TraitId => typeof t === 'string' && t in TRAITS;
export const isTrait = (t: unknown): t is TraitId => typeof t === 'string' && t in TRAITS;

/* ---------- Passt die Fähigkeit zu Position und Werten? ---------- */

/** Was zum Prüfen gebraucht wird: Stammposition (1–15), Bewertungen 1–100, Größe */
export interface TraitHolder { natural: number; rt?: Partial<Record<'spd' | 'str' | 'tck' | 'pas' | 'kck' | 'sst' | 'bsi' | 'fng' | 'tec', number>>; ht?: number; name?: string }

const FWD = (n: number) => n <= 8, BACK = (n: number) => n >= 9;
/**
 * Regeln je Fähigkeit: wer sie überhaupt im Spiel einsetzen kann (Position) und ob die Werte dazu passen.
 * Box-Kicks schlägt der Gedrängehalb (selten der Verbinder), Torkicks die Kicker der Hintermannschaft,
 * Lineout-Springer sind Zweite und Dritte Reihe, Gedrängespezialisten die Erste Reihe.
 * Stärken brauchen einen ordentlichen Wert im passenden Bereich, Schwächen keinen Spitzenwert.
 */
const FIT: Partial<Record<TraitId, (p: TraitHolder, r: (k: keyof NonNullable<TraitHolder['rt']>) => number) => boolean>> = {
  boxkick: (p, r) => (p.natural === 9 && r('kck') >= 40) || (p.natural === 10 && r('kck') >= 55),
  goalkick: (p, r) => [9, 10, 11, 12, 13, 14, 15].includes(p.natural) && r('kck') >= 55 && r('tec') >= 45,
  tactician: (p, r) => [9, 10, 12, 13, 15].includes(p.natural) && r('kck') >= 50,
  kickshy: (p, r) => BACK(p.natural) && r('kck') <= 70,
  jumper: (p) => [4, 5, 6, 7, 8].includes(p.natural) && (p.ht ?? 195) >= 188,
  scrummer: (p) => p.natural <= 3,
  jackal: (p, r) => [2, 6, 7, 8, 12, 13].includes(p.natural) && r('tck') >= 50,
  hands: (_p, r) => r('fng') >= 50,
  butter: (_p, r) => r('fng') <= 70,
  power: (p, r) => (FWD(p.natural) || [11, 12, 13, 14].includes(p.natural)) && r('str') >= 50,
  offload: (_p, r) => r('pas') >= 40,
  tackler: (_p, r) => r('tck') >= 50,
  armtackle: (_p, r) => r('tck') <= 70,
  sidestep: (p, r) => (BACK(p.natural) || p.natural === 7 || p.natural === 8) && r('sst') >= 50,
};

/** Passt die Fähigkeit zum Spieler? (Fähigkeiten ohne Regel passen immer) */
export function traitFits(t: TraitId, p: TraitHolder): boolean {
  const f = FIT[t];
  if (!f) return true;
  return f(p, k => p.rt?.[k] ?? 50);
}

const hashT = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/**
 * Fähigkeiten stimmig machen: unpassende werden durch eine passende derselben Art ersetzt (Stärke durch Stärke,
 * Schwäche durch Schwäche, fest je Spieler), widersprüchliche fallen weg.
 */
export function fitTraits(ts: readonly TraitId[] | undefined, p: TraitHolder): TraitId[] {
  const out: TraitId[] = [];
  for (const t of cleanTraits(ts)) {
    if (traitFits(t, p)) { if (!out.some(o => conflicts(o, t))) out.push(t); continue; }
    const pool = (Object.keys(TRAITS) as TraitId[]).filter(x => TRAITS[x].weak === TRAITS[t].weak && x !== 'leader' && x !== t && !out.includes(x) && !(ts ?? []).includes(x) && !out.some(o => conflicts(o, x)) && FIT[x] && traitFits(x, p));
    if (pool.length) out.push(pool[hashT(`${p.name ?? ''}#${t}`) % pool.length]);
  }
  return out;
}

/** Wo eine Fähigkeit wirkt */
export type TraitCtx = 'carry' | 'step' | 'tackle' | 'jackal' | 'pass' | 'receive' | 'offload' | 'catch' | 'goal' | 'box' | 'kick' | 'jump';

/** Lage im Spiel, die manche Fähigkeiten brauchen */
export interface TraitSituation { trailing: boolean; clutch: boolean }

const has = (p: { traits?: TraitId[] } | undefined, t: TraitId) => !!p?.traits?.includes(t);

/** Bonus oder Malus aus Fähigkeiten für eine Probe, mit den Namen für die Anzeige */
export function traitBonus(p: { traits?: TraitId[] } | undefined, ctx: TraitCtx, sit: TraitSituation): { bonus: number; tags: string[] } {
  let bonus = 0;
  const tags: string[] = [];
  const add = (t: TraitId, v: number) => { if (has(p, t) && v) { bonus += v; tags.push(`${v > 0 ? '+' : '−'}${TRAITS[t].label}`); } };
  if (ctx === 'carry' || ctx === 'step' || ctx === 'tackle' || ctx === 'jackal') add('fighter', sit.trailing ? 0.5 : 0);
  if (ctx === 'carry') add('power', 0.5);
  if (ctx === 'step') add('sidestep', 0.75);
  if (ctx === 'tackle') { add('armtackle', -0.5); add('tackler', 0.5); }
  if (ctx === 'kick') add('tactician', 0.5);
  if (ctx === 'kick' || ctx === 'box') add('kickshy', -0.5);
  if (ctx === 'pass' || ctx === 'kick' || ctx === 'box' || ctx === 'goal' || ctx === 'carry' || ctx === 'step' || ctx === 'offload') add('bigmatch', sit.clutch ? 0.5 : 0);
  if (ctx === 'jackal') add('jackal', 1);
  if (ctx === 'catch') { add('hands', 0.5); add('butter', -0.5); }
  if (ctx === 'receive') { add('hands', 0.3); add('butter', -0.5); }
  if (ctx === 'pass' || ctx === 'offload') add('selfish', -0.5);
  if (ctx === 'offload') add('offload', 0.75);
  if (ctx === 'goal') add('goalkick', 1);
  if (ctx === 'box') add('boxkick', 1);
  if (ctx === 'jump') add('jumper', 0.5);
  if (ctx === 'goal' || ctx === 'box' || ctx === 'kick' || ctx === 'pass' || ctx === 'offload') add('nervous', sit.clutch ? -0.75 : 0);
  return { bonus: Math.round(bonus * 100) / 100, tags };
}

export const LEADER_BONUS = 0.25, LEADER_CROWD = 3;
/** Moral aus Führungsspielern auf dem Feld: 1–2 geben Halt, ab 3 gibt es Reibereien */
export function leaderMorale(players: readonly PlayerState[], t: TeamId): number {
  const n = players.filter(p => p.team === t && !p.off && has(p, 'leader')).length;
  return n === 0 ? 0 : n >= LEADER_CROWD ? -LEADER_BONUS : LEADER_BONUS;
}

/** Scrum: Gedrängespezialisten in der ersten Reihe (Nr. 1 bis 3) */
export function scrumTraitBonus(players: readonly PlayerState[], t: TeamId): number {
  const n = players.filter(p => p.team === t && !p.off && p.n <= 3 && has(p, 'scrummer')).length;
  return Math.min(0.6, n * 0.3);
}

/** Verletzungsrisiko-Faktor */
export const injuryFactor = (p: { traits?: TraitId[] } | undefined): number => (has(p, 'iron') ? 0.6 : 1) * (has(p, 'brittle') ? 1.5 : 1);
/** Trainingsfaktor */
export const trainFactor = (p: { traits?: TraitId[] } | undefined): number => (has(p, 'pro') ? 1.15 : 1) * (has(p, 'lazy') ? 0.8 : 1);

/** Faktor auf die Müdigkeit */
export const fatigueFactor = (p: { traits?: TraitId[] }): number => (has(p, 'engine') ? 0.7 : 1) * (has(p, 'unfit') ? 1.35 : 1);

/** Fähigkeiten der Beispielkader (nach Namen) */
export const SAMPLE_TRAITS: Record<string, TraitId[]> = {
  // RC Rheintal
  Becker: ['scrummer'], Wolf: ['hothead'], Krüger: ['power'], Hahn: ['jumper'], Lorenz: ['jumper', 'unfit'], Vogel: ['jackal', 'fighter'],
  Brandt: ['jackal', 'engine'], Kaiser: ['leader', 'power'], Seidel: ['boxkick', 'hothead'], Frank: ['goalkick', 'leader'], Roth: ['butter'],
  Busch: ['power', 'armtackle'], Lange: ['offload'], Peters: ['hands'], Winter: ['hands', 'nervous'],
  Schulz: ['fighter'], Neumann: ['unfit'], Schröder: ['pro'], Zimmer: ['jumper'], Fuchs: ['jackal', 'leader'], Jung: ['boxkick'], Weber: ['goalkick', 'bigmatch'], Schmitt: ['selfish'],
  // Hafen Wanderers
  Moreau: ['power'], Kelly: ['fighter'], Dubois: ['hothead'], Walsh: ['jumper', 'leader'], Ruiz: ['jumper'], Fontaine: ['fighter', 'hothead'],
  Byrne: ['jackal'], Martin: ['power'], Navarro: ['boxkick'], Keane: ['goalkick', 'leader'], 'Lefèvre': ['engine'], Doyle: ['armtackle'],
  Garnier: ['offload', 'diva'], Ryan: ['butter'], Costa: ['hands', 'leader'],
  "O'Brien": [], Lambert: ['unfit'], Girard: ['scrummer'], Murphy: ['jumper'], Duval: ['fighter'], Nolan: ['boxkick', 'nervous'], Perrin: ['offload'], Quinn: ['goalkick'],
};
