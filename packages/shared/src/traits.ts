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
