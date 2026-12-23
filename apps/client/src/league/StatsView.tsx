import type { ReactNode } from 'react';
import { TeamLink } from '../info/InfoPanels.tsx';
import { useState } from 'react';
import {
  CUPS, NATION_CUPS, clubLegends, clubTitles, compTeamName, countryById, cupTitles, groupTable, headToHead, leagueTitles, mWinner, nationLabel, nationTitles,
  ownGames, ownTries, recordWinners, teamById, teamsOf, type Club, type CompRun, type CupId, type NationCup, type Season, type Title,
} from '@rugby/shared';

type Tab = 'comps' | 'league' | 'cups' | 'nations' | 'club' | 'h2h';
const TABS: [Tab, string][] = [['comps', 'Diese Saison'], ['league', 'Liga'], ['cups', 'Vereinspokale'], ['nations', 'Nationen'], ['club', 'Verein'], ['h2h', 'Direktvergleich']];

const clubName = (id: string) => { try { return teamById(id).name; } catch { return id; } };
const clubLink = (id: string): ReactNode => <TeamLink id={id}>{clubName(id)}</TeamLink>;
const shortD = (iso: string) => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.';

/** Siegerliste mit Rekordsiegern */
function TitleList({ titles, name, user }: { titles: Title[]; name: (id: string) => ReactNode; user?: string }) {
  const rec = recordWinners(titles).filter(r => r.titles > 0);
  return (
    <div className="st-grid">
      <div className="panel">
        <h2>Rekordsieger</h2>
        <table className="tbl st-t"><thead><tr><th>#</th><th>Sieger</th><th>Titel</th><th>Finals</th><th>Zuletzt</th></tr></thead>
          <tbody>{rec.slice(0, 12).map((r, i) => <tr key={r.id} className={r.id === user ? 'me' : ''}><td>{i + 1}</td><td>{name(r.id)}</td><td><b>{r.titles}</b></td><td>{r.finals}</td><td>{r.last}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="panel">
        <h2>Alle Sieger</h2>
        <table className="tbl st-t"><thead><tr><th>Saison</th><th>Sieger</th><th>Finale</th><th>Zweiter</th></tr></thead>
          <tbody>{titles.map(t => <tr key={t.label} className={t.winner === user ? 'me' : ''}><td>{t.label}</td><td><b>{name(t.winner)}</b>{t.note ? <small className="muted"> · {t.note}</small> : null}</td><td>{t.score ?? ''}</td><td>{t.runnerUp ? name(t.runnerUp) : ''}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Laufender Wettbewerb: Gruppen und K.-o.-Runden */
function RunView({ run, user }: { run: CompRun; user: string }) {
  const ko = run.matches.filter(m => m.ko);
  const rounds = [...new Set(ko.map(m => m.round))];
  const nm = (id: string) => compTeamName(run, id);
  const fmt = (m: CompRun['matches'][number]) => m.h === undefined ? `${shortD(m.date)}` : `${m.h}:${m.a}${m.decided ? ` (${m.decided})` : ''}`;
  return (
    <>
      {run.winner && <p className="sp-ok">Sieger: <b>{nm(run.winner)}</b>{run.score ? ` (${run.score} im Finale gegen ${nm(run.runnerUp!)})` : run.note ? `, ${run.note}` : ''}</p>}
      {rounds.length > 0 && (
        <div className="panel">
          <h2>K.-o.-Runde</h2>
          {rounds.map(rd => (
            <div key={rd}><h3>{rd}</h3>
              <ul className="fx">{ko.filter(m => m.round === rd).map(m => (
                <li key={m.id} className={m.home === user || m.away === user ? 'me' : ''}>
                  <span className="fx-t r"><span className={mWinner(m) === m.home ? 'st-w' : ''}>{nm(m.home)}</span></span>
                  <b className="fx-s">{fmt(m)}</b>
                  <span className="fx-t"><span className={mWinner(m) === m.away ? 'st-w' : ''}>{nm(m.away)}</span></span>
                </li>))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <div className="st-grid">
        {run.groups.map((g, gi) => (
          <div key={gi} className="panel">
            <h2>{run.groups.length > 1 ? `Gruppe ${gi + 1}` : 'Tabelle'}</h2>
            <table className="tbl st-t"><thead><tr><th>#</th><th>Mannschaft</th><th>Sp</th><th>S</th><th>U</th><th>N</th><th>Diff</th><th>Pkt</th></tr></thead>
              <tbody>{groupTable(run, gi).map((r, i) => <tr key={r.id} className={`${r.id === user ? 'me' : ''}${run.ko.length && i < run.advance ? ' st-q' : ''}`}><td>{i + 1}</td><td>{nm(r.id)}</td><td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.pf - r.pa > 0 ? '+' : ''}{r.pf - r.pa}</td><td><b>{r.pts}</b></td></tr>)}</tbody>
            </table>
            <details><summary>Spiele</summary>
              <ul className="fx">{run.matches.filter(m => m.group === gi).map(m => (
                <li key={m.id} className={m.home === user || m.away === user ? 'me' : ''}>
                  <span className="fx-t r"><span>{nm(m.home)}</span></span><b className="fx-s">{fmt(m)}</b><span className="fx-t"><span>{nm(m.away)}</span></span><small>{m.round} · {shortD(m.date)}</small>
                </li>))}
              </ul>
            </details>
          </div>
        ))}
      </div>
    </>
  );
}

/** Reiter „Statistik“: Geschichte der Liga, Vereinspokale, Länderturniere, Vereinsrekorde, Direktvergleich */
export function StatsView({ season, club }: { season: Season; club: Club }) {
  const [tab, setTab] = useState<Tab>('comps');
  const runs = season.intl ?? [];
  const myCountry = season.league?.country ?? 'fr';
  // Zuerst der Wettbewerb mit dem eigenen Verein, sonst der Vereinspokal des eigenen Landes
  const [runId, setRunId] = useState<string>(() => (runs.find(r => r.kind === 'club' && r.groups.flat().includes(season.user))
    ?? runs.find(r => r.kind === 'club' && CUPS.find(c => c.id === r.id)?.countries.includes(myCountry)) ?? runs[0])?.id ?? '');
  // Vereinspokale: zuerst der Pokal, in dem der eigene Verein spielt (sonst der seines Landes)
  const [cup, setCup] = useState<CupId>(() => (runs.find(r => r.kind === 'club' && r.groups.flat().includes(season.user))?.id as CupId | undefined)
    ?? CUPS.find(c => c.countries.includes(myCountry))?.id ?? 'euro');
  const [nat, setNat] = useState<NationCup>('wc');
  const others = teamsOf(season).filter(id => id !== season.user);
  const [opp, setOpp] = useState(others[0] ?? '');
  const lg = season.league ?? { country: 'fr' as const, tier: 1, name: countryById('fr').tiers[0].name };
  const hist = club.hist;
  let body;
  if (tab === 'comps') {
    const run = runs.find(r => r.id === runId) ?? runs[0];
    body = !run ? <p className="muted">In dieser Saison gibt es keine internationalen Wettbewerbe.</p> : (
      <>
        <div className="btns lu-top">
          <select value={run.id} onChange={e => setRunId(e.target.value)} aria-label="Wettbewerb">
            {runs.map(r => <option key={r.id} value={r.id}>{r.name} {r.kind === 'club' ? `${r.year}/${String(r.year + 1).slice(2)}` : r.year}{r.groups.flat().includes(season.user) ? ' (mit dir)' : ''}</option>)}
          </select>
        </div>
        <p className="muted">{run.kind === 'club' ? CUPS.find(c => c.id === run.id)?.info : NATION_CUPS[run.id as NationCup].info}</p>
        <RunView run={run} user={season.user} />
      </>
    );
  } else if (tab === 'league') {
    body = <><p className="muted">Alle Meister der {lg.name} seit 2001/02 und die Saisons deiner Karriere.</p><TitleList titles={leagueTitles(lg.country, lg.tier, hist)} name={clubLink} user={season.user} /></>;
  } else if (tab === 'cups') {
    const def = CUPS.find(c => c.id === cup)!;
    body = (
      <>
        <div className="btns lu-top"><select value={cup} onChange={e => setCup(e.target.value as CupId)} aria-label="Pokal">{CUPS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <p className="muted">{def.info}</p>
        <TitleList titles={cupTitles(cup, hist)} name={clubLink} user={season.user} />
      </>
    );
  } else if (tab === 'nations') {
    body = (
      <>
        <div className="btns lu-top"><select value={nat} onChange={e => setNat(e.target.value as NationCup)} aria-label="Turnier">{(Object.keys(NATION_CUPS) as NationCup[]).map(k => <option key={k} value={k}>{NATION_CUPS[k].name}</option>)}</select></div>
        <p className="muted">{NATION_CUPS[nat].info} Die Sieger bis 2025 sind die echten.</p>
        <TitleList titles={nationTitles(nat, hist)} name={nationLabel} />
      </>
    );
  } else if (tab === 'club') {
    const titles = clubTitles(season.user, lg.country, lg.tier, hist);
    const legends = clubLegends(season.user, hist, ownTries(season, club));
    body = (
      <div className="st-grid">
        <div className="panel">
          <h2>Titel von {clubName(season.user)}</h2>
          {titles.length ? titles.map(t => <p key={t.comp}><b>{t.comp}</b> ({t.years.length}×): {t.years.join(', ')}</p>) : <p className="muted">Noch kein Titel. Das kannst du ändern.</p>}
          {(hist?.seasons.length ?? 0) > 0 && <><h3>Deine Saisons</h3><ul>{hist!.seasons.map(s => <li key={s.year}>{s.year}/{String(s.year + 1).slice(2)}: Platz {s.pos ?? '–'}{s.league.champion === season.user ? ', Meister' : ''}{Object.values(s.cups ?? {}).some(t => t?.winner === season.user) ? ', Pokalsieger' : ''}</li>)}</ul></>}
        </div>
        <div className="panel">
          <h2>Ewige Try-Scorer</h2>
          <table className="tbl st-t"><thead><tr><th>#</th><th>Spieler</th><th>Versuche</th><th>Spiele</th><th>Zeit</th></tr></thead>
            <tbody>{legends.map((l, i) => <tr key={l.name} className={l.nat === '' ? 'me' : ''}><td>{i + 1}</td><td>{l.name}</td><td><b>{l.tries}</b></td><td>{l.games || ''}</td><td>{l.years}</td></tr>)}</tbody>
          </table>
          <p className="muted">Grün hinterlegt: Spieler aus deiner Zeit als Manager.</p>
        </div>
      </div>
    );
  } else {
    const h = opp ? headToHead(season.user, opp, lg.country, lg.tier, hist, ownGames(season)) : null;
    body = (
      <>
        <div className="btns lu-top"><select value={opp} onChange={e => setOpp(e.target.value)} aria-label="Gegner">{others.map(id => <option key={id} value={id}>{clubName(id)}</option>)}</select></div>
        {h && (
          <div className="panel">
            <h2>{clubName(season.user)} gegen <TeamLink id={opp} /></h2>
            <div className="st-fx">
              <span>{h.games} Spiele</span><span className="ok">{h.won} Siege</span><span>{h.drawn} Remis</span><span className="bad">{h.lost} Niederlagen</span><span>Punkte {h.pf}:{h.pa}</span>
            </div>
            <h3>Letzte Duelle</h3>
            <ul>{h.last.map((g, i) => <li key={i}>{g.label}: {g.home ? 'zu Hause' : 'auswärts'} {g.own}:{g.other} {g.own > g.other ? '(Sieg)' : g.own === g.other ? '(Remis)' : '(Niederlage)'}</li>)}</ul>
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <header className="top"><div className="ttl"><h1>Statistik</h1><p>{lg.name} · Geschichte seit 2001 · internationale Wettbewerbe</p></div></header>
      <main className="game pd">
        <section>
          <div className="tabs" role="tablist" aria-label="Statistikbereich">
            {TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}
          </div>
          {body}
        </section>
      </main>
    </>
  );
}
