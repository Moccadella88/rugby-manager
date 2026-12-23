import { useEffect, useRef, useState } from 'react';
import { ARCADE_INFO, carCells, drive, genLot, type ArcadeConfig, type Car, type Lot, type ShiftResult } from '@rugby/shared';

const W = 360, H = 600, BX = 20, BY = 70, BS = 320;
const COLORS = ['#e0453a', '#2f7de0', '#f2b134', '#33a852', '#9b59d0', '#ef7fb0'];
const STEP: Record<Car['dir'], [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const SPEED = 14;

interface Move { car: Car; free: boolean; steps: number; p: number; back: boolean; id: number }
interface Pop { x: number; y: number; text: string; t: number; good: boolean }
interface ParkWorld {
  cfg: ArcadeConfig; lot: Lot; time: number; extra: number; served: number; missed: number; coins: number; round: number;
  moves: Move[]; pops: Pop[]; tows: number; towMode: boolean; over: boolean; busy: Set<Car>; seed: number;
}

const newLot = (w: ParkWorld) => { w.seed = (w.seed * 1103515245 + 12345) >>> 0; w.lot = genLot(w.cfg.lot.size, w.cfg.lot.cars, w.seed, w.cfg.lot.bus); w.tows = w.cfg.lot.tow; };

function createPark(cfg: ArcadeConfig): ParkWorld {
  const w: ParkWorld = { cfg, lot: { size: cfg.lot.size, cars: [] }, time: 0, extra: 0, served: 0, missed: 0, coins: 0, round: 1, moves: [], pops: [], tows: 0, towMode: false, over: false, busy: new Set(), seed: (Date.now() & 0x7fffffff) || 1 };
  newLot(w);
  return w;
}

const cellOf = (w: ParkWorld) => BS / w.lot.size;

function tapPark(w: ParkWorld, x: number, y: number): void {
  if (w.over) return;
  const cs = cellOf(w), cx = Math.floor((x - BX) / cs), cy = Math.floor((y - BY) / cs);
  const i = w.lot.cars.findIndex(c => !w.busy.has(c) && carCells(c).some(([a, b]) => a === cx && b === cy));
  if (i < 0) return;
  const car = w.lot.cars[i];
  if (w.towMode && w.tows > 0) {
    w.lot.cars.splice(i, 1); w.tows--; w.towMode = false;
    w.pops.push({ x, y, text: '🚚 abgeschleppt', t: 1.2, good: true });
    return checkEmpty(w);
  }
  const d = drive(w.lot, i);
  if (d.free) {
    // Sofort aus der Logik nehmen: der Weg für andere ist frei, sobald es losfährt
    w.lot.cars.splice(i, 1);
    w.moves.push({ car, free: true, steps: d.steps + car.len + 2, p: 0, back: false, id: Math.random() });
  } else {
    w.busy.add(car);
    w.moves.push({ car, free: false, steps: d.steps, p: 0, back: false, id: Math.random() });
  }
}

function checkEmpty(w: ParkWorld): void {
  if (w.lot.cars.length || w.moves.some(m => m.free)) return;
  const bonus = 4 + w.cfg.level * 2;
  w.coins += bonus; w.round++;
  w.pops.push({ x: W / 2, y: BY + BS / 2, text: `Platz geräumt! +${bonus} 🪙`, t: 1.6, good: true });
  newLot(w);
}

function stepPark(w: ParkWorld, dt: number): void {
  if (w.over) return;
  w.time += dt;
  if (w.time >= w.cfg.seconds + w.extra) { w.over = true; return; }
  for (const m of w.moves) {
    if (m.free) m.p += SPEED * dt;
    else if (!m.back) { m.p += SPEED * dt; if (m.p >= m.steps + 0.25) { m.p = m.steps + 0.25; m.back = true; } }
    else m.p -= SPEED * 0.6 * dt;
  }
  const done = w.moves.filter(m => (m.free && m.p >= m.steps) || (!m.free && m.back && m.p <= 0));
  for (const m of done) {
    if (m.free) {
      const c = Math.round((1 + m.car.len * 0.5) * w.cfg.lot.fee);
      w.served++; w.coins += c;
      const cs = cellOf(w), [x, y] = carCells(m.car)[0];
      w.pops.push({ x: BX + (x + 0.5) * cs, y: BY + (y + 0.5) * cs, text: `+${c} 🪙`, t: 1, good: true });
    } else {
      // Angestoßen: kostet Zeit
      w.missed++; w.extra -= 2; w.busy.delete(m.car);
      const cs = cellOf(w), [x, y] = carCells(m.car)[0];
      w.pops.push({ x: BX + (x + 0.5) * cs, y: BY + (y + 0.5) * cs, text: '💥 −2 s', t: 1, good: false });
    }
  }
  w.moves = w.moves.filter(m => !done.includes(m));
  if (done.some(m => m.free)) checkEmpty(w);
  for (const x of w.pops) { x.t -= dt; x.y -= 20 * dt; }
  w.pops = w.pops.filter(x => x.t > 0);
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function drawCar(w: ParkWorld, g: CanvasRenderingContext2D, c: Car, off: number, glow: boolean): void {
  const cs = cellOf(w), [dx, dy] = STEP[c.dir], hz = c.dir === 'E' || c.dir === 'W';
  const x = BX + (c.x + dx * off) * cs, y = BY + (c.y + dy * off) * cs;
  const ww = (hz ? c.len : 1) * cs, hh = (hz ? 1 : c.len) * cs, pad = cs * 0.1;
  g.fillStyle = 'rgba(0,0,0,.3)'; rr(g, x + pad + 2, y + pad + 3, ww - pad * 2, hh - pad * 2, cs * 0.2); g.fill();
  g.fillStyle = c.len === 3 ? '#f4c430' : COLORS[c.color % COLORS.length];
  rr(g, x + pad, y + pad, ww - pad * 2, hh - pad * 2, cs * 0.2); g.fill();
  if (glow) { g.strokeStyle = '#fff6a8'; g.lineWidth = 3; g.stroke(); }
  // Fenster: Frontscheibe in Fahrtrichtung, beim Bus eine Fensterreihe
  g.fillStyle = 'rgba(30,40,60,.75)';
  const fx = c.dir === 'E' ? x + ww - pad - cs * 0.42 : c.dir === 'W' ? x + pad + cs * 0.12 : x + pad + cs * 0.16;
  const fy = c.dir === 'S' ? y + hh - pad - cs * 0.42 : c.dir === 'N' ? y + pad + cs * 0.12 : y + pad + cs * 0.16;
  if (hz) rr(g, fx, y + pad + cs * 0.16, cs * 0.3, hh - pad * 2 - cs * 0.32, 3); else rr(g, x + pad + cs * 0.16, fy, ww - pad * 2 - cs * 0.32, cs * 0.3, 3);
  g.fill();
  if (c.len === 3) {
    g.fillStyle = 'rgba(30,40,60,.5)';
    for (let k = 0; k < 4; k++) {
      if (hz) g.fillRect(x + pad + cs * 0.35 + k * cs * 0.55, y + pad + cs * 0.12, cs * 0.35, cs * 0.14);
      else g.fillRect(x + pad + cs * 0.12, y + pad + cs * 0.35 + k * cs * 0.55, cs * 0.14, cs * 0.35);
    }
  }
  // Pfeil in der Mitte
  const mx = x + ww / 2, my = y + hh / 2, a = cs * 0.2;
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(mx + dx * a * 1.3, my + dy * a * 1.3);
  g.lineTo(mx - dx * a * 0.6 + dy * a, my - dy * a * 0.6 - dx * a);
  g.lineTo(mx - dx * a * 0.6 - dy * a, my - dy * a * 0.6 + dx * a);
  g.closePath(); g.fill();
}

function drawPark(w: ParkWorld, g: CanvasRenderingContext2D): void {
  g.fillStyle = '#3b7d3a'; g.fillRect(0, 0, W, H);
  // Straße rund um den Platz
  g.fillStyle = '#55595f'; g.fillRect(BX - 16, BY - 16, BS + 32, BS + 32);
  g.strokeStyle = '#e8e8e8'; g.setLineDash([10, 8]); g.lineWidth = 2; g.strokeRect(BX - 8, BY - 8, BS + 16, BS + 16); g.setLineDash([]);
  g.fillStyle = '#6c7178'; g.fillRect(BX, BY, BS, BS);
  const cs = cellOf(w);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
  for (let i = 1; i < w.lot.size; i++) { g.beginPath(); g.moveTo(BX + i * cs, BY); g.lineTo(BX + i * cs, BY + BS); g.moveTo(BX, BY + i * cs); g.lineTo(BX + BS, BY + i * cs); g.stroke(); }
  g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`Parkplatz ${w.round}`, W / 2, 30);
  // Stadion unten: Fans auf dem Weg
  g.fillStyle = '#7d858f'; rr(g, 30, 430, 300, 110, 50); g.fill();
  g.fillStyle = '#2d6b35'; rr(g, 70, 455, 220, 60, 28); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(`🏟️  ${w.served} Autos im Stadion angekommen`, W / 2, 485);
  const busy = new Set(w.moves.filter(m => !m.free).map(m => m.car));
  const hint = w.cfg.lot.hint ? new Set(w.lot.cars.filter((c, i) => !busy.has(c) && drive(w.lot, i).free)) : new Set<Car>();
  for (const c of w.lot.cars) if (!busy.has(c)) drawCar(w, g, c, 0, hint.has(c));
  for (const m of w.moves) drawCar(w, g, m.car, Math.max(0, m.p), false);
  if (w.towMode) { g.fillStyle = 'rgba(255,211,77,.9)'; g.font = 'bold 14px sans-serif'; g.fillText('Tippe das Auto an, das abgeschleppt wird', W / 2, 52); }
  for (const x of w.pops) { g.globalAlpha = Math.min(1, x.t * 1.5); g.fillStyle = x.good ? '#ffe066' : '#ff7a7a'; g.font = 'bold 15px sans-serif'; g.fillText(x.text, x.x, x.y); g.globalAlpha = 1; }
  const left = Math.max(0, Math.ceil(w.cfg.seconds + w.extra - w.time));
  g.fillStyle = 'rgba(0,0,0,.55)'; rr(g, 6, H - 34, W - 12, 28, 8); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif';
  g.textAlign = 'left'; g.fillText(`⏱ ${left} s`, 14, H - 20);
  g.textAlign = 'center'; g.fillText(`🚗 ${w.served}   💥 ${w.missed}`, W / 2, H - 20);
  g.textAlign = 'right'; g.fillText(`🪙 ${w.coins}`, W - 14, H - 20);
}

/** Parkplatz-Schicht: Autos antippen, die frei herausfahren können */
export function ParkGame({ cfg, onEnd, onQuit }: { cfg: ArcadeConfig; onEnd: (r: ShiftResult) => void; onQuit: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const world = useRef<ParkWorld>(createPark(cfg));
  const [over, setOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const [, setTick] = useState(0);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!;
    let raf = 0, last = performance.now();
    const fit = () => { const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); };
    fit();
    const pd = (e: PointerEvent) => {
      if (pausedRef.current) return;
      const r = c.getBoundingClientRect();
      tapPark(world.current, ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
      setTick(t => t + 1);
    };
    c.addEventListener('pointerdown', pd); window.addEventListener('resize', fit);
    const loop = (t: number) => {
      const w = world.current, dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = Math.max(last, t);
      if (!pausedRef.current) stepPark(w, dt);
      g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
      drawPark(w, g);
      if (w.over) { setOver(true); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); c.removeEventListener('pointerdown', pd); window.removeEventListener('resize', fit); };
  }, []);
  const w = world.current;
  return (
    <div className="ar-ov" role="dialog" aria-label={ARCADE_INFO.park.label}>
      <div className="ar-top">
        <b>{ARCADE_INFO.park.icon} {ARCADE_INFO.park.label}</b>
        {cfg.lot.tow > 0 && <button className="ghost" disabled={!w.tows || over} aria-pressed={w.towMode} onClick={() => { w.towMode = !w.towMode; setTick(t => t + 1); }}>🚚 {w.tows}</button>}
        <button className="ghost" onClick={() => setPaused(!paused)} disabled={over}>{paused ? 'Weiter' : 'Pause'}</button>
        <button className="ghost" onClick={onQuit}>Abbrechen</button>
      </div>
      <div className="ar-stage"><canvas ref={cv} className="ar-cv" aria-label="Parkplatz" /></div>
      {over && (
        <div className="ar-end" role="status">
          <h2>Schicht vorbei</h2>
          <p>{w.served} Autos eingewiesen, {w.round - 1} Parkplätze geräumt, {w.missed}× angestoßen.</p>
          <p>🪙 {w.coins.toLocaleString('de-DE')} Taler verdient.</p>
          <button className="go" onClick={() => onEnd({ served: w.served, missed: w.missed, coins: w.coins })}>Verbuchen</button>
        </div>
      )}
      {paused && !over && <div className="ar-end"><h2>Pause</h2><button className="go" onClick={() => setPaused(false)}>Weiter</button></div>}
    </div>
  );
}
