/**
 * Parkplatz-Knobelspiel: Autos stehen kreuz und quer, jedes kann nur in Pfeilrichtung losfahren.
 * Ein Auto verlässt den Platz, wenn der Weg bis zum Rand frei ist. Erzeugt wird immer lösbar:
 * Jedes neue Auto bekommt einen Weg, den die vorher abgestellten nicht versperren (rückwärts abbauen geht immer).
 */
export type Dir = 'N' | 'E' | 'S' | 'W';
export interface Car { x: number; y: number; len: number; dir: Dir; color: number }
export interface Lot { size: number; cars: Car[] }

export const DIRS: Dir[] = ['N', 'E', 'S', 'W'];
const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const horiz = (d: Dir) => d === 'E' || d === 'W';

/** Felder eines Autos */
export function carCells(c: Car): [number, number][] {
  return Array.from({ length: c.len }, (_, i) => (horiz(c.dir) ? [c.x + i, c.y] : [c.x, c.y + i]) as [number, number]);
}

/** Felder vor dem Auto bis zum Rand (in Fahrtrichtung, nächstes zuerst) */
export function carPath(c: Car, size: number): [number, number][] {
  const [dx, dy] = STEP[c.dir], out: [number, number][] = [];
  let x = c.dir === 'E' ? c.x + c.len - 1 : c.x, y = c.dir === 'S' ? c.y + c.len - 1 : c.y;
  for (;;) { x += dx; y += dy; if (x < 0 || y < 0 || x >= size || y >= size) return out; out.push([x, y]); }
}

const key = (x: number, y: number) => `${x},${y}`;

/** Wie weit ein Auto fahren kann: frei bis zum Rand oder bis zum ersten Hindernis (Felder) */
export function drive(lot: Lot, i: number): { free: boolean; steps: number; blocker: number } {
  const occ = new Map<string, number>();
  lot.cars.forEach((c, j) => { if (j !== i) for (const [x, y] of carCells(c)) occ.set(key(x, y), j); });
  const path = carPath(lot.cars[i], lot.size);
  for (let k = 0; k < path.length; k++) {
    const b = occ.get(key(...path[k]));
    if (b !== undefined) return { free: false, steps: k, blocker: b };
  }
  return { free: true, steps: path.length, blocker: -1 };
}

/** Lösbaren Parkplatz erzeugen; bus: Anteil langer Fahrzeuge (Shuttlebusse) */
export function genLot(size: number, target: number, seed: number, bus = 0): Lot {
  let r = seed >>> 0 || 1;
  const rnd = () => { r = (Math.imul(r ^ (r >>> 15), 2246822519) + 0x6d2b79f5) >>> 0; return (r >>> 8) / 16777216; };
  const cars: Car[] = [], occ = new Set<string>();
  for (let tries = 0; tries < target * 60 && cars.length < target; tries++) {
    const dir = DIRS[Math.floor(rnd() * 4)], len = rnd() < bus ? 3 : 2;
    const w = horiz(dir) ? len : 1, h = horiz(dir) ? 1 : len;
    const c: Car = { x: Math.floor(rnd() * (size - w + 1)), y: Math.floor(rnd() * (size - h + 1)), len, dir, color: Math.floor(rnd() * 6) };
    const cells = carCells(c);
    if (cells.some(([x, y]) => occ.has(key(x, y)))) continue;
    if (carPath(c, size).some(([x, y]) => occ.has(key(x, y)))) continue;
    // Nicht direkt gegenläufig auf derselben Linie wie ein Auto davor (sieht unfair aus)
    cars.push(c);
    for (const [x, y] of cells) occ.add(key(x, y));
  }
  // Reihenfolge mischen, damit die Lösung nicht an der Liste abzulesen ist
  for (let i = cars.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cars[i], cars[j]] = [cars[j], cars[i]]; }
  return { size, cars };
}

/** Lösbar? (gierig: immer ein freies Auto herausfahren) */
export function solvable(lot: Lot): boolean {
  const l: Lot = { size: lot.size, cars: [...lot.cars] };
  while (l.cars.length) {
    const i = l.cars.findIndex((_, k) => drive(l, k).free);
    if (i < 0) return false;
    l.cars.splice(i, 1);
  }
  return true;
}
