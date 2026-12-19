import { TRAITS, type TraitId } from '@rugby/shared';

/** Besondere Fähigkeiten (grün) und Schwächen (rot) eines Spielers; Antippen oder Hovern zeigt die Wirkung */
export function TraitChips({ traits, small }: { traits?: TraitId[]; small?: boolean }) {
  const list = (traits ?? []).filter(t => TRAITS[t]);
  if (!list.length) return small ? null : <p className="tr-none muted">Keine besonderen Fähigkeiten oder Schwächen.</p>;
  return (
    <span className={`tr-chips${small ? ' small' : ''}`}>
      {list.map(t => (
        <span key={t} className={`tr-chip ${TRAITS[t].weak ? 'weak' : 'strong'}`} title={TRAITS[t].info}>
          {TRAITS[t].weak ? '▼' : '★'} {TRAITS[t].label}
        </span>
      ))}
    </span>
  );
}

/** Wirkung jeder Fähigkeit als Liste (Spielerkarte) */
export function TraitList({ traits }: { traits?: TraitId[] }) {
  const list = (traits ?? []).filter(t => TRAITS[t]);
  if (!list.length) return null;
  return (
    <ul className="tr-list">
      {list.map(t => <li key={t} className={TRAITS[t].weak ? 'weak' : 'strong'}><b>{TRAITS[t].weak ? '▼' : '★'} {TRAITS[t].label}:</b> {TRAITS[t].info}</li>)}
    </ul>
  );
}
