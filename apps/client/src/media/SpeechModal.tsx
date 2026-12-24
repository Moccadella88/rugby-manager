import { useState } from 'react';
import { TONE_LABEL, fillQuote, type SpeechContext, type SpeechLine, type SpeechResult, type SpeechTag } from '@rugby/shared';

const TAG_TEXT: Partial<Record<SpeechTag, string>> = {
  fav: 'Ihr seid Favorit', under: 'Ihr seid Außenseiter', even: 'Ausgeglichenes Duell', big: 'Wichtiges Spiel', home: 'Heimspiel', away: 'Auswärtsspiel',
  top: 'Oben in der Tabelle', bottom: 'Unten in der Tabelle', lowMorale: 'Stimmung im Keller', highMorale: 'Stimmung bestens',
  winBig: 'Klarer Sieg', draw: 'Unentschieden', lossBig: 'Deutliche Niederlage', upsetWin: 'Überraschungssieg', upsetLoss: 'Überraschende Niederlage',
};

/** Ansprache vor oder nach dem Spiel: Lage ansehen, einen von vier Vorschlägen wählen */
export function SpeechModal({ ctx, options, score, onPick, onClose }: {
  ctx: SpeechContext; options: SpeechLine[]; score?: string; onPick: (l: SpeechLine) => SpeechResult; onClose: () => void;
}) {
  const [res, setRes] = useState<{ l: SpeechLine; r: SpeechResult } | null>(null);
  const t = ctx.tags;
  const sit = [
    ...(t.includes('winStreak') ? [`${ctx.streak} Siege in Folge`] : []), ...(t.includes('loseStreak') ? [`${ctx.streak} Niederlagen in Folge`] : []),
    ...t.filter(x => !(x === 'win' && t.includes('winBig')) && !(x === 'loss' && t.includes('lossBig'))).map(x => (x === 'win' ? 'Knapper Sieg' : x === 'loss' ? 'Knappe Niederlage' : TAG_TEXT[x])).filter(Boolean),
  ];
  return (
    <div className="modal-bg iv-bg" role="dialog" aria-modal="true" aria-label="Ansprache">
      <div className="modal-box iv speech">
        <h2>{ctx.kind === 'pre' ? 'Kabine vor dem Spiel' : 'Kabine nach dem Spiel'}</h2>
        <p className="locker-score">{score && <b>{score}</b>} <span className="muted">gegen {ctx.opp}</span></p>
        <div className="speech-sit">{sit.map(x => <span key={x} className="chip">{x}</span>)}</div>
        {!res && <>
          <p className="muted">Was sagst du der Mannschaft? Je besser die Ansprache zur Lage passt, desto mehr Moral {ctx.kind === 'pre' ? 'für das Spiel' : 'für die kommende Woche'}. Derselbe Ton immer wieder nutzt sich ab.</p>
          <div className="iv-answers">
            {options.map(l => (
              <button key={l.id} className="iv-ans speech-opt" onClick={() => setRes({ l, r: onPick(l) })}>
                <b>{l.label}</b> <small className="chip">{TONE_LABEL[l.tone]}</small><br /><i>„{fillQuote(l.quote, ctx)}“</i>
              </button>
            ))}
          </div>
          <div className="row c"><button className="ghost" onClick={onClose}>Nichts sagen ▸</button></div>
        </>}
        {res && <>
          <p className="iv-a">„{fillQuote(res.l.quote, ctx)}“</p>
          <p className="iv-res">{res.r.text}</p>
          <p>{res.r.morale ? <b className={res.r.morale > 0 ? 'pos' : 'neg'}>Moral {res.r.morale > 0 ? '+' : '−'}{Math.abs(res.r.morale)} für alle {ctx.kind === 'pre' ? 'im Spiel' : 'für eine Woche'}</b> : <span className="muted">Keine Wirkung auf die Moral.</span>}</p>
          <div className="row c"><button className="go-inline" onClick={onClose}>Weiter ▸</button></div>
        </>}
      </div>
    </div>
  );
}
