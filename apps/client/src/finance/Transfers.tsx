import { useMemo, useState } from 'react';
import { PlayerLink, TeamLink } from '../info/InfoPanels.tsx';
import {
  COUNTRIES, NATIONS, POSITIONS, RuleError, estText, playerEstimate, bonusWorth, loanIn, loanMinShare, moveDemand, natFlag, natName, ownStrength, respondOffer, signPlayer, talkPlayer, askOf, expiring, preContractTime, transferMarket, transferWindow,
  type Club, type Finances, type MarketPlayer, type PlayerBonus, type OfferAction, type Season,
} from '@rugby/shared';

const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const dmy = (iso: string) => iso.split('-').reverse().join('.');
const pct = (v: number) => `${Math.round(v * 100)} %`;
const GROUPS: [string, number[]][] = [['Alle Positionen', []], ['Erste Reihe', [1, 2, 3]], ['Zweite Reihe', [4, 5]], ['Dritte Reihe', [6, 7, 8]], ['Halbspieler', [9, 10]], ['Center', [12, 13]], ['Back Three', [11, 14, 15]]];

type Msg = { ok: boolean; text: string } | null;
const err = (e: unknown) => (e instanceof RuleError ? e.message : 'Das ging nicht.');

/** Angebote anderer Vereine: annehmen, ablehnen oder nachverhandeln */
export function OffersTab({ season, club, fin, onClub, onPlayer }: { season: Season; club: Club; fin: Finances; onClub: (c: Club) => void; onPlayer: (id: string) => void }) {
  const [msg, setMsg] = useState<Msg>(null);
  const [want, setWant] = useState<Record<number, number>>({});
  const offers = fin.offers ?? [];
  const act = (id: number, a: OfferAction, demand?: number) => {
    try { const r = respondOffer(club, season, id, a, demand); onClub(r.club); setMsg({ ok: true, text: r.text }); }
    catch (e) { setMsg({ ok: false, text: err(e) }); }
  };
  const win = transferWindow(season.date);
  return (
    <div className="panel">
      <h2>Angebote</h2>
      <p className="muted">{win.text}. Andere Vereine bieten für Spieler auf der Transfer- oder Leihliste, für starke Spieler auch ungefragt. Nachverhandeln: Liegt deine Forderung im Rahmen, gilt sie; sonst bessert der Verein einmal nach, danach zieht er bei weiteren Forderungen zurück.</p>
      {offers.length ? (
        <div className="fin-scroll">
          <table className="pd-table fin-table">
            <thead><tr><th>Spieler</th><th>Verein</th><th>Art</th><th>Angebot</th><th>Gilt bis</th><th>Antwort</th></tr></thead>
            <tbody>{offers.map(o => {
              const p = club.squad.players.find(x => x.id === o.player);
              const loan = o.kind === 'loan', def = loan ? Math.min(1, Math.round((o.share + 0.15) * 20) / 20) : Math.round(o.fee * 1.3 / 5) * 5;
              const v = want[o.id] ?? def;
              return (
                <tr key={o.id}>
                  <td><button className="linkish" onClick={() => onPlayer(o.player)}>{p?.name ?? o.player}</button></td>
                  <td>{o.clubName}</td>
                  <td>{loan ? `Leihe bis ${dmy(o.until)}` : 'Transfer'}</td>
                  <td>{loan ? `${pct(o.share)} des Gehalts` : T(o.fee)}{o.final && <small className="warn"> letztes Angebot</small>}</td>
                  <td>{dmy(o.expires)}</td>
                  <td className="tr-act"><div>
                    <button className="go sm" onClick={() => act(o.id, 'accept')}>Annehmen</button>
                    <button className="ghost sm" onClick={() => act(o.id, 'reject')}>Ablehnen</button>
                    <span className="tr-counter">
                      <input type="number" aria-label={loan ? 'Geforderter Gehaltsanteil in Prozent' : 'Geforderte Ablöse in T€'} min={0} step={5}
                        value={loan ? Math.round(v * 100) : v} onChange={e => setWant(w => ({ ...w, [o.id]: loan ? (Number(e.target.value) || 0) / 100 : Number(e.target.value) || 0 }))} />
                      {loan ? '%' : 'T€'}
                      <button className="ghost sm" onClick={() => act(o.id, 'counter', v)}>Nachverhandeln</button>
                    </span></div>
                  </td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      ) : <p className="muted">Zurzeit liegen keine Angebote vor. Setze Spieler auf die Transfer- oder Leihliste, damit sich Vereine melden.</p>}
      {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
    </div>
  );
}

/** Weltweiter Transfermarkt: filtern, Ablöse verhandeln, Vertrag anbieten oder ausleihen */
export function MarketTab({ season, club, fin, onClub, focus }: { season: Season; club: Club; fin: Finances; onClub: (c: Club) => void; focus?: string | null }) {
  const all = useMemo(() => transferMarket(season, fin), [season, fin]);
  const own = useMemo(() => ownStrength(club), [club]);
  const [grp, setGrp] = useState(0);
  const [nat, setNat] = useState('');
  const [land, setLand] = useState('');
  const [maxFee, setMaxFee] = useState(0);
  const [onlyLoan, setOnlyLoan] = useState(false);
  const [sel, setSel] = useState<string | null>(() => (focus ? all.find(m => `${m.club}|${m.p.name}` === focus)?.key ?? null : null));
  const missing = !!focus && !all.some(m => `${m.club}|${m.p.name}` === focus);
  /** Stärke fremder Spieler nur geschätzt (Scouting macht sie genauer) */
  const est = (m: MarketPlayer) => estText(playerEstimate({ ...club, fin }, season, m.club ?? 'fa', m.p).overall);
  const [fee, setFee] = useState<number | null>(null);
  const [years, setYears] = useState(2);
  const [sal, setSal] = useState<number | null>(null);
  const [share, setShare] = useState<number | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const win = transferWindow(season.date);
  const list = all.filter(m => (!GROUPS[grp][1].length || GROUPS[grp][1].includes(m.p.natural))
    && (!nat || m.p.nat === nat) && (!land || (m.club ? m.club.startsWith(land) || (land === 'fr' && !/\d/.test(m.club)) : land === 'fa'))
    && (!maxFee || m.ask <= maxFee) && (!onlyLoan || m.loan));
  const [bonus, setBonus] = useState<PlayerBonus>({ win: 0, title: 0 });
  const mp: MarketPlayer | undefined = all.find(m => m.key === sel);
  const pick = (m: MarketPlayer) => { setBonus({ win: 0, title: 0 }); setSel(m.key); setFee(null); setSal(null); setShare(null); setMsg(null); };
  const demand = mp ? moveDemand(mp, years, own) : 0;
  const f$ = fee ?? (mp ? askOf(mp) : 0), s$ = sal ?? demand, sh = share ?? (mp ? loanMinShare(mp) : 0.5);
  const done = (r: { ok: boolean; club: Club; text: string; counter?: number }) => {
    onClub(r.club); setMsg({ ok: r.ok, text: r.text });
    if (r.ok) setSel(null); else if (r.counter && mp?.club) { if (r.counter > 1) setFee(r.counter); else setShare(r.counter); }
  };
  const sign = () => { if (mp) try { done(signPlayer(club, season, mp, f$)); } catch (e) { setMsg({ ok: false, text: err(e) }); } };
  const talkTo = () => { if (mp) try { done(talkPlayer(club, season, mp, years, s$, bonus)); } catch (e) { setMsg({ ok: false, text: err(e) }); } };
  const loan = () => { if (mp) try { done(loanIn(club, season, mp, sh)); } catch (e) { setMsg({ ok: false, text: err(e) }); } };
  const talk = mp ? fin.talks?.[mp.key] : undefined;
  return (
    <div className="panel">
      <h2>Transfermarkt</h2>
      <p className="muted">{win.text}. Spieler von Vereinen aus {COUNTRIES.length} Ländern (außerhalb deiner Liga) und vereinslose Spieler, die jederzeit unterschreiben dürfen. Die Auswahl wechselt jede Woche. Budget: {T(fin.transferBudget)} Ablöse, Kader {club.squad.players.length} Spieler.</p>
      {missing && <p className="muted">Dieser Spieler steht derzeit nicht auf dem Transfermarkt. Sein Verein gibt ihn nicht ab.</p>}
      <div className="tr-filter">
        <select value={grp} onChange={e => setGrp(Number(e.target.value))} aria-label="Position">{GROUPS.map(([l], i) => <option key={l} value={i}>{l}</option>)}</select>
        <select value={nat} onChange={e => setNat(e.target.value)} aria-label="Nationalität">
          <option value="">Alle Nationalitäten</option>
          {Object.entries(NATIONS).map(([id, n]) => <option key={id} value={id}>{n.flag} {n.name}</option>)}
        </select>
        <select value={land} onChange={e => setLand(e.target.value)} aria-label="Liga-Land">
          <option value="">Alle Ligen</option>
          {COUNTRIES.map(c => <option key={c.id} value={c.id}>Ligen in {c.name}</option>)}
          <option value="fa">Vereinslos</option>
        </select>
        <label>Ablöse bis <input type="number" min={0} step={50} value={maxFee || ''} placeholder="beliebig" onChange={e => setMaxFee(Number(e.target.value) || 0)} /> T€</label>
        <label className="chk"><input type="checkbox" checked={onlyLoan} onChange={e => setOnlyLoan(e.target.checked)} /> nur ausleihbar</label>
      </div>
      <div className="fin-scroll">
        <table className="pd-table fin-table mk-list">
          <thead><tr><th>Spieler</th><th>Pos.</th><th>Alter</th><th>Stärke</th><th>Verein</th><th>Marktwert</th><th>Ablöse</th><th></th></tr></thead>
          <tbody>{list.map(m => (
            <tr key={m.key} className={m.key === sel ? 'focus' : ''}>
              <td title={natName(m.p.nat)}>{natFlag(m.p.nat)} {m.club ? <PlayerLink team={m.club} name={m.p.name} /> : m.p.name}</td>
              <td>{POSITIONS[m.p.natural - 1]}</td><td>{m.age}</td><td>{est(m)}</td>
              <td>{m.club ? <TeamLink id={m.club} /> : m.clubName}</td><td>{T(m.value)}</td><td>{m.club ? T(m.ask) : 'ablösefrei'}{m.loan && <small className="tag-m"> leihbar</small>}</td>
              <td><button className="ghost sm" onClick={() => pick(m)}>Verhandeln ▸</button></td>
            </tr>))}</tbody>
        </table>
      </div>
      {!list.length && <p className="muted">Niemand passt zu diesem Filter.</p>}
      {mp && (
        <div className="tr-deal" aria-label={`Verhandlung mit ${mp.p.name}`}>
          <h3>{natFlag(mp.p.nat)} {mp.p.name} · {POSITIONS[mp.p.natural - 1]} · {mp.age} Jahre · Stärke {est(mp)}</h3>
          <p className="muted">{natName(mp.p.nat)} · {mp.p.ht} cm, {mp.p.wt} kg · {mp.clubName}{mp.club ? `, Vertrag noch ${mp.years} Jahr${mp.years === 1 ? '' : 'e'}` : ''} · Marktwert {T(mp.value)}</p>
          <div className="pd-nego">
            <strong className="tr-step">1. Vertrag mit dem Spieler{talk?.agreed ? ' ✓' : ''}</strong>
            {talk?.agreed
              ? <p className="pd-ok">Einigung: {talk.agreed.years} Jahr{talk.agreed.years === 1 ? '' : 'e'}, {T(talk.agreed.salary)} pro Jahr{talk.agreed.bonus ? `, Prämien ${T(talk.agreed.bonus.win)} je Sieg und ${T(talk.agreed.bonus.title)} je Titel` : ''}.</p>
              : <>
                <label>Laufzeit<select value={years} onChange={e => { setYears(Number(e.target.value)); setSal(null); }}>{[1, 2, 3, 4, 5].map(y => <option key={y} value={y}>{y} Jahr{y === 1 ? '' : 'e'}</option>)}</select></label>
                <label>Gehalt pro Jahr (T€)<input type="number" min={10} step={5} value={s$} onChange={e => { setSal(Number(e.target.value) || 0); setMsg(null); }} /></label>
                <label>Siegprämie (T€ je Sieg)<input type="number" min={0} step={1} value={bonus.win} onChange={e => { setBonus(b => ({ ...b, win: Math.max(0, Number(e.target.value) || 0) })); setMsg(null); }} /></label>
                <label>Titelprämie (T€ je Titel)<input type="number" min={0} step={5} value={bonus.title} onChange={e => { setBonus(b => ({ ...b, title: Math.max(0, Number(e.target.value) || 0) })); setMsg(null); }} /></label>
                {bonusWorth(bonus) > 0 && <p className="muted">Die Prämien sind ihm etwa {T(bonusWorth(bonus))} pro Jahr wert. Gezahlt wird nur bei Erfolg und nicht aus dem Gehaltsbudget.</p>}
                <p className="muted">Der Spieler fordert etwa {T(demand)} pro Jahr{mp.ovr > own + 5 ? ' (dein Team ist schwächer als er, das kostet einen Aufschlag)' : ''}.{talk?.rival ? ` ${mp.clubName} bietet ihm ${T(talk.rival)} für die Verlängerung.` : expiring(mp) ? ` Sein Vertrag läuft aus: ${mp.clubName} wird versuchen, ihn mit einem eigenen Angebot zu halten.` : ''}{talk?.prounds ? ` Gespräch ${talk.prounds} von 4.` : ''}</p>
                <button className="go" onClick={talkTo}>{mp.club ? (expiring(mp) && preContractTime(season.date) ? 'Vorvertrag anbieten' : 'Vertrag anbieten') : 'Vertrag anbieten'}</button>
              </>}
          </div>
          {mp.club && (
            <div className={`pd-nego${talk?.agreed ? '' : ' tr-off'}`}>
              <strong className="tr-step">2. Ablöse mit {mp.clubName}</strong>
              <label>Ablöse (T€)<input type="number" min={0} step={5} value={f$} disabled={!talk?.agreed} onChange={e => { setFee(Number(e.target.value) || 0); setMsg(null); }} /></label>
              <p className="muted">{talk?.agreed ? `${mp.clubName} verlangt ${T(askOf(mp))}${expiring(mp) ? ' (Vertrag läuft aus, daher weniger)' : ''}.${talk.rounds ? ` Runde ${talk.rounds} von 3${talk.counter ? `, Forderung ${T(talk.counter)}` : ''}.` : ''}` : 'Erst wenn der Spieler zugesagt hat, redet sein Verein über eine Ablöse.'}</p>
              <button className="go" disabled={!talk?.agreed} onClick={sign}>Angebot abgeben</button>
            </div>
          )}
          {mp.loan && mp.club && (
            <div className="pd-nego">
              <label>Leihe bis Saisonende: du zahlst<input type="number" min={0} max={100} step={5} value={Math.round(sh * 100)} onChange={e => setShare((Number(e.target.value) || 0) / 100)} /> % des Gehalts ({T((mp.p.salary ?? 0) * sh)} pro Jahr)</label>
              <button className="ghost" onClick={loan}>Ausleihen</button>
            </div>
          )}
        </div>
      )}
      {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
      <h3>Transfernews</h3>
      {(fin.world ?? []).length
        ? <ul className="pd-list">{fin.world!.slice(0, 12).map((w, i) => <li key={i}><small className="muted">{dmy(w.date)}</small> {w.name}: {w.fromName} → {w.toName} {w.fee ? `(${T(w.fee)})` : '(ablösefrei)'}</li>)}</ul>
        : <p className="muted">Die Wechsel zwischen anderen Vereinen erscheinen hier, sobald das Transferfenster läuft.</p>}
    </div>
  );
}

/** Laufende Leihen (verliehen und ausgeliehen) */
export function LoanList({ fin, onPlayer }: { fin: Finances; onPlayer: (id: string) => void }) {
  const loans = fin.loans ?? [];
  if (!loans.length) return <p className="muted">Keine laufenden Leihen.</p>;
  return (
    <table className="pd-table">
      <thead><tr><th>Spieler</th><th>Richtung</th><th>Verein</th><th>Bis</th><th>Gehaltsanteil</th></tr></thead>
      <tbody>{loans.map(l => (
        <tr key={l.player}>
          <td>{l.dir === 'in' ? <button className="linkish" onClick={() => onPlayer(l.player)}>{l.name}</button> : l.name}</td>
          <td>{l.dir === 'out' ? 'verliehen an' : 'ausgeliehen von'}</td>
          <td>{l.clubName}</td><td>{dmy(l.until)}</td>
          <td>{l.dir === 'out' ? `${l.clubName} zahlt ${pct(l.share)}` : `du zahlst ${pct(l.share)}`}</td>
        </tr>))}</tbody>
    </table>
  );
}
