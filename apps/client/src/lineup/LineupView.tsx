import { useState } from 'react';
import {
  BENCH, STARTERS, STAT_LABELS, formLabel, jumpBonus, kickRange, naturalPos, outOfPosition, packWeight, passRange, slotLabel, swapInLineup,
  type Lineup, type Squad, type SquadPlayer,
} from '@rugby/shared';

const ORDER = ['spd', 'str', 'sst', 'tck', 'pas', 'kck', 'bsi', 'fng'] as const;

const GROUPS = [
  { title: 'Forwards', from: 0, to: 8 },
  { title: 'Backs', from: 8, to: STARTERS },
  { title: `Bench (${BENCH})`, from: STARTERS, to: STARTERS + BENCH },
];

/** Balkenbreite in Prozent, optional mit Untergrenze (Größe, Gewicht) */
const pct = (v: number, r: { min?: number; max: number }) => Math.max(4, Math.min(100, ((v - (r.min ?? 0)) / (r.max - (r.min ?? 0))) * 100));

const formTone = (f: number) => (f >= 7 ? 'up' : f <= 4 ? 'down' : 'mid');

function FormChip({ form }: { form: number }) {
  return <span className={`form ${formTone(form)}`} title={`Aktuelle Form: ${form} von 10`}>{form} · {formLabel(form)}</span>;
}

interface Props {
  squad: Squad;
  opponent: Squad;
  lineup: Lineup;
  onChange: (l: Lineup) => void;
  onReset: () => void;
  onStart: () => void;
}

/** Spielmenü vor dem Anstoß: Aufstellung festlegen, zwei Spieler vergleichen und tauschen. */
export function LineupView({ squad, opponent, lineup, onChange, onReset, onStart }: Props) {
  const [sel, setSel] = useState<string[]>([]);
  const byId = new Map(squad.players.map(p => [p.id, p]));
  const slotOf = (id: string) => lineup.indexOf(id);

  const toggle = (id: string) =>
    setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-2)));

  const swap = () => {
    if (sel.length !== 2) return;
    onChange(swapInLineup(lineup, sel[0], sel[1]));
    setSel([]);
  };

  const offCount = lineup.slice(0, STARTERS).filter((id, i) => outOfPosition(byId.get(id)!, i)).length;
  const avgForm = lineup.slice(0, STARTERS).reduce((a, id) => a + byId.get(id)!.form, 0) / STARTERS;
  const chosen = sel.map(id => byId.get(id)!);
  const pack = lineup.slice(0, 8).map((id, i) => ({ ...byId.get(id)!, n: i + 1 }));
  const kg = packWeight(pack);
  const jumper = [3, 4, 5, 7].map(i => byId.get(lineup[i])!).reduce((a, b) => (b.fng + jumpBonus(b) > a.fng + jumpBonus(a) ? b : a));

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Aufstellung</h1><p>Freundschaftsspiel · {squad.name} gegen {opponent.name}</p></div>
        <div className="btns lu-top">
          <button className="ghost" onClick={() => { onReset(); setSel([]); }}>Standard-Aufstellung</button>
          <button className="go" onClick={onStart}>Zum Kick-off ▸</button>
        </div>
      </header>
      <main className="game lu">
        <section>
          <p className="muted lu-hint">
            Wähle zwei Spieler aus, um sie zu vergleichen und zu tauschen. Getauscht werden kann jede Position, auch mit der Bench.
          </p>
          <div className="lu-sum">
            <span>Form der Startformation: <b>{avgForm.toFixed(1)}</b></span>
            <span>Scrum-Packung: <b>{kg} kg</b></span>
            <span>Lineout-Springer: <b>{jumper.name} ({jumper.ht} cm)</b></span>
            <span>{offCount ? `${offCount} Spieler außerhalb der Stammposition` : 'Alle Starter auf ihrer Stammposition'}</span>
          </div>
          {GROUPS.map(g => (
            <div className="panel lu-group" key={g.title}>
              <h2>{g.title}</h2>
              <ul className="lu-list">
                {lineup.slice(g.from, g.to).map((id, k) => {
                  const i = g.from + k, p = byId.get(id)!, off = outOfPosition(p, i), on = sel.includes(id);
                  return (
                    <li key={id}>
                      <button className={`lu-row${on ? ' sel' : ''}`} aria-pressed={on} onClick={() => toggle(id)}>
                        <span className={`num h${i >= STARTERS ? ' bench' : ''}`}>{i + 1}</span>
                        <span className="lu-name">
                          <strong>{p.name}</strong>
                          <small>
                            {slotLabel(i)}
                            {off && <em className="warn"> · Stammposition {naturalPos(p)}</em>}
                            {i >= STARTERS && <> · {naturalPos(p)}</>}
                          </small>
                        </span>
                        <span className="lu-mini" aria-hidden="true">{p.ht} cm · {p.wt} kg · {p.spd} m · K{p.str} · T{p.tck} · P{p.pas}</span>
                        <FormChip form={p.form} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
        <aside>
          {chosen.length === 2
            ? <Compare a={chosen[0]} b={chosen[1]} slotA={slotOf(chosen[0].id)} slotB={slotOf(chosen[1].id)} onSwap={swap} onClear={() => setSel([])} />
            : chosen.length === 1
              ? <Single p={chosen[0]} slot={slotOf(chosen[0].id)} />
              : <div className="panel"><h2>Vergleich</h2><p className="muted">Klicke zwei Spieler an. Ihre Werte und ihre aktuelle Form erscheinen dann hier nebeneinander.</p></div>}
          <div className="panel how">
            <h2>Form</h2>
            <p className="muted">Die Form (1 bis 10) zeigt, wie gut ein Spieler gerade drauf ist. 5 ist normal. Sie wird hier angezeigt und hilft bei der Auswahl, ins Würfeln geht sie noch nicht ein.</p>
          </div>
        </aside>
      </main>
    </>
  );
}

function Single({ p, slot }: { p: SquadPlayer; slot: number }) {
  const bar = (label: string, v: number, max: number, txt?: string) => (
    <div className="st" key={label}><span>{label}</span><i><em style={{ width: `${(v / max) * 100}%` }} /></i><b>{txt ?? v}</b></div>
  );
  return (
    <div className="panel">
      <div className="ph">
        <span className={`num h${slot >= STARTERS ? ' bench' : ''}`}>{slot + 1}</span>
        <div><strong>{p.name}</strong><small>{slotLabel(slot)} · Stammposition {naturalPos(p)}</small></div>
      </div>
      <p className="lu-form">Aktuelle Form: <FormChip form={p.form} /> · {p.ht} cm · {p.wt} kg</p>
      {ORDER.map(k => (k === 'spd' ? bar(STAT_LABELS.spd, p.spd, 10, `${p.spd} m`) : bar(STAT_LABELS[k], p[k], 3)))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
      {bar('Kickweite', kickRange(p), 50, `${kickRange(p)} m`)}
      <p className="muted">Wähle einen zweiten Spieler für den Vergleich.</p>
    </div>
  );
}

function Compare({ a, b, slotA, slotB, onSwap, onClear }: { a: SquadPlayer; b: SquadPlayer; slotA: number; slotB: number; onSwap: () => void; onClear: () => void }) {
  const rows: { label: string; va: number; vb: number; max: number; min?: number; unit?: string }[] = [
    { label: 'Form', va: a.form, vb: b.form, max: 10 },
    { label: 'Größe', va: a.ht, vb: b.ht, min: 165, max: 205, unit: ' cm' },
    { label: 'Gewicht', va: a.wt, vb: b.wt, min: 70, max: 130, unit: ' kg' },
    ...ORDER.map(k => ({ label: STAT_LABELS[k], va: a[k], vb: b[k], max: k === 'spd' ? 10 : 3, unit: k === 'spd' ? ' m' : '' })),
    { label: 'Passweite', va: passRange(a), vb: passRange(b), max: 40, unit: ' m' },
    { label: 'Kickweite', va: kickRange(a), vb: kickRange(b), max: 50, unit: ' m' },
  ];
  const head = (p: SquadPlayer, slot: number) => (
    <div className="cmp-head">
      <span className={`num h${slot >= STARTERS ? ' bench' : ''}`}>{slot + 1}</span>
      <strong>{p.name}</strong>
      <small>{slotLabel(slot)}</small>
      <small>Stamm: {naturalPos(p)}</small>
    </div>
  );
  // Wie sähe es nach dem Tausch aus?
  const after = (p: SquadPlayer, slot: number) =>
    `${p.name} → Nr. ${slot + 1} ${slotLabel(slot)}${outOfPosition(p, slot) ? ' (nicht Stammposition)' : ''}`;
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
