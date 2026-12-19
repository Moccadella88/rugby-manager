import { useEffect, useState } from 'react';
import type { DuelSide, MatchEvent } from '@rugby/shared';

/** Zahl mit höchstens einer Nachkommastelle, deutsches Komma */
const de = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

export type DuelEvent = Extract<MatchEvent, { type: 'duel' }>;

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ n }: { n: number }) {
  return (
    <div className="die" aria-label={`Würfel ${n}`}>
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[n].includes(i) ? 'on' : ''} />)}
    </div>
  );
}

function Side({ s, team, rolling, spin }: { s: DuelSide; team: 'h' | 'g'; rolling: boolean; spin: number }) {
  return (
    <div className={`side ${team}`}>
      <span>{s.who}</span>
      {s.fixed ? <div className="die tgt">{s.fixed}</div> : <Die n={rolling ? spin : (s.roll ?? 1)} />}
      {/* Alle Boni und Mali zusammengefasst als ein Faktor; die Einzelposten stehen im Tooltip */}
      <small title={s.fixed || rolling ? undefined : `Faktor aus: ${s.stat ?? ''}`}>
        {s.fixed ? 'Mindestwert' : rolling ? 'würfelt …' : `W6 ${s.roll} ${(s.bonus ?? 0) < 0 ? '−' : '+'} Faktor ${de(Math.abs(s.bonus ?? 0))} = ${de(s.total)}`}
      </small>
    </div>
  );
}

/** Würfelduell: Würfel rollen kurz, dann Ergebnis; schließt sich selbst oder per Klick. */
export function DuelOverlay({ duel, onDone }: { duel: DuelEvent; onDone: () => void }) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [rolling, setRolling] = useState(true);
  const [spin, setSpin] = useState<[number, number]>([1, 1]);

  useEffect(() => {
    setRolling(true);
    let n = 0;
    const iv = setInterval(() => {
      setSpin([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      if (++n >= (reduce ? 2 : 10)) { clearInterval(iv); setRolling(false); }
    }, 70);
    return () => clearInterval(iv);
  }, [duel, reduce]);

  useEffect(() => {
    if (rolling) return;
    const t = setTimeout(onDone, reduce ? 2600 : 2000);
    return () => clearTimeout(t);
  }, [rolling, onDone, reduce]);

  return (
    <div className="duel" onClick={() => !rolling && onDone()} role="dialog" aria-live="polite">
      <h3>{duel.title}</h3>
      <div className="sides">
        <Side s={duel.a} team="h" rolling={rolling} spin={spin[0]} />
        <span className="vs">gegen</span>
        <Side s={duel.b} team="g" rolling={rolling} spin={spin[1]} />
      </div>
      <p className={rolling ? '' : duel.win ? 'ok' : 'bad'}>{rolling ? '' : duel.text}</p>
    </div>
  );
}
