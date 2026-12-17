import { useState } from 'react';
import { MATCH_MINUTES, SAMPLE_SQUADS, defaultLineup, validateLineup, type Lineup } from '@rugby/shared';
import { LocalMatchClient, SocketMatchClient, type MatchClient } from './net/matchClient.ts';
import { MatchView } from './match/MatchView.tsx';
import { LineupView } from './lineup/LineupView.tsx';

const STORE_KEY = 'rugby-manager.lineup.h';
const MIN_KEY = 'rugby-manager.minutes';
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
  const [minutes, setMinutes] = useState<number>(() => {
    try { const v = Number(localStorage.getItem(MIN_KEY)); return (MATCH_MINUTES as readonly number[]).includes(v) ? v : 20; } catch { return 20; }
  });
  const pickMinutes = (m: number) => {
    setMinutes(m);
    try { localStorage.setItem(MIN_KEY, String(m)); } catch { /* nur für diese Sitzung */ }
  };
  const [match, setMatch] = useState<{ no: number; client: MatchClient } | null>(null);

  const save = (l: Lineup) => {
    setLineup(l);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(l)); } catch { /* Speicher nicht verfügbar: Aufstellung gilt nur für diese Sitzung */ }
  };

  // Für jeden Anstoß eine neue Verbindung mit der aktuellen Aufstellung
  const start = () => {
    const client = import.meta.env.VITE_DEMO || new URLSearchParams(location.search).has('lokal') ? new LocalMatchClient(lineup, minutes) : new SocketMatchClient(lineup, minutes);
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
      minutes={minutes}
      onMinutes={pickMinutes}
    />
  );
}
