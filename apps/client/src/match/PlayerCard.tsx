import { FOOT_LABEL, HAND_LABEL, footOf, handOf, RATING_KEYS, STAT_LABELS, passRange, ratingOf, type PlayerState, type PlayerStats, type RatingKey, type TeamId } from '@rugby/shared';
import type { JSX } from 'react';
import { TraitList } from '../ui/TraitChips';


/** Balken für einen Wert 1–100 */
const ratingBar = (p: PlayerStats, k: RatingKey, bar: (label: string, v: number, max: number, txt?: string) => JSX.Element) => {
  const r = ratingOf(p, k);
  return bar(STAT_LABELS[k], r, 100, String(r));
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
      <p className="sides" title="Pässe und schräge Kicks zur schwachen Seite bekommen einen Malus, der mit der Weite wächst">✋ {HAND_LABEL[handOf(p)]} · 🦶 {FOOT_LABEL[footOf(p)]}</p>
      <TraitList traits={p.traits} />
      {bar('Frische', p.fr ?? 100, 100, `${Math.round(p.fr ?? 100)} %`)}
      {RATING_KEYS.map(k => ratingBar(p, k, bar))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
    </div>
  );
}
