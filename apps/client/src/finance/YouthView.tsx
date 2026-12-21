import { useMemo, useState, type JSX } from 'react';
import {
  ACADEMY_COST, ACADEMY_LABEL, MAX_SQUAD, POSITIONS, RuleError, YOUTH_AGE, YOUTH_MAX, natFlag, natName, poachYouth, potentialStars, promoteYouth, releaseYouth,
  rookieSalary, upgradeAcademy, youthOf, youthOvr, youthScouting, youthWilling, type Club, type Season, type YouthPlayer,
} from '@rugby/shared';

type Tab = 'squad' | 'scout' | 'academy';
const TABS: [Tab, string][] = [['squad', 'U20-Kader'], ['scout', 'Talentsuche'], ['academy', 'Akademie']];
const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const stars = (n: number) => '★'.repeat(Math.floor(n)) + (n % 1 ? '½' : '');

interface Props { season: Season; club: Club; onClub: (c: Club) => void; onPlayer: (id: string) => void; onFinance: () => void }

/** Jugend: U20-Kader entwickeln und hochziehen, Talente abwerben, Akademie ausbauen */
export function YouthView({ season, club, onClub, onPlayer, onFinance }: Props) {
  const yt = youthOf(club, season);
  const [tab, setTab] = useState<Tab>('squad');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sort, setSort] = useState<'pot' | 'ovr' | 'age' | 'pos'>('pot');
  const scout = useMemo(() => youthScouting(season, club), [season, club]);
  const run = (f: () => { club: Club; text: string }) => { try { const r = f(); onClub(r.club); setMsg({ ok: true, text: r.text }); } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Das ging nicht.' }); } };
  const pot = (y: YouthPlayer) => potentialStars(y, yt.level);
  const row = (y: YouthPlayer) => (
    <>
      <td title={natName(y.nat)}>{natFlag(y.nat)} {y.name}{y.from && <small className="muted"> von {y.from}</small>}</td>
      <td>{POSITIONS[y.natural - 1]}</td><td>{y.age}</td><td>{Math.round(youthOvr(y))}</td>
      <td className="stars" aria-label={`Potenzial ${pot(y)} von 5 Sternen`}>{stars(pot(y))}</td>
    </>
  );

  let body: JSX.Element;
  if (tab === 'scout') {
    body = (
      <div className="panel">
        <h2>Talentsuche</h2>
        <p className="muted">Talente aus Akademien in aller Welt (wechselt jede Woche). Der abgebende Verein bekommt eine Ausbildungsentschädigung aus deinem Transferbudget ({T(club.fin?.transferBudget ?? 0)}). Talente aus besseren Akademien kommen meist nur, wenn deine Akademie mithalten kann.</p>
        <div className="fin-scroll">
          <table className="pd-table fin-table">
            <thead><tr><th>Talent</th><th>Pos.</th><th>Alter</th><th>Stärke</th><th>Potenzial</th><th>Akademie</th><th>Entschädigung</th><th></th></tr></thead>
            <tbody>{scout.map(t => (
              <tr key={t.key}>
                {row(t.y)}
                <td>{t.clubName} <small className="muted">(Stufe {t.academy})</small></td>
                <td>{T(t.fee)}</td>
                <td><button className="ghost sm" onClick={() => run(() => poachYouth(club, season, t))}>{youthWilling(t, yt.level) ? 'Abwerben' : 'Versuchen'}</button></td>
              </tr>))}</tbody>
          </table>
        </div>
      </div>
    );
  } else if (tab === 'academy') {
    const next = yt.level + 1;
    body = (
      <div className="panel">
        <h2>Akademie</h2>
        <div className="pd-facts">
          <div className="pd-fact"><small>Stufe</small><b>{yt.level} · {ACADEMY_LABEL[yt.level]}</b></div>
          <div className="pd-fact"><small>Spieler</small><b>{yt.players.length} von {YOUTH_MAX}</b></div>
          <div className="pd-fact"><small>Neuer Jahrgang</small><b>{3 + yt.level} Talente pro Saison</b></div>
          <div className="pd-fact"><small>Kontostand</small><b>{T(club.fin?.balance ?? 0)}</b></div>
        </div>
        <p className="muted">Eine bessere Akademie lässt Talente schneller wachsen, bringt stärkere Jahrgänge, überzeugt Talente anderer Vereine und schätzt das Potenzial genauer ein (Sterne). Wer zur neuen Saison {YOUTH_AGE} wird, muss in den Profikader oder verlässt den Verein.</p>
        {yt.level < 5
          ? <button className="go" onClick={() => run(() => upgradeAcademy(club, season))}>Ausbauen auf Stufe {next} ({ACADEMY_LABEL[next]}) für {T(ACADEMY_COST[next])}</button>
          : <p className="pd-ok">Die Akademie ist in der Spitzenklasse.</p>}
      </div>
    );
  } else {
    const list = [...yt.players].sort((a, b) => sort === 'ovr' ? youthOvr(b) - youthOvr(a) : sort === 'age' ? b.age - a.age : sort === 'pos' ? a.natural - b.natural : pot(b) - pot(a) || youthOvr(b) - youthOvr(a));
    const th = (k: typeof sort, l: string) => <th><button className={`linkish${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>{l}{sort === k ? ' ▾' : ''}</button></th>;
    body = (
      <div className="panel">
        <h2>U20-Kader</h2>
        <p className="muted">Die Talente trainieren in der Akademie und werden jede Woche besser. Hochziehen gibt einen ersten Profivertrag über drei Jahre; im Profikader trainieren sie dann mit der Mannschaft. Profikader: {club.squad.players.length} von {MAX_SQUAD}.</p>
        <div className="fin-scroll">
          <table className="pd-table fin-table">
            <thead><tr><th>Talent</th>{th('pos', 'Pos.')}{th('age', 'Alter')}{th('ovr', 'Stärke')}{th('pot', 'Potenzial')}<th>Profivertrag</th><th></th></tr></thead>
            <tbody>{list.map(y => (
              <tr key={y.id} className={y.age >= YOUTH_AGE - 1 ? 'exp' : ''}>
                {row(y)}
                <td>{T(rookieSalary(y))} / Jahr</td>
                <td className="tr-act"><div>
                  <button className="go sm" onClick={() => run(() => promoteYouth(club, season, y.id))}>Hochziehen</button>
                  <button className="ghost sm" onClick={() => { onClub(releaseYouth(club, season, y.id)); setMsg({ ok: true, text: `${y.name} hat die Akademie verlassen.` }); }}>Entlassen</button></div>
                </td>
              </tr>))}</tbody>
          </table>
        </div>
        {!yt.players.length && <p className="muted">Keine Spieler in der Jugend. Werbe Talente ab oder warte auf den nächsten Jahrgang.</p>}
      </div>
    );
  }
  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Jugend</h1><p>U20 und Akademie · Stufe {yt.level} ({ACADEMY_LABEL[yt.level]}) · {yt.players.length} Talente</p></div>
      </header>
      <main className="game pd">
        <section>
          <div className="tabs" role="tablist" aria-label="Jugend">
            {TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setMsg(null); }}>{l}</button>)}
          </div>
          {body}
          {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
        </section>
        <aside>
          <div className="panel">
            <h2>Auf einen Blick</h2>
            <p className="muted">Bestes Talent: {yt.players.length ? [...yt.players].sort((a, b) => pot(b) - pot(a))[0].name : 'keins'}. Im letzten Jugendjahr: {yt.players.filter(y => y.age >= YOUTH_AGE - 1).length}.</p>
            <div className="pd-links col">
              <button className="ghost" onClick={() => setTab('scout')}>Talentsuche ▸</button>
              <button className="ghost" onClick={onFinance}>Finanzen ▸</button>
              {club.squad.players.length > 0 && <button className="ghost" onClick={() => onPlayer(club.squad.players[club.squad.players.length - 1].id)}>Neuester Profi ▸</button>}
            </div>
          </div>
        </aside>
      </main>
    </>
  );
}
