import type { Kit } from '@rugby/shared';

/**
 * Spieloffizielle (Law 6): Schiedsrichter und zwei Assistenten an den Seitenlinien.
 * Die Engine kennt sie nicht, sie bewegen sich nur in der Darstellung, so wie in einem echten Spiel:
 * - Schiedsrichter: hält sich nah am Ball, etwa 3 m hinter dem Ball auf der Seite des angreifenden Teams und 5 m seitlich
 *   zur Feldmitte hin. So sieht er Ruck, Scrum und Abseitslinie von der Seite; bei der Lineout steht er zwischen den Reihen im Feld.
 *   Er läuft höchstens 7,5 m/s, nach langen Kicks kommt er also etwas später an.
 * - Assistenten: je einer pro Seitenlinie knapp außerhalb des Feldes. Der auf der Ballseite folgt dem Ball,
 *   der andere hält die Höhe der hintersten Abwehr (etwas tiefer). Beide laufen nicht ins Malfeld (höchstens bis zur Mallinie).
 */

export interface Official { x: number; y: number }

const FW = 120, FH = 70;
const REF_SPEED = 7.5, AR_SPEED = 7;

/** Trikotfarbe, die sich von beiden Teams am stärksten unterscheidet */
export function refKit(kits: { h: Kit; g: Kit }): Kit {
  const rgb = (h: string) => { const v = parseInt(h.replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const d = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  const opts: Kit[] = [
    { name: 'Gelb', color: '#f4d03f', ink: '#1a1a1a', edge: '#1a1a1a' },
    { name: 'Türkis', color: '#18b6a4', ink: '#ffffff', edge: '#0e3d3a' },
    { name: 'Pink', color: '#ec5fa0', ink: '#ffffff', edge: '#2a1020' },
    { name: 'Schwarz', color: '#1d1d22', ink: '#f4d03f', edge: '#000000' },
  ];
  return opts.reduce((a, b) => (Math.min(d(b.color, kits.h.color), d(b.color, kits.g.color)) > Math.min(d(a.color, kits.h.color), d(a.color, kits.g.color)) ? b : a));
}

const step = (o: Official, t: Official, max: number) => {
  const dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy);
  if (d <= max) { o.x = t.x; o.y = t.y; } else { o.x += (dx / d) * max; o.y += (dy / d) * max; }
};

export class Officials {
  ref: Official = { x: 60, y: 30 };
  ar: [Official, Official] = [{ x: 60, y: -1.6 }, { x: 60, y: FH + 1.6 }];
  private dir = 1;

  /** ball: Ballposition, dir: Angriffsrichtung des Teams am Ball (+1 nach rechts), dt in s; snap = sofort hinstellen */
  update(ball: { x: number; y: number }, dir: number | null, dt: number, snap = false): void {
    if (dir) this.dir = dir;
    const bx = Math.min(FW - 1, Math.max(1, ball.x)), by = Math.min(FH, Math.max(0, ball.y));
    // Seitlich zur Feldmitte, an der Seitenlinie (Lineout) etwas weiter ins Feld
    const side = by < FH / 2 ? 1 : -1, lat = by < 6 || by > FH - 6 ? 7 : 5;
    const t = { x: Math.min(FW - 2, Math.max(2, bx - this.dir * 3)), y: Math.min(FH - 2, Math.max(2, by + side * lat)) };
    if (snap) { this.ref = { ...t }; } else step(this.ref, t, REF_SPEED * dt);
    // Assistenten: Ballseite folgt dem Ball, die andere Seite etwas tiefer (hinterste Abwehr), nicht ins Malfeld
    const near = by < FH / 2 ? 0 : 1;
    const ax = (x: number) => Math.min(110, Math.max(10, x));
    const tgt: Official[] = [
      { x: ax(near === 0 ? bx : bx + this.dir * 12), y: -1.6 },
      { x: ax(near === 1 ? bx : bx + this.dir * 12), y: FH + 1.6 },
    ];
    for (let i = 0; i < 2; i++) { if (snap) this.ar[i] = { ...tgt[i] }; else step(this.ar[i], tgt[i], AR_SPEED * dt); }
  }
}
