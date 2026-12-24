import * as PIXI from 'pixi.js';
// Ohne eval/new Function: Pixi läuft auch unter strenger Content Security Policy (z. B. als gehostete Demo)
import '@pixi/unsafe-eval';
import { DEFAULT_KITS, H, W, clamp, type Kit, type MatchEvent, type MatchState, type TeamId, type Vec } from '@rugby/shared';

/** Was über dem Spielfeld eingezeichnet wird (Befehle, Reichweiten, Markierungen). */
export interface Overlay {
  selected: string[];
  hover: string | null;
  carrier: string | null;
  /** Gestrichelte/feste Pfeile für geplante Befehle */
  arrows: { from: Vec; to: Vec; color: number; dashed: boolean; zigzag?: boolean; pad?: number; dot?: boolean; target?: boolean }[];
  /** Reichweitenkreise in Metern */
  ranges: { at: Vec; r: number }[];
  /** Grün markierte mögliche Empfänger */
  targets: string[];
  /** Rot markierter Verteidiger im Kontakt */
  contactDef: string | null;
  /** Gruppen (Pods), die als Fläche hinterlegt werden */
  groups?: string[][];
  /** Am Ruck gebundene Spieler (grau gestrichelt) */
  bound?: string[];
  /** Erschöpfter Spieler im Abseits (orange markiert) */
  offside?: string | null;
  /** Abseits nach einem Kick (Law 10): Spieler vor dem Kicker */
  kickOff?: string[];
}

export interface RendererCallbacks {
  onPlayerTap(id: string, shift: boolean): void;
  onFieldDown(world: Vec): boolean;
  onDragSelect(screenRect: { ax: number; ay: number; bx: number; by: number }, shift: boolean, click: boolean): void;
  onHover(id: string | null): void;
  /** Mehrere Spieler liegen unter dem Tipp übereinander: Auswahl anbieten (Bildschirmposition im Spielfeld-Element) */
  onPlayerChoice?(ids: string[], at: { x: number; y: number }, shift: boolean): void;
  /** Zoomstufe hat sich geändert (1 = ganzes Feld) */
  onZoom?(z: number): void;
}

/** Größte Zoomstufe */
export const ZOOM_MAX = 4;
/** Ab so vielen Pixeln Bewegung mit gedrückter Taste bzw. Finger wird verschoben statt geklickt */
const PAN_START = 6;

interface Sprite {
  c: PIXI.Container;
  ring: PIXI.Graphics;
  body: PIXI.Graphics;
  txt: PIXI.Text;
}

interface Tween {
  o: Record<string, number>;
  from: Record<string, number>;
  to: Record<string, number>;
  ms: number;
  t: number;
  ease: (t: number) => number;
  res: () => void;
}

import { Officials, refKit } from './officials.ts';

const EASE = {
  lin: (t: number) => t,
  io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2),
  out: (t: number) => 1 - ((1 - t) ** 2),
  in: (t: number) => t * t,
};

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Zeichnet das Spielfeld mit PixiJS und spielt Ereignisse der Engine als Animation ab. */
export class PitchRenderer {
  app: PIXI.Application;
  private pitch = new PIXI.Graphics();
  private og = new PIXI.Graphics();
  private layer = new PIXI.Container();
  private ballG = new PIXI.Graphics();
  private S = 1; private OX = 0; private OY = 0; private R = 10;
  /** Zoom (1 = ganzes Feld) und Verschiebung in Bildschirmpixeln */
  private Z = 1; private PX = 0; private PY = 0;
  /** Aktive Finger/Zeiger für die Zwei-Finger-Geste */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; mx: number; my: number } | null = null;
  private sprites = new Map<string, Sprite>();
  private pos = new Map<string, { x: number; y: number; team: 'h' | 'g'; n: number; visible: boolean }>();
  private ball = { x: 0, y: 0, z: 0, held: null as string | null };
  /** Schiedsrichter (Law 6): folgt dem Ball wie im echten Spiel, nur zur Ansicht, nicht anklickbar */
  private officials = new Officials();
  private refG = new PIXI.Container();
  private refBody = new PIXI.Graphics();
  private refTxt: PIXI.Text | null = null;
  private refSet = false;
  private tweens: Tween[] = [];
  private overlay: Overlay = { selected: [], hover: null, carrier: null, arrows: [], ranges: [], targets: [], contactDef: null };
  private drag: { x1: number; y1: number; x2: number; y2: number; shift: boolean } | null = null;
  /** Feld wurde mit gedrückter Taste bzw. Finger verschoben: Loslassen ist dann kein Klick */
  private panMoved = false;
  private ro: ResizeObserver;
  private el: HTMLElement;
  private cb: RendererCallbacks;

  constructor(el: HTMLElement, cb: RendererCallbacks) {
    this.el = el;
    this.cb = cb;
    this.app = new PIXI.Application({ resizeTo: el, antialias: true, backgroundAlpha: 0, resolution: Math.min(2, devicePixelRatio || 1), autoDensity: true });
    el.prepend(this.app.view as HTMLCanvasElement);
    this.app.stage.addChild(this.pitch, this.og, this.layer, this.ballG);
    this.app.stage.eventMode = 'static';
    // Klick ins Feld zählt erst beim Loslassen: Wer gedrückt hält und zieht, verschiebt das Feld (wichtig beim Zoomen)
    this.app.stage.on('pointerdown', e => {
      if (e.target !== this.app.stage) return;
      this.drag = { x1: e.global.x, y1: e.global.y, x2: e.global.x, y2: e.global.y, shift: e.shiftKey };
    });
    this.app.stage.on('globalpointermove', e => { if (this.drag) { this.drag.x2 = e.global.x; this.drag.y2 = e.global.y; } });
    const end = () => {
      const d = this.drag; if (!d) return; this.drag = null;
      if (this.panMoved) return;
      if (this.cb.onFieldDown(this.toW(d.x1, d.y1))) return;
      this.cb.onDragSelect({ ax: d.x1, ay: d.y1, bx: d.x1, by: d.y1 }, d.shift, true);
    };
    this.app.stage.on('pointerup', end);
    this.app.stage.on('pointerupoutside', end);
    this.app.ticker.add(() => this.tick());
    // Zoom: Mausrad am Mauszeiger, Zwei-Finger-Geste (Pinch) zum Zoomen und Verschieben
    const cv = this.app.view as HTMLCanvasElement;
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    const pt = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    // Maus: mit rechter oder mittlerer Taste ziehen verschiebt das gezoomte Feld
    let pan: { x: number; y: number } | null = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    // Linke Maustaste bzw. ein Finger: gedrückt halten und ziehen verschiebt das Feld (ab PAN_START px Bewegung, dann kein Klick)
    let press: { x: number; y: number; last: { x: number; y: number } } | null = null;
    cv.addEventListener('pointerdown', e => {
      this.panMoved = false;
      if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) { pan = pt(e); this.drag = null; return; }
      if (e.pointerType === 'touch') this.touches.set(e.pointerId, pt(e));
      if ((e.pointerType !== 'mouse' || e.button === 0) && this.touches.size <= 1) { const p = pt(e); press = { x: p.x, y: p.y, last: p }; }
      else press = null;
      this.startPinch();
    });
    const panMove = (e: PointerEvent) => {
      if (press && this.touches.size <= 1) {
        const p = pt(e);
        if (!this.panMoved && Math.hypot(p.x - press.x, p.y - press.y) >= PAN_START) this.panMoved = true;
        if (this.panMoved) { this.PX += p.x - press.last.x; this.PY += p.y - press.last.y; this.layout(); }
        press.last = p;
        return;
      }
      if (!pan) return;
      const p = pt(e);
      this.PX += p.x - pan.x; this.PY += p.y - pan.y; pan = p;
      this.layout();
    };
    const panEnd = () => { pan = null; press = null; };
    window.addEventListener('pointermove', panMove);
    window.addEventListener('pointerup', panEnd);
    this.unlisten = () => { window.removeEventListener('pointermove', panMove); window.removeEventListener('pointerup', panEnd); };
    cv.addEventListener('pointermove', e => {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, pt(e));
      this.movePinch();
    });
    const lift = (e: PointerEvent) => { this.touches.delete(e.pointerId); this.pinch = null; this.startPinch(); };
    cv.addEventListener('pointerup', lift);
    cv.addEventListener('pointercancel', lift);
    this.ro = new ResizeObserver(() => { this.app.resize(); this.layout(); });
    this.ro.observe(el);
  }

  private unlisten = () => {};

  destroy(): void {
    this.unlisten();
    this.ro.disconnect();
    this.app.destroy(true, { children: true });
  }

  /* ---------- Koordinaten ---------- */

  /** Zweite Halbzeit: Seitenwechsel, das Feld wird gespiegelt dargestellt (Heim spielt nach links) */
  private flip = false;

  /** Trikotfarben beider Teams (Vereinsfarben, bei Gleichheit Ausweichtrikot) */
  private kits: { h: Kit; g: Kit } = DEFAULT_KITS;
  private fansOf: TeamId = 'h';
  setKits(k: { h: Kit; g: Kit }, home: TeamId = 'h'): void {
    if (k === this.kits && home === this.fansOf) return;
    this.kits = k; this.fansOf = home;
    if (this.fans) this.fans.text = `HEIMFANS ${k[home].name.toUpperCase()}`;
    for (const id of this.pos.keys()) this.drawPlayer(id);
    this.drawRef();
  }

  setFlip(f: boolean): void {
    if (this.flip === f) return;
    this.flip = f;
    this.layout();
  }

  toS(x: number, y: number): [number, number] { return [this.OX + (this.flip ? W - x : x) * this.S, this.OY + y * this.S]; }
  toW(sx: number, sy: number): Vec { const x = (sx - this.OX) / this.S; return { x: this.flip ? W - x : x, y: (sy - this.OY) / this.S }; }

  /** Spieler-IDs innerhalb eines Bildschirm-Rechtecks (Auswahlrahmen). */
  idsInRect(r: { ax: number; ay: number; bx: number; by: number }, team: 'h' | 'g'): string[] {
    const out: string[] = [];
    for (const [id, p] of this.pos) {
      if (p.team !== team || !p.visible) continue;
      const [sx, sy] = this.toS(p.x, p.y);
      if (sx >= r.ax && sx <= r.bx && sy >= r.ay && sy <= r.by) out.push(id);
    }
    return out;
  }

  /* ---------- Zustand ---------- */

  /** Positionen sofort auf den Spielstand setzen (ohne Animation). */
  sync(s: MatchState): void {
    for (const p of s.players) this.pos.set(p.id, { x: p.x, y: p.y, team: p.team, n: p.n, visible: !p.off });
    this.ball.held = s.ball.held;
    this.ball.x = s.ball.x; this.ball.y = s.ball.y; this.ball.z = 0;
    // Laufende Animationen sofort beenden: Wer auf sie wartet (die Szene, die gerade abgespielt wird), läuft weiter,
    // sonst bliebe „Aktion läuft …“ nach einem Wechsel der Ansicht (Zuschauen, Selbst spielen) für immer stehen
    const open = this.tweens.splice(0);
    for (const t of open) t.res();
    this.layout();
  }

  /** Legt fehlende Spieler an (erstes Update), ohne vorhandene Positionen zu verändern. */
  ensure(s: MatchState): void {
    let added = false;
    if (!this.pos.size && s.clock?.half === 2) this.flip = true;
    for (const p of s.players) if (!this.pos.has(p.id)) { this.pos.set(p.id, { x: p.x, y: p.y, team: p.team, n: p.n, visible: !p.off }); added = true; }
    if (added) this.layout();
  }

  setOverlay(o: Overlay): void { this.overlay = o; }

  /* ---------- Ereignisse abspielen ---------- */

  private tween(o: Record<string, number>, to: Record<string, number>, ms: number, ease: (t: number) => number = EASE.io): Promise<void> {
    ms *= reduceMotion() ? 0.35 : 1;
    if (ms <= 1) { Object.assign(o, to); return Promise.resolve(); }
    return new Promise(res => {
      const from: Record<string, number> = {};
      for (const k in to) from[k] = o[k];
      this.tweens.push({ o, from, to, ms, t: 0, ease, res });
    });
  }

  async anim(ev: Extract<MatchEvent, { type: 'anim' }>): Promise<void> {
    const ease = EASE[ev.ease ?? 'io'];
    const jobs: Promise<void>[] = [];
    for (const m of ev.moves) {
      const p = this.pos.get(m.id);
      if (p) jobs.push(this.tween(p as unknown as Record<string, number>, { x: m.x, y: m.y }, ev.ms, ease));
    }
    if (ev.ball) {
      this.ball.held = null;
      const b = this.ball as unknown as Record<string, number>;
      jobs.push(this.tween(b, { x: ev.ball.x, y: ev.ball.y }, ev.ms, EASE.lin));
      if (ev.ball.h > 0) jobs.push(this.tween(b, { z: ev.ball.h }, ev.ms / 2, EASE.out).then(() => this.tween(b, { z: 0 }, ev.ms / 2, EASE.in)));
    }
    await Promise.all(jobs);
  }

  hold(ev: Extract<MatchEvent, { type: 'hold' }>): void {
    this.ball.held = ev.id;
    this.ball.z = 0;
    if (!ev.id && ev.x !== undefined && ev.y !== undefined) { this.ball.x = ev.x; this.ball.y = ev.y; }
  }

  off(ev: Extract<MatchEvent, { type: 'off' }>): void {
    const p = this.pos.get(ev.id);
    if (!p) return;
    p.visible = ev.off === 0;
    if (ev.x !== undefined && ev.y !== undefined) { p.x = ev.x; p.y = ev.y; }
  }

  /* ---------- Zeichnen ---------- */

  private tick(): void {
    const dt = this.app.ticker.deltaMS;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const w = this.tweens[i];
      w.t = Math.min(1, w.t + dt / w.ms);
      const k = w.ease(w.t);
      for (const key in w.to) w.o[key] = w.from[key] + (w.to[key] - w.from[key]) * k;
      if (w.t >= 1) { this.tweens.splice(i, 1); w.res(); }
    }
    this.render();
  }

  /* ---------- Zoom ---------- */

  /** Zoomt um factor, der Punkt (sx, sy) auf dem Bildschirm bleibt dabei stehen. */
  zoomAt(factor: number, sx: number, sy: number): void {
    const w = this.app.screen.width, h = this.app.screen.height;
    if (!w || !h) return;
    const S0 = Math.min(w / (W + 4), h / (H + 14));
    const z = clamp(this.Z * factor, 1, ZOOM_MAX);
    if (z === this.Z) return;
    const S = S0 * this.Z, Sn = S0 * z;
    const ox = sx - (sx - this.OX) * (Sn / S), oy = sy - (sy - this.OY) * (Sn / S);
    this.Z = z;
    this.PX = ox - (w - W * Sn) / 2;
    this.PY = oy - (h - H * Sn) / 2;
    this.layout();
    this.cb.onZoom?.(this.Z);
  }

  /** Zoom über die Knöpfe: um die Bildmitte */
  zoomBy(factor: number): void { this.zoomAt(factor, this.app.screen.width / 2, this.app.screen.height / 2); }

  /** Zurück zum ganzen Feld */
  resetZoom(): void { this.Z = 1; this.PX = 0; this.PY = 0; this.layout(); this.cb.onZoom?.(1); }

  private startPinch(): void {
    if (this.touches.size !== 2) { this.pinch = null; return; }
    const [a, b] = [...this.touches.values()];
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    // Zwei Finger: keine Auswahl per Rahmen
    this.drag = null;
  }

  private movePinch(): void {
    const p = this.pinch;
    if (!p || this.touches.size !== 2) return;
    const [a, b] = [...this.touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // Verschieben mit zwei Fingern, dann zoomen um die Fingermitte
    this.PX += mx - p.mx; this.PY += my - p.my;
    this.layout();
    this.zoomAt(d / p.d, mx, my);
    this.pinch = { d, mx, my };
    this.drag = null;
  }

  /** Tipp auf einen Spieler: Liegen mehrere fast übereinander, wird gefragt, welcher gemeint ist. */
  private tapAt(id: string, gx: number, gy: number, shift: boolean): void {
    if (this.touches.size > 1 || this.panMoved) return;
    const near: { id: string; d: number }[] = [];
    for (const [pid, p] of this.pos) {
      if (!p.visible) continue;
      const [sx, sy] = this.toS(p.x, p.y), d = Math.hypot(sx - gx, sy - gy);
      if (d <= this.R) near.push({ id: pid, d });
    }
    if (near.length > 1 && this.cb.onPlayerChoice) {
      near.sort((a, b) => a.d - b.d);
      return this.cb.onPlayerChoice(near.map(n => n.id), { x: gx, y: gy }, shift);
    }
    this.cb.onPlayerTap(id, shift);
  }

  private layout(): void {
    const w = this.app.screen.width, h = this.app.screen.height;
    if (!w || !h) return;
    // Seitlich mehr Platz hinter den Seitenlinien (je 7 m), damit Kicks ins Aus gut platziert werden können
    const S0 = Math.min(w / (W + 4), h / (H + 14));
    this.S = S0 * this.Z;
    // Beim Zoomen darf das Feld nicht aus dem Bild rutschen: Verschiebung begrenzen
    const fw = (W + 4) * this.S, fh = (H + 14) * this.S;
    const mx = Math.max(0, (fw - w) / 2), my = Math.max(0, (fh - h) / 2);
    this.PX = clamp(this.PX, -mx, mx); this.PY = clamp(this.PY, -my, my);
    this.OX = (w - W * this.S) / 2 + this.PX;
    this.OY = (h - H * this.S) / 2 + this.PY;
    this.R = clamp(this.S * 1.15, 7, 16);
    this.drawPitch();
    for (const id of this.pos.keys()) this.drawPlayer(id);
    this.drawRef();
    this.drawBall();
    this.app.stage.hitArea = new PIXI.Rectangle(0, 0, w, h);
  }

  /** Heimfans: Tribüne hinter dem linken Malfeld (im Stadion fest, also immer links auf dem Bildschirm) */
  private fans: PIXI.Text | null = null;

  private drawPitch(): void {
    const g = this.pitch, S = this.S, OX = this.OX, OY = this.OY;
    g.clear();
    if (!this.fans) {
      this.fans = new PIXI.Text(`HEIMFANS ${this.kits[this.fansOf].name.toUpperCase()}`, { fontFamily: 'Barlow Condensed, Arial Narrow, Arial', fontWeight: '700', fontSize: 13, fill: 0xffd0d4, letterSpacing: 2 });
      this.fans.anchor.set(0.5); this.fans.rotation = -Math.PI / 2; this.fans.alpha = 0.75;
      this.app.stage.addChildAt(this.fans, 1);
    }
    { const [fx, fy] = this.toS(this.flip ? W - 5 : 5, H / 2); this.fans.position.set(fx, fy); }
    g.beginFill(0x1f5a2b); g.drawRect(0, 0, this.app.screen.width, this.app.screen.height); g.endFill();
    for (let i = 0; i < 12; i++) { g.beginFill(i % 2 ? 0x2f7f3c : 0x358b43); g.drawRect(OX + i * 10 * S, OY, 10 * S, H * S); g.endFill(); }
    g.beginFill(0x0b2a12, 0.2); g.drawRect(OX, OY, 10 * S, H * S); g.drawRect(OX + 110 * S, OY, 10 * S, H * S); g.endFill();
    const L = (x1: number, y1: number, x2: number, y2: number, a = 0.9, w = 2) => {
      g.lineStyle(w, 0xffffff, a);
      const p = this.toS(x1, y1), q = this.toS(x2, y2);
      g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]);
    };
    const D = (x1: number, y1: number, x2: number, y2: number, a = 0.55) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      for (let k = 0; k < len; k += 2.6) {
        const e = Math.min(k + 1.4, len);
        L(x1 + ((x2 - x1) * k) / len, y1 + ((y2 - y1) * k) / len, x1 + ((x2 - x1) * e) / len, y1 + ((y2 - y1) * e) / len, a, 1.5);
      }
    };
    L(0, 0, W, 0); L(0, H, W, H); L(0, 0, 0, H); L(W, 0, W, H);
    for (const x of [10, 110]) L(x, 0, x, H, 0.95, 2.5);
    for (const x of [32, 60, 88]) L(x, 0, x, H);
    for (const x of [50, 70]) D(x, 0, x, H);
    for (const x of [15, 105]) D(x, 0, x, H, 0.35);
    for (const y of [5, 15, 55, 65]) D(10, y, 110, y, 0.25);
    for (const x of [10, 110]) {
      L(x, 32.2, x, 37.8, 1, 4);
      g.lineStyle(0); g.beginFill(0xffffff);
      for (const y of [32.2, 37.8]) { const p = this.toS(x, y); g.drawCircle(p[0], p[1], 3.5); }
      g.endFill();
    }
    g.lineStyle(0);
  }

  private drawPlayer(id: string): void {
    const p = this.pos.get(id)!;
    let sp = this.sprites.get(id);
    if (!sp) {
      const c = new PIXI.Container(), ring = new PIXI.Graphics(), body = new PIXI.Graphics();
      const txt = new PIXI.Text(String(p.n), { fontFamily: 'Barlow Condensed, Arial Narrow, Arial', fontWeight: '700', fontSize: 12, fill: 0xffffff });
      txt.anchor.set(0.5, 0.52);
      c.addChild(ring, body, txt);
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', e => this.tapAt(id, e.global.x, e.global.y, e.shiftKey));
      c.on('pointerover', () => this.cb.onHover(id));
      c.on('pointerout', () => this.cb.onHover(null));
      this.layer.addChild(c);
      sp = { c, ring, body, txt };
      this.sprites.set(id, sp);
    }
    const sh = String((p as { shirt?: number }).shirt ?? p.n);
    if (sp.txt.text !== sh) sp.txt.text = sh;
    const R = this.R, home = p.team === 'h', b = sp.body;
    b.clear();
    b.beginFill(0x000000, 0.28); b.drawEllipse(R * 0.15, R * 0.3, R, R * 0.85); b.endFill();
    const kit = this.kits[home ? 'h' : 'g'], hex = (c: string) => parseInt(c.slice(1), 16);
    b.lineStyle(2, hex(kit.edge), 1); b.beginFill(hex(kit.color)); b.drawCircle(0, 0, R); b.endFill();
    sp.ring.clear(); sp.ring.lineStyle(3, 0xffd23f, 1); sp.ring.drawCircle(0, 0, R + 4.5);
    sp.txt.style.fontSize = Math.round(R * 1.25);
    sp.txt.style.fill = hex(kit.ink);
    sp.c.hitArea = new PIXI.Circle(0, 0, R + 6);
  }

  private drawBall(): void {
    const g = this.ballG, R = this.R;
    g.clear();
    g.lineStyle(1.5, 0x3b2412, 1); g.beginFill(0xd08a45); g.drawEllipse(0, 0, R * 0.62, R * 0.42); g.endFill();
    g.lineStyle(1.2, 0xffffff, 0.9); g.moveTo(-R * 0.28, 0); g.lineTo(R * 0.28, 0);
  }

  private render(): void {
    const o = this.overlay;
    for (const [id, p] of this.pos) {
      const sp = this.sprites.get(id);
      if (!sp) continue;
      const [sx, sy] = this.toS(p.x, p.y);
      sp.c.position.set(sx, sy);
      sp.c.visible = p.visible;
      const on = o.selected.includes(id);
      sp.ring.visible = on || o.hover === id;
      sp.ring.alpha = on ? 1 : 0.45;
    }
    let bx = this.ball.x, by = this.ball.y;
    const h = this.ball.held ? this.pos.get(this.ball.held) : null;
    if (h) { bx = h.x + 0.9; by = h.y - 0.9; }
    const [sx, sy] = this.toS(bx, by);
    this.ballG.position.set(sx, sy - this.ball.z * this.R * 1.6);
    this.ballG.scale.set(1 + this.ball.z * 0.6);
    // Schiedsrichter: Angriffsrichtung nach Ballbesitz (Heim greift nach +x an)
    const dir = h ? (h.team === 'h' ? 1 : -1) : null;
    this.officials.update({ x: bx, y: by }, dir, this.app.ticker.deltaMS / 1000, !this.refSet);
    this.refSet = true;
    const [rx, ry] = this.toS(this.officials.ref.x, this.officials.ref.y);
    this.refG.position.set(rx, ry);
    this.drawOverlay();
  }

  /** Schiedsrichter-Figur: kleiner Kreis in der Schiedsrichterfarbe mit Pfeife-Kürzel */
  private drawRef(): void {
    const R = this.R * 0.72, k = refKit(this.kits), hex = (c: string) => parseInt(c.slice(1), 16), b = this.refBody;
    if (!this.refG.parent) { this.refG.addChild(b); this.layer.addChildAt(this.refG, 0); this.refG.eventMode = 'none'; }
    b.clear();
    b.beginFill(0x000000, 0.28); b.drawEllipse(R * 0.15, R * 0.3, R, R * 0.85); b.endFill();
    b.lineStyle(2, hex(k.edge), 1); b.beginFill(hex(k.color)); b.drawCircle(0, 0, R); b.endFill();
    if (!this.refTxt) { this.refTxt = new PIXI.Text('SR', { fontFamily: 'Barlow Condensed, Arial Narrow, Arial', fontWeight: '700', fontSize: 10, fill: 0xffffff }); this.refTxt.anchor.set(0.5, 0.52); this.refG.addChild(this.refTxt); }
    this.refTxt.style.fontSize = Math.round(R * 1.05);
    this.refTxt.style.fill = hex(k.ink);
  }

  /** Aktuelle Lage für die 3D-Ansicht: Spieler und Ball (z = Bogenhöhe wie in der Engine), Ballträger */
  snapshot(): { players: { id: string; team: 'h' | 'g'; n: number; x: number; y: number; on: boolean }[]; ball: { x: number; y: number; z: number }; held: string | null } {
    const players = [...this.pos].map(([id, p]) => ({ id, team: p.team, n: p.n, x: p.x, y: p.y, on: p.visible }));
    const h = this.ball.held ? this.pos.get(this.ball.held) : undefined;
    return { players, ball: h ? { x: h.x, y: h.y, z: 0 } : { x: this.ball.x, y: this.ball.y, z: this.ball.z }, held: h ? this.ball.held : null };
  }

  private posOf(id: string): Vec | null { const p = this.pos.get(id); return p ? { x: p.x, y: p.y } : null; }

  private drawOverlay(): void {
    const g = this.og, o = this.overlay, R = this.R;
    g.clear();
    for (const grp of o.groups ?? []) {
      const ps = grp.map(id => this.posOf(id)).filter((p): p is Vec => !!p);
      if (ps.length < 2) continue;
      const pts = ps.map(p => this.toS(p.x, p.y));
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const rad = Math.max(...pts.map(p => Math.hypot(p[0] - cx, p[1] - cy))) + R + 6;
      g.lineStyle(2, 0xffd23f, 0.55); g.beginFill(0xffd23f, 0.1); g.drawCircle(cx, cy, rad); g.endFill();
    }
    for (const a of o.arrows) {
      const [x1, y1] = this.toS(a.from.x, a.from.y), [x2, y2] = this.toS(a.to.x, a.to.y);
      if (a.zigzag) this.zig(x1, y1, x2, y2, a.color); else this.arrow(x1, y1, x2, y2, a.color, a.dashed, a.pad ?? 0);
      if (a.dot) { g.lineStyle(2, a.color, 1); g.beginFill(a.color, 0.25); g.drawCircle(x2, y2, 6); g.endFill(); }
      if (a.target) { g.lineStyle(2, a.color, 1); g.drawCircle(x2, y2, 8); }
    }
    if (o.ranges.length) {
      g.lineStyle(1.5, 0xffd23f, 0.7); g.beginFill(0xffd23f, 0.07);
      for (const r of o.ranges) { const [x, y] = this.toS(r.at.x, r.at.y); g.drawCircle(x, y, r.r * this.S); }
      g.endFill();
    }
    if (o.targets.length) {
      g.lineStyle(2.5, 0x9be564, 0.95);
      for (const id of o.targets) { const p = this.posOf(id); if (p) { const [x, y] = this.toS(p.x, p.y); g.drawCircle(x, y, R + 7); } }
    }
    for (const id of o.bound ?? []) {
      const p = this.posOf(id);
      if (!p) continue;
      const [x, y] = this.toS(p.x, p.y), r = R + 4;
      g.lineStyle(2, 0xc8ccd2, 0.9);
      for (let k = 0; k < 8; k++) { const a0 = (k / 8) * Math.PI * 2; g.moveTo(x + r * Math.cos(a0), y + r * Math.sin(a0)); g.arc(x, y, r, a0, a0 + Math.PI / 8); }
    }
    for (const id of [...(o.offside ? [o.offside] : []), ...(o.kickOff ?? [])]) {
      const p = this.posOf(id);
      if (p) { const [x, y] = this.toS(p.x, p.y); g.lineStyle(2.5, 0xff9a2e, 0.95); g.drawCircle(x, y, R + 6); }
    }
    if (o.contactDef) {
      const p = this.posOf(o.contactDef);
      if (p) { const [x, y] = this.toS(p.x, p.y); g.lineStyle(3, 0xff4d4d, 0.95); g.drawCircle(x, y, R + 5); }
    }
  }

  private arrow(x1: number, y1: number, x2: number, y2: number, col: number, dashed: boolean, pad: number): void {
    const g = this.og, R = this.R, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < R + 12) return;
    const ux = dx / len, uy = dy / len, ex = x2 - ux * pad, ey = y2 - uy * pad, L = len - pad;
    g.lineStyle(2.5, col, 0.95);
    if (dashed) {
      for (let k = R + 2; k < L - 10; k += 11) { const e = Math.min(k + 6, L - 10); g.moveTo(x1 + ux * k, y1 + uy * k); g.lineTo(x1 + ux * e, y1 + uy * e); }
    } else { g.moveTo(x1 + ux * (R + 2), y1 + uy * (R + 2)); g.lineTo(ex - ux * 9, ey - uy * 9); }
    g.lineStyle(0); g.beginFill(col, 0.95);
    g.drawPolygon([ex, ey, ex - ux * 12 - uy * 6, ey - uy * 12 + ux * 6, ex - ux * 12 + uy * 6, ey - uy * 12 - ux * 6]);
    g.endFill();
  }

  private zig(x1: number, y1: number, x2: number, y2: number, col: number): void {
    const g = this.og, R = this.R, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < R + 14) return;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, s0 = R + 2, e0 = len - 12;
    g.lineStyle(2.5, col, 0.95); g.moveTo(x1 + ux * s0, y1 + uy * s0);
    let i = 0;
    for (let k = s0 + 9; k < e0; k += 9) { const o = (i++ % 2 ? -1 : 1) * 5; g.lineTo(x1 + ux * k + nx * o, y1 + uy * k + ny * o); }
    g.lineTo(x1 + ux * e0, y1 + uy * e0);
    g.lineStyle(0); g.beginFill(col, 0.95);
    g.drawPolygon([x2, y2, x2 - ux * 12 - uy * 6, y2 - uy * 12 + ux * 6, x2 - ux * 12 + uy * 6, y2 - uy * 12 - ux * 6]);
    g.endFill();
  }
}
