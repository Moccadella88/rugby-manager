/**
 * Arcade-Idle-Spielfeld (Imbiss und Festzelt): Stationen stellen von selbst her, die Spielfigur holt die Ware
 * und bringt sie zu den Gästen (Theke bzw. Tische). Aushilfen arbeiten selbstständig mit.
 * Reine Logik ohne DOM, gezeichnet wird in drawArcade.
 */
import type { ArcadeConfig, ArcadeItem } from '@rugby/shared';

export const W = 360, H = 600;

export interface Station { item: ArcadeItem; x: number; y: number; stock: number; max: number; t: number }
export interface Spot { x: number; y: number; order: string[] | null; total: number; value: number; patience: number; max: number; next: number; face: string; mood: number }
export interface Walker { x: number; y: number; tx: number; ty: number; carry: string[]; cap: number; speed: number; tick: number; dir: number; moving: boolean }
export interface Helper extends Walker { spot: number; want: string[] }
export interface Pop { x: number; y: number; text: string; t: number; good: boolean }

export interface ArcadeWorld {
  cfg: ArcadeConfig;
  time: number; served: number; missed: number; coins: number; over: boolean;
  stations: Station[]; spots: Spot[]; player: Walker; helpers: Helper[]; pops: Pop[];
  /** Laufbereich der Figuren */
  area: { x0: number; y0: number; x1: number; y1: number };
  rng: number;
}

const FACES_IMBISS = ['🧑', '👩', '🧔', '👱', '👨‍🦰', '👩‍🦱', '🧒', '👴', '👵', '🧑‍🦱'];
const FACES_FEST = ['🧔', '👨', '👩', '👱‍♀️', '👨‍🦳', '👩‍🦰', '🧑‍🦰', '👴'];

const rand = (w: ArcadeWorld): number => { w.rng = (Math.imul(w.rng ^ (w.rng >>> 15), 2246822519) + 0x6d2b79f5) >>> 0; return (w.rng >>> 8) / 16777216; };
const dist = (a: { x: number; y: number }, x: number, y: number) => Math.hypot(a.x - x, a.y - y);

/** Wo die Figur stehen muss, um an einer Station zu holen bzw. eine Ausgabestelle zu bedienen */
export const stationStand = (w: ArcadeWorld, s: Station) => ({ x: s.x, y: s.y + (w.cfg.id === 'fest' ? 50 : 52) });
export const spotStand = (w: ArcadeWorld, p: Spot) => w.cfg.id === 'fest' ? { x: p.x, y: p.y - 34 } : { x: p.x, y: 292 };
const PICK_R = 34, SERVE_R = 40;

export function createWorld(cfg: ArcadeConfig, seed = Date.now()): ArcadeWorld {
  const n = cfg.items.length, fest = cfg.id === 'fest';
  const stations: Station[] = cfg.items.map((item, i) => ({ item, x: n === 1 ? W / 2 : 46 + i * ((W - 92) / (n - 1)), y: fest ? 64 : 70, stock: 2, max: 6 + Math.round((1 / cfg.cookFactor - 1) * 6), t: 0 }));
  const spots: Spot[] = [];
  if (fest) {
    const cols = cfg.spots >= 12 ? 3 : 2, rows = Math.ceil(cfg.spots / cols);
    for (let i = 0; i < cfg.spots; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const gap = rows > 1 ? (H - 60 - 210) / (rows - 1) : 0;
      spots.push({ x: cols === 3 ? 70 + c * 110 : 95 + c * 170, y: 210 + r * gap, order: null, total: 0, value: 0, patience: 0, max: 1, next: 0, face: '', mood: 1 });
    }
  } else {
    for (let i = 0; i < cfg.spots; i++) spots.push({ x: cfg.spots === 1 ? W / 2 : 50 + i * ((W - 100) / (cfg.spots - 1)), y: 352, order: null, total: 0, value: 0, patience: 0, max: 1, next: 0, face: '', mood: 1 });
  }
  const area = fest ? { x0: 18, y0: 112, x1: W - 18, y1: H - 18 } : { x0: 18, y0: 118, x1: W - 18, y1: 296 };
  const walker = (x: number, y: number, cap: number, speed: number): Walker => ({ x, y, tx: x, ty: y, carry: [], cap, speed, tick: 0, dir: 1, moving: false });
  const w: ArcadeWorld = {
    cfg, time: 0, served: 0, missed: 0, coins: 0, over: false, stations, spots,
    player: walker(W / 2, fest ? 150 : 200, cfg.carry, cfg.speed),
    helpers: Array.from({ length: cfg.helpers }, (_, i) => ({ ...walker(80 + i * 200, fest ? 150 : 220, 3, cfg.speed * 0.7), spot: -1, want: [] })),
    pops: [], area, rng: seed >>> 0 || 1,
  };
  spots.forEach(s => { s.next = 0.4 + rand(w) * (fest ? spots.length * 0.9 : 2.5); });
  return w;
}

/** Ziel der Spielfigur (Fingertipp, Maus oder Pfeiltasten) */
export function setTarget(w: ArcadeWorld, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (!Number.isFinite(w.player.x) || !Number.isFinite(w.player.y)) { w.player.x = W / 2; w.player.y = (w.area.y0 + w.area.y1) / 2; }
  w.player.tx = Math.max(w.area.x0, Math.min(w.area.x1, x));
  w.player.ty = Math.max(w.area.y0, Math.min(w.area.y1, y));
}

function newOrder(w: ArcadeWorld, s: Spot): void {
  const items = w.cfg.items, fest = w.cfg.id === 'fest';
  const n = fest ? 1 + Math.floor(rand(w) * Math.min(4, 2 + w.cfg.level)) : 1 + Math.floor(rand(w) * Math.min(3, 1 + Math.ceil(w.cfg.level / 2)));
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    // Im Festzelt ist Bier der Renner, im Imbiss alles gleich verteilt (neuere Gerichte etwas seltener)
    const k = fest ? (rand(w) < 0.65 ? 0 : Math.floor(rand(w) * items.length)) : Math.floor(Math.pow(rand(w), 1.15) * items.length);
    order.push(items[k].id);
  }
  order.sort();
  s.order = order;
  s.total = order.length;
  s.value = order.reduce((a, id) => a + (items.find(i => i.id === id)?.price ?? 1), 0);
  s.max = w.cfg.patience + order.length * 3;
  s.patience = s.max;
  s.face = (fest ? FACES_FEST : FACES_IMBISS)[Math.floor(rand(w) * (fest ? FACES_FEST : FACES_IMBISS).length)];
}

function moveWalker(w: ArcadeWorld, m: Walker, dt: number): void {
  const dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy);
  // Mit voller Ladung etwas langsamer
  const v = Math.max(0, m.speed * (1 - 0.04 * Math.min(m.carry.length, 8)) * dt);
  m.moving = d > 1;
  if (d <= v || d < 1e-6) { m.x = m.tx; m.y = m.ty; } else { m.x += (dx / d) * v; m.y += (dy / d) * v; if (Math.abs(dx) > 2) m.dir = dx > 0 ? 1 : -1; }
}

/** Holen an Stationen in Reichweite; only: nur diese Waren */
function pickUp(w: ArcadeWorld, m: Walker, only?: string[]): void {
  if (m.tick > 0 || m.carry.length >= m.cap) return;
  for (const s of w.stations) {
    const p = stationStand(w, s);
    if (s.stock > 0 && dist(m, p.x, p.y) < PICK_R && (!only || only.includes(s.item.id))) {
      s.stock--; m.carry.push(s.item.id); m.tick = 0.16;
      if (only) only.splice(only.indexOf(s.item.id), 1);
      return;
    }
  }
}

/** Ausgeben an Gäste in Reichweite */
function serve(w: ArcadeWorld, m: Walker, onlySpot?: number): void {
  if (m.tick > 0 || !m.carry.length) return;
  for (let i = 0; i < w.spots.length; i++) {
    const s = w.spots[i];
    if (!s.order || (onlySpot !== undefined && onlySpot !== i)) continue;
    const p = spotStand(w, s);
    if (dist(m, p.x, p.y) > SERVE_R) continue;
    const k = s.order.findIndex(it => m.carry.includes(it));
    if (k < 0) continue;
    const it = s.order[k];
    s.order.splice(k, 1);
    m.carry.splice(m.carry.lastIndexOf(it), 1);
    m.tick = 0.13;
    if (!s.order.length) {
      const sum = s.value;
      const tip = 0.8 + 0.5 * (s.patience / s.max);
      const coins = Math.max(1, Math.round(sum * tip));
      w.coins += coins; w.served++;
      w.pops.push({ x: s.x, y: s.y - 30, text: `+${coins} 🪙`, t: 1.2, good: true });
      s.order = null; s.mood = 1; s.next = 1.2 + rand(w) * 3;
    }
    return;
  }
}

function helperStep(w: ArcadeWorld, h: Helper, dt: number): void {
  // Auftrag wählen: Gast mit offener Bestellung, den keine andere Aushilfe bedient
  const taken = new Set(w.helpers.filter(o => o !== h).map(o => o.spot));
  if (h.spot >= 0 && !w.spots[h.spot].order) { h.spot = -1; h.want = []; }
  if (h.spot < 0) {
    let best = -1, bp = Infinity;
    w.spots.forEach((s, i) => { if (s.order && !taken.has(i) && s.patience < bp) { bp = s.patience; best = i; } });
    if (best >= 0) {
      h.spot = best;
      const need = [...w.spots[best].order!];
      for (const it of h.carry) { const k = need.indexOf(it); if (k >= 0) need.splice(k, 1); }
      h.want = need.slice(0, Math.max(0, h.cap - h.carry.length));
    }
  }
  if (h.spot < 0) {
    // Nichts zu tun: mit leeren Händen zurück in die Mitte
    h.tx = W / 2 + (w.helpers.indexOf(h) ? 60 : -60); h.ty = w.cfg.id === 'fest' ? 150 : 200;
  } else if (h.want.length) {
    const st = w.stations.find(s => s.item.id === h.want[0])!;
    const p = stationStand(w, st);
    h.tx = p.x + (w.helpers.indexOf(h) ? 10 : -10); h.ty = p.y;
    pickUp(w, h, h.want);
  } else {
    const p = spotStand(w, w.spots[h.spot]);
    h.tx = p.x; h.ty = p.y;
    serve(w, h, h.spot);
    if (w.spots[h.spot].order && !w.spots[h.spot].order!.some(it => h.carry.includes(it)) && dist(h, p.x, p.y) < SERVE_R) {
      // Ware fehlt noch: nachholen
      const need = [...w.spots[h.spot].order!];
      h.want = need.slice(0, Math.max(0, h.cap - h.carry.length));
      if (!h.want.length) { h.carry = []; h.spot = -1; }
    }
  }
  moveWalker(w, h, dt);
}

/** Einen Zeitschritt weiterrechnen (Sekunden) */
export function step(w: ArcadeWorld, dt: number): void {
  if (w.over || !(dt > 0)) return;
  w.time += dt;
  if (w.time >= w.cfg.seconds) { w.over = true; return; }
  for (const s of w.stations) {
    if (s.stock >= s.max) { s.t = 0; continue; }
    s.t += dt / (s.item.time * w.cfg.cookFactor);
    while (s.t >= 1 && s.stock < s.max) { s.t -= 1; s.stock++; }
  }
  // In den letzten Sekunden kommen keine neuen Gäste mehr
  const late = w.cfg.seconds - w.time < 6;
  for (const s of w.spots) {
    if (s.order) {
      s.patience -= dt;
      if (s.patience <= 0) {
        w.missed++; w.pops.push({ x: s.x, y: s.y - 30, text: '😠', t: 1.2, good: false });
        s.order = null; s.next = 1.5 + rand(w) * 2.5;
      }
    } else if (!late) {
      s.next -= dt;
      if (s.next <= 0) newOrder(w, s);
    }
  }
  const p = w.player;
  p.tick = Math.max(0, p.tick - dt);
  moveWalker(w, p, dt);
  pickUp(w, p);
  serve(w, p);
  for (const h of w.helpers) { h.tick = Math.max(0, h.tick - dt); helperStep(w, h, dt); }
  for (const x of w.pops) { x.t -= dt; x.y -= 22 * dt; }
  w.pops = w.pops.filter(x => x.t > 0);
}

const iconOf = (w: ArcadeWorld, id: string) => w.cfg.items.find(i => i.id === id)?.icon ?? '❔';

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function emoji(g: CanvasRenderingContext2D, e: string, x: number, y: number, size: number): void {
  g.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(e, x, y);
}

function drawWalker(w: ArcadeWorld, g: CanvasRenderingContext2D, m: Walker, main: boolean): void {
  const fest = w.cfg.id === 'fest', bob = m.moving ? Math.sin(w.time * 14) * 2 : 0;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(m.x, m.y + 16, 14, 5, 0, 0, Math.PI * 2); g.fill();
  if (fest) {
    // Dirndl: Rock, Schürze, Mieder
    g.fillStyle = main ? '#1f6f43' : '#7a2338';
    g.beginPath(); g.moveTo(m.x - 13, m.y + 15 + bob); g.lineTo(m.x + 13, m.y + 15 + bob); g.lineTo(m.x + 7, m.y - 4 + bob); g.lineTo(m.x - 7, m.y - 4 + bob); g.closePath(); g.fill();
    g.fillStyle = '#f2efe6'; g.fillRect(m.x - 5, m.y - 2 + bob, 10, 15);
    g.fillStyle = '#2a2a2a'; g.fillRect(m.x - 7, m.y - 10 + bob, 14, 8);
    g.fillStyle = '#fff'; g.fillRect(m.x - 7, m.y - 13 + bob, 14, 4);
    emoji(g, main ? '👩' : '👱‍♀️', m.x, m.y - 22 + bob, 22);
  } else {
    g.fillStyle = main ? '#e8e8e8' : '#c9d7ff'; rr(g, m.x - 11, m.y - 10 + bob, 22, 24, 6); g.fill();
    g.fillStyle = main ? '#c8102e' : '#2b59c3'; g.fillRect(m.x - 11, m.y + 2 + bob, 22, 4);
    emoji(g, main ? '🧑‍🍳' : '👨‍🍳', m.x, m.y - 20 + bob, 22);
  }
  // Ladung als Stapel über dem Kopf
  m.carry.forEach((it, i) => emoji(g, iconOf(w, it), m.x + m.dir * 4 + (i % 2 ? 2 : -2), m.y - 40 - i * 9 + bob, 16));
  if (main && m.carry.length >= m.cap) { g.fillStyle = '#ffd34d'; g.font = 'bold 10px sans-serif'; g.fillText('VOLL', m.x, m.y + 28); }
}

/** Zeichnen (Weltkoordinaten 360×600, vorher skaliert) */
export function drawArcade(w: ArcadeWorld, g: CanvasRenderingContext2D): void {
  const fest = w.cfg.id === 'fest';
  // Boden
  if (fest) {
    g.fillStyle = '#d9b77e'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(120,80,30,.18)'; for (let y = 0; y < H; y += 24) g.fillRect(0, y, W, 2);
    // Zeltdach-Streifen oben
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#2f6fd6' : '#ffffff'; g.fillRect(i * 30, 0, 30, 16); }
    g.fillStyle = '#6b3f1d'; rr(g, 10, 24, W - 20, 82, 10); g.fill();
  } else {
    g.fillStyle = '#3a3f47'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 108, W, 196);
    g.fillStyle = '#b9b9b9'; for (let y = 108; y < 304; y += 20) for (let x = 0; x < W; x += 20) if (((x + y - 108) / 20) % 2) g.fillRect(x, y, 20, 20);
    // Wand und Stadion draußen
    g.fillStyle = '#7a1520'; g.fillRect(0, 0, W, 24); g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STADION-IMBISS', W / 2, 12);
    g.fillStyle = '#5a5f68'; g.fillRect(0, 24, W, 84);
    g.fillStyle = '#4f5a52'; g.fillRect(0, 326, W, H - 326);
    g.fillStyle = '#5d6a61'; for (let x = 0; x < W; x += 40) g.fillRect(x, 326, 20, H - 326);
    // Warteschlange und Tribüne im Hintergrund
    const crowd = ['🧑', '👩', '🧔', '👱', '🧒', '👴', '👩‍🦱'];
    for (let i = 0; i < 9; i++) emoji(g, crowd[i % crowd.length], 24 + i * 40, 430 + (i % 2) * 10, 20);
    g.fillStyle = '#2d6b35'; g.fillRect(0, 470, W, H - 470);
    g.fillStyle = '#7d858f'; for (let r = 0; r < 3; r++) g.fillRect(0, 480 + r * 26, W, 14);
    for (let i = 0; i < 24; i++) { g.fillStyle = ['#c8102e', '#ffffff', '#1d4fb8'][i % 3]; g.beginPath(); g.arc(8 + i * 15, 476 + (i % 3) * 26, 5, 0, Math.PI * 2); g.fill(); }
  }
  // Stationen
  for (const s of w.stations) {
    g.fillStyle = fest ? '#8b5a2b' : '#9aa3ad'; rr(g, s.x - 26, s.y - 30, 52, 60, 8); g.fill();
    g.fillStyle = fest ? '#5e3a17' : '#717a85'; rr(g, s.x - 26, s.y + 18, 52, 12, 4); g.fill();
    emoji(g, s.item.icon, s.x, s.y - 8, 26);
    // Fortschritt
    if (s.stock < s.max) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(s.x - 20, s.y + 13, 40, 4); g.fillStyle = '#7be38b'; g.fillRect(s.x - 20, s.y + 13, 40 * Math.min(1, s.t), 4); }
    g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText(`${s.stock}/${s.max}`, s.x, s.y + 25);
    const p = stationStand(w, s);
    g.strokeStyle = dist(w.player, p.x, p.y) < PICK_R ? '#ffd34d' : 'rgba(255,255,255,.35)'; g.setLineDash([4, 4]); g.lineWidth = 2;
    g.beginPath(); g.ellipse(p.x, p.y + 10, 20, 8, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  }
  // Theke bzw. Tische
  if (!fest) {
    g.fillStyle = '#8a5a35'; g.fillRect(0, 304, W, 22); g.fillStyle = '#a8744a'; g.fillRect(0, 304, W, 6);
  }
  w.spots.forEach(s => {
    if (fest) {
      g.fillStyle = '#7a4a20'; rr(g, s.x - 40, s.y - 14, 80, 28, 5); g.fill();
      g.fillStyle = '#9a6430'; g.fillRect(s.x - 44, s.y - 22, 88, 6); g.fillRect(s.x - 44, s.y + 16, 88, 6);
      if (s.order) { emoji(g, s.face, s.x - 22, s.y + 2, 18); emoji(g, s.face === '👩' ? '🧔' : '👩', s.x + 22, s.y + 2, 18); }
    } else if (s.order) emoji(g, s.face, s.x, s.y + 20, 30);
    const st = spotStand(w, s);
    if (s.order) {
      g.strokeStyle = dist(w.player, st.x, st.y) < SERVE_R ? '#ffd34d' : 'rgba(255,255,255,.35)'; g.setLineDash([4, 4]); g.lineWidth = 2;
      g.beginPath(); g.ellipse(st.x, st.y + 10, 20, 8, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      // Sprechblase mit Bestellung und Geduld
      const bw = Math.max(40, s.order.length * 17 + 10), by = fest ? s.y - 46 : s.y - 22;
      g.fillStyle = 'rgba(255,255,255,.95)'; rr(g, s.x - bw / 2, by - 14, bw, 26, 8); g.fill();
      s.order.forEach((it, i) => emoji(g, iconOf(w, it), s.x - (s.order!.length - 1) * 8.5 + i * 17, by - 2, 15));
      const f = s.patience / s.max;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(s.x - bw / 2 + 4, by + 8, bw - 8, 3);
      g.fillStyle = f > 0.5 ? '#2fae4d' : f > 0.25 ? '#f0a020' : '#e03a3a'; g.fillRect(s.x - bw / 2 + 4, by + 8, (bw - 8) * f, 3);
    }
  });
  // Figuren (von hinten nach vorn)
  const ws: [Walker, boolean][] = [[w.player, true], ...w.helpers.map(h => [h, false] as [Walker, boolean])];
  ws.sort((a, b) => a[0].y - b[0].y).forEach(([m, main]) => drawWalker(w, g, m, main));
  // Ziel
  const p = w.player;
  if (p.moving) { g.strokeStyle = 'rgba(255,211,77,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(p.tx, p.ty + 10, 6, 0, Math.PI * 2); g.stroke(); }
  for (const x of w.pops) { g.globalAlpha = Math.min(1, x.t * 1.5); g.fillStyle = x.good ? '#ffe066' : '#ff7a7a'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText(x.text, x.x, x.y); g.globalAlpha = 1; }
  // Anzeige oben
  const left = Math.max(0, Math.ceil(w.cfg.seconds - w.time));
  g.fillStyle = 'rgba(0,0,0,.55)'; rr(g, 6, H - 34, W - 12, 28, 8); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.textBaseline = 'middle';
  g.textAlign = 'left'; g.fillText(`⏱ ${left} s`, 14, H - 20);
  g.textAlign = 'center'; g.fillText(`✔ ${w.served}   ✖ ${w.missed}`, W / 2, H - 20);
  g.textAlign = 'right'; g.fillText(`🪙 ${w.coins}`, W - 14, H - 20);
}
