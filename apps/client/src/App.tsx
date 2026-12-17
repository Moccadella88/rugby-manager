import { useMemo } from 'react';
import { LocalMatchClient, SocketMatchClient } from './net/matchClient.ts';
import { MatchView } from './match/MatchView.tsx';

/**
 * Einstieg. Später kommen hier Navigation und die Managerseiten dazu
 * (Kader, Aufstellung, Finanzen, Liga). Mit ?lokal läuft das Match ohne Server.
 */
export function App() {
  const client = useMemo(() => (new URLSearchParams(location.search).has('lokal') ? new LocalMatchClient() : new SocketMatchClient()), []);
  return <MatchView client={client} />;
}
