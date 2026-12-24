import { Suspense, lazy, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import {
  MATCH_MINUTES, RATING_KEYS, RuleError, repairLineup, ensureCaptain, setCaptain, saveTemplate, deleteTemplate, applyTemplate, SQUAD_SIZE, STARTERS, activeMods, advanceDay, afterMatch, autoLineup, checkFit, clubMatchData, clubTeam, createClub, createMatch,
  createSeason, venueOf, popularityOf, dueFixture, fixtureResult, injuredOf, leagueCrowd, leagueKits, matchScorers, opponentSquad, opponentTeam, recordUserResult, simulateToEnd, syncSquad, validateLineup, weekday,
  isTeam, userSquad, mgrOf, takeJob, makeInterview, answerInterview, speechContext, speechOptions, giveSpeech, type SpeechContext, type SpeechLine, addPlayerInterview, interviewDone, type Interview, setDrill as applyDrill, teamById, kitFor, WEEKDAYS, shortDate, addDays, type Area, createFinances, syncFinances, pcHead, startNextSeason, youthOf, mergeMods, moraleMods, syncMoves, type Finances, type Club, type Lineup, type Season, type SeasonEvent, type Squad, type SquadPlayer,
} from '@rugby/shared';
import { LocalMatchClient, SocketMatchClient, type LeagueMatch, type MatchClient } from './net/matchClient.ts';
import { MatchView, type MatchEnd } from './match/MatchView.tsx';
import { playedMinutes } from './match/MatchExtras.tsx';
import { LineupView, type BestBy } from './lineup/LineupView.tsx';
import { TrainingView } from './training/TrainingView.tsx';
import { YearView } from './league/YearView.tsx';
const Drill3D = lazy(() => import('./training/Drill3D.tsx'));
/** Fester Startwert für ein Minispiel aus einem Text */
const hashSeed = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
import { KEYS, registerSeason, saveTo, type Settings } from './game/storage.ts';
import { FinanceView, type FinanceTab } from './finance/FinanceView.tsx';
import { PlayerPage, type PlayerTab } from './finance/PlayerPage.tsx';
import { InfoModal, InfoProvider, type InfoTarget } from './info/InfoPanels.tsx';
import { StadiumView } from './club/StadiumView.tsx';
import { StatsView } from './league/StatsView';
import { CareerView } from './league/CareerView.tsx';
import { StaffView } from './club/StaffView.tsx';
import { InterviewModal } from './media/InterviewModal.tsx';
import { SpeechModal } from './media/SpeechModal.tsx';
import { YouthView } from './finance/YouthView.tsx';
import { FixturesView, ManagerNav, PreviewView, SeasonView, TableView, drillSessions, type ManagerPage } from './league/LeagueViews.tsx';

const STORE_KEY = KEYS.lineup;
const MIN_KEY = KEYS.minutes;
const CLUB_KEY = KEYS.club;
const SEASON_KEY = KEYS.season;
/** Pause zwischen zwei Kalendertagen beim Durchlaufen einer Woche (ms) */
const DAY_MS = 650;

/** Gespeicherte Aufstellung laden; ist sie ungültig (z. B. Kader geändert), gilt die beste Aufstellung. */
function loadLineup(squad: Squad): Lineup {
  try {
    return validateLineup(squad, JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'));
  } catch {
    return autoLineup(squad);
  }
}

/**
 * Vereinsstand laden. Der gespeicherte Kader gilt (Transfers, Leihen, Jugend); passt er nicht zum Verein
 * (anderer Verein, beschädigt), beginnt ein neuer Verein.
 */
function loadClub(squad: Squad): Club {
  try {
    const c = JSON.parse(localStorage.getItem(CLUB_KEY) ?? 'null') as Club | null;
    const own = c?.squad?.players;
    if (c && Array.isArray(own) && own.length >= SQUAD_SIZE && own.every(p => c.dev?.[p.id] && c.rt?.[p.id])) return syncSquad(c);
    // Alte Spielstände ohne eigenen Kader
    if (c && squad.players.every(p => c.dev?.[p.id] && c.rt?.[p.id])) return syncSquad({ ...c, squad: { ...squad, players: squad.players } });
  } catch { /* neu anlegen */ }
  return createClub(squad, Math.floor(Math.random() * 2 ** 31));
}

function loadSeason(): Season {
  try {
    const s = JSON.parse(localStorage.getItem(SEASON_KEY) ?? 'null') as Season | null;
    if (s && s.v === 1 && Array.isArray(s.fixtures)) {
      registerSeason(s);
      // Verein unbekannt (z. B. beschädigter Spielstand): neu beginnen
      if (isTeam(s.user)) return s;
    }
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
export function App({ onMenu, settings, onSwitch }: { onMenu?: () => void; settings?: Settings; onSwitch?: (s: Season, c: Club) => void }) {
  const [season, setSeasonState] = useState<Season>(loadSeason);
  // Grundkader des eigenen Vereins (Demo: der bekannte Beispielkader); im Spiel gilt der Kader des Vereinsstands
  const base = useMemo(() => userSquad(season.user), [season.user]);
  const [club, setClubState] = useState<Club>(() => loadClub(base));
  const squad = club.squad;
  const [lineup, setLineup] = useState<Lineup>(() => loadLineup(squad));
  const [page, setPage] = useState<ManagerPage>('season');
  const [info, setInfo] = useState<InfoTarget | null>(null);
  /** Offenes Trainings-Minispiel */
  const [drill, setDrill] = useState<{ dow: number; index: number; area: Area; date: string } | null>(null);
  // Spielerdetails und Finanzbereich: gewählter Spieler, Reiter und die Seite, von der man kam
  const [player, setPlayer] = useState<{ id: string; tab: PlayerTab; back: ManagerPage }>({ id: '', tab: 'overview', back: 'lineup' });
  const [finTab, setFinTab] = useState<{ tab: FinanceTab; focus: string | null }>({ tab: 'overview', focus: null });
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [drillStop, setDrillStopState] = useState<boolean>(() => { try { return localStorage.getItem(KEYS.drillStop) === '1'; } catch { return false; } });
  const pickDrillStop = (v: boolean) => { setDrillStopState(v); store(KEYS.drillStop, v ? '1' : '0'); };
  const drillStopRef = useRef(drillStop);
  drillStopRef.current = drillStop;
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

  // Laufenden Stand sofort sichern (auch vor der ersten Änderung), damit Speichern und Weiterspielen ihn finden
  useEffect(() => { store(SEASON_KEY, season); store(CLUB_KEY, club); store(STORE_KEY, lineup); store(MIN_KEY, String(minutes)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      // Auf Wunsch vor einem Tag mit Mannschaftstraining anhalten (Minispiel nur am jeweiligen Tag)
      const trainNext = drillStopRef.current && !dueFixture(r.season) && drillSessions(r.club, addDays(r.season.date, 1)).some(x => x.factor === undefined);
      return r.pause || weekday(r.season.date) === 6 || !!dueFixture(r.season) || trainNext;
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

  // Finanzen anlegen (neues Spiel, alte Spielstände) und neue Spieler mit Verträgen versorgen
  const ages = Object.fromEntries(Object.entries(club.dev).map(([id, d]) => [id, d.age]));
  // Spielertrainer: automatisch auch Cheftrainer im Stab
  const fin = pcHead(club.fin ? syncFinances(club.fin, club.squad, ages, season) : createFinances(club.squad, ages, season), club.mgr);
  useEffect(() => { if (club.fin !== fin || !club.youth || !club.mgr) setClub({ ...club, fin, youth: youthOf(club, season), mgr: mgrOf(club, season) }); }); // eslint-disable-line react-hooks/exhaustive-deps
  // Kapitän: Fehlt er (neuer Stand, Kapitän abgegeben), wählt die Mannschaft
  useEffect(() => { const c = ensureCaptain(club); if (c !== club) setClub(c); }); // eslint-disable-line react-hooks/exhaustive-deps
  // Kader geändert (Verkauf, Leihe, Vertragsende): Aufstellung reparieren
  useEffect(() => {
    // Nur Lücken füllen (abgegebene Spieler, neue Kaderliste): die eigene Aufstellung bleibt sonst erhalten
    try { validateLineup(club.squad, lineup); } catch { save(repairLineup(club.squad, lineup, injuredOf(club), clubRating(club))); }
  }, [club.squad]); // eslint-disable-line react-hooks/exhaustive-deps
  // Wechsel des Spielstands in allen Kadern (Gegner, Tabelle, Transfermarkt)
  syncMoves(fin);
  const setFin = (f: Finances) => setClub({ ...live.current.club, fin: f });
  const changeClub = (c: Club) => { setError(null); setClub(c); };
  const openPlayer = (id: string, tab: PlayerTab = 'overview') => { setError(null); setPlayer({ id, tab, back: page === 'player' ? player.back : page }); setPage('player'); };
  const openFinance = (tab: FinanceTab = 'overview', focus: string | null = null) => { setError(null); setFinTab({ tab, focus }); setPage('finance'); };

  // Seitenwechsel: wieder oben beginnen (sonst landet man mitten in der neuen Seite)
  useEffect(() => { window.scrollTo({ top: 0 }); }, [page, finTab.tab, player.id]);
  const due = dueFixture(season);
  const leagueOf = (): LeagueMatch | undefined => {
    if (!due) return undefined;
    const opp = due.home === season.user ? due.away : due.home;
    return { opp, away: due.away === season.user, final: due.stage === 'final', user: season.user, ...(season.custom ? { custom: season.custom } : {}), oppRoster: opponentSquad(opp).players, venue: venueOf(fin, season, popularityOf(club, season)) };
  };

  // Automatisch speichern im gewählten Zyklus (Tag, Woche, Monat oder nach jedem eigenen Spiel)
  const played = season.fixtures.filter(f => f.result && (f.home === season.user || f.away === season.user)).length;
  const lastAuto = useRef({ date: season.date, played });
  useEffect(() => {
    const prev = lastAuto.current;
    if (prev.date === season.date && prev.played === played) return;
    lastAuto.current = { date: season.date, played };
    if (!settings?.autosave) return;
    const c = settings.cycle;
    const due = c === 'day' ? prev.date !== season.date
      : c === 'week' ? prev.date !== season.date && weekday(season.date) === 6
      : c === 'month' ? prev.date.slice(0, 7) !== season.date.slice(0, 7)
      : played > prev.played;
    if (due) saveTo('auto');
  }, [season.date, played, settings]);
  const allMods = () => mergeMods(activeMods(season), moraleMods(club));
  const matchData = () => ({ ...clubMatchData(club), mods: allMods() });

  // Interview vor dem Spiel: erst beantworten, dann geht es los (Spielerinterviews laufen ungesehen in den Pressespiegel)
  // stage: 1 = Interview erledigt, 2 = Ansprache in der Kabine erledigt
  type Go = { kind: 'start'; ticker: boolean; watch: boolean; stage: number } | { kind: 'sim'; stage: number };
  const [iv, setIv] = useState<{ iv: Interview; then: Go | null } | null>(null);
  const [go, setGo] = useState<Go | null>(null);
  useEffect(() => { if (!go) return; const g = go; setGo(null); if (g.kind === 'sim') simulate(g.stage); else start(g.ticker, g.watch, g.stage); }); // eslint-disable-line react-hooks/exhaustive-deps
  /** Liefert true, wenn erst das Interview kommt */
  const preInterview = (then: Go): boolean => {
    if (!due || due.friendly || interviewDone(club, due.id, 'pre')) return false;
    const r = makeInterview(season, club, due, 'pre', (season.seed ^ hashSeed(due.id)) >>> 0);
    if ('iv' in r) { setIv({ iv: r.iv, then }); return true; }
    const p = addPlayerInterview(club, club.mgr, due.id, 'pre', r.item, r.effect);
    setClub({ ...p.club, mgr: p.mgr }); setGo(then);
    return true;
  };
  // Ansprache in der Kabine vor und nach dem Spiel
  const [speech, setSpeech] = useState<{ ctx: SpeechContext; options: SpeechLine[]; score?: string; then: () => void } | null>(null);
  const openSpeech = (s: Season, c: Club, f: Season['fixtures'][number], kind: 'pre' | 'post', then: () => void, score?: string) => {
    const ctx = speechContext(s, c, f, kind);
    setSpeech({ ctx, options: speechOptions(c, ctx, (s.seed ^ hashSeed(f.id + kind) ^ (c.speeches?.ids.length ?? 0)) >>> 0), score, then });
  };
  const preSpeech = (then: Go): boolean => {
    if (!due) return false;
    openSpeech(season, club, due, 'pre', () => setGo(then));
    return true;
  };
  // Für jeden Anstoß eine neue Verbindung mit der aktuellen Aufstellung und dem Trainingsstand
  const start = (ticker = false, watch = false, stage = 0) => {
    if (!due) return; // Kick-off nur an Spieltagen
    try { checkFit(club, lineup); } catch (e) { setError(e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'); setPage('lineup'); return; }
    if (stage < 1 && preInterview({ kind: 'start', ticker, watch, stage: 1 })) return;
    if (stage < 2 && preSpeech({ kind: 'start', ticker, watch, stage: 2 })) return;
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
      // Erst die Ansprache in der Kabine, dann das Interview nach dem Spiel
      const f2 = s2.fixtures.find(x => x.id === f.id);
      const interview = () => {
        const { season: s3, club: c3 } = live.current;
        if (!f2 || f2.friendly || interviewDone(c3, f2.id, 'post')) return;
        const r = makeInterview(s3, c3, f2, 'post', (s3.seed ^ hashSeed(f2.id + 'post')) >>> 0);
        if ('iv' in r) setIv({ iv: r.iv, then: null });
        else { const p = addPlayerInterview(c3, c3.mgr, f2.id, 'post', r.item, r.effect); setClub({ ...p.club, mgr: p.mgr }); }
      };
      if (f2?.result) {
        const home = f2.home === s2.user, us = home ? f2.result.h : f2.result.a, them = home ? f2.result.a : f2.result.h;
        openSpeech(s2, c2, f2, 'post', interview, `${us}:${them}`);
      } else interview();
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
  const simulate = (stage = 0) => {
    if (!due) return;
    try { checkFit(club, lineup); } catch (e) { setError(e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'); return; }
    if (stage < 1 && preInterview({ kind: 'sim', stage: 1 })) return;
    if (stage < 2 && preSpeech({ kind: 'sim', stage: 2 })) return;
    setBusy('Das Spiel wird simuliert …');
    setTimeout(() => {
      try {
        const lg = leagueOf()!;
        const s0 = createMatch({ id: 'sim', seed: Math.floor(Math.random() * 2 ** 31), minutes, teams: { h: clubTeam(squad, lineup, matchData()), g: opponentTeam(lg.opp, season.user, lg.oppRoster) }, crowd: leagueCrowd(lg.opp, lg.away, lg.final, season.user, lg.venue), kits: leagueKits(lg.opp, lg.away, season.user) });
        const fin = simulateToEnd(s0);
        finish(due.id, fin, playedMinutes(fin, minutes), minutes);
      } catch (e) { setError(e instanceof Error ? e.message : 'Simulation fehlgeschlagen.'); console.error(e); }
      setBusy(null);
    }, 30);
  };

  if (match) return <MatchView key={match.no} client={match.client} onExit={exit} ticker={match.ticker} watch={match.watch} />;

  const nav = <ManagerNav page={page} fin={finTab.tab} back={player.back} offers={fin.offers?.length ?? 0} onFinance={t => openFinance(t)} onPage={p => { setError(null); setPage(p); }} season={season} onMenu={onMenu ? () => { setRunning(false); onMenu(); } : undefined} />;
  const best = (by: BestBy = 'strength') => {
    const r = clubRating(club);
    const score = by === 'fresh' ? (p: SquadPlayer) => (club.dev[p.id]?.fresh ?? 100) + r(p) / 10
      : by === 'form' ? (p: SquadPlayer) => p.form + r(p) / 10
      : by === 'morale' ? (p: SquadPlayer) => (club.dev[p.id]?.morale ?? 60) + r(p) / 10 : r;
    save(autoLineup(squad, injuredOf(club), score));
  };
  /** Nur verletzte Starter ersetzen, der Rest der Aufstellung bleibt */
  const fixHurt = () => save(repairLineup(squad, lineup.map((id, i) => (i < STARTERS && club.dev[id]?.injury ? null : id)), injuredOf(club), clubRating(club)));
  const tplRun = (fn: () => void) => { try { fn(); } catch (e) { if (e instanceof RuleError) setError(e.message); else throw e; } };
  let body: JSX.Element;
  if (page === 'training') {
    body = <TrainingView club={club} matchDays={matchDaysOf(season)} onPlayer={(id, t) => openPlayer(id, t)} onChange={setClub} onLineup={() => setPage('lineup')} onReset={() => setClub(createClub(base, Math.floor(Math.random() * 2 ** 31)))} />;
  } else if (page === 'table') body = <TableView season={season} />;
  else if (page === 'fixtures') body = <FixturesView season={season} />;
  else if (page === 'year') body = <YearView season={season} club={club} onChange={(s2, c2) => { setSeason(s2); if (c2 !== club) setClub(c2); }} />;
  else if (page === 'finance') body = <FinanceView season={season} club={{ ...club, fin }} fin={fin} tab={finTab.tab} focus={finTab.focus} onTab={t => setFinTab({ tab: t, focus: null })} onFin={setFin} onClub={changeClub} onPlayer={openPlayer} onLineup={() => setPage('lineup')} onYouth={() => setPage('youth')} />;
  else if (page === 'stadium') body = <StadiumView season={season} club={{ ...club, fin }} fin={fin} onFin={setFin} onClub={changeClub} />;
  else if (page === 'staff') body = <StaffView season={season} fin={fin} onFin={setFin} club={{ ...club, fin }} onClub={changeClub} />;
  else if (page === 'stats') body = <StatsView season={season} club={club} />;
  else if (page === 'career') body = <CareerView season={season} club={club} onClub={changeClub} onSwitch={o => {
    try { const r = takeJob(mgrOf(club, season), o, season, Math.floor(Math.random() * 2 ** 31)); setRunning(false); onSwitch?.(r.season, r.club); }
    catch (e) { setError(e instanceof RuleError ? e.message : 'Der Wechsel hat nicht geklappt.'); }
  }} />;
  else if (page === 'youth') body = <YouthView season={season} club={{ ...club, fin }} onClub={changeClub} onPlayer={openPlayer} onFinance={() => openFinance('overview')} />;
  else if (page === 'player' && club.squad.players.some(p => p.id === player.id)) {
    const BACK: Partial<Record<ManagerPage, string>> = { lineup: 'Kader', finance: 'Finanzen', training: 'Training', season: 'Kalender', preview: 'Spieltag', youth: 'Jugend' };
    body = <PlayerPage season={season} club={club} fin={fin} id={player.id} tab={player.tab} onTab={t => setPlayer(x => ({ ...x, tab: t }))} onPlayer={id => setPlayer(x => ({ ...x, id }))}
      onFin={setFin} onClub={changeClub} onBack={() => setPage(player.back)} backLabel={player.back === 'finance' && !['overview', 'sponsors'].includes(finTab.tab) ? 'Transfers' : BACK[player.back] ?? 'Zurück'} onFinance={(t, id) => openFinance(t, id ?? null)} onLineup={() => setPage('lineup')} />;
  }
  else if (page === 'preview') {
    let issue: string | null = null;
    try { checkFit(club, lineup); } catch (e) { issue = e instanceof RuleError ? e.message : 'Aufstellung nicht möglich.'; }
    body = <PreviewView season={season} club={club} busy={busy} error={error} lineupIssue={issue} onFix={fixHurt} onLineup={() => setPage('lineup')} onStart={() => start(false)} onTicker={() => start(true)} onWatch={() => start(true, true)} onSimulate={() => simulate()} minutes={minutes} onMinutes={pickMinutes} />;
  } else if (page === 'lineup') {
    body = (
      <LineupView
        squad={club.squad}
        season={season}
        lineup={lineup}
        club={{ ...club, fin }}
        mods={allMods()}
        error={error}
        onChange={save}
        onReset={best}
        onSaveTemplate={name => tplRun(() => setClub(saveTemplate(club, name, lineup, season.date)))}
        onLoadTemplate={name => tplRun(() => save(applyTemplate(club, name, injuredOf(club), clubRating(club)).lineup))}
        onDeleteTemplate={name => setClub(deleteTemplate(club, name))}
        onCaptain={id => { try { const r = setCaptain(club, id); setClub(r.club); return r.text; } catch (e) { if (e instanceof RuleError) { setError(e.message); return null; } throw e; } }}
        onTraining={() => setPage('training')}
        onPlayer={openPlayer}
        onFinance={() => openFinance('overview')}
      />
    );
  } else {
    body = (
      <SeasonView season={season} club={club} running={running} popup={popup} error={error}
        onRun={() => { setError(null); setRunning(true); }} onStop={() => setRunning(false)} onDay={() => { step(); }}
        onClosePopup={() => setPopup([])} onPreview={() => setPage('preview')}
        drillStop={drillStop} onDrillStop={pickDrillStop}
        onDrill={(dow, index, area, date) => { setRunning(false); setDrill({ dow, index, area, date }); }}
        onNewSeason={() => {
          const r = startNextSeason(season, { ...club, fin }, Math.floor(Math.random() * 2 ** 31));
          setSeason(r.season); setClub(r.club); setPopup(r.events.filter(e => e.pause));
        }} />
    );
  }
  const me = teamById(season.user);
  const drillView = drill && (
    <Suspense fallback={<div className="r3d"><p className="r3d-err">3D-Trainingsplatz wird geladen …</p></div>}>
      <Drill3D area={drill.area} kit={kitFor(me.color, me.kit)} seed={hashSeed(`${season.label}:${drill.date}:${drill.index}`)} when={`${WEEKDAYS[drill.dow]}, ${shortDate(drill.date)}`}
        onClose={() => setDrill(null)}
        onDone={score => { setClub(applyDrill(live.current.club, drill.dow, drill.index, score)); setDrill(null); }} />
    </Suspense>
  );
  const infoCtx = {
    season, club: { ...club, fin }, onClub: changeClub, open: setInfo,
    onOwnPlayer: (id: string, tab: 'overview' | 'contract' = 'overview') => { setInfo(null); openPlayer(id, tab); },
    onOffers: () => { setInfo(null); openFinance('offers'); },
    onMarket: (team: string, name: string) => { setInfo(null); openFinance('transfers', `${team}|${name}`); },
  };
  const ivView = iv && <InterviewModal key={iv.iv.fixture + iv.iv.kind} iv={iv.iv}
    onAnswer={picks => { const c = live.current.club, r = answerInterview(c, c.mgr, iv.iv, picks, season.date); setClub({ ...r.club, mgr: r.mgr }); return r.lines; }}
    onClose={() => { const then = iv.then; setIv(null); if (then) setGo(then); }} />;
  const speechView = speech && <SpeechModal key={speech.ctx.fixture + speech.ctx.kind} ctx={speech.ctx} options={speech.options} score={speech.score}
    onPick={l => { const { season: s, club: c } = live.current, r = giveSpeech(s, c, l, speech.ctx, (s.seed ^ hashSeed(l.id + speech.ctx.fixture)) >>> 0); live.current = { season: r.season, club: r.club }; setSeason(r.season); setClub(r.club); return r.result; }}
    onClose={() => { const then = speech.then; setSpeech(null); then(); }} />;
  return <InfoProvider value={infoCtx}>{nav}{body}{drillView}{ivView}{speechView}<InfoModal target={info} onClose={() => setInfo(null)} /></InfoProvider>;
}

/** Wochentage (0 = Montag) mit eigenem Spiel in der laufenden Woche */
function matchDaysOf(season: Season): number[] {
  const d = new Date(`${season.date}T12:00:00Z`), mon = new Date(d); mon.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const iso = (x: Date) => x.toISOString().slice(0, 10), end = new Date(mon); end.setUTCDate(mon.getUTCDate() + 6);
  return [...new Set(season.fixtures.filter(f => (f.home === season.user || f.away === season.user) && f.date >= iso(mon) && f.date <= iso(end))
    .map(f => (new Date(`${f.date}T12:00:00Z`).getUTCDay() + 6) % 7))];
}
