import { useMemo, useState } from 'react';
import {
  MATCH_PLANS, friendlyOpponents, matchPlanTitle, type MatchPlanId, type PlanSquad,
  CAMPS, CAMP_LENGTHS, CLUB_EVENTS, ROLE_TEXT, RuleError, addDays, addPlan, cancelPlan, checkPlan, isUserFixture, planDays, planLabel, plannedOn,
  popularityOf, seasonLast, spiritOf, teamById, weekday,
  type CampId, type Club, type ClubEventId, type Season,
} from '@rugby/shared';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const dm = (iso: string) => { const [, m, d] = iso.split('-'); return `${Number(d)}.${Number(m)}.`; };
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/**
 * Jahresplan: die ganze Saison Monat für Monat mit Spielen, Trainingslagern und Vereinsereignissen.
 * Planen: Trainingslager (Inland, Portugal, Tirol, Südafrika) mit An- und Abreisetagen, Vereinsereignisse an einem Tag.
 */
export function YearView({ season, club, onChange }: { season: Season; club: Club; onChange: (s: Season, c: Club) => void }) {
  const last = seasonLast(season);
  const months = useMemo(() => {
    const out: string[] = [];
    let d = season.date.slice(0, 8) + '01';
    while (d <= last) { out.push(d); const [y, m] = d.split('-').map(Number); d = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; }
    return out;
  }, [season.date, last]);
  const [kind, setKind] = useState<'camp' | 'event' | 'match'>('camp');
  const [opp, setOpp] = useState('');
  const [squad, setSquad] = useState<PlanSquad>('best');
  const opps = useMemo(() => friendlyOpponents(season), [season.user, season.league?.country]);
  const [type, setType] = useState<string>('south');
  const [len, setLen] = useState(7);
  const [start, setStart] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  let preview: { cost: number; days: { date: string; role: string }[] } | null = null, err: string | null = null;
  if (start) { try { preview = checkPlan(season, kind, type, start, len); } catch (e) { if (e instanceof RuleError) err = e.message; else throw e; } }

  const plan = () => {
    try {
      onChange(addPlan(season, kind, type, start, len, { opp: opp || undefined, squad }), club);
      const label = kind === 'camp' ? CAMPS[type as CampId].label : kind === 'match' ? matchPlanTitle(season, type as MatchPlanId) : CLUB_EVENTS[type as ClubEventId].label;
      setMsg({ ok: true, text: `${label} ab ${dm(start)} eingeplant.${kind === 'match' && MATCH_PLANS[type as MatchPlanId].match ? ' Das Spiel steht jetzt im Spielplan.' : ''}` }); setStart('');
    }
    catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
  };
  const cancel = (id: number) => {
    try { const r = cancelPlan(season, club, id); onChange(r.season, r.club); setMsg({ ok: true, text: r.fee ? `Abgesagt. Stornogebühr ${T(r.fee)}.` : 'Abgesagt, ohne Kosten.' }); }
    catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
  };
  const pickDay = (iso: string) => { if (iso > season.date && iso <= last) { setStart(iso); setMsg(null); } };
  const upcoming = (season.plans ?? []).filter(p => planDays(p).at(-1)!.date >= season.date);

  return (
    <>
      <header className="top"><div className="ttl"><h1>Jahresplan</h1><p>Saison {season.label} · Mannschaftsgefühl {Math.round(spiritOf(club))} · Popularität {Math.round(popularityOf(club, season))}</p></div></header>
      <main className="game lu">
        <section>
          <div className="panel yr-form">
            <h2>Neu planen</h2>
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={kind === 'camp'} className={kind === 'camp' ? 'on' : ''} onClick={() => { setKind('camp'); setType('south'); }}>Trainingslager</button>
              <button role="tab" aria-selected={kind === 'event'} className={kind === 'event' ? 'on' : ''} onClick={() => { setKind('event'); setType('teamnight'); }}>Vereinsereignis</button>
              <button role="tab" aria-selected={kind === 'match'} className={kind === 'match' ? 'on' : ''} onClick={() => { setKind('match'); setType('friendly_home'); }}>Spiele und Turniere</button>
            </div>
            <div className="yr-types">
              {(kind === 'camp' ? Object.entries(CAMPS) : kind === 'match' ? Object.entries(MATCH_PLANS) : Object.entries(CLUB_EVENTS)).map(([id, d]) => (
                <button key={id} className={`yr-type${type === id ? ' on' : ''}`} onClick={() => setType(id)} aria-pressed={type === id}>
                  <strong>{kind === 'match' ? matchPlanTitle(season, id as MatchPlanId) : d.label}{'sevens' in d && d.sevens ? ' ☀' : ''}</strong>
                  {'place' in d && <small>{d.place}{d.travel ? ` · je ${d.travel} Reisetag${d.travel > 1 ? 'e' : ''}` : ' · keine Reisetage'}</small>}
                  <small className="muted">{d.info}</small>
                </button>
              ))}
            </div>
            <div className="yr-row">
              <label>Beginn <input type="date" value={start} min={addDays(season.date, 1)} max={last} onChange={e => { setStart(e.target.value); setMsg(null); }} /></label>
              {kind === 'match' && MATCH_PLANS[type as MatchPlanId]?.match && <label>Gegner <select value={opp} onChange={e => setOpp(e.target.value)}><option value="">wählen …</option>{[1, 2, 3].map(t => { const xs = opps.filter(o => o.tier === t); return xs.length ? <optgroup key={t} label={`${t}. Liga`}>{xs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup> : null; })}</select></label>}
              {kind === 'match' && MATCH_PLANS[type as MatchPlanId] && !MATCH_PLANS[type as MatchPlanId].match && <label>Wer fährt mit <select value={squad} onChange={e => setSquad(e.target.value as PlanSquad)}><option value="best">{MATCH_PLANS[type as MatchPlanId].sevens ? 'die schnellsten Spieler' : 'die besten Spieler'}</option><option value="fringe">Ergänzungsspieler (Stammkräfte schonen)</option></select></label>}
              {kind === 'camp' && <label>Lagertage <select value={len} onChange={e => setLen(Number(e.target.value))}>{CAMP_LENGTHS.map(n => <option key={n} value={n}>{n} Tage</option>)}</select></label>}
              <button className="go" disabled={!preview || (kind === 'match' && !!MATCH_PLANS[type as MatchPlanId]?.match && !opp)} onClick={plan}>Einplanen</button>
            </div>
            <p className="muted">Tipp: Ein Tag im Kalender unten setzt den Beginn.{kind === 'match' ? ' ☀ = nur im Sommer (Juni bis August). Zu Pflichtspielen bleibt mindestens ein Tag Abstand.' : ''}</p>
            {preview && <p className="yr-prev">{kind === 'camp'
              ? <>{preview.days.filter(d => d.role === 'out').length ? `Anreise ${preview.days.filter(d => d.role === 'out').map(d => dm(d.date)).join(', ')}, ` : ''}Lager {dm(preview.days.find(d => d.role === 'camp')!.date)} bis {dm(preview.days.filter(d => d.role === 'camp').at(-1)!.date)}{preview.days.some(d => d.role === 'back') ? `, Abreise ${preview.days.filter(d => d.role === 'back').map(d => dm(d.date)).join(', ')}` : ''}. Kosten {T(preview.cost)}.</>
              : <>{WD[weekday(start)]} {dm(start)}. Kosten {T(preview.cost)}.</>}</p>}
            {err && <p className="tr-err">{err}</p>}
            {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
          </div>
          <div className="panel">
            <h2>Saisonkalender</h2>
            <div className="yr-legend"><i className="yr-h" /> Heimspiel <i className="yr-a" /> Auswärtsspiel <i className="yr-camp" /> Trainingslager <i className="yr-trav" /> Reisetag <i className="yr-ev" /> Ereignis</div>
            <div className="yr-months">
              {months.map(m => {
                const [y, mo] = m.split('-').map(Number), days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), lead = weekday(m);
                return (
                  <div key={m} className="yr-month">
                    <h3>{MONTHS[mo - 1]} {y}</h3>
                    <div className="yr-grid">
                      {WD.map(w => <b key={w}>{w}</b>)}
                      {Array.from({ length: lead }, (_, i) => <span key={'x' + i} />)}
                      {Array.from({ length: days }, (_, i) => {
                        const iso = `${m.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
                        const fx = season.fixtures.find(f => f.date === iso && isUserFixture(season, f));
                        const on = plannedOn(season, iso);
                        const prevSel = preview?.days.some(d => d.date === iso);
                        const cls = [fx ? (fx.home === season.user ? 'yr-h' : 'yr-a') : '', on ? (on.role === 'camp' ? 'yr-camp' : on.role === 'event' ? 'yr-ev' : 'yr-trav') : '', iso === season.date ? 'yr-today' : '', iso < season.date || iso > last ? 'yr-past' : '', prevSel ? 'yr-sel' : ''].filter(Boolean).join(' ');
                        const title = [fx ? `${fx.home === season.user ? 'Heim' : 'Auswärts'} gegen ${teamById(fx.home === season.user ? fx.away : fx.home).name}` : '', on ? `${ROLE_TEXT[on.role as keyof typeof ROLE_TEXT]}: ${planLabel(on.plan)}` : ''].filter(Boolean).join(' · ');
                        return <button key={iso} className={cls} title={title || undefined} onClick={() => pickDay(iso)} aria-label={`${dm(iso)}${title ? ` ${title}` : ''}`}>{i + 1}</button>;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
        <aside>
          <div className="panel">
            <h2>Geplant</h2>
            {upcoming.length ? (
              <ul className="yr-list">{upcoming.map(p => {
                const ds = planDays(p);
                return (
                  <li key={p.id}>
                    <b>{planLabel(p)}</b>{p.kind === 'camp' ? ` (${CAMPS[p.type as CampId].place})` : ''}
                    <div className="muted">{ds.length > 1 ? `${dm(ds[0].date)} bis ${dm(ds.at(-1)!.date)}${CAMPS[p.type as CampId]?.travel ? `, davon ${ds.filter(d => d.role !== 'camp').length} Reisetage` : ''}` : `${WD[weekday(p.start)]} ${dm(p.start)}`} · {T(p.cost)}{p.paid ? ' bezahlt' : ''}</div>
                    {p.start > season.date && <button className="ghost" onClick={() => cancel(p.id)}>Absagen{p.start <= addDays(season.date, 7) ? ' (50 % Storno)' : ''}</button>}
                  </li>
                );
              })}</ul>
            ) : <p className="muted">Noch nichts geplant.</p>}
          </div>
          <div className="panel">
            <h2>So wirkt es</h2>
            <p className="muted"><b>Mannschaftsgefühl</b> ({Math.round(spiritOf(club))}): Trainingslager und gemeinsame Abende stärken es, ohne Pflege sinkt es jede Woche um 1 zur Mitte. Über 50 hebt es die Moral aller Spieler (bis +8), darunter senkt es sie.</p>
            <p className="muted"><b>Trainingslager</b>: Reisetage ohne Training und mit Reisestrapazen (Frische −4), im Lager mehr Trainingsertrag. Mögliche Ereignisse: Heimweh (eher junge und ausländische Spieler, in Übersee häufiger), Zoff im Zimmer, ein gelungener Teamabend, Lagerkoller nach vielen Tagen.</p>
            <p className="muted"><b>Popularität</b> ({Math.round(popularityOf(club, season))}): steigt mit Siegen und Fanaktionen und bestimmt die Höhe der Sponsorenangebote mit.</p>
            <p className="muted">Absagen ist bis eine Woche vorher kostenlos, danach wird die Hälfte fällig. Die Kosten werden am ersten Tag gebucht.</p>
          </div>
        </aside>
      </main>
    </>
  );
}
