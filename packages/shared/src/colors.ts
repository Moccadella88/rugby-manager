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
  [/\bGastmannschaft\b/g, 'weiße Mannschaft'],
  [/\bHeimmannschaft\b/g, 'rote Mannschaft'],
  [/\b(Die|die) Gast-Packung/g, '$1 weiße Packung'],
  [/\b(Die|die) Heim-Packung/g, '$1 rote Packung'],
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
