import { STAT_LABELS, passRange, type PlayerState, type TeamId } from '@rugby/shared';

const ORDER = ['spd', 'str', 'sst', 'tck', 'pas', 'kck', 'tec', 'bsi', 'fng'] as const;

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
      {ORDER.map(k => (k === 'spd' ? bar(STAT_LABELS.spd, p.spd, 10, `${p.spd} m`) : bar(STAT_LABELS[k], p[k] ?? 0, 3)))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
    </div>
  );
}
