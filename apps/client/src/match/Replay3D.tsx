import { useEffect, useRef, useState } from 'react';
import { CAMS, Scene3D, type CamMode, type P3 } from './Scene3D.ts';
import { clipMs, frameAt, type Clip } from './replay.ts';

/** Zeitlupe für die letzten Sekunden vor dem Ablegen */
const SLOWMO_MS = 2600, SLOWMO = 0.4;
/** Dauer des Hechtsprungs beim Ablegen (Animationszeit) */
const DIVE_MS = 900;

/**
 * 3D-Wiederholung eines Versuchs: die letzten Sekunden davor mit Kamerafahrt, am Ende in Zeitlupe.
 * Wird erst geladen, wenn man sie öffnet (three.js ist ein eigenes Paket).
 */
/** Pause am Ende der Wiederholung, bevor sie sich schließt */
const AUTO_CLOSE_MS = 1500;

export default function Replay3D({ clips, start, onClose, auto, onAuto }: { clips: Clip[]; start: number; onClose: () => void; auto?: boolean; onAuto?: (v: boolean) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ci, setCi] = useState(Math.min(Math.max(start, 0), clips.length - 1));
  const [cam, setCam] = useState<CamMode>('tv');
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pos, setPos] = useState(0);
  const ctl = useRef({ t: 0, paused: false, speed: 1, seek: -1, restart: false });
  ctl.current.paused = paused; ctl.current.speed = speed;
  const sceneRef = useRef<Scene3D | null>(null);
  const clip = clips[ci];
  const total = clip ? clipMs(clip) : 0;
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!host.current || !clip) return;
    let sc: Scene3D;
    try { sc = new Scene3D(host.current, clip.kits, { crowd: clip.crowd, names: clip.names }); } catch (e) { setErr('3D wird von diesem Gerät nicht unterstützt (WebGL fehlt).'); console.error(e); return; }
    sceneRef.current = sc;
    // Angriffsrichtung des Teams, das den Versuch legt: Richtung, in die sich der Ball insgesamt bewegt hat
    const f0 = new Float32Array(clip.players.length * 2), f1 = new Float32Array(clip.players.length * 2);
    const b0 = frameAt(clip, 0, f0), b1 = frameAt(clip, total, f1);
    sc.attackDir = b1.x >= b0.x ? 1 : -1;
    sc.setMode(cam);
    const buf = new Float32Array(clip.players.length * 2);
    const ps: P3[] = clip.players.map(p => ({ id: p.id, team: p.team, n: p.n, x: 0, y: 0, on: true }));
    const c = ctl.current;
    c.t = 0; c.restart = false;
    let last = performance.now(), raf = 0, first = true, shown = -1;
    const slowFrom = Math.max(0, total - clip.segs[clip.segs.length - 1].ms - SLOWMO_MS);
    // Ablage: Hechtsprung am Anfang der Schlusspause (in Zeitlupe), Spieler-ID des Ablegenden
    const tailFrom = total - clip.segs[clip.segs.length - 1].ms, scorerId = clip.scorerIdx >= 0 ? clip.players[clip.scorerIdx].id : null;
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      let snap = first;
      if (c.seek >= 0) { c.t = c.seek; c.seek = -1; snap = true; }
      if (c.restart) { c.t = 0; c.restart = false; snap = true; }
      if (!c.paused) {
        const slow = c.t >= slowFrom && c.t < tailFrom + DIVE_MS ? SLOWMO : 1;
        c.t = Math.min(total, c.t + dt * 1000 * c.speed * slow);
      }
      const b = frameAt(clip, c.t, buf);
      for (let i = 0; i < ps.length; i++) { const x = buf[i * 2], y = buf[i * 2 + 1]; ps[i].on = !Number.isNaN(x); ps[i].x = x; ps[i].y = y; }
      sc.dive = scorerId ? { id: scorerId, u: c.t >= tailFrom ? (c.t - tailFrom) / DIVE_MS : -1 } : null;
      if (sc.dive && sc.dive.u < 0) sc.dive = null;
      sc.update(ps, b, c.paused ? 0 : dt * c.speed, snap);
      sc.render();
      first = false;
      const pct = Math.round((c.t / total) * 200);
      if (pct !== shown) { shown = pct; setPos(c.t); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); sc.destroy(); sceneRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ci]);

  useEffect(() => { sceneRef.current?.setMode(cam); }, [cam]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === ' ') { e.preventDefault(); setPaused(p => !p); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const done = pos >= total - 1;
  // Durchgelaufen: kurz stehen lassen, dann schließt sich die Wiederholung von selbst und das Spiel geht weiter
  useEffect(() => {
    if (!done || paused || !total) return;
    const t = setTimeout(onClose, AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [done, paused, total, onClose]);
  return (
    <div className="r3d" role="dialog" aria-modal="true" aria-label="3D-Wiederholung">
      <div className="r3d-top">
        <b>3D-Wiederholung</b>
        {clips.length > 1
          ? <select value={ci} onChange={e => setCi(Number(e.target.value))} aria-label="Versuch wählen">{clips.map((c, i) => <option key={c.id} value={i}>{c.title}</option>)}</select>
          : <span>{clip?.title}</span>}
        {onAuto && <label className="r3d-auto" title="Nach jedem Versuch startet die Wiederholung von selbst"><input type="checkbox" checked={!!auto} onChange={e => onAuto(e.target.checked)} /> Automatisch</label>}
        <button className="ghost" onClick={onClose} aria-label="Schließen">✕</button>
      </div>
      <div className="r3d-stage" ref={host}>{err && <p className="r3d-err">{err}</p>}</div>
      <div className="r3d-ctl">
        <button className="go-inline" onClick={() => { if (done) { ctl.current.restart = true; setPaused(false); } else setPaused(p => !p); }}>{done ? '↺ Nochmal' : paused ? '▶ Weiter' : '❚❚ Pause'}</button>
        <input type="range" min={0} max={total} step={10} value={pos} aria-label="Zeit" onChange={e => { ctl.current.seek = Number(e.target.value); }} />
        <div className="seg" role="group" aria-label="Tempo">
          {[[0.5, '½×'], [1, '1×'], [2, '2×']].map(([v, l]) => <button key={l} className={speed === v ? 'on' : ''} aria-pressed={speed === v} onClick={() => setSpeed(v as number)}>{l}</button>)}
        </div>
        <div className="seg" role="group" aria-label="Kamera">
          {CAMS.map(([k, l]) => <button key={k} className={cam === k ? 'on' : ''} aria-pressed={cam === k} onClick={() => setCam(k)}>{l}</button>)}
        </div>
      </div>
      {cam === 'free' && <p className="r3d-hint">Ziehen dreht die Kamera, zwei Finger oder Mausrad zoomen.</p>}
    </div>
  );
}
