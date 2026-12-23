import { useState } from 'react';
import { ArcadeTab } from './Arcade.tsx';
import {
  FACILITIES, FACILITY_DEF, MERCH_DEF, MERCH_ITEMS, ONLINE_FEE, ONLINE_SETUP, RuleError, SHIPPING, attendance, attraction, bulkDiscount, capacityOf, cateringSpend, costScale,
  fanDemand, gameIncome, merchOf, nextLevel, orderCost, orderMerch, popularityOf, refTicket, seatStep, setMerchItem, setOnline, setTicket, stadiumOf, stadiumUpkeep,
  startBuild, weeklyDemand, STADIUM_TIERS, buildLabel, levelCap, levelsOf, OPEN_SIDE, vipIncome, newStadiumOffer, startNewStadium, tierOf, type Club, type Facility, type Finances, type MerchItem, type Season,
} from '@rugby/shared';

const T = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString('de-DE')} T€`;
const E = (v: number) => `${v.toLocaleString('de-DE', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const N = (v: number) => Math.round(v).toLocaleString('de-DE');
const dmy = (iso: string) => iso.split('-').reverse().join('.');

export type StadiumTab = 'build' | 'tickets' | 'merch' | 'arcade';
const TABS: [StadiumTab, string][] = [['build', 'Ausbau'], ['tickets', 'Eintritt'], ['merch', 'Fanartikel'], ['arcade', 'Spiele']];

type Msg = { ok: boolean; text: string } | null;

/** Stadion: Ausbau, Eintrittspreise, Fanartikel */
export function StadiumView({ season, club, fin, onFin, onClub }: { season: Season; club: Club; fin: Finances; onFin: (f: Finances) => void; onClub: (c: Club) => void }) {
  const [tab, setTab] = useState<StadiumTab>('build');
  const [msg, setMsg] = useState<Msg>(null);
  const st = stadiumOf(fin, season), pop = popularityOf(club, season), cap = capacityOf(st), fans = attendance(st, season, pop);
  const run = (fn: () => { fin: Finances; text: string }) => {
    try { const r = fn(); onFin(r.fin); setMsg(r.text ? { ok: true, text: r.text } : null); }
    catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
  };
  const body = tab === 'build' ? <BuildTab season={season} fin={fin} run={run} /> : tab === 'arcade' ? <ArcadeTab season={season} club={club} onClub={onClub} onBuild={() => { setTab('build'); setMsg(null); }} /> : tab === 'tickets' ? <TicketTab season={season} fin={fin} pop={pop} onFin={onFin} /> : <MerchTab season={season} fin={fin} pop={pop} run={run} onFin={onFin} />;
  return (
    <>
      <header className="top"><div className="ttl"><h1>Stadion</h1><p>{N(cap)} Plätze · im Schnitt {N(fans)} Zuschauer ({Math.round((fans / cap) * 100)} %) · Kontostand {T(fin.balance)}</p></div></header>
      <main className="game pd">
        <section>
          <div className="tabs" role="tablist" aria-label="Stadionbereich">
            {TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setMsg(null); }}>{l}</button>)}
          </div>
          {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
          {body}
        </section>
      </main>
    </>
  );
}

function BuildTab({ season, fin, run }: { season: Season; fin: Finances; run: (fn: () => { fin: Finances; text: string }) => void }) {
  const st = stadiumOf(fin, season);
  return (
    <div className="panel">
      <h2>Ausbau</h2>
      <p className="muted">Jede Einrichtung macht das Stadion attraktiver (zurzeit +{Math.round(attraction(st) * 100)} % Nachfrage) und kostet Betrieb ({T(stadiumUpkeep(st, season))} pro Saison). Bezahlt wird beim Bauauftrag, gebaut wird immer nur an einer Stelle. Mehr Plätze lohnen sich erst, wenn das Stadion oft voll ist; das 3D-Stadion wächst mit.</p>
      {st.build && <p className="warn">Baustelle: {buildLabel(st.build)}, fertig am {dmy(st.build.done)}.</p>}
      <div className="sd-found">
        <div className="sd-h"><span className="sd-ic" aria-hidden="true">🏗️</span><b>Stadiontyp: {STADIUM_TIERS[tierOf(st) - 1].label}</b><small className="muted">Stufe {tierOf(st)} von {STADIUM_TIERS.length}</small></div>
        <div className="sd-lv">{STADIUM_TIERS.map((t, i) => <i key={t.label} className={i < tierOf(st) ? 'on' : st.build?.what === 'new' && i === st.build.level - 1 ? 'bau' : ''} title={t.label} />)}</div>
        <p className="muted">{STADIUM_TIERS[tierOf(st) - 1].info} Ein Neubau als größerer Stadiontyp baut die Tribünen größer neu (mindestens zwei), bringt mehr Anziehungskraft und schaltet weitere Ausbaustufen frei. Während der Bauzeit wird im alten Stadion gespielt.</p>
        <div className="sd-new">{STADIUM_TIERS.map((_, i) => newStadiumOffer(st, season, i + 1)).filter(o => o).map(o => (
          <div key={o!.tier} className="sd-newc">
            <b>{o!.label}</b>
            <small className="muted">{o!.info}</small>
            <small>{N(o!.capacity)} Plätze · Bauzeit {o!.weeks} Wochen · +{Math.round(STADIUM_TIERS[o!.tier - 1].attract * 100)} % Anziehungskraft</small>
            <button className="ghost" disabled={!!st.build || o!.cost > fin.balance} onClick={() => run(() => startNewStadium(fin, season, o!.tier))}>Neubau: {T(o!.cost)}</button>
          </div>))}</div>
      </div>
      <div className="sd-grid">
        {FACILITIES.map(k => {
          const def = { ...FACILITY_DEF[k], levels: levelsOf(st, k) }, lv = st.level[k], nx = nextLevel(st, season, k);
          if (k === 'vip' && levelCap(st, k) === 0 && tierOf(st) < 4) return null;
          return (
            <div key={k} className="sd-card">
              <div className="sd-h"><FacIcon k={k} /><b>{def.label}</b><small className="muted">Stufe {lv} von {levelCap(st, k)}{levelCap(st, k) < def.levels.length ? ` (bis ${def.levels.length} mit Neubau)` : ''}</small></div>
              <div className="sd-lv">{def.levels.map((l, i) => <i key={l} className={i < lv ? 'on' : st.build?.what === k && i === lv ? 'bau' : i >= levelCap(st, k) ? 'lock' : ''} title={i >= levelCap(st, k) ? `${l} (erst mit Neubau)` : l} />)}</div>
              <p className="muted">{lv ? `Jetzt: ${def.levels[lv - 1]}. ` : ''}{def.info}{k === 'seats' ? ` ${N(capacityOf(st))} Plätze${tierOf(st) > 1 ? `, ${4 - lv} offene Kurven mit je ${N(OPEN_SIDE)} Stehplätzen` : ''}${seatStep(st) > 0 && lv < levelCap(st, k) ? `, nächste Stufe +${N(seatStep(st))}` : ''}.` : ` +${Math.round(def.attract * 100)} % Anziehungskraft je Stufe.`}{(k === 'vip' || k === 'heim') && vipIncome(st, season) > 0 ? ` Zurzeit ${T(vipIncome(st, season))} je Heimspiel.` : ''}</p>
              {nx
                ? <button className="ghost" disabled={!!st.build || nx.cost > fin.balance} onClick={() => run(() => startBuild(fin, season, k as Facility))}>{nx.label}: {T(nx.cost)}, {nx.weeks} Wochen</button>
                : <small className={levelCap(st, k) < def.levels.length ? 'muted' : 'pd-ok'}>{levelCap(st, k) < def.levels.length ? `Mehr erst mit Neubau (${def.levels[lv]})` : 'Voll ausgebaut'}</small>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TicketTab({ season, fin, pop, onFin }: { season: Season; fin: Finances; pop: number; onFin: (f: Finances) => void }) {
  const st = stadiumOf(fin, season), ref = refTicket(season), cap = capacityOf(st);
  const home = season.fixtures.filter(f => f.home === season.user && f.stage === 'league').length;
  const steps = [0.5, 0.7, 0.85, 1, 1.15, 1.3, 1.6, 2].map(x => Math.round(ref * x * 2) / 2);
  const g = gameIncome(st, season, pop);
  return (
    <div className="panel">
      <h2>Eintrittspreise</h2>
      <p className="muted">Landesschnitt {E(ref)}. Billigere Karten bringen mehr Leute ins Stadion (mehr Stimmung, mehr Gastronomie und Fanshop), aber weniger Geld je Platz. Mehr als {N(cap)} passen nicht hinein. Nachfrage bei Standardpreis: {N(fanDemand(st, pop))} (Popularität {Math.round(pop)}, Anziehungskraft +{Math.round(attraction(st) * 100)} %).</p>
      <div className="yr-row">
        <label>Preis im Schnitt (€)<input type="number" min={Math.ceil(ref * 0.4)} max={ref * 3} step={0.5} value={st.ticket} onChange={e => { try { onFin(setTicket(fin, season, Number(e.target.value))); } catch { /* Eingabe */ } }} /></label>
        <p>Je Heimspiel: <b>{N(g.fans)}</b> Zuschauer, Karten {T(g.tickets)}, Gastronomie {T(g.catering)} ({E(cateringSpend(st))} je Besucher). Saison ({home} Heimspiele): <b>{T((g.tickets + g.catering) * home)}</b>.</p>
      </div>
      <table className="pd-table sd-price">
        <thead><tr><th>Preis</th><th>Zuschauer</th><th>Auslastung</th><th>Karten je Spiel</th><th>mit Gastronomie</th><th></th></tr></thead>
        <tbody>{steps.map(p => { const x = gameIncome(st, season, pop, p); return (
          <tr key={p} className={p === st.ticket ? 'focus' : ''}>
            <td>{E(p)}</td><td>{N(x.fans)}</td><td>{Math.round((x.fans / cap) * 100)} %</td><td>{T(x.tickets)}</td><td>{T(x.tickets + x.catering)}</td>
            <td><button className="ghost sm" onClick={() => onFin(setTicket(fin, season, p))}>Wählen</button></td>
          </tr>); })}</tbody>
      </table>
    </div>
  );
}

function MerchTab({ season, fin, pop, run, onFin }: { season: Season; fin: Finances; pop: number; run: (fn: () => { fin: Finances; text: string }) => void; onFin: (f: Finances) => void }) {
  const m = merchOf(fin), st = stadiumOf(fin, season);
  const [qty, setQty] = useState<Record<string, number>>({});
  const setup = Math.round(ONLINE_SETUP * costScale(st, season));
  return (
    <div className="panel">
      <h2>Fanartikel</h2>
      <p className="muted">Verkauft wird jede Woche aus dem Lager: im Fanshop im Stadion ({st.level.shop ? (st.level.shop >= 2 ? 'großer Fanshop' : 'Kiosk, nur kleine Auswahl wirkt') : 'keiner, siehe Ausbau'}), vor allem in Wochen mit Heimspiel, und im Onlineshop gleichmäßig über die ganze Saison. Ab 500 Stück gibt es 10 %, ab 2.000 Stück 20 % Mengenrabatt. Trikots gelten eine Saison, danach werden Reste zum halben Preis abverkauft.</p>
      <div className="sd-ch">
        <span>🏟️ Fanshop: {st.level.shop ? 'geöffnet' : 'nicht vorhanden'}</span>
        <label className="chk"><input type="checkbox" checked={m.online} onChange={e => run(() => setOnline(fin, season, e.target.checked))} /> 🌐 Onlineshop {m.online ? `(Gebühren ${ONLINE_FEE * 100} %, Versand ${E(SHIPPING)} je Stück)` : `einrichten für ${setup} T€`}</label>
        <span>Saison: Umsatz {T(m.revenue)}, Gewinn {T(m.profit)}{m.last ? ` · letzte Woche ${N(m.last.units)} Stück` : ''}</span>
      </div>
      <div className="fin-scroll">
        <table className="pd-table fin-table">
          <thead><tr><th>Artikel</th><th>Im Angebot</th><th>Preis</th><th>Einkauf</th><th>Lager</th><th>Verkauft</th><th>pro Woche (Heimspiel)</th><th>Nachbestellen</th></tr></thead>
          <tbody>{MERCH_ITEMS.map(k => {
            const it = m.items[k], def = MERCH_DEF[k], q = qty[k] ?? 200;
            const wk = weeklyDemand(fin, season, pop, k, true), wkOff = weeklyDemand(fin, season, pop, k, false);
            return (
              <tr key={k}>
                <td>{def.label}</td>
                <td><input type="checkbox" aria-label={`${def.label} anbieten`} checked={it.on} onChange={e => onFin(setMerchItem(fin, k as MerchItem, { on: e.target.checked }))} /></td>
                <td><input className="sd-num" type="number" min={Math.ceil(def.cost)} step={1} value={it.price} aria-label={`Preis ${def.label}`} onChange={e => onFin(setMerchItem(fin, k as MerchItem, { price: Number(e.target.value) }))} /> €</td>
                <td>{E(def.cost)}</td>
                <td className={it.on && it.stock < wk * 2 ? 'bad' : ''}>{N(it.stock)}</td>
                <td>{N(it.sold)}</td>
                <td>{it.on ? `${N(wkOff)} (${N(wk)})` : '–'}</td>
                <td className="sd-order">
                  <input className="sd-num" type="number" min={10} step={50} value={q} aria-label={`Menge ${def.label}`} onChange={e => setQty({ ...qty, [k]: Number(e.target.value) || 0 })} />
                  <button className="ghost sm" onClick={() => run(() => orderMerch(fin, season, k as MerchItem, q))}>{T(orderCost(k as MerchItem, q))}{bulkDiscount(q) ? ` (−${bulkDiscount(q) * 100} %)` : ''}</button>
                </td>
              </tr>);
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Kleine Symbole für die Einrichtungen */
function FacIcon({ k }: { k: Facility }) {
  const map: Record<Facility, string> = { seats: '🏟️', catering: '🍺', scoreboard: '📺', stewards: '🦺', parking: '🅿️', roof: '☂️', lights: '💡', shop: '🛍️', vip: '🥂', heim: '🏠', fest: '🎪' };
  return <span className="sd-ic" aria-hidden="true">{map[k]}</span>;
}
