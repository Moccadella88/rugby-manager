import { useState } from 'react';
import {
  NATIONS, POSITIONS, RuleError, TRAIN_LABEL, createPlayer, draftOf, editPlayer, importedClub, refreshFromImport, overall, presetDraft, presetRatings,
  EDIT_AGE, EDIT_HT, EDIT_WT, MAX_SQUAD, type Club, type NatId, type PlayerDraft, type RatingKey, type Season,
} from '@rugby/shared';

const GROUPS: [string, RatingKey[]][] = [
  ['Athletik', ['spd', 'str']],
  ['Technik', ['tck', 'pas', 'kck', 'tec', 'sst', 'bsi', 'fng']],
  ['Kopf', ['dis', 'vis', 'cre']],
];
const SIDES: ['L' | 'R' | 'B', string][] = [['R', 'rechts'], ['L', 'links'], ['B', 'beidseitig']];

interface Props {
  season: Season;
  club: Club;
  onClub: (c: Club) => void;
  onPlayer?: (id: string) => void;
}

/** Editormodus: Spieler des eigenen Kaders bearbeiten oder neu anlegen, mit Voreinstellung der Werte je Position */
export function EditorView({ season, club, onClub, onPlayer }: Props) {
  const players = [...club.squad.players].sort((a, b) => a.natural - b.natural || a.name.localeCompare(b.name));
  const [sel, setSel] = useState<string | null>(players[0]?.id ?? null);
  const [draft, setDraft] = useState<PlayerDraft>(() => (players[0] ? draftOf(club, players[0].id) : presetDraft(1)));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const isNew = sel === null;
  const preset = presetRatings(draft.natural);

  const choose = (id: string | null) => {
    setMsg(null); setSel(id);
    setDraft(id ? draftOf(club, id) : presetDraft(draft.natural, { nat: draft.nat }));
  };
  const set = <K extends keyof PlayerDraft>(k: K, v: PlayerDraft[K]) => setDraft(d => ({ ...d, [k]: v }));
  const setRt = (k: RatingKey, v: number) => setDraft(d => ({ ...d, rt: { ...d.rt, [k]: Math.max(1, Math.min(100, Math.round(v) || 1)) } }));
  /** Position wählen: beim Anlegen gilt sofort die Voreinstellung dieser Position */
  const setPos = (n: number) => setDraft(d => (isNew ? presetDraft(n, { name: d.name, age: d.age, nat: d.nat, hand: d.hand, foot: d.foot }) : { ...d, natural: n }));
  const loadPreset = () => setDraft(d => ({ ...presetDraft(d.natural), name: d.name, age: d.age, nat: d.nat, hand: d.hand, foot: d.foot }));

  const save = () => {
    try {
      if (isNew) {
        const r = createPlayer(club, season, draft);
        onClub(r.club); setSel(r.id); setDraft(draftOf(r.club, r.id));
        setMsg({ ok: true, text: `${draft.name.trim()} ist angelegt und steht im Kader.` });
      } else {
        const c = editPlayer(club, sel, draft);
        onClub(c); setDraft(draftOf(c, sel));
        setMsg({ ok: true, text: `Änderungen an ${draft.name.trim()} gespeichert.` });
      }
    } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Speichern hat nicht geklappt.' }); }
  };

  const ovr = overall({ rt: draft.rt, natural: draft.natural } as never);
  const num = (label: string, v: number, lo: number, hi: number, on: (v: number) => void, unit = '') => (
    <label className="ed-num"><span>{label}</span>
      <input type="number" inputMode="numeric" min={lo} max={hi} value={v} onChange={e => on(Number(e.target.value))} />{unit && <small>{unit}</small>}
    </label>
  );
  const slider = (key: string, label: string, v: number, base: number, on: (v: number) => void) => (
    <div className="ed-rt" key={key}>
      <span>{label}</span>
      <input type="range" min={1} max={100} value={v} aria-label={label} onChange={e => on(Number(e.target.value))} />
      <input type="number" min={1} max={100} value={v} aria-label={`${label} Wert`} onChange={e => on(Number(e.target.value))} />
      <small className={v > base ? 'up' : v < base ? 'down' : ''} title="Abweichung von der Voreinstellung der Position">{v === base ? '·' : `${v > base ? '+' : '−'}${Math.abs(v - base)}`}</small>
    </div>
  );

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Editor</h1><p>{club.squad.name} · Spieler bearbeiten und anlegen · Kader {club.squad.players.length} von {MAX_SQUAD}</p></div>
      </header>
      <main className="game ed">
        <section className="panel ed-list">
          {importedClub(season.user)?.players.length ? (
            <button className="ghost sm ed-refresh" title="Bewertungen, Alter, Größe und Gewicht der Spieler aus der Kaderdatei neu berechnen. Frische, Moral, Verträge und Verletzungen bleiben."
              onClick={() => {
                try {
                  const r = refreshFromImport(club, season.user);
                  onClub(r.club); if (sel) setDraft(draftOf(r.club, sel));
                  setMsg({ ok: true, text: `${r.n} Spieler aus der Kaderdatei neu berechnet (Werte und Alter).` });
                } catch (e) { setMsg({ ok: false, text: e instanceof RuleError ? e.message : 'Neu berechnen hat nicht geklappt.' }); }
              }}>Werte aus Kaderdatei neu berechnen</button>
          ) : null}
          <button className={`ed-new${isNew ? ' on' : ''}`} disabled={club.squad.players.length >= MAX_SQUAD} onClick={() => choose(null)}>+ Neuer Spieler</button>
          <ul>
            {players.map(p => (
              <li key={p.id}><button className={sel === p.id ? 'on' : ''} onClick={() => choose(p.id)}>
                <span className="ed-no">{p.natural}</span><span>{p.name}<small>{POSITIONS[p.natural - 1]}</small></span><b>{overall(p)}</b>
              </button></li>
            ))}
          </ul>
        </section>
        <section className="panel ed-form">
          <div className="ed-head">
            <h2>{isNew ? 'Neuer Spieler' : draft.name || 'Spieler'}</h2>
            <span className="ed-ovr" title="Gesamtstärke, gewichtet nach Position">Stärke <b>{ovr}</b></span>
          </div>
          {msg && <p className={msg.ok ? 'ed-ok' : 'tr-err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          <div className="ed-grid">
            <label className="ed-num ed-name"><span>Name</span><input value={draft.name} maxLength={40} placeholder="Vorname Nachname" onChange={e => set('name', e.target.value)} /></label>
            <label className="ed-num"><span>Position</span>
              <select value={draft.natural} onChange={e => setPos(Number(e.target.value))}>{POSITIONS.map((p, i) => <option key={i} value={i + 1}>{i + 1} {p}</option>)}</select>
            </label>
            <label className="ed-num"><span>Nation</span>
              <select value={draft.nat} onChange={e => set('nat', e.target.value)}>{(Object.keys(NATIONS) as NatId[]).map(k => <option key={k} value={k}>{NATIONS[k].flag} {NATIONS[k].name}</option>)}</select>
            </label>
            {num('Alter', draft.age, ...EDIT_AGE, v => set('age', v), 'Jahre')}
            {num('Größe', draft.ht, ...EDIT_HT, v => set('ht', v), 'cm')}
            {num('Gewicht', draft.wt, ...EDIT_WT, v => set('wt', v), 'kg')}
            <label className="ed-num"><span>Starke Hand</span><select value={draft.hand} onChange={e => set('hand', e.target.value as PlayerDraft['hand'])}>{SIDES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="ed-num"><span>Starker Fuß</span><select value={draft.foot} onChange={e => set('foot', e.target.value as PlayerDraft['foot'])}>{SIDES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
          <p className="muted">
            Jede Position hat eine Voreinstellung (typischer Profi dieser Rückennummer). {isNew ? 'Beim Anlegen übernimmt die Wahl der Position diese Werte sofort.' : 'Ein Positionswechsel lässt die Werte stehen; mit dem Knopf übernimmst du die Voreinstellung.'} Die kleine Zahl rechts zeigt die Abweichung davon.
          </p>
          <button className="ghost sm" onClick={loadPreset}>Voreinstellung für {POSITIONS[draft.natural - 1]} laden</button>
          {GROUPS.map(([title, keys]) => (
            <div key={title} className="ed-group">
              <h3>{title}</h3>
              {keys.map(k => slider(k, TRAIN_LABEL[k], draft.rt[k], preset[k], v => setRt(k, v)))}
              {title === 'Athletik' && <>
                {slider('cond', 'Kondition', draft.cond, presetDraft(draft.natural).cond, v => set('cond', Math.max(1, Math.min(100, Math.round(v) || 1))))}
                {slider('kon', 'Konstitution', draft.kon, 65, v => set('kon', Math.max(1, Math.min(100, Math.round(v) || 1))))}
              </>}
            </div>
          ))}
          <div className="btns ed-btns">
            <button className="primary" onClick={save}>{isNew ? 'Spieler anlegen' : 'Änderungen speichern'}</button>
            <button className="ghost" onClick={() => choose(sel)}>Verwerfen</button>
            {!isNew && onPlayer && sel && <button className="ghost" onClick={() => onPlayer(sel)}>Spielerseite</button>}
          </div>
        </section>
      </main>
    </>
  );
}
