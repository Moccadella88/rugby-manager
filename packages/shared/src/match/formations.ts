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
/** Abstand der Abwehrlinie zur Ballposition am Ruck: die Abseitslinie verläuft durch den letzten Fuß der Verteidiger im Ruck */
export const OFFSIDE_GAP = 3.6;
const RUCK_DEF: [number, number][] = [[1.9, -0.9], [1.9, 0.9], [2.9, 0], [2.8, -2], [2.8, 2]];

/** Plätze der gebundenen Spieler am Ruck (gleiche Begrenzung wie ruckFormation). */
export function boundSpots(bx: number, by: number, bound: readonly string[]): Formation {
  const f: Formation = {};
  placeBound(f, clamp(bx, 14, 100), clamp(by, 8, 62), bound);
  return finish(f);
}

/** Gebundene Spieler (Ballträger, Tackler, Ruck-Spieler) bleiben am Ruck. */
function placeBound(f: Formation, bx: number, by: number, bound: readonly string[]): void {
  let a = 0, d = 0;
  for (const id of bound) {
    const [dx, dy] = id[0] === 'h' ? RUCK_ATK[Math.min(a++, RUCK_ATK.length - 1)] : RUCK_DEF[Math.min(d++, RUCK_DEF.length - 1)];
    f[id] = { x: bx + dx, y: by + dy };
  }
}

/** Reihenfolge, in der der Gast seine Abwehrlinie vom Ruck nach außen auffüllt */
const LINE_ORDER = [1, 2, 3, 6, 7, 8, 4, 5, 10, 12, 13, 11, 14];
/** Die 9 der Abwehr steht nicht in der Linie, sondern als Wächter direkt hinter dem Ruck (onside): bei Turnovers sofort am Ball */
export const GUARD_DEPTH = 2.5;

/**
 * Neue Phase nach gewonnenem Ruck: Heim baut hinter dem Ruck auf, Gast stellt die Abwehrlinie.
 * bound: am Ruck gebundene Spieler beider Teams; sie bleiben am Ruck und fehlen in Angriff und Abwehrlinie.
 * Ohne Angabe stehen die Gast-Nummern 1 bis 3 am Ruck.
 */
/**
 * Hintermannschaft im offenen Spiel breit über das Feld: Die 10 nah am Ruck, 12 und 13 über die Mitte der offenen Seite,
 * der Flügel an der offenen Seitenlinie, der zweite Flügel auf der geschlossenen Seite (wenn dort genug Platz ist), der Schlussmann tief.
 * So finden mehrere Stürmer-Pods in der Mitte Platz, und außen gibt es Optionen (auch für den Cross-Kick in den freien Raum).
 */
function wideBacks(f: Formation, bx: number, by: number, s: number): void {
  const open = s > 0 ? 68 - by : by - 2, blind = s > 0 ? by - 2 : 68 - by;
  const Y = (d: number) => clamp(by + s * d, 2, 68);
  // Die 10 steht etwas innen hinter dem ersten Pod: Von dort kann sie ihn hinterlaufen
  f.h10 = { x: bx - 7, y: Y(5) };
  // Die 12 bleibt in Reichweite der 10 (Crosslauf, Loop), die 13 verbindet zur Außenseite
  f.h12 = { x: bx - 9, y: Y(5 + clamp(open * 0.2, 7.5, 8.5)) };
  f.h13 = { x: bx - 11, y: Y(Math.max(22, open * 0.6)) };
  f.h14 = { x: bx - 12, y: Y(Math.max(28, open - 3)) };
  f.h11 = blind >= BLIND_WING ? { x: bx - 12, y: clamp(by - s * (blind - 3), 2, 68) } : { x: bx - 15, y: Y(open * 0.85) };
  f.h15 = { x: bx - 18, y: Y(open * 0.3) };
}

/** Tiefe des zweiten Abdeckers (Flügel der geschlossenen Seite) hinter dem Ruck */
export const COVER_DEPTH = 16;

/** Geschlossene Seite: ab so viel Platz bis zur Seitenlinie steht ein Flügel dort */
const BLIND_WING = 14;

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
  wideBacks(f, bx, by, s);
  const b = bound ?? ['g1', 'g2', 'g3'];
  const ys: number[] = [];
  for (let k = 1; k <= 13; k++) for (const sg of [1, -1]) { const y = by + sg * k * 5.2; if (y > 1.5 && y < 68.5) ys.push(y); }
  // Abwehrlinie gerade auf Höhe der Abseitslinie (letzter Fuß im Ruck, Law 15)
  // Ein Flügel (geschlossene Seite) bleibt mit dem Schlussmann hinten und deckt das hintere Feld gegen Kicks und Durchbrüche
  const cover = s > 0 ? 'g11' : 'g14';
  LINE_ORDER.filter(n => !b.includes('g' + n) && 'g' + n !== cover).forEach((n, i) => { f['g' + n] = { x: Math.min(bx + OFFSIDE_GAP, TRY), y: ys[i] ?? 35 }; });
  if (!b.includes('g9')) f.g9 = { x: Math.min(bx + OFFSIDE_GAP + GUARD_DEPTH, TRY), y: clamp(by + s * 1.5, 2, 68) };
  if (!b.includes(cover)) f[cover] = { x: Math.min(bx + COVER_DEPTH, TRY), y: clamp(by - s * 6, 8, 62) };
  f.g15 = { x: Math.min(bx + 24, TRY), y: clamp(by + s * Math.max(8, (s > 0 ? 68 - by : by - 2) * 0.45), 8, 62) };
  placeBound(f, bx, by, b.filter(id => id !== 'h9'));
  // Die Mallinie ist die hinterste Abseitslinie: Die Verteidiger stehen nie dahinter im Malfeld (Law 15)
  for (const id in f) if (id[0] === 'g' && f[id].x > TRY) f[id] = { x: TRY, y: f[id].y };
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
  // Pods über die Mitte verteilt, die Backs stehen breiter dahinter
  const open = s > 0 ? 68 - by : by - 2;
  const spots: [number, number][] = [[-4, 7], [-4.5, Math.max(16, open * 0.34)], [-5, Math.max(24, open * 0.56)]];
  pods.forEach((ids, i) => pod(ids, ...spots[Math.min(i, spots.length - 1)]));
  const free = (id: string) => !bound.includes(id) && !pods.some(p => p.includes(id));
  if (free('h6')) f.h6 = { x: bx - 3.5, y: clamp(by - s * 6, 2, 68) };
  if (free('h7')) f.h7 = { x: bx - 4.5, y: Y(Math.max(30, open * 0.72)) };
  f.h9 = { x: bx - 1.5, y: by };
  wideBacks(f, bx, by, s);
  placeBound(f, bx, by, bound.filter(id => id !== 'h9'));
  return finish(f);
}

/** Kick-off-Paare der Fänger: Springer vorne, Heber dahinter (2er-Pods im Sturm) */
export const KICKOFF_PODS: readonly (readonly [number, number])[] = [[4, 1], [5, 3], [6, 2], [8, 7]];

/**
 * Anstoß (Law 12) des Gasts von der Mittellinie nach links; mirrorFormation liefert den Anstoß von Heim.
 * style: splitTop/splitBottom = Stürmer (mit einem Flügel) auf einer Seite des Kickers, Hintermannschaft auf der anderen;
 * even = alle Jäger gleichmäßig über die ganze Breite.
 * Die Fänger decken das ganze Feld in Breite und Tiefe ab und stehen ungefähr ihrem direkten Gegenüber gegenüber.
 * Ihre Stürmer bilden 2er-Pods (Springer und Heber): zwei Pods vorne für kurze Kicks, einer dahinter,
 * einer tief bis an die eigene 22 für einen langen Kick-off.
 */
export function kickoffFormation(style: KickoffStyle = 'even'): Formation {
  const f: Formation = {};
  if (style === 'even') {
    const chasers = [11, 6, 4, 1, 2, 12, 3, 5, 13, 8, 7, 14];
    chasers.forEach((n, i) => { f['g' + n] = { x: 61.5, y: 2 + i * (66 / (chasers.length - 1)) }; });
    f.g9 = { x: 65, y: 30 };
  } else {
    const Y = (y: number) => (style === 'splitTop' ? y : H - y);
    f.g11 = { x: 61.5, y: Y(2) };
    [6, 4, 1, 2, 3, 5, 8, 7].forEach((n, i) => { f['g' + n] = { x: 61.5, y: Y(6 + i * 3.9) }; });
    f.g12 = { x: 61.5, y: Y(46) };
    f.g13 = { x: 61.5, y: Y(57) };
    f.g14 = { x: 61.5, y: Y(68) };
    f.g9 = { x: 65, y: Y(40) };
  }
  f.g10 = { x: 60.6, y: 35 };
  f.g15 = { x: 80, y: 35 };
  // Fänger (Heim). Stürmer-Pods stehen im erwarteten Kickbereich, also gegenüber den kickenden Stürmern:
  // über die Breite der gegnerischen Stürmer verteilt.
  const ys = (ns: number[]) => ns.map(n => f['g' + n].y);
  const fw = ys([1, 2, 3, 4, 5, 6, 7, 8]);
  let lo = Math.min(...fw), hi = Math.max(...fw);
  if (hi - lo < 24) { const m = (lo + hi) / 2; lo = m - 12; hi = m + 12; }
  lo = clamp(lo, 5, 65); hi = clamp(hi, 5, 65);
  const at = (t: number) => lo + (hi - lo) * t;
  // Auch die Pods stehen versetzt: zwei vorn (12 m), zwei dahinter (18 m) in den Lücken
  const pods: Vec[] = [{ x: 48, y: at(0.15) }, { x: 48, y: at(0.6) }, { x: 42, y: at(0.38) }, { x: 42, y: at(0.85) }];
  KICKOFF_PODS.forEach(([j, l], i) => {
    const y = clamp(pods[i].y, 5, 65), s = y > 35 ? -1 : 1;
    f['h' + j] = { x: pods[i].x, y };
    f['h' + l] = { x: pods[i].x - 1.2, y: clamp(y + s * 1.2, 3, 67) };
  });
  // Hintermannschaft wie auf einem Schachbrett: zwei versetzte Reihen gegenüber der kickenden Hintermannschaft,
  // die hintere Reihe deckt die Lücken der vorderen
  const bk = ys([10, 12, 13, 14]);
  let blo = Math.min(...bk), bhi = Math.max(...bk);
  if (bhi - blo < 36) { const m = (blo + bhi) / 2; blo = m - 18; bhi = m + 18; }
  blo = clamp(blo, 4, 66); bhi = clamp(bhi, 4, 66);
  const by = (k: number) => blo + ((bhi - blo) * k) / 5;
  // Vordere Reihe (9, 10, 12) und hintere Reihe (11, 13, 14) im Wechsel
  const front = [9, 10, 12], back = [11, 13, 14];
  const fy = [by(0), by(2), by(4)], byk = [by(1), by(3), by(5)];
  front.forEach((n, i) => { f['h' + n] = { x: 33 - (i % 2) * 1.5, y: fy[i] }; });
  back.forEach((n, i) => { f['h' + n] = { x: 24, y: byk[i] }; });
  // Ein Back (die 15) steht tief hinter den Stürmer-Pods und sichert lange Kicks in diesen Raum
  f.h15 = { x: 28, y: clamp(at(0.5), 8, 62) };
  return finish(f);
}

/**
 * Zielraum des Kick-offs, gemessen von der Mittellinie: aufgeteilt kurz und hoch zur Seite der eigenen Stürmer
 * (12 bis 20 m, damit die Jäger den Ball erreichen), gleichmäßig lang und tief (25 bis 40 m).
 */
export function kickoffAim(style: KickoffStyle, r1: number, r2: number): { depth: number; y: number } {
  if (style === 'even') return { depth: 25 + r1 * 15, y: 35 + (r2 - 0.5) * 40 };
  return { depth: 12 + r1 * 8, y: (style === 'splitTop' ? 16 : H - 16) + (r2 - 0.5) * 10 };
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
  line.forEach((n, i) => { f['g' + n] = { x: Math.min(mx + 10, TRY), y: 6 + i * (58 / (line.length - 1)) }; });
  const deep = Math.min(mx + kickRange(kicker) + 12, TRY);
  f.g15 = { x: deep, y: 35 };
  // Die Flügel decken die Seitenlinien ab (dort landet ein Kick zur Seitenlinie, der zu kurz gerät)
  f.g11 = { x: Math.min(deep - 8, TRY), y: 5 };
  f.g14 = { x: Math.min(deep - 8, TRY), y: 65 };
  f.g10 = { x: Math.min(mx + 26, TRY), y: 35 };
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
  // Hintermannschaft breit über fast die ganze Feldbreite: 10 nah am Gedränge, 12 und 13 über die Mitte der offenen Seite,
  // ein Flügel an der offenen Seitenlinie, der andere auf der geschlossenen Seite (bei genug Platz) oder tief außen.
  // Die Verteidigung steht ihnen 1 gegen 1 gegenüber, dadurch werden auch ihre Abstände größer.
  const open = o > 0 ? 68 - y : y - 2, blind = o > 0 ? y - 2 : 68 - y;
  const bk: Record<number, [number, number]> = {
    10: [9, 7], 12: [10, Math.max(13, open * 0.36)], 13: [11, Math.max(19, open * 0.62)], 14: [12, Math.max(26, open - 3)],
    11: blind >= BLIND_WING ? [12, -(blind - 3)] : [15, open * 0.82], 15: [20, Math.max(6, open * 0.3)],
  };
  for (const n in bk) {
    f['h' + n] = { x: x - bk[n][0], y: y + o * bk[n][1] };
    f['g' + n] = { x: x + bk[n][0], y: y + o * bk[n][1] };
  }
  f.g15 = { x: Math.min(x + 22, TRY), y: 35 };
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

/** Neue Phase des Gasts mit Pods (gespiegelte Pod-Aufstellung): Pods am Ruck, in der Mitte und weit draußen. */
export function aiPodRuckFormation(bx: number, by: number, pods: readonly (readonly string[])[], bound: readonly string[] = []): Formation {
  const sw = (id: string) => (id[0] === 'h' ? 'g' : 'h') + id.slice(1);
  return mirrorFormation(podRuckFormation(W - bx, by, pods.map(g => g.map(sw)), bound.map(sw)));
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
