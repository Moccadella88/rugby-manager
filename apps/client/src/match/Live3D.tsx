import { useEffect, useRef, useState } from 'react';
import type { Crowd, Kit, TeamId } from '@rugby/shared';
import { CAMS, Scene3D, type CamMode, type P3 } from './Scene3D.ts';
import type { RPlayer, Timeline } from './replay.ts';

export type Snap = { players: P3[]; ball: { x: number; y: number; z: number }; held: string | null };

/** Zeitversetzte Wiedergabe: Zeitachse, Spieler, Tempo und Rückmeldung der Abspielzeit */
export interface Buffered {
  tl: Timeline;
  roster: () => RPlayer[];
  /** Abspieltempo (1 = Echtzeit der Engine) */
  rate: number;
  paused: boolean;
  onTime: (t: number) => void;
}

/**
 * Das ganze Spiel in 3D. Zwei Arten:
 * - snap: liest in jedem Bild die Lage aus der 2D-Darstellung (eigenes Spiel, gleiche Animationen);
 * - buf: spielt eine vorausberechnete Zeitachse flüssig ab (Grafik-Ticker, zeitversetzt bis zur nächsten Standardsituation).
 */
export default function Live3D({ snap, buf, kits, crowd, names }: { snap: () => Snap | null; buf?: Buffered | null; kits: { h: Kit; g: Kit }; crowd?: Crowd; names?: Record<TeamId, string> }) {
  const host = useRef<HTMLDivElement>(null);
  const [cam, setCam] = useState<CamMode>('tv');
  const [err, setErr] = useState<string | null>(null);
  const sceneRef = useRef<Scene3D | null>(null);
  const snapRef = useRef(snap); snapRef.current = snap;
  const bufRef = useRef(buf); bufRef.current = buf;
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    let sc: Scene3D;
    try { sc = new Scene3D(host.current, kits, { crowd, names }); } catch (e) { setErr('3D wird von diesem Gerät nicht unterstützt (WebGL fehlt).'); console.error(e); return; }
    sceneRef.current = sc;
    sc.setMode(cam);
    let last = performance.now(), raf = 0, first = true, t = 0, tl: Timeline | null = null, wait = false;
    let buffer = new Float32Array(0);
    const ps: P3[] = [];
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const b = bufRef.current;
      if (b) {
        // Neue Zeitachse (3D neu eingeschaltet): von vorn
        if (b.tl !== tl) { tl = b.tl; t = 0; first = true; }
        if (!b.paused) t = Math.min(tl.end, t + dt * 1000 * b.rate);
        const w = t >= tl.end - 1;
        if (w !== wait) { wait = w; setWaiting(w); }
        const roster = b.roster();
        if (buffer.length !== roster.length * 2) buffer = new Float32Array(roster.length * 2);
        const ball = tl.frame(t, buffer);
        if (ball) {
          while (ps.length < roster.length) { const r = roster[ps.length]; ps.push({ id: r.id, team: r.team, n: r.n, x: 0, y: 0, on: false }); }
          for (let i = 0; i < roster.length; i++) { const x = buffer[i * 2], y = buffer[i * 2 + 1]; ps[i].on = !Number.isNaN(x); ps[i].x = x; ps[i].y = y; }
          if (ball.held >= 0 && ps[ball.held]) sc.attackDir = ps[ball.held].team === 'h' ? 1 : -1;
          sc.update(ps, ball, b.paused ? 0 : dt * b.rate, first);
          first = false;
        }
        b.onTime(t);
      } else {
        tl = null;
        const s = snapRef.current();
        if (s) {
          // Kamera „hinter dem Ball“: Heim greift immer nach rechts an (+x), Gast nach links
          const holder = s.held ? s.players.find(p => p.id === s.held) : undefined;
          if (holder) sc.attackDir = holder.team === 'h' ? 1 : -1;
          sc.update(s.players, { x: s.ball.x, y: s.ball.y, z: s.held ? 1 : 1 + s.ball.z * 6 }, dt, first);
          first = false;
        }
      }
      sc.render();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); sc.destroy(); sceneRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kits.h.color, kits.g.color]);

  useEffect(() => { sceneRef.current?.setMode(cam); }, [cam]);

  return (
    <div className="live3d">
      <div className="live3d-stage" ref={host}>{err && <p className="r3d-err">{err}</p>}</div>
      {crowd && <p className="live3d-fans" title="Zuschauer im Stadion">👥 {(crowd.fans.h + crowd.fans.g).toLocaleString('de-DE')} Zuschauer · {Math.round(Math.min(1, (crowd.fans.h + crowd.fans.g) / crowd.capacity) * 100)} % ausgelastet</p>}
      {buf && waiting && !buf.paused && <p className="live3d-wait" role="status">Nächste Szene wird berechnet …</p>}
      <div className="seg live3d-cam" role="group" aria-label="Kamera">
        {CAMS.map(([k, l]) => <button key={k} className={cam === k ? 'on' : ''} aria-pressed={cam === k} onClick={() => setCam(k)}>{l}</button>)}
      </div>
    </div>
  );
}
