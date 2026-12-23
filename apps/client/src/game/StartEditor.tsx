import { useMemo, useState } from 'react';
import {
  KIT_COLORS, altOf, POS_SHORT, clubDraftOf, rosterSaveClub, type ClubDraft,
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

/** Vereinsdaten: Name, Kürzel, Stadt, Stadion, Plätze, Farbe und (optional) fester Wettbewerb */
export function ClubForm({ value, onChange, cup = true }: { value: ClubDraft; onChange: (d: ClubDraft) => void; cup?: boolean }) {
  const set = <K extends keyof ClubDraft>(k: K, v: ClubDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="ed-grid ed-club">
      <label className="ed-num ed-name"><span>Vereinsname</span><input value={value.name} maxLength={32} placeholder="z. B. RC Lindenau" onChange={e => set('name', e.target.value)} /></label>
      <label className="ed-num"><span>Kürzel</span><input value={value.short} maxLength={3} placeholder="ABC" onChange={e => set('short', e.target.value.toUpperCase())} /></label>
      <label className="ed-num"><span>Stadt</span><input value={value.city} maxLength={28} placeholder="z. B. Lindenau" onChange={e => set('city', e.target.value)} /></label>
      <label className="ed-num ed-name"><span>Stadion</span><input value={value.stadium} maxLength={40} placeholder="z. B. Sportpark Lindenau" onChange={e => set('stadium', e.target.value)} /></label>
      <label className="ed-num"><span>Plätze</span><input type="number" min={100} max={90000} step={50} value={value.capacity} onChange={e => set('capacity', Number(e.target.value))} /></label>
      {cup && <label className="ed-num"><span>Fester Wettbewerb</span>
        <select value={value.cup} onChange={e => set('cup', e.target.value as ClubDraft['cup'])}><option value="">keiner (nach Tabelle)</option><option value="euro">Europapokal</option><option value="challenge">Euro-Challenge</option><option value="pacific">Super Rugby</option></select>
      </label>}
      <div className="ed-num ed-name"><span>Vereinsfarbe</span>
        <div className="swatches" role="group" aria-label="Vereinsfarbe">
          {KIT_COLORS.map(([kn, col], i) => <button key={kn} type="button" className={value.color === i ? 'on' : ''} aria-pressed={value.color === i} title={kn} aria-label={kn} style={{ background: col }} onClick={() => set('color', i)} />)}
        </div>
      </div>
    </div>
  );
}

/**
 * Editor im Startmenü: Vereinsdaten und Spieler eines beliebigen Vereins bearbeiten. Gespeichert wird in den eigenen
 * Kaderdaten (wie ein Import): Das gilt für Gegner, Transfermarkt und neue Spiele, nicht für einen laufenden Verein.
 */
export function StartEditor() {
  const [country, setCountry] = useState<CountryId>('fr');
  const [tier, setTier] = useState(1);
  const ids = useMemo(() => tierTeamIds(country, tier), [country, tier]);
  const [team, setTeam] = useState(() => tierTeamIds('fr', 1)[0]);
  const [tab, setTab] = useState<'club' | 'players'>('club');
  const [club, setClub] = useState<ClubDraft>(() => clubDraftOf(tierTeamIds('fr', 1)[0]));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ver, setVer] = useState(0);
  const pickTeam = (id: string) => { setTeam(id); setClub(clubDraftOf(id)); setMsg(null); };
  const c = countryById(country);
  const saveClub = () => {
    try {
      const all = rosterSaveClub(loadRoster() ?? {}, team, club);
      if (!saveRoster(all)) { setMsg({ ok: false, text: 'Der Speicher des Browsers ist voll.' }); return; }
      setClub(clubDraftOf(team)); setVer(v => v + 1);
      setMsg({ ok: true, text: `Vereinsdaten von ${club.name.trim()} gespeichert. Gilt für neue Spiele.` });
    } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Speichern hat nicht geklappt.' }); }
  };
  return (
    <div className="panel slots ed-start">
      <h2>Editor: Vereine und Spieler</h2>
      <p className="muted">Wähle einen Verein. Unter „Verein“ änderst du Name, Kürzel, Stadt, Stadion, Plätze, Farbe und den festen Wettbewerb, unter „Spieler“ den Kader. Gespeichert wird in deinen eigenen Kaderdaten in diesem Browser; das gilt für neue Spiele, Gegner und Transfermarkt.</p>
      <div className="pd-links">
        <select value={country} aria-label="Land" onChange={e => { const k = e.target.value as CountryId; setCountry(k); setTier(1); pickTeam(tierTeamIds(k, 1)[0]); }}>{COUNTRIES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select value={tier} aria-label="Liga" onChange={e => { const t = Number(e.target.value); setTier(t); pickTeam(tierTeamIds(country, t)[0]); }}>{c.tiers.map((t, i) => <option key={t.name} value={i + 1}>{t.name}</option>)}</select>
        <select value={team} aria-label="Verein" onChange={e => pickTeam(e.target.value)}>{ids.map(id => <option key={`${id}-${ver}`} value={id}>{teamById(id).name}</option>)}</select>
      </div>
      <div className="tabs" role="tablist" aria-label="Editorbereich">
        <button role="tab" aria-selected={tab === 'club'} className={tab === 'club' ? 'on' : ''} onClick={() => { setTab('club'); setMsg(null); }}>Verein</button>
        <button role="tab" aria-selected={tab === 'players'} className={tab === 'players' ? 'on' : ''} onClick={() => { setTab('players'); setMsg(null); }}>Spieler</button>
      </div>
      {tab === 'club' ? (
        <>
          {msg && <p className={msg.ok ? 'ed-ok' : 'tr-err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          <ClubForm value={club} onChange={setClub} />
          <div className="btns ed-btns"><button className="go" onClick={saveClub}>Vereinsdaten speichern</button><button className="ghost" onClick={() => pickTeam(team)}>Verwerfen</button></div>
        </>
      ) : <PlayerEditor key={team} team={team} />}
    </div>
  );
}

/** Kader eines Vereins bearbeiten: Spieler wählen, Werte ändern, anlegen, entfernen */
export function PlayerEditor({ team, note }: { team: string; note?: string }) {
  const [ver, setVer] = useState(0);
  const players = useMemo(() => baseSquad(team, 'g').players, [team, ver]);
  const [sel, setSel] = useState<number | null>(0);
  const [draft, setDraft] = useState<PlayerDraft>(() => draftOfPlayer(baseSquad(team, 'g').players[0]));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const isNew = sel === null;
  const preset = presetRatings(draft.natural);
  const order = players.map((p, i) => ({ p, i })).sort((a, b) => a.p.natural - b.p.natural || a.p.name.localeCompare(b.p.name));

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
  return (
    <div className="ed-players">
      {note && <p className="muted">{note}</p>}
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
            {draft.pot ? <small className={`tl t${talentTier(Math.max(ovr, draft.pot))}`}>{talentLabel(Math.max(ovr, draft.pot))}</small> : <small className="muted">leer: aus dem Alter geschätzt</small>}
          </label>
          <div className="ed-num ed-alt"><span>Nebenpositionen <small className="muted">{draft.alt ? '(eigene Wahl)' : '(typisch für die Position)'}</small></span>
            <span className="ed-alt-list">{POSITIONS.map((pn, i) => {
              const n = i + 1, cur = draft.alt ?? altOf({ name: draft.name || 'neu', natural: draft.natural, ht: draft.ht, wt: draft.wt }), on = cur.includes(n);
              if (n === draft.natural) return null;
              return <button key={n} type="button" className={`ghost sm${on ? ' on' : ''}`} aria-pressed={on} title={pn} onClick={() => set('alt', on ? cur.filter(x => x !== n) : [...cur, n].slice(-3))}>{POS_SHORT[n]}</button>;
            })}</span>
          </div>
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
