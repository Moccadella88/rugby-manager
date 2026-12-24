import { useState, type JSX } from 'react';
import {
  MARKET_LABEL, RATING_KEYS, RuleError, natFlag, natName, moraleLabel, moraleFactors, moraleTarget, roleOf, ROLE_LABEL, talkTo, TALK_LABEL, type TalkKind, STAT_LABELS, answerOffer, bonusWorth, careerOf, extendContract, footText, formLabel, handText, interestOf, kickRange,
  marketValue, naturalPos, passRange, ratingOf, salaryDemand, seasonEnd, setMarket, talentOf, teamById, yearsLeft,
  goalLabel, setSpecial, specialOptions, specialRate, stopSpecial, SPECIAL_COST, SPECIAL_FRESH, SPECIAL_MAX, TRAITS, TRAIN_LABEL, type SpecialGoal, type TrainKey,
  type Club, type Finances, type MarketStatus, type Season, type SquadPlayer,
  xpLevel,
} from '@rugby/shared';
import { FormChip, OvrChip } from '../lineup/LineupView.tsx';
import { TraitList } from '../ui/TraitChips.tsx';

export type PlayerTab = 'overview' | 'ratings' | 'form' | 'special' | 'morale' | 'contract' | 'history';
const TABS: [PlayerTab, string][] = [['overview', 'Übersicht'], ['ratings', 'Werte'], ['form', 'Form & Fitness'], ['special', 'Sondertraining'], ['morale', 'Moral'], ['contract', 'Vertrag'], ['history', 'Vereinshistorie']];

const T = (v: number) => `${v.toLocaleString('de-DE')} T€`;
const club$ = (c: Season) => { try { return teamById(c.user).name; } catch { return 'Eigener Verein'; } };

interface Props {
  season: Season;
  club: Club;
  fin: Finances;
  id: string;
  tab: PlayerTab;
  onTab: (t: PlayerTab) => void;
  onPlayer: (id: string) => void;
  onFin: (f: Finances) => void;
  onClub: (c: Club) => void;
  onBack: () => void;
  backLabel: string;
  onFinance: (tab: 'contracts' | 'market' | 'offers', id?: string) => void;
  onLineup: () => void;
}

/** Spielerdetails mit Reitern: Übersicht, Werte, Form, Vertrag, Vereinshistorie. Querverweise zu Finanzen und Kader. */
export function PlayerPage({ season, club, fin, id, tab, onTab, onPlayer, onFin, onClub, onBack, backLabel, onFinance, onLineup }: Props) {
  const players = club.squad.players;
  const idx = Math.max(0, players.findIndex(p => p.id === id));
  const p: SquadPlayer = players[idx];
  const d = club.dev[p.id], age = d?.age ?? p.age ?? 26;
  const c = fin.contracts[p.id], end = seasonEnd(season);
  const value = marketValue(p, age, c, end);
  const r = club.rt[p.id];
  const ovr = r ? Math.round(RATING_KEYS.reduce((a, k) => a + r[k], 0) / RATING_KEYS.length) : 50;
  const sc = season.scorers[`${season.user}:${p.id}`] ?? { tries: 0, points: 0 };
  const st = fin.market[p.id];

  const bar = (label: string, v: number, max: number, txt?: string) => (
    <div className="st" key={label}><span>{label}</span><i><em style={{ width: `${Math.max(2, (v / max) * 100)}%` }} /></i><b>{txt ?? v}</b></div>
  );
  const fact = (k: string, v: JSX.Element | string | number) => <div className="pd-fact"><small>{k}</small><b>{v}</b></div>;

  let body: JSX.Element;
  if (tab === 'ratings') {
    body = (
      <div className="panel">
        <h2>Werte</h2>
        <TraitList traits={p.traits} />
        <p className="muted">✋ {handText(p)} · 🦶 {footText(p)} · Talent: {(t => <span className={`tl t${t.tier}`} title={`jetzt ${t.now}`}>{t.label} (max. {t.max}){t.hint ? `, ${t.hint}` : ''}</span>)(talentOf(club, p.id))}</p>
        {RATING_KEYS.map(k => bar(STAT_LABELS[k], Math.round(r?.[k] ?? ratingOf(p, k)), 100))}
        {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
        {bar('Kickweite', kickRange(p), 50, `${kickRange(p)} m`)}
      </div>
    );
  } else if (tab === 'form') {
    const mods = season.mods.filter(m => m.player === p.id && m.until >= season.date);
    body = (
      <div className="panel">
        <h2>Form & Fitness</h2>
        <div className="pd-facts">
          {fact('Form', <FormChip form={p.form} />)}
          {fact('Moral', `${moraleLabel(d?.morale ?? 60).icon} ${moraleLabel(d?.morale ?? 60).text}`)}
          {fact('Frische', `${Math.round(d?.fresh ?? 100)} %`)}
          {fact('Kondition', Math.round(d?.cond ?? 50))}
          {fact('Konstitution', d?.kon ?? '–')}
          {(() => { const x = d?.xp ?? 0, l = xpLevel(x); return fact('Erfahrung', <span title={`${x.toLocaleString('de-DE')} Minuten (${Math.round(x / 80)} volle Spiele). Bonus +${l.bonus} auf alle Werte außer Tempo und Kraft.${l.next ? ` Nächste Stufe ab ${l.next.toLocaleString('de-DE')} Minuten.` : ''}`}>{l.label}{l.bonus ? ` (+${l.bonus})` : ''}</span>); })()}
          {fact('Saison: Versuche', sc.tries)}
          {fact('Saison: Punkte', sc.points)}
        </div>
        {bar('Form', p.form, 100, `${p.form} · ${formLabel(p.form)}`)}
        {bar('Frische', d?.fresh ?? 100, 100, `${Math.round(d?.fresh ?? 100)} %`)}
        {bar('Kondition', d?.cond ?? 50, 100, String(Math.round(d?.cond ?? 50)))}
        {d?.injury ? <p className="tr-err">Verletzt: {d.injury.what}, noch {d.injury.weeks} Woche{d.injury.weeks === 1 ? '' : 'n'}.</p> : <p className="muted">Einsatzbereit.{(d?.fresh ?? 100) < 70 ? ' Unter 70 % Frische: schwächer und höheres Verletzungsrisiko.' : ''}</p>}
        {mods.length ? <><h3>Besondere Ereignisse</h3><ul className="pd-list">{mods.map((m, i) => <li key={i}>{m.label}{m.morale ? ` · Moral ${m.morale > 0 ? '+' : '−'}${Math.abs(m.morale)}` : ''}{m.focus ? ` · Konzentration −${Math.abs(m.focus)}` : ''}</li>)}</ul></> : null}
      </div>
    );
  } else if (tab === 'contract') {
    body = <ContractTab season={season} fin={fin} p={p} age={age} morale={d?.morale ?? 60} onFin={onFin} onFinance={onFinance} />;
  } else if (tab === 'special') {
    body = <SpecialTab season={season} club={{ ...club, fin }} p={p} onClub={onClub} />;
  } else if (tab === 'morale') {
    body = <MoraleTab season={season} club={club} p={p} onClub={onClub} />;
  } else if (tab === 'history') {
    const car = careerOf(p, age, c, end, club$(season));
    body = (
      <div className="panel">
        <h2>Vereinshistorie</h2>
        <table className="pd-table">
          <thead><tr><th>Zeitraum</th><th>Verein</th><th>Spiele</th><th>Versuche</th></tr></thead>
          <tbody>{car.map((s, i) => (
            <tr key={i} className={s.to === null ? 'cur' : ''}>
              <td>{s.from}{s.to === null ? ' bis heute' : `–${s.to}`}</td>
              <td>{s.club}{s.loan ? <small className="muted"> (Leihe)</small> : null}</td>
              <td>{s.games}</td>
              <td>{s.tries + (s.to === null ? sc.tries : 0)}</td>
            </tr>))}</tbody>
        </table>
        <p className="muted">Profi seit {car[car.length - 1].from}, {car.reduce((a, s) => a + s.games, 0)} Spiele vor dieser Saison. Versuche der laufenden Saison sind eingerechnet.</p>
      </div>
    );
  } else {
    body = (
      <div className="panel">
        <h2>Übersicht</h2>
        <div className="pd-facts">
          {fact('Position', naturalPos(p))}
          {fact('Nationalität', `${natFlag(p.nat)} ${natName(p.nat)}`)}
          {fact('Alter', `${age} Jahre`)}
          {fact('Größe / Gewicht', `${p.ht} cm · ${p.wt} kg`)}
          {fact('Stärke', <OvrChip v={ovr} />)}
          {fact('Form', <FormChip form={p.form} />)}
          {fact('Moral', `${moraleLabel(d?.morale ?? 60).icon} ${moraleLabel(d?.morale ?? 60).text}`)}
          {fact('Marktwert', T(value))}
          {fact('Gehalt', c ? `${T(c.salary)} / Jahr` : '–')}
          {fact('Vertrag bis', c ? `30.6.${c.until}` : '–')}
        </div>
        <TraitList traits={p.traits} />
        {st && <p className="pd-flag">Auf der {MARKET_LABEL[st]} · {interestOf(p, value)} Vereine beobachten ihn</p>}
        {c && yearsLeft(c, end) === 0 && <p className="warn">Der Vertrag läuft am Saisonende aus. <button className="linkish" onClick={() => onTab('contract')}>Jetzt verlängern ▸</button></p>}
        <div className="pd-links">
          <button className="ghost" onClick={onLineup}>Zur Aufstellung</button>
          <button className="ghost" onClick={() => onFinance('contracts', p.id)}>Alle Verträge (Transfers) ▸</button>
        </div>
      </div>
    );
  }

  const prev = players[(idx - 1 + players.length) % players.length], next = players[(idx + 1) % players.length];
  return (
    <>
      <header className="top">
        <div className="ttl"><h1>{natFlag(p.nat)} {p.name}{p.pc && <span className="pc-tag" title="Spielertrainer: du selbst">Spielertrainer</span>}</h1><p>{naturalPos(p)} · {age} Jahre · {natName(p.nat)} · {club$(season)}{c?.loan ? ' (Leihe)' : ''}</p></div>
        <div className="btns">
          <button className="ghost" onClick={onBack}>← {backLabel}</button>
          <button className="ghost" onClick={() => onPlayer(prev.id)} aria-label={`Vorheriger Spieler: ${prev.name}`}>‹ {prev.name}</button>
          <button className="ghost" onClick={() => onPlayer(next.id)} aria-label={`Nächster Spieler: ${next.name}`}>{next.name} ›</button>
        </div>
      </header>
      <main className="game pd">
        <section>
          <div className="tabs" role="tablist" aria-label="Spielerdetails">
            {TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => onTab(t)}>{l}</button>)}
          </div>
          {body}
        </section>
        <aside>
          <div className="panel">
            <h2>Kurzprofil</h2>
            <p className="pd-big"><OvrChip v={ovr} /> <FormChip form={p.form} /></p>
            <p className="muted">Marktwert {T(value)}{c ? ` · Vertrag bis 30.6.${c.until}` : ''}{st ? ` · ${MARKET_LABEL[st]}` : ''}</p>
            <label className="pd-jump">Spieler wechseln
              <select value={p.id} onChange={e => onPlayer(e.target.value)}>
                {players.map(x => <option key={x.id} value={x.id}>{x.name} ({naturalPos(x)})</option>)}
              </select>
            </label>
          </div>
        </aside>
      </main>
    </>
  );
}

/** Reiter Vertrag: Laufzeit, Gehalt, Verlängerung verhandeln, Transfer- und Leihliste */
function ContractTab({ season, fin, p, age, morale, onFin, onFinance }: { season: Season; fin: Finances; p: SquadPlayer; age: number; morale: number; onFin: (f: Finances) => void; onFinance: (tab: 'contracts' | 'market' | 'offers', id?: string) => void }) {
  const c = fin.contracts[p.id], end = seasonEnd(season);
  const [years, setYears] = useState(2);
  const a0 = answerOffer(p, age, years, 0, morale), demand = a0.ok ? salaryDemand(p, age, years) : a0.demand;
  const [offer, setOffer] = useState<number | null>(null);
  const [bonus, setBonus] = useState({ win: c?.bonus?.win ?? 0, title: c?.bonus?.title ?? 0 });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!c) return <div className="panel"><p className="muted">Kein Vertrag gefunden.</p></div>;
  const sal = offer ?? demand;
  const ans = answerOffer(p, age, years, sal + bonusWorth(bonus), morale);
  const st = fin.market[p.id];
  const offers = (fin.offers ?? []).filter(o => o.player === p.id);
  const send = () => {
    try { const r = extendContract(fin, p, age, years, sal, season, morale, bonus); onFin(r.fin); setMsg({ ok: true, text: r.text }); setOffer(null); }
    catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Verhandlung fehlgeschlagen.' }); }
  };
  const list = (s: MarketStatus | null) => { onFin(setMarket(fin, p, s, season)); setMsg(null); };
  if (p.pc) return (
    <div className="panel">
      <h2>Vertrag</h2>
      <p>Du bist Spielertrainer: Du spielst ohne eigenes Spielergehalt, solange du Manager dieses Vereins bist. Dein Managergehalt steht in der Karriere. Verkaufen, verleihen oder verlängern lässt sich der Spielertrainer nicht.</p>
    </div>
  );
  return (
    <div className="panel">
      <h2>Vertrag</h2>
      <div className="pd-facts">
        <div className="pd-fact"><small>Gehalt</small><b>{T(c.salary)} / Jahr</b></div>
        <div className="pd-fact"><small>Läuft bis</small><b>30.6.{c.until}</b></div>
        <div className="pd-fact"><small>Restlaufzeit</small><b>{yearsLeft(c, end) === 0 ? 'endet nach dieser Saison' : `${yearsLeft(c, end)} weitere Saison${yearsLeft(c, end) === 1 ? '' : 's'}`}</b></div>
        <div className="pd-fact"><small>Im Verein seit</small><b>{c.since}</b></div>
        <div className="pd-fact"><small>Erfolgsprämien</small><b>{c.bonus ? `${T(c.bonus.win)} je Sieg, ${T(c.bonus.title)} je Titel` : 'keine'}</b></div>
        <div className="pd-fact"><small>Ausstiegsklausel</small><b>{c.clause ? T(c.clause) : 'keine'}</b></div>
      </div>
      <h3>Verlängerung verhandeln</h3>
      <div className="pd-nego">
        <label>Laufzeit ab Sommer {end}
          <select value={years} onChange={e => { setYears(Number(e.target.value)); setOffer(null); setMsg(null); }}>
            {[1, 2, 3, 4, 5].map(y => <option key={y} value={y}>{y} Jahr{y === 1 ? '' : 'e'} (bis 30.6.{end + y})</option>)}
          </select>
        </label>
        <label>Angebot pro Jahr (T€)
          <input type="number" min={10} step={5} value={sal} onChange={e => { setOffer(Math.max(0, Number(e.target.value) || 0)); setMsg(null); }} />
        </label>
        <label>Siegprämie (T€ je Sieg)<input type="number" min={0} step={1} value={bonus.win} onChange={e => { setBonus(b => ({ ...b, win: Math.max(0, Number(e.target.value) || 0) })); setMsg(null); }} /></label>
        <label>Titelprämie (T€ je Titel)<input type="number" min={0} step={5} value={bonus.title} onChange={e => { setBonus(b => ({ ...b, title: Math.max(0, Number(e.target.value) || 0) })); setMsg(null); }} /></label>
        <p className="muted">Forderung des Spielers: <b>{T(demand)}</b> pro Jahr.{bonusWorth(bonus) > 0 ? ` Die Prämien rechnet er mit etwa ${T(bonusWorth(bonus))} pro Jahr an.` : ''} {ans.ok ? 'Mit diesem Angebot würde er unterschreiben.' : 'So wird er nicht unterschreiben.'}</p>
        <button className="go" onClick={send}>Angebot machen</button>
      </div>
      {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
      <h3>Transfer und Leihe</h3>
      <p className="muted">{st ? `${p.name} steht auf der ${MARKET_LABEL[st]}.` : 'Nicht gelistet.'} {offers.length ? `${offers.length} Angebot${offers.length === 1 ? '' : 'e'} liegt vor: ${offers.map(o => `${o.clubName} (${o.kind === 'loan' ? `Leihe, ${Math.round(o.share * 100)} % Gehalt` : T(o.fee)})`).join(', ')}.` : 'Kein Angebot.'}</p>
      {fin.poach?.[p.id] && !fin.leaving?.[p.id] && <p className="warn">{fin.poach[p.id].clubName} bietet {p.name} {fin.poach[p.id].salary.toLocaleString('de-DE')} T€ pro Jahr für {fin.poach[p.id].years} Jahr{fin.poach[p.id].years === 1 ? '' : 'e'}. Du darfst bis {fin.poach[p.id].expires.split('-').reverse().join('.')} nachziehen: Biete unten mindestens so viel, dann bleibt er.</p>}
      {fin.leaving?.[p.id] && <p className="warn">Vorvertrag bei {fin.leaving[p.id]}: {p.name} geht am 30. Juni ablösefrei.</p>}
      <div className="pd-links">
        <button className={st === 'transfer' ? 'on' : 'ghost'} onClick={() => list(st === 'transfer' ? null : 'transfer')}>{st === 'transfer' ? 'Von der Transferliste nehmen' : 'Auf die Transferliste'}</button>
        <button className={st === 'loan' ? 'on' : 'ghost'} onClick={() => list(st === 'loan' ? null : 'loan')}>{st === 'loan' ? 'Von der Leihliste nehmen' : 'Zur Leihe anbieten'}</button>
        {offers.length > 0 && <button className="go" onClick={() => onFinance('offers', p.id)}>Angebote beantworten ▸</button>}
        <button className="ghost" onClick={() => onFinance('market', p.id)}>Transfer- und Leihliste ▸</button>
        <button className="ghost" onClick={() => onFinance('contracts', p.id)}>Alle Verträge ▸</button>
      </div>
    </div>
  );
}

/** Moral: Einflüsse, Zielwert, Gespräche mit dem Trainer */
function MoraleTab({ season, club, p, onClub }: { season: Season; club: Club; p: SquadPlayer; onClub: (c: Club) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const d = club.dev[p.id], m = d?.morale ?? 60, lab = moraleLabel(m);
  const fs = moraleFactors(club, season, p.id).sort((a, b) => b.value - a.value), target = moraleTarget(club, season, p.id);
  const talk = (k: TalkKind) => {
    try { const r = talkTo(club, season, p.id, k); onClub(r.club); setMsg({ ok: true, text: r.text }); }
    catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Das Gespräch kam nicht zustande.' }); }
  };
  return (
    <div className="panel">
      <h2>Moral</h2>
      <p className="pd-big"><span className={`mood big ${lab.cls}`}>{lab.icon}</span> {lab.text} · {Math.round(m)} von 100</p>
      <div className="st"><span>Moral</span><i><em style={{ width: `${Math.max(2, m)}%` }} /></i><b>{Math.round(m)}</b></div>
      <p className="muted">Rolle: {ROLE_LABEL[roleOf(club, p)]}. Die Moral bewegt sich jede Woche Richtung {Math.round(target)}. Sie wirkt im Spiel auf alle Werte, im Training und bei Vertragsgesprächen.{d?.wants ? ' Er hat um einen Wechsel gebeten.' : ''}{d?.promise ? ` Versprochener Einsatz: noch ${d.promise} Spiel${d.promise === 1 ? '' : 'e'} Zeit.` : ''}</p>
      <h3>Einflüsse</h3>
      {fs.length ? <ul className="pd-list mo-list">{fs.map(f => <li key={f.label}><b className={f.value > 0 ? 'ok' : 'bad'}>{f.value > 0 ? '+' : '−'}{Math.abs(f.value)}</b> {f.label}</li>)}</ul> : <p className="muted">Nichts Besonderes, er ist ausgeglichen.</p>}
      <h3>Gespräch</h3>
      <div className="pd-links">
        {(Object.keys(TALK_LABEL) as TalkKind[]).map(k => <button key={k} className="ghost" onClick={() => talk(k)}>{TALK_LABEL[k]}</button>)}
      </div>
      <p className="muted">Loben wirkt, wenn er in Form ist. Kritik stachelt Kämpfer und Musterprofis an, kränkt aber Diven. Ein Einsatzversprechen hilft sofort, muss aber in drei Spielen mit mindestens 40 Minuten eingelöst werden. Perspektive zeigen wirkt vor allem bei jungen Spielern.</p>
      {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
    </div>
  );
}

/** Sondertraining: zusätzliche Einheiten für eine Spezialität, gegen eine Schwäche, für einen Wert oder die schwache Seite */
function SpecialTab({ season, club, p, onClub }: { season: Season; club: Club; p: SquadPlayer; onClub: (c: Club) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = club.special?.[p.id];
  const [n, setN] = useState(cur?.sessions ?? 2);
  const [key, setKey] = useState<TrainKey | ''>('');
  const o = specialOptions(club, p.id), d = club.dev[p.id];
  const busy = Object.keys(club.special ?? {}).length;
  const start = (g: SpecialGoal, sessions = n) => {
    try { onClub(setSpecial(club, p.id, g, sessions, season.date)); setMsg({ ok: true, text: `${goalLabel(g)}: ${sessions} Zusatzeinheit${sessions === 1 ? '' : 'en'} pro Woche ab sofort.` }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Das ging nicht.' }); }
  };
  const rate = cur ? specialRate(club, season, p.id, cur) : 0;
  const weeks = cur && cur.goal.kind !== 'value' && rate > 0 ? Math.ceil((100 - cur.progress) / rate) : null;
  const pick = (g: SpecialGoal, label: string, info: string, cls = '') => (
    <li key={label}><button className={`ghost sm${cls}`} onClick={() => start(g)}>{label}</button> <small className="muted">{info}</small></li>
  );
  return (
    <div className="panel">
      <h2>Sondertraining</h2>
      <p className="muted">Zusätzlich zum Vereinstraining: {SPECIAL_COST} T€ und etwa {SPECIAL_FRESH} % Frische je Einheit, abgerechnet am Sonntag. Wie schnell es geht, hängt von Alter, Moral, Trainingsfleiß und dem passenden Trainer im Stab ab. Höchstens {SPECIAL_MAX} Spieler gleichzeitig (gerade {busy}).</p>
      {cur ? (
        <div className="sp-cur">
          <p className="pd-big">🎯 {goalLabel(cur.goal)}</p>
          {cur.goal.kind !== 'value'
            ? <div className="st"><span>Fortschritt</span><i><em style={{ width: `${Math.max(2, cur.progress)}%` }} /></i><b>{Math.round(cur.progress)} %</b></div>
            : <p>Bisher +{cur.progress.toFixed(1).replace('.', ',')} auf {TRAIN_LABEL[cur.goal.key]}.</p>}
          <p className="muted">{cur.sessions} Zusatzeinheit{cur.sessions === 1 ? '' : 'en'} pro Woche · {cur.sessions * SPECIAL_COST} T€ pro Woche{weeks !== null ? ` · etwa ${weeks} Woche${weeks === 1 ? '' : 'n'} bis zum Ziel (${rate.toLocaleString('de-DE')} % pro Woche)` : ''}{d?.injury ? ' · ruht, solange er verletzt ist' : ''}</p>
          <div className="pd-links">
            {[1, 2, 3].map(k => <button key={k} className={`ghost sm${cur.sessions === k ? ' on' : ''}`} onClick={() => { setN(k); start(cur.goal, k); }}>{k}× pro Woche</button>)}
            <button className="ghost sm" onClick={() => { onClub(stopSpecial(club, p.id)); setMsg({ ok: true, text: 'Sondertraining beendet. Der Fortschritt geht verloren.' }); }}>Beenden</button>
          </div>
        </div>
      ) : <p>Gerade kein Sondertraining.</p>}
      <h3>{cur ? 'Ziel wechseln' : 'Neues Sondertraining'}</h3>
      <div className="pd-links sp-n"><small className="muted">Einheiten pro Woche</small>{[1, 2, 3].map(k => <button key={k} className={`ghost sm${n === k ? ' on' : ''}`} aria-pressed={n === k} onClick={() => setN(k)}>{k}×</button>)}</div>
      <div className="sp-grid">
        <div>
          <h4>Spezialität entwickeln</h4>
          {o.develop.length ? <ul className="sp-list">{o.develop.map(t => pick({ kind: 'trait', trait: t }, TRAITS[t].label, TRAITS[t].info))}</ul>
            : <p className="muted">{(p.traits ?? []).filter(t => !TRAITS[t].weak).length >= 3 ? 'Er hat schon drei Stärken.' : 'Keine Spezialität passt gerade zu Position und Werten.'}</p>}
        </div>
        <div>
          <h4>Schwäche abtrainieren</h4>
          {o.fix.length ? <ul className="sp-list">{o.fix.map(t => pick({ kind: 'fix', trait: t }, TRAITS[t].label, TRAITS[t].info, ' bad'))}</ul> : <p className="muted">Keine Schwächen.</p>}
          <h4>Wert gezielt verbessern</h4>
          <div className="pd-links">
            <select value={key} aria-label="Wert" onChange={e => setKey(e.target.value as TrainKey)}>
              <option value="">Wert wählen …</option>
              {o.values.map((k, i) => <option key={k} value={k}>{TRAIN_LABEL[k]}{i < 3 ? ' (Schwachpunkt für die Position)' : ''}</option>)}
            </select>
            <button className="ghost sm" disabled={!key} onClick={() => key && start({ kind: 'value', key })}>Starten</button>
          </div>
          {o.weak.length > 0 && <><h4>Schwache Seite</h4><ul className="sp-list">{o.weak.map(w => pick({ kind: 'weak', side: w }, w === 'hand' ? 'Schwache Hand' : 'Schwacher Fuß', `jetzt ${Math.round(d?.weak?.[w] ?? 0)} % ausgeglichen`))}</ul></>}
        </div>
      </div>
      {msg && <p className={msg.ok ? 'pd-ok' : 'tr-err'} role="status">{msg.text}</p>}
    </div>
  );
}
