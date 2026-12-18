import { useState } from 'react';
import {
  MATCH_MINUTES, RuleError, SAMPLE_SQUADS, STARTERS, afterMatch, checkFit, clubMatchData, createClub, defaultLineup, syncSquad, validateLineup,
  type Club, type Lineup,
} from '@rugby/shared';
import { LocalMatchClient, SocketMatchClient, type MatchClient } from './net/matchClient.ts';
import { MatchView, type MatchEnd } from './match/MatchView.tsx';
import { LineupView } from './lineup/LineupView.tsx';
import { TrainingView } from './training/TrainingView.tsx';

const STORE_KEY = 'rugby-manager.lineup.h';
const MIN_KEY = 'rugby-manager.minutes';
const CLUB_KEY = 'rugby-manager.club.v2';
const squad = SAMPLE_SQUADS.h;

/** Gespeicherte Aufstellung laden; ist sie ungültig (z. B. Kader geändert), gilt die Standardaufstellung. */
function loadLineup(): Lineup {
  try {
    return validateLineup(squad, JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'));
  } catch {
    return defaultLineup(squad);
  }
}

/** Vereinsstand laden; passt er nicht mehr zum Kader, beginnt ein neuer Verein. */
function loadClub(): Club {
  try {
    const c = JSON.parse(localStorage.getItem(CLUB_KEY) ?? 'null') as Club | null;
    if (c && squad.players.every(p => c.dev?.[p.id] && c.rt?.[p.id])) return syncSquad({ ...c, squad: { ...squad, players: squad.players } });
  } catch { /* neu anlegen */ }
  return createClub(squad, Math.floor(Math.random() * 2 ** 31));
}

const store = (k: string, v: unknown) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch { /* nur für diese Sitzung */ } };

/**
 * Einstieg: Aufstellung und Training, dann das Match.
 * Später kommen hier weitere Managerseiten dazu (Finanzen, Liga).
 * Mit ?lokal läuft das Match ohne Server.
 */
export function App() {
  const [lineup, setLineup] = useState<Lineup>(loadLineup);
  const [club, setClubState] = useState<Club>(loadClub);
  const [page, setPage] = useState<'lineup' | 'training'>('lineup');
  const [error, setError] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number>(() => {
    try { const v = Number(localStorage.getItem(MIN_KEY)); return (MATCH_MINUTES as readonly number[]).includes(v) ? v : 20; } catch { return 20; }
  });
  const pickMinutes = (m: number) => { setMinutes(m); store(MIN_KEY, String(m)); };
  const [match, setMatch] = useState<{ no: number; client: MatchClient; ticker: boolean } | null>(null);

  const setClub = (c: Club) => { setClubState(c); store(CLUB_KEY, c); };
  const save = (l: Lineup) => { setLineup(l); setError(null); store(STORE_KEY, l); };

  // Für jeden Anstoß eine neue Verbindung mit der aktuellen Aufstellung und dem Trainingsstand
  const start = (ticker = false) => {
    try { checkFit(club, lineup); } catch (e) { setError(e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'); return; }
    setError(null);
    const data = clubMatchData(club);
    const client = import.meta.env.VITE_DEMO || new URLSearchParams(location.search).has('lokal') ? new LocalMatchClient(lineup, minutes, data) : new SocketMatchClient(lineup, minutes, data);
    setMatch(m => ({ no: (m?.no ?? 0) + 1, client, ticker }));
  };

  /** Nach dem Spiel: Frische-Verlust und Verletzungen nach gespielten Minuten (Starter), dann zum Training */
  const exit = (end: MatchEnd) => {
    setMatch(null);
    if (end.minutes >= 1) {
      setClub(afterMatch(club, end.played ?? Object.fromEntries(lineup.slice(0, STARTERS).map(id => [id, end.minutes]))));
      setPage('training');
    }
  };

  if (match) return <MatchView key={match.no} client={match.client} onExit={exit} ticker={match.ticker} />;
  if (page === 'training') {
    return <TrainingView club={club} onChange={setClub} onLineup={() => setPage('lineup')} onReset={() => setClub(createClub(squad, Math.floor(Math.random() * 2 ** 31)))} />;
  }
  return (
    <LineupView
      squad={club.squad}
      opponent={SAMPLE_SQUADS.g}
      lineup={lineup}
      club={club}
      error={error}
      onChange={save}
      onReset={() => save(defaultLineup(squad))}
      onStart={() => start(false)}
      onTicker={() => start(true)}
      onTraining={() => setPage('training')}
      minutes={minutes}
      onMinutes={pickMinutes}
    />
  );
}
