/**
 * Deterministischer Zufallsgenerator (mulberry32).
 * Der Zustand ist eine einzige Zahl und wird im Spielstand gespeichert.
 * Gleicher Seed + gleiche Befehle ergeben exakt dasselbe Spiel.
 */
export class Rng {
  state: number;

  constructor(state: number) {
    this.state = state | 0;
  }

  /** Gleichverteilte Zahl in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Sechsseitiger Würfel: 1 bis 6. */
  d6(): number {
    return 1 + Math.floor(this.next() * 6);
  }
}
