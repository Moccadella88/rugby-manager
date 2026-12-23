import { createContext, useContext, useEffect, type ReactNode } from 'react';
import {
  POSITIONS, RATING_KEYS, RuleError, STAT_LABELS, TRAITS, clubLegends, clubTitles, countryOfTeam, estText, headToHead, memberOf, natFlag, natName, opponentSquad,
  overall, marketValue, ownGames, altOf, POS_SHORT, foreignValue, fmtT, seasonEnd, playStyle, playerEstimate, playerKnowledge, scoutOf, setScoutTask, staffOf, taskLabel, teamById, teamEstimate, teamKnowledge, teamPreview, longDate, shortDate,
  type Club, type Season, type SquadPlayer,
} from '@rugby/shared';
import { FormChips } from '../league/LeagueViews.tsx';

export type InfoTarget = { kind: 'team'; id: string } | { kind: 'player'; team: string; name: string };

interface InfoCtx {
  season: Season;
  club: Club;
  onClub: (c: Club) => void;
  open: (t: InfoTarget) => void;
  /** Eigener Spieler: Spielerseite mit Gespräch, Vertrag und Verlängerung */
  onOwnPlayer: (id: string, tab?: 'overview' | 'contract') => void;
  /** Fremder Spieler: auf dem Transfermarkt ansehen */
  onMarket: (team: string, name: string) => void;
  /** Finanzbereich auf einem Reiter öffnen (z. B. Angebote) */
  onOffers?: () => void;
}
const Ctx = createContext<InfoCtx | null>(null);
export const InfoProvider = ({ value, children }: { value: InfoCtx; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useInfo = () => useContext(Ctx);

const safeTeam = (id: string) => { try { return teamById(id); } catch { return null; } };
const tierOfTeam = (s: Season, id: string): number => (s.league && (s.fixtures.some(f => f.home === id || f.away === id)) ? s.league.tier : Number(/^[a-z]{2}(\d)-/.exec(id)?.[1] ?? 1));

/** Vereinsname zum Anklicken: öffnet die Vereinsübersicht */
export function TeamLink({ id, short, children }: { id: string; short?: boolean; children?: ReactNode }) {
  const ctx = useInfo(), t = safeTeam(id);
  const label = children ?? (t ? (short ? t.short : t.name) : id);
  if (!ctx || !t) return <>{label}</>;
  return <button type="button" className="info-link" title={`Übersicht: ${t.name}`} onClick={e => { e.stopPropagation(); ctx.open({ kind: 'team', id }); }}>{label}</button>;
}

/** Spielername zum Anklicken: eigener Spieler öffnet die Spielerseite, fremder die Spielerübersicht */
export function PlayerLink({ team, name, id, children }: { team: string; name: string; id?: string; children?: ReactNode }) {
  const ctx = useInfo();
  if (!ctx) return <>{children ?? name}</>;
  const own = team === ctx.season.user;
  return <button type="button" className="info-link" title={`Spieler: ${name}`} onClick={e => {
    e.stopPropagation();
    if (own) { const p = ctx.club.squad.players.find(x => (id ? x.id === id : x.name === name)); if (p) ctx.onOwnPlayer(p.id); }
    else ctx.open({ kind: 'player', team, name });
  }}>{children ?? name}</button>;
}

/** Overlay mit Vereins- oder Spielerübersicht */
export function InfoModal({ target, onClose }: { target: InfoTarget | null; onClose: () => void }) {
  useEffect(() => {
    if (!target) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [target, onClose]);
  if (!target) return null;
  return (
    <div className="info-ov" role="dialog" aria-modal="true" aria-label="Übersicht" onClick={onClose}>
      <div className="info-box" onClick={e => e.stopPropagation()}>
        <button className="ghost info-x" onClick={onClose} aria-label="Schließen">✕</button>
        {target.kind === 'team' ? <TeamInfo id={target.id} /> : <PlayerInfo team={target.team} name={target.name} />}
      </div>
    </div>
  );
}

/** Scout-Auftrag aus der Übersicht */
function ScoutButton({ task, label }: { task: Parameters<typeof setScoutTask>[2]; label: string }) {
  const ctx = useInfo()!;
  const scout = memberOf(staffOf(ctx.club.fin, ctx.season), 'scout'), cur = scoutOf(ctx.club).task;
  const same = !!cur && !!task && JSON.stringify(cur) === JSON.stringify(task);
  if (!scout) return <small className="muted">Für genaue Werte brauchst du einen Scout (Mitarbeiter).</small>;
  return (
    <span className="info-scout">
      <button className={same ? 'ghost on' : 'ghost'} disabled={same} onClick={() => { try { ctx.onClub(setScoutTask(ctx.club, ctx.season, task)); } catch (e) { if (!(e instanceof RuleError)) throw e; } }}>{same ? 'Scout ist dran' : label}</button>
      {cur && !same && <small className="muted">Scout {scout.name} {taskLabel(cur)}; ein neuer Auftrag ersetzt das.</small>}
    </span>
  );
}

function TeamInfo({ id }: { id: string }) {
  const ctx = useInfo()!, { season: s, club } = ctx, t = teamById(id), own = id === s.user;
  const pv = teamPreview(s, club, id);
  const know = teamKnowledge(club, s, id);
  const country = countryOfTeam(id), tier = tierOfTeam(s, id);
  const squad: SquadPlayer[] = own ? club.squad.players : opponentSquad(id).players;
  const est = (v: number, w: string) => (own ? String(v) : estText(teamEstimate(club, s, id, v, w)));
  const next = own ? null : s.fixtures.find(f => !f.result && f.date >= s.date && ((f.home === s.user && f.away === id) || (f.away === s.user && f.home === id)));
  const me = next ? teamPreview(s, club, s.user) : null;
  const titles = clubTitles(id, country, tier, club.hist);
  const h2h = own ? null : headToHead(s.user, id, country, tier, club.hist, ownGames(s).filter(g => g.opp === id));
  const legends = clubLegends(id, own ? club.hist : undefined).slice(0, 5);
  const sorted = [...squad].sort((a, b) => a.natural - b.natural);
  return (
    <div className="info-team">
      <header className="info-head">
        <span className="crest big" style={{ background: t.color }} aria-hidden="true">{t.short}</span>
        <div>
          <h2>{t.name}</h2>
          <p className="muted">{t.city} · {t.stadium} ({t.capacity.toLocaleString('de-DE')} Plätze){pv.row.played ? ` · Platz ${pv.pos}, ${pv.row.points} Punkte` : ''}</p>
          <FormChips form={pv.form} />
        </div>
      </header>
      {next && me && (
        <section className="info-sec">
          <h3>Nächstes Spiel: {longDate(next.date)}, {next.home === s.user ? 'Heimspiel' : 'Auswärtsspiel'}</h3>
          <table className="info-cmp"><thead><tr><th>{teamById(s.user).short}</th><th></th><th>{t.short}</th></tr></thead>
            <tbody>
              {me.row.played > 0 && <tr><td>{me.pos}</td><th>Tabellenplatz</th><td>{pv.pos}</td></tr>}
              {(['overall', 'forwards', 'backs', 'bench'] as const).map(k => <tr key={k}><td>{me.strength[k]}</td><th>{({ overall: 'Stärke', forwards: 'Sturm', backs: 'Backs', bench: 'Bank' })[k]}</th><td>{est(pv.strength[k], k)}</td></tr>)}
              {me.row.played > 0 && <><tr><td>{me.pf}</td><th>Punkte/Spiel</th><td>{pv.pf}</td></tr><tr><td>{me.pa}</td><th>Gegenpunkte</th><td>{pv.pa}</td></tr></>}
            </tbody>
          </table>
        </section>
      )}
      <div className="info-grid">
        <section className="info-sec">
          <h3>Teamwerte</h3>
          <p>Stärke <b>{est(pv.strength.overall, 'overall')}</b> · Sturm {est(pv.strength.forwards, 'forwards')} · Backs {est(pv.strength.backs, 'backs')} · Bank {est(pv.strength.bench, 'bench')}</p>
          {!own && <p className="muted">Kenntnis {Math.round(know * 100)} %{know < 1 ? ', Werte als Spanne geschätzt' : ''}.</p>}
          <h3>Spielstil</h3>
          {own || know >= 0.25 ? <ul className="facts">{playStyle(id).map(x => <li key={x}>{x}</li>)}</ul> : <p className="muted">Noch kein Scoutbericht über den Spielstil.</p>}
          {!own && <ScoutButton task={{ kind: 'team', team: id }} label="Scout: Spiele beobachten" />}
        </section>
        <section className="info-sec">
          <h3>Players to watch</h3>
          <ul className="facts">{pv.watch.map((w, i) => <li key={i}><PlayerLink team={id} name={w.name}><b>{w.name}</b></PlayerLink> <small>{w.pos}</small><br />{w.why}{w.note ? <em> · {w.note}</em> : null}</li>)}</ul>
        </section>
        <section className="info-sec">
          <h3>Historie</h3>
          {titles.length ? <ul className="facts">{titles.map(x => <li key={x.comp}><b>{x.comp}</b>: {x.years.length}× ({x.years.slice(-4).join(', ')}{x.years.length > 4 ? ', …' : ''})</li>)}</ul> : <p className="muted">Noch keine Titel.</p>}
          {h2h && h2h.games > 0 && <p>Direktvergleich: {h2h.games} Spiele, {h2h.won} Siege, {h2h.drawn} Remis, {h2h.lost} Niederlagen ({h2h.pf}:{h2h.pa}).</p>}
          {legends.length > 0 && <><h3>Legenden</h3><ul className="facts">{legends.map(l => <li key={l.name}>{natFlag(l.nat)} {l.name}: {l.tries} Versuche in {l.games} Spielen ({l.years})</li>)}</ul></>}
        </section>
      </div>
      <section className="info-sec">
        <h3>Kader ({squad.length})</h3>
        <div className="fin-scroll"><table className="pd-table info-squad">
          <thead><tr><th>Spieler</th><th>Position</th><th>Neben</th><th>Alter</th><th>Stärke</th><th>Marktwert</th><th>Tore</th></tr></thead>
          <tbody>{sorted.map(p => {
            const sc = s.scorers[`${id}:${p.id}`];
            return (
              <tr key={p.id}>
                <td title={natName(p.nat)}>{natFlag(p.nat)} <PlayerLink team={id} name={p.name} id={p.id} /></td>
                <td>{POSITIONS[p.natural - 1]}</td>
                <td>{altOf(p).map(n => POS_SHORT[n]).join(', ') || '–'}</td>
                <td>{own ? club.dev[p.id]?.age ?? p.age : p.age ?? '–'}</td>
                <td>{own ? Math.round(ownOverall(club, p)) : estText(playerEstimate(club, s, id, p).overall)}</td>
                <td>{(() => { const end = seasonEnd(s); if (own) return fmtT(marketValue({ ...p, rt: club.rt[p.id] ?? p.rt }, club.dev[p.id]?.age ?? p.age ?? 26, club.fin?.contracts[p.id], end)); const e = playerEstimate(club, s, id, p).overall, lo = foreignValue(id, p, end, e.lo), hi = foreignValue(id, p, end, e.hi); return lo === hi ? fmtT(lo) : `${fmtT(lo)}–${fmtT(hi)}`; })()}</td>
                <td>{sc ? `${sc.tries} V · ${sc.points} P` : '–'}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </section>
    </div>
  );
}

/** Stärke eines eigenen Spielers mit Trainingsstand (gewichtet nach Position) */
const ownOverall = (c: Club, p: SquadPlayer) => (c.rt[p.id] ? overall({ ...p, rt: c.rt[p.id] }) : overall(p));

function PlayerInfo({ team, name }: { team: string; name: string }) {
  const ctx = useInfo()!, { season: s, club } = ctx;
  const t = safeTeam(team);
  const p = opponentSquad(team).players.find(x => x.name === name);
  if (!t || !p) return <p>Diesen Spieler gibt es nicht mehr in diesem Verein.</p>;
  const e = playerEstimate(club, s, team, p), know = playerKnowledge(club, s, team, name);
  const sc = s.scorers[`${team}:${p.id}`];
  const traits = (p.traits ?? []).map(id => TRAITS[id]).filter(Boolean);
  return (
    <div className="info-player">
      <header className="info-head">
        <span className="crest big" style={{ background: t.color }} aria-hidden="true">{p.natural}</span>
        <div>
          <h2>{natFlag(p.nat)} {p.name}</h2>
          <p className="muted">{POSITIONS[p.natural - 1]} · {p.age ?? '–'} Jahre · {natName(p.nat)} · {p.ht} cm, {p.wt} kg · <TeamLink id={team} /></p>
          <p>Marktwert <b>{(() => { const end = seasonEnd(s), lo = foreignValue(team, p, end, e.overall.lo), hi = foreignValue(team, p, end, e.overall.hi); return lo === hi ? fmtT(lo) : `${fmtT(lo)} bis ${fmtT(hi)}`; })()}</b> · Nebenposition {altOf(p).map(n => POS_SHORT[n]).join(', ') || 'keine'}</p>
          <p>Stärke <b>{estText(e.overall)}</b> <small className="muted">(Kenntnis {Math.round(know * 100)} %{e.overall.exact ? ', genau' : ', der echte Wert liegt irgendwo in der Spanne'})</small></p>
        </div>
      </header>
      <div className="info-grid">
        <section className="info-sec">
          <h3>Werte</h3>
          <table className="info-vals"><tbody>{RATING_KEYS.map(k => {
            const v = e.rt[k];
            return <tr key={k}><th>{STAT_LABELS[k]}</th><td><span className="info-bar"><i style={{ left: `${v.lo}%`, width: `${Math.max(1.5, v.hi - v.lo)}%` }} /></span></td><td>{estText(v)}</td></tr>;
          })}</tbody></table>
        </section>
        <section className="info-sec">
          <h3>Besonderheiten</h3>
          {know >= 0.5 ? (traits.length ? <ul className="facts">{traits.map(x => <li key={x.label}><b>{x.label}</b>: {x.info}</li>)}</ul> : <p className="muted">Keine besonderen Stärken oder Schwächen.</p>) : <p className="muted">Erst ein Scoutbericht verrät Stärken und Schwächen.</p>}
          <h3>Diese Saison</h3>
          <p>{sc ? `${sc.tries} Versuche, ${sc.points} Punkte` : 'Noch keine Punkte.'}</p>
          <h3>Aktionen</h3>
          <div className="btns">
            {!e.overall.exact && <ScoutButton task={{ kind: 'player', team, name }} label="Scout: auf diesen Spieler ansetzen" />}
            <button className="ghost" onClick={() => ctx.onMarket(team, name)}>Auf dem Transfermarkt ansehen</button>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Scoutberichte (für die Mitarbeiterseite) */
export function ScoutReports({ club }: { club: Club }) {
  const r = scoutOf(club).reports ?? [];
  if (!r.length) return <p className="muted">Noch keine Berichte.</p>;
  return <ul className="facts">{r.slice(0, 8).map((x, i) => <li key={i}><small>{shortDate(x.date)}</small> {x.text}</li>)}</ul>;
}
