import { useState } from 'react';
import {
  RuleError, SLOT_DEF, SPONSOR_SLOTS, acceptSponsor, counterSponsor, popularityOf, requestSponsorOffers, seasonEnd, slotStatus, slotValue, sponsorFactors, sponsorsOf,
  type Club, type Finances, type Season, type SponsorSlot,
} from '@rugby/shared';

const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;
const dmy = (iso: string) => iso.split('-').reverse().join('.');
const fx = (f: number) => `×${f.toFixed(2).replace('.', ',')}`;

/** Sponsoren: Werbeflächen mit laufenden Verträgen, Angebote einholen, annehmen oder nachverhandeln */
export function SponsorsTab({ season, club, fin, onFin }: { season: Season; club: Club; fin: Finances; onFin: (f: Finances) => void }) {
  const sp = sponsorsOf(fin, season), end = seasonEnd(season);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<Record<number, string>>({});
  const run = (fn: () => { fin: Finances; text?: string; ok?: boolean }) => {
    try { const r = fn(); onFin(r.fin); setMsg(r.text ? { ok: r.ok ?? true, text: r.text } : null); }
    catch (e) { if (e instanceof RuleError) setMsg({ ok: false, text: e.message }); else throw e; }
  };
  const statusText = { open: 'frei', expiring: 'läuft zum Saisonende aus', running: 'läuft', renewed: 'verlängert' } as const;
  return (
    <div className="panel sp">
      <h2>Sponsoren</h2>
      <p className="muted">Für freie Werbeflächen und auslaufende Verträge kannst du Angebote einholen (alle {14} Tage je Fläche). Die Höhe hängt an der Popularität des Vereins ({Math.round(popularityOf(club, season))}), am Tabellenplatz und an der Stadiongröße, jede Firma bietet anders. Nachverhandeln geht bis zur verdeckten Grenze der Firma; wer zu hoch pokert, bekommt ein letztes Angebot oder verliert die Firma. Abgerechnet wird am Saisonende, Siegprämien je Ligasieg.</p>
      {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
      {SPONSOR_SLOTS.map(slot => {
        const d = sp.deals[slot], n = sp.next[slot], st = slotStatus(sp, season, slot);
        const offers = sp.offers.filter(o => o.slot === slot && o.expires >= season.date);
        const can = st === 'open' || st === 'expiring';
        const factors = sponsorFactors(season, club, slot);
        return (
          <div key={slot} className={`sp-slot sp-${st}`}>
            <div className="sp-head">
              <div>
                <b>{SLOT_DEF[slot].label}</b> <small className="muted">{statusText[st]}</small>
                <div className="muted sp-info">{SLOT_DEF[slot].info} Marktwert etwa {T(slotValue(season, club, slot))} pro Saison ({factors.map(f => `${f.label} ${fx(f.f)}`).join(', ')}).</div>
              </div>
              {can && <button className="ghost" onClick={() => run(() => ({ fin: requestSponsorOffers(fin, season, club, slot as SponsorSlot), text: '' }))}>Angebote einholen</button>}
            </div>
            {d && <div className="sp-deal">{d.company}: {T(d.amount)} pro Saison{d.winBonus ? ` + ${T(d.winBonus)} je Sieg` : ''}, bis 30.6.{d.until}{d.from === end && d.firstShare < 1 ? ` (diese Saison anteilig ${Math.round(d.firstShare * 100)} %)` : ''}</div>}
            {n && <div className="sp-deal next">Ab Saison {n.from - 1}/{String(n.from).slice(2)}: {n.company}, {T(n.amount)} pro Saison{n.winBonus ? ` + ${T(n.winBonus)} je Sieg` : ''}, bis 30.6.{n.until}</div>}
            {offers.length > 0 && (
              <table className="pd-table sp-offers">
                <thead><tr><th>Firma</th><th>Pro Saison</th><th>Siegprämie</th><th>Laufzeit</th><th>gültig bis</th><th></th></tr></thead>
                <tbody>{offers.map(o => (
                  <tr key={o.id}>
                    <td>{o.company} <small className="muted">{o.industry}</small>{o.final && <small className="sp-final"> letztes Angebot</small>}</td>
                    <td className="num-r">{T(o.amount)}</td>
                    <td className="num-r">{o.winBonus ? T(o.winBonus) : '–'}</td>
                    <td>{o.years} {o.years === 1 ? 'Saison' : 'Saisons'}{o.next ? ' ab nächster' : ''}</td>
                    <td>{dmy(o.expires)}</td>
                    <td className="sp-act">
                      <button className="go" onClick={() => run(() => acceptSponsor(fin, season, club, o.id))}>Annehmen</button>
                      {!o.final && <>
                        <input type="number" min={o.amount + 5} step={5} placeholder={String(Math.round(o.amount * 1.1 / 5) * 5)} value={ask[o.id] ?? ''} onChange={e => setAsk({ ...ask, [o.id]: e.target.value })} aria-label={`Forderung an ${o.company} in T€`} />
                        <button className="ghost" onClick={() => run(() => { const r = counterSponsor(fin, season, club, o.id, Number(ask[o.id] || Math.round(o.amount * 1.1 / 5) * 5)); return { fin: r.fin, text: r.text, ok: r.signed }; })}>Nachverhandeln</button>
                      </>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}
