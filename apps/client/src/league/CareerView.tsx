import { useState } from 'react';
import {
  COURSES, FOCUS_LABEL, MGR_BACKGROUNDS, MGR_SKILLS, MGR_SKILL_DEF, NATIONS, RuleError, bookCourse, boardMood, courseBlock, goalText, mgrEffects, mgrOf, profileScore, table,
  type Club, type MgrOffer, type Season,
} from '@rugby/shared';
import { SkillBar } from '../game/ManagerForm.tsx';
import { OfferCard } from '../game/OfferCard.tsx';

type Tab = 'profile' | 'courses' | 'board' | 'offers' | 'history';
const T = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString('de-DE')} T€`;
const pc = (f: number) => `${f >= 1 ? '+' : '−'}${Math.abs(Math.round((f - 1) * 100))} %`;
const dmy = (iso: string) => iso.split('-').reverse().join('.');

/** Reiter „Karriere“: Profil mit Kompetenzen, Lehrgänge, Präsidium, Angebote, Laufbahn */
export function CareerView({ season, club, onClub, onSwitch }: { season: Season; club: Club; onClub: (c: Club) => void; onSwitch: (o: MgrOffer) => void }) {
  const m = mgrOf(club, season), job = m.job;
  const [tab, setTab] = useState<Tab>(job?.fired ? 'offers' : 'profile');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fx = mgrEffects(m);
  const tabs: [Tab, string][] = [['profile', 'Profil'], ['courses', 'Lehrgänge'], ...(job ? [['board', 'Präsidium'] as [Tab, string]] : []), ['offers', `Angebote${job?.offers.length ? ` (${job.offers.length})` : ''}`], ['history', 'Laufbahn']];
  const setOffer = (o: MgrOffer) => job && onClub({ ...club, mgr: { ...m, job: { ...job, offers: job.offers.map(x => x.id === o.id ? o : x) } } });
  let body;
  if (tab === 'profile') {
    body = (
      <>
        <div className="pd-facts">
          <div className="pd-fact"><small>Manager</small><b>{NATIONS[m.nat]?.flag} {m.name}, {m.age}</b></div>
          <div className="pd-fact"><small>Werdegang</small><b>{MGR_BACKGROUNDS[m.bg]?.label}</b></div>
          <div className="pd-fact"><small>Privatvermögen</small><b>{T(m.money)}</b></div>
          <div className="pd-fact"><small>Gehalt</small><b>{T(m.salary)} / Jahr (netto 60 %)</b></div>
          <div className="pd-fact"><small>Bekanntheit</small><b>{Math.round(m.rep)} / 100</b></div>
          <div className="pd-fact"><small>Profilwert</small><b>{Math.round(profileScore(m))} / 100</b></div>
        </div>
        {m.course && <p className="warn">Du bist auf dem Lehrgang „{COURSES.find(c => c.id === m.course!.id)?.name}“ bis {dmy(m.course.until)}. Der Co-Trainer leitet das Training (etwas schwächer).</p>}
        <div className="panel">
          <h2>Kompetenzen</h2>
          <ul className="mg-skills">
            {MGR_SKILLS.map(k => (
              <li key={k}><span className="mg-l"><b>{MGR_SKILL_DEF[k].label}</b><small>{MGR_SKILL_DEF[k].info}</small></span><SkillBar v={m.skills[k]} /></li>
            ))}
          </ul>
          <p className="muted">Training, Spiele und Lehrgänge bringen Erfahrung. Was du sechs Wochen nicht nutzt, lässt langsam nach.</p>
          <div className="st-fx">
            <span className={fx.train('ball') >= 1 ? 'ok' : 'bad'}>Training {pc(fx.train('ball'))}</span>
            <span className={fx.train('setplay') >= 1 ? 'ok' : 'bad'}>Spielzüge und Standards {pc(fx.train('setplay'))}</span>
            <span className={fx.risk <= 1 ? 'ok' : 'bad'}>Verletzungsrisiko {pc(fx.risk)}</span>
            <span className={fx.morale >= 0 ? 'ok' : 'bad'}>Moral {fx.morale >= 0 ? '+' : ''}{fx.morale}</span>
            <span className={fx.youth >= 1 ? 'ok' : 'bad'}>Jugend {pc(fx.youth)}</span>
            <span className={fx.deal <= 1 ? 'ok' : 'bad'}>Ablösen und Gehälter {pc(fx.deal)}</span>
          </div>
        </div>
      </>
    );
  } else if (tab === 'courses') {
    body = (
      <>
        <p className="muted">Lehrgänge bezahlst du aus deinem Privatvermögen ({T(m.money)}). Während des Lehrgangs leitet der Co-Trainer das Training.</p>
        <ul className="mg-courses">
          {COURSES.map(c => {
            const why = m.course ? 'du bist gerade auf einem Lehrgang' : courseBlock(m, c);
            return (
              <li key={c.id} className="panel">
                <b>{c.name}</b>{m.done.includes(c.id) && <small className="sp-ok"> ✓ abgeschlossen</small>}
                <small>{c.info}</small>
                <small>{Object.entries(c.gains).map(([k, v]) => `${MGR_SKILL_DEF[k as keyof typeof MGR_SKILL_DEF].label} +${v}`).join(', ')}{c.rep ? `, Bekanntheit +${c.rep}` : ''} · {c.days} Tage · {T(c.cost)}</small>
                <button className="go" disabled={!!why} title={why ?? undefined} onClick={() => {
                  try { const r = bookCourse(m, season, c.id); onClub({ ...club, mgr: r.mgr }); setMsg({ ok: true, text: r.text }); } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Fehler' }); }
                }}>{why ? why[0].toUpperCase() + why.slice(1) : 'Buchen'}</button>
              </li>
            );
          })}
        </ul>
      </>
    );
  } else if (tab === 'board' && job) {
    const mood = boardMood(season, club), n = table(season).length;
    body = (
      <div className="panel">
        <h2>Präsidium</h2>
        <p>Vertrauen: <b>{Math.round(job.trust)}</b> von 100 {job.trust < 25 ? '(Entlassung droht)' : job.trust < 40 ? '(kritisch)' : job.trust >= 70 ? '(sehr zufrieden)' : ''}</p>
        <span className="mg-bar trust"><i style={{ width: `${job.trust}%`, background: job.trust < 25 ? '#ff5a4a' : job.trust < 40 ? '#ffb340' : '#4cd964' }} /></span>
        <p>Schwerpunkt: <b>{FOCUS_LABEL[job.focus]}</b>. Saisonziel: {goalText(job.goalPos, n)}.</p>
        <div className="st-fx">
          <span>Sportlich {mood.sport}</span><span>Wirtschaftlich {mood.money}</span>{job.focus === 'youth' && <span>Nachwuchs {mood.youth}</span>}<span>Gesamt {mood.score}</span>
        </div>
        <p className="muted">Das Vertrauen nähert sich jede Woche der Zufriedenheit. Ein Verein mit wirtschaftlichem Schwerpunkt verzeiht sportliche Durststrecken, wenn die Kasse stimmt.</p>
        <h3>Dein Vertrag</h3>
        <p>Bis 30.6.{job.until}, Grundgehalt {T(job.salary)} pro Jahr. Prämien: Meister {T(job.bonus.title)}, Pokalsieg {T(job.bonus.cup)}, Saisonziel {T(job.bonus.goal)}.</p>
      </div>
    );
  } else if (tab === 'offers') {
    body = !job ? <p className="muted">Im freien Spiel bleibst du bei deinem Verein. Angebote anderer Vereine gibt es im Modus „Echte Karriere“.</p>
      : job.offers.length ? (
        <>
          {job.fired && <p className="warn">Du wurdest am {dmy(job.fired)} entlassen. Nimm ein Angebot an, um weiterzumachen.</p>}
          <ul className="mg-offers">{job.offers.map(o => <OfferCard key={o.id} m={m} offer={o} onChange={setOffer} onSign={onSwitch} />)}</ul>
        </>
      ) : <p className="muted">Gerade keine Angebote. Erfolge und Bekanntheit machen andere Vereine auf dich aufmerksam.</p>;
  } else {
    body = (
      <div className="panel">
        <h2>Laufbahn</h2>
        <table className="tbl st-t"><thead><tr><th>Verein</th><th>Liga</th><th>Zeit</th><th>Sp</th><th>S</th><th>U</th><th>N</th><th>Titel</th></tr></thead>
          <tbody>{[...m.career].reverse().map((st, i) => <tr key={i}><td>{st.name}</td><td>{st.league}</td><td>{st.from}{st.to ? ` bis ${st.to}` : ' bis heute'}{st.left ? ` (${st.left})` : ''}</td><td>{st.games}</td><td>{st.won}</td><td>{st.drawn}</td><td>{st.lost}</td><td>{st.titles.join(', ')}</td></tr>)}</tbody>
        </table>
        {m.done.length > 0 && <p>Lehrgänge: {[...new Set(m.done)].map(id => COURSES.find(c => c.id === id)?.name).join(', ')}</p>}
      </div>
    );
  }
  return (
    <>
      <header className="top"><div className="ttl"><h1>Karriere</h1><p>{m.name} · Profilwert {Math.round(profileScore(m))} · Privatvermögen {T(m.money)}{job ? ` · Vertrauen ${Math.round(job.trust)}` : ''}</p></div></header>
      <main className="game pd">
        <section>
          <div className="tabs" role="tablist" aria-label="Karrierebereich">
            {tabs.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setMsg(null); }}>{l}</button>)}
          </div>
          {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
          {body}
        </section>
      </main>
    </>
  );
}
