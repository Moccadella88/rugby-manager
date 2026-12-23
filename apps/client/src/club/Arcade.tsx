import { useEffect, useRef, useState } from 'react';
import {
  ARCADES, ARCADE_INFO, ARCADE_WEEK_CAP, RuleError, UPGRADES, arcadeConfig, arcadeLevel, arcadeSave, buyUpgrade, finishShift, upgradeCost, weekLeft,
  type ArcadeConfig, type ArcadeId, type Club, type Season, type ShiftResult,
} from '@rugby/shared';
import { ParkGame } from './ParkGame.tsx';
import { H, W, createWorld, drawArcade, setTarget, step, type ArcadeWorld } from './arcadeEngine.ts';

type Msg = { ok: boolean; text: string } | null;
const D = (v: number) => v.toLocaleString('de-DE');

/** Reiter „Spiele“ im Stadion: Imbiss und Festzelt */
export function ArcadeTab({ season, club, onClub, onBuild }: { season: Season; club: Club; onClub: (c: Club) => void; onBuild: () => void }) {
  const [play, setPlay] = useState<ArcadeId | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  if (play) {
    const lv = arcadeLevel(club, season, play), cfg = arcadeConfig(play, lv, arcadeSave(club, play).up);
    const end = (r: ShiftResult) => {
      try { const x = finishShift(club, season, play, r); onClub(x.club); setMsg({ ok: true, text: `${x.text} ${D(Math.round(r.coins))} Taler verdient.` }); }
      catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
      setPlay(null);
    };
    return play === 'park' ? <ParkGame cfg={cfg} onQuit={() => setPlay(null)} onEnd={end} /> : <ArcadeGame cfg={cfg} onQuit={() => setPlay(null)} onEnd={end} />;
  }
  return (
    <div className="panel">
      <h2>Spiele auf dem Vereinsgelände</h2>
      <p className="muted">Hilf selbst mit: Im Imbiss gibst du Essen aus, im Festzelt bedienst du als Kellnerin, auf dem Parkplatz löst du das Verkehrschaos. Eine Schicht dauert 90 Sekunden. Verdiente Taler gibt es nur im Spiel, für bessere Ausstattung. Der Verein bekommt dafür Popularität, je Spiel bis +{D(ARCADE_WEEK_CAP)} pro Woche. Was es im Spiel gibt, hängt vom Ausbau im Stadion ab.</p>
      <p className="muted">Steuerung im Imbiss und Festzelt: Tippe oder klicke dorthin, wo die Figur hinlaufen soll (oder Pfeiltasten). An einer Station nimmt sie Ware auf, bei den Gästen gibt sie passende Ware ab. Auf dem Parkplatz tippst du die Autos an.</p>
      {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
      <div className="ar-grid">
        {ARCADES.map(id => <ArcadeCard key={id} id={id} season={season} club={club} onPlay={() => { setMsg(null); setPlay(id); }} onBuild={onBuild}
          onBuy={key => { try { onClub({ ...club, arcade: { ...club.arcade, [id]: buyUpgrade(arcadeSave(club, id), id, key) } }); setMsg(null); } catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; } }} />)}
      </div>
    </div>
  );
}

function ArcadeCard({ id, season, club, onPlay, onBuy, onBuild }: { id: ArcadeId; season: Season; club: Club; onPlay: () => void; onBuy: (k: string) => void; onBuild: () => void }) {
  const info = ARCADE_INFO[id], lv = arcadeLevel(club, season, id), sv = arcadeSave(club, id), left = weekLeft(club, season, id);
  const cfg = arcadeConfig(id, lv || 1, sv.up);
  return (
    <div className={`ar-card ${lv ? '' : 'lock'}`} data-arcade={id}>
      <div className="sd-h"><span className="sd-ic" aria-hidden="true">{info.icon}</span><b>{info.label}</b><small className="muted">{lv ? `Stufe ${lv} von ${info.levels.length}: ${info.levels[lv - 1]}` : `Erst ${info.needs} bauen`}</small></div>
      <p className="muted">{info.role}</p>
      {lv ? <>
        {id !== 'park' && <p className="ar-menu" aria-label="Angebot">{cfg.items.map(i => <span key={i.id} title={i.label}>{i.icon} {i.label}</span>)}</p>}
        <p className="muted">{id === 'park' ? `Platz ${cfg.lot.size}×${cfg.lot.size} mit etwa ${cfg.lot.cars} Fahrzeugen${cfg.lot.bus ? ', dazu Shuttlebusse' : ''}` : id === 'fest' ? `${cfg.spots} Tische` : `${cfg.spots} Ausgabefenster`}{lv < info.levels.length ? ` · nächste Stufe (${info.levels[lv]}) bringt mehr` : ' · voll ausgebaut'}</p>
        <p><b>🪙 {D(sv.coins)} Taler</b> · Bestwert {sv.best} {id === 'park' ? 'Autos' : 'Gäste'} · Bonus diese Woche noch +{D(left)}</p>
        <div className="ar-ups">
          {UPGRADES[id].map(u => {
            const n = sv.up[u.key] ?? 0, cost = upgradeCost(u, n);
            return (
              <div key={u.key} className="ar-up">
                <span><b>{u.label}</b> <small className="muted">{u.info} · {n}/{u.max}</small></span>
                {n < u.max ? <button className="ghost" disabled={cost > sv.coins} onClick={() => onBuy(u.key)}>🪙 {D(cost)}</button> : <small className="pd-ok">voll</small>}
              </div>
            );
          })}
        </div>
        <button className="go" onClick={onPlay}>Schicht starten ▸</button>
      </> : <button className="ghost" onClick={onBuild}>Zum Ausbau: {info.needs}</button>}
    </div>
  );
}

/** Eine Schicht: Vollbild-Spielfeld mit Zeichenschleife */
export function ArcadeGame({ cfg, onEnd, onQuit }: { cfg: ArcadeConfig; onEnd: (r: ShiftResult) => void; onQuit: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const world = useRef<ArcadeWorld>(createWorld(cfg));
  const [over, setOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!;
    let raf = 0, last = performance.now(), down = false;
    const keys = new Set<string>();
    const fit = () => {
      const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    };
    fit();
    const toWorld = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
    const pd = (e: PointerEvent) => { down = true; c.setPointerCapture?.(e.pointerId); const p = toWorld(e); setTarget(world.current, p.x, p.y); };
    const pm = (e: PointerEvent) => { if (!down) return; const p = toWorld(e); setTarget(world.current, p.x, p.y); };
    const pu = () => { down = false; };
    const kd = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || 'wasd'.includes(e.key)) { keys.add(e.key); e.preventDefault(); } };
    const ku = (e: KeyboardEvent) => keys.delete(e.key);
    c.addEventListener('pointerdown', pd); c.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('resize', fit);
    const loop = (t: number) => {
      const w = world.current, dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = Math.max(last, t);
      if (!pausedRef.current) {
        if (keys.size) {
          const k = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
          const dx = k('ArrowRight', 'd') - k('ArrowLeft', 'a'), dy = k('ArrowDown', 's') - k('ArrowUp', 'w');
          setTarget(w, w.player.x + dx * 30, w.player.y + dy * 30);
        }
        step(w, dt);
      }
      g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
      drawArcade(w, g);
      if (w.over) { setOver(true); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('pointerdown', pd); c.removeEventListener('pointermove', pm); window.removeEventListener('pointerup', pu);
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('resize', fit);
    };
  }, []);
  const w = world.current;
  return (
    <div className="ar-ov" role="dialog" aria-label={ARCADE_INFO[cfg.id].label}>
      <div className="ar-top">
        <b>{ARCADE_INFO[cfg.id].icon} {ARCADE_INFO[cfg.id].label}</b>
        <button className="ghost" onClick={() => setPaused(!paused)} disabled={over}>{paused ? 'Weiter' : 'Pause'}</button>
        <button className="ghost" onClick={onQuit}>Abbrechen</button>
      </div>
      <div className="ar-stage"><canvas ref={cv} className="ar-cv" aria-label="Spielfeld" /></div>
      {over && (
        <div className="ar-end" role="status">
          <h2>Schicht vorbei</h2>
          <p>{w.served} Gäste bedient, {w.missed} sind verärgert gegangen.</p>
          <p>🪙 {D(w.coins)} Taler verdient.</p>
          <button className="go" onClick={() => onEnd({ served: w.served, missed: w.missed, coins: w.coins })}>Verbuchen</button>
        </div>
      )}
      {paused && !over && <div className="ar-end"><h2>Pause</h2><button className="go" onClick={() => setPaused(false)}>Weiter</button></div>}
    </div>
  );
}
