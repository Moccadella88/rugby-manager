import { useEffect, useRef, useState } from 'react';
import { aimAt, kickAim, type PlayerState, type Vec, type Wind } from '@rugby/shared';

const de = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

/**
 * Kick-Minispiel (Penalty oder Conversion, selbst gespielt): Der Pfeil schwenkt von links nach rechts und zurück.
 * Antippen, Leertaste oder „Stopp“ hält ihn an. Sicht aus den Augen des Kickers auf die Stangen.
 */
export function KickGame({ kicker, from, wind, kind, onKick, onCancel }: {
  kicker: PlayerState; from: Vec; wind: Wind; kind: 'pen' | 'conv';
  onKick: (aim: number) => void; onCancel?: () => void;
}) {
  const a = kickAim(kicker, from, wind);
  const [aim, setAim] = useState(-1);
  const [stopped, setStopped] = useState<number | null>(null);
  const t0 = useRef(performance.now()), live = useRef(-1), done = useRef(false);

  useEffect(() => {
    let raf = 0;
    const loop = () => { live.current = aimAt(performance.now() - t0.current, a.sweepMs); setAim(live.current); raf = requestAnimationFrame(loop); };
    if (stopped === null) raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stopped, a.sweepMs]);

  const stop = () => {
    if (done.current) return;
    done.current = true;
    const v = Math.round(live.current * 1000) / 1000;
    setStopped(v); setAim(v);
    setTimeout(() => onKick(v), 650);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); stop(); }
      else if (e.code === 'Escape' && onCancel && !done.current) { e.stopPropagation(); onCancel(); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  // Zeichnung: Ball unten in der Mitte, Stangen oben; aim ±1 entspricht ±spread Metern an den Stangen
  const W = 320, Hh = 230, top = 46, cx = W / 2, half = W / 2 - 14;
  const px = (m: number) => cx + (m / a.spread) * half;
  const post = a.half + 0.15, tipX = cx + aim * half;
  const driftTxt = Math.abs(a.drift) < 0.2 ? 'kaum Seitenwind' : `${de(Math.abs(a.drift))} m nach ${a.drift < 0 ? 'links' : 'rechts'}`;
  const carryTxt = Math.abs(a.carry) < 0.5 ? '' : a.carry > 0 ? `, Rückenwind +${de(a.carry)} m` : `, Gegenwind ${de(a.carry)} m`;
  const far = a.dist > a.reach;
  // Das Ergebnis entscheidet die Engine (mit etwas Streuung je nach Kicktechnik); hier nur der gestoppte Pfeil
  const res: boolean | null = null;

  return (
    <div className="modal-bg kick-bg" onPointerDown={e => { if (e.target === e.currentTarget) stop(); }}>
      <div className="modal-box kick-game" role="dialog" aria-label={kind === 'pen' ? 'Penalty aufs Tor' : 'Conversion'}>
        <h2>{kind === 'pen' ? 'Penalty aufs Tor' : 'Conversion'}</h2>
        <span className="mt">Nr. {kicker.shirt ?? kicker.n} {kicker.name} · {Math.round(a.dist)} m bis zu den Stangen · Winkel {a.angle}° · Reichweite {Math.round(a.reach)} m</span>
        <svg viewBox={`0 0 ${W} ${Hh}`} className="kick-svg" onPointerDown={stop}>
          <rect x="0" y="0" width={W} height={Hh} rx="10" className="kick-sky" />
          {/* Zielbereich: so breit, wie der Kicker die Stangen aus seinem Winkel sieht */}
          <rect x={px(-a.half)} y={top - 34} width={Math.max(2, px(a.half) - px(-a.half))} height={44} className="kick-zone" />
          {/* Stangen und Querlatte */}
          <line x1={px(-post)} y1={top - 34} x2={px(-post)} y2={top + 26} className="kick-post" />
          <line x1={px(post)} y1={top - 34} x2={px(post)} y2={top + 26} className="kick-post" />
          <line x1={px(-post)} y1={top + 10} x2={px(post)} y2={top + 10} className="kick-post" />
          {/* Wind: Pfeil oben */}
          {Math.abs(a.drift) >= 0.2 && <g className="kick-wind">
            <line x1={cx} y1={14} x2={px(a.drift)} y2={14} />
            <polygon points={`${px(a.drift)},14 ${px(a.drift) - Math.sign(a.drift) * 7},9 ${px(a.drift) - Math.sign(a.drift) * 7},19`} />
          </g>}
          {/* Pfeil */}
          <line x1={cx} y1={Hh - 22} x2={tipX} y2={top - 14} className={`kick-arrow${res === null ? '' : res ? ' ok' : ' bad'}`} />
          <circle cx={tipX} cy={top - 14} r="5" className={`kick-tip${res === null ? '' : res ? ' ok' : ' bad'}`} />
          <ellipse cx={cx} cy={Hh - 18} rx="9" ry="6" className="kick-ball" />
        </svg>
        <span className="mt">Wind: {driftTxt}{carryTxt}. {far ? 'Achtung: zu weit für diesen Kicker. ' : ''}Je besser die Kicktechnik, desto langsamer schwenkt der Pfeil. Je spitzer der Winkel, desto schmaler das Ziel zwischen den Stangen.</span>
        <div className="row c">
          <button className="go-inline" disabled={stopped !== null} onClick={stop}>{stopped === null ? 'Stopp (Leertaste)' : 'Kick …'}</button>
          {onCancel && stopped === null && <button className="ghost" onClick={onCancel}>Doch nicht kicken</button>}
        </div>
      </div>
    </div>
  );
}
