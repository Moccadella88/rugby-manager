import { Newspaper } from '../media/Newspaper.tsx';
import { Celebration } from './Celebration.tsx';
import { useEffect, useRef, useState } from 'react';
import { PlayerLink, TeamLink, useInfo } from '../info/InfoPanels.tsx';
import { NavIcon, type NavIconName } from './NavIcon.tsx';
import { FullscreenButton } from '../game/Fullscreen.tsx';
import { teamsOf, tables, groupOf,
  SLOTS, STAGE_LABEL, fixtureLabel, WEEKDAYS, addDays, daySessions, AREA_LABEL, plannedOn, planLabel, ROLE_TEXT, sessionLabel, sessionContent, drillKey, type Area, dueFixture, formOf, isUserFixture, longDate, matchPreview, nextUserFixture, shortDate, table, teamById, weekStart, weekday, zone,
  type Club, type Fixture, type MatchPreview, type Season, type SeasonEvent, type TeamPreview,
  MATCH_MINUTES,
} from '@rugby/shared';

export type ManagerPage = 'season' | 'year' | 'table' | 'fixtures' | 'lineup' | 'training' | 'preview' | 'finance' | 'player' | 'youth' | 'stadium' | 'staff' | 'stats' | 'career';

/** Unterpunkt der Navigation: eine Managerseite, bei Finanzen mit Reiter */
export type NavItem = { page: ManagerPage; fin?: FinanceTabId; label: string; icon: NavIconName };
export type FinanceTabId = 'overview' | 'sponsors' | 'contracts' | 'offers' | 'transfers' | 'market' | 'loans' | 'planning';
export type AreaId = 'saison' | 'team' | 'transfer' | 'verein' | 'karriere';

/**
 * Fünf Bereiche statt zwölf gleichrangiger Knöpfe (UX: Gruppen nach Aufgabe, höchstens sechs Unterpunkte je Bereich).
 * Transfers sind ein eigener Bereich, weil sie zum Kader gehören, nicht zur Buchhaltung.
 */
export const AREAS: { id: AreaId; label: string; short: string; icon: NavIconName; items: NavItem[] }[] = [
  { id: 'saison', label: 'Saison', short: 'Saison', icon: 'season', items: [
    { page: 'season', label: 'Kalender', icon: 'season' }, { page: 'year', label: 'Jahresplan', icon: 'year' },
    { page: 'fixtures', label: 'Spielplan', icon: 'fixtures' }, { page: 'table', label: 'Tabelle', icon: 'table' }, { page: 'stats', label: 'Statistik', icon: 'stats' }] },
  { id: 'team', label: 'Mannschaft', short: 'Team', icon: 'lineup', items: [
    { page: 'lineup', label: 'Kader', icon: 'lineup' }, { page: 'training', label: 'Training', icon: 'training' }, { page: 'youth', label: 'Jugend', icon: 'youth' }] },
  { id: 'transfer', label: 'Transfers', short: 'Transfers', icon: 'transfer', items: [
    { page: 'finance', fin: 'offers', label: 'Angebote', icon: 'transfer' }, { page: 'finance', fin: 'transfers', label: 'Transfermarkt', icon: 'transfer' },
    { page: 'finance', fin: 'market', label: 'Transferliste', icon: 'transfer' }, { page: 'finance', fin: 'loans', label: 'Leihen', icon: 'transfer' },
    { page: 'finance', fin: 'contracts', label: 'Verträge', icon: 'transfer' }, { page: 'finance', fin: 'planning', label: 'Kaderplanung', icon: 'transfer' }] },
  { id: 'verein', label: 'Verein', short: 'Verein', icon: 'stadium', items: [
    { page: 'finance', fin: 'overview', label: 'Finanzen', icon: 'finance' }, { page: 'finance', fin: 'sponsors', label: 'Sponsoren', icon: 'finance' },
    { page: 'stadium', label: 'Stadion', icon: 'stadium' }, { page: 'staff', label: 'Mitarbeiter', icon: 'staff' }] },
  { id: 'karriere', label: 'Karriere', short: 'Karriere', icon: 'career', items: [{ page: 'career', label: 'Karriere', icon: 'career' }] },
];

/** Bereich einer Seite (Spielerseite: Bereich der Seite, von der man kam) */
export function areaOf(page: ManagerPage, fin?: FinanceTabId, back?: ManagerPage): AreaId {
  if (page === 'player') return back && back !== 'player' ? areaOf(back, fin) : 'team';
  if (page === 'preview') return 'saison';
  for (const a of AREAS) if (a.items.some(i => i.page === page && (!i.fin || !fin || i.fin === fin))) return a.id;
  return 'saison';
}

const isOn = (i: NavItem, page: ManagerPage, fin?: FinanceTabId) => i.page === page && (!i.fin || i.fin === fin);

/** Zuletzt besuchter Unterpunkt je Bereich: Ein Klick auf den Bereich führt dorthin zurück */
const lastIn = new Map<AreaId, NavItem>();

/**
 * Navigation zwischen den Managerseiten: oben die Bereiche (am Handy unten als Leiste), darunter die Unterpunkte
 * des aktiven Bereichs. Der Spieltag-Knopf bleibt immer sichtbar, Angebote zeigen eine Zahl.
 */
export function ManagerNav({ page, fin, back, onPage, onFinance, season, onMenu, offers = 0 }: { page: ManagerPage; fin?: FinanceTabId; back?: ManagerPage; onPage: (p: ManagerPage) => void; onFinance?: (t: FinanceTabId) => void; season: Season; onMenu?: () => void; offers?: number }) {
  const due = dueFixture(season);
  const area = areaOf(page, fin, back), cur = AREAS.find(a => a.id === area)!;
  const go = (i: NavItem) => { lastIn.set(AREAS.find(a => a.items.includes(i))!.id, i); if (i.fin && onFinance) onFinance(i.fin); else onPage(i.page); };
  const curItem = cur.items.find(i => isOn(i, page, fin));
  if (curItem) lastIn.set(area, curItem);
  // Tastatur (Computer): 1 bis 5 wechseln den Bereich, S öffnet den Spieltag; nicht beim Tippen in Feldern
  const goRef = useRef<(k: string) => void>(() => undefined);
  goRef.current = k => {
    const i = Number(k) - 1;
    if (i >= 0 && i < AREAS.length) go(lastIn.get(AREAS[i].id) ?? AREAS[i].items[0]);
    else if ((k === 's' || k === 'S') && due) onPage('preview');
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || document.querySelector('[aria-modal="true"]')) return;
      goRef.current(e.key);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const badge = (n: number) => n > 0 ? <span className="nav-badge" aria-label={`${n} neu`}>{n}</span> : null;
  return (
    <>
      <nav className="mnav" aria-label="Bereiche">
        {onMenu && <button className="menu-btn" onClick={onMenu} title="Hauptmenü: Speichern, Laden, Einstellungen, neues Spiel" aria-label="Hauptmenü">☰</button>}
        <b className="mnav-title" aria-hidden="true">{cur.label}</b>
        <div className="mnav-areas">
          {AREAS.map(a => (
            <button key={a.id} className={area === a.id ? 'on' : ''} aria-current={area === a.id ? 'true' : undefined} title={`${a.label}: ${a.items.map(i => i.label).join(', ')} (Taste ${AREAS.indexOf(a) + 1})`} onClick={() => go(lastIn.get(a.id) ?? a.items[0])}>
              <NavIcon name={a.icon} /><span className="lbl-l">{a.label}</span><span className="lbl-s">{a.short}</span>{a.id === 'transfer' && badge(offers)}
            </button>
          ))}
        </div>
        {due && <button className={`go${page === 'preview' ? ' on' : ''}`} onClick={() => onPage('preview')} title="Zur Spielvorschau: Aufstellung prüfen und anpfeifen (Taste S)"><NavIcon name="whistle" /><span>Spieltag ▸</span></button>}
        <FullscreenButton className="nav-fs" />
      </nav>
      {cur.items.length > 1 && (
        <nav className="msub" aria-label={cur.label} ref={el => { el?.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>
          {page === 'preview' && <button className="on" aria-current="page" onClick={() => onPage('preview')}>Spielvorschau</button>}
          {cur.items.map(i => {
            const on = isOn(i, page, fin) || (page === 'player' && i.page === back);
            return <button key={i.label} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => go(i)}>{i.label}{i.fin === 'offers' && badge(offers)}</button>;
          })}
        </nav>
      )}
    </>
  );
}

/** Wappen: Kürzel auf der Vereinsfarbe */
export function Crest({ id, big }: { id: string; big?: boolean }) {
  const t = teamById(id), ctx = useInfo();
  if (!ctx) return <span className={`crest${big ? ' big' : ''}`} style={{ background: t.color }} aria-hidden="true">{t.short}</span>;
  return <span className={`crest click${big ? ' big' : ''}`} style={{ background: t.color }} role="button" tabIndex={-1} title={`Übersicht: ${t.name}`}
    onClick={e => { e.stopPropagation(); ctx.open({ kind: 'team', id }); }}>{t.short}</span>;
}

const resultText = (f: Fixture) => (f.result ? `${f.result.h}:${f.result.a}` : '–:–');

const ICON: Record<SeasonEvent['kind'], string> = { match: '🏉', results: '📋', training: '🏋', player: '👤', stage: '🏆', info: 'ℹ' };

/** Ein Ereignis als Karte (in der Liste und im Pausenfenster) */
function EventCard({ e, onGo, autoPaper }: { e: SeasonEvent; onGo?: () => void; autoPaper?: boolean }) {
  const ctx = useInfo();
  const [read, setRead] = useState(!!(autoPaper && e.paper));
  // Betroffene eigene Spieler: direkt zu Details und Vertrag, bei Angeboten auch zum Angebot
  const own = ctx ? (e.players ?? []).map(id => ctx.club.squad.players.find(p => p.id === id)).filter(p => !!p) : [];
  const offer = /^Angebot|Ausstiegsklausel|Vorvertrag| will /.test(e.title);
  const go = (f: () => void) => () => { onGo?.(); f(); };
  return (
    <div className={`ev ev-${e.kind}`}>
      <span className="ev-ic" aria-hidden="true">{ICON[e.kind]}</span>
      <div>
        <b>{e.title}</b> <small>{shortDate(e.date)}</small>
        {e.mood && <Celebration mood={e.mood} color={ctx ? teamById(ctx.season.user).color : undefined} team={ctx ? teamById(ctx.season.user).name : undefined} />}
        <p className="ev-text">{e.text}</p>
        {e.effect && <p className="ev-eff">{e.effect}</p>}
        {e.paper && <p className="ev-acts"><button className="ghost sm" onClick={() => setRead(true)}>📰 Zeitung aufschlagen ▸</button></p>}
        {e.paper && read && <Newspaper paper={e.paper} onClose={() => setRead(false)} />}
        {ctx && own.length > 0 && (
          <p className="ev-acts">
            {own.slice(0, 3).map(p => (
              <span key={p.id}>
                <button className="ghost sm" onClick={go(() => ctx.onOwnPlayer(p.id))}>{own.length > 1 ? `${p.name} ▸` : 'Spielerdetails ▸'}</button>
                <button className="ghost sm" onClick={go(() => ctx.onOwnPlayer(p.id, 'contract'))}>Vertrag ▸</button>
              </span>
            ))}
            {offer && ctx.onOffers && <button className="ghost sm" onClick={go(ctx.onOffers)}>Angebot ansehen ▸</button>}
          </p>
        )}
      </div>
    </div>
  );
}

/** Mannschaftseinheiten eines Tages, die sich als Minispiel spielen lassen (nicht leicht, kein Einzeltraining) */
export function drillSessions(club: Club, date: string): { slot: number; index: number; area: Area; factor?: number }[] {
  const dow = weekday(date);
  return daySessions(club, dow).flatMap(x => {
    const sc = sessionContent(club, x.index);
    return sc.kind === 'team' && sc.unit !== 'light' && sc.unit !== 'regen' ? [{ slot: x.slot, index: x.index, area: sc.unit, factor: club.drills?.[drillKey(dow, x.index)] }] : [];
  });
}

interface SeasonProps {
  season: Season;
  club: Club;
  running: boolean;
  /** Ereignisse, die den Ablauf angehalten haben */
  popup: SeasonEvent[];
  error: string | null;
  onRun: () => void;
  onStop: () => void;
  onDay: () => void;
  onClosePopup: () => void;
  onPreview: () => void;
  onNewSeason: () => void;
  /** Trainingseinheit als Minispiel spielen (Wochentag, Nummer der Einheit, Bereich, Datum) */
  onDrill?: (dow: number, index: number, area: Area, date: string) => void;
  /** Ablauf vor jedem Trainingstag anhalten, damit man die Einheiten selbst spielen kann */
  drillStop?: boolean;
  onDrillStop?: (v: boolean) => void;
}

/**
 * Kalender: aktuelle Woche Tag für Tag mit Training, Spieltag und Ereignissen,
 * Steuerung (Woche starten, Stopp, nächster Tag), Nachrichten und Tabellenausschnitt.
 */
export function SeasonView({ season, club, running, popup, error, onRun, onStop, onDay, onClosePopup, onPreview, onNewSeason, onDrill, drillStop, onDrillStop }: SeasonProps) {
  const due = dueFixture(season), next = nextUserFixture(season);
  const mon = weekStart(weekday(season.date) === 6 && !running ? addDays(season.date, 1) : season.date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const tbl = table(season), myPos = tbl.findIndex(r => r.team === season.user) + 1;
  // Tägliches Training steht schon im Kalender; in den Nachrichten nur Wochenberichte und Verletzungen
  const daily = (e: { kind: string; title: string }) => e.kind === 'training' && e.title === 'Training';
  const news = [...season.events].filter(e => !daily(e)).reverse().slice(0, 14);
  const injured = Object.values(club.dev).filter(d => d.injury).length;
  return (
    <>
      <header className="top">
        <div className="ttl"><h1>{longDate(season.date)}</h1><p>{teamById(season.user).name} · {season.league?.name ?? 'Élite 1'} · Saison {season.label} · {tbl[myPos - 1].played ? `Platz ${myPos}` : 'Saisonstart'} · {injured ? `${injured} verletzt` : 'alle fit'}</p></div>
        <div className="btns lu-top">
          {running
            ? <button className="go" onClick={onStop}>Stopp ■</button>
            : <>
              <button className="ghost" onClick={onDay} disabled={!!due || !!season.champion}>Nächster Tag</button>
              <button className="go" onClick={onRun} disabled={!!due || !!season.champion}>Woche starten ▸</button>
            </>}
        </div>
      </header>
      <main className="game lu">
        <section>
          {error && <p className="tr-err" role="alert">{error}</p>}
          {due && (
            <div className="panel due">
              <h2>Heute ist Spieltag</h2>
              <p>{fixtureLabel(due)}: {teamById(due.home).name} gegen {teamById(due.away).name}.</p>
              <button className="go" onClick={onPreview}>Zur Spielvorschau ▸</button>
            </div>
          )}
          {season.champion && (
            <div className="panel due">
              <h2>Saison beendet</h2>
              <p>{teamById(season.champion).name} ist Meister.</p>
              <button className="ghost" onClick={onNewSeason}>Neue Saison starten</button>
            </div>
          )}
          {onDrill && !due && !season.champion && (() => {
            const nd = addDays(season.date, 1), list = drillSessions(club, nd);
            return (
              <div className="panel drill-next">
                <h2>Als Nächstes: Training am {WEEKDAYS[weekday(nd)]}, {shortDate(nd)}</h2>
                {list.length
                  ? <div className="drill-list">{list.map(x => (
                    <div key={x.slot} className="drill-item">
                      <span>{SLOTS[x.slot as 0 | 1 | 2]}: <b>{AREA_LABEL[x.area]}</b></span>
                      {x.factor !== undefined
                        ? <b className={`drill-f ${x.factor >= 1 ? 'pos' : 'neg'}`}>Faktor ×{x.factor.toFixed(2).replace('.', ',')}</b>
                        : <button className="ghost" disabled={running} onClick={() => onDrill(weekday(nd), x.index, x.area, nd)}>🎮 Selbst spielen</button>}
                    </div>))}</div>
                  : <p className="muted">Kein Mannschaftstraining zum Selbstspielen.</p>}
                <label className="drill-stop"><input type="checkbox" checked={!!drillStop} onChange={e => onDrillStop?.(e.target.checked)} /> „Woche starten“ hält vor jedem Trainingstag an</label>
                <p className="muted">Gespielt wird immer nur das Training des nächsten Tages. Mit „Nächster Tag“ läuft es ab; nicht gespielte Einheiten zählen automatisch (Faktor 1,0).</p>
              </div>
            );
          })()}
          <div className="panel">
            <h2>Woche vom {shortDate(mon)} bis {shortDate(days[6])}</h2>
            <ol className="week">
              {days.map(d => {
                const ev = season.events.filter(e => e.date === d && e.kind !== 'results' && !daily(e));
                const fx = season.fixtures.find(f => f.date === d && isUserFixture(season, f));
                const past = d < season.date, today = d === season.date;
                return (
                  <li key={d} className={`day${today ? ' today' : ''}${past ? ' past' : ''}`}>
                    <span className="day-h">{WEEKDAYS[weekday(d)].slice(0, 2)} <small>{shortDate(d).split(' ')[1]}</small></span>
                    {daySessions(club, weekday(d)).map(x => {
                      const sc = sessionContent(club, x.index), f = club.drills?.[drillKey(weekday(d), x.index)];
                      const playable = onDrill && d === addDays(season.date, 1) && !running && sc.kind === 'team' && sc.unit !== 'light' && sc.unit !== 'regen';
                      return (
                        <span key={x.slot} className="tag train" title={`Training ${SLOTS[x.slot]}`}>
                          {SLOTS[x.slot].slice(0, 3)}. {sessionLabel(club, x.index)}
                          {playable && (f !== undefined
                            ? <b className={`drill-f ${f >= 1 ? 'pos' : 'neg'}`} title="Faktor aus dem Minispiel">×{f.toFixed(2).replace('.', ',')}</b>
                            : <button className="drill-b" title="Diese Einheit als Minispiel selbst spielen (Faktor 0,9 bis 1,2)" aria-label={`${sessionLabel(club, x.index)} als Minispiel spielen`} onClick={() => onDrill(weekday(d), x.index, (sc as { unit: Area }).unit, d)}>🎮</button>)}
                        </span>
                      );
                    })}
                    {(() => { const on = plannedOn(season, d); return on ? <span className={`tag plan plan-${on.role}`} title={planLabel(on.plan)}>{on.role === 'event' ? planLabel(on.plan) : on.role === 'camp' ? `⛺ ${planLabel(on.plan).replace('Trainingslager', 'Lager')}` : `✈ ${ROLE_TEXT[on.role]}`}</span> : null; })()}
                    {fx && <span className="tag match">{fx.home === season.user ? 'H' : 'A'} · {teamById(fx.home === season.user ? fx.away : fx.home).short}{fx.result ? ` ${resultText(fx)}` : ''}</span>}
                    {ev.filter(e => e.kind === 'player').map(e => <span key={e.id} className="tag ev-tag" title={e.text}>{e.title}</span>)}
                  </li>
                );
              })}
            </ol>
            <p className="muted">„Woche starten“ geht Tag für Tag bis Sonntag. Trainiert wird nur an den Tagen und zu den Zeiten aus dem Trainingsplan. Bei besonderen Ereignissen und am Spieltag hält der Kalender an, mit „Stopp“ jederzeit auch von Hand. Mit 🎮 spielst du die Mannschaftseinheiten des nächsten Tages selbst als Minispiel: Automatisch zählt sie einfach (Faktor 1,0), gespielt je nach Leistung 0,9 bis 1,2.</p>
          </div>
          <div className="panel">
            <h2>Nachrichten</h2>
            <div className="news">{news.map(e => <EventCard key={e.id} e={e} />)}</div>
          </div>
        </section>
        <aside>
          {next && (
            <div className="panel">
              <h2>Nächstes Spiel</h2>
              <p className="nx"><Crest id={next.home} /> <TeamLink id={next.home} /><br /><Crest id={next.away} /> <TeamLink id={next.away} /></p>
              <p className="muted">{longDate(next.date)} · {fixtureLabel(next)}</p>
            </div>
          )}
          <div className="panel">
            <h2>Tabelle</h2>
            <MiniTable season={season} />
          </div>
          {season.mods.length > 0 && (
            <div className="panel">
              <h2>Besondere Umstände</h2>
              <ul className="mods">
                {season.mods.filter((m, i, a) => !m.label.startsWith('Ansprache') || a.findIndex(x => x.label === m.label) === i).map((m, i) => {
                  const p = club.squad.players.find(x => x.id === m.player), team = m.label.startsWith('Ansprache');
                  return <li key={i}><b>{team ? 'Ganze Mannschaft' : p?.name}</b> · {m.label}: {[m.morale ? `Moral ${m.morale > 0 ? '+' : '−'}${Math.abs(m.morale)}` : '', m.focus ? `Konzentration −${Math.abs(m.focus)}` : ''].filter(Boolean).join(', ')} <small>bis {shortDate(m.until)}</small></li>;
                })}
              </ul>
            </div>
          )}
        </aside>
      </main>
      {popup.length > 0 && (
        <div className="ev-modal" role="dialog" aria-modal="true" aria-label="Ereignis">
          <div className="modal-box">
            <h2>{popup.some(e => e.kind === 'match') ? 'Spieltag' : 'Der Kalender hält an'}</h2>
            {popup.map(e => <EventCard key={e.id} e={e} onGo={onClosePopup} autoPaper />)}
            <div className="btns">
              {popup.some(e => e.kind === 'match') && <button className="go" onClick={() => { onClosePopup(); onPreview(); }}>Zur Spielvorschau ▸</button>}
              <button className={popup.some(e => e.kind === 'match') ? 'ghost' : 'go'} onClick={onClosePopup}>Weiter</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function MiniTable({ season }: { season: Season }) {
  const tbl = table(season), me = tbl.findIndex(r => r.team === season.user);
  const show = tbl.map((r, i) => ({ r, i })).filter(({ i }) => i < 6 || Math.abs(i - me) <= 1 || i >= tbl.length - 2);
  return (
    <table className="tbl mini">
      <tbody>
        {show.map(({ r, i }, k) => (
          <tr key={r.team} className={`${r.team === season.user ? 'me ' : ''}${zone(i + 1, tbl.length, season.format)?.cls ?? ''}${k > 0 && show[k - 1].i !== i - 1 ? ' gap' : ''}`}>
            <td>{i + 1}</td><td><Crest id={r.team} /> <TeamLink id={r.team} short /></td><td>{r.played}</td><td><b>{r.points}</b></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Ergebnisse der letzten Spiele als farbige Kästchen */
export function FormChips({ form }: { form: ('S' | 'U' | 'N')[] }) {
  if (!form.length) return <span className="muted">noch keine Spiele</span>;
  return <span className="formrow">{form.map((r, i) => <i key={i} className={`fr fr-${r}`} title={r === 'S' ? 'Sieg' : r === 'U' ? 'Unentschieden' : 'Niederlage'}>{r}</i>)}</span>;
}

/** Komplette Tabelle mit Bonuspunkten und Zonen (Halbfinale, Barrage, Relegation, Abstieg) */
export function TableView({ season }: { season: Season }) {
  const all = tables(season), fmt = season.format;
  const legend = fmt === 'final' ? <><i className="lg semi" /> Finale <i className="lg releg" /> Relegation <i className="lg down" /> Abstieg</>
    : fmt === 'groups' ? <><i className="lg semi" /> Aufstiegs-Halbfinale <i className="lg down" /> Abstieg</>
    : <><i className="lg semi" /> Halbfinale <i className="lg barrage" /> Barrage <i className="lg releg" /> Relegation <i className="lg down" /> Abstieg</>;
  return (
    <>
      <header className="top"><div className="ttl"><h1>Tabelle</h1><p>{season.league?.name ?? 'Élite 1'} · Saison {season.label} · Sieg 4 Punkte, Remis 2, Bonuspunkt für 3 Versuche mehr als der Gegner oder eine Niederlage mit höchstens 5 Punkten</p></div></header>
      <main className="game single">
        {all.map(({ name, rows: tbl }) => (
        <div className="panel tbl-wrap" key={name || 'liga'}>
          {name && <h2>Staffel {name}</h2>}
          <table className="tbl">
            <thead><tr><th>#</th><th>Verein</th><th title="Spiele">Sp</th><th title="Siege">S</th><th title="Unentschieden">U</th><th title="Niederlagen">N</th><th title="Punkte erzielt">+</th><th title="Punkte kassiert">−</th><th title="Differenz">Diff</th><th title="Versuche">V</th><th title="Bonuspunkte">BP</th><th>Pkt</th><th>Form</th></tr></thead>
            <tbody>
              {tbl.map((r, i) => (
                <tr key={r.team} className={`${r.team === season.user ? 'me ' : ''}${zone(i + 1, tbl.length, fmt)?.cls ?? ''}`} title={zone(i + 1, tbl.length, fmt)?.label}>
                  <td>{i + 1}</td><td className="tn"><Crest id={r.team} /> <TeamLink id={r.team} /></td><td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                  <td>{r.pf}</td><td>{r.pa}</td><td>{r.diff > 0 ? '+' : ''}{r.diff}</td><td>{r.tf}</td><td>{r.bonus}</td><td><b>{r.points}</b></td><td><FormChips form={formOf(season, r.team).map(x => x.r)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="legend">{legend}</p>
        </div>
        ))}
      </main>
    </>
  );
}

/** Spielplan nach Spieltagen */
export function FixturesView({ season: s0 }: { season: Season }) {
  const season = { ...s0, fixtures: s0.fixtures.filter(f => f.stage !== 'cup') };
  const rounds = [...new Set(season.fixtures.map(f => f.round))].sort((a, b) => a - b);
  const cur = season.fixtures.filter(f => !f.result).sort((a, b) => a.date.localeCompare(b.date))[0]?.round ?? rounds[rounds.length - 1];
  const [round, setRound] = useState(cur);
  const fs = season.fixtures.filter(f => f.round === round);
  const st = fs[0]?.stage ?? 'league';
  return (
    <>
      <header className="top"><div className="ttl"><h1>Spielplan</h1><p>{STAGE_LABEL[st]}{st === 'league' ? ` ${round} von ${(groupOf(season).length - 1) * 2}` : ''} · {fs[0] ? longDate(fs[0].date) : ''}</p></div>
        <div className="btns lu-top">
          <button className="ghost" onClick={() => setRound(r => Math.max(rounds[0], r - 1))} disabled={round <= rounds[0]}>◂ Zurück</button>
          <select value={round} onChange={e => setRound(Number(e.target.value))} aria-label="Spieltag">
            {rounds.map(r => { const f = season.fixtures.find(x => x.round === r)!; return <option key={r} value={r}>{f.stage === 'league' ? `Spieltag ${r}` : STAGE_LABEL[f.stage]} · {shortDate(f.date)}</option>; })}
          </select>
          <button className="ghost" onClick={() => setRound(r => Math.min(rounds[rounds.length - 1], r + 1))} disabled={round >= rounds[rounds.length - 1]}>Weiter ▸</button>
        </div>
      </header>
      <main className="game single">
        <div className="panel">
          <ul className="fx">
            {fs.map(f => (
              <li key={f.id} className={isUserFixture(season, f) ? 'me' : ''}>
                <span className="fx-t r"><span><TeamLink id={f.home} /></span> <Crest id={f.home} /></span>
                <b className="fx-s">{resultText(f)}</b>
                <span className="fx-t"><Crest id={f.away} /> <span><TeamLink id={f.away} /></span></span>
                <small>{f.result ? `Versuche ${f.result.th}:${f.result.ta}${f.result.decided ? ` · ${f.result.decided}` : ''}` : teamById(f.home).stadium}</small>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </>
  );
}

interface PreviewProps {
  season: Season;
  club: Club;
  busy: string | null;
  /** Spieldauer in Minuten (nur am Spieltag wählbar) */
  minutes: number;
  onMinutes: (m: number) => void;
  error: string | null;
  onLineup: () => void;
  onStart: () => void;
  onTicker: () => void;
  /** Liveticker in der grafischen Ansicht */
  onWatch?: () => void;
  onSimulate: () => void;
  /** Problem mit der Aufstellung (z. B. Verletzte in der Startformation) */
  lineupIssue?: string | null;
  onFix?: () => void;
}

/**
 * Spielvorschau vor dem Anstoß (wie die Match-Center großer Ligen): Tabellenplatz, Form, Mannschaftsstärke,
 * Saisonwerte, Spieler im Blick, bisherige Duelle, Prognose und kurze Fakten.
 */
export function PreviewView({ season, club, busy, error, onLineup, onStart, onTicker, onWatch, onSimulate, lineupIssue, onFix, minutes, onMinutes }: PreviewProps) {
  const f = dueFixture(season) ?? nextUserFixture(season);
  if (!f) return <main className="game single"><div className="panel"><p>Kein Spiel angesetzt.</p></div></main>;
  const pv: MatchPreview = matchPreview(season, club, f.id);
  const due = f.date === season.date;
  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Spielvorschau</h1><p>{fixtureLabel(f)} · {longDate(f.date)} · {pv.venue.stadium}, {pv.venue.city} ({pv.venue.capacity.toLocaleString('de-DE')} Plätze)</p></div>
        <div className="btns lu-top">
          <button className="ghost" onClick={onLineup}>Aufstellung</button>
          {due && <>
            <label className="lu-min" title="Jedes Spiel hat realistisch viele Phasen (offizielle 80 Minuten). Die Spieldauer bestimmt, wie lange es ungefähr dauert: kurze Spiele laufen mit schnelleren Animationen.">Spieldauer
              <select value={minutes} onChange={e => onMinutes(Number(e.target.value))}>
                {MATCH_MINUTES.map(m => <option key={m} value={m}>{m} Minuten</option>)}
              </select>
            </label>
            {/* Eine klare Hauptaktion, die übrigen Wege als Gruppe darunter (UX: Selbst spielen ist der Standard) */}
            <div className="pv-start">
              <button className="go" onClick={onStart} disabled={!!busy} title="Du gibst die Befehle, Würfelfenster bei jedem Duell">Selbst spielen ▸</button>
              <div className="pv-alt" role="group" aria-label="Andere Wege">
                <small>oder zuschauen</small>
                {onWatch && <button className="ghost sm" onClick={onWatch} disabled={!!busy} title="Der Autopilot spielt, du schaust auf dem Spielfeld zu. Selbst spielen geht jederzeit.">Grafik-Ticker</button>}
                <button className="ghost sm" onClick={onTicker} disabled={!!busy} title="Der Autopilot spielt, jede Szene wird im Text kommentiert">Liveticker</button>
                <button className="ghost sm" onClick={onSimulate} disabled={!!busy} title="Das Spiel wird komplett mit dem Autopiloten berechnet, nur das Ergebnis zählt.">Simulieren</button>
              </div>
            </div>
          </>}
        </div>
      </header>
      <main className="game single pv">
        {lineupIssue && <div className="panel due"><p>{lineupIssue}</p><div className="btns"><button className="go" onClick={onFix}>Verletzte ersetzen</button><button className="ghost" onClick={onLineup}>Selbst ändern</button></div></div>}
        {error && !lineupIssue && <p className="tr-err" role="alert">{error}</p>}
        {busy && <p className="muted" role="status">{busy}</p>}
        <div className="panel pv-head">
          <TeamHead t={pv.home} side="Heim" />
          <div className="pv-mid">
            <b className="pv-vs">{f.result ? `${f.result.h}:${f.result.a}` : 'vs'}</b>
            <div className="odds" title="Prognose aus Mannschaftsstärke und Heimvorteil">
              <i style={{ width: `${pv.odds.home}%`, background: pv.home.color }} /><i style={{ width: `${pv.odds.draw}%` }} className="dr" /><i style={{ width: `${pv.odds.away}%`, background: pv.away.color }} />
            </div>
            <small>Prognose: {pv.odds.home} % · {pv.odds.draw} % · {pv.odds.away} %</small>
          </div>
          <TeamHead t={pv.away} side="Gast" />
        </div>
        <div className="pv-grid">
          <div className="panel">
            <h2>Vergleich</h2>
            {pv.home.row.played > 0 && <>
              <Duo label="Tabellenplatz" a={pv.home.pos} b={pv.away.pos} lowBetter />
              <Duo label="Punkte" a={pv.home.row.points} b={pv.away.row.points} />
            </>}
            <Duo label="Stärke" a={pv.home.strength.overall} b={pv.away.strength.overall} />
            <Duo label="Sturm" a={pv.home.strength.forwards} b={pv.away.strength.forwards} />
            <Duo label="Backs" a={pv.home.strength.backs} b={pv.away.strength.backs} />
            <Duo label="Bank" a={pv.home.strength.bench} b={pv.away.strength.bench} />
            {pv.home.row.played > 0 && <>
              <Duo label="Punkte/Spiel" a={pv.home.pf} b={pv.away.pf} />
              <Duo label="Gegenpunkte" a={pv.home.pa} b={pv.away.pa} lowBetter />
              <Duo label="Versuche/Spiel" a={pv.home.tf} b={pv.away.tf} />
            </>}
          </div>
          <div className="panel">
            <h2>Players to watch</h2>
            <div className="watch">
              {[pv.home, pv.away].map(t => (
                <div key={t.id}>
                  <h3><Crest id={t.id} /> {t.short}</h3>
                  <ul>{t.watch.map((w, i) => <li key={i}><PlayerLink team={t.id} name={w.name}><b>{w.name}</b></PlayerLink> <small>{w.pos}</small><br />{w.why}{w.note ? <em> · {w.note}</em> : null}</li>)}</ul>
                  {t.injured > 0 && <p className="muted">{t.injured} Spieler verletzt</p>}
                </div>
              ))}
            </div>
          </div>
          <div className="panel">
            <h2>Fakten</h2>
            <ul className="facts">{pv.facts.length ? pv.facts.map((x, i) => <li key={i}>{x}</li>) : <li>Das erste Saisonspiel beider Teams: Noch ist alles offen.</li>}</ul>
            <h3>Duelle in dieser Saison</h3>
            {pv.h2h.length ? <ul className="facts">{pv.h2h.map(x => <li key={x.id}>{shortDate(x.date)}: {teamById(x.home).short} {x.result!.h}:{x.result!.a} {teamById(x.away).short}</li>)}</ul> : <p className="muted">Noch kein Duell in dieser Saison.</p>}
          </div>
        </div>
      </main>
    </>
  );
}

function TeamHead({ t, side }: { t: TeamPreview; side: string }) {
  return (
    <div className="pv-team">
      <Crest id={t.id} big />
      <h2><TeamLink id={t.id} /></h2>
      <small>{side}{t.row.played ? ` · Platz ${t.pos} · ${t.row.points} Punkte` : ' · Saisonstart'}</small>
      <FormChips form={t.form} />
    </div>
  );
}

/** Vergleichszeile mit zwei Balken */
function Duo({ label, a, b, lowBetter }: { label: string; a: number; b: number; lowBetter?: boolean }) {
  const max = Math.max(a, b, 1), better = a === b ? 0 : (a > b) !== !!lowBetter ? -1 : 1;
  const fmt = (v: number) => v.toLocaleString('de-DE');
  return (
    <div className="cmp-row duo">
      <b className={better < 0 ? 'best' : ''}>{fmt(a)}</b>
      <i className="l"><em style={{ width: `${(a / max) * 100}%` }} /></i>
      <span>{label}</span>
      <i className="r"><em style={{ width: `${(b / max) * 100}%` }} /></i>
      <b className={better > 0 ? 'best' : ''}>{fmt(b)}</b>
    </div>
  );
}
