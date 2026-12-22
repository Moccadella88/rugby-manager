import { useState } from 'react';
import { FOCUS_LABEL, RuleError, goalText, negotiate, offerLeague, teamById, tierTeamIds, type Manager, type MgrOffer } from '@rugby/shared';

const T = (v: number) => `${Math.round(v).toLocaleString('de-DE')} T€`;

/** Angebot eines Vereins: Eckdaten, Erwartungen des Präsidiums, Verhandlung über Gehalt, Laufzeit und Prämien */
export function OfferCard({ m, offer, onChange, onSign }: { m: Manager; offer: MgrOffer; onChange: (o: MgrOffer) => void; onSign: (o: MgrOffer) => void }) {
  const t = teamById(offer.club);
  const [open, setOpen] = useState(false);
  const [salary, setSalary] = useState(offer.salary);
  const [years, setYears] = useState(offer.years);
  const [bonus, setBonus] = useState(offer.bonus);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [agreed, setAgreed] = useState<MgrOffer | null>(null);
  const n = tierTeamIds(offer.country, offer.tier).length;
  const talk = () => {
    try {
      const r = negotiate(m, offer, { salary, years, bonus });
      onChange(r.offer); setMsg({ ok: r.ok, text: r.text });
      if (r.ok) setAgreed(r.offer); else if (!r.offer.closed) { setSalary(r.offer.salary); setBonus(r.offer.bonus); }
    } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Fehler bei der Verhandlung.' }); }
  };
  return (
    <li className={`panel mg-offer${offer.closed ? ' closed' : ''}`}>
      <div className="mg-oh">
        <span className="crest" style={{ background: t.color }} aria-hidden="true">{t.short}</span>
        <span><b>{t.name}</b><small>{offerLeague(offer)} · {t.stadium}, {t.capacity.toLocaleString('de-DE')} Plätze</small></span>
      </div>
      <p>Angebot: {T(offer.salary)} Grundgehalt pro Jahr, {offer.years} Jahre. Prämien: Meister {T(offer.bonus.title)}, Pokalsieg {T(offer.bonus.cup)}, Saisonziel {T(offer.bonus.goal)}.</p>
      <p className="muted">Präsidium: {FOCUS_LABEL[offer.focus]}. Ziel: {goalText(offer.goalPos, n)}.</p>
      {offer.closed ? <p className="tr-err">Angebot zurückgezogen.</p> : agreed ? (
        <div className="btns"><button className="go" onClick={() => onSign(agreed)}>Vertrag unterschreiben ▸</button></div>
      ) : !open ? (
        <div className="btns"><button className="go" onClick={() => onSign(offer)}>Annehmen</button><button className="ghost" onClick={() => setOpen(true)}>Verhandeln</button></div>
      ) : (
        <div className="mg-nego">
          <label>Grundgehalt (T€ pro Jahr)<input type="number" min={10} step={5} value={salary} onChange={e => setSalary(Number(e.target.value) || 0)} /></label>
          <label>Laufzeit (Jahre)<select value={years} onChange={e => setYears(Number(e.target.value))}>{[1, 2, 3, 4].map(y => <option key={y} value={y}>{y}</option>)}</select></label>
          <label>Meisterprämie (T€)<input type="number" min={0} step={5} value={bonus.title} onChange={e => setBonus(b => ({ ...b, title: Number(e.target.value) || 0 }))} /></label>
          <label>Pokalprämie (T€)<input type="number" min={0} step={5} value={bonus.cup} onChange={e => setBonus(b => ({ ...b, cup: Number(e.target.value) || 0 }))} /></label>
          <label>Prämie Saisonziel (T€)<input type="number" min={0} step={5} value={bonus.goal} onChange={e => setBonus(b => ({ ...b, goal: Number(e.target.value) || 0 }))} /></label>
          <div className="btns"><button className="go" onClick={talk}>Forderung stellen (Runde {offer.rounds + 1} von 3)</button></div>
        </div>
      )}
      {msg && <p className={msg.ok ? 'sp-ok' : 'tr-err'} role="status">{msg.text}</p>}
    </li>
  );
}
