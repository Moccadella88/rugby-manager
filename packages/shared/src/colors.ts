/**
 * Teams werden in allen Texten nach ihren Trikotfarben benannt: Heim spielt in Rot, Gast in Weiß.
 * colorText ersetzt die internen Begriffe "Heim" und "Gast" in Protokoll, Bannern und Würfelproben.
 */
export const TEAM_COLOR = { h: 'Rot', g: 'Weiß' } as const;

const RULES: [RegExp, string][] = [
  [/\b(des|vom) Gasts?\b/g, 'von Weiß'],
  [/\b(dem|den|der|Der|Dem|Den) Gast\b/g, 'Weiß'],
  [/\b(des|vom) Heims?\b/g, 'von Rot'],
  [/\b(dem|den|das|Das|Dem|Den) Heim\b/g, 'Rot'],
  [/\bGastmannschaft\b/g, 'Mannschaft von Weiß'],
  [/\bHeimmannschaft\b/g, 'Mannschaft von Rot'],
  [/\b(Die|die) Gast-Packung/g, '$1 Packung von Weiß'],
  [/\b(Die|die) Heim-Packung/g, '$1 Packung von Rot'],
  [/\bGast-/g, 'Weiß-'],
  [/\bHeim-/g, 'Rot-'],
  [/\bGasts\b/g, 'Weiß'],
  [/\bGast\b/g, 'Weiß'],
  [/\bHeim\b/g, 'Rot'],
  [/\bGAST\b/g, 'WEISS'],
  [/\bHEIM\b/g, 'ROT'],
];

export function colorText(t: string): string {
  for (const [re, to] of RULES) t = t.replace(re, to);
  return t;
}

/* ---------- Trikots: Vereinsfarben im Spiel ---------- */

/** Trikot eines Teams: Name der Farbe (so heißt das Team in allen Texten), Farbe, Schrift- und Randfarbe */
export interface Kit { name: string; color: string; ink: string; edge: string }

/** Freundschaftsspiel: Heim in Rot, Gast in Weiß */
export const DEFAULT_KITS: { h: Kit; g: Kit } = {
  h: { name: 'Rot', color: '#d62839', ink: '#ffffff', edge: '#7a0c18' },
  g: { name: 'Weiß', color: '#f3f5f8', ink: '#1d3b7a', edge: '#1d3b7a' },
};
/** Ausweichtrikot bei gleichen Farben */
export const AWAY_KIT: Kit = DEFAULT_KITS.g;

const rgb = (hex: string): [number, number, number] => { const v = parseInt(hex.replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
/** Abstand zweier Farben (gewichtetes RGB, 0 bis etwa 765) */
export function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}
/** Unter diesem Abstand sind zwei Trikots auf dem Feld kaum zu unterscheiden */
export const KIT_CLASH = 200;

/** Trikot aus Vereinsfarbe und Farbname: Schrift hell oder dunkel nach Helligkeit, Rand dunkler */
export function kitFor(color: string, name: string): Kit {
  const [r, g, b] = rgb(color), lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const dark = (v: number) => Math.round(v * 0.45).toString(16).padStart(2, '0');
  return { name, color, ink: lum > 0.62 ? '#1a1a1a' : '#ffffff', edge: `#${dark(r)}${dark(g)}${dark(b)}` };
}

/**
 * Trikots einer Partie: Beide spielen in ihrer Vereinsfarbe. Sind die Farben zu ähnlich,
 * wechselt die Gastmannschaft der Ansetzung (away) ins weiße Ausweichtrikot.
 */
export function matchKits(h: Kit, g: Kit, away: 'h' | 'g'): { h: Kit; g: Kit } {
  if (colorDistance(h.color, g.color) >= KIT_CLASH && h.name !== g.name) return { h, g };
  return away === 'h' ? { h: AWAY_KIT, g } : { h, g: AWAY_KIT };
}

/**
 * Texte der Engine nennen die Teams Rot (Heim) und Weiß (Gast). Spielen sie in anderen Farben,
 * werden die Namen hier ersetzt (gleichzeitig, damit auch ein Tausch Rot ↔ Weiß stimmt).
 */
export function kitText(t: string, kits?: { h: Kit; g: Kit } | null): string {
  if (!kits || (kits.h.name === 'Rot' && kits.g.name === 'Weiß')) return t;
  return t
    .replace(/\bROT\b/g, '\u0001').replace(/\bWEISS\b/g, '\u0002')
    .replace(/\bRot(?![a-zäöüß])/g, '\u0003').replace(/\bWeiß(?![a-zäöüß])/g, '\u0004')
    .replace(/\u0001/g, kits.h.name.toUpperCase()).replace(/\u0002/g, kits.g.name.toUpperCase())
    .replace(/\u0003/g, kits.h.name).replace(/\u0004/g, kits.g.name);
}
