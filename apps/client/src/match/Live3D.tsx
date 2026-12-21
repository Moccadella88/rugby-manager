import { useEffect, useRef, useState } from 'react';
import type { Kit } from '@rugby/shared';
import { CAMS, Scene3D, type CamMode, type P3 } from './Scene3D.ts';

export type Snap = { players: P3[]; ball: { x: number; y: number; z: number }; held: string | null };

/**
 * Das ganze Spiel in 3D: liest in jedem Bild die Lage aus der 2D-Darstellung (gleiche Animationen, gleiches Tempo)
 * und zeigt sie im Stadion. Wird über dem Spielfeld eingeblendet und erst beim Einschalten geladen.
 */
export default function Live3D({ snap, kits }: { snap: () => Snap | null; kits: { h: Kit; g: Kit } }) {
  const host = useRef<HTMLDivElement>(null);
  const [cam, setCam] = useState<CamMode>('tv');
  const [err, setErr] = useState<string | null>(null);
  const sceneRef = useRef<Scene3D | null>(null);
  const snapRef = useRef(snap); snapRef.current = snap;

  useEffect(() => {
    if (!host.current) return;
    let sc: Scene3D;
    try { sc = new Scene3D(host.current, kits); } catch (e) { setErr('3D wird von diesem Gerät nicht unterstützt (WebGL fehlt).'); console.error(e); return; }
    sceneRef.current = sc;
    sc.setMode(cam);
    let last = performance.now(), raf = 0, first = true;
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const s = snapRef.current();
      if (s) {
        // Kamera „hinter dem Ball“: Heim greift immer nach rechts an (+x), Gast nach links
        const holder = s.held ? s.players.find(p => p.id === s.held) : undefined;
        if (holder) sc.attackDir = holder.team === 'h' ? 1 : -1;
        sc.update(s.players, { x: s.ball.x, y: s.ball.y, z: s.held ? 1 : 1 + s.ball.z * 6 }, dt, first);
        first = false;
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
      <div className="seg live3d-cam" role="group" aria-label="Kamera">
        {CAMS.map(([k, l]) => <button key={k} className={cam === k ? 'on' : ''} aria-pressed={cam === k} onClick={() => setCam(k)}>{l}</button>)}
      </div>
    </div>
  );
}
