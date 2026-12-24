import type { Crowd, Ease, Kit, MatchEvent, MatchState, TeamId } from '@rugby/shared';

/**
 * Aufzeichnung für die 3D-Wiederholung: Aus den Ereignissen der Engine (Bewegungen, Ballbesitz, Flugbahnen)
 * entsteht eine Folge von Abschnitten, die sich beliebig oft und in jedem Tempo abspielen lässt.
 * Die Aufzeichnung läuft unabhängig von der Darstellung, also auch im Textticker.
 */

export interface RPlayer { id: string; team: TeamId; n: number; name: string }

/** Ein Abschnitt: Alle Spieler laufen in ms Millisekunden von a nach b, der Ball fliegt oder wird getragen */
export interface Segment {
  ms: number;
  ease: Ease;
  /** Positionen am Anfang und am Ende (gleiche Reihenfolge wie Clip.players; NaN = nicht auf dem Feld) */
  a: number[];
  b: number[];
  /** Ballträger während des Abschnitts (Index in players) oder −1 */
  held: number;
  /** Ball am Anfang und am Ende, wenn er nicht getragen wird; h = Scheitelhöhe der Flugbahn in m */
  ball0: { x: number; y: number };
  ball1: { x: number; y: number };
  h: number;
}

export interface Clip {
  id: number;
  title: string;
  minute: number;
  team: TeamId;
  scorer: string;
  /** Index des Ballträgers, der ablegt (in players), oder −1 */
  scorerIdx: number;
  players: RPlayer[];
  segs: Segment[];
  kits: { h: Kit; g: Kit };
  crowd?: Crowd;
  names?: Record<TeamId, string>;
}

/** So viele Sekunden Spielgeschehen vor dem Versuch zeigt die Wiederholung (Animationszeit der Engine) */
export const REPLAY_BEFORE_MS = 14000;
/** Pause nach dem Ablegen */
const TAIL_MS = 2200;
/** Ganzes Spiel: so viele Sekunden Animationszeit bleiben höchstens gespeichert (für die 3D-Ansicht des Spiels) */
const KEEP_MS = 40000;

export class Recorder {
  private players: RPlayer[] = [];
  private idx = new Map<string, number>();
  private pos: number[] = [];
  private on: boolean[] = [];
  private held = -1;
  private ball = { x: 60, y: 35 };
  private segs: Segment[] = [];
  private nextId = 1;
  clips: Clip[] = [];
  /** Spielstand nach dem letzten Zug: Ausgangslage für den nächsten */
  last: MatchState | null = null;

  /** Ausgangslage vor den Ereignissen eines Zuges (Positionen wie im Spielstand) */
  begin(s: MatchState): void {
    for (const p of s.players) {
      let i = this.idx.get(p.id);
      if (i === undefined) { i = this.players.length; this.idx.set(p.id, i); this.players.push({ id: p.id, team: p.team, n: p.shirt ?? p.n, name: p.name }); }
      this.players[i].name = p.name;
      this.pos[i * 2] = p.x; this.pos[i * 2 + 1] = p.y; this.on[i] = !p.off;
    }
    const h = s.ball.held ? this.idx.get(s.ball.held) ?? -1 : -1;
    this.held = h;
    if (h < 0) this.ball = { x: s.ball.x, y: s.ball.y };
  }

  private snap(): number[] { return this.pos.map((v, k) => (this.on[k >> 1] ? v : NaN)); }

  private ballAt(): { x: number; y: number } {
    return this.held >= 0 ? { x: this.pos[this.held * 2], y: this.pos[this.held * 2 + 1] } : { ...this.ball };
  }

  /** Ganzes Spiel in 3D (zeitversetzt): bekommt jeden neuen Abschnitt */
  sink: ((g: Segment) => void) | null = null;

  /** Spieler in der Reihenfolge der Positionsfelder */
  get roster(): RPlayer[] { return this.players; }

  /** Ruhende Ausgangslage als Abschnitt (Start der zeitversetzten 3D-Ansicht) */
  still(ms = 300): Segment {
    const a = this.snap(), b = this.ballAt();
    return { ms, ease: 'lin', a, b: a, held: this.held, ball0: b, ball1: b, h: 0 };
  }

  private push(seg: Segment): void {
    this.sink?.(seg);
    this.segs.push(seg);
    let t = 0;
    for (let i = this.segs.length - 1; i >= 0; i--) { t += this.segs[i].ms; if (t > KEEP_MS) { this.segs.splice(0, i); break; } }
  }

  /** Ein Ereignis der Engine übernehmen; liefert den neuen Clip, wenn gerade ein Versuch gelegt wurde */
  feed(ev: MatchEvent, s: MatchState): Clip | null {
    switch (ev.type) {
      case 'anim': {
        const a = this.snap(), b0 = this.ballAt();
        for (const m of ev.moves) { const i = this.idx.get(m.id); if (i !== undefined) { this.pos[i * 2] = m.x; this.pos[i * 2 + 1] = m.y; } }
        const b = this.snap();
        if (ev.ball) {
          this.push({ ms: ev.ms, ease: ev.ease ?? 'io', a, b, held: -1, ball0: b0, ball1: { x: ev.ball.x, y: ev.ball.y }, h: ev.ball.h });
          this.held = -1; this.ball = { x: ev.ball.x, y: ev.ball.y };
        } else this.push({ ms: ev.ms, ease: ev.ease ?? 'io', a, b, held: this.held, ball0: b0, ball1: this.ballAt(), h: 0 });
        return null;
      }
      case 'hold': {
        const i = ev.id ? this.idx.get(ev.id) ?? -1 : -1;
        if (i < 0 && ev.x !== undefined && ev.y !== undefined) this.ball = { x: ev.x, y: ev.y };
        else if (i < 0) this.ball = this.ballAt();
        this.held = i;
        return null;
      }
      case 'off': {
        const i = this.idx.get(ev.id);
        if (i !== undefined) { this.on[i] = ev.off === 0; if (ev.x !== undefined && ev.y !== undefined) { this.pos[i * 2] = ev.x; this.pos[i * 2 + 1] = ev.y; } }
        return null;
      }
      case 'ps': {
        if (ev.k !== 'tries') return null;
        const i = this.idx.get(ev.id);
        if (i === undefined) return null;
        return this.cut(this.players[i], s);
      }
      default: return null;
    }
  }

  /** Clip der letzten Sekunden vor dem Versuch */
  private cut(scorer: RPlayer, s: MatchState): Clip {
    const segs: Segment[] = [];
    let t = 0;
    for (let i = this.segs.length - 1; i >= 0 && t < REPLAY_BEFORE_MS; i--) {
      const g = this.segs[i];
      // Neuaufstellung ohne Animation (z. B. Anstoß, Scrum): Dort beginnt die Szene
      if (g.ms <= 0 && segs.length) break;
      if (g.ms > 0) { segs.unshift(g); t += g.ms; }
    }
    const end = this.snap(), b = this.ballAt();
    segs.push({ ms: TAIL_MS, ease: 'out', a: end, b: end, held: this.held, ball0: b, ball1: b, h: 0 });
    const minute = Math.max(1, Math.ceil((s.clock?.ms ?? 0) / 60000));
    const clip: Clip = {
      id: this.nextId++, minute, team: scorer.team, scorer: scorer.name, scorerIdx: this.idx.get(scorer.id) ?? -1,
      title: `${minute}'  Versuch: Nr. ${scorer.n} ${scorer.name}`,
      players: this.players.map(p => ({ ...p })), segs, kits: s.kits ?? DEFAULT, crowd: s.crowd, names: s.teamNames,
    };
    this.clips = [...this.clips, clip];
    return clip;
  }

  /** Die letzten gespeicherten Sekunden des Spiels (für die 3D-Ansicht ohne Versuch) */
  recent(s: MatchState, ms = REPLAY_BEFORE_MS): Clip | null {
    const segs: Segment[] = [];
    let t = 0;
    for (let i = this.segs.length - 1; i >= 0 && t < ms; i--) { const g = this.segs[i]; if (g.ms > 0) { segs.unshift(g); t += g.ms; } }
    if (!segs.length) return null;
    const minute = Math.max(1, Math.ceil((s.clock?.ms ?? 0) / 60000));
    return { id: 0, minute, team: 'h', scorer: '', scorerIdx: -1, title: `${minute}'  Die letzten Sekunden`, players: this.players.map(p => ({ ...p })), segs, kits: s.kits ?? DEFAULT, crowd: s.crowd, names: s.teamNames };
  }
}

const DEFAULT: { h: Kit; g: Kit } = {
  h: { name: 'Rot', color: '#d62839', ink: '#ffffff', edge: '#7a0c18' },
  g: { name: 'Weiß', color: '#f3f5f8', ink: '#1d3b7a', edge: '#1d3b7a' },
};

export const EASE: Record<Ease, (t: number) => number> = {
  lin: t => t,
  io: t => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2),
  out: t => 1 - ((1 - t) ** 2),
  in: t => t * t,
};

/** Zustand eines Clips zur Zeit t (ms): Positionen aller Spieler und des Balls (z = Höhe in m) */
export function frameAt(c: Clip, t: number, out: Float32Array): { x: number; y: number; z: number; seg: number } {
  let i = 0;
  while (i < c.segs.length - 1 && t >= c.segs[i].ms) { t -= c.segs[i].ms; i++; }
  const g = c.segs[i], u = g.ms > 0 ? Math.min(1, Math.max(0, t / g.ms)) : 1, k = EASE[g.ease](u);
  for (let j = 0; j < g.a.length; j++) {
    const a = g.a[j], b = g.b[j];
    out[j] = Number.isNaN(a) ? b : Number.isNaN(b) ? a : a + (b - a) * k;
  }
  if (g.held >= 0) return { x: out[g.held * 2], y: out[g.held * 2 + 1], z: 1.0, seg: i };
  // Flugbahn: linear über den Boden, Höhe als Parabel
  const x = g.ball0.x + (g.ball1.x - g.ball0.x) * u, y = g.ball0.y + (g.ball1.y - g.ball0.y) * u;
  // h ist die Bogenhöhe der Engine (Kicks: Scheitel / 6 m, Pässe um 0,1): in Meter umgerechnet, abgespielt aus Hüfthöhe
  return { x, y, z: 1 + Math.max(0, g.h * 6 * 4 * u * (1 - u)) - (g.h >= 0.5 ? 0.8 * u : 0), seg: i };
}

export const clipMs = (c: Clip): number => c.segs.reduce((a, g) => a + g.ms, 0);

/** Größter Abstand eines Spielers zwischen zwei Lagen */
function jump(a: number[], b: number[]): number {
  let d = 0;
  for (let j = 0; j + 1 < Math.min(a.length, b.length); j += 2) {
    const v = Math.hypot(a[j] - b[j], a[j + 1] - b[j + 1]);
    if (Number.isFinite(v) && v > d) d = v;
  }
  return d;
}
/** Dauer eines eingefügten Laufwegs: zügiges Traben (9 m/s), mindestens 0,3 s, höchstens 2,5 s */
const walkMs = (d: number): number => Math.min(2500, Math.max(300, (d / 9) * 1000));

/**
 * Zeitachse für das ganze Spiel in 3D: Die Abschnitte mehrerer Züge hängen lückenlos hintereinander,
 * die Laufwege werden über die Abschnittsgrenzen hinweg geglättet (Hermite-Spline mit Tempo aus den Nachbarabschnitten),
 * so laufen die Spieler ohne Anhalten zwischen den Zügen.
 */
export class Timeline {
  segs: Segment[] = [];
  starts: number[] = [];
  end = 0;

  push(g: Segment): void {
    // Sprung zwischen zwei Zügen (die Engine stellt neu auf, ohne zu animieren): als eigenen Laufweg einfügen
    const last = this.segs[this.segs.length - 1];
    if (last) {
      const d = jump(last.b, g.a);
      if (d > 0.3) this.add({ ms: walkMs(d), ease: 'io', a: last.b, b: g.a, held: g.held, ball0: last.ball1, ball1: g.ball0, h: 0 });
    }
    // Neuaufstellung ohne Animation (ms 0): die Spieler laufen auf ihre Plätze
    this.add(g.ms > 0 ? g : { ...g, ms: walkMs(jump(g.a, g.b)) });
  }

  private add(g: Segment): void {
    this.starts.push(this.end);
    this.segs.push(g);
    this.end += g.ms;
  }

  private find(t: number): number {
    let lo = 0, hi = this.segs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.starts[mid] <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }

  /** Lage zur Zeit t: Spielerpositionen in out (Index wie Recorder.roster), Ball mit Höhe in m */
  frame(t: number, out: Float32Array): { x: number; y: number; z: number; held: number } | null {
    if (!this.segs.length) return null;
    t = Math.max(0, Math.min(this.end, t));
    const i = this.find(t), g = this.segs[i], u = Math.min(1, Math.max(0, (t - this.starts[i]) / g.ms));
    const prev = this.segs[i - 1], next = this.segs[i + 1];
    const n = Math.min(out.length, g.a.length);
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    for (let j = 0; j < out.length; j++) {
      if (j >= n) { out[j] = NaN; continue; }
      const p1 = g.a[j], p2 = g.b[j];
      if (Number.isNaN(p1) || Number.isNaN(p2)) { out[j] = Number.isNaN(p2) ? p1 : p2; continue; }
      // Tempo am Anfang und Ende aus den Nachbarabschnitten, nur wenn der Weg dort nahtlos weitergeht
      const p0 = prev && Math.abs((prev.b[j] ?? NaN) - p1) < 0.05 && !Number.isNaN(prev.a[j]) ? prev.a[j] : NaN;
      const p3 = next && Math.abs((next.a[j] ?? NaN) - p2) < 0.05 && !Number.isNaN(next.b[j]) ? next.b[j] : NaN;
      const m1 = Number.isNaN(p0) ? (p2 - p1) * 0.5 : ((p2 - p0) / (prev.ms + g.ms)) * g.ms;
      const m2 = Number.isNaN(p3) ? (p2 - p1) * 0.5 : ((p3 - p1) / (g.ms + next.ms)) * g.ms;
      out[j] = h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    }
    if (g.held >= 0 && g.held * 2 + 1 < out.length) return { x: out[g.held * 2], y: out[g.held * 2 + 1], z: 1, held: g.held };
    const x = g.ball0.x + (g.ball1.x - g.ball0.x) * u, y = g.ball0.y + (g.ball1.y - g.ball0.y) * u;
    return { x, y, z: 1 + Math.max(0, g.h * 6 * 4 * u * (1 - u)) - (g.h >= 0.5 ? 0.8 * u : 0), held: -1 };
  }
}
