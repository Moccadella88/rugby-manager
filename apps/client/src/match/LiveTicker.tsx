import { useState } from 'react';
import { FACTOR_LABEL, OFFICIAL_MINUTES, officialMinute, HALFWAY, OWN_TRY, TRY, fmtRating, hasActions, matchRating, ratingBand, ratingFactors, statRows, type MatchState, type PlayerMatchStats, type TeamId, type TickerLine } from '@rugby/shared';

export type TickSpeed = 'slow' | 'normal' | 'fast';
/** Pause zwischen zwei Zügen im Liveticker (ms) */
export const TICK_DELAY: Record<TickSpeed, number> = { slow: 2600, normal: 1300, fast: 350 };
/** text: jeder Spielzug mit Namen und Leistungskommentaren; highlights: nur die großen Szenen */
export type TickView = 'text' | 'highlights';

export const ICON: Record<TickerLine['kind'], string> = {
  try: '🏉', score: '🎯', miss: '✗', card: '🟨', pen: '🚩', big: '⚡', set: '⚙', kick: '↗', sub: '⇄', whistle: '📣', info: '·', play: '›', form: '★',
};

const SPEED_LABEL: Record<TickSpeed, string> = { slow: 'Langsam', normal: 'Normal', fast: 'Schnell' };
/** Tempo als Pfeile: ein Pfeil langsam, zwei normal, drei schnell */
function SpeedIcon({ k }: { k: TickSpeed }) {
  const n = k === 'slow' ? 1 : k === 'normal' ? 2 : 3, w = 8 + n * 7;
  return (
    <svg viewBox={`0 0 ${w} 16`} width={w + 4} height="16" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <path key={i} d={`M${2 + i * 7} 2l7 6-7 6z`} fill="currentColor" />)}
    </svg>
  );
}
/** Tempo-Auswahl mit Pfeilgrafiken (Name als Tooltip und für Screenreader) */
export function SpeedButtons({ speed, onSpeed }: { speed: TickSpeed; onSpeed: (v: TickSpeed) => void }) {
  return (
    <div className="seg speed" role="group" aria-label="Tempo">
      {(['slow', 'normal', 'fast'] as TickSpeed[]).map(k =>
        <button key={k} className={speed === k ? 'on' : ''} aria-pressed={speed === k} aria-label={SPEED_LABEL[k]} title={SPEED_LABEL[k]} onClick={() => onSpeed(k)}><SpeedIcon k={k} /></button>)}
    </div>
  );
}

/**
 * Liveticker im Textmodus: Das Spiel läuft mit dem Autopiloten, Szene für Szene kommentiert.
 * Taktik und Wechsel gehen jederzeit, du kannst pausieren, das Tempo ändern oder selbst übernehmen.
 */
export function LiveTicker({ s, lines, speed, paused, view, onView, onSpeed, onPause, onTactics, onTakeOver, onEnd, onGraphic, replays = 0, onReplay }: {
  s: MatchState; lines: TickerLine[]; speed: TickSpeed; paused: boolean; view: TickView; onView: (v: TickView) => void;
  onSpeed: (v: TickSpeed) => void; onPause: () => void; onTactics: () => void; onTakeOver: () => void; onEnd: () => void; /** Zur grafischen Ansicht wechseln (Autopilot läuft weiter) */ onGraphic?: () => void;
  /** Anzahl der Versuche mit 3D-Wiederholung */ replays?: number; onReplay?: () => void;
}) {
  // Aufklappbare Abschnitte: Es ist immer genau einer offen, die anderen klappen automatisch ein
  const [open, setOpen] = useState<SectionId>('feed');
  const shown = view === 'text' ? lines : lines.filter(l => l.kind !== 'play');
  const c = s.clock, min = c ? Math.min(OFFICIAL_MINUTES, officialMinute(c)) : 0;
  const held = s.players.find(p => p.id === s.ball.held);
  const bx = held ? held.x : s.ball.x;
  // Ballposition auf dem Streifen: links Rot-Mallinie, rechts Weiß-Mallinie (Engine-Koordinaten, ohne Seitenwechsel)
  const pos = Math.max(0, Math.min(100, ((bx - OWN_TRY) / (TRY - OWN_TRY)) * 100));
  const rows = s.stats ? statRows(s.stats) : [];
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
        {/* Immer sichtbar: die häufigsten Eingriffe, ohne erst die Spielsteuerung aufzuklappen */}
        {!over && (
          <div className="lt-quick">
            <button className="go-inline" onClick={onPause}>{paused ? '▶ Weiter' : '❚❚ Pause'}</button>
            <SpeedButtons speed={speed} onSpeed={onSpeed} />
            <button className="ghost sm" onClick={onTakeOver} title="Du übernimmst ab der nächsten Szene die Befehle">Selbst spielen</button>
          </div>
        )}
        <div className="lt-acc">
          <Section id="ctrl" title="Spielsteuerung" open={open} onOpen={setOpen}>
            <div className="lt-strip" aria-label={`Ball bei ${Math.round(bx - OWN_TRY)} m`}>
              <span className="lt-line" style={{ left: `${((HALFWAY - OWN_TRY) / (TRY - OWN_TRY)) * 100}%` }} />
              <span className={`lt-ball ${held?.team ?? ''}`} style={{ left: `${pos}%` }} />
              <small className="l">Mallinie Rot</small><small className="r">Mallinie Weiß</small>
            </div>
            <div className="lt-ctrl">
              <div className="seg" role="group" aria-label="Ansicht">
                {([['text', 'Text'], ['highlights', 'Highlights']] as [TickView, string][]).map(([k, l]) =>
                  <button key={k} className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => onView(k)}>{l}</button>)}
              </div>
              {!over && onGraphic && <button className="ghost" onClick={onGraphic}>Grafik ansehen</button>}
              {replays > 0 && onReplay && <button className="ghost" onClick={onReplay}>🎥 Try in 3D{replays > 1 ? ` (${replays})` : ''}</button>}
              {!over && <button className="ghost" onClick={onTactics}>Taktik & Wechsel</button>}
              <button className="ghost" onClick={onEnd}>{over ? 'Statistik ▸' : 'Zum Abpfiff simulieren'}</button>
            </div>
          </Section>
          <Section id="feed" title="Livekommentar" open={open} onOpen={setOpen}>
            <ol className="lt-feed" aria-live="polite">
              {shown.length === 0 && <li className="info"><span className="min" /><span className="tx">Gleich geht es los …</span></li>}
              {[...shown].reverse().map((l, i) => (
                <li key={shown.length - i} className={`${l.kind}${l.team ? ' ' + l.team : ''}`}>
                  <span className="min">{l.min}'</span>
                  <span className="ic" aria-hidden="true">{ICON[l.kind]}</span>
                  <span className="tx">{l.text}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Section id="lineup" title="Aufstellung & Noten" open={open} onOpen={setOpen}>
            <Lineup s={s} />
          </Section>
          <Section id="stats" title="Statistik" open={open} onOpen={setOpen}>
            <div className="lt-stats">
              {rows.map(r => (
                <div key={r.label} className="lt-st">
                  <span>{r.h}{r.unit === '%' ? '%' : r.unit === 'm' ? ' m' : ''}</span><small>{r.label}</small><span>{r.g}{r.unit === '%' ? '%' : r.unit === 'm' ? ' m' : ''}</span>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

/** Note als farbiges Kästchen (– solange der Spieler noch nichts gemacht hat) */
export function RatingBadge({ ps, n }: { ps?: PlayerMatchStats; n: number }) {
  if (!hasActions(ps)) return <span className="rt-badge none" title="Noch keine Aktion">–</span>;
  const r = matchRating(ps, n);
  return <span className={`rt-badge ${ratingBand(r)}`} title={`Note ${fmtRating(r)} von 10`}>{fmtRating(r)}</span>;
}

/** Aufstellung beider Teams mit Note neben jedem Namen; Antippen zeigt, woraus sich die Note ergibt */
function Lineup({ s }: { s: MatchState }) {
  const [open, setOpen] = useState<string | null>(null);
  const ps = s.stats?.players ?? {};
  const team = (t: TeamId) => {
    const on = s.players.filter(p => p.team === t).sort((a, b) => a.n - b.n);
    const out = (s.bench?.[t] ?? []).filter(b => b.out);
    const row = (id: string, n: number, name: string, extra?: string) => {
      const st = ps[id], f = open === id && st ? ratingFactors(st, n).slice(0, 6) : [];
      return (
        <li key={id} className={open === id ? 'open' : ''}>
          <button className="lt-pl" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
            <span className="no">{n}</span><span className="nm">{name}{extra ? <small> {extra}</small> : null}</span><RatingBadge ps={st} n={n} />
          </button>
          {open === id && <div className="lt-why">{f.length ? f.map(x => (
            <span key={x.key} className={x.pts >= 0 ? 'up' : 'down'}>{FACTOR_LABEL[x.key] ?? x.key} {x.key === 'metres' ? `${x.value} m` : x.value} ({x.pts >= 0 ? '+' : '−'}{String(Math.abs(x.pts)).replace('.', ',')})</span>
          )) : <span>Noch keine bewertete Aktion.</span>}</div>}
        </li>
      );
    };
    return (
      <div className={`lt-team ${t}`}>
        <h4>{s.teamNames[t]}</h4>
        <ol>
          {on.map(p => row(p.id, p.n, p.name, p.off ? (p.off > 50 ? '🟥' : '🟨') : undefined))}
          {out.map(b => row(b.id, b.n, b.name, '⇄ raus'))}
        </ol>
      </div>
    );
  };
  return <div className="lt-lineup">{team('h')}{team('g')}</div>;
}

type SectionId = 'ctrl' | 'feed' | 'lineup' | 'stats';
/** Aufklappbarer Abschnitt; Antippen der Kopfzeile öffnet ihn und klappt die anderen ein */
function Section({ id, title, open, onOpen, children }: { id: SectionId; title: string; open: SectionId; onOpen: (v: SectionId) => void; children: React.ReactNode }) {
  const on = open === id;
  return (
    <section className={`lt-sec${on ? ' open' : ''}`}>
      <button className="lt-sechead" aria-expanded={on} onClick={() => onOpen(id)}>
        <span className="chev" aria-hidden="true">{on ? '▾' : '▸'}</span>{title}
      </button>
      {on && <div className="lt-secbody">{children}</div>}
    </section>
  );
}
