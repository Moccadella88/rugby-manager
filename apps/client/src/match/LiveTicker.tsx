import { HALFWAY, OWN_TRY, TRY, statRows, type MatchState, type TickerLine } from '@rugby/shared';

export type TickSpeed = 'slow' | 'normal' | 'fast';
/** Pause zwischen zwei Zügen im Liveticker (ms) */
export const TICK_DELAY: Record<TickSpeed, number> = { slow: 2600, normal: 1300, fast: 350 };

const ICON: Record<TickerLine['kind'], string> = {
  try: '🏉', score: '🎯', miss: '✗', card: '🟨', pen: '🚩', big: '⚡', set: '⚙', kick: '↗', sub: '⇄', whistle: '📣', info: '·',
};

/**
 * Liveticker im Textmodus: Das Spiel läuft mit dem Autopiloten, Szene für Szene kommentiert.
 * Taktik und Wechsel gehen jederzeit, du kannst pausieren, das Tempo ändern oder selbst übernehmen.
 */
export function LiveTicker({ s, lines, speed, paused, onSpeed, onPause, onTactics, onTakeOver, onEnd }: {
  s: MatchState; lines: TickerLine[]; speed: TickSpeed; paused: boolean;
  onSpeed: (v: TickSpeed) => void; onPause: () => void; onTactics: () => void; onTakeOver: () => void; onEnd: () => void;
}) {
  const c = s.clock, min = c ? Math.min(c.minutes, Math.floor(c.ms / 60_000)) : 0;
  const held = s.players.find(p => p.id === s.ball.held);
  const bx = held ? held.x : s.ball.x;
  // Ballposition auf dem Streifen: links Rot-Mallinie, rechts Weiß-Mallinie (Engine-Koordinaten, ohne Seitenwechsel)
  const pos = Math.max(0, Math.min(100, ((bx - OWN_TRY) / (TRY - OWN_TRY)) * 100));
  const rows = s.stats ? statRows(s.stats).filter(r => ['Ballbesitz', 'Territorium', 'Linebreaks', 'Tackles'].some(k => r.label.startsWith(k))) : [];
  const over = !!c?.over;
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Liveticker">
      <div className="modal ticker-live">
        <header className="lt-head">
          <div className="lt-score">
            <span className="tm h">{s.teamNames.h}</span>
            <b>{s.score.h} : {s.score.g}</b>
            <span className="tm g">{s.teamNames.g}</span>
          </div>
          <div className="lt-clock">{over ? 'Abpfiff' : `${min}'`}{c && !over ? <small> · {c.half}. Halbzeit</small> : null}</div>
        </header>
        <div className="lt-strip" aria-label={`Ball bei ${Math.round(bx - OWN_TRY)} m`}>
          <span className="lt-line" style={{ left: `${((HALFWAY - OWN_TRY) / (TRY - OWN_TRY)) * 100}%` }} />
          <span className={`lt-ball ${held?.team ?? ''}`} style={{ left: `${pos}%` }} />
          <small className="l">Mallinie Rot</small><small className="r">Mallinie Weiß</small>
        </div>
        <div className="lt-ctrl">
          {!over && <button className="go-inline" onClick={onPause}>{paused ? '▶ Weiter' : '❚❚ Pause'}</button>}
          {!over && <div className="seg" role="group" aria-label="Tempo">
            {([['slow', 'Langsam'], ['normal', 'Normal'], ['fast', 'Schnell']] as [TickSpeed, string][]).map(([k, l]) =>
              <button key={k} className={speed === k ? 'on' : ''} aria-pressed={speed === k} onClick={() => onSpeed(k)}>{l}</button>)}
          </div>}
          {!over && <button className="ghost" onClick={onTactics}>Taktik & Wechsel</button>}
          {!over && <button className="ghost" onClick={onTakeOver}>Selbst spielen</button>}
          <button className="ghost" onClick={onEnd}>{over ? 'Statistik ▸' : 'Zum Abpfiff simulieren'}</button>
        </div>
        <div className="lt-body">
          <ol className="lt-feed" aria-live="polite">
            {lines.length === 0 && <li className="info"><span className="min" /><span className="tx">Gleich geht es los …</span></li>}
            {[...lines].reverse().map((l, i) => (
              <li key={lines.length - i} className={`${l.kind}${l.team ? ' ' + l.team : ''}`}>
                <span className="min">{l.min}'</span>
                <span className="ic" aria-hidden="true">{ICON[l.kind]}</span>
                <span className="tx">{l.text}</span>
              </li>
            ))}
          </ol>
          {rows.length > 0 && <aside className="lt-stats">
            {rows.map(r => (
              <div key={r.label} className="lt-st">
                <span>{r.h}{r.unit === '%' ? '%' : ''}</span><small>{r.label}</small><span>{r.g}{r.unit === '%' ? '%' : ''}</span>
              </div>
            ))}
          </aside>}
        </div>
      </div>
    </div>
  );
}
