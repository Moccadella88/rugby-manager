import { useState } from 'react';
import {
  ROLE_DEF, RuleError, STAFF_ROLES, extendStaff, fireStaff, hireStaff, memberOf, severance, staffCandidates, staffEffects, staffOf, staffPayroll,
  scoutOf, setScoutTask, taskLabel, type Club, type Finances, type Season, type StaffRole,
} from '@rugby/shared';
import { ScoutReports } from '../info/InfoPanels.tsx';

const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const pc = (f: number) => `${f >= 1 ? '+' : '−'}${Math.abs(Math.round((f - 1) * 100))} %`;
const AREA_LABEL: Record<string, string> = { cond: 'Kondition', str: 'Kraft', speed: 'Schnelligkeit', contact: 'Kontakt', ball: 'Ballhandling', kick: 'Kicken', set: 'Standards', setplay: 'Spielzüge', pod: 'Pods' };
const ICON: Record<StaffRole, string> = { head: '📋', assistant: '🧢', forwards: '💪', backs: '🏉', sc: '🏋️', analyst: '🎥', doctor: '🩺', physio: '💆', psych: '🧠', scout: '🔭' };

/** Kompetenz als Balken mit Wort */
const skillWord = (v: number) => (v >= 80 ? 'Spitzenklasse' : v >= 65 ? 'stark' : v >= 50 ? 'solide' : v >= 35 ? 'schwach' : 'unerfahren');

/** Mitarbeiterstab: Stellen, Kompetenzen, Boni, Bewerber */
export function StaffView({ season, fin, onFin, club, onClub }: { season: Season; fin: Finances; onFin: (f: Finances) => void; club?: Club; onClub?: (c: Club) => void }) {
  const st = staffOf(fin, season), fx = staffEffects(st);
  const [open, setOpen] = useState<StaffRole | null>(null);
  const [years, setYears] = useState(2);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => { fin: Finances; text: string }) => {
    try { const r = fn(); onFin(r.fin); setMsg({ ok: true, text: r.text }); setOpen(null); }
    catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
  };
  return (
    <>
      <header className="top"><div className="ttl"><h1>Mitarbeiter</h1><p>{st.members.length} von {STAFF_ROLES.length} Stellen besetzt · Gehälter {T(staffPayroll(st))} pro Jahr · Kontostand {T(fin.balance)}</p></div></header>
      <main className="game pd">
        <section>
          <div className="panel">
            <h2>Wirkung des Stabs</h2>
            <p className="muted">Kompetenz 50 ist Durchschnitt. Bessere Leute geben Boni, schwächere oder fehlende kosten. Ohne Cheftrainer, Arzt oder Physiotherapeut wird es spürbar schlechter.</p>
            <div className="st-fx">
              {Object.entries(fx.train).map(([a, f]) => <span key={a} className={f >= 1 ? 'ok' : 'bad'}>Training {AREA_LABEL[a]} {pc(f)}</span>)}
              <span className={fx.risk <= 1 ? 'ok' : 'bad'}>Verletzungsrisiko {pc(fx.risk)}</span>
              <span className={fx.weeks <= 1 ? 'ok' : 'bad'}>Verletzungsdauer {pc(fx.weeks)}</span>
              <span className={fx.regen >= 0 ? 'ok' : 'bad'}>Regeneration {fx.regen >= 0 ? '+' : ''}{String(fx.regen).replace('.', ',')} Frische je Einheit</span>
              {fx.morale !== 0 && <span className={fx.morale > 0 ? 'ok' : 'bad'}>Moral {fx.morale > 0 ? '+' : ''}{fx.morale}</span>}
            </div>
          </div>
          {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
          <div className="panel">
            <h2>Stellen</h2>
            <div className="sd-grid">
              {STAFF_ROLES.map(role => {
                const m = memberOf(st, role), def = ROLE_DEF[role];
                return (
                  <div key={role} className={`sd-card${m ? '' : ' st-free'}`}>
                    <div className="sd-h"><span className="sd-ic" aria-hidden="true">{ICON[role]}</span><b>{def.label}</b>{def.core && <small className="tag-m">Pflicht</small>}</div>
                    <p className="muted">{def.effect}</p>
                    {m?.pc ? <>
                      <div className="st-skill"><span>{m.name}</span><i><em style={{ width: `${m.skill}%` }} /></i><b>{m.skill}</b><small className="muted">{skillWord(m.skill)}</small></div>
                      <p className="muted"><span className="tag-m">Spielertrainer</span> Du selbst: Als Spielertrainer bist du automatisch Cheftrainer, ohne zusätzliches Gehalt. Die Kompetenz ergibt sich aus deiner Trainingslehre, Taktik und Führung.</p>
                    </> : m ? <>
                      <div className="st-skill"><span>{m.name}</span><i><em style={{ width: `${m.skill}%` }} /></i><b>{m.skill}</b><small className="muted">{skillWord(m.skill)}</small></div>
                      <p className="muted">{T(m.salary)} pro Jahr, Vertrag bis 30.6.{m.until}</p>
                      <div className="st-act">
                        <button className="ghost sm" onClick={() => setOpen(open === role ? null : role)}>Ersetzen</button>
                        <button className="ghost sm" onClick={() => run(() => extendStaff(fin, season, m.id, 1))}>+1 Jahr verlängern</button>
                        <button className="ghost sm" onClick={() => run(() => fireStaff(fin, season, m.id))}>Entlassen ({T(severance(m, season))})</button>
                      </div>
                    </> : <>
                      <p className="warn">Stelle frei{def.core ? ': das kostet Leistung' : ''}.</p>
                      <button className="go" onClick={() => setOpen(open === role ? null : role)}>Bewerber ansehen</button>
                    </>}
                    {open === role && (
                      <div className="st-cands">
                        <label>Vertrag <select value={years} onChange={e => setYears(Number(e.target.value))}>{[1, 2, 3, 4].map(y => <option key={y} value={y}>{y} Jahr{y === 1 ? '' : 'e'}</option>)}</select></label>
                        {staffCandidates(fin, season, role).map(c => (
                          <div key={c.id} className="st-cand">
                            <div className="st-skill"><span>{c.name}</span><i><em style={{ width: `${c.skill}%` }} /></i><b>{c.skill}</b><small className="muted">{skillWord(c.skill)}</small></div>
                            <button className="ghost sm" onClick={() => run(() => hireStaff(fin, season, c, years))}>Einstellen: {T(c.salary)} pro Jahr{m ? `, Abfindung ${T(severance(m, season))}` : ''}</button>
                          </div>
                        ))}
                        <small className="muted">Neue Bewerber kommen jede Woche.</small>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {club && (
            <div className="panel">
              <h2>🔭 Scouting</h2>
              {memberOf(st, 'scout') ? <>
                <p>{scoutOf(club).task ? <>Scout {memberOf(st, 'scout')!.name} {taskLabel(scoutOf(club).task!)}. Der Bericht kommt jeweils sonntags.</> : <>Scout {memberOf(st, 'scout')!.name} hat gerade keinen Auftrag. Klicke auf einen Verein oder Spieler und wähle dort „Scout“.</>}</p>
                {scoutOf(club).task && onClub && <div className="btns"><button className="ghost" onClick={() => onClub(setScoutTask(club, season, null))}>Auftrag beenden</button></div>}
              </> : <p className="muted">Ohne Scout kennst du die Werte fremder Spieler nur als Spanne von 15 Punkten. Ein Scout beobachtet Spiele einer Mannschaft (Spielstil, Teamwerte, alle Spannen etwas kleiner) oder einzelne Spieler (sehr genau).</p>}
              <h3>Berichte</h3>
              <ScoutReports club={club} />
            </div>
          )}
        </section>
      </main>
    </>
  );
}
