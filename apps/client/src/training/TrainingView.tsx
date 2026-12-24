import { useState } from 'react';
import {
  goalLabel, SPECIAL_COST, SPECIAL_FRESH, AREAS, AREA_DEF, REGEN_METHODS, handOf, footOf, handText, footText, AREA_LABEL, PLANS, PLAN_LABEL, PROGRAMS, SLOTS, TEAM_LABEL, TRAIN_LABEL, INDIVIDUAL_UNITS, WEEKDAYS, MAX_SESSIONS, presetSchedule,
  naturalPos, scheduleOf, sessionLabel, setSlotUnit, setSplitUnit, canSplit, splitBonus, GROUP_LABEL, type Group, sessionsPerWeek, talentOf, teamBonus, weekUnits,
  type Area, type Club, type Individual, type PlanId, type ProgramId, type TrainKey, type WeekReport,
} from '@rugby/shared';

interface Props {
  club: Club;
  onChange: (c: Club) => void;
  onLineup: () => void;
  onReset: () => void;
  /** Wochentage mit Spiel in der laufenden Woche (0 = Montag) */
  matchDays?: number[];
  /** Spielerseite öffnen (Reiter Sondertraining) */
  onPlayer?: (id: string, tab: 'special') => void;
}

const TRAIN_KEYS = Object.keys(TRAIN_LABEL) as TrainKey[];
const num = (v: number, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), 2)}`;

/** Einzeltraining als Wert für das Auswahlfeld */
const indKey = (i: Individual | undefined) => (!i ? '' : i.kind === 'rest' ? 'rest' : i.kind === 'focus' ? `f:${i.key}` : `p:${i.id}`);
const indFrom = (v: string): Individual | null =>
  v === '' ? null : v === 'rest' ? { kind: 'rest' } : v.startsWith('f:') ? { kind: 'focus', key: v.slice(2) as TrainKey } : { kind: 'program', id: v.slice(2) as ProgramId };

/**
 * Trainingsseite: Teamplan oder eigene Verteilung, Einzeltraining je Spieler,
 * Kader mit Alter, Kondition, Frische, Konstitution, Talent-Hinweis und Verletzungen, Wochenbericht.
 */
export function TrainingView({ club, onChange, onLineup, onReset, matchDays = [], onPlayer }: Props) {
  const [err] = useState<string | null>(null);
  const customSum = AREAS.reduce((a, k) => a + (club.custom[k] ?? 0), 0);
  const indCount = Object.keys(club.individual).length;

  const setPlan = (plan: PlanId) => onChange({ ...club, plan });
  const S = sessionsPerWeek(club);
  const setCustom = (a: Area, n: number) => onChange({ ...club, custom: { ...club.custom, [a]: Math.max(0, n) } });
  const [pick, setPick] = useState<{ d: number; t: number } | null>(null);
  const sch0 = scheduleOf(club);
  const curDays = sch0.filter(r => r.some(Boolean)).length;
  const curPer = Math.max(1, ...sch0.map(r => r.filter(Boolean).length));
  const maxDays = 7 - matchDays.length;
  const applyPreset = (days: number, per: number) => { setPick(null); onChange({ ...club, schedule: presetSchedule(days, per, matchDays) }); };
  /** Einheit an einer Tageszeit setzen: Inhalt (null: nach Plan) oder entfernen */
  const setSlot = (d: number, t: number, on: boolean, unit?: Area | 'light' | null) => {
    const sch = scheduleOf(club).map(r => [...r]);
    sch[d][t] = on;
    let c2: Club = { ...club, schedule: sch };
    c2 = setSlotUnit(c2, d, t, on ? unit ?? null : null);
    onChange(c2);
    setPick(null);
  };
  const setInd = (id: string, v: string) => {
    const ind = indFrom(v), individual = { ...club.individual };
    if (ind) individual[id] = ind; else delete individual[id];
    onChange({ ...club, individual });
  };
  const unitsText = club.plan === 'custom'
    ? AREAS.filter(a => club.custom[a]).map(a => `${club.custom[a]}× ${AREA_LABEL[a]}`).join(', ')
    : PLANS[club.plan].units.map(u => (u === 'light' ? 'leichte Einheit' : AREA_LABEL[u])).join(', ');

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Training</h1><p>{club.squad.name} · Trainingswoche {club.week} · {sessionsPerWeek(club)} Einheiten pro Woche · Das Training läuft über den Kalender</p></div>
        <div className="btns lu-top">
          <button className="ghost" onClick={onLineup}>Aufstellung</button>

        </div>
      </header>
      <main className="game lu">
        <section>
          {err && <p className="tr-err" role="alert">{err}</p>}
          <div className="panel">
            <h2>Teamplan</h2>
            <div className="tr-plans" role="radiogroup" aria-label="Teamplan">
              {(Object.keys(PLAN_LABEL) as PlanId[]).map(p => (
                <button key={p} role="radio" aria-checked={club.plan === p} className={`tr-plan${club.plan === p ? ' on' : ''}`} onClick={() => setPlan(p)}>
                  <strong>{PLAN_LABEL[p]}</strong>
                  <small>{p === 'custom' ? `Selbst bis zu ${S} Einheiten verteilen (so viele, wie die Trainingszeiten vorsehen)` : PLANS[p].info}</small>
                </button>
              ))}
            </div>
            {club.plan === 'custom' && (
              <div className="tr-custom">
                {AREAS.map(a => (
                  <label key={a}>
                    <span>{AREA_LABEL[a]}<small>{a === 'regen' ? `${REGEN_METHODS.map(m => m.label).join(', ')} · +${Math.min(...REGEN_METHODS.map(m => m.fresh)) + 3} bis +${Math.max(...REGEN_METHODS.map(m => m.fresh)) + 3} % Frische` : `${AREA_DEF[a].hard ? 'hart' : 'leicht'} · −${AREA_DEF[a].cost} % Frische`}</small></span>
                    <span className="tr-step">
                      <button aria-label={`${AREA_LABEL[a]} weniger`} onClick={() => setCustom(a, (club.custom[a] ?? 0) - 1)} disabled={!club.custom[a]}>−</button>
                      <b>{club.custom[a] ?? 0}</b>
                      <button aria-label={`${AREA_LABEL[a]} mehr`} onClick={() => setCustom(a, (club.custom[a] ?? 0) + 1)} disabled={customSum >= Math.min(S, MAX_SESSIONS)}>+</button>
                    </span>
                  </label>
                ))}
                <p className={customSum === S ? 'muted' : 'tr-err'}>{customSum} von {S} Einheiten verteilt.{customSum && customSum < S ? ' Die übrigen Einheiten wiederholen die verteilten reihum.' : customSum > S ? ' Mehr als Einheiten im Trainingsplan: die letzten fallen weg.' : ''}</p>
              </div>
            )}
            <p className="muted tr-units">Inhalt der Woche: {unitsText || 'keine Einheit'}. Die Blöcke verteilen sich reihum auf die Einheiten im Trainingsplan unten; einzelne Tageszeiten kannst du dort selbst belegen.</p>
          </div>

          <div className="panel">
            <h2>Trainingszeiten</h2>
            <p className="muted">Bis zu drei Einheiten pro Tag, also bis zu 21 pro Woche. Wähle unten Trainingstage und Einheiten pro Tag oder belege die Felder selbst: Ein Klick auf ein Feld öffnet die Auswahl (Inhalt nach Plan, ein Bereich fest oder keine Einheit). Die Blöcke des Plans wechseln sich ab, selbst gewählte Inhalte sind gelb umrandet. Jede Einheit bringt halb so viel wie ein Wochenblock und kostet halb so viel Frische. Tage ohne Einheit sind Ruhetage und bringen die volle Erholung, Trainingstage nur 30 %.</p>
            <div className="tr-preset">
              <span>Trainingstage</span>
              <div className="tr-seg" role="radiogroup" aria-label="Trainingstage">
                {[1, 2, 3, 4, 5, 6, 7].map(n => <button key={n} role="radio" aria-checked={curDays === n} className={curDays === n ? 'on' : ''} disabled={n > maxDays} title={n > maxDays ? 'In einer Woche mit Spiel wird am Spieltag nicht trainiert' : undefined} onClick={() => applyPreset(n, curPer)}>{n}</button>)}
              </div>
              <span>Einheiten pro Tag</span>
              <div className="tr-seg" role="radiogroup" aria-label="Einheiten pro Tag">
                {[1, 2, 3].map(n => <button key={n} role="radio" aria-checked={curPer === n} className={curPer === n ? 'on' : ''} onClick={() => applyPreset(Math.min(curDays || 5, maxDays), n)}>{n}</button>)}
              </div>
              <small className="muted">{S} Einheiten pro Woche{matchDays.length ? ` · Spieltag: ${matchDays.map(d => WEEKDAYS[d]).join(', ')} (kein Training)` : ''}</small>
            </div>
            <div className="tr-sched-wrap">
              <table className="tr-sched">
                <thead><tr><th />{WEEKDAYS.map(d => <th key={d}>{d.slice(0, 2)}</th>)}</tr></thead>
                <tbody>
                  {SLOTS.map((slot, t) => (
                    <tr key={slot}>
                      <th scope="row">{slot}</th>
                      {WEEKDAYS.map((d, di) => {
                        const on = scheduleOf(club)[di][t];
                        const idx = on ? scheduleOf(club).slice(0, di).reduce((a, r) => a + r.filter(Boolean).length, 0) + scheduleOf(club)[di].slice(0, t).filter(Boolean).length : -1;
                        return (
                          <td key={d} className="tr-cell">
                            <button className={`tr-slot${on ? ' on' : ''}${club.slotUnits?.[`${di}-${t}`] ? ' own' : ''}${matchDays.includes(di) ? ' match' : ''}`} aria-pressed={on} aria-expanded={pick?.d === di && pick.t === t} aria-label={`${d} ${slot}`} disabled={matchDays.includes(di) && !on} onClick={() => setPick(pick?.d === di && pick.t === t ? null : { d: di, t })}>
                              {on ? sessionLabel(club, idx) : matchDays.includes(di) && t === 2 ? 'Spiel' : '–'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pick && (() => {
              const { d: di, t } = pick, on = scheduleOf(club)[di][t], own = club.slotUnits?.[`${di}-${t}`];
              return (
                <div className="tr-pick" role="menu" aria-label={`Einheit ${WEEKDAYS[di]} ${SLOTS[t]}`}>
                  <b>{WEEKDAYS[di]} {SLOTS[t]}:</b>
                  <button role="menuitem" className={on && !own ? 'on' : ''} onClick={() => setSlot(di, t, true, null)}>nach Plan</button>
                  {AREAS.map(a => <button key={a} role="menuitem" className={own === a ? 'on' : ''} onClick={() => setSlot(di, t, true, a)}>{AREA_LABEL[a]}</button>)}
                  <button role="menuitem" className={own === 'light' ? 'on' : ''} onClick={() => setSlot(di, t, true, 'light')}>leichte Einheit</button>
                  {on && <button role="menuitem" className="off" onClick={() => setSlot(di, t, false)}>keine Einheit</button>}
                  {on && canSplit(club) && (['fwd', 'backs'] as Group[]).map(g => {
                    const cur = club.split?.[`${di}-${t}`]?.[g], b = splitBonus(club, g);
                    return (
                      <div key={g} className="tr-split">
                        <b>{GROUP_LABEL[g]}{b > 1 ? ` (+${Math.round((b - 1) * 100)} % durch den ${g === 'fwd' ? 'Sturmtrainer' : 'Hintermannschaftstrainer'})` : ''}:</b>
                        <button role="menuitem" className={!cur ? 'on' : ''} onClick={() => onChange(setSplitUnit(club, di, t, g, null))}>wie alle</button>
                        {AREAS.map(a => <button key={a} role="menuitem" className={cur === a ? 'on' : ''} onClick={() => onChange(setSplitUnit(club, di, t, g, a))}>{AREA_LABEL[a]}</button>)}
                        <button role="menuitem" className={cur === 'light' ? 'on' : ''} onClick={() => onChange(setSplitUnit(club, di, t, g, 'light'))}>leicht</button>
                      </div>
                    );
                  })}
                  {on && !canSplit(club) && <span className="mt">Getrenntes Training für Sturm und Hintermannschaft gibt es, sobald Cheftrainer und Co-Trainer eingestellt sind.</span>}
                  <button className="ghost" onClick={() => setPick(null)}>Schließen</button>
                </div>
              );
            })()}
          </div>

          <div className="panel">
            <h2>Kader</h2>
            <p className="muted">Einzeltraining ersetzt {INDIVIDUAL_UNITS} der Teameinheiten dieses Spielers (Schwerpunkt zählt 1,5-fach). {indCount ? `${indCount} Spieler mit Einzeltraining.` : ''}</p>
            <div className="tr-wrap">
              <table className="tr-table">
                <thead>
                  <tr><th>Spieler</th><th>Alter</th><th>Kondition</th><th>Frische</th><th>Konstitution</th><th>Talent</th><th>Einzeltraining</th></tr>
                </thead>
                <tbody>
                  {club.squad.players.map(p => {
                    const d = club.dev[p.id], tal = talentOf(club, p.id), { ind } = weekUnits(club, p.id);
                    return (
                      <tr key={p.id} className={d.injury ? 'hurt' : ''}>
                        <th scope="row"><strong>{p.name}</strong><small>{naturalPos(p)}{d.injury && <em className="warn"> · verletzt: {d.injury.what}, noch {d.injury.weeks} Wo.</em>}</small></th>
                        <td>{d.age}</td>
                        <td><Bar v={d.cond} /></td>
                        <td><Bar v={d.fresh} pct low={d.fresh < 70} /></td>
                        <td>{d.kon}</td>
                        <td><span className={`tl t${tal.tier}`} title={`Maximalstärke ${tal.max}, jetzt ${tal.now}`}>{tal.label} · {tal.max}</span>{tal.hint && <small className="tl-room">{tal.hint} (+{tal.room})</small>}</td>
                        <td>
                          <select value={indKey(ind ?? undefined)} onChange={e => setInd(p.id, e.target.value)} disabled={!!d.injury} aria-label={`Einzeltraining ${p.name}`}>
                            <option value="">nur Teamtraining</option>
                            <optgroup label="Schwerpunkt">
                              {TRAIN_KEYS.map(k => <option key={k} value={`f:${k}`}>{TRAIN_LABEL[k]}</option>)}
                            </optgroup>
                            <optgroup label="Positionsprogramm">
                              {(Object.keys(PROGRAMS) as ProgramId[]).filter(k => !('weak' in PROGRAMS[k])).map(k => <option key={k} value={`p:${k}`}>{PROGRAMS[k].label}</option>)}
                            </optgroup>
                            <optgroup label="Schwache Seite angleichen">
                              <option value="p:weakhand" disabled={handOf(p) === 'B'}>Schwache Hand ({handText(p)})</option>
                              <option value="p:weakfoot" disabled={footOf(p) === 'B'}>Schwacher Fuß ({footText(p)})</option>
                            </optgroup>
                            <option value="rest">Ruhe</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        <aside>
          <div className="panel">
            <h2>Sondertraining</h2>
            {Object.keys(club.special ?? {}).length ? (
              <ul className="pd-list">{Object.entries(club.special ?? {}).map(([id, sp]) => {
                const p = club.squad.players.find(x => x.id === id);
                return p ? <li key={id}>{onPlayer ? <button className="linkish" onClick={() => onPlayer(id, 'special')}>{p.name}</button> : p.name}: {goalLabel(sp.goal)} · {sp.sessions}× pro Woche{sp.goal.kind !== 'value' ? ` · ${Math.round(sp.progress)} %` : ''}</li> : null;
              })}</ul>
            ) : <p className="muted">Niemand im Sondertraining.</p>}
            <p className="muted">Zusätzliche Einheiten für einzelne Spieler: neue Spezialität, Schwäche abtrainieren, einzelner Wert oder schwache Seite. Anlegen auf der Spielerseite unter „Sondertraining“ ({SPECIAL_COST} T€ und etwa {SPECIAL_FRESH} % Frische je Einheit).</p>
          </div>
          <div className="panel">
            <h2>Teamwerte</h2>
            <p className="muted">50 ist neutral. Darüber gibt es im Spiel einen Bonus, darunter einen Malus (bis ±1 auf die Probe). Ohne Training sinken die Werte ab der 2. Woche.</p>
            <TeamBar label={TEAM_LABEL.sync} v={club.sync} hint="Training: Standards (Forwards). Wirkt auf die Abstimmung von Fänger und Liftern im Lineout." />
            <TeamBar label={TEAM_LABEL.setplay} v={club.setplay} hint="Training: Set-Plays. Wirkt auf Loop, Crosslauf und Dummy (Lesen der Abwehr und Pässe)." />
            <TeamBar label={TEAM_LABEL.pod} v={club.pod} hint="Training: Pod-Play (Forwards). Wirkt auf Pass auf den Pod, Pop-Pass, Pass hinter den Pod und die Täuschung." />
          </div>
          {club.report ? <Report r={club.report} /> : <div className="panel"><h2>Wochenbericht</h2><p className="muted">Noch keine abgeschlossene Trainingswoche. Der Bericht erscheint jeden Sonntag, wenn der Kalender weiterläuft.</p></div>}
          <div className="panel how">
            <h2>So funktioniert es</h2>
            <p className="muted">Jede Einheit steigert die trainierten Werte, je jünger der Spieler und je mehr Luft bis zu seiner Maximalstärke (Talent), desto mehr. Training kostet Frische, Ruhetage bringen sie zurück. Unter 70 % Frische spielen Spieler schwächer und verletzen sich leichter. Ein Spiel kostet umso mehr Frische, je niedriger die Kondition ist. Was nicht trainiert wird, baut langsam ab. Verletzte trainieren nicht und dürfen nicht starten.</p>
            <button className="ghost tr-reset" onClick={() => onReset()}>Verein zurücksetzen</button>
          </div>
        </aside>
      </main>
    </>
  );
}

function Bar({ v, pct, low }: { v: number; pct?: boolean; low?: boolean }) {
  return (
    <span className={`tr-bar${low ? ' low' : ''}`}>
      <i><em style={{ width: `${Math.max(2, Math.min(100, v))}%` }} /></i>
      <b>{num(v)}{pct ? ' %' : ''}</b>
    </span>
  );
}

function TeamBar({ label, v, hint }: { label: string; v: number; hint: string }) {
  const b = teamBonus(v);
  return (
    <div className="tr-team">
      <div className="st"><span>{label}</span><i><em className={v < 50 ? 'neg' : ''} style={{ width: `${Math.max(2, v)}%` }} /></i><b>{num(v)}</b></div>
      <p className={`tr-bonus${b > 0 ? ' pos' : b < 0 ? ' neg' : ''}`}>Im Spiel: {b > 0 ? '+' : b < 0 ? '−' : '±'}{num(Math.abs(b), 1)}</p>
      <p className="muted">{hint}</p>
    </div>
  );
}

function Report({ r }: { r: WeekReport }) {
  const lines = r.lines.filter(l => Object.values(l.gains).some(v => Math.abs(v ?? 0) >= 0.005) || l.note || l.fresh !== l.freshBefore);
  return (
    <div className="panel">
      <h2>{r.title}</h2>
      {r.team.map(t => <p key={t} className="muted">{t}</p>)}
      <ul className="tr-report">
        {lines.map(l => (
          <li key={l.id}>
            <strong>{l.name}</strong>
            <small>
              Frische {num(l.freshBefore)} → {num(l.fresh)} %
              {(Object.entries(l.gains) as [TrainKey, number][]).filter(([, v]) => Math.abs(v) >= 0.005).map(([k, v]) => <span key={k} className={v < 0 ? 'neg' : 'pos'}> · {TRAIN_LABEL[k]} {signed(v)}</span>)}
            </small>
            {l.note && <em className={/verletzt/.test(l.note) && !/wieder fit/.test(l.note) ? 'warn' : ''}>{l.note}</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}
