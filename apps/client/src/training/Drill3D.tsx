import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AREA_LABEL, drillFactor, type Area, type Kit } from '@rugby/shared';
import { Scene3D, outline, toon } from '../match/Scene3D.ts';
import { BIB, makeDrill, type Drill, type View } from './drills.ts';

const fmt = (v: number) => v.toFixed(2).replace('.', ',');

/**
 * Trainingseinheit als Minispiel im 3D-Trainingsplatz (Anime-Stil).
 * 5 Versuche; der Durchschnitt ergibt den Trainingsfaktor 0,9 bis 1,2.
 * Wird erst beim Öffnen geladen (three.js ist ein eigenes Paket).
 */
export default function Drill3D({ area, kit, seed, when, onDone, onClose: close0 }: { area: Area; kit: Kit; seed: number; when: string; onDone: (score: number) => void; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const drill = useRef<Drill>(makeDrill(area, seed));
  const d = drill.current;
  const [, setTick] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  // Gespielt ist gespielt: Wer nach dem ersten Versuch schließt, bekommt das Ergebnis (fehlende Versuche zählen 0)
  const onClose = () => { if (d.scores.length) onDone(d.scores.reduce((a, b) => a + b, 0) / (d.done ? d.scores.length : d.tries)); else close0(); };
  const run = useRef(false);
  run.current = started;

  useEffect(() => {
    if (!host.current) return;
    let sc: Scene3D;
    try { sc = new Scene3D(host.current, { h: kit, g: BIB }, { training: true }); } catch (e) { setErr('3D wird von diesem Gerät nicht unterstützt (WebGL fehlt).'); console.error(e); return; }
    // Requisiten: Zielscheibe, Hütchen, Scrum-Schlitten
    const ringsG = new THREE.Group(); sc.scene.add(ringsG);
    const ringCols = ['#ff3b3b', '#ffffff', '#2f6bff'];
    let ringsFor = '';
    const cones: THREE.Mesh[] = [];
    const coneMat = toon({ color: '#ff8a1f' });
    // Zielmarke (wo der Ball landet): gelber Ring am Boden
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.75, 32), new THREE.MeshBasicMaterial({ color: '#ffd400', side: THREE.DoubleSide }));
    mark.rotation.x = -Math.PI / 2; mark.visible = false; sc.scene.add(mark);
    const sled = new THREE.Group();
    const pad = outline(new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 4.4), toon({ color: '#1f4fbf' })), 0.03); pad.position.set(0.2, 1, 0); sled.add(pad);
    const base = outline(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 4.8), toon({ color: '#9aa3ad' })), 0.03); base.position.set(1.2, 0.1, 0); sled.add(base);
    sled.visible = false; sc.scene.add(sled);
    const place = (v: View) => {
      if (v.rings) {
        const key = v.rings.r.join(',');
        if (key !== ringsFor) {
          ringsFor = key; ringsG.clear();
          [...v.rings.r].reverse().forEach((r, i, a) => {
            const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: ringCols[(a.length - 1 - i) % 3] }));
            m.rotation.x = -Math.PI / 2; m.position.y = 0.02 + i * 0.004; ringsG.add(m);
          });
          const flag = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), toon({ color: '#fff' })); flag.position.y = 1.2; ringsG.add(flag);
        }
        ringsG.visible = true; ringsG.position.set(v.rings.x, 0, v.rings.y);
      } else ringsG.visible = false;
      const all = v.cones ?? [], cs = all.filter(c => !c.mark), mk = all.find(c => c.mark);
      mark.visible = !!mk; if (mk) mark.position.set(mk.x, 0.03, mk.y);
      while (cones.length < cs.length) { const c = outline(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 10), coneMat), 0.02); c.position.y = 0.22; sc.scene.add(c); cones.push(c); }
      cones.forEach((c, i) => { c.visible = i < cs.length; if (cs[i]) c.position.set(cs[i].x, 0.22, cs[i].y); });
      sled.visible = !!v.sled; if (v.sled) sled.position.set(v.sled.x, 0, v.sled.y);
    };
    let last = performance.now(), raf = 0, first = true, ui = 0;
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const v = d.step(run.current && !d.done ? dt : 0);
      place(v);
      for (const f of v.figs) sc.pose({ id: f.id, team: 'h', n: f.n, x: f.x, y: f.y, on: true }, dt, { snap: first, face: f.face, kit: f.bib ? BIB : undefined, arms: f.arms, lift: f.lift });
      sc.setCamera(v.cam.pos, v.cam.look, first);
      sc.frame(v.ball, dt, first);
      sc.render();
      first = false;
      // Bedienfeld etwa 15-mal pro Sekunde auffrischen
      if (now - ui > 66) { ui = now; setTick(t => t + 1); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); sc.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (!run.current) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); d.input(d.ctl === 'hold' ? { k: 'down' } : { k: 'go' }); }
      if (e.key === 'ArrowLeft') d.ctl === 'side' ? d.input({ k: 'side', v: -1 }) : d.input({ k: 'aim', v: d.aim - 0.05 });
      if (e.key === 'ArrowRight') d.ctl === 'side' ? d.input({ k: 'side', v: 1 }) : d.input({ k: 'aim', v: d.aim + 0.05 });
    };
    const up = (e: KeyboardEvent) => { if (run.current && d.ctl === 'hold' && (e.key === ' ' || e.key === 'Enter')) d.input({ k: 'up' }); };
    window.addEventListener('keydown', k); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', up); };
  }, [d, onClose]);

  const mean = d.scores.length ? d.scores.reduce((a, b) => a + b, 0) / d.scores.length : 0;
  const goLabel = { kick: 'Kicken', pass: 'Passen', tap: area === 'cond' ? 'Wende' : 'Start', hold: 'Schieben', side: '', seq: '', throw: 'Einwurf' }[d.ctl];
  const windArrow = d.wind ? <span className="dr-wind" title="Wind">💨 {d.wind.kmh} km/h <i style={{ transform: `rotate(${d.wind.deg}deg)` }}>➜</i></span> : null;

  return (
    <div className="r3d drill" role="dialog" aria-modal="true" aria-label="Trainings-Minispiel">
      <div className="r3d-top">
        <b>🎮 {AREA_LABEL[area]}</b>
        <span>{when}</span>
        <button className="ghost" onClick={onClose} aria-label="Schließen" title={d.scores.length ? 'Schließen: Das bisherige Ergebnis zählt' : 'Schließen'}>✕</button>
      </div>
      <div className="r3d-stage" ref={host}>
        {err && <p className="r3d-err">{err}</p>}
        <div className="dr-hud">
          <div className="dr-status">{d.status}</div>
          <div className="dr-dots">{Array.from({ length: d.tries }, (_, i) => <i key={i} className={i < d.scores.length ? (d.scores[i] >= 0.7 ? 'g' : d.scores[i] >= 0.35 ? 'm' : 'b') : ''} title={i < d.scores.length ? `${Math.round(d.scores[i] * 100)} %` : undefined} />)}</div>
          {windArrow}
        </div>
        {d.last && <div className={'dr-last ' + (d.last.score >= 0.7 ? 'g' : d.last.score >= 0.35 ? 'm' : 'b')}><b>{Math.round(d.last.score * 100)} %</b> {d.last.text}</div>}
        {!started && !err && (
          <div className="dr-intro">
            <h3>{d.title}</h3>
            <p>{d.help}</p>
            <p className="mu">5 Versuche. Automatisch gilt Faktor 1,0. Gespielt sind 0,9 (schwach) bis 1,2 (perfekt) möglich. Sobald der erste Versuch gespielt ist, zählt das Ergebnis; wer abbricht, bekommt für die fehlenden Versuche 0 %.</p>
            <button className="go" onClick={() => setStarted(true)}>Los geht's</button>
          </div>
        )}
        {d.done && (
          <div className="dr-intro">
            <h3>Ergebnis: {Math.round(mean * 100)} %</h3>
            <p>Trainingsfaktor <b className={drillFactor(mean) >= 1 ? 'pos' : 'neg'}>×{fmt(drillFactor(mean))}</b> für diese Einheit. Er zählt, die Einheit ist gespielt.</p>
            <div className="dr-row">
              <button className="go" onClick={() => onDone(mean)}>Fertig</button>
            </div>
          </div>
        )}
      </div>
      {started && !d.done && (
        <div className="r3d-ctl dr-ctl">
          {d.aim2 && (
            <label className="dr-aim">{d.aim2.label}: {String(d.aim2.v).replace('.', ',')} m
              <input type="range" min={d.aim2.min * 2} max={d.aim2.max * 2} step={1} value={Math.round(d.aim2.v * 2)} disabled={!d.ready} onChange={e => d.input({ k: 'aim2', v: Number(e.target.value) / 2 })} />
            </label>
          )}
          {(d.ctl === 'kick' || d.ctl === 'pass' || d.ctl === 'throw') && (
            <label className="dr-aim">{d.aimLabel || 'Richtung'}
              <input type="range" min={-100} max={100} value={Math.round(d.aim * 100)} onChange={e => d.input({ k: 'aim', v: Number(e.target.value) / 100 })} />
            </label>
          )}
          {d.meter !== null && (
            <div className="dr-meter" aria-label="Leiste">
              {d.zone && <span className="z" style={{ left: `${d.zone[0] * 100}%`, width: `${(d.zone[1] - d.zone[0]) * 100}%` }} />}
              <span className="f" style={{ width: `${d.meter * 100}%` }} />
            </div>
          )}
          {d.ctl === 'side' && <div className="dr-row big"><button onPointerDown={() => d.input({ k: 'side', v: -1 })}>◀ Links</button><button onPointerDown={() => d.input({ k: 'side', v: 1 })}>Rechts ▶</button></div>}
          {d.ctl === 'seq' && <div className="dr-nums">{d.options.map(n => <button key={n} disabled={!d.ready} onPointerDown={() => d.input({ k: 'pick', v: n })}>{n}</button>)}</div>}
          {d.ctl === 'hold' && <button className="go dr-go" onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ohne aktiven Zeiger (Tastatur, Test) */ } d.input({ k: 'down' }); }} onPointerUp={() => d.input({ k: 'up' })} onPointerCancel={() => d.input({ k: 'up' })}>{goLabel}</button>}
          {(d.ctl === 'kick' || d.ctl === 'pass' || d.ctl === 'tap' || d.ctl === 'throw') && <button className="go dr-go" disabled={!d.ready} onPointerDown={() => d.input({ k: 'go' })}>{goLabel}</button>}
        </div>
      )}
    </div>
  );
}
