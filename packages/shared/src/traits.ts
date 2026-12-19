import type { PlayerState, TeamId } from './players.ts';

/**
 * Besondere Fähigkeiten (Stärken) und Schwächen der Spieler. Jeder Spieler hat keine bis zwei davon.
 * Sie wirken als kleiner Bonus oder Malus auf bestimmte Würfelproben, auf die Müdigkeit oder auf die Moral des Teams.
 */
export type TraitId =
  | 'fighter' | 'leader' | 'boxkick' | 'goalkick' | 'jackal' | 'hands' | 'jumper' | 'power' | 'offload' | 'engine'
  | 'hothead' | 'nervous' | 'butter' | 'unfit' | 'armtackle' | 'selfish';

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
  hothead: { label: 'Hitzkopf', weak: true, info: 'Ist bei Fouls am Ruck öfter der Schuldige und sieht bei hohen Tacklings eher eine Karte.' },
  nervous: { label: 'Nervenschwach', weak: true, info: 'In den letzten 15 Minuten eines knappen Spiels (höchstens 7 Punkte Abstand) −0,75 auf Kicks und Pässe.' },
  butter: { label: 'Unsichere Hände', weak: true, info: '−0,5 beim Fangen und als Passempfänger.' },
  unfit: { label: 'Konditionsschwach', weak: true, info: 'Wird 35 % schneller müde.' },
  armtackle: { label: 'Tackleschwäche', weak: true, info: '−0,5 beim Tackeln.' },
  selfish: { label: 'Egoist', weak: true, info: '−0,5 auf eigene Pässe und Offloads.' },
};

export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export const isTrait = (t: unknown): t is TraitId => typeof t === 'string' && t in TRAITS;

/** Wo eine Fähigkeit wirkt */
export type TraitCtx = 'carry' | 'tackle' | 'jackal' | 'pass' | 'receive' | 'offload' | 'catch' | 'goal' | 'box' | 'kick' | 'jump';

/** Lage im Spiel, die manche Fähigkeiten brauchen */
export interface TraitSituation { trailing: boolean; clutch: boolean }

const has = (p: { traits?: TraitId[] } | undefined, t: TraitId) => !!p?.traits?.includes(t);

/** Bonus oder Malus aus Fähigkeiten für eine Probe, mit den Namen für die Anzeige */
export function traitBonus(p: { traits?: TraitId[] } | undefined, ctx: TraitCtx, sit: TraitSituation): { bonus: number; tags: string[] } {
  let bonus = 0;
  const tags: string[] = [];
  const add = (t: TraitId, v: number) => { if (has(p, t) && v) { bonus += v; tags.push(`${v > 0 ? '+' : '−'}${TRAITS[t].label}`); } };
  if (ctx === 'carry' || ctx === 'tackle' || ctx === 'jackal') add('fighter', sit.trailing ? 0.5 : 0);
  if (ctx === 'carry') add('power', 0.5);
  if (ctx === 'tackle') add('armtackle', -0.5);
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

/** Faktor auf die Müdigkeit */
export const fatigueFactor = (p: { traits?: TraitId[] }): number => (has(p, 'engine') ? 0.7 : 1) * (has(p, 'unfit') ? 1.35 : 1);

/** Fähigkeiten der Beispielkader (nach Namen) */
export const SAMPLE_TRAITS: Record<string, TraitId[]> = {
  // RC Rheintal
  Becker: [], Wolf: ['hothead'], Krüger: ['power'], Hahn: ['jumper'], Lorenz: ['jumper', 'unfit'], Vogel: ['jackal', 'fighter'],
  Brandt: ['jackal', 'engine'], Kaiser: ['leader', 'power'], Seidel: ['boxkick', 'hothead'], Frank: ['goalkick', 'leader'], Roth: ['butter'],
  Busch: ['power', 'armtackle'], Lange: ['offload'], Peters: ['hands'], Winter: ['hands', 'nervous'],
  Schulz: ['fighter'], Neumann: ['unfit'], Schröder: [], Zimmer: ['jumper'], Fuchs: ['jackal', 'leader'], Jung: ['boxkick'], Weber: ['goalkick', 'nervous'], Schmitt: ['selfish'],
  // Hafen Wanderers
  Moreau: ['power'], Kelly: ['fighter'], Dubois: ['hothead'], Walsh: ['jumper', 'leader'], Ruiz: ['jumper'], Fontaine: ['fighter', 'hothead'],
  Byrne: ['jackal'], Martin: ['power'], Navarro: ['boxkick'], Keane: ['goalkick', 'leader'], 'Lefèvre': ['engine'], Doyle: ['armtackle'],
  Garnier: ['offload', 'selfish'], Ryan: ['butter'], Costa: ['hands', 'leader'],
  "O'Brien": [], Lambert: ['unfit'], Girard: [], Murphy: ['jumper'], Duval: ['fighter'], Nolan: ['boxkick', 'nervous'], Perrin: ['offload'], Quinn: ['goalkick'],
};
