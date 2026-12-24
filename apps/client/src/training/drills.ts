import type { Area, Kit } from '@rugby/shared';

/**
 * Trainings-Minispiele: Logik ohne Grafik (testbar). Jede Übung hat 5 Versuche, jeder Versuch ergibt 0 bis 1 Punkte.
 * Der Durchschnitt wird zum Trainingsfaktor (0,9 bis 1,2, siehe drillFactor).
 * Koordinaten wie auf dem Spielfeld: x längs (Angriff nach +x), y quer, h = Höhe in m.
 */

export interface Fig { id: string; n: number; x: number; y: number; bib?: boolean; arms?: number; lift?: number; face?: { x: number; y: number } }
export interface View {
  figs: Fig[];
  ball: { x: number; y: number; z: number };
  cam: { pos: { x: number; y: number; h: number }; look: { x: number; y: number; h: number } };
  /** Zielscheiben auf dem Boden (Mitte, Ringe) */
  rings?: { x: number; y: number; r: number[] } | null;
  /** Hütchen */
  cones?: { x: number; y: number; mark?: boolean }[];
  /** Schlitten der Scrum-Maschine */
  sled?: { x: number; y: number } | null;
}
export type Ctl = 'kick' | 'pass' | 'tap' | 'hold' | 'side' | 'seq' | 'throw';
export type Input = { k: 'aim'; v: number } | { k: 'aim2'; v: number } | { k: 'go' } | { k: 'down' } | { k: 'up' } | { k: 'side'; v: -1 | 1 } | { k: 'pick'; v: number };

export interface Drill {
  title: string;
  help: string;
  ctl: Ctl;
  tries: number;
  scores: number[];
  /** Hinweis für den aktuellen Moment */
  status: string;
  /** Leiste (Kraft, Timing): Wert 0 bis 1 und Zielbereich */
  meter: number | null;
  zone: [number, number] | null;
  /** Ziel des Zielreglers (−1 bis 1) */
  aim: number;
  aimLabel: string;
  /** Zweiter Regler (Passweite in m), nur wenn gesetzt */
  aim2?: { v: number; min: number; max: number; label: string };
  /** Auswahlknöpfe (Spielzug-Gedächtnis) */
  options: number[];
  /** Wind (Kicken): km/h und Richtung in Grad (0 = Rückenwind nach +x, 90 = von rechts nach links … wie Feld-y) */
  wind: { kmh: number; deg: number } | null;
  /** Eingabe gerade möglich */
  ready: boolean;
  done: boolean;
  /** Ergebnis des letzten Versuchs (Anzeige) */
  last: { score: number; text: string } | null;
  step(dt: number): View;
  input(i: Input): void;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const G = 9.81;
/** Fester Zufall je Übung und Tag (gleiches Ergebnis bei gleicher Eingabe) */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Gemeinsamer Ablauf: Vorbereitung, Versuch, Ergebnis anzeigen, nächster Versuch */
abstract class Base implements Drill {
  abstract title: string; abstract help: string; abstract ctl: Ctl;
  tries = 5; scores: number[] = []; status = ''; meter: number | null = null; zone: [number, number] | null = null;
  aim = 0; aimLabel = ''; options: number[] = []; wind: Drill['wind'] = null; ready = false; done = false;
  last: Drill['last'] = null;
  protected t = 0;
  protected phase: 'prep' | 'play' | 'fly' | 'show' = 'prep';
  protected showFor = 0;
  protected r: () => number;
  constructor(r: () => number) { this.r = r; }
  protected finish(score: number, text: string): void {
    score = clamp(score, 0, 1);
    this.scores.push(Math.round(score * 100) / 100);
    this.last = { score, text };
    this.phase = 'show'; this.showFor = 1.6; this.ready = false;
  }
  protected tick(dt: number): void {
    this.t += dt;
    if (this.phase === 'show') {
      this.showFor -= dt;
      if (this.showFor <= 0) {
        if (this.scores.length >= this.tries) { this.done = true; this.status = 'Übung beendet'; return; }
        this.last = null; this.phase = 'prep'; this.t = 0; this.next();
      }
    }
  }
  /** Neuer Versuch vorbereiten */
  protected abstract next(): void;
  abstract step(dt: number): View;
  abstract input(i: Input): void;
}

/* ---------- Kicken: Zielscheiben, Flugkurve und Wind ---------- */

export class KickDrill extends Base {
  title = 'Kicktraining: Zielscheiben';
  help = 'Richte den Kick mit dem Regler aus und tippe „Kicken“, wenn die Kraftleiste passt. Der Wind trägt den Ball mit, je länger er fliegt, desto mehr. Je näher an der Mitte, desto mehr Punkte.';
  ctl: Ctl = 'kick';
  aimLabel = 'Richtung';
  private o = { x: 40, y: 35 };
  private target = { x: 70, y: 35 };
  private power = 0;
  private fl: { T: number; vx: number; vy: number; vz: number; drift: { x: number; y: number }; t: number; land: { x: number; y: number } } | null = null;
  private w = { x: 0, y: 0 };
  constructor(r: () => number) {
    super(r);
    // Wind für die ganze Einheit: 0 bis 25 km/h aus beliebiger Richtung
    const kmh = Math.round(r() * 25), deg = Math.round(r() * 360);
    this.wind = { kmh, deg };
    const ms = kmh / 3.6;
    this.w = { x: Math.cos((deg * Math.PI) / 180) * ms, y: Math.sin((deg * Math.PI) / 180) * ms };
    this.next();
  }
  protected next(): void {
    const d = 22 + this.r() * 22, lat = (this.r() - 0.5) * 22;
    this.target = { x: this.o.x + d, y: clamp(this.o.y + lat, 8, 62) };
    this.fl = null; this.power = 0; this.meter = 0; this.zone = null;
    this.status = `Versuch ${this.scores.length + 1} von 5: Ziel in ${Math.round(Math.hypot(this.target.x - this.o.x, this.target.y - this.o.y))} m`;
    this.phase = 'play'; this.ready = true; this.t = 0;
  }
  /** Flugbahn für Richtung (Grad) und Kraft (0 bis 1): Abflugwinkel 38°, Wind versetzt den Ball proportional zur Flugzeit */
  static flight(o: { x: number; y: number }, aimDeg: number, power: number, w: { x: number; y: number }) {
    const v = 12 + 14 * power, el = (38 * Math.PI) / 180, a = (aimDeg * Math.PI) / 180;
    const T = (2 * v * Math.sin(el)) / G, R = v * Math.cos(el) * T;
    const drift = { x: w.x * T * 0.45, y: w.y * T * 0.45 };
    return { T, vx: v * Math.cos(el) * Math.cos(a), vy: v * Math.cos(el) * Math.sin(a), vz: v * Math.sin(el), drift, land: { x: o.x + R * Math.cos(a) + drift.x, y: o.y + R * Math.sin(a) + drift.y } };
  }
  input(i: Input): void {
    if (i.k === 'aim') { this.aim = clamp(i.v, -1, 1); return; }
    if (i.k !== 'go' || !this.ready || this.phase !== 'play') return;
    this.power = this.meter ?? 0;
    this.fl = { ...KickDrill.flight(this.o, this.aim * 30, this.power, this.w), t: 0 };
    this.phase = 'fly'; this.ready = false; this.status = 'Der Ball fliegt …';
  }
  step(dt: number): View {
    this.tick(dt);
    // Kraftleiste pendelt hin und her (1,6 s)
    if (this.phase === 'play') this.meter = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.t) / 1.6);
    let ball = { x: this.o.x + 0.4, y: this.o.y, z: 0.2 };
    const f = this.fl;
    if (f && (this.phase === 'fly' || this.phase === 'show')) {
      f.t = Math.min(f.T, f.t + (this.phase === 'fly' ? dt : 0));
      const u = f.t / f.T;
      ball = { x: this.o.x + f.vx * f.t + f.drift.x * u * u, y: this.o.y + f.vy * f.t + f.drift.y * u * u, z: Math.max(0.15, 0.2 + f.vz * f.t - (G * f.t * f.t) / 2) };
      if (this.phase === 'fly' && f.t >= f.T) {
        const d = Math.hypot(f.land.x - this.target.x, f.land.y - this.target.y);
        this.finish(1 - d / 7, d < 1.5 ? `Volltreffer! ${d.toFixed(1).replace('.', ',')} m neben der Mitte` : `${d.toFixed(1).replace('.', ',')} m neben der Mitte`);
      }
    }
    const kickX = this.phase === 'play' ? this.o.x - 3 + Math.min(1, this.meter ?? 0) * 0.5 : this.o.x - 0.6;
    const a = (this.aim * 30 * Math.PI) / 180;
    return {
      figs: [{ id: 'k', n: 10, x: kickX, y: this.o.y - 0.4, face: { x: this.o.x + Math.cos(a) * 10, y: this.o.y + Math.sin(a) * 10 } }],
      ball, rings: { ...this.target, r: [1.5, 3.5, 6] },
      cam: f && this.phase !== 'play'
        ? { pos: { x: this.o.x - 14, y: this.o.y + (this.target.y - this.o.y) * 0.3, h: 9 }, look: { x: (ball.x + this.target.x) / 2, y: (ball.y + this.target.y) / 2, h: 2 } }
        : { pos: { x: this.o.x - 9, y: this.o.y, h: 4.5 }, look: { x: this.o.x + 20, y: this.o.y + Math.sin(a) * 20, h: 1 } },
    };
  }
}

/* ---------- Passen: Läufer im richtigen Moment treffen (Law 11: kein Vorpass) ---------- */

export class PassDrill extends Base {
  title = 'Passtraining: Läufer treffen';
  help = 'Ein Mitspieler steht schräg hinter dir und läuft los, sobald du passt. Stelle vorher in Ruhe Passweite und Winkel ein: Der Ball muss dort ankommen, wo der Läufer nach der Flugzeit ist. Die gelbe Markierung zeigt, wo dein Ball landet. Nach vorn gepasst ist ein Vorpass (Law 11) und zählt nicht.';
  ctl: Ctl = 'pass';
  aimLabel = 'Winkel (← weiter nach hinten · flacher →)';
  aim2 = { v: 10, min: 5, max: 16, label: 'Passweite (m)' };
  private p = { x: 60, y: 35 };
  private side = 1; private L = 10; private v = 6.5; private x0 = 55;
  private fl: { T: number; t: number; to: { x: number; y: number }; fwd: boolean } | null = null;
  private rx = 55;
  constructor(r: () => number) { super(r); this.aim = 0; this.next(); }
  protected next(): void {
    this.side = this.r() < 0.5 ? -1 : 1; this.L = 7 + Math.round(this.r() * 7); this.v = 5 + Math.round(this.r() * 6) / 2; this.x0 = this.p.x - (3 + Math.round(this.r() * 4));
    this.rx = this.x0; this.fl = null; this.t = 0;
    this.status = `Versuch ${this.scores.length + 1} von 5: Läufer ${this.side > 0 ? 'rechts' : 'links'}, ${this.L} m neben dir, ${this.p.x - this.x0} m hinter dir, läuft ${String(this.v).replace('.', ',')} m/s. Einstellen, dann „Passen“.`;
    this.phase = 'play'; this.ready = true;
  }
  /** Passwinkel in Grad: −35 (deutlich nach hinten) bis +10 (nach vorn) */
  private angle(): number { return -35 + (this.aim + 1) / 2 * 45; }
  private landing(): { x: number; y: number; T: number; phi: number } {
    const phi = (this.angle() * Math.PI) / 180, w = this.aim2.v, speed = 13;
    return { x: this.p.x + Math.tan(phi) * w, y: this.p.y + this.side * w, T: w / (speed * Math.cos(phi)), phi };
  }
  input(i: Input): void {
    if (i.k === 'aim') { if (this.phase === 'play') this.aim = clamp(i.v, -1, 1); return; }
    if (i.k === 'aim2') { if (this.phase === 'play') this.aim2 = { ...this.aim2, v: clamp(Math.round(i.v * 2) / 2, this.aim2.min, this.aim2.max) }; return; }
    if (i.k !== 'go' || !this.ready || this.phase !== 'play') return;
    const l = this.landing();
    this.fl = { T: l.T, t: 0, to: { x: l.x, y: l.y }, fwd: l.phi > 0.02 };
    this.phase = 'fly'; this.ready = false;
  }
  step(dt: number): View {
    this.tick(dt);
    // Der Läufer wartet, bis gepasst wird, dann läuft er los
    if (this.phase === 'fly' || (this.phase === 'show' && this.fl)) this.rx += this.v * dt;
    let ball = { x: this.p.x + 0.3, y: this.p.y + this.side * 0.4, z: 1.1 };
    const f = this.fl, ry = this.p.y + this.side * this.L;
    if (f) {
      if (this.phase === 'fly') f.t = Math.min(f.T, f.t + dt);
      const u = f.t / f.T;
      ball = { x: this.p.x + (f.to.x - this.p.x) * u, y: this.p.y + (f.to.y - this.p.y) * u, z: 1.1 + Math.sin(Math.PI * u) * 0.6 };
      if (this.phase === 'fly' && f.t >= f.T) {
        const d = Math.hypot(f.to.x - this.rx, f.to.y - ry);
        if (f.fwd) this.finish(0, 'Vorpass (Law 11): Der Ball ging nach vorn, Scrum für den Gegner');
        else this.finish(1 - d / 2.5, d < 0.6 ? 'Perfekt in die Hände!' : d < 1.5 ? `Gefangen, ${d.toFixed(1).replace('.', ',')} m daneben` : `${d.toFixed(1).replace('.', ',')} m daneben, kaum zu fangen`);
      }
      if (this.phase === 'show' && f.t >= f.T && this.last && this.last.score > 0.35) ball = { x: this.rx + 0.3, y: ry, z: 1.1 };
    }
    const l = this.landing();
    return {
      figs: [
        { id: 'p', n: 9, x: this.p.x - 0.5, y: this.p.y, face: { x: this.p.x, y: ry }, arms: this.phase === 'play' ? 0.3 : 0 },
        { id: 'r', n: 12, x: this.rx, y: ry, face: { x: this.rx + 5, y: ry }, arms: f && this.phase !== 'play' ? 0.6 : 0.2 },
      ],
      ball,
      // Hütchen: Laufweg des Läufers; Zielmarke: wo der Ball landet (solange eingestellt wird)
      cones: [{ x: this.x0, y: ry }, { x: this.p.x + 8, y: ry }, ...(this.phase === 'play' ? [{ x: l.x, y: l.y, mark: true }] : [])],
      // Hoch und weit hinten: Passgeber, Läufer und Zielmarke sind auch hochkant im Bild
      cam: { pos: { x: this.p.x - 17, y: this.p.y + this.side * this.L * 0.5, h: 19 }, look: { x: this.p.x - 0.5, y: this.p.y + this.side * this.L * 0.5, h: 0 } },
    };
  }
}

/* ---------- Schnelligkeit: Reaktionsstart ---------- */

export class SpeedDrill extends Base {
  title = 'Antrittstraining: Reaktionsstart';
  help = 'Warte auf den Pfiff und tippe dann so schnell wie möglich „Start“. Wer vor dem Pfiff losläuft, macht einen Fehlstart.';
  ctl: Ctl = 'tap';
  private whistle = 2; private go = -1; private x = 40;
  constructor(r: () => number) { super(r); this.next(); }
  protected next(): void {
    this.whistle = 1.3 + this.r() * 2.4; this.go = -1; this.x = 40; this.t = 0;
    this.status = `Versuch ${this.scores.length + 1} von 5: Auf die Plätze … fertig …`;
    this.phase = 'play'; this.ready = true;
  }
  input(i: Input): void {
    if (i.k !== 'go' || !this.ready || this.phase !== 'play') return;
    if (this.t < this.whistle) { this.finish(0, 'Fehlstart!'); return; }
    const rt = this.t - this.whistle;
    this.go = this.t; this.phase = 'fly'; this.ready = false;
    this.last = null;
    this.pending = { score: 1 - (rt - 0.15) / 0.45, text: `Reaktion ${Math.round(rt * 1000)} ms` };
  }
  private pending: { score: number; text: string } | null = null;
  step(dt: number): View {
    this.tick(dt);
    if (this.phase === 'play') {
      this.status = this.t >= this.whistle ? 'PFIFF! Los!' : `Versuch ${this.scores.length + 1} von 5: Auf die Plätze … fertig …`;
      this.meter = this.t >= this.whistle ? 1 : 0;
      if (this.t > this.whistle + 1.2) this.finish(0, 'Zu langsam: Pfiff verpasst');
    }
    if (this.phase === 'fly') {
      this.x += dt * Math.min(9, (this.t - this.go) * 6 + 3);
      if (this.x >= 60 && this.pending) { this.finish(this.pending.score, this.pending.text); this.pending = null; }
    }
    return {
      figs: [{ id: 's', n: 11, x: this.x, y: 35 }, { id: 's2', n: 14, x: this.phase === 'fly' ? this.x - 1.5 : 40, y: 39, bib: true }],
      ball: { x: 20, y: 20, z: 0.15 },
      cones: [{ x: 40, y: 33 }, { x: 40, y: 41 }, { x: 60, y: 33 }, { x: 60, y: 41 }],
      cam: { pos: { x: this.x - 6, y: 27, h: 3.5 }, look: { x: this.x + 4, y: 36, h: 1 } },
    };
  }
}

/* ---------- Kondition: Shuttle im Takt (Bleep-Test) ---------- */

export class CondDrill extends Base {
  title = 'Ausdauertraining: Shuttle im Takt';
  help = 'Der Läufer pendelt zwischen den Hütchen (5 m). Tippe „Wende“ genau beim Piepton, wenn er das Hütchen erreicht. Jede Runde wird schneller.';
  ctl: Ctl = 'tap';
  private I = 1.3; private beats: number[] = []; private taps: number[] = [];
  constructor(r: () => number) { super(r); this.next(); }
  protected next(): void {
    this.I = 1.4 - this.scores.length * 0.1;
    this.beats = [1, 2, 3, 4].map(k => 1 + k * this.I);
    this.taps = []; this.t = 0;
    this.status = `Runde ${this.scores.length + 1} von 5: ${Math.round((5 / this.I) * 3.6)} km/h`;
    this.phase = 'play'; this.ready = true;
  }
  input(i: Input): void {
    if (i.k !== 'go' || !this.ready || this.phase !== 'play') return;
    this.taps.push(this.t);
  }
  step(dt: number): View {
    this.tick(dt);
    if (this.phase === 'play') {
      const near = this.beats.some(b => Math.abs(this.t - b) < 0.08);
      this.meter = near ? 1 : 0.15;
      if (this.t > this.beats[3] + 0.5) {
        // Jeder Piepton wird mit dem nächsten Tippen verglichen
        const used = new Set<number>();
        const errs = this.beats.map(b => {
          let best = -1, e = 9;
          this.taps.forEach((x, k) => { if (!used.has(k) && Math.abs(x - b) < e) { e = Math.abs(x - b); best = k; } });
          if (best >= 0) used.add(best);
          return e;
        });
        const extra = this.taps.length - used.size;
        const sc = errs.reduce((a, e) => a + clamp(1 - e / 0.35, 0, 1), 0) / 4 - extra * 0.1;
        this.finish(sc, `Mittlere Abweichung ${Math.round((errs.reduce((a, e) => a + Math.min(e, 0.5), 0) / 4) * 1000)} ms`);
      }
    }
    // Pendellauf: bei jedem Piepton ein Hütchen erreicht (5 m)
    const k = Math.max(0, this.t - 1) / this.I, seg = Math.floor(k), u = k - seg;
    const x = 47.5 + (seg % 2 === 0 ? u : 1 - u) * 5;
    return {
      figs: [{ id: 'c', n: 7, x: this.phase === 'play' && this.t > 1 ? x : 47.5, y: 35 }],
      ball: { x: 20, y: 20, z: 0.15 },
      cones: [{ x: 47.5, y: 34 }, { x: 47.5, y: 36 }, { x: 52.5, y: 34 }, { x: 52.5, y: 36 }],
      cam: { pos: { x: 50, y: 27, h: 4 }, look: { x: 50, y: 35, h: 1 } },
    };
  }
}

/* ---------- Kraft: Scrum-Maschine ---------- */

export class StrDrill extends Base {
  title = 'Krafttraining: Scrum-Maschine';
  help = 'Halte „Schieben“ gedrückt, die Leiste füllt sich immer schneller. Lass im grünen Bereich los: Dann schiebt die Reihe den Schlitten am weitesten. Zu viel ist ein Fehler.';
  ctl: Ctl = 'hold';
  private hold = false; private ht = 0; private sledX = 62; private push = 0;
  constructor(r: () => number) { super(r); this.next(); }
  protected next(): void {
    const w = 0.2 - this.scores.length * 0.025, c = 0.55 + this.r() * 0.3;
    this.zone = [c - w / 2, c + w / 2];
    this.meter = 0; this.hold = false; this.ht = 0; this.push = 0; this.t = 0;
    this.status = `Versuch ${this.scores.length + 1} von 5: gedrückt halten, im grünen Bereich loslassen`;
    this.phase = 'play'; this.ready = true;
  }
  input(i: Input): void {
    if (this.phase !== 'play' || !this.ready) return;
    if (i.k === 'down') { this.hold = true; this.ht = 0; }
    if (i.k === 'up' && this.hold) {
      this.hold = false;
      const m = this.meter ?? 0, [a, b] = this.zone!, c = (a + b) / 2, hw = (b - a) / 2;
      const sc = m >= a && m <= b ? 1 - (Math.abs(m - c) / hw) * 0.4 : clamp(1 - Math.abs(m - c) / 0.3, 0, 1) * 0.4;
      this.push = sc * 2.5;
      this.finish(sc, m >= a && m <= b ? 'Kraftvoll geschoben!' : m < a ? 'Zu früh losgelassen' : 'Zu spät, die Reihe bricht ein');
    }
  }
  step(dt: number): View {
    this.tick(dt);
    if (this.phase === 'play' && this.hold) {
      this.ht += dt;
      this.meter = clamp(0.35 * this.ht + 0.55 * this.ht * this.ht, 0, 1);
      if (this.meter >= 1) { this.hold = false; this.push = 0; this.finish(0, 'Zu lange: Die Reihe bricht ein'); }
    }
    if (this.phase === 'show' && this.push > 0) { const d = Math.min(this.push, dt * 2); this.sledX += d; this.push -= d; }
    if (this.phase === 'prep' || (this.phase === 'play' && this.t < 0.05)) this.sledX = 62;
    const lean = this.hold ? 0.3 : 0;
    return {
      figs: [1, 2, 3].map((n, k) => ({ id: 'f' + n, n, x: this.sledX - 1.4 + lean, y: 33.6 + k * 1.4, face: { x: this.sledX + 5, y: 33.6 + k * 1.4 } })),
      ball: { x: 20, y: 20, z: 0.15 },
      sled: { x: this.sledX, y: 35 },
      cam: { pos: { x: this.sledX - 7, y: 26, h: 4 }, look: { x: this.sledX, y: 35, h: 1 } },
    };
  }
}

/* ---------- Kontakt: Tackle gegen den Side-Step ---------- */

export class ContactDrill extends Base {
  title = 'Tackletraining: Side-Step lesen';
  help = 'Ein Angreifer läuft auf dich zu und weicht kurz vor dir nach links oder rechts aus. Er lehnt sich vorher leicht zur Seite. Tippe die richtige Seite im richtigen Moment, dann sitzt das Tackling.';
  ctl: Ctl = 'side';
  private ax = 75; private ay = 35; private dir: -1 | 1 = 1; private stepAt = 4; private stepT = -1; private pick: { v: -1 | 1; t: number } | null = null; private dy = 0;
  constructor(r: () => number) { super(r); this.next(); }
  protected next(): void {
    this.ax = 76; this.ay = 35; this.dir = this.r() < 0.5 ? -1 : 1; this.stepAt = 3 + this.r() * 2; this.stepT = -1; this.pick = null; this.dy = 0; this.t = 0;
    this.status = `Versuch ${this.scores.length + 1} von 5: Lies den Side-Step`;
    this.phase = 'play'; this.ready = true;
  }
  input(i: Input): void {
    if (i.k !== 'side' || !this.ready || this.phase !== 'play' || this.pick) return;
    this.pick = { v: i.v, t: this.t };
  }
  step(dt: number): View {
    this.tick(dt);
    if (this.phase === 'play') {
      this.ax -= 6 * dt;
      const dist = this.ax - 60;
      if (this.stepT < 0 && dist <= this.stepAt) this.stepT = this.t;
      if (this.stepT >= 0) this.dy = Math.min(2.2, this.dy + dt * 6);
      this.ay = 35 + this.dir * this.dy;
      if (dist <= 0.8 || (this.stepT >= 0 && this.t - this.stepT > 0.9)) {
        const p = this.pick;
        if (!p) this.finish(0, 'Zu spät: Er ist vorbei');
        else if (p.v !== this.dir) this.finish(0, 'Falsche Seite, er ist durch');
        else if (this.stepT < 0 || p.t < this.stepT) this.finish(0.6, 'Richtig geraten, aber zu früh festgelegt');
        else { const late = p.t - this.stepT; this.finish(1 - clamp(late / 0.6, 0, 1) * 0.5, late < 0.25 ? 'Perfekt gelesen, sauberes Tackling!' : 'Tackling sitzt, etwas spät'); }
      }
    }
    // Vor dem Side-Step lehnt er sich leicht zur Seite (Hinweis)
    const hint = this.phase === 'play' && this.stepT < 0 && this.ax - 60 < this.stepAt + 2 ? this.dir * 0.35 : 0;
    const dx = this.pick ? this.pick.v * Math.min(1.8, (this.t - this.pick.t) * 5) : 0;
    return {
      figs: [
        { id: 'd', n: 7, x: 60, y: 35 + (this.phase === 'play' || this.phase === 'show' ? dx : 0), face: { x: this.ax, y: this.ay } },
        { id: 'a', n: 13, x: this.ax, y: this.ay + hint, bib: true, face: { x: 50, y: this.ay } },
      ],
      ball: { x: this.ax - 0.3, y: this.ay + hint + 0.35, z: 1.1 },
      cam: { pos: { x: 52, y: 35, h: 3.2 }, look: { x: 68, y: 35, h: 1.2 } },
    };
  }
}

/* ---------- Standards: Lineout-Einwurf (Law 18: gerade einwerfen) ---------- */

export class SetDrill extends Base {
  title = 'Lineout-Training: Einwurf';
  help = 'Angesagt wird vorne, Mitte oder hinten. Stelle die Wurfweite ein und tippe „Einwurf“, sobald die Heber den Springer anheben: Der Ball muss ihn am höchsten Punkt erreichen. Geworfen wird gerade (Law 18).';
  ctl: Ctl = 'throw';
  aimLabel = 'Wurfweite';
  private call = 1; private liftAt = 1.5; private th: { t: number; d: number; T: number } | null = null;
  private static SPOT = [6, 10, 14];
  constructor(r: () => number) { super(r); this.next(); }
  protected next(): void {
    this.call = Math.floor(this.r() * 3); this.liftAt = 1 + this.r() * 1.5; this.th = null; this.t = 0;
    this.status = `Versuch ${this.scores.length + 1} von 5: Ansage „${['Vorne', 'Mitte', 'Hinten'][this.call]}“ (${SetDrill.SPOT[this.call]} m)`;
    this.phase = 'play'; this.ready = true;
  }
  private dist(): number { return 4 + (this.aim + 1) / 2 * 12; }
  input(i: Input): void {
    if (i.k === 'aim') { this.aim = clamp(i.v, -1, 1); this.aimLabel = `Wurfweite ${this.dist().toFixed(1).replace('.', ',')} m`; return; }
    if (i.k !== 'go' || !this.ready || this.phase !== 'play') return;
    const d = this.dist();
    this.th = { t: this.t, d, T: 0.35 + d / 22 };
    this.phase = 'fly'; this.ready = false;
  }
  private liftH(t: number): number { const u = (t - this.liftAt) / 0.5; return u < 0 ? 0 : u < 1 ? Math.sin((u * Math.PI) / 2) * 1.4 : u < 1.6 ? 1.4 : Math.max(0, 1.4 - (u - 1.6) * 2); }
  step(dt: number): View {
    this.tick(dt);
    const spot = SetDrill.SPOT[this.call];
    if (this.phase === 'play' && this.t > this.liftAt + 1.6) this.finish(0, 'Zu spät: Der Springer ist schon wieder unten');
    let ball = { x: 60.2, y: -0.4, z: 1.9 };
    const th = this.th;
    if (th) {
      const u = clamp((this.t - th.t) / th.T, 0, 1);
      ball = { x: 60.2, y: -0.4 + th.d * u, z: 1.9 + Math.sin(Math.PI * u) * 1.5 + u * 1.2 };
      if (this.phase === 'fly' && u >= 1) {
        const arrive = this.t, peak = this.liftAt + 0.5 + 0.3;
        const dist = clamp(1 - Math.abs(th.d - spot) / 3, 0, 1), timing = clamp(1 - Math.abs(arrive - peak) / 0.45, 0, 1);
        this.finish(dist * (0.4 + 0.6 * timing), dist > 0.8 && timing > 0.7 ? 'Sauber gefangen!' : dist < 0.5 ? 'Weite passt nicht' : 'Timing nicht getroffen');
      }
    }
    const jumpers = SetDrill.SPOT.map((y, k) => ({ id: 'j' + k, n: [2, 4, 5][k] ?? 4, x: 60, y, lift: k === this.call ? this.liftH(this.t) : 0, arms: k === this.call && this.t > this.liftAt ? 1 : 0, face: { x: 60, y: -5 } }));
    return {
      figs: [{ id: 't', n: 2, x: 60, y: -1, face: { x: 60, y: 20 }, arms: this.phase === 'play' ? 1 : 0.4 }, ...jumpers.slice(0), ...SetDrill.SPOT.map((y, k) => ({ id: 'o' + k, n: [4, 5, 6][k], x: 61.6, y, bib: true, face: { x: 60, y } }))],
      ball,
      cam: { pos: { x: 50, y: -6, h: 6 }, look: { x: 60, y: 9, h: 1.5 } },
    };
  }
}

/* ---------- Set-Plays und Pod-Play: Spielzug-Gedächtnis ---------- */

export class SeqDrill extends Base {
  title: string; help: string; ctl: Ctl = 'seq';
  private seq: number[] = []; private shown = 0; private input_: number[] = []; private nums: number[];
  private pos: Record<number, { x: number; y: number }>;
  private kind: 'setplay' | 'pod';
  constructor(r: () => number, kind: 'setplay' | 'pod') {
    super(r);
    this.kind = kind;
    this.title = kind === 'setplay' ? 'Set-Play-Training: Spielzug merken' : 'Pod-Training: Abfolge der Pods';
    this.help = kind === 'setplay'
      ? 'Der Trainer zeigt die Passfolge des Spielzugs: Wer die Arme hebt, bekommt den Ball. Tippe danach die Nummern in derselben Reihenfolge. Jede Runde wird der Spielzug länger.'
      : 'Die Pods laufen in einer Reihenfolge an: Wer die Arme hebt, ist dran. Tippe die Nummern danach in derselben Reihenfolge. Jede Runde kommt ein Pod-Anlauf dazu.';
    this.nums = kind === 'setplay' ? [9, 10, 12, 13, 15, 11, 14] : [1, 2, 3, 4, 5, 6, 7, 8];
    this.options = [...this.nums];
    this.pos = Object.fromEntries(this.nums.map((n, k) => [n, kind === 'setplay'
      ? { x: 60 - 2 - k * 1.6, y: 35 + k * 3.4 }
      : { x: 58 - (k % 3) * 1.4, y: 22 + Math.floor(k / 3) * 9 + (k % 3) * 1.6 }]));
    this.next();
  }
  protected next(): void {
    const len = 3 + this.scores.length;
    this.seq = Array.from({ length: len }, () => this.nums[Math.floor(this.r() * this.nums.length)]);
    for (let k = 1; k < this.seq.length; k++) if (this.seq[k] === this.seq[k - 1]) this.seq[k] = this.nums[(this.nums.indexOf(this.seq[k]) + 1) % this.nums.length];
    this.shown = 0; this.input_ = []; this.t = 0;
    this.status = `Runde ${this.scores.length + 1} von 5: Merke dir die Abfolge (${len} Stationen)`;
    this.phase = 'play'; this.ready = false;
  }
  input(i: Input): void {
    if (i.k !== 'pick' || !this.ready || this.phase !== 'play') return;
    this.input_.push(i.v);
    const k = this.input_.length - 1;
    if (this.input_[k] !== this.seq[k]) { this.finish(k / this.seq.length, `Fehler an Stelle ${k + 1}: richtig war Nr. ${this.seq[k]}`); return; }
    if (this.input_.length === this.seq.length) this.finish(1, 'Alles richtig!');
  }
  step(dt: number): View {
    this.tick(dt);
    const per = 0.75;
    if (this.phase === 'play' && !this.ready) {
      this.shown = Math.floor(this.t / per);
      if (this.shown >= this.seq.length) { this.ready = true; this.status = `Jetzt du: ${this.seq.length} Nummern in der richtigen Reihenfolge`; }
    }
    const active = this.phase === 'play' && !this.ready ? this.seq[Math.floor(this.t / per)] : this.input_[this.input_.length - 1];
    const ballN = active ?? this.nums[0];
    const bp = this.pos[ballN];
    return {
      figs: this.nums.map(n => ({ id: 'n' + n, n, x: this.pos[n].x, y: this.pos[n].y, arms: n === active ? 1 : 0, face: { x: 70, y: this.pos[n].y } })),
      ball: { x: bp.x + 0.3, y: bp.y + 0.3, z: n2z(active) },
      // Alle Spieler im Bild, auch im Hochformat: Kamera weit genug hinten und hoch über der Reihe
      cam: this.kind === 'setplay' ? { pos: { x: 25, y: 45.2, h: 24 }, look: { x: 54.5, y: 45.2, h: 0 } } : { pos: { x: 26, y: 32, h: 24 }, look: { x: 57, y: 32, h: 0 } },
    };
  }
}
const n2z = (a: number | undefined) => (a ? 2.3 : 1);

/** Übung zu einem Trainingsbereich */
export function makeDrill(area: Area, seed: number): Drill {
  const r = rng(seed);
  switch (area) {
    case 'kick': return new KickDrill(r);
    case 'ball': return new PassDrill(r);
    case 'speed': return new SpeedDrill(r);
    case 'cond': return new CondDrill(r);
    case 'str': return new StrDrill(r);
    case 'contact': return new ContactDrill(r);
    case 'set': return new SetDrill(r);
    case 'setplay': return new SeqDrill(r, 'setplay');
    default: return new SeqDrill(r, 'pod');
  }
}

/** Trainingsleibchen für Gegenspieler und Partner */
export const BIB: Kit = { name: 'Leibchen', color: '#ff8a1f', ink: '#1a1a1a', edge: '#7a3c00' };
