import { useState, type JSX } from 'react';
import { LoanList, MarketTab, OffersTab } from './Transfers.tsx';
import { SponsorsTab } from './Sponsors.tsx';
import {
  MARKET_LABEL, overall, costForecast, incomeForecast, natFlag, transferWindow, interestOf, marketValue, naturalPos, payroll, seasonEnd, setMarket, yearsLeft,
  type Club, type Finances, type MarketStatus, type Season,
} from '@rugby/shared';

export type FinanceTab = 'overview' | 'sponsors' | 'contracts' | 'offers' | 'transfers' | 'market' | 'loans' | 'planning';
/** Reiter des Bereichs Transfers (die übrigen gehören zu Verein: Finanzen und Sponsoren) */
const TRANSFER_TABS = new Set<FinanceTab>(['offers', 'transfers', 'market', 'loans', 'contracts', 'planning']);
const TABS: [FinanceTab, string][] = [['overview', 'Übersicht'], ['sponsors', 'Sponsoren'], ['contracts', 'Verträge'], ['offers', 'Angebote'], ['transfers', 'Transfermarkt'], ['market', 'Transferliste'], ['loans', 'Leihen'], ['planning', 'Kaderplanung']];
const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const GROUPS: [string, number[]][] = [['Erste Reihe', [1, 2, 3]], ['Zweite Reihe', [4, 5]], ['Dritte Reihe', [6, 7, 8]], ['Halbspieler', [9, 10]], ['Center', [12, 13]], ['Back Three', [11, 14, 15]]];

interface Props {
  season: Season;
  club: Club;
  fin: Finances;
  tab: FinanceTab;
  focus?: string | null;
  onTab: (t: FinanceTab) => void;
  onFin: (f: Finances) => void;
  onClub: (c: Club) => void;
  onYouth: () => void;
  onPlayer: (id: string, tab?: 'contract' | 'overview') => void;
  onLineup: () => void;
}

/** Finanzbereich: Budget, Verträge, Transferliste, Leihen, Kaderplanung. Jeder Spieler verlinkt auf seine Details. */
export function FinanceView({ season, club, fin, tab, focus, onTab, onFin, onClub, onYouth, onPlayer, onLineup }: Props) {
  const end = seasonEnd(season);
  const players = club.squad.players;
  const age = (id: string) => club.dev[id]?.age ?? 26;
  const value = (id: string) => marketValue(players.find(p => p.id === id)!, age(id), fin.contracts[id], end);
  const ovr = (id: string) => { const p = players.find(x => x.id === id); return p ? overall({ ...p, rt: club.rt[id] ?? p.rt }) : 50; };
  const sum = payroll(fin), inc = incomeForecast(season, fin, club.popularity), incSum = inc.reduce((a, x) => a + x.amount, 0);
  const costs = costForecast(season, fin, incSum), staff = costs[0].amount, ops = costs[1].amount + costs[2].amount;
  const result = incSum - sum - staff - ops;
  const name = (id: string) => <button className="linkish" onClick={() => onPlayer(id)}>{players.find(p => p.id === id)?.name ?? id}</button>;
  const [sort, setSort] = useState<'until' | 'salary' | 'value' | 'name'>('until');
  const [pick, setPick] = useState('');

  let body: JSX.Element;
  if (tab === 'sponsors') body = <SponsorsTab season={season} club={club} fin={fin} onFin={onFin} />;
  else if (tab === 'offers') body = <OffersTab season={season} club={club} fin={fin} onClub={onClub} onPlayer={onPlayer} />;
  else if (tab === 'transfers') body = <MarketTab season={season} club={club} fin={fin} onClub={onClub} focus={focus ?? null} />;
  else if (tab === 'contracts') {
    const rows = [...players].sort((a, b) => {
      const ca = fin.contracts[a.id], cb = fin.contracts[b.id];
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'salary') return (cb?.salary ?? 0) - (ca?.salary ?? 0);
      if (sort === 'value') return value(b.id) - value(a.id);
      return (ca?.until ?? 0) - (cb?.until ?? 0) || (cb?.salary ?? 0) - (ca?.salary ?? 0);
    });
    const th = (k: typeof sort, l: string) => <th><button className={`linkish${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>{l}{sort === k ? ' ▾' : ''}</button></th>;
    body = (
      <div className="panel">
        <h2>Verträge</h2>
        <p className="muted">Gehaltssumme {T(sum)} von {T(fin.wageBudget)} pro Jahr. Auslaufende Verträge stehen oben. Klicke einen Namen für die Spielerdetails.</p>
        <div className="fin-scroll">
          <table className="pd-table fin-table">
            <thead><tr>{th('name', 'Spieler')}<th>Pos.</th><th>Alter</th><th>Stärke</th>{th('salary', 'Gehalt')}{th('until', 'Vertrag bis')}{th('value', 'Marktwert')}<th></th></tr></thead>
            <tbody>{rows.map(p => {
              const c = fin.contracts[p.id], yl = c ? yearsLeft(c, end) : 0, st = fin.market[p.id];
              return (
                <tr key={p.id} className={`${focus === p.id ? 'focus' : ''}${yl === 0 ? ' exp' : ''}`}>
                  <td>{natFlag(p.nat)} {name(p.id)}{st && <small className="tag-m"> {MARKET_LABEL[st]}</small>}{c?.loan && <small className="tag-m"> Leihe</small>}{fin.leaving?.[p.id] && <small className="warn"> geht zu {fin.leaving[p.id]}</small>}</td>
                  <td>{naturalPos(p)}</td><td>{age(p.id)}</td><td>{ovr(p.id)}</td>
                  <td>{c ? T(c.salary) : '–'}</td>
                  <td>{c ? `30.6.${c.until}` : '–'}{yl === 0 && <small className="warn"> läuft aus</small>}</td>
                  <td>{T(value(p.id))}</td>
                  <td><button className="ghost sm" onClick={() => onPlayer(p.id, 'contract')}>Verhandeln ▸</button></td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </div>
    );
  } else if (tab === 'market' || tab === 'loans') {
    const status: MarketStatus = tab === 'market' ? 'transfer' : 'loan';
    const listed = players.filter(p => fin.market[p.id] === status);
    const free = players.filter(p => !fin.market[p.id]);
    body = (
      <div className="panel">
        <h2>{tab === 'market' ? 'Transferliste' : 'Leihen'}</h2>
        <p className="muted">{tab === 'market'
          ? 'Spieler, die der Verein abgeben möchte. Im Transferfenster melden sich interessierte Vereine mit Angeboten, die du unter Angebote annimmst, ablehnst oder nachverhandelst.'
          : 'Spieler, die Spielpraxis bei einem anderen Verein sammeln sollen (meist junge Ergänzungsspieler). Vereine bieten eine Leihe mit Laufzeit und übernehmen einen Teil des Gehalts.'}</p>
        {tab === 'loans' && <><h3>Laufende Leihen</h3><LoanList fin={fin} onPlayer={onPlayer} /><h3>Leihliste</h3></>}
        {listed.length ? (
          <table className="pd-table">
            <thead><tr><th>Spieler</th><th>Pos.</th><th>Alter</th><th>Marktwert</th><th>Interesse</th><th></th></tr></thead>
            <tbody>{listed.map(p => (
              <tr key={p.id} className={focus === p.id ? 'focus' : ''}>
                <td>{name(p.id)}</td><td>{naturalPos(p)}</td><td>{age(p.id)}</td><td>{T(value(p.id))}</td>
                <td>{interestOf(p, value(p.id))} Vereine</td>
                <td><button className="ghost sm" onClick={() => onFin(setMarket(fin, p, null, season))}>Herunternehmen</button></td>
              </tr>))}</tbody>
          </table>
        ) : <p className="muted">Noch niemand gelistet.</p>}
        <div className="pd-links">
          <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Spieler wählen">
            <option value="">Spieler hinzufügen …</option>
            {free.filter(p => !p.pc).map(p => <option key={p.id} value={p.id}>{p.name} ({naturalPos(p)}, {age(p.id)} J.)</option>)}
          </select>
          <button className="ghost" disabled={!pick} onClick={() => { const p = players.find(x => x.id === pick); if (p) onFin(setMarket(fin, p, status, season)); setPick(''); }}>{tab === 'market' ? 'Auf die Transferliste' : 'Zur Leihe anbieten'}</button>
        </div>
      </div>
    );
  } else if (tab === 'planning') {
    body = (
      <div className="panel">
        <h2>Kaderplanung</h2>
        <p className="muted">Wie gut ist jede Mannschaftsposition besetzt, wie alt sind die Spieler und wessen Vertrag läuft aus? So siehst du, wo verlängert, verkauft oder verpflichtet werden sollte.</p>
        <table className="pd-table">
          <thead><tr><th>Positionsgruppe</th><th>Spieler</th><th>Ø Alter</th><th>Ø Stärke</th><th>Verträge laufen aus</th></tr></thead>
          <tbody>{GROUPS.map(([g, ns]) => {
            const ps = players.filter(p => ns.includes(p.natural));
            const exp = ps.filter(p => fin.contracts[p.id] && yearsLeft(fin.contracts[p.id], end) === 0);
            const avg = (f: (id: string) => number) => ps.length ? Math.round(ps.reduce((a, p) => a + f(p.id), 0) / ps.length) : 0;
            return (
              <tr key={g}>
                <td>{g}</td><td>{ps.length}</td><td>{avg(age)}</td><td>{avg(ovr)}</td>
                <td>{exp.length ? exp.map((p, i) => <span key={p.id}>{i ? ', ' : ''}{name(p.id)}</span>) : '–'}</td>
              </tr>);
          })}</tbody>
        </table>
        <div className="pd-links">
          <button className="ghost" onClick={onLineup}>Zur Aufstellung</button>
          <button className="ghost" onClick={() => onTab('contracts')}>Alle Verträge ▸</button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="panel">
        <h2>Übersicht</h2>
        <div className="pd-facts">
          <div className="pd-fact"><small>Kontostand</small><b>{T(fin.balance)}</b></div>
          <div className="pd-fact"><small>Transferbudget</small><b>{T(fin.transferBudget)}</b></div>
          <div className="pd-fact"><small>Gehaltsbudget</small><b>{T(fin.wageBudget)} / Jahr</b></div>
          <div className="pd-fact"><small>Gehälter</small><b>{T(sum)} / Jahr</b></div>
        </div>
        <div className="st"><span>Gehaltsbudget ausgeschöpft</span><i><em style={{ width: `${Math.min(100, (sum / fin.wageBudget) * 100)}%` }} /></i><b>{Math.round((sum / fin.wageBudget) * 100)} %</b></div>
        <h3>Prognose Saison {end - 1}/{String(end).slice(2)}</h3>
        <table className="pd-table">
          <tbody>
            {inc.map(x => <tr key={x.label}><td>{x.label}</td><td className="num-r ok">+{T(x.amount)}</td></tr>)}
            <tr><td>Spielergehälter</td><td className="num-r bad">−{T(sum)}</td></tr>
            {costs.map(x => <tr key={x.label}><td>{x.label}</td><td className="num-r bad">−{T(x.amount)}</td></tr>)}
            <tr className="sum"><td>Ergebnis</td><td className={`num-r ${result >= 0 ? 'ok' : 'bad'}`}>{result >= 0 ? '+' : '−'}{T(Math.abs(result))}</td></tr>
          </tbody>
        </table>
        <h3>Letzte Vorgänge</h3>
        <ul className="pd-list">{fin.ledger.slice(0, 8).map((e, i) => <li key={i}><small className="muted">{e.date.split('-').reverse().join('.')}</small> {e.text}</li>)}</ul>
      </div>
    );
  }

  const expiring = players.filter(p => fin.contracts[p.id] && yearsLeft(fin.contracts[p.id], end) === 0).length;
  return (
    <>
      <header className="top">
        <div className="ttl">{TRANSFER_TABS.has(tab)
          ? <><h1>Transfers · {TABS.find(t => t[0] === tab)?.[1]}</h1><p>Angebote, Markt, Leihen und Verträge · Transferbudget {T(fin.transferBudget)} · Saison {end - 1}/{String(end).slice(2)}</p></>
          : <><h1>{tab === 'sponsors' ? 'Sponsoren' : 'Finanzen'}</h1><p>Kontostand {T(fin.balance)} · Saison {end - 1}/{String(end).slice(2)}</p></>}</div>
      </header>
      <main className="game pd">
        <section>
          {body}
        </section>
        <aside>
          <div className="panel">
            <h2>Auf einen Blick</h2>
            <p className="muted">{transferWindow(season.date).text}.</p>
            <p className="muted">{expiring} Vertr{expiring === 1 ? 'ag läuft' : 'äge laufen'} am Saisonende aus. {Object.values(fin.market).filter(x => x === 'transfer').length} auf der Transferliste, {Object.values(fin.market).filter(x => x === 'loan').length} auf der Leihliste.</p>
            <div className="pd-links col">
              <button className="ghost" onClick={() => onTab('sponsors')}>Sponsoren ▸</button>
              <button className="ghost" onClick={() => onTab('contracts')}>Auslaufende Verträge ▸</button>
              <button className="ghost" onClick={() => onTab('planning')}>Kaderplanung ▸</button>
              <button className="ghost" onClick={() => onTab('offers')}>Angebote ({(fin.offers ?? []).length}) ▸</button>
              <button className="ghost" onClick={() => onTab('transfers')}>Transfermarkt ▸</button>
              <button className="ghost" onClick={onYouth}>Jugend ▸</button>
              <button className="ghost" onClick={onLineup}>Zur Aufstellung ▸</button>
            </div>
          </div>
        </aside>
      </main>
    </>
  );
}
