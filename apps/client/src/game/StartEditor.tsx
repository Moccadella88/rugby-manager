import { useMemo, useState } from 'react';
import {
  COUNTRIES, NATIONS, POSITIONS, RuleError, TRAIN_LABEL, baseSquad, countryById, draftOfPlayer, overall, talentLabel, talentTier, presetDraft, presetRatings, rosterRemovePlayer, rosterSavePlayer, teamById, tierTeamIds,
  EDIT_AGE, EDIT_HT, EDIT_WT, MAX_SQUAD, type CountryId, type NatId, type PlayerDraft, type RatingKey,
} from '@rugby/shared';
import { loadRoster, saveRoster } from './storage.ts';

const GROUPS: [string, RatingKey[]][] = [
  ['Athletik', ['spd', 'str']],
  ['Technik', ['tck', 'pas', 'kck', 'tec', 'sst', 'bsi', 'fng']],
  ['Kopf', ['dis', 'vis', 'cre']],
];
const SIDES: ['L' | 'R' | 'B', string][] = [['R', 'rechts'], ['L', 'links'], ['B', 'beidseitig']];
const clampR = (v: number) => Math.max(1, Math.min(100, Math.round(v) || 1));

/**
 * Editor im Startmenü: Spieler eines beliebigen Vereins bearbeiten oder neu anlegen. Gespeichert wird in den eigenen
 * Kaderdaten (wie ein Import): Das gilt für Gegner, Transfermarkt und neue Spiele, nicht für einen laufenden Verein.
 */
export function StartEditor() {
  const [country, setCountry] = useState<CountryId>('fr');
  const [tier, setTier] = useState(1);
  const ids = useMemo(() => tierTeamIds(country, tier), [country, tier]);
  const [team, setTeam] = useState(() => tierTeamIds('fr', 1)[0]);
  const [ver, setVer] = useState(0);
  const players = useMemo(() => baseSquad(team, 'g').players, [team, ver]);
  const [sel, setSel] = useState<number | null>(0);
  const [draft, setDraft] = useState<PlayerDraft>(() => draftOfPlayer(baseSquad(tierTeamIds('fr', 1)[0], 'g').players[0]));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const isNew = sel === null;
  const preset = presetRatings(draft.natural);
  const order = players.map((p, i) => ({ p, i })).sort((a, b) => a.p.natural - b.p.natural || a.p.name.localeCompare(b.p.name));

  const pickTeam = (id: string) => { setTeam(id); setSel(0); setDraft(draftOfPlayer(baseSquad(id, 'g').players[0])); setMsg(null); };
  const choose = (i: number | null) => { setMsg(null); setSel(i); setDraft(i === null ? presetDraft(draft.natural, { nat: draft.nat }) : draftOfPlayer(players[i])); };
  const set = <K extends keyof PlayerDraft>(k: K, v: PlayerDraft[K]) => setDraft(d => ({ ...d, [k]: v }));
  const setRt = (k: RatingKey, v: number) => setDraft(d => ({ ...d, rt: { ...d.rt, [k]: clampR(v) } }));
  /** Beim Anlegen übernimmt die Wahl der Position sofort deren Voreinstellung */
  const setPos = (n: number) => setDraft(d => (isNew ? presetDraft(n, { name: d.name, age: d.age, nat: d.nat, hand: d.hand, foot: d.foot }) : { ...d, natural: n }));
  const loadPreset = () => setDraft(d => ({ ...presetDraft(d.natural), name: d.name, age: d.age, nat: d.nat, hand: d.hand, foot: d.foot }));

  const store = (fn: (clubs: ReturnType<typeof loadRoster> & object) => { clubs: Record<string, import('@rugby/shared').ImportedClub>; index: number | null; text: string }) => {
    try {
      const r = fn(loadRoster() ?? {});
      if (!saveRoster(r.clubs)) { setMsg({ ok: false, text: 'Der Speicher des Browsers ist voll.' }); return; }
      setVer(v => v + 1);
      const ps = baseSquad(team, 'g').players;
      const i = r.index === null ? 0 : Math.min(r.index, ps.length - 1);
      setSel(i); setDraft(draftOfPlayer(ps[i]));
      setMsg({ ok: true, text: r.text });
    } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Speichern hat nicht geklappt.' }); }
  };
  const save = () => store(clubs => {
    const r = rosterSavePlayer(clubs, team, sel, draft);
    return { ...r, text: `${draft.name.trim()} ${isNew ? 'angelegt' : 'gespeichert'}. Gilt für neue Spiele, Gegner und Transfermarkt.` };
  });
  const remove = () => { if (sel !== null) store(clubs => ({ clubs: rosterRemovePlayer(clubs, team, sel), index: null, text: `${players[sel].name} entfernt.` })); };

  const ovr = overall({ rt: draft.rt, natural: draft.natural } as never);
  const num = (label: string, v: number, lo: number, hi: number, on: (v: number) => void, unit = '') => (
    <label className="ed-num"><span>{label}{unit && <small> ({unit})</small>}</span>
      <input type="number" inputMode="numeric" min={lo} max={hi} value={v} onChange={e => on(Number(e.target.value))} />
    </label>
  );
  const slider = (k: RatingKey) => {
    const v = draft.rt[k], base = preset[k];
    return (
      <div className="ed-rt" key={k}>
        <span>{TRAIN_LABEL[k]}</span>
        <input type="range" min={1} max={100} value={v} aria-label={TRAIN_LABEL[k]} onChange={e => setRt(k, Number(e.target.value))} />
        <input type="number" min={1} max={100} value={v} aria-label={`${TRAIN_LABEL[k]} Wert`} onChange={e => setRt(k, Number(e.target.value))} />
        <small className={v > base ? 'up' : v < base ? 'down' : ''} title="Abweichung von der Voreinstellung der Position">{v === base ? '·' : `${v > base ? '+' : '−'}${Math.abs(v - base)}`}</small>
      </div>
    );
  };
  const c = countryById(country);

  return (
    <div className="panel slots ed-start">
      <h2>Editor: Spieler bearbeiten und anlegen</h2>
      <p className="muted">Wähle einen Verein, dann einen Spieler oder „+ Neuer Spieler“. Jede Position hat eine Voreinstellung der Werte (typischer Profi dieser Rückennummer), die du frei ändern kannst. Gespeichert wird in deinen eigenen Kaderdaten in diesem Browser; das gilt für neue Spiele, Gegner und Transfermarkt.</p>
      <div className="pd-links">
        <select value={country} aria-label="Land" onChange={e => { const k = e.target.value as CountryId; setCountry(k); setTier(1); pickTeam(tierTeamIds(k, 1)[0]); }}>{COUNTRIES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select value={tier} aria-label="Liga" onChange={e => { const t = Number(e.target.value); setTier(t); pickTeam(tierTeamIds(country, t)[0]); }}>{c.tiers.map((t, i) => <option key={t.name} value={i + 1}>{t.name}</option>)}</select>
        <select value={team} aria-label="Verein" onChange={e => pickTeam(e.target.value)}>{ids.map(id => <option key={id} value={id}>{teamById(id).name}</option>)}</select>
      </div>
      <div className="ed-list">
        <button className={`ed-new${isNew ? ' on' : ''}`} disabled={players.length >= MAX_SQUAD} onClick={() => choose(null)}>+ Neuer Spieler</button>
        <ul aria-label="Kader">
          {order.map(({ p, i }) => (
            <li key={`${i}-${p.name}`}><button className={sel === i ? 'on' : ''} onClick={() => choose(i)}>
              <span className="ed-no">{p.natural}</span><span>{p.name}<small>{POSITIONS[p.natural - 1]} · {p.age ?? '–'} J.</small></span><b>{overall(p)}</b>
            </button></li>
          ))}
        </ul>
      </div>
      <div className="ed-form">
        <div className="ed-head">
          <h3>{isNew ? 'Neuer Spieler' : draft.name || 'Spieler'}</h3>
          <span className="ed-ovr" title="Gesamtstärke, gewichtet nach Position">Stärke <b>{ovr}</b></span>
        </div>
        {msg && <p className={msg.ok ? 'ed-ok' : 'tr-err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <div className="ed-grid">
          <label className="ed-num ed-name"><span>Name</span><input value={draft.name} maxLength={40} placeholder="Vorname Nachname" onChange={e => set('name', e.target.value)} /></label>
          <label className="ed-num"><span>Position</span>
            <select value={draft.natural} aria-label="Position" onChange={e => setPos(Number(e.target.value))}>{POSITIONS.map((p, i) => <option key={i} value={i + 1}>{i + 1} {p}</option>)}</select>
          </label>
          <label className="ed-num"><span>Nation</span>
            <select value={draft.nat} aria-label="Nation" onChange={e => set('nat', e.target.value)}>{(Object.keys(NATIONS) as NatId[]).map(k => <option key={k} value={k}>{NATIONS[k].flag} {NATIONS[k].name}</option>)}</select>
          </label>
          {num('Alter', draft.age, ...EDIT_AGE, v => set('age', v), 'Jahre')}
          <label className="ed-num"><span>Talent (Maximalstärke)</span>
            <input type="number" min={40} max={100} placeholder="aus dem Alter" value={draft.pot ?? ''} onChange={e => set('pot', e.target.value ? Math.max(20, Math.min(100, Number(e.target.value))) : undefined)} />
            <small className={`tl t${talentTier(Math.max(ovr, draft.pot ?? ovr))}`}>{draft.pot ? talentLabel(Math.max(ovr, draft.pot)) : 'leer: aus dem Alter geschätzt'}</small>
          </label>
          {num('Größe', draft.ht, ...EDIT_HT, v => set('ht', v), 'cm')}
          {num('Gewicht', draft.wt, ...EDIT_WT, v => set('wt', v), 'kg')}
          <label className="ed-num"><span>Starke Hand</span><select value={draft.hand} onChange={e => set('hand', e.target.value as PlayerDraft['hand'])}>{SIDES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="ed-num"><span>Starker Fuß</span><select value={draft.foot} onChange={e => set('foot', e.target.value as PlayerDraft['foot'])}>{SIDES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <button className="ghost sm" onClick={loadPreset}>Voreinstellung für {POSITIONS[draft.natural - 1]} laden</button>
        {GROUPS.map(([title, keys]) => <div key={title} className="ed-group"><h3>{title}</h3>{keys.map(slider)}</div>)}
        <div className="btns ed-btns">
          <button className="go" onClick={save}>{isNew ? 'Spieler anlegen' : 'Änderungen speichern'}</button>
          <button className="ghost" onClick={() => choose(sel)}>Verwerfen</button>
          {!isNew && <button className="ghost" disabled={players.length <= 30} onClick={remove}>Spieler entfernen</button>}
        </div>
      </div>
    </div>
  );
}
