import { useState } from 'react';
import { RatingBadge } from './LiveTicker.tsx';
import { ampelStyle } from '../ui/ampel';
import {
  OFFICIAL_MINUTES, bestPlayers, fmtRating, ratingBand,
  RATING_KEYS, STAT_LABELS, freshMalus, kickRange, passRange, ratingOf, type PlayerDef,
  MAX_SUBS, statRows, type BlitzTactic, type Command, type DepthTactic, type MatchState, type RuckSpeedTactic, type KickTactic, type RiskTactic, type TickerItem,
} from '@rugby/shared';

/** Einsatzminuten je Kaderspieler (Heim) aus Startelf und Wechseln, für Frische und Verletzungen im Vereinsteil */
export function playedMinutes(s: MatchState, total: number): Record<string, number> {
  const out: Record<string, number> = {};
  const subs = (s.subs ?? []).filter(x => x.team === 'h');
  // Startelf: wer nie ausgewechselt wurde, spielt durch; Ausgewechselte bis zur Wechselminute
  const cameIn = new Map(subs.map(x => [x.inSid, x.min]));
  const wentOut = new Map(subs.map(x => [x.outSid, x.min]));
  for (const p of s.players.filter(q => q.team === 'h')) if (p.sid) out[p.sid] = total - (cameIn.get(p.sid) ?? 0);
  for (const [sid, m] of wentOut) if (sid) out[sid] = Math.min(m - (cameIn.get(sid) ?? 0), total);
  for (const k of Object.keys(out)) out[k] = Math.max(0, Math.min(total, out[k]));
  return out;
}

/** Frische im Spiel als Ampel: 100 grün, sinkt mit Laufen, Kontakten und Spielzeit; unter 70 % werden die Werte schwächer */
export function FreshChip({ fr }: { fr?: number }) {
  const v = Math.round(fr ?? 100), m = freshMalus(v);
  return <span className="fit" style={ampelStyle(Math.max(1, (v - 40) * (100 / 60)))} title={m ? `Frische ${v} %: alle Werte −${m.toFixed(1)}, Tempo −${Math.round(m * 50)} %` : `Frische ${v} %: noch kein Malus (ab unter 70 %)`}>{v} %</span>;
}

/** Kurzwerte wie im Aufstellungsbildschirm */
const mini = (p: PlayerDef) => `${p.ht} cm · ${p.wt} kg · Tempo ${ratingOf(p, 'spd')} · Kraft ${ratingOf(p, 'str')} · Tackle ${ratingOf(p, 'tck')} · Pass ${ratingOf(p, 'pas')}`;

/** Werte-Vergleich: Spieler auf dem Feld gegen Bankspieler (oder nur ein Spieler) */
function SubCompare({ a, b }: { a: PlayerDef | null; b: PlayerDef | null }) {
  if (!a && !b) return <p className="muted">Wähle einen Spieler, um seine Werte zu sehen. Fahre dann über einen Bankspieler, um beide zu vergleichen.</p>;
  const rows = [
    { label: 'Frische', va: a?.fr ?? 100, vb: b?.fr ?? 100, max: 100, unit: ' %' },
    ...RATING_KEYS.map(k => ({ label: STAT_LABELS[k], va: a ? ratingOf(a, k) : 0, vb: b ? ratingOf(b, k) : 0, max: 100, unit: '' })),
    { label: 'Passweite', va: a ? passRange(a) : 0, vb: b ? passRange(b) : 0, max: 40, unit: ' m' },
    { label: 'Kickweite', va: a ? kickRange(a) : 0, vb: b ? kickRange(b) : 0, max: 60, unit: ' m' },
  ];
  const pct = (v: number, max: number) => Math.max(0, Math.min(100, (v / max) * 100));
  return (
    <div className="cmp">
      <div className="cmp-row cmp-names"><b>{a ? `${a.n} ${a.name}` : ''}</b><i /><span /><i /><b>{b ? `${b.name}` : ''}</b></div>
      {rows.map(r => (
        <div className="cmp-row" key={r.label}>
          <b className={a && b && r.va > r.vb ? 'best' : ''}>{a ? `${Math.round(r.va)}${r.unit}` : ''}</b>
          <i className="l"><em style={{ width: `${a ? pct(r.va, r.max) : 0}%` }} /></i>
          <span>{r.label}</span>
          <i className="r"><em style={{ width: `${b ? pct(r.vb, r.max) : 0}%` }} /></i>
          <b className={a && b && r.vb > r.va ? 'best' : ''}>{b ? `${Math.round(r.vb)}${r.unit}` : ''}</b>
        </div>
      ))}
    </div>
  );
}

const teamName = (s: MatchState, t?: 'h' | 'g') => (t ? (t === 'h' ? 'Rot' : 'Weiß') : '');

/** Liveticker: wichtige Ereignisse mit Spielminute, neueste oben */
export function Ticker({ items, max }: { items: TickerItem[]; max?: number }) {
  const list = [...items].reverse().slice(0, max ?? items.length);
  if (!list.length) return <p className="muted">Noch keine Ereignisse.</p>;
  return (
    <ul className="ticker">
      {list.map((t, i) => (
        <li key={i} className={t.team ?? 'n'}>
          <span className="min">{t.min}'</span>
          <b>{t.kind}</b>
          {t.text && <span className="tx">{t.text}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Sicherheitsfrage vor dem Verlassen */
export function ConfirmLeave({ onYes, onNo, onTicker }: { onYes: () => void; onNo: () => void; onTicker?: () => void }) {
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Spiel verlassen">
      <div className="modal small">
        <h2>Spiel verlassen?</h2>
        <p className="muted">Du kannst den Rest sofort simulieren und gleich Endstand und Statistik sehen, oder das Spiel im Liveticker weiterverfolgen. Dort entscheidet der Autopilot für dich, Taktik und Wechsel gehen weiterhin.</p>
        <div className="row">
          <button className="go-inline" onClick={onYes}>Bis zum Ende simulieren</button>
          {onTicker && <button className="go-inline" onClick={onTicker}>Im Liveticker weiterverfolgen</button>}
          <button className="ghost" onClick={onNo} autoFocus>Nein, zurück zum Spiel</button>
        </div>
      </div>
    </div>
  );
}

/** Statistikboard nach dem Abpfiff (angelehnt an die Match-Statistiken großer Ligen) */
export function StatsBoard({ s, onContinue, simulated }: { s: MatchState; onContinue: () => void; simulated?: boolean }) {
  const rows = s.stats ? statRows(s.stats) : [];
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Statistik">
      <div className="modal stats">
        <header className="st-head">
          <span className="tm h">{s.teamNames.h}</span>
          <b>{s.score.h} : {s.score.g}</b>
          <span className="tm g">{s.teamNames.g}</span>
        </header>
        <p className="muted c">Abpfiff{simulated ? ' (Rest simuliert)' : ''}</p>
        <div className="st-grid">
          <div className="st-rows">
            {rows.map(r => {
              const tot = r.h + r.g || 1;
              return (
                <div className="st-row" key={r.label}>
                  <span className="v">{r.h}{r.unit === '%' ? ' %' : r.unit === 'm' ? ' m' : ''}</span>
                  <div className="lbl">
                    <span>{r.label}</span>
                    <div className="bars"><i className="h" style={{ width: `${(r.h / tot) * 100}%` }} /><i className="g" style={{ width: `${(r.g / tot) * 100}%` }} /></div>
                  </div>
                  <span className="v">{r.g}{r.unit === '%' ? ' %' : r.unit === 'm' ? ' m' : ''}</span>
                </div>
              );
            })}
          </div>
          <div className="st-ticker">
            {s.stats?.players && <>
              <h3>Beste Noten</h3>
              <div className="st-best">
                {(['h', 'g'] as const).map(t => <ol key={t} className={t}>
                  {bestPlayers(s, 3, t).map(({ p, r }) => <li key={p.id}><span>{p.shirt ?? p.n} {p.name}</span><span className={`rt-badge ${ratingBand(r)}`}>{fmtRating(r)}</span></li>)}
                </ol>)}
              </div>
            </>}
            <h3>Spielverlauf</h3>
            <Ticker items={s.stats?.ticker ?? []} />
          </div>
        </div>
        <div className="row c"><button className="go-inline" onClick={onContinue}>Zum Training ▸</button></div>
      </div>
    </div>
  );
}

/** Taktikbildschirm: Grundeinstellungen und Auswechslungen, Änderungen gelten sofort */
export function TacticsScreen({ s, send, onClose }: { s: MatchState; send: (c: Command) => void; onClose: () => void }) {
  const t = s.tactics;
  const [slot, setSlot] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const seg = <T extends string>(label: string, cur: T, opts: [T, string][], set: (v: T) => void, note: string) => (
    <div className="tac">
      <h3>{label}</h3>
      <div className="seg" role="group" aria-label={label}>
        {opts.map(([k, l]) => <button key={k} className={cur === k ? 'on' : ''} aria-pressed={cur === k} onClick={() => set(k)}>{l}</button>)}
      </div>
      <p className="muted">{note}</p>
    </div>
  );
  const bench = s.bench?.h ?? [];
  const done = (s.subs ?? []).filter(x => x.team === 'h');
  const pend = s.pendingSubs ?? [];
  const field = s.players.filter(p => p.team === 'h');
  const left = MAX_SUBS - done.length - pend.length;
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Taktik">
      <div className="modal tactics">
        <header className="tac-head">
          <h2>Taktik</h2>
          <button className="go-inline" onClick={onClose}>Zurück zum Spiel ▸</button>
        </header>
        <p className="muted">Änderungen gelten sofort. Wechsel führt der Schiedsrichter beim nächsten toten Ball aus (Law 3).</p>
        <div className="tac-grid">
          <div>
            {seg<BlitzTactic>('Abwehr am Ruck', t?.blitz ?? 'none', [['none', 'Kein Blitz'], ['space', 'Blitz (Raum)'], ['ball', 'Blitz (Ball)']], v => send({ type: 'tactic', blitz: v }),
              'Grundeinstellung, wenn du am Ruck keine eigene Wahl triffst. Blitz kostet Kondition, gewinnt Raum oder fängt Pässe ab, öffnet bei Fehlschlag aber eine Lücke.')}
            {seg<DepthTactic>('Hintermannschaft im Angriff', t?.depth ?? 'normal', [['deep', 'Tief'], ['normal', 'Normal'], ['flat', 'Flach']], v => send({ type: 'tactic', depth: v }),
              'Tief: Backs 2,5 m weiter hinten, Pässe auf sie +0,5 und kaum Vorpass-Risiko, aber weiter weg von der Gain Line. Flach: 2,5 m näher, Backs im Kontakt +0,5, weil die Abwehr weniger Zeit hat, dafür mehr Vorpass-Risiko.')}
            {seg<RuckSpeedTactic>('Ball aus dem Ruck', t?.ruckSpeed ?? 'normal', [['fast', 'Schnell'], ['normal', 'Normal'], ['slow', 'Langsam']], v => send({ type: 'tactic', ruckSpeed: v }),
              'Schnell: Die Abwehr hat nur 60 % der Zeit, sich neu zu ordnen, aber −0,5 im eigenen Ruck. Langsam: +0,5 im Ruck (sicherer), die Abwehr steht komplett und die Uhr läuft länger.')}
            {seg<KickTactic>('Kickspiel', t?.kicking ?? 'balanced', [['territory', 'Raumgewinn'], ['balanced', 'Ausgewogen'], ['possession', 'Ballbesitz']], v => send({ type: 'tactic', kicking: v }),
              'Gilt, wenn du das Spiel simulierst oder zuschaust. Raumgewinn: Aus der eigenen Hälfte wird öfter gekickt. Ballbesitz: Das Team spielt lieber Phasen. In der gegnerischen Hälfte kickt jedes Team nur in freien Raum.')}
            {seg<RiskTactic>('Risiko', t?.risk ?? 'normal', [['safe', 'Sicher'], ['normal', 'Normal'], ['bold', 'Mutig']], v => send({ type: 'tactic', risk: v }),
              'Mutig: mehr Offloads, öfter Kicks in den freien Raum und nahe am Malfeld eher die Lineout statt der drei Punkte. Sicher: wenige Offloads, Straftritte gehen aufs Tor.')}
          </div>
          <div className="subs">
            <h3>Auswechslungen <span className="muted">({done.length + pend.length} von {MAX_SUBS})</span></h3>
            <p className="muted">{slot ? 'Jetzt den Bankspieler wählen, der hereinkommt, oder einen zweiten Spieler auf dem Feld für einen Positionstausch.' : 'Wähle den Spieler, der heraus soll oder die Position tauschen soll.'} Frische und bisherige Note helfen bei der Wahl: Je frischer ein Spieler, desto besser seine Leistung.</p>
            <div className="sub-cols">
              <ul className="sub-list">
                {field.map(p => {
                  const pl = pend.find(x => x.slot === p.id);
                  return (
                    <li key={p.id}>
                      <button className={`sub-row${slot === p.id ? ' on' : ''}`} disabled={!!p.off || (!pl && left <= 0 && !slot)} onClick={() => { if (slot && slot !== p.id) { send({ type: 'swap', a: slot, b: p.id }); setSlot(null); } else setSlot(slot === p.id ? null : p.id); }}>
                        <span className="sub-name"><b>{p.shirt ?? p.n}</b> {p.name} <span className="muted">{p.pos}</span>{p.off ? ' · Karte' : ''}<small className="lu-mini">{mini(p)}</small></span>
                        <span className="sub-stat"><small>Frische</small><FreshChip fr={p.fr} /></span>
                        <span className="sub-stat"><small>Note</small><RatingBadge ps={s.stats?.players?.[p.id]} n={p.shirt ?? p.n} /></span>
                      </button>
                      {(s.pendingSwaps ?? []).filter(x => x.a === p.id).map(x => <span key={x.b} className="pend">⇄ {field.find(q => q.id === x.b)?.name} <button className="x" onClick={() => send({ type: 'swap', a: p.id, b: x.b, cancel: true })}>×</button></span>)}
                      {pl && <span className="pend">→ {bench.find(b => b.id === pl.bench)?.name} <button className="x" onClick={() => send({ type: 'sub', slot: p.id, bench: pl.bench, cancel: true })}>×</button></span>}
                    </li>
                  );
                })}
              </ul>
              <ul className="sub-list">
                {bench.map(b => (
                  <li key={b.id}>
                    <button className={`sub-row${peek === b.id && !slot ? ' on' : ''}`} disabled={b.used || b.out || pend.some(x => x.bench === b.id)} title={slot ? 'Einwechseln' : 'Erst den Spieler auf dem Feld wählen, der heraus soll'} onMouseEnter={() => setPeek(b.id)} onFocus={() => setPeek(b.id)} onMouseLeave={() => { if (slot) setPeek(null); }} onClick={() => { if (slot) { send({ type: 'sub', slot, bench: b.id }); setSlot(null); setPeek(null); } else setPeek(peek === b.id ? null : b.id); }}>
                      <span className="sub-name"><b>{b.shirt ?? b.n}</b> {b.name} <span className="muted">{b.pos}{b.used ? ' · eingewechselt' : b.out ? ' · ausgewechselt' : ''}</span><small className="lu-mini">{mini(b)}</small></span>
                      <span className="sub-stat"><small>Frische</small><FreshChip fr={b.fr} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <h3>Werte</h3>
            <SubCompare a={field.find(p => p.id === slot) ?? null} b={bench.find(x => x.id === peek) ?? null} />
            {done.length > 0 && <>
              <h3>Bisherige Wechsel</h3>
              <ul className="ticker">{done.map((x, i) => <li key={i} className="h"><span className="min">{x.omin ?? Math.floor(x.min * OFFICIAL_MINUTES / (s.clock?.minutes || OFFICIAL_MINUTES))}'</span><span className="tx">{x.inName} für {x.outName}</span></li>)}</ul>
            </>}
            <p className="muted">{teamName(s, 'h')}: Ausgewechselte Spieler dürfen nicht zurück. Spieler mit Karte können nicht ersetzt werden.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
