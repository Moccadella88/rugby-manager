import { RATING_KEYS, STAT_LABELS, passRange, ratingOf, kmhOf, type PlayerState, type PlayerStats, type RatingKey, type TeamId } from '@rugby/shared';
import type { JSX } from 'react';


/** Balken für einen Wert 1–100 (Tempo zusätzlich als Höchstgeschwindigkeit, 100 = 35 km/h) */
const ratingBar = (p: PlayerStats, k: RatingKey, bar: (label: string, v: number, max: number, txt?: string) => JSX.Element) => {
  const r = ratingOf(p, k);
  return bar(STAT_LABELS[k], r, 100, k === 'spd' ? `${r} · ${String(kmhOf(r)).replace('.', ',')} km/h` : String(r));
};

export function PlayerCard({ p, carrier, teamNames, receiver }: { p: PlayerState | null; carrier: string | null; teamNames?: Record<TeamId, string>; receiver: boolean }) {
  if (!p) return <div className="panel"><p className="muted">Fahre über einen Spieler oder klicke ihn an, um seine Werte zu sehen.</p></div>;
  const bar = (label: string, v: number, max: number, txt?: string) => (
    <div className="st" key={label}><span>{label}</span><i><em style={{ width: `${(v / max) * 100}%` }} /></i><b>{txt ?? v}</b></div>
  );
  return (
    <div className="panel">
      <div className="ph">
        <span className={`num ${p.team}`}>{p.n}</span>
        <div>
          <strong>{p.name}</strong>
          <small>{p.pos} · {p.ht} cm · {p.wt} kg · {teamNames?.[p.team]}{p.id === carrier ? ' · Ballträger' : ''}{receiver ? ' · erhält den Pass' : ''}</small>
        </div>
      </div>
      {RATING_KEYS.map(k => ratingBar(p, k, bar))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
    </div>
  );
}
