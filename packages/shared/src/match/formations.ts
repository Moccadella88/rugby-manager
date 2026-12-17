/**
 * Aufstellungen für Standardsituationen. Alle Funktionen sind rein:
 * Sie bekommen Lagedaten und liefern Zielpositionen je Spieler-ID.
 */
import { H, TRY, W } from '../constants.ts';
import { clamp, inField, type Vec } from '../geometry.ts';
import { kickRange, type PlayerState, type TeamId } from '../players.ts';
import type { KickoffStyle } from './types.ts';

export type Formation = Record<string, Vec>;

const finish = (f: Formation): Formation => {
  for (const k in f) f[k] = inField(f[k]);
  return f;
};

/** Plätze am Ruck relativ zum Ball: Heim (greift nach rechts an) links davon, Gast rechts davon. */
const RUCK_ATK: [number, number][] = [[0.6, 0], [0.9, -1.1], [0.9, 1.1], [0.1, -1.9], [0.1, 1.9]];
const RUCK_DEF: [number, number][] = [[1.9, -0.9], [1.9, 0.9], [2.9, 0], [2.8, -2], [2.8, 2]];

/** Gebundene Spieler (Ballträger, Tackler, Ruck-Spieler) bleiben am Ruck. */
function placeBound(f: Formation, bx: number, by: number, bound: readonly string[]): void {
  let a = 0, d = 0;
  for (const id of bound) {
    const [dx, dy] = id[0] === 'h' ? RUCK_ATK[Math.min(a++, RUCK_ATK.length - 1)] : RUCK_DEF[Math.min(d++, RUCK_DEF.length - 1)];
    f[id] = { x: bx + dx, y: by + dy };
  }
}

/** Reihenfolge, in der der Gast seine Abwehrlinie vom Ruck nach außen auffüllt */
const LINE_ORDER = [1, 2, 3, 6, 7, 8, 4, 5, 9, 10, 12, 13, 11, 14];

/**
 * Neue Phase nach gewonnenem Ruck: Heim baut hinter dem Ruck auf, Gast stellt die Abwehrlinie.
 * bound: am Ruck gebundene Spieler beider Teams; sie bleiben am Ruck und fehlen in Angriff und Abwehrlinie.
 * Ohne Angabe stehen die Gast-Nummern 1 bis 3 am Ruck.
 */
export function ruckFormation(bx: number, by: number, bound?: readonly string[]): Formation {
  bx = clamp(bx, 14, 100);
  by = clamp(by, 8, 62);
  const s = by < 35 ? 1 : -1;
  const f: Formation = {};
  const hm: Record<number, [number, number]> = {
    9: [-1.5, 0], 1: [-2, -3.2], 3: [-2, 3.2], 2: [-4.5, -0.4], 4: [-5.5, -4.5], 5: [-5.5, 4.5], 6: [-3, -6.8], 7: [-3, 6.8],
    8: [-8, 0.5], 10: [-7, s * 9], 12: [-9, s * 15], 13: [-11, s * 21], 14: [-13, s * 27], 11: [-14, -s * 10], 15: [-20, s * 8],
  };
  for (const n in hm) f['h' + n] = { x: bx + hm[n][0], y: by + hm[n][1] };
  const b = bound ?? ['g1', 'g2', 'g3'];
  const ys: number[] = [];
  for (let k = 1; k <= 13; k++) for (const sg of [1, -1]) { const y = by + sg * k * 5.2; if (y > 1.5 && y < 68.5) ys.push(y); }
  LINE_ORDER.filter(n => !b.includes('g' + n)).forEach((n, i) => { f['g' + n] = { x: Math.min(bx + 5.5, 112), y: ys[i] ?? 35 }; });
  f.g15 = { x: Math.min(bx + 24, 114), y: (35 + by) / 2 };
  placeBound(f, bx, by, b.filter(id => id !== 'h9'));
  return finish(f);
}

/**
 * Neue Phase mit Pod-System (1-3-3-1): Pods aus 2 bis 3 freien Stürmern zur offenen Seite, Nr. 6 und Nr. 7 als Randstürmer,
 * Verbindungshalb zwischen den Pods, die Dreiviertel dahinter gestaffelt. Der Gast stellt sich wie beim Ruck auf.
 * pods: Spieler-IDs je Pod (Führer zuerst); am Ruck gebundene Spieler gehören keinem Pod an.
 */
export function podRuckFormation(bx: number, by: number, pods: readonly (readonly string[])[], bound: readonly string[] = []): Formation {
  const f = ruckFormation(bx, by, bound);
  bx = clamp(bx, 14, 100);
  by = clamp(by, 8, 62);
  // Offene Seite: dorthin, wo mehr Platz ist
  const s = by < 35 ? 1 : -1;
  const Y = (d: number) => clamp(by + s * d, 2, 68);
  const pod = (ids: readonly string[], dx: number, dy: number) => {
    // Führer vorne in der Mitte, Partner links und rechts leicht versetzt dahinter
    f[ids[0]] = { x: bx + dx, y: Y(dy) };
    if (ids.length === 2) { f[ids[1]] = { x: bx + dx - 1, y: Y(dy + 2) }; return; }
    f[ids[1]] = { x: bx + dx - 1, y: Y(dy - 2.4) };
    f[ids[2]] = { x: bx + dx - 1, y: Y(dy + 2.4) };
  };
  const spots: [number, number][] = [[-4, 7], [-4.5, 18], [-5, 25]];
  pods.forEach((ids, i) => pod(ids, ...spots[Math.min(i, spots.length - 1)]));
  const free = (id: string) => !bound.includes(id) && !pods.some(p => p.includes(id));
  if (free('h6')) f.h6 = { x: bx - 3.5, y: clamp(by - s * 6, 2, 68) };
  if (free('h7')) f.h7 = { x: bx - 4.5, y: Y(29) };
  f.h9 = { x: bx - 1.5, y: by };
  f.h10 = { x: bx - 9, y: Y(10) };
  f.h12 = { x: bx - 11, y: Y(19) };
  f.h13 = { x: bx - 13, y: Y(27) };
  f.h14 = { x: bx - 14, y: Y(35) };
  f.h11 = { x: bx - 14, y: clamp(by - s * 12, 2, 68) };
  f.h15 = { x: bx - 20, y: Y(8) };
  placeBound(f, bx, by, bound.filter(id => id !== 'h9'));
  return finish(f);
}

/** Kick-off-Paare der Fänger: Springer vorne, Heber dahinter (2er-Pods im Sturm) */
export const KICKOFF_PODS: readonly (readonly [number, number])[] = [[4, 1], [5, 3], [6, 2], [8, 7]];

/**
 * Anstoß (Law 12) des Gasts von der Mittellinie nach links; mirrorFormation liefert den Anstoß von Heim.
 * style: splitTop/splitBottom = Stürmer (mit einem Flügel) auf einer Seite des Kickers, Hintermannschaft auf der anderen;
 * even = alle Jäger gleichmäßig über die Breite verteilt.
 * Die Fänger decken das ganze Feld ab und stellen sich ihrem direkten Gegenüber gegenüber;
 * ihre Stürmer bilden 2er-Pods (Springer und Heber).
 */
export function kickoffFormation(style: KickoffStyle = 'even'): Formation {
  const f: Formation = {};
  if (style === 'even') {
    const chasers = [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14];
    chasers.forEach((n, i) => { f['g' + n] = { x: 61.5, y: 5 + i * (60 / (chasers.length - 1)) }; });
    f.g9 = { x: 66, y: 30 };
  } else {
    const Y = (y: number) => (style === 'splitTop' ? y : H - y);
    f.g11 = { x: 61.5, y: Y(3) };
    [6, 4, 1, 2, 3, 5, 8, 7].forEach((n, i) => { f['g' + n] = { x: 61.5, y: Y(7 + i * 3.6) }; });
    f.g12 = { x: 61.5, y: Y(45) };
    f.g13 = { x: 61.5, y: Y(55) };
    f.g14 = { x: 61.5, y: Y(65) };
    f.g9 = { x: 66, y: Y(42) };
  }
  f.g10 = { x: 60.6, y: 35 };
  f.g15 = { x: 85, y: 35 };
  // Fänger (Heim): gegenüber ihrem direkten Gegenüber, aber über die ganze Breite verteilt
  const opp = (n: number) => f['g' + n].y;
  const cover = (n: number, base: number) => clamp(opp(n) * 0.6 + base * 0.4, 4, 66);
  KICKOFF_PODS.forEach(([j, l], i) => {
    const y = clamp(((opp(j) + opp(l)) / 2) * 0.7 + [12, 27, 43, 58][i] * 0.3, 5, 65);
    f['h' + j] = { x: 46, y };
    f['h' + l] = { x: 44.8, y: clamp(y + 1.2, 3, 67) };
  });
  const fy = KICKOFF_PODS.reduce((a, [j]) => a + f['h' + j].y, 0) / KICKOFF_PODS.length;
  f.h9 = { x: 40, y: fy };
  f.h10 = { x: 33, y: cover(10, 35) };
  f.h12 = { x: 36, y: cover(12, 28) };
  f.h13 = { x: 36, y: cover(13, 46) };
  f.h11 = { x: 25, y: cover(11, 10) };
  f.h14 = { x: 25, y: cover(14, 60) };
  f.h15 = { x: 18, y: 35 };
  return finish(f);
}

/** Zielraum des Kick-offs: bei aufgeteilter Aufstellung zur Seite der eigenen Stürmer (y-Mitte), sonst null (frei). */
export function kickoffAim(style: KickoffStyle): number | null {
  return style === 'splitTop' ? 17 : style === 'splitBottom' ? H - 17 : null;
}

/**
 * Frei- oder Straftritt für Heim (Law 20): Heim hinter dem Ball,
 * Gast 10 m zurück und mit Schlussmann, Außen und Verbindungshalb tief, weil er einen Kick erwartet.
 */
export function freeKickFormation(kicker: PlayerState, home: PlayerState[]): Formation {
  const mx = kicker.x, my = kicker.y, f: Formation = {};
  const fb = home.find(p => p.n === 15 && p !== kicker) ?? null;
  const others = home.filter(p => p !== kicker && p !== fb).sort((a, b) => Number(a.n > 8) - Number(b.n > 8) || a.n - b.n);
  const spots = others
    .map((_, i) => { const y = 4 + i * (62 / Math.max(1, others.length - 1)); return { x: mx - 5 - Math.abs(y - my) * 0.1, y }; })
    .sort((a, b) => Math.abs(a.y - my) - Math.abs(b.y - my));
  others.forEach((p, i) => { f[p.id] = spots[i]; });
  if (fb) f[fb.id] = { x: mx - 16, y: 35 };
  const line = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13];
  line.forEach((n, i) => { f['g' + n] = { x: Math.min(mx + 10, 112), y: 6 + i * (58 / (line.length - 1)) }; });
  const deep = Math.min(mx + kickRange(kicker) + 12, 112);
  f.g15 = { x: deep, y: 35 };
  f.g11 = { x: deep - 6, y: 12 };
  f.g14 = { x: deep - 6, y: 58 };
  f.g10 = { x: Math.min(mx + 26, 112), y: 35 };
  return finish(f);
}

/** Gasse (Law 18): Stürmer 5–15 m von der Seitenlinie, Hintermannschaften 10 m zurück. */
export function lineoutFormation(x: number, edgeY: number, thrower: TeamId): Formation {
  const e = edgeY <= 0 ? 0 : H, s = edgeY <= 0 ? 1 : -1, Y = (d: number) => e + s * d, f: Formation = {};
  [1, 4, 3, 5, 6, 7, 8].forEach((n, i) => {
    f['h' + n] = { x: x - 1, y: Y(5 + i * 1.5) };
    f['g' + n] = { x: x + 1, y: Y(5 + i * 1.5) };
  });
  f.h2 = thrower === 'h' ? { x: x - 0.3, y: Y(0.6) } : { x: x - 2, y: Y(2) };
  f.g2 = thrower === 'g' ? { x: x + 0.3, y: Y(0.6) } : { x: x + 2, y: Y(2) };
  f.h9 = { x: x - 3, y: Y(12) };
  f.g9 = { x: x + 3, y: Y(12) };
  const hb: Record<number, [number, number]> = { 10: [-10, 18], 12: [-11, 25], 13: [-12, 32], 11: [-13, 40], 14: [-12, 55] };
  const gb: Record<number, [number, number]> = { 10: [10, 18], 12: [10, 25], 13: [10, 32], 11: [10, 40], 14: [12, 55] };
  for (const n in hb) f['h' + n] = { x: x + hb[n][0], y: Y(hb[n][1]) };
  for (const n in gb) f['g' + n] = { x: x + gb[n][0], y: Y(gb[n][1]) };
  f.h15 = { x: x - 22, y: 35 };
  f.g15 = { x: Math.min(x + 25, 114), y: 35 };
  return finish(f);
}

/** Gedränge (Law 19): Packungen gebunden, Hintermannschaften mindestens 5 m hinter dem letzten Fuß. */
export function scrumFormation(x: number, y: number, feed: TeamId): Formation {
  const o = y < 35 ? 1 : -1, f: Formation = {};
  const pk: Record<number, [number, number]> = { 1: [-0.9, -1.6], 2: [-0.9, 0], 3: [-0.9, 1.6], 4: [-2.4, -0.8], 5: [-2.4, 0.8], 6: [-2.2, -2.6], 7: [-2.2, 2.6], 8: [-3.8, 0] };
  for (const n in pk) {
    f['h' + n] = { x: x + pk[n][0], y: y + pk[n][1] };
    f['g' + n] = { x: x - pk[n][0], y: y - pk[n][1] };
  }
  f.h9 = { x: feed === 'h' ? x - 0.3 : x - 1.8, y: y - o * 3.4 };
  f.g9 = { x: feed === 'g' ? x + 0.3 : x + 1.8, y: y - o * 3.4 };
  const bk: Record<number, [number, number]> = { 10: [9, 7], 12: [10, 13], 13: [11, 19], 14: [12, 26], 11: [12, -9], 15: [20, 6] };
  for (const n in bk) {
    f['h' + n] = { x: x - bk[n][0], y: y + o * bk[n][1] };
    f['g' + n] = { x: x + bk[n][0], y: y + o * bk[n][1] };
  }
  f.g15 = { x: Math.min(x + 22, 114), y: 35 };
  return finish(f);
}

/** Erhöhung (Law 8): Gast hinter seiner Mallinie, Heim hinter dem Kicker, Ball in Linie mit der Ablage. */
export function conversionFormation(spot: Vec, kickerId: string, home: PlayerState[], guests: PlayerState[]): Formation {
  const f: Formation = {};
  guests.forEach((g, i) => { f[g.id] = { x: TRY + 2 + (i % 2) * 2.5, y: 8 + i * (54 / Math.max(1, guests.length - 1)) }; });
  const others = home.filter(p => p.id !== kickerId);
  others.forEach((p, i) => { f[p.id] = { x: spot.x - 16 - (i % 3) * 3, y: 10 + i * (50 / Math.max(1, others.length - 1)) }; });
  f[kickerId] = { x: spot.x - 4.5, y: spot.y - 2.5 };
  return finish(f);
}

/** Spiegelt eine Aufstellung: Seiten tauschen (x → 120 − x) und Teams tauschen (h ↔ g). */
export function mirrorFormation(f: Formation): Formation {
  const out: Formation = {};
  for (const id in f) out[(id[0] === 'h' ? 'g' : 'h') + id.slice(1)] = { x: W - f[id].x, y: f[id].y };
  return finish(out);
}

/** Neue Phase nach einem Ruck des Gasts: der Gast greift nach links an, Heim stellt die Abwehrlinie. */
export function aiRuckFormation(bx: number, by: number, bound?: readonly string[]): Formation {
  const swap = bound?.map(id => (id[0] === 'h' ? 'g' : 'h') + id.slice(1));
  return mirrorFormation(ruckFormation(W - bx, by, swap));
}

/**
 * 22-m-Drop-out (Law 12): Kicker an der eigenen 22-m-Linie, Mitspieler dahinter,
 * Gegner gestaffelt vor der Linie, um den Ball zu fangen.
 */
export function dropOutFormation(team: TeamId, players: PlayerState[]): Formation {
  const dir = team === 'h' ? 1 : -1, line = team === 'h' ? 31 : W - 31, f: Formation = {};
  const own = players.filter(p => p.team === team && p.n !== 10), opp = players.filter(p => p.team !== team);
  f[team + '10'] = { x: line, y: 35 };
  own.forEach((p, i) => { f[p.id] = { x: line - dir * (2 + (i % 3) * 3), y: 5 + i * (60 / Math.max(1, own.length - 1)) }; });
  opp.forEach((p, i) => { f[p.id] = { x: line + dir * (12 + (p.n >= 9 ? 18 + (i % 3) * 6 : (i % 2) * 4)), y: 5 + i * (60 / Math.max(1, opp.length - 1)) }; });
  return finish(f);
}
