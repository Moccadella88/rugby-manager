import { FullscreenButton } from './Fullscreen.tsx';
import { useMemo, useState } from 'react';
import { ManagerForm } from './ManagerForm.tsx';
import { OfferCard } from './OfferCard.tsx';
import {
  parseRoster, rosterTemplate, teamById, type RosterResult, CUSTOM_TEAM, RuleError, cleanClubDraft, foundClub, registerTeam, type ClubDraft,
  COUNTRIES, KIT_COLORS, natFlag, bottomTier, countryById, leagueSquad, squadStrength, tierChoices, careerOffers, createManager, type CountryId, type NewGame, type MgrInput, type MgrOffer,
} from '@rugby/shared';
import { loadRoster, saveRoster } from './storage.ts';
import { ClubForm, PlayerEditor, StartEditor } from './StartEditor.tsx';
import { CYCLE_LABEL, IS_TEST, SLOTS, deleteSave, exportCurrent, exportName, listSaves, type AutoCycle, type Settings, type SlotId } from './storage.ts';

type View = 'main' | 'new' | 'load' | 'save' | 'settings' | 'file' | 'roster' | 'editor';

interface Props {
  /** Aus dem laufenden Spiel geöffnet: „Zurück zum Spiel“ und „Spiel speichern“ */
  inGame: boolean;
  /** Es gibt einen laufenden Spielstand (Weiterspielen) */
  hasCurrent: boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onContinue: () => void;
  onNew: (ng: NewGame, mgr: MgrInput) => string | null;
  /** Echte Karriere: Profil und unterschriebenes Angebot */
  onCareer: (mgr: MgrInput, offer: MgrOffer) => string | null;
  onLoad: (slot: SlotId) => string | null;
  onSave: (slot: SlotId) => string | null;
  /** Spielstand aus einer Datei oder eingefügtem Text übernehmen */
  onImport: (text: string) => string | null;
}

const fmtTime = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** Startbildschirm: Neues Spiel, Spiel laden, Einstellungen (im Spiel auch Speichern und Zurück) */
export function StartScreen(p: Props) {
  const [view, setView] = useState<View>('main');
  const [note, setNote] = useState<string | null>(null);
  const go = (v: View) => { setNote(null); setView(v); };
  return (
    <main className="start" aria-label="Hauptmenü">
      <FullscreenButton className="start-fs" />
      <div className="start-box">
        <h1 className="start-title">Rugby-Manager</h1>
        {view === 'main' && (
          <div className="start-menu">
            {p.inGame && <button className="go" onClick={p.onContinue}>Zurück zum Spiel ▸</button>}
            {!p.inGame && p.hasCurrent && <button className="go" onClick={p.onContinue}>Weiterspielen ▸</button>}
            <button onClick={() => go('new')}>Neues Spiel</button>
            <button onClick={() => go('load')}>Spiel laden</button>
            {p.inGame && <button onClick={() => go('save')}>Spiel speichern</button>}
            <button onClick={() => go('file')}>Spielstand als Datei</button>
            <button onClick={() => go('roster')}>Eigene Kader importieren</button>
            {!p.inGame && <button onClick={() => go('editor')}>Editor: Spieler bearbeiten</button>}
            <button onClick={() => go('settings')}>Einstellungen</button>
            <p className="start-ver">{IS_TEST ? 'Testversion: Änderungen zum Ausprobieren, eigener Speicher' : 'Spielversion'}</p>
          </div>
        )}
        {view !== 'main' && <button className="ghost back" onClick={() => go('main')}>← Zurück</button>}
        {note && <p className="start-note" role="status">{note}</p>}
        {view === 'new' && <NewGameView hasCurrent={p.hasCurrent} onStart={(ng, mi) => { const err = p.onNew(ng, mi); if (err) setNote(err); }} onCareer={(mi, o) => { const err = p.onCareer(mi, o); if (err) setNote(err); }} />}
        {view === 'load' && <SlotList mode="load" onPick={slot => { const err = p.onLoad(slot); if (err) setNote(err); }} />}
        {view === 'save' && <SlotList mode="save" onPick={slot => { const err = p.onSave(slot); setNote(err ?? `Gespeichert in Platz ${slot}.`); }} />}
        {view === 'settings' && <SettingsView s={p.settings} onChange={p.onSettings} />}
        {view === 'roster' && <RosterView />}
        {view === 'editor' && !p.inGame && <StartEditor />}
        {view === 'file' && <FileView hasCurrent={p.hasCurrent || p.inGame} onImport={text => { const err = p.onImport(text); if (err) setNote(err); }} />}
        {view === 'main' && <p className="start-credit">Flaggen: <a href="https://github.com/twitter/twemoji" target="_blank" rel="noreferrer">Twemoji</a> (CC-BY 4.0)</p>}
      </div>
    </main>
  );
}

function SlotList({ mode, onPick }: { mode: 'load' | 'save'; onPick: (slot: SlotId) => void }) {
  const [saves, setSaves] = useState(listSaves);
  const slots: SlotId[] = mode === 'load' ? ['auto', ...SLOTS] : [...SLOTS];
  return (
    <div className="panel slots">
      <h2>{mode === 'load' ? 'Spiel laden' : 'Spiel speichern'}</h2>
      <ul>
        {slots.map(id => {
          const sv = saves[id];
          return (
            <li key={id} className={sv ? '' : 'empty'}>
              <div className="slot-info">
                <b>{id === 'auto' ? 'Automatisch gespeichert' : `Platz ${id}`}</b>
                <small>{sv ? `${sv.label} · gespeichert ${fmtTime(sv.savedAt)}` : 'leer'}</small>
              </div>
              {mode === 'load'
                ? <>{sv && <button className="go" onClick={() => onPick(id)}>Laden</button>}{sv && <button className="ghost" onClick={() => { deleteSave(id); setSaves(listSaves()); }}>Löschen</button>}</>
                : <button className="go" onClick={() => { onPick(id); setSaves(listSaves()); }}>{sv ? 'Überschreiben' : 'Hier speichern'}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SettingsView({ s, onChange }: { s: Settings; onChange: (s: Settings) => void }) {
  return (
    <div className="panel">
      <h2>Einstellungen</h2>
      <label className="set-row"><input type="checkbox" checked={s.autosave} onChange={e => onChange({ ...s, autosave: e.target.checked })} /> Automatisch speichern</label>
      <label className="set-row">Zyklus
        <select value={s.cycle} disabled={!s.autosave} onChange={e => onChange({ ...s, cycle: e.target.value as AutoCycle })}>
          {(Object.keys(CYCLE_LABEL) as AutoCycle[]).map(k => <option key={k} value={k}>{CYCLE_LABEL[k]}</option>)}
        </select>
      </label>
      <p className="muted">Gespeichert wird in den Platz „Automatisch gespeichert“. Deine fünf eigenen Speicherplätze bleiben unberührt.</p>
    </div>
  );
}

function NewGameView({ hasCurrent, onStart, onCareer }: { hasCurrent: boolean; onStart: (ng: NewGame, mi: MgrInput) => void; onCareer: (mi: MgrInput, o: MgrOffer) => void }) {
  const [mode, setMode] = useState<'takeover' | 'found' | 'career' | null>(null);
  /** Gewähltes Spiel, wartet auf das Managerprofil */
  const [pending, setPending] = useState<NewGame | null>(null);
  /** Echte Karriere: Profil und Angebote */
  const [career, setCareer] = useState<{ mi: MgrInput; offers: MgrOffer[] } | null>(null);
  const [country, setCountry] = useState<CountryId>('fr');
  const [tier, setTier] = useState(1);
  const [team, setTeam] = useState<string | null>(null);
  const [replace, setReplace] = useState<string | null>(null);
  const [club, setClubDraft] = useState<ClubDraft>({ name: '', short: '', city: '', stadium: '', capacity: 1000, color: 0, cup: '' });
  const [foundErr, setFoundErr] = useState<string | null>(null);
  /** Mannschaft gewählt: neuen Verein vorläufig anlegen (für den Kader im Editor), alte Editor-Änderungen am eigenen Verein verwerfen */
  const startFound = (id: string) => {
    const base = foundClub({ name: 'Neuer Verein', city: 'Neustadt', color: 0, country });
    registerTeam(base);
    const all = { ...(loadRoster() ?? {}) };
    if (all[CUSTOM_TEAM]) { delete all[CUSTOM_TEAM]; saveRoster(Object.keys(all).length ? all : null); }
    setClubDraft({ name: '', short: '', city: '', stadium: '', capacity: base.capacity, color: 0, cup: '' });
    setFoundErr(null); setReplace(id);
  };
  const c = countryById(country);
  const choices = useMemo(() => tierChoices(country, tier).map(t => ({ t, str: Math.round(squadStrength(leagueSquad(t.id)).overall) })).sort((a, b) => b.str - a.str), [country, tier]);
  const warn = hasCurrent ? <p className="muted">Das laufende Spiel wird ersetzt. Speichere es vorher, wenn du es behalten willst.</p> : null;
  const countryPick = (
    <div className="ng-countries" role="group" aria-label="Land">
      {COUNTRIES.map(x => (
        <button key={x.id} className={country === x.id ? 'on' : ''} aria-pressed={country === x.id} aria-label={x.name} title={`${x.name}: ${x.tiers.length} Liga${x.tiers.length === 1 ? '' : 's'}, Weltranglistenplatz ${x.rank}`}
          onClick={() => { setCountry(x.id); setTier(mode === 'found' ? bottomTier(x) : 1); setTeam(null); setReplace(null); }}>
          <span className="flag" aria-hidden="true">{natFlag(x.id)}</span>
          <span className="cn">{x.name}</span>
          <small>{x.tiers.length} Liga{x.tiers.length === 1 ? '' : 's'} · WR {x.rank}</small>
        </button>
      ))}
    </div>
  );
  if (pending) return <ManagerForm cta="Spiel starten ▸" onBack={() => setPending(null)} onDone={mi => onStart(pending, mi)} />;
  if (mode === 'career' && !career) return <ManagerForm cta="Angebote ansehen ▸" onBack={() => setMode(null)} onDone={mi => {
    try { const m = createManager(mi, '2026-07-20'); setCareer({ mi, offers: careerOffers(m, '2026-07-20', Math.floor(Math.random() * 2 ** 31)) }); } catch { /* Eingaben prüft das Formular */ }
  }} />;
  if (mode === 'career' && career) {
    const m = createManager(career.mi, '2026-07-20');
    return (
      <div className="panel ng">
        <h2>Angebote für {m.name}</h2>
        <p className="muted">Diese Vereine interessieren sich für dich, passend zu deinem Profil. Nimm an oder verhandle über Gehalt, Laufzeit und Prämien (höchstens drei Runden, dann zieht der Verein zurück).</p>
        {warn}
        <ul className="mg-offers">{career.offers.map(o => <OfferCard key={o.id} m={m} offer={o} onChange={x => setCareer(c => c && ({ ...c, offers: c.offers.map(y => y.id === x.id ? x : y) }))} onSign={x => onCareer(career.mi, x)} />)}</ul>
        <div className="btns"><button className="ghost" onClick={() => setCareer(null)}>Profil ändern</button><button className="ghost" onClick={() => { setCareer(null); setMode(null); }}>Anderer Spielmodus</button></div>
      </div>
    );
  }
  if (!mode) return (
    <div className="ng-modes">
      <button className="panel ng-mode" onClick={() => setMode('takeover')}><b>Verein übernehmen</b><span>Übernimm einen bestehenden Verein in einer von 31 Ligen in 16 Ländern: die Top 15 der Weltrangliste und Deutschland.</span></button>
      <button className="panel ng-mode" onClick={() => { setMode('found'); setTier(bottomTier(c)); }}><b>Eigenen Verein gründen</b><span>Du wählst die Mannschaft der untersten Liga, die dein Verein ersetzt, und passt Verein und Spieler im Editor an.</span></button>
      <button className="panel ng-mode" onClick={() => setMode('career')}><b>Echte Karriere</b><span>Du legst dein Profil an und bekommst Angebote passend zu deinen Fähigkeiten. Das Präsidium hat Erwartungen: Wer sie verfehlt, fliegt. Gute Arbeit bringt Angebote größerer Vereine.</span></button>
    </div>
  );
  if (mode === 'takeover') return (
    <div className="panel ng">
      <h2>Verein übernehmen</h2>
      {countryPick}
      <div className="seg" role="group" aria-label="Liga">
        {c.tiers.map((t, i) => <button key={t.name} className={tier === i + 1 ? 'on' : ''} aria-pressed={tier === i + 1} onClick={() => { setTier(i + 1); setTeam(null); }}>{t.name}</button>)}
      </div>
      <ul className="ng-teams">
        {choices.map(({ t, str }) => (
          <li key={t.id}>
            <button className={team === t.id ? 'on' : ''} aria-pressed={team === t.id} onClick={() => setTeam(t.id)}>
              <span className="crest" style={{ background: t.color }} aria-hidden="true">{t.short}</span>
              <span className="ng-name"><b>{t.name}</b><small>{t.stadium}, {t.capacity.toLocaleString('de-DE')} Plätze</small></span>
              <span className="ovr">Stärke {str}</span>
            </button>
          </li>
        ))}
      </ul>
      {warn}
      <div className="btns"><button className="go" disabled={!team} onClick={() => team && setPending({ mode: 'takeover', country, tier, team })}>Weiter: Managerprofil ▸</button><button className="ghost" onClick={() => setMode(null)}>Anderer Spielmodus</button></div>
    </div>
  );
  // Eigenen Verein gründen: erst die Mannschaft wählen, die ersetzt wird, dann Verein und Spieler im Editor anpassen
  const bt = bottomTier(c);
  const replaceChoices = tierChoices(country, bt);
  if (!replace) return (
    <div className="panel ng">
      <h2>Eigenen Verein gründen</h2>
      {countryPick}
      <p className="muted">Dein Verein startet in der {c.tiers[bt - 1].name} ({c.name}), der untersten Spielklasse, und ersetzt dort eine Mannschaft. Wähle sie aus; danach passt du im Editor deinen Verein und seine Spieler an.</p>
      <ul className="ng-teams" aria-label="Zu ersetzende Mannschaft">
        {replaceChoices.map(t => (
          <li key={t.id}>
            <button onClick={() => startFound(t.id)}>
              <span className="crest" style={{ background: t.color }} aria-hidden="true">{t.short}</span>
              <span className="ng-name"><b>{t.name}</b><small>{t.city} · {t.stadium}, {t.capacity.toLocaleString('de-DE')} Plätze</small></span>
              <span className="ovr">ersetzen ▸</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="btns"><button className="ghost" onClick={() => setMode(null)}>Anderer Spielmodus</button></div>
    </div>
  );
  return (
    <div className="panel ng ed-start">
      <h2>Eigenen Verein gründen: Editor</h2>
      <p className="muted">Dein Verein ersetzt {teamById(replace).name} in der {c.tiers[bt - 1].name}. Passe Verein und Spieler an und gehe dann weiter zum Managerprofil.</p>
      <h3>Verein</h3>
      <ClubForm value={club} onChange={setClubDraft} cup={false} />
      <h3>Spieler</h3>
      <PlayerEditor key={`usr-${country}-${replace}`} team={CUSTOM_TEAM} note="Der Kader deines neuen Vereins. Änderungen gelten für dieses neue Spiel." />
      {foundErr && <p className="tr-err" role="alert">{foundErr}</p>}
      {warn}
      <div className="btns">
        <button className="go" onClick={() => {
          try {
            const d = cleanClubDraft(club);
            setFoundErr(null);
            setPending({ mode: 'found', club: { name: d.name, short: d.short, city: d.city, color: d.color, country, replace, stadium: d.stadium, capacity: d.capacity } });
          } catch (e) { setFoundErr(e instanceof RuleError ? e.message : 'Bitte die Vereinsdaten prüfen.'); }
        }}>Weiter: Managerprofil ▸</button>
        <button className="ghost" onClick={() => setReplace(null)}>Andere Mannschaft ersetzen</button>
        <button className="ghost" onClick={() => { setReplace(null); setMode(null); }}>Anderer Spielmodus</button>
      </div>
    </div>
  );
}


/** Spielstand als Datei: herunterladen oder kopieren, aus Datei oder eingefügtem Text laden */
function FileView({ hasCurrent, onImport }: { hasCurrent: boolean; onImport: (text: string) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const text = useMemo(() => (hasCurrent ? exportCurrent() : null), [hasCurrent]);
  const download = () => {
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = exportName(); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMsg('Download gestartet. Klappt er hier nicht, nimm „Kopieren“ und speichere den Text zum Beispiel in einer Notiz.');
  };
  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setMsg(`Spielstand kopiert (${Math.round(text.length / 1024)} KB). Füge ihn in der anderen Version unter „Spielstand laden“ ein.`); }
    catch { setMsg('Kopieren wurde vom Browser blockiert. Markiere den Text im Feld unten und kopiere ihn von Hand.'); }
  };
  const file = async (f: File | undefined) => { if (f) onImport(await f.text()); };
  return (
    <div className="panel slots file-io">
      <h2>Spielstand als Datei</h2>
      <h3>Sichern</h3>
      {text ? (
        <>
          <p className="muted">Der laufende Stand mit Verein, Saison, Finanzen, Jugend und Aufstellung.</p>
          <div className="pd-links">
            <button className="go" onClick={download}>Als Datei herunterladen</button>
            <button className="ghost" onClick={() => void copy()}>Kopieren</button>
          </div>
          <textarea readOnly value={text} rows={3} aria-label="Spielstand als Text" onFocus={e => e.currentTarget.select()} />
        </>
      ) : <p className="muted">Es läuft noch kein Spiel.</p>}
      {msg && <p className="start-note" role="status">{msg}</p>}
      <h3>Spielstand laden</h3>
      <p className="muted">Ersetzt das laufende Spiel. Speichere es vorher, wenn du es behalten willst.</p>
      <label className="ghost file-pick">Datei wählen<input type="file" accept=".json,application/json,text/plain" onChange={e => void file(e.target.files?.[0])} /></label>
      <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={3} placeholder="… oder kopierten Spielstand hier einfügen" aria-label="Spielstand einfügen" />
      <button className="go" disabled={!paste.trim()} onClick={() => onImport(paste)}>Eingefügten Spielstand laden</button>
    </div>
  );
}

/** Eigene Kader: Datei (JSON oder CSV) laden, prüfen, übernehmen; Vorlage einer Liga herunterladen */
function RosterView() {
  const [res, setRes] = useState<RosterResult | null>(null);
  const [cur, setCur] = useState(() => loadRoster());
  const [paste, setPaste] = useState('');
  const [country, setCountry] = useState<CountryId>('fr');
  const [tier, setTier] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const c = countryById(country);
  const check = (text: string) => { setMsg(null); setRes(parseRoster(text)); };
  const file = async (f: File | undefined) => { if (f) check(await f.text()); };
  const download = () => {
    const url = URL.createObjectURL(new Blob([rosterTemplate(country, tier)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `kader-${country}${tier}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const apply = () => {
    if (!res) return;
    const all = { ...(cur ?? {}), ...res.clubs };
    if (!saveRoster(all)) { setMsg('Der Speicher des Browsers ist voll.'); return; }
    setCur(all); setRes(null); setPaste('');
    setMsg(`Übernommen: ${Object.keys(res.clubs).length} Vereine. Die Seite lädt neu, damit alle Kader neu aufgebaut werden.`);
    setTimeout(() => location.reload(), 1200);
  };
  return (
    <div className="panel slots file-io">
      <h2>Eigene Kader importieren</h2>
      <p className="muted">Alle Spieler im Spiel sind erfunden. Hier kannst du eine eigene Datei mit Vereinen und Spielern laden (JSON oder CSV). Sie bleibt nur in diesem Browser und gilt für Gegner, Transfermarkt und neue Spiele. Der Kader deines laufenden Vereins bleibt, wie er ist; für ihn gilt der Import ab einem neuen Spiel.</p>
      <h3>Vorlage</h3>
      <p className="muted">Die Vorlage enthält die Vereine einer Liga mit ihren Kadern. Ändere Namen, Positionen (1–15), Alter, Nation (Kürzel wie fr, nz, za) und Stärke (20–99); mit „name“ und „kurz“ kannst du auch den Verein umbenennen. Die Spalte „verein“ bleibt, wie sie ist.</p>
      <div className="pd-links">
        <select value={country} onChange={e => { setCountry(e.target.value as CountryId); setTier(1); }} aria-label="Land">{COUNTRIES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select value={tier} onChange={e => setTier(Number(e.target.value))} aria-label="Liga">{c.tiers.map((t, i) => <option key={t.name} value={i + 1}>{t.name}</option>)}</select>
        <button className="ghost" onClick={download}>Vorlage herunterladen</button>
      </div>
      <h3>Datei laden</h3>
      <input type="file" accept=".json,.csv,.txt,application/json,text/csv" onChange={e => void file(e.target.files?.[0])} />
      <textarea className="file-paste" rows={4} placeholder="… oder Inhalt hier einfügen" value={paste} onChange={e => setPaste(e.target.value)} />
      {paste.trim() && <div className="pd-links"><button className="ghost" onClick={() => check(paste)}>Prüfen</button></div>}
      {res && (
        <div>
          <p>{Object.keys(res.clubs).length} Vereine, {res.players} Spieler erkannt.</p>
          {res.errors.length > 0 && <details open><summary className="tr-err">{res.errors.length} Fehler (werden übersprungen)</summary><ul>{res.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul></details>}
          {res.warnings.length > 0 && <details><summary>{res.warnings.length} Hinweise</summary><ul>{res.warnings.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul></details>}
          {Object.keys(res.clubs).length > 0 && <div className="pd-links"><button className="go" onClick={apply}>Übernehmen</button></div>}
        </div>
      )}
      {cur && Object.keys(cur).length > 0 && (
        <>
          <h3>Aktiver Import</h3>
          <p className="muted">{Object.entries(cur).filter(([id]) => id !== CUSTOM_TEAM).map(([id, x]) => { try { return x.name ?? teamById(id).name; } catch { return id; } }).join(', ')}</p>
          <div className="pd-links"><button className="ghost" onClick={() => { saveRoster(null); setCur(null); setMsg('Import entfernt. Die Seite lädt neu.'); setTimeout(() => location.reload(), 1200); }}>Import entfernen</button></div>
        </>
      )}
      {msg && <p className="start-note" role="status">{msg}</p>}
    </div>
  );
}
