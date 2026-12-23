import { useState } from 'react';
import { POSITIONS, MGR_BACKGROUNDS, MGR_FREE_POINTS, MGR_SKILLS, MGR_SKILL_DEF, NATIONS, type MgrBackground, type MgrInput, type MgrSkill, type NatId } from '@rugby/shared';

/** Kompetenz als Balken mit Zahl */
export function SkillBar({ v, plus }: { v: number; plus?: number }) {
  return (
    <span className="mg-bar" aria-label={`${Math.round(v)} von 100`}>
      <i style={{ width: `${Math.min(100, v)}%` }} />
      {plus ? <i className="plus" style={{ left: `${Math.min(100, v)}%`, width: `${Math.min(100 - v, plus)}%` }} /> : null}
      <b>{Math.round(v)}{plus ? ` +${plus}` : ''}</b>
    </span>
  );
}

/** Managerprofil anlegen: Name, Alter, Herkunft, Werdegang und 20 freie Punkte */
export function ManagerForm({ onDone, onBack, cta }: { onDone: (m: MgrInput) => void; onBack: () => void; cta: string }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState(38);
  const [nat, setNat] = useState<NatId>('de');
  const [bg, setBg] = useState<MgrBackground>('teacher');
  // Spielertrainer: spielt selbst mit; Position und Nebenposition prägen seine Werte
  const [pc, setPc] = useState(false);
  const [pos, setPos] = useState(10);
  const [alt, setAlt] = useState(12);
  const [extra, setExtra] = useState<Partial<Record<MgrSkill, number>>>({});
  const used = Object.values(extra).reduce((a, x) => a + (x ?? 0), 0), left = MGR_FREE_POINTS - used;
  const add = (k: MgrSkill, d: number) => setExtra(e => ({ ...e, [k]: Math.max(0, Math.min(10, (e[k] ?? 0) + d)) }));
  const def = MGR_BACKGROUNDS[bg];
  return (
    <div className="panel ng">
      <h2>Dein Managerprofil</h2>
      <label className="set-row">Name <input value={name} maxLength={32} placeholder="z. B. Alex Berger" onChange={e => setName(e.target.value)} /></label>
      <fieldset className="mg-pc">
        <legend>Rolle</legend>
        <div className="seg" role="group" aria-label="Rolle">
          <button className={!pc ? 'on' : ''} aria-pressed={!pc} onClick={() => setPc(false)}>Manager an der Seitenlinie</button>
          <button className={pc ? 'on' : ''} aria-pressed={pc} onClick={() => setPc(true)}>Spielertrainer</button>
        </div>
        {pc && <>
          <p className="muted">Du spielst selbst mit: als einer der ältesten Spieler, mit Werten in den besten 10 % der Mannschaft, aber nie besser als ihr bester Spieler. Deine Managerkompetenzen bleiben gleich. Du ersetzt den schwächsten Spieler im Kader und bekommst kein Spielergehalt.</p>
          <label className="set-row">Position
            <select value={pos} onChange={e => { const v = Number(e.target.value); setPos(v); if (v === alt) setAlt(v === 15 ? 14 : v + 1); }}>{POSITIONS.map((n, i) => <option key={i} value={i + 1}>{i + 1} · {n}</option>)}</select>
          </label>
          <label className="set-row">Nebenposition
            <select value={alt} onChange={e => setAlt(Number(e.target.value))}>{POSITIONS.map((n, i) => i + 1 === pos ? null : <option key={i} value={i + 1}>{i + 1} · {n}</option>)}</select>
          </label>
        </>}
      </fieldset>
      {pc
        ? <p className="muted">Alter: so alt wie der älteste Spieler deines Kaders (30 bis 38 Jahre).</p>
        : <label className="set-row">Alter <input type="number" min={28} max={65} value={age} onChange={e => setAge(Number(e.target.value) || 38)} /></label>}
      <label className="set-row">Herkunft
        <select value={nat} onChange={e => setNat(e.target.value as NatId)}>{(Object.keys(NATIONS) as NatId[]).map(k => <option key={k} value={k}>{NATIONS[k].flag} {NATIONS[k].name}</option>)}</select>
      </label>
      <h3>Werdegang</h3>
      <div className="mg-bgs" role="group" aria-label="Werdegang">
        {(Object.keys(MGR_BACKGROUNDS) as MgrBackground[]).map(k => (
          <button key={k} className={bg === k ? 'on' : ''} aria-pressed={bg === k} onClick={() => setBg(k)}>
            <b>{MGR_BACKGROUNDS[k].label}</b><small>{MGR_BACKGROUNDS[k].info}</small>
          </button>
        ))}
      </div>
      <h3>Kompetenzen <small className="muted">({left} von {MGR_FREE_POINTS} freien Punkten übrig, je Bereich höchstens 10)</small></h3>
      <ul className="mg-skills">
        {MGR_SKILLS.map(k => (
          <li key={k}>
            <span className="mg-l"><b>{MGR_SKILL_DEF[k].label}</b><small>{MGR_SKILL_DEF[k].info}</small></span>
            <SkillBar v={def.skills[k]} plus={extra[k]} />
            <span className="mg-pm"><button className="ghost" aria-label={`${MGR_SKILL_DEF[k].label} weniger`} disabled={!extra[k]} onClick={() => add(k, -1)}>−</button><button className="ghost" aria-label={`${MGR_SKILL_DEF[k].label} mehr`} disabled={!left || (extra[k] ?? 0) >= 10} onClick={() => add(k, 1)}>+</button></span>
          </li>
        ))}
      </ul>
      <p className="muted">Startvermögen {def.money} T€ für Lehrgänge, Bekanntheit {def.rep} von 100. Kompetenzen wachsen mit Erfahrung und Lehrgängen und lassen ohne Praxis langsam nach.</p>
      <div className="btns"><button className="go" disabled={name.trim().length < 3} onClick={() => onDone({ name, age: pc ? Math.min(age, 38) : age, nat, bg, extra, ...(pc ? { pc: { pos, alt } } : {}) })}>{cta}</button><button className="ghost" onClick={onBack}>Zurück</button></div>
    </div>
  );
}
