import { useEffect, useRef, useState, type JSX } from 'react';
import {
  MATCH_MINUTES, RATING_KEYS, RuleError, SAMPLE_SQUADS, STARTERS, activeMods, advanceDay, afterMatch, autoLineup, checkFit, clubMatchData, clubTeam, createClub, createMatch,
  createSeason, dueFixture, fixtureResult, injuredOf, leagueCrowd, leagueKits, matchScorers, opponentSquad, opponentTeam, recordUserResult, simulateToEnd, syncSquad, validateLineup, weekday,
  type Club, type Lineup, type Season, type SeasonEvent, type SquadPlayer,
} from '@rugby/shared';
import { LocalMatchClient, SocketMatchClient, type LeagueMatch, type MatchClient } from './net/matchClient.ts';
import { MatchView, type MatchEnd } from './match/MatchView.tsx';
import { playedMinutes } from './match/MatchExtras.tsx';
import { LineupView } from './lineup/LineupView.tsx';
import { TrainingView } from './training/TrainingView.tsx';
import { FixturesView, ManagerNav, PreviewView, SeasonView, TableView, type ManagerPage } from './league/LeagueViews.tsx';

const STORE_KEY = 'rugby-manager.lineup.h';
const MIN_KEY = 'rugby-manager.minutes';
const CLUB_KEY = 'rugby-manager.club.v3';
const SEASON_KEY = 'rugby-manager.season.v1';
const squad = SAMPLE_SQUADS.h;
/** Pause zwischen zwei Kalendertagen beim Durchlaufen einer Woche (ms) */
const DAY_MS = 650;

/** Gespeicherte Aufstellung laden; ist sie ungültig (z. B. Kader geändert), gilt die beste Aufstellung. */
function loadLineup(): Lineup {
  try {
    return validateLineup(squad, JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'));
  } catch {
    return autoLineup(squad);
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

function loadSeason(): Season {
  try {
    const s = JSON.parse(localStorage.getItem(SEASON_KEY) ?? 'null') as Season | null;
    if (s && s.v === 1 && Array.isArray(s.fixtures)) return s;
  } catch { /* neu anlegen */ }
  return createSeason(Math.floor(Math.random() * 2 ** 31));
}

const store = (k: string, v: unknown) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch { /* nur für diese Sitzung */ } };

/** Aktuelle Gesamtbewertung eines eigenen Spielers (mit Trainingsstand) */
const clubRating = (club: Club) => (p: SquadPlayer) => {
  const r = club.rt[p.id];
  return r ? RATING_KEYS.reduce((a, k) => a + r[k], 0) / RATING_KEYS.length : 50;
};

/**
 * Einstieg: Kalender der Saison, Tabelle, Spielplan, Kader und Training, dann das Match.
 * Mit ?lokal läuft das Match ohne Server.
 */
export function App() {
  const [lineup, setLineup] = useState<Lineup>(loadLineup);
  const [club, setClubState] = useState<Club>(loadClub);
  const [season, setSeasonState] = useState<Season>(loadSeason);
  const [page, setPage] = useState<ManagerPage>('season');
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [popup, setPopup] = useState<SeasonEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number>(() => {
    try { const v = Number(localStorage.getItem(MIN_KEY)); return (MATCH_MINUTES as readonly number[]).includes(v) ? v : 20; } catch { return 20; }
  });
  const pickMinutes = (m: number) => { setMinutes(m); store(MIN_KEY, String(m)); };
  const [match, setMatch] = useState<{ no: number; client: MatchClient; ticker: boolean; watch?: boolean; fixture: string | null } | null>(null);

  const setClub = (c: Club) => { setClubState(c); store(CLUB_KEY, c); };
  const setSeason = (s: Season) => { setSeasonState(s); store(SEASON_KEY, s); };
  const save = (l: Lineup) => { setLineup(l); setError(null); store(STORE_KEY, l); };

  // Aktuelle Stände für den Wochenablauf (der Timer sieht sonst alte Werte)
  const live = useRef({ season, club });
  live.current = { season, club };

  /** Ein Kalendertag weiter. Liefert true, wenn der Ablauf anhalten soll. */
  const step = (): boolean => {
    try {
      const { season: s, club: c } = live.current;
      const r = advanceDay(s, c);
      setSeason(r.season); setClub(r.club); setError(null);
      live.current = { season: r.season, club: r.club };
      const stop = r.events.filter(e => e.pause);
      if (stop.length) setPopup(stop);
      return r.pause || weekday(r.season.date) === 6 || !!dueFixture(r.season);
    } catch (e) {
      setError(e instanceof RuleError ? e.message : 'Der Tag konnte nicht berechnet werden.');
      if (!(e instanceof RuleError)) console.error(e);
      return true;
    }
  };

  // Woche Tag für Tag durchlaufen, bis Sonntag, bis ein Ereignis anhält oder bis Stopp
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => { if (step()) setRunning(false); }, DAY_MS);
    return () => clearTimeout(t);
  });

  const due = dueFixture(season);
  const leagueOf = (): LeagueMatch | undefined => due ? { opp: due.home === season.user ? due.away : due.home, away: due.away === season.user, final: due.stage === 'final' } : undefined;
  const matchData = () => ({ ...clubMatchData(club), mods: activeMods(season) });

  // Für jeden Anstoß eine neue Verbindung mit der aktuellen Aufstellung und dem Trainingsstand
  const start = (ticker = false, watch = false) => {
    try { checkFit(club, lineup); } catch (e) { setError(e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'); setPage('lineup'); return; }
    setError(null);
    const data = matchData(), league = leagueOf();
    const client = import.meta.env.VITE_DEMO || new URLSearchParams(location.search).has('lokal') ? new LocalMatchClient(lineup, minutes, data, league) : new SocketMatchClient(lineup, minutes, data, league);
    setMatch(m => ({ no: (m?.no ?? 0) + 1, client, ticker, watch, fixture: due?.id ?? null }));
  };

  /** Ligaspiel eintragen und Frische, Verletzungen nach gespielten Minuten berechnen */
  const finish = (fixtureId: string | null, state: MatchEnd['state'], played: Record<string, number>, mins: number) => {
    const c2 = mins >= 1 ? afterMatch(club, played) : club;
    setClub(c2);
    const f = fixtureId ? season.fixtures.find(x => x.id === fixtureId) : null;
    if (f && state && !f.result) {
      const s2 = recordUserResult(season, c2, f.id, fixtureResult(f, season.user, state), matchScorers(state));
      setSeason(s2);
      setPopup(s2.events.filter(e => e.id >= season.nextId && e.kind !== 'training'));
      setPage('season');
    } else setPage(mins >= 1 ? 'training' : 'season');
  };

  const exit = (end: MatchEnd) => {
    const m = match;
    setMatch(null);
    if (end.over && m) finish(m.fixture, end.state, end.played ?? Object.fromEntries(lineup.slice(0, STARTERS).map(id => [id, end.minutes])), end.minutes);
    else if (end.minutes >= 1) { setClub(afterMatch(club, end.played ?? Object.fromEntries(lineup.slice(0, STARTERS).map(id => [id, end.minutes])))); }
  };

  /** Eigenes Spiel komplett mit dem Autopiloten berechnen (dauert ein paar Sekunden) */
  const simulate = () => {
    if (!due) return;
    try { checkFit(club, lineup); } catch (e) { setError(e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'); return; }
    setBusy('Das Spiel wird simuliert …');
    setTimeout(() => {
      try {
        const lg = leagueOf()!;
        const s0 = createMatch({ id: 'sim', seed: Math.floor(Math.random() * 2 ** 31), minutes, teams: { h: clubTeam(squad, lineup, matchData()), g: opponentTeam(lg.opp) }, crowd: leagueCrowd(lg.opp, lg.away, lg.final), kits: leagueKits(lg.opp, lg.away) });
        const fin = simulateToEnd(s0);
        finish(due.id, fin, playedMinutes(fin, minutes), minutes);
      } catch (e) { setError(e instanceof Error ? e.message : 'Simulation fehlgeschlagen.'); console.error(e); }
      setBusy(null);
    }, 30);
  };

  if (match) return <MatchView key={match.no} client={match.client} onExit={exit} ticker={match.ticker} watch={match.watch} />;

  const nav = <ManagerNav page={page} onPage={p => { setError(null); setPage(p); }} season={season} />;
  const best = () => save(autoLineup(squad, injuredOf(club), clubRating(club)));
  let body: JSX.Element;
  if (page === 'training') {
    body = <TrainingView club={club} onChange={setClub} onLineup={() => setPage('lineup')} onReset={() => setClub(createClub(squad, Math.floor(Math.random() * 2 ** 31)))} />;
  } else if (page === 'table') body = <TableView season={season} />;
  else if (page === 'fixtures') body = <FixturesView season={season} />;
  else if (page === 'preview') {
    let issue: string | null = null;
    try { checkFit(club, lineup); } catch (e) { issue = e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'; }
    body = <PreviewView season={season} club={club} busy={busy} error={error} lineupIssue={issue} onFix={best} onLineup={() => setPage('lineup')} onStart={() => start(false)} onTicker={() => start(true)} onWatch={() => start(true, true)} onSimulate={simulate} />;
  } else if (page === 'lineup') {
    const opp = due ? (due.home === season.user ? due.away : due.home) : null;
    body = (
      <LineupView
        squad={club.squad}
        opponent={opp ? opponentSquad(opp) : SAMPLE_SQUADS.g}
        context={due ? 'Ligaspiel' : 'Freundschaftsspiel'}
        lineup={lineup}
        club={club}
        mods={activeMods(season)}
        error={error}
        onChange={save}
        onReset={best}
        onStart={() => start(false)}
        onTicker={() => start(true)}
        onWatch={() => start(true, true)}
        onTraining={() => setPage('training')}
        minutes={minutes}
        onMinutes={pickMinutes}
      />
    );
  } else {
    body = (
      <SeasonView season={season} club={club} running={running} popup={popup} error={error}
        onRun={() => { setError(null); setRunning(true); }} onStop={() => setRunning(false)} onDay={() => { step(); }}
        onClosePopup={() => setPopup([])} onPreview={() => setPage('preview')}
        onNewSeason={() => { setSeason(createSeason(Math.floor(Math.random() * 2 ** 31))); setPopup([]); }} />
    );
  }
  return <>{nav}{body}</>;
}
