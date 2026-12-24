import { useState } from 'react';
import type { Interview } from '@rugby/shared';

/** Interview vor oder nach dem Spiel: Der Reporter fragt, der Manager wählt seine Antworten */
export function InterviewModal({ iv, onAnswer, onClose }: { iv: Interview; onAnswer: (picks: number[]) => string[]; onClose: () => void }) {
  const [picks, setPicks] = useState<number[]>([]);
  const [result, setResult] = useState<string[] | null>(null);
  const q = iv.questions[picks.length];
  const pick = (i: number) => {
    const next = [...picks, i];
    setPicks(next);
    if (next.length >= iv.questions.length) setResult(onAnswer(next));
  };
  return (
    <div className="modal-bg iv-bg" role="dialog" aria-modal="true" aria-label="Interview">
      <div className="modal-box iv">
        <h2>{iv.kind === 'pre' ? 'Interview vor dem Spiel' : 'Interview nach dem Spiel'}</h2>
        <span className="mt">🎙 {iv.reporter}</span>
        {iv.questions.slice(0, picks.length).map((qq, k) => (
          <div key={k} className="iv-done"><p className="iv-q">{qq.ask}</p><p className="iv-a">„{qq.answers[picks[k]].text}“</p></div>
        ))}
        {!result && q && <>
          <p className="iv-q">{q.ask}</p>
          <div className="iv-answers">{q.answers.map((a, i) => <button key={i} className="iv-ans" onClick={() => pick(i)}>{a.text}</button>)}</div>
          <span className="mt">Frage {picks.length + 1} von {iv.questions.length}. Deine Antworten erscheinen im Pressespiegel und wirken auf Popularität, Medienklima, deine Bekanntheit und die Stimmung im Team.</span>
        </>}
        {result && <>
          <p className="iv-res">{result.length ? result.join(' · ') : 'Keine besondere Wirkung.'}</p>
          <div className="row c"><button className="go-inline" onClick={onClose}>Weiter ▸</button></div>
        </>}
      </div>
    </div>
  );
}
