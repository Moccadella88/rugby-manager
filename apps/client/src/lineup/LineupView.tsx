import { useState, type JSX } from 'react';
import { ampelStyle } from '../ui/ampel';
import { TraitChips, TraitList } from '../ui/TraitChips';
import {
  BENCH, LEADER_CROWD, moraleLabel, MATCH_MINUTES, RATING_KEYS, STARTERS, STAT_LABELS, ratingOf, formLabel, overall, handText, footText, handOf, footOf, jumpBonus, kickRange, naturalPos, outOfPosition, packWeight, passRange, slotLabel, swapInLineup,
  type Club, type Lineup, type PlayerStats, type RatingKey, type Squad, type SquadPlayer,
} from '@rugby/shared';


/** Balken für einen Wert 1–100 */
const ratingBar = (p: PlayerStats, k: RatingKey, bar: (label: string, v: number, max: number, txt?: string) => JSX.Element) => {
  const r = ratingOf(p, k);
  return bar(STAT_LABELS[k], r, 100, String(r));
};

type SectionId = 'start' | 'bench' | 'res';
/** Einklappbare Bereiche: Startformation, Bank (Spieltagskader) und Tribüne (nicht im Kader) */
const SECTIONS: { id: SectionId; title: string; from: number; to: number }[] = [
  { id: 'start', title: 'Aufstellung', from: 0, to: STARTERS },
  { id: 'bench', title: `Bank (${BENCH})`, from: STARTERS, to: STARTERS + BENCH },
  { id: 'res', title: 'Tribüne', from: 0, to: 0 },
];

/** Gesamtspielstärke als Ampel (etwa 40 schwach bis 70 Spitze) */
export function OvrChip({ v }: { v: number }) {
  return <span className="ovr" style={ampelStyle(Math.max(1, Math.min(100, (v - 40) * 3.3)))} title={`Gesamtspielstärke: ${v} von 100 (Durchschnitt aller Werte mit Trainingsstand)`}><small>Stärke</small> {v}</span>;
}

/** Balkenbreite in Prozent, optional mit Untergrenze (Größe, Gewicht) */
const pct = (v: number, r: { min?: number; max: number }) => Math.max(4, Math.min(100, ((v - (r.min ?? 0)) / (r.max - (r.min ?? 0))) * 100));

/** Form als Ampel: Rot (schlecht) über Gelb (50) bis Grün (gut), stufenlos */
export function FormChip({ form }: { form: number }) {
  return <span className="form" style={ampelStyle(form)} title={`Aktuelle Form: ${form} von 100`}>{form} · {formLabel(form)}</span>;
}

interface Props {
  squad: Squad;
  opponent: Squad;
  /** Art des Spiels für die Überschrift */
  context?: string;
  /** Wirkung besonderer Ereignisse je Spieler (Moral, Konzentration) */
  mods?: Record<string, { morale: number; focus: number }>;
  lineup: Lineup;
  onChange: (l: Lineup) => void;
  /** Beste Aufstellung nach Stärke, Frische, Form oder Moral */
  onReset: (by?: BestBy) => void;
  /** Nur an Spieltagen: Anstoß des eigenen Ligaspiels */
  onStart?: () => void;
  /** Spiel im Liveticker verfolgen (Autopilot mit Kommentar) */
  onTicker?: () => void;
  /** Liveticker in der grafischen Ansicht */
  onWatch?: () => void;
  /** Spieldauer in Minuten */
  minutes: number;
  onMinutes: (m: number) => void;
  /** Trainingsstand: Frische und Verletzungen */
  club?: Club;
  error?: string | null;
  onTraining?: () => void;
  /** Spielerdetails öffnen (Reiter: Übersicht oder Vertrag) */
  onPlayer?: (id: string, tab?: 'overview' | 'contract') => void;
  /** Finanzbereich öffnen */
  onFinance?: () => void;
}

export type BestBy = 'strength' | 'fresh' | 'form' | 'morale';
const BEST: [BestBy, string, string][] = [
  ['strength', 'Stärke', 'Je Position der stärkste fitte Spieler, dazu eine ausgewogene Bank'],
  ['fresh', 'Frische', 'Je Position der frischeste fitte Spieler (bei gleicher Frische der stärkere)'],
  ['form', 'Form', 'Je Position der Spieler in der besten Form (bei gleicher Form der stärkere)'],
  ['morale', 'Moral', 'Je Position der Spieler mit der besten Moral (bei gleicher Moral der stärkere)'],
];

/** Moral als kleines Gesicht */
function MoodChip({ club, id }: { club?: Club; id: string }) {
  const d = club?.dev[id];
  if (!d) return null;
  const m = moraleLabel(d.morale ?? 60);
  return <span className={`mood ${m.cls}${d.wants ? ' wants' : ''}`} title={`Moral: ${m.text} (${Math.round(d.morale ?? 60)})${d.wants ? ', will wechseln' : ''}`}>{m.icon}</span>;
}

/** Frische und Verletzung als kleiner Hinweis in der Zeile */
function FitChip({ club, id }: { club?: Club; id: string }) {
  const d = club?.dev[id];
  if (!d) return null;
  if (d.injury) return <span className="fit hurt" title={`${d.injury.what}, noch ${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'}`}>verletzt</span>;
  const f = Math.round(d.fresh);
  return <span className={`fit${f < 70 ? ' low' : ''}`} title={f < 70 ? 'Unter 70 % Frische: schwächer und höheres Verletzungsrisiko' : 'Frische'}>{f} %</span>;
}

/** Wirkung eines besonderen Ereignisses (Moral, Konzentration) */
function ModChip({ m }: { m?: { morale: number; focus: number } }) {
  if (!m || (!m.morale && !m.focus)) return null;
  const txt = [m.morale ? `Moral ${m.morale > 0 ? '+' : '−'}${Math.abs(m.morale)}` : '', m.focus ? `Konz. −${Math.abs(m.focus)}` : ''].filter(Boolean).join(' · ');
  return <span className={`fit${m.morale < 0 || m.focus < 0 ? ' low' : ''}`} title="Besonderes Ereignis: wirkt im Spiel auf die Werte">{txt}</span>;
}

/** Spielmenü vor dem Anstoß: Aufstellung festlegen, zwei Spieler vergleichen und tauschen. */
export function LineupView({ squad, opponent, context = 'Freundschaftsspiel', mods, lineup, onChange, onReset, onStart, onTicker, onWatch, minutes, onMinutes, club, error, onTraining, onPlayer, onFinance }: Props) {
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<SectionId, boolean>>({ start: true, bench: true, res: false });
  /** Tauschmodus: der nächste angeklickte Spieler wird sofort mit diesem getauscht */
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const byId = new Map(squad.players.map(p => [p.id, p]));
  const slotOf = (id: string) => lineup.indexOf(id);

  const toggle = (id: string) => {
    if (swapFrom) {
      if (id !== swapFrom) onChange(swapInLineup(lineup, swapFrom, id));
      setSwapFrom(null);
      setSel([]);
      return;
    }
    setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-2)));
  };

  const swap = () => {
    if (sel.length !== 2) return;
    onChange(swapInLineup(lineup, sel[0], sel[1]));
    setSel([]);
  };

  const inSquad = new Set(lineup);
  const reserves = squad.players.filter(p => !inSquad.has(p.id));
  const payroll = squad.players.reduce((a, p) => a + (p.salary ?? 0), 0);
  const offCount = lineup.slice(0, STARTERS).filter((id, i) => outOfPosition(byId.get(id)!, i)).length;
  const avgForm = lineup.slice(0, STARTERS).reduce((a, id) => a + byId.get(id)!.form, 0) / STARTERS;
  const chosen = sel.map(id => byId.get(id)!);
  const pack = lineup.slice(0, 8).map((id, i) => ({ ...byId.get(id)!, n: i + 1 }));
  const kg = packWeight(pack);
  const leaders = lineup.slice(0, STARTERS).filter(id => byId.get(id)?.traits?.includes('leader')).length;
  const jumper = [3, 4, 5, 7].map(i => byId.get(lineup[i])!).reduce((a, b) => (b.fng + jumpBonus(b) > a.fng + jumpBonus(a) ? b : a));

  /** Gesamtspielstärke mit Trainingsstand (Durchschnitt aller Werte, 1–100) */
  const strength = (p: SquadPlayer) => {
    const r = club?.rt[p.id];
    return r ? Math.round(RATING_KEYS.reduce((a, k) => a + r[k], 0) / RATING_KEYS.length) : overall(p);
  };

  /** Eine Spielerzeile; i = Kaderplatz (−1: Tribüne) */
  const row = (id: string, i: number) => {
    const p = byId.get(id)!, res = i < 0, off = !res && outOfPosition(p, i), on = sel.includes(id);
    return (
      <li key={id} className="lu-li">
        <button className={`lu-row${on ? ' sel' : ''}${swapFrom && swapFrom !== id ? ' swap-target' : ''}`} aria-pressed={on} onClick={() => toggle(id)}>
          <span className={`num h${res || i >= STARTERS ? ' bench' : ''}${res ? ' res' : ''}`}>{res ? '–' : i + 1}</span>
          <span className="lu-name">
            <strong>{p.name}</strong>
            <small>
              {res ? naturalPos(p) : slotLabel(i)}
              {off && <em className="warn"> · Stammposition {naturalPos(p)}</em>}
              {!res && i >= STARTERS && <> · {naturalPos(p)}</>}
              {p.age ? <> · {p.age} J.</> : null}
            </small>
            <TraitChips traits={p.traits} small />
          </span>
          <span className="lu-mini" aria-hidden="true">{p.ht} cm · {p.wt} kg · Tempo {ratingOf(p, 'spd')} · Kraft {ratingOf(p, 'str')} · Tackle {ratingOf(p, 'tck')} · Pass {ratingOf(p, 'pas')} · <span title={`${handText(p)}, ${footText(p)}`}>✋{handOf(p) === 'B' ? 'R+L' : handOf(p)} 🦶{footOf(p) === 'B' ? 'R+L' : footOf(p)}</span></span>
          <ModChip m={mods?.[id]} />
          <FitChip club={club} id={id} />
          <MoodChip club={club} id={id} />
          <span className="lu-rate">
            <OvrChip v={strength(p)} />
            <FormChip form={p.form} />
          </span>
        </button>
        {on && sel.length === 1 && !swapFrom && <button className="lu-swap" onClick={() => setSwapFrom(id)}>{res ? 'Einwechseln' : 'Tauschen'}</button>}
        {swapFrom === id && <button className="lu-swap ghost" onClick={() => { setSwapFrom(null); }}>Abbrechen</button>}
        {on && sel.length === 1 && <PlayerDetails p={p} ovr={strength(p)} />}
        {on && sel.length === 1 && onPlayer && <div className="lu-links"><button className="ghost sm" onClick={() => onPlayer(id)}>Spielerdetails ▸</button><button className="ghost sm" onClick={() => onPlayer(id, 'contract')}>Vertrag ▸</button></div>}
      </li>
    );
  };

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Aufstellung</h1><p>{onStart ? <>{context} · {squad.name} gegen {opponent.name}</> : squad.name} · Kader {squad.players.length} Spieler</p></div>
        <div className="btns lu-top">
          {onStart && <label className="lu-min" title="Jedes Spiel hat realistisch viele Phasen (offizielle 80 Minuten). Die Spieldauer bestimmt, wie lange es ungefähr dauert: kurze Spiele laufen mit schnelleren Animationen.">Spieldauer
            <select value={minutes} onChange={e => onMinutes(Number(e.target.value))}>
              {MATCH_MINUTES.map(m => <option key={m} value={m}>{m} Minuten</option>)}
            </select>
          </label>}
          {onTraining && <button className="ghost" onClick={onTraining}>Training</button>}
          <span className="lu-best" role="group" aria-label="Beste Aufstellung nach">
            <small>Beste Aufstellung nach</small>
            {BEST.map(([k, l, t]) => <button key={k} className="ghost sm" title={t} onClick={() => { onReset(k); setSel([]); setSwapFrom(null); }}>{l}</button>)}
          </span>
          {onTicker && <button className="ghost" onClick={onTicker} title="Das Spiel läuft mit dem Autopiloten, jede Szene wird kommentiert. Taktik und Wechsel gehen jederzeit.">Liveticker</button>}
          {onWatch && <button className="ghost" onClick={onWatch} title="Der Autopilot spielt, du schaust auf dem Spielfeld zu. Selbst spielen geht jederzeit.">Grafik-Ticker</button>}
          {onStart ? <button className="go" onClick={onStart}>Zum Kick-off ▸</button> : <span className="muted lu-noko" title="Kick-off, Liveticker und Grafik-Ticker gibt es nur an Spieltagen.">Kein Spiel heute</span>}
        </div>
      </header>
      <main className="game lu">
        <section>
          {error && <p className="tr-err" role="alert">{error}</p>}
          <p className="muted lu-hint">
            {swapFrom
              ? <><b>Tauschen:</b> Klicke den Spieler an, der mit {byId.get(swapFrom)!.name} die Position tauschen soll.</>
              : 'Klicke einen Spieler an und wähle „Tauschen“, oder wähle zwei Spieler zum Vergleichen. Getauscht werden kann jede Position, auch mit der Bench.'}
          </p>
          <div className="lu-sum">
            <span>Form der Startformation: <b>{Math.round(avgForm)}</b></span>
            <span>Scrum-Packung: <b>{kg} kg</b></span>
            <span>Lineout-Springer: <b>{jumper.name} ({jumper.ht} cm)</b></span>
            <span title="Summe aller Jahresgehälter des Kaders">Gehälter: <b>{(payroll / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. € pro Jahr</b>{onFinance && <> · <button className="linkish" onClick={onFinance}>Finanzen ▸</button></>}</span>
            <span>{offCount ? `${offCount} Spieler außerhalb der Stammposition` : 'Alle Starter auf ihrer Stammposition'}</span>
            <span className={leaders >= LEADER_CROWD ? 'warn' : ''} title="1 bis 2 Führungsspieler in der Startformation: +0,25 Moral. Ab 3 gibt es Reibereien: −0,25.">Führungsspieler: <b>{leaders}</b>{leaders === 0 ? ' (kein Bonus)' : leaders >= LEADER_CROWD ? ' · zu viele, Reibereien (−0,25 Moral)' : ' · +0,25 Moral'}</span>
          </div>
          {SECTIONS.map(sec => {
            const ids = sec.id === 'res' ? reserves.map(p => p.id) : lineup.slice(sec.from, sec.to);
            if (!ids.length) return null;
            const on = open[sec.id], avg = Math.round(ids.reduce((a, id) => a + strength(byId.get(id)!), 0) / ids.length);
            return (
              <div className={`panel lu-group${on ? '' : ' shut'}`} key={sec.id}>
                <button className="lu-sec" aria-expanded={on} onClick={() => setOpen(o => ({ ...o, [sec.id]: !o[sec.id] }))}>
                  <span className="chev" aria-hidden="true">{on ? '▾' : '▸'}</span>
                  <h2>{sec.title}</h2>
                  <small>{ids.length} Spieler · Ø Stärke {avg}</small>
                </button>
                {on && (sec.id === 'start'
                  ? <><h3 className="lu-sub">Forwards</h3><ul className="lu-list">{lineup.slice(0, 8).map((id, k) => row(id, k))}</ul>
                      <h3 className="lu-sub">Backs</h3><ul className="lu-list">{lineup.slice(8, STARTERS).map((id, k) => row(id, 8 + k))}</ul></>
                  : <ul className="lu-list">{ids.map((id, k) => row(id, sec.id === 'res' ? -1 : sec.from + k))}</ul>)}
              </div>
            );
          })}
        </section>
        <aside>
          {chosen.length === 2
            ? <Compare a={chosen[0]} b={chosen[1]} slotA={slotOf(chosen[0].id)} slotB={slotOf(chosen[1].id)} onSwap={swap} onClear={() => setSel([])} />
            : <div className="panel"><h2>Vergleich</h2><p className="muted">{chosen.length === 1 ? `Die Werte von ${chosen[0].name} stehen direkt unter dem Namen. Wähle einen zweiten Spieler für den Vergleich.` : 'Klicke einen Spieler an, um seine Werte direkt unter dem Namen aufzuklappen. Mit einem zweiten Spieler erscheint hier der Vergleich.'}</p></div>}
          <div className="panel how">
            <h2>Form</h2>
            <p className="muted">Alle Werte stehen auf einer Skala von 1 bis 100. Die Form (1 bis 100) zeigt, wie gut ein Spieler gerade drauf ist, 50 ist normal. Sie wird hier angezeigt und hilft bei der Auswahl, ins Würfeln geht sie noch nicht ein.</p>
          </div>
        </aside>
      </main>
    </>
  );
}

/** Aufgeklappte Werte direkt unter dem angeklickten Spieler */
function PlayerDetails({ p, ovr }: { p: SquadPlayer; ovr: number }) {
  const bar = (label: string, v: number, max: number, txt?: string) => (
    <div className="st" key={label}><span>{label}</span><i><em style={{ width: `${(v / max) * 100}%` }} /></i><b>{txt ?? v}</b></div>
  );
  return (
    <div className="lu-detail">
      <p className="lu-form">Stammposition {naturalPos(p)} · <OvrChip v={ovr} /> · Form <FormChip form={p.form} /> · {p.ht} cm · {p.wt} kg{p.salary ? ` · Gehalt ${p.salary.toLocaleString('de-DE')} T€ pro Jahr` : ''} · ✋ {handText(p)} · 🦶 {footText(p)}</p>
      <TraitList traits={p.traits} />
      {RATING_KEYS.map(k => ratingBar(p, k, bar))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
      {bar('Kickweite', kickRange(p), 50, `${kickRange(p)} m`)}
    </div>
  );
}

function Compare({ a, b, slotA, slotB, onSwap, onClear }: { a: SquadPlayer; b: SquadPlayer; slotA: number; slotB: number; onSwap: () => void; onClear: () => void }) {
  const rows: { label: string; va: number; vb: number; max: number; min?: number; unit?: string }[] = [
    { label: 'Form', va: a.form, vb: b.form, max: 100 },
    { label: 'Größe', va: a.ht, vb: b.ht, min: 165, max: 205, unit: ' cm' },
    { label: 'Gewicht', va: a.wt, vb: b.wt, min: 70, max: 130, unit: ' kg' },
    ...RATING_KEYS.map(k => ({ label: STAT_LABELS[k], va: ratingOf(a, k), vb: ratingOf(b, k), max: 100 })),
    { label: 'Passweite', va: passRange(a), vb: passRange(b), max: 40, unit: ' m' },
    { label: 'Kickweite', va: kickRange(a), vb: kickRange(b), max: 50, unit: ' m' },
  ];
  const head = (p: SquadPlayer, slot: number) => (
    <div className="cmp-head">
      <span className={`num h${slot >= STARTERS || slot < 0 ? ' bench' : ''}`}>{slot < 0 ? '–' : slot + 1}</span>
      <strong>{p.name}</strong>
      <small>{slot < 0 ? 'Nicht im Kader' : slotLabel(slot)}</small>
      <small>Stamm: {naturalPos(p)}</small>
      <small>{handText(p)}, {footText(p)}</small>
    </div>
  );
  // Wie sähe es nach dem Tausch aus?
  const after = (p: SquadPlayer, slot: number) =>
    slot < 0 ? `${p.name} → nicht im Spieltagskader` : `${p.name} → Nr. ${slot + 1} ${slotLabel(slot)}${outOfPosition(p, slot) ? ' (nicht Stammposition)' : ''}`;
  return (
    <div className="panel">
      <h2>Vergleich</h2>
      <div className="cmp-heads">{head(a, slotA)}<span className="vs">vs</span>{head(b, slotB)}</div>
      <div className="cmp">
        {rows.map(r => (
          <div className="cmp-row" key={r.label}>
            <b className={r.va > r.vb ? 'best' : ''}>{r.va}{r.unit}</b>
            <i className="l"><em style={{ width: `${pct(r.va, r)}%` }} /></i>
            <span>{r.label}</span>
            <i className="r"><em style={{ width: `${pct(r.vb, r)}%` }} /></i>
            <b className={r.vb > r.va ? 'best' : ''}>{r.vb}{r.unit}</b>
          </div>
        ))}
      </div>
      <p className="muted cmp-after">Nach dem Tausch:<br />{after(a, slotB)}<br />{after(b, slotA)}</p>
      <div className="btns">
        <button className="go" onClick={onSwap}>Spieler tauschen ⇄</button>
        <button className="ghost" onClick={onClear}>Auswahl aufheben</button>
      </div>
    </div>
  );
}
