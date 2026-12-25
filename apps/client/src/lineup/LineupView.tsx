import { useState, type JSX } from 'react';
import { ampelStyle } from '../ui/ampel';
import { TraitChips, TraitList } from '../ui/TraitChips';
import {
  altOf, FIT_LABEL, marketValue, overallAt, POS_SHORT, seasonEnd, slotFit, yearsLeft, type Season,
  BENCH, LEADER_CROWD, moraleLabel, RATING_KEYS, STARTERS, STAT_LABELS, ratingOf, formLabel, overall, handText, footText, handOf, footOf, jumpBonus, kickRange, naturalPos, outOfPosition, packWeight, passRange, slotLabel, swapInLineup,
  talentOf, templatesOf, xpLevel, captainOf, captainVote, CAPTAIN_TEAM_MALUS, CAPTAIN_SNUB_MALUS, TEMPLATE_IDEAS, MAX_TEMPLATES,
  type Club, type Lineup, type PlayerStats, type RatingKey, type Squad, type SquadPlayer,
} from '@rugby/shared';


/** Balken für einen Wert 1–100 */
const ratingBar = (p: PlayerStats, k: RatingKey, bar: (label: string, v: number, max: number, txt?: string) => JSX.Element) => {
  const r = ratingOf(p, k);
  return bar(STAT_LABELS[k], r, 100, String(r));
};

type SectionId = 'start' | 'bench' | 'res' | 'all';
/** Einklappbare Bereiche: Startformation, Bank (Spieltagskader) und Tribüne (nicht im Kader) */
const SECTIONS: { id: SectionId; title: string; from: number; to: number }[] = [
  { id: 'start', title: 'Aufstellung', from: 0, to: STARTERS },
  { id: 'bench', title: `Bank (${BENCH})`, from: STARTERS, to: STARTERS + BENCH },
  { id: 'res', title: 'Tribüne', from: 0, to: 0 },
  { id: 'all', title: 'Ganzer Kader', from: 0, to: 0 },
];

type SortBy = 'pos' | 'form' | 'contract' | 'strength';
const SORTS: [SortBy, string][] = [['pos', 'Position'], ['form', 'Form'], ['contract', 'Vertragsdauer'], ['strength', 'Stärke']];
const T = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. €` : `${v.toLocaleString('de-DE')} T€`);

/** Gesamtspielstärke als Ampel (etwa 40 schwach bis 70 Spitze) */
export function OvrChip({ v }: { v: number }) {
  return <span className="ovr" style={ampelStyle(Math.max(1, Math.min(100, (v - 40) * 3.3)))} title={`Gesamtspielstärke: ${v} von 100 (Durchschnitt aller Werte mit Trainingsstand)`}><small>Stärke</small> {v}</span>;
}

/** Stärke groß als Plakette direkt hinter dem Namen in der Kaderkachel */
export function StrengthBadge({ v }: { v: number }) {
  return <span className="lu-str" style={ampelStyle(Math.max(1, Math.min(100, (v - 40) * 3.3)))} title={`Stärke auf dieser Position: ${v} von 100`}><small>Stärke</small>{v}</span>;
}

/** Balkenbreite in Prozent, optional mit Untergrenze (Größe, Gewicht) */
const pct = (v: number, r: { min?: number; max: number }) => Math.max(4, Math.min(100, ((v - (r.min ?? 0)) / (r.max - (r.min ?? 0))) * 100));

/** Form als Ampel: Rot (schlecht) über Gelb (50) bis Grün (gut), stufenlos */
export function FormChip({ form }: { form: number }) {
  return <span className="form" style={ampelStyle(form)} title={`Aktuelle Form: ${form} von 100`}>{form} · {formLabel(form)}</span>;
}

interface Props {
  squad: Squad;
  /** Saison (für Vertragslaufzeit und Marktwert) */
  season?: Season;
  /** Wirkung besonderer Ereignisse je Spieler (Moral, Konzentration) */
  mods?: Record<string, { morale: number; focus: number }>;
  lineup: Lineup;
  onChange: (l: Lineup) => void;
  /** Beste Aufstellung nach Stärke, Frische, Form oder Moral */
  onReset: (by?: BestBy) => void;
  /** Trainingsstand: Frische und Verletzungen */
  club?: Club;
  error?: string | null;
  onTraining?: () => void;
  /** Aufstellungsvorlagen: aktuelle Aufstellung unter einem Namen speichern, laden, löschen */
  onSaveTemplate?: (name: string) => void;
  onLoadTemplate?: (name: string) => void;
  onDeleteTemplate?: (name: string) => void;
  /** Kapitän bestimmen; liefert die Meldung (Moral) */
  onCaptain?: (id: string) => string | null;
  /** Spielerdetails öffnen (Reiter: Übersicht oder Vertrag) */
  onPlayer?: (id: string, tab?: 'overview' | 'contract') => void;
  /** Finanzbereich öffnen */
  onFinance?: () => void;
}

export type BestBy = 'strength' | 'fresh' | 'form' | 'morale';
const BEST: [BestBy, string, string][] = [
  ['strength', 'Stärke', 'Je Position der stärkste fitte Spieler, dazu eine ausgewogene Bank'],
  ['fresh', 'Frische', 'Je Position der frischeste fitte Spieler (bei gleicher Frische der stärkere)'],
  ['form', 'Form', 'Je Position der Spieler in der besten Form (bei gleicher Form der stärkere)'],
  ['morale', 'Moral', 'Je Position der Spieler mit der besten Moral (bei gleicher Moral der stärkere)'],
];

/** Moral als kleines Gesicht */
function MoodChip({ club, id }: { club?: Club; id: string }) {
  const d = club?.dev[id];
  if (!d) return null;
  const m = moraleLabel(d.morale ?? 60);
  return <span className={`mood ${m.cls}${d.wants ? ' wants' : ''}`} title={`Moral: ${m.text} (${Math.round(d.morale ?? 60)})${d.wants ? ', will wechseln' : ''}`}>{m.icon}</span>;
}

/** Frische und Verletzung als kleiner Hinweis in der Zeile */
function FitChip({ club, id }: { club?: Club; id: string }) {
  const d = club?.dev[id];
  if (!d) return null;
  if (d.injury) return <span className="fit hurt" title={`${d.injury.what}, noch ${d.injury.weeks} Woche${d.injury.weeks === 1 ? '' : 'n'}`}>verletzt</span>;
  const f = Math.round(d.fresh);
  return <span className={`fit${f < 70 ? ' low' : ''}`} title={f < 70 ? 'Unter 70 % Frische: schwächer und höheres Verletzungsrisiko' : 'Frische'}>{f} %</span>;
}

/** Talent (Maximalstärke) als kleiner Hinweis in der Zeile */
function TalentChip({ club, id }: { club?: Club; id: string }) {
  if (!club?.dev[id]) return null;
  const t = talentOf(club, id);
  return <span className={`tl t${t.tier} lu-tal`} title={`Talent: ${t.label}, Maximalstärke ${t.max}, jetzt ${t.now}${t.hint ? `. ${t.hint} (+${t.room})` : ''}`}>Talent {t.max}</span>;
}

/** Wirkung eines besonderen Ereignisses (Moral, Konzentration) */
function ModChip({ m }: { m?: { morale: number; focus: number } }) {
  if (!m || (!m.morale && !m.focus)) return null;
  const txt = [m.morale ? `Moral ${m.morale > 0 ? '+' : '−'}${Math.abs(m.morale)}` : '', m.focus ? `Konz. −${Math.abs(m.focus)}` : ''].filter(Boolean).join(' · ');
  return <span className={`fit${m.morale < 0 || m.focus < 0 ? ' low' : ''}`} title="Besonderes Ereignis: wirkt im Spiel auf die Werte">{txt}</span>;
}

/** Spielmenü vor dem Anstoß: Aufstellung festlegen, zwei Spieler vergleichen und tauschen. */
export function LineupView({ squad, season, mods, lineup, onChange, onReset, club, error, onTraining, onPlayer, onFinance, onSaveTemplate, onLoadTemplate, onDeleteTemplate, onCaptain }: Props) {
  const [tplName, setTplName] = useState('');
  const [capMsg, setCapMsg] = useState<string | null>(null);
  const cap = club ? captainOf(club) : null;
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<SectionId, boolean>>({ start: true, bench: true, res: false, all: false });
  const [sortBy, setSortBy] = useState<SortBy>('pos');
  /** Tauschmodus: der nächste angeklickte Spieler wird sofort mit diesem getauscht */
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const byId = new Map(squad.players.map(p => [p.id, p]));
  const slotOf = (id: string) => lineup.indexOf(id);

  const toggle = (id: string) => {
    if (swapFrom) {
      if (id !== swapFrom) onChange(swapInLineup(lineup, swapFrom, id));
      setSwapFrom(null);
      setSel([]);
      return;
    }
    setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-2)));
  };

  const swap = () => {
    if (sel.length !== 2) return;
    onChange(swapInLineup(lineup, sel[0], sel[1]));
    setSel([]);
  };

  const inSquad = new Set(lineup);
  const reserves = squad.players.filter(p => !inSquad.has(p.id));
  const payroll = squad.players.reduce((a, p) => a + (p.salary ?? 0), 0);
  const offCount = lineup.slice(0, STARTERS).filter((id, i) => outOfPosition(byId.get(id)!, i)).length;
  const avgForm = lineup.slice(0, STARTERS).reduce((a, id) => a + byId.get(id)!.form, 0) / STARTERS;
  const chosen = sel.map(id => byId.get(id)!);
  const pack = lineup.slice(0, 8).map((id, i) => ({ ...byId.get(id)!, n: i + 1 }));
  const kg = packWeight(pack);
  const leaders = lineup.slice(0, STARTERS).filter(id => byId.get(id)?.traits?.includes('leader')).length;
  const jumper = [3, 4, 5, 7].map(i => byId.get(lineup[i])!).reduce((a, b) => (b.fng + jumpBonus(b) > a.fng + jumpBonus(a) ? b : a));

  /** Gesamtspielstärke mit Trainingsstand (Werte gewichtet nach Position, 1–100) */
  const strength = (p: SquadPlayer) => {
    const r = club?.rt[p.id];
    return r ? overall({ ...p, rt: r }) : overall(p);
  };
  /** Stärke auf dem Kaderplatz: Neben- und fremde Positionen mit Malus */
  const strengthAt = (p: SquadPlayer, slot: number) => (slot < 0 || slot >= STARTERS ? strength(p) : overallAt(p, slot, club?.rt[p.id] ?? p.rt));
  const end = season ? seasonEnd(season) : 0, fin = club?.fin;
  const contractOf = (id: string) => fin?.contracts[id];
  const valueOf = (p: SquadPlayer) => (season ? marketValue({ ...p, rt: club?.rt[p.id] ?? p.rt }, club?.dev[p.id]?.age ?? p.age ?? 26, contractOf(p.id), end) : null);
  const yearsOf = (id: string) => { const c = contractOf(id); return c && season ? yearsLeft(c, end) : null; };
  const sorted = (ps: SquadPlayer[]) => [...ps].sort((a, b) =>
    sortBy === 'form' ? b.form - a.form || strength(b) - strength(a)
    : sortBy === 'strength' ? strength(b) - strength(a) || a.natural - b.natural
    : sortBy === 'contract' ? (contractOf(a.id)?.until ?? 0) - (contractOf(b.id)?.until ?? 0) || strength(b) - strength(a)
    : a.natural - b.natural || strength(b) - strength(a));

  /** Eine Spielerzeile; i = Kaderplatz (−1: Tribüne) */
  const row = (id: string, i: number) => {
    const p = byId.get(id)!, res = i < 0, off = !res && outOfPosition(p, i), on = sel.includes(id), fit = res ? 'natural' : slotFit(p, i);
    return (
      <li key={id} className="lu-li">
        <button className={`lu-row${on ? ' sel' : ''}${swapFrom && swapFrom !== id ? ' swap-target' : ''}`} aria-pressed={on} onClick={() => toggle(id)}>
          <span className={`num h${res || i >= STARTERS ? ' bench' : ''}${res ? ' res' : ''}`}>{res ? '–' : i + 1}</span>
          <span className="lu-name">
            <strong><span className="lu-nm">{p.name}</span><StrengthBadge v={strengthAt(p, i)} />{p.pc && <span className="pc-tag" title="Spielertrainer: du selbst">ST</span>}{cap?.id === id && <span className="pc-tag cap-tag" title={cap.imposed ? 'Kapitän (von dir eingesetzt)' : 'Kapitän (von der Mannschaft gewählt)'}>C</span>}</strong>
            <small>
              {res ? naturalPos(p) : slotLabel(i)}
              {off && (fit === 'alt' ? <em className="muted"> · Nebenposition (Stamm {naturalPos(p)})</em> : <em className="warn"> · fremde Position (Stamm {naturalPos(p)})</em>)}
              {!res && i >= STARTERS && <> · {naturalPos(p)}</>}
              {p.age ? <> · {p.age} J.</> : null}
              {(() => { const x = club?.dev[id]?.xp, l = x === undefined ? null : xpLevel(x); return l && l.bonus ? <span title={`Erfahrung: ${Math.round(x! / 80)} volle Spiele, +${l.bonus} auf Technik, Übersicht und Entscheidungen`}> · {l.label}</span> : null; })()}
            </small>
            <TraitChips traits={p.traits} small />
          </span>
          <span className="lu-mini" aria-hidden="true">{p.ht} cm · {p.wt} kg · Tempo {ratingOf(p, 'spd')} · Kraft {ratingOf(p, 'str')} · Tackle {ratingOf(p, 'tck')} · Pass {ratingOf(p, 'pas')} · <span title={`${handText(p)}, ${footText(p)}`}>✋{handOf(p) === 'B' ? 'R+L' : handOf(p)} 🦶{footOf(p) === 'B' ? 'R+L' : footOf(p)}</span></span>
          <span className="lu-chips">
            <span className="lu-c lu-c-tal"><TalentChip club={club} id={id} /></span>
            <span className="lu-c lu-c-mod"><ModChip m={mods?.[id]} /></span>
            <span className="lu-c lu-c-fit"><FitChip club={club} id={id} /></span>
            <span className="lu-c lu-c-mood"><MoodChip club={club} id={id} /></span>
            <span className="lu-rate">
              <FormChip form={p.form} />
            </span>
          </span>
        </button>
        {on && sel.length === 1 && !swapFrom && <button className="lu-swap" onClick={() => setSwapFrom(id)}>{res ? 'Einwechseln' : 'Tauschen'}</button>}
        {swapFrom === id && <button className="lu-swap ghost" onClick={() => { setSwapFrom(null); }}>Abbrechen</button>}
        {on && sel.length === 1 && <PlayerDetails p={p} ovr={strength(p)} value={valueOf(p)} until={contractOf(id)?.until} />}
        {on && sel.length === 1 && onPlayer && <div className="lu-links"><button className="ghost sm" onClick={() => onPlayer(id)}>Spielerdetails ▸</button><button className="ghost sm" onClick={() => onPlayer(id, 'contract')}>Vertrag ▸</button></div>}
      </li>
    );
  };

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Kader und Aufstellung</h1><p>{squad.name} · {squad.players.length} Spieler</p></div>
        <div className="btns lu-top">
          <span className="lu-best" role="group" aria-label="Beste Aufstellung nach">
            <small>Beste Aufstellung nach</small>
            {BEST.map(([k, l, t]) => <button key={k} className="ghost sm" title={t} onClick={() => { onReset(k); setSel([]); setSwapFrom(null); }}>{l}</button>)}
          </span>
        </div>
      </header>
      <main className="game lu">
        <section>
          {error && <p className="tr-err" role="alert">{error}</p>}
          <p className="muted lu-hint">
            {swapFrom
              ? <><b>Tauschen:</b> Klicke den Spieler an, der mit {byId.get(swapFrom)!.name} die Position tauschen soll.</>
              : 'Klicke einen Spieler an und wähle „Tauschen“, oder wähle zwei Spieler zum Vergleichen. Getauscht werden kann jede Position, auch mit der Bench.'}
          </p>
          <div className="lu-sum">
            <span>Form der Startformation: <b>{Math.round(avgForm)}</b></span>
            <span>Scrum-Packung: <b>{kg} kg</b></span>
            <span>Lineout-Springer: <b>{jumper.name} ({jumper.ht} cm)</b></span>
            <span title="Summe aller Jahresgehälter des Kaders">Gehälter: <b>{(payroll / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio. € pro Jahr</b>{onFinance && <> · <button className="linkish" onClick={onFinance}>Finanzen ▸</button></>}</span>
            <span title="Nebenposition: Fertigkeiten −4, fremde Position: −12 (Tempo und Kraft bleiben)">{offCount ? `${offCount} Spieler außerhalb der Stammposition` : 'Alle Starter auf ihrer Stammposition'}</span>
            <span className={leaders >= LEADER_CROWD ? 'warn' : ''} title="1 bis 2 Führungsspieler in der Startformation: +0,25 Moral. Ab 3 gibt es Reibereien: −0,25.">Führungsspieler: <b>{leaders}</b>{leaders === 0 ? ' (kein Bonus)' : leaders >= LEADER_CROWD ? ' · zu viele, Reibereien (−0,25 Moral)' : ' · +0,25 Moral'}</span>
          </div>
          <div className="lu-sort" role="group" aria-label="Sortieren nach">
            <small>Tribüne und ganzer Kader sortiert nach</small>
            {SORTS.map(([k, l]) => <button key={k} className={`ghost sm${sortBy === k ? ' on' : ''}`} aria-pressed={sortBy === k} onClick={() => { setSortBy(k); setOpen(o => ({ ...o, all: true })); }}>{l}</button>)}
          </div>
          {(() => {
            const secView = (sec: (typeof SECTIONS)[number]) => {
            if (sec.id === 'all') {
              const on = open.all, all = sorted(squad.players);
              return (
                <div className={`panel lu-group${on ? '' : ' shut'}`} key="all">
                  <button className="lu-sec" aria-expanded={on} onClick={() => setOpen(o => ({ ...o, all: !o.all }))}>
                    <span className="chev" aria-hidden="true">{on ? '▾' : '▸'}</span>
                    <h2>Ganzer Kader</h2>
                    <small>{all.length} Spieler · sortiert nach {SORTS.find(x => x[0] === sortBy)![1]}</small>
                  </button>
                  {on && (
                    <div className="tbl-wrap"><table className="tbl lu-all">
                      <thead><tr><th className="l">Spieler</th><th title="Stammposition">Pos.</th><th title="Nebenpositionen: kleiner Malus">Neben</th><th>Alter</th><th>Form</th><th>Stärke</th><th title="Vertrag bis 30. Juni">Vertrag</th><th>Marktwert</th><th>Platz</th></tr></thead>
                      <tbody>{all.map(p => {
                        const slot = lineup.indexOf(p.id), y = yearsOf(p.id), c = contractOf(p.id), v = valueOf(p);
                        return (
                          <tr key={p.id} className={slot >= 0 && slot < STARTERS ? 'me' : ''}>
                            <td className="l">{onPlayer ? <button className="linkish" onClick={() => onPlayer(p.id)}>{p.name}</button> : p.name}</td>
                            <td title={naturalPos(p)}>{POS_SHORT[p.natural]}</td>
                            <td>{altOf(p).map(n => POS_SHORT[n]).join(', ') || '–'}</td>
                            <td>{club?.dev[p.id]?.age ?? p.age ?? ''}</td>
                            <td>{p.form}</td>
                            <td><b>{strength(p)}</b></td>
                            <td>{c ? <>{onPlayer ? <button className="linkish" onClick={() => onPlayer(p.id, 'contract')} title={`Vertrag bis 30.6.${c.until}`}>{c.until}</button> : c.until}{y === 0 ? <em className="warn" title="Vertrag läuft zum Saisonende aus"> !</em> : null}</> : '–'}</td>
                            <td>{v !== null ? T(v) : '–'}</td>
                            <td>{slot < 0 ? 'Tribüne' : slot < STARTERS ? `Nr. ${slot + 1}` : 'Bank'}</td>
                          </tr>
                        );
                      })}</tbody>
                    </table></div>
                  )}
                </div>
              );
            }
            const ids = sec.id === 'res' ? sorted(reserves).map(p => p.id) : lineup.slice(sec.from, sec.to);
            if (!ids.length) return null;
            const on = open[sec.id], avg = Math.round(ids.reduce((a, id, k) => a + strengthAt(byId.get(id)!, sec.id === 'res' ? -1 : sec.from + k), 0) / ids.length);
            return (
              <div className={`panel lu-group${on ? '' : ' shut'}`} key={sec.id}>
                <button className="lu-sec" aria-expanded={on} onClick={() => setOpen(o => ({ ...o, [sec.id]: !o[sec.id] }))}>
                  <span className="chev" aria-hidden="true">{on ? '▾' : '▸'}</span>
                  <h2>{sec.title}</h2>
                  <small>{ids.length} Spieler · Ø Stärke {avg}</small>
                </button>
                {on && (sec.id === 'start'
                  ? <><h3 className="lu-sub">Forwards</h3><ul className="lu-list">{lineup.slice(0, 8).map((id, k) => row(id, k))}</ul>
                      <h3 className="lu-sub">Backs</h3><ul className="lu-list">{lineup.slice(8, STARTERS).map((id, k) => row(id, 8 + k))}</ul></>
                  : <ul className="lu-list">{ids.map((id, k) => row(id, sec.id === 'res' ? -1 : sec.from + k))}</ul>)}
              </div>
            );
            };
            const by = (id: SectionId) => secView(SECTIONS.find(x => x.id === id)!);
            // Bank und Tribüne rechts neben der Startaufstellung (auf schmalen Bildschirmen darunter), der ganze Kader darunter
            return <>
              <div className="lu-cols">
                <div className="lu-col">{by('start')}</div>
                <div className="lu-col">{by('bench')}{by('res')}</div>
              </div>
              {by('all')}
            </>;
          })()}
        </section>
        <aside>
          {onCaptain && club && cap && (() => {
            const votes = captainVote(club), elected = byId.get(cap.elected), now = byId.get(cap.id);
            const pickable = [...squad.players].sort((a, b) => votes.indexOf(a.id) - votes.indexOf(b.id));
            return (
              <div className="panel lu-cap">
                <h2>Kapitän</h2>
                <p><b>{now?.name}</b> {cap.imposed ? <small className="warn">von dir eingesetzt</small> : <small className="tag-m">von der Mannschaft gewählt</small>}</p>
                {cap.imposed && <p className="muted">Die Mannschaft hätte lieber {elected?.name}. Setzt du ihn wieder ein, steigt die Moral etwas.</p>}
                <label className="lu-cap-sel">Kapitän bestimmen <select value={cap.id} onChange={e => setCapMsg(onCaptain(e.target.value))}>
                  {pickable.map(p => <option key={p.id} value={p.id}>{p.name}{p.id === cap.elected ? ' (Wahl der Mannschaft)' : ''}</option>)}
                </select></label>
                <p className="muted">Die Mannschaft wählt nach Führungsstärke, Erfahrung, Disziplin, Übersicht und Alter. {cap.imposed ? '' : `Setzt du gegen ihren Willen einen anderen ein, sinkt die Moral: alle −${CAPTAIN_TEAM_MALUS}, ${elected?.name} −${CAPTAIN_SNUB_MALUS}.`}</p>
                {capMsg && <p className="sp-ok" role="status">{capMsg}</p>}
              </div>
            );
          })()}
          {onSaveTemplate && (() => {
            const list = club ? templatesOf(club) : [];
            const save = (n: string) => { onSaveTemplate(n); setTplName(''); };
            return (
              <div className="panel lu-tpl">
                <h2>Vorlagen</h2>
                <p className="muted">Die aktuelle Aufstellung unter einem Namen speichern. Beim Laden bleibt jeder auf seinem Platz, der noch im Kader und fit ist. Fehlende Spieler ersetzt der beste freie für die Position.</p>
                <form className="lu-tpl-new" onSubmit={e => { e.preventDefault(); if (tplName.trim()) save(tplName); }}>
                  <input value={tplName} maxLength={40} placeholder="Name, z. B. Stammformation" aria-label="Name der Vorlage" onChange={e => setTplName(e.target.value)} />
                  <button className="go sm" type="submit" disabled={!tplName.trim()}>Speichern</button>
                </form>
                <div className="lu-tpl-ideas">{TEMPLATE_IDEAS.filter(n => !list.some(t => t.name === n)).map(n => <button key={n} className="ghost sm" onClick={() => save(n)} title={`Aktuelle Aufstellung als „${n}“ speichern`}>+ {n}</button>)}</div>
                {list.length ? <ul className="lu-tpl-list">{list.map(t => {
                  const same = t.ids.length === lineup.length && t.ids.every((id, i) => id === lineup[i]);
                  return (
                    <li key={t.name}>
                      <b>{t.name}</b>{same && <small className="tag-m">aktiv</small>}
                      <span className="btns">
                        <button className="ghost sm" onClick={() => onLoadTemplate?.(t.name)} disabled={same}>Laden</button>
                        <button className="ghost sm" onClick={() => save(t.name)} title="Mit der aktuellen Aufstellung überschreiben">Überschreiben</button>
                        <button className="ghost sm" onClick={() => onDeleteTemplate?.(t.name)} aria-label={`Vorlage ${t.name} löschen`}>✕</button>
                      </span>
                    </li>
                  );
                })}</ul> : <p className="muted">Noch keine Vorlagen (höchstens {MAX_TEMPLATES}).</p>}
              </div>
            );
          })()}
          {chosen.length === 2
            ? <Compare a={chosen[0]} b={chosen[1]} slotA={slotOf(chosen[0].id)} slotB={slotOf(chosen[1].id)} onSwap={swap} onClear={() => setSel([])} />
            : <div className="panel"><h2>Vergleich</h2><p className="muted">{chosen.length === 1 ? `Die Werte von ${chosen[0].name} stehen direkt unter dem Namen. Wähle einen zweiten Spieler für den Vergleich.` : 'Klicke einen Spieler an, um seine Werte direkt unter dem Namen aufzuklappen. Mit einem zweiten Spieler erscheint hier der Vergleich.'}</p></div>}
          <div className="panel how">
            <h2>Form</h2>
            <p className="muted">Alle Werte stehen auf einer Skala von 1 bis 100. Die Form (1 bis 100) zeigt, wie gut ein Spieler gerade drauf ist, 50 ist normal. Sie wird hier angezeigt und hilft bei der Auswahl, ins Würfeln geht sie noch nicht ein.</p>
          </div>
        </aside>
      </main>
    </>
  );
}

/** Aufgeklappte Werte direkt unter dem angeklickten Spieler */
function PlayerDetails({ p, ovr, value, until }: { p: SquadPlayer; ovr: number; value?: number | null; until?: number }) {
  const bar = (label: string, v: number, max: number, txt?: string) => (
    <div className="st" key={label}><span>{label}</span><i><em style={{ width: `${(v / max) * 100}%` }} /></i><b>{txt ?? v}</b></div>
  );
  return (
    <div className="lu-detail">
      <p className="lu-form">Stammposition {naturalPos(p)} · <OvrChip v={ovr} /> · Form <FormChip form={p.form} /> · {p.ht} cm · {p.wt} kg{p.salary ? ` · Gehalt ${p.salary.toLocaleString('de-DE')} T€ pro Jahr` : ''} · ✋ {handText(p)} · 🦶 {footText(p)}</p>
      <p className="lu-form">Nebenposition: {altOf(p).map(n => POS_SHORT[n] + ' ' + slotLabel(n - 1)).join(', ') || 'keine'}{value != null ? ` · Marktwert ${T(value)}` : ''}{until ? ` · Vertrag bis 30.6.${until}` : ''}</p>
      <TraitList traits={p.traits} />
      {RATING_KEYS.map(k => ratingBar(p, k, bar))}
      {bar('Passweite', passRange(p), 40, `${passRange(p)} m`)}
      {bar('Kickweite', kickRange(p), 50, `${kickRange(p)} m`)}
    </div>
  );
}

function Compare({ a, b, slotA, slotB, onSwap, onClear }: { a: SquadPlayer; b: SquadPlayer; slotA: number; slotB: number; onSwap: () => void; onClear: () => void }) {
  const rows: { label: string; va: number; vb: number; max: number; min?: number; unit?: string }[] = [
    { label: 'Form', va: a.form, vb: b.form, max: 100 },
    { label: 'Größe', va: a.ht, vb: b.ht, min: 165, max: 205, unit: ' cm' },
    { label: 'Gewicht', va: a.wt, vb: b.wt, min: 70, max: 130, unit: ' kg' },
    ...RATING_KEYS.map(k => ({ label: STAT_LABELS[k], va: ratingOf(a, k), vb: ratingOf(b, k), max: 100 })),
    { label: 'Passweite', va: passRange(a), vb: passRange(b), max: 40, unit: ' m' },
    { label: 'Kickweite', va: kickRange(a), vb: kickRange(b), max: 50, unit: ' m' },
  ];
  const head = (p: SquadPlayer, slot: number) => (
    <div className="cmp-head">
      <span className={`num h${slot >= STARTERS || slot < 0 ? ' bench' : ''}`}>{slot < 0 ? '–' : slot + 1}</span>
      <strong>{p.name}</strong>
      <small>{slot < 0 ? 'Nicht im Kader' : slotLabel(slot)}</small>
      <small>Stamm: {naturalPos(p)}</small>
      <small>{handText(p)}, {footText(p)}</small>
    </div>
  );
  // Wie sähe es nach dem Tausch aus?
  const after = (p: SquadPlayer, slot: number) =>
    slot < 0 ? `${p.name} → nicht im Spieltagskader` : `${p.name} → Nr. ${slot + 1} ${slotLabel(slot)}${outOfPosition(p, slot) ? ` (${FIT_LABEL[slotFit(p, slot)]})` : ''}`;
  return (
    <div className="panel">
      <h2>Vergleich</h2>
      <div className="cmp-heads">{head(a, slotA)}<span className="vs">vs</span>{head(b, slotB)}</div>
      <div className="cmp">
        {rows.map(r => (
          <div className="cmp-row" key={r.label}>
            <b className={r.va > r.vb ? 'best' : ''}>{r.va}{r.unit}</b>
            <i className="l"><em style={{ width: `${pct(r.va, r)}%` }} /></i>
            <span>{r.label}</span>
            <i className="r"><em style={{ width: `${pct(r.vb, r)}%` }} /></i>
            <b className={r.vb > r.va ? 'best' : ''}>{r.vb}{r.unit}</b>
          </div>
        ))}
      </div>
      <p className="muted cmp-after">Nach dem Tausch:<br />{after(a, slotB)}<br />{after(b, slotA)}</p>
      <div className="btns">
        <button className="go" onClick={onSwap}>Spieler tauschen ⇄</button>
        <button className="ghost" onClick={onClear}>Auswahl aufheben</button>
      </div>
    </div>
  );
}
