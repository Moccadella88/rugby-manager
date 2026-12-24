import { useState } from 'react';
import { TALKS, halfSituation, matchRating, hasActions, fmtRating, type MatchState, type TalkId } from '@rugby/shared';

const SIT: Record<ReturnType<typeof halfSituation>, string> = {
  leadBig: 'Ihr führt klar.', lead: 'Ihr liegt knapp vorn.', level: 'Es steht unentschieden.', behind: 'Ihr liegt knapp hinten.', behindBig: 'Ihr liegt deutlich zurück.',
};

/** Kabine zur Halbzeit: Halbzeitansprache wählen, Taktik und Wechsel öffnen, dann zurück aufs Feld */
export function Locker({ s, onTactics, onGo }: { s: MatchState; onTactics: () => void; onGo: (talk?: TalkId) => void }) {
  const [talk, setTalk] = useState<TalkId | null>(null);
  const ps = s.stats?.players ?? {};
  const own = s.players.filter(p => p.team === 'h' && hasActions(ps[p.id])).map(p => ({ p, r: matchRating(ps[p.id], p.n) })).sort((a, b) => b.r - a.r);
  const best = own.slice(0, 3), worst = own.slice(-2).reverse().filter(x => !best.includes(x));
  const tired = s.players.filter(p => p.team === 'h' && !p.off && (p.fr ?? 100) < 70).sort((a, b) => (a.fr ?? 100) - (b.fr ?? 100)).slice(0, 4);
  return (
    <div className="modal-bg locker-bg" role="dialog" aria-modal="true" aria-label="Kabine">
      <div className="modal-box locker">
        <h2>Kabine, Halbzeit</h2>
        <p className="locker-score"><b>{s.teamNames.h} {s.score.h} : {s.score.g} {s.teamNames.g}</b> <span className="muted">{SIT[halfSituation(s)]}</span></p>
        <div className="locker-cols">
          <div><h3>Stark bisher</h3><ul>{best.map(x => <li key={x.p.id}>{x.p.shirt ?? x.p.n} {x.p.name} <b>{fmtRating(x.r)}</b></li>)}{!best.length && <li className="muted">noch keine Aktionen</li>}</ul></div>
          <div><h3>Schwach bisher</h3><ul>{worst.map(x => <li key={x.p.id}>{x.p.shirt ?? x.p.n} {x.p.name} <b>{fmtRating(x.r)}</b></li>)}{!worst.length && <li className="muted">niemand</li>}</ul></div>
          <div><h3>Müde (unter 70 %)</h3><ul>{tired.map(p => <li key={p.id}>{p.shirt ?? p.n} {p.name} <b>{Math.round(p.fr ?? 100)} %</b></li>)}{!tired.length && <li className="muted">alle frisch genug</li>}</ul></div>
        </div>
        <h3>Halbzeitansprache</h3>
        <p className="muted">Je besser die Ansprache zum bisherigen Spiel passt, desto mehr Moral für die zweite Halbzeit. Passt sie nicht, sinkt die Stimmung.</p>
        <div className="talks">
          {TALKS.map(t => (
            <button key={t.id} className={`talk${talk === t.id ? ' on' : ''}`} aria-pressed={talk === t.id} onClick={() => setTalk(t.id)}>
              <b>{t.label}</b><small>{t.info}</small>
            </button>
          ))}
        </div>
        <div className="row c">
          <button className="ghost" onClick={onTactics}>Taktik, Wechsel & Positionstausch</button>
          <button className="go-inline" onClick={() => onGo(talk ?? undefined)}>{talk ? 'Ansprache halten, zur 2. Halbzeit ▸' : 'Ohne Ansprache zur 2. Halbzeit ▸'}</button>
        </div>
      </div>
    </div>
  );
}
