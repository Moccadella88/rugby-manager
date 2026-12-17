import { useState } from 'react';
import { SAMPLE_SQUADS, defaultLineup, validateLineup, type Lineup } from '@rugby/shared';
import { LocalMatchClient, SocketMatchClient, type MatchClient } from './net/matchClient.ts';
import { MatchView } from './match/MatchView.tsx';
import { LineupView } from './lineup/LineupView.tsx';

const STORE_KEY = 'rugby-manager.lineup.h';
const squad = SAMPLE_SQUADS.h;

/** Gespeicherte Aufstellung laden; ist sie ungültig (z. B. Kader geändert), gilt die Standardaufstellung. */
function loadLineup(): Lineup {
  try {
    return validateLineup(squad, JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'));
  } catch {
    return defaultLineup(squad);
  }
}

/**
 * Einstieg: erst das Spielmenü mit der Aufstellung, dann das Match.
 * Später kommen hier Navigation und weitere Managerseiten dazu (Kader, Finanzen, Liga).
 * Mit ?lokal läuft das Match ohne Server.
 */
export function App() {
  const [lineup, setLineup] = useState<Lineup>(loadLineup);
  const [match, setMatch] = useState<{ no: number; client: MatchClient } | null>(null);

  const save = (l: Lineup) => {
    setLineup(l);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(l)); } catch { /* Speicher nicht verfügbar: Aufstellung gilt nur für diese Sitzung */ }
  };

  // Für jeden Anstoß eine neue Verbindung mit der aktuellen Aufstellung
  const start = () => {
    const client = import.meta.env.VITE_DEMO || new URLSearchParams(location.search).has('lokal') ? new LocalMatchClient(lineup) : new SocketMatchClient(lineup);
    setMatch(m => ({ no: (m?.no ?? 0) + 1, client }));
  };

  if (match) return <MatchView key={match.no} client={match.client} onExit={() => setMatch(null)} />;
  return (
    <LineupView
      squad={squad}
      opponent={SAMPLE_SQUADS.g}
      lineup={lineup}
      onChange={save}
      onReset={() => save(defaultLineup(squad))}
      onStart={start}
    />
  );
}
