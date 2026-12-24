import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LINEOUT_DEF_BONUS, lineoutLabel, OFFICIAL_MINUTES, officialMs, engineMs, BIP_FACTOR, playRate, RuleError, TARGET_LABEL, activePods, blitzBallOption, availableActions, commitHelpers, commitOptions, lineoutGroups, lineoutTargets, stealChance, throwOdds, syncChance, teamBonus, canOffload, canPass, catchPoint, crossPartners, crossKickTargets, grubRange, dummyPassTargets, findPlayer, isReceiver, passChain, kickRange, freeKickRange, POSTS, RED_OFF, simulateToEnd,
  Rng, autoStep, commentate, SCRUM_PUSH_MAX, type TickerLine,
  colorText, dropKickRange, pickGoPartners, eightBreakPartner, maulBreakers, bestKickerOf, playState, loopPartners, normalizeOrders, passRange, podSystem, podTargets, setPlayActions, validateSetPlay, windText, screenFlip, moraleBonus, type TossChoice,
  type Command, type KickoffStyle, type LineoutTarget, type MatchState, type Order, type PlayerState, type SetPlay, type Vec,
} from '@rugby/shared';
import type { MatchClient, MatchUpdate } from '../net/matchClient.ts';
import { DuelOverlay, type DuelEvent } from './DuelOverlay.tsx';
import { KickGame } from './KickGame.tsx';
import { Locker } from './Locker.tsx';
import { ZOOM_MAX, PitchRenderer, type Overlay } from './PitchRenderer.ts';
import { HowTo } from './HowTo.tsx';
import { ConfirmLeave, StatsBoard, TacticsScreen, Ticker, playedMinutes } from './MatchExtras.tsx';
import { PlayerCard } from './PlayerCard.tsx';
import { kitVars, kitsOf, useKitText } from './kits.ts';
import { Recorder, Timeline, type Clip } from './replay.ts';
const Replay3D = lazy(() => import('./Replay3D.tsx'));
const Live3D = lazy(() => import('./Live3D.tsx'));
import type { CamMode } from './Scene3D.ts';
/** Kameras der 3D-Ansicht (wie CAMS in Scene3D, hier ohne das 3D-Paket zu laden) */
const CAMS3D: [CamMode, string][] = [['tv', 'TV'], ['ball', 'Hinter dem Ball'], ['end', 'Hinter dem Mal'], ['free', 'Frei drehen']];
/** Kurze Pause, damit man die eingeblendete Aktion lesen kann (ms) */
const CALLOUT_HOLD = 1400;
import { ICON, LiveTicker, SpeedButtons, TICK_DELAY, type TickSpeed, type TickView } from './LiveTicker.tsx';

type Mode = 'idle' | 'restart' | 'run' | 'step' | 'pass' | 'kick' | 'mark' | 'touch' | 'offload' | 'pickgo' | 'loop' | 'cross' | 'crossOpt' | 'crossTo' | 'podOpt' | 'podTo' | 'crossKick' | 'crossKickAim' | 'grub';

/** Entwurf eines Spielzugs, während der Manager Partner und Option wählt */
interface Draft { partner?: string; pod?: number; option?: 'pop' | 'back' | 'behind'; /** Spielzug nach Pass: dieser Spieler bekommt zuerst den Ball und startet den Spielzug */ via?: string }

const HINT: Record<Mode, string> = {
  idle: 'Klicke einen eigenen Spieler an: Ballträger für Aktionen mit Ball, Mitspieler für Laufen ohne Ball (Shift-Klick für mehrere).',
  restart: 'Klicke das Ziel im gelben Kreis an. Drop-Kick: etwas kürzer und ungenauer als aus der Hand, der Ball kann beim Aufsetzen verspringen. Achte auf den Wind!',
  run: 'Klicke aufs Feld: Laufrichtung. Er läuft so weit er kann, bis ein Gegner nah herankommt. Esc bricht ab.',
  step: 'Klicke aufs Feld: Richtung und Ziel des Side-Step-Laufs. Esc bricht ab.',
  pass: 'Klicke einen grün markierten Mitspieler an. Esc bricht ab.',
  kick: 'Klicke aufs Feld: Kickziel im gelben Kreis. Achte auf den Wind! Esc bricht ab.',
  mark: 'Free Kick: Klicke aufs Feld, Kick ohne Gegnerdruck. Achte auf den Wind! Esc bricht ab.',
  touch: 'Penalty: Klicke auf oder hinter die Seitenlinie. Geht der Ball ins Aus, wirft Rot ein. Esc bricht ab.',
  offload: 'Klicke einen grün markierten Mitspieler (bis 6 m) für den Offload an. Esc bricht ab.',
  pickgo: 'Pick & Go: Der letzte Spieler hinten am Ruck nimmt den Ball auf und geht direkt in den Kontakt.',
  loop: 'Loop: Klicke den grün markierten Partner an. Der Ballträger passt, läuft um ihn herum und bekommt den Ball zurück.',
  cross: 'Crosslauf: Klicke den grün markierten Mitspieler an, der hinter dem Ballträger kreuzt.',
  crossOpt: 'Crosslauf: Wähle, ob der Ball wirklich gegeben oder nur angetäuscht wird.',
  crossTo: 'Dummy mit Pass: Klicke den grün markierten Mitspieler außen an.',
  podOpt: 'Pod-Spielzug: Wähle die Option. Der Gegner sieht drei mögliche Ballträger.',
  podTo: 'Pod-Spielzug: Klicke den grün markierten Empfänger an.',
  crossKick: 'Cross-Kick: Klicke den grün markierten Jäger an (meist der Flügel). Er stellt sich flach auf und jagt dem Ball hinterher.',
  crossKickAim: 'Cross-Kick: Klicke ins Feld, wohin der Ball fliegen soll (im Kreis = Kickweite), am besten in den freien Raum vor deinen Jäger.',
  grub: 'Grubber: Klicke aufs Feld, wohin der Ball flach gekickt wird (gelber Kreis). Er springt öfter und ist schwer zu kontrollieren. Springt er im Feld auf und dann ins Aus, zählt der Raumgewinn (Lineout für den Gegner). Esc bricht ab.',
};

/** Modi, in denen ein grün markierter Mitspieler angeklickt wird */
/** Passgeber im Passmodus: ein ausgewählter Passempfänger (Passkette) oder der Ballträger. */
const passerOf = (s: MatchState, orders: Order[], sel: string[]): PlayerState =>
  sel.length === 1 && sel[0] !== s.carrier && passChain(orders, s.carrier).includes(sel[0]) ? findPlayer(s, sel[0]) : findPlayer(s, s.carrier);

/** Entfernt Pässe, Kicks und Side-Steps von Spielern, die nach einer Änderung nicht mehr in der Passkette stehen. */
const pruneChain = (s: MatchState, orders: Order[]): Order[] => {
  const chain = passChain(orders, s.carrier);
  return orders.filter(o => o.player === s.carrier || chain.includes(o.player) || o.type === 'run' || o.type === 'contact');
};

const picking = (m: Mode) => m === 'pass' || m === 'offload' || m === 'pickgo' || m === 'loop' || m === 'cross' || m === 'crossTo' || m === 'podTo' || m === 'crossKick';

const aiming = (m: Mode) => m === 'crossKickAim' || m === 'grub' || m === 'restart' || m === 'run' || m === 'step' || m === 'kick' || m === 'mark' || m === 'touch';
const kicking = (m: Mode) => m === 'kick' || m === 'mark' || m === 'touch' || m === 'grub';
/** Grafik-Ticker: Diese Kommentare sind Highlights (Textzeile unter dem Feld) */
const HIGHLIGHT = new Set<TickerLine['kind']>(['try', 'score', 'miss', 'card', 'pen', 'big', 'sub', 'whistle']);
/** Grafik-Ticker: Standardsituationen und große Szenen erscheinen als Einblendung auf dem Spielfeld */
const CALLOUT = new Set<TickerLine['kind']>(['set', 'pen', 'card', 'try', 'score', 'miss', 'whistle', 'kick']);
/** Ergebnisse (Versuch, Punkte, Fehlschuss) erst nach der Animation einblenden */
const LATE = new Set<TickerLine['kind']>(['try', 'score', 'miss']);
/** 3D zeitversetzt: Bis zu diesen Szenen rechnet der Autopilot voraus (Standardsituationen, Punkte, Pfiffe) */
const BOUNDARY = new Set<TickerLine['kind']>(['set', 'pen', 'card', 'try', 'score', 'miss', 'whistle']);
/** Höchstens so weit (ms Engine-Zeit) im Voraus rechnen; nachrechnen, wenn weniger als AHEAD_MIN übrig ist */
const AHEAD_MAX = 60000, AHEAD_MIN = 1500;
const sleep = (ms: number) => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? ms * 0.4 : ms));

interface LogLine { key: number; phase: number; text: string; tone?: 'ok' | 'bad' }

/** Ende eines Matches: gespielte Spielminuten (für Frische und Verletzungen) */
export interface MatchEnd { minutes: number; over: boolean; /** Einsatzminuten je Kaderspieler (mit Wechseln) */ played?: Record<string, number>; /** Endstand (für die Liga) */ state?: MatchState }

export function MatchView({ client, onExit, ticker: tickerStart = false, watch: watchStart = false }: { client: MatchClient; onExit?: (end: MatchEnd) => void; ticker?: boolean; /** Liveticker in der grafischen Ansicht starten */ watch?: boolean }) {
  /** Liveticker (Textmodus): Autopilot spielt, jede Szene wird kommentiert */
  const [ticker, setTicker] = useState(tickerStart);
  const tickerRef = useRef(tickerStart);
  tickerRef.current = ticker;
  /** Grafik-Ticker: Der Autopilot spielt weiter, aber auf dem Spielfeld mit Animationen statt im Textfenster */
  const [tickGfx, setTickGfx] = useState(tickerStart && watchStart);
  const gfxRef = useRef(tickGfx);
  gfxRef.current = tickGfx;
  const [tickLines, setTickLines] = useState<TickerLine[]>([]);
  const [tickSpeed, setTickSpeed] = useState<TickSpeed>('normal');
  const tickSpeedRef = useRef(tickSpeed);
  tickSpeedRef.current = tickSpeed;
  const [tickPaused, setTickPaused] = useState(false);
  // 3D-Wiederholung: Aufzeichnung aller Szenen, Clips der Versuche; three.js wird erst beim Öffnen geladen
  const rec = useRef(new Recorder());
  const [clips, setClips] = useState<Clip[]>([]);
  const [replay, setReplay] = useState<number | null>(null);
  const openReplay = useCallback((i: number) => { setTickPaused(true); setReplay(i); }, []);
  // Jeder Versuch läuft automatisch als 3D-Wiederholung (abschaltbar in der Wiederholung, gilt für alle Spiele)
  const [autoReplay, setAutoReplay] = useState(() => { try { return localStorage.getItem('rm.autoReplay') !== '0'; } catch { return true; } });
  const autoRef = useRef(autoReplay); autoRef.current = autoReplay;
  const toggleAuto = useCallback((v: boolean) => { setAutoReplay(v); try { localStorage.setItem('rm.autoReplay', v ? '1' : '0'); } catch { /* privat */ } }, []);
  const [tickView, setTickView] = useState<TickView>('text');
  const tickQuiet = useRef(0), tickPrev = useRef<MatchState | null>(null), tickRng = useRef<Rng | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Vollbild der grafischen Anzeige: echtes Vollbild (Fullscreen API, auf dem Handy quer), sonst füllt das Spielfeld das Fenster
  const stageRef = useRef<HTMLElement>(null);
  const [full, setFull] = useState<'off' | 'api' | 'css'>('off');
  useEffect(() => {
    const on = () => setFull(f => (document.fullscreenElement ? 'api' : f === 'api' ? 'off' : f));
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => {
    if (full !== 'css') return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull('off'); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [full]);
  const toggleFull = useCallback(() => {
    if (full === 'api') { void document.exitFullscreen?.(); return; }
    if (full === 'css') { setFull('off'); return; }
    const el = stageRef.current;
    const css = () => setFull('css');
    if (!el?.requestFullscreen) return css();
    el.requestFullscreen({ navigationUI: 'hide' }).then(() => {
      setFull('api');
      // Auf dem Handy quer drehen, damit das Spielfeld den Bildschirm füllt (nicht überall erlaubt)
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      o?.lock?.('landscape').catch(() => undefined);
    }).catch(css);
  }, [full]);
  const rendRef = useRef<PitchRenderer | null>(null);
  const [state, setState] = useState<MatchState | null>(null);
  const [busy, setBusy] = useState(true);
  const [sel, setSel] = useState<string[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const restartPending = !!state?.flags.restart;
  // Eigener Kick-off oder Drop-out: direkt in den Zielmodus mit Reichweitenkreis
  useEffect(() => { if (restartPending && !busy && !ticker) setMode('restart'); }, [restartPending, busy, ticker]);
  const [draft, setDraft] = useState<Draft>({});
  /** Eigene Wahl der Abwehrlinie am Ruck; null = Grundeinstellung aus der Taktik (vorausgewählt, gilt erst mit der Ruck-Wahl) */
  const [blitzSel, setBlitzSel] = useState<null | 'none' | 'space' | 'ball'>(null);
  /** Mehrere Spieler übereinander: Auswahl, wer gemeint ist */
  const [pick, setPick] = useState<{ ids: string[]; x: number; y: number; shift: boolean } | null>(null);
  const [zoom, setZoom] = useState(1);
  /** Ganzes Spiel in 3D (Stadion statt Draufsicht) */
  const [view3d, setView3d] = useState(false);
  /** Taktikbildschirm, Sicherheitsfrage vor dem Verlassen, Statistikboard nach dem Abpfiff */
  const overShown = useRef(false);
  const [tacticsOpen, setTacticsOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [final, setFinal] = useState<{ s: MatchState; simulated: boolean } | null>(null);
  /**
   * Grafik-Ticker in 3D läuft zeitversetzt: Der Autopilot rechnet bis zur nächsten Standardsituation voraus,
   * die 3D-Ansicht spielt die Szenen ohne Pausen ab. Kommentar, Spielstand und Uhr erscheinen erst, wenn die Szene gezeigt wird.
   */
  const buffered = ticker && tickGfx && view3d;
  const bufOn = useRef(false);
  bufOn.current = buffered;
  const [tl, setTl] = useState<Timeline | null>(null);
  const tlRef = useRef<Timeline | null>(null);
  const pending = useRef<{ at: number; apply: () => void }[]>([]);
  const simState = useRef<MatchState | null>(null);
  const waitStep = useRef(false);
  /** Ein Befehl ist unterwegs, die Antwort steht noch aus (nie zwei Züge gleichzeitig anstoßen) */
  const inFlight = useRef(false);
  const playT = useRef(0);
  const blockRef = useRef(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [score, setScore] = useState({ h: 0, g: 0 });
  const [duel, setDuel] = useState<DuelEvent | null>(null);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [now, setNow] = useState(() => performance.now());
  // Spieluhr: läuft nur während der Animationen (Ball in Bewegung), steht während der Zugauswahl
  const played = useRef(0), animAt = useRef(0), animLen = useRef(0);
  const [commitHover, setCommitHover] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [callout, setCallout] = useState<{ line: TickerLine; key: number } | null>(null);
  const [cam3d, setCam3d] = useState<CamMode>('tv');
  // Neue Einblendung im Grafik-Ticker: kurz anhalten, damit man sie lesen kann
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (!callout || !ticker || !tickGfx) return;
    setHold(true);
    const t = setTimeout(() => setHold(false), CALLOUT_HOLD);
    return () => { clearTimeout(t); setHold(false); };
  }, [callout?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  blockRef.current = tickPaused || hold || tacticsOpen || confirmLeave || !!final || !!state?.flags.halftime;
  const duelDone = useRef<() => void>(() => {});
  const queue = useRef(Promise.resolve());
  const logKey = useRef(0);

  // Aktuelle Werte für die Callbacks des Renderers (der nur einmal erzeugt wird)
  const ui = useRef({ state, busy, sel, mode, orders, draft });
  ui.current = { state, busy, sel, mode, orders, draft };

  const say = useCallback((text: string) => setToast({ text, key: Math.random() }), []);
  /** Vereinsfarben: Texte nennen die Teams nach ihren Trikots, Spielfeld und Tafeln in den Farben */
  const rootRef = useRef<HTMLDivElement>(null);
  const kits = kitsOf(state);
  useKitText(rootRef, state?.kits);
  const kitKey = `${kits.h.name}|${kits.g.name}|${state?.crowd?.home ?? 'h'}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { rendRef.current?.setKits(kits, state?.crowd?.home ?? 'h'); }, [kitKey]);

  /* ---------- Ereignisse vom Server abspielen ---------- */

  const play = useCallback(async (u: MatchUpdate) => {
    const r = rendRef.current;
    if (!r) return;
    const buf = bufOn.current && tlRef.current;
    inFlight.current = false;
    simState.current = u.state;
    if (!buf) { setBusy(true); setMode('idle'); setSel([]); }
    r.ensure(u.state);
    // Liveticker: Szene kommentieren, ohne Animationen und Würfelfenster
    const fast = tickerRef.current && !gfxRef.current;
    // Grafik-Ticker: Animationen laufen, Würfelfenster werden übersprungen (der Autopilot entscheidet)
    const watching = tickerRef.current && gfxRef.current;
    // Immer im Textmodus kommentieren; die Ansicht „Highlights“ blendet die Spielzüge nur aus
    const lines = commentate(u.events, tickPrev.current, u.state, tickQuiet.current, 'text');
    tickQuiet.current = lines.some(l => l.kind !== 'play' && l.kind !== 'form') ? 0 : tickQuiet.current + 1;
    tickPrev.current = u.state;
    // Grafik-Ticker: Kommentar und Einblendung erst nach den Animationen (sonst verrät der Text die Szene vorab),
    // Standardsituationen (Scrum, Lineout, Penalty, Kick, Karte) schon zu Beginn, damit man sie auf dem Feld verfolgt
    const watchNow = tickerRef.current && gfxRef.current;
    if (lines.length && !watchNow) setTickLines(l => [...l, ...lines].slice(-400));
    const early = watchNow ? lines.find(l => CALLOUT.has(l.kind) && !LATE.has(l.kind)) : undefined;
    if (early && !buf) setCallout({ line: early, key: Math.random() });
    // Grafik-Ticker: Tempo „Schnell“ spielt die Animationen doppelt so schnell ab
    const mins = u.state.clock?.minutes ?? OFFICIAL_MINUTES, rate = playRate(mins) * (watching && tickSpeedRef.current === 'fast' ? 2 : 1);
    // Aufzeichnung für die 3D-Wiederholung (läuft auch im Textticker mit)
    const rc = rec.current;
    rc.begin(rc.last ?? u.state);
    let newClip = false;
    for (const ev of u.events) if (rc.feed(ev, u.state)) newClip = true;
    rc.last = u.state;
    if (buf) {
      // Zeitversetzt: Die Abschnitte stehen schon auf der Zeitachse (über rc.sink); alles Sichtbare wartet auf die 3D-Wiedergabe
      const t0 = buf.end - u.events.reduce((a, ev) => a + (ev.type === 'anim' ? (ev.ms > 0 ? ev.ms : 900) : 0), 0);
      const clipsNow = rc.clips;
      if (early) pending.current.push({ at: t0, apply: () => setCallout({ line: early, key: Math.random() }) });
      pending.current.push({ at: buf.end, apply: () => {
        for (const ev of u.events) {
          if (ev.type === 'log') setLog(l => [{ key: ++logKey.current, phase: ev.phase, text: ev.text, tone: ev.tone }, ...l].slice(0, 80));
          else if (ev.type === 'banner') setBanner({ text: ev.text, key: Math.random() });
        }
        if (newClip) { setClips(clipsNow); if (autoRef.current) openReplay(clipsNow.length - 1); }
        if (lines.length) setTickLines(l => [...l, ...lines].slice(-400));
        const late = lines.find(l => LATE.has(l.kind));
        if (late) setCallout({ line: late, key: Math.random() });
        r.setFlip(screenFlip(u.state)); r.sync(u.state); played.current = 0;
        setFlipped(screenFlip(u.state)); setState(u.state); setScore(u.state.score);
        if (u.state.clock?.over && !overShown.current) { overShown.current = true; setFinal({ s: u.state, simulated: false }); }
      } });
      simState.current = u.state;
      // Bis zur nächsten Standardsituation (oder höchstens eine Minute) vorausrechnen, dann warten, bis die Wiedergabe aufholt
      const stop = u.state.clock?.over || !!u.state.flags.restart || !!u.state.flags.conv || !!u.state.flags.halftime || lines.some(l => BOUNDARY.has(l.kind));
      if (!stop && buf.end - playT.current < AHEAD_MAX) setTimeout(() => stepAhead.current(), 0);
      else waitStep.current = true;
      return;
    }
    for (const ev of u.events) {
      if (fast && (ev.type === 'anim' || ev.type === 'wait' || ev.type === 'duel' || ev.type === 'banner')) continue;
      if (watching && ev.type === 'duel') continue;
      switch (ev.type) {
        // Abspieltempo nach eingestellter Spieldauer (kurze Spiele laufen schneller ab); die Uhr zählt die offizielle Dauer der Szene
        case 'anim': { const t0 = performance.now(); animAt.current = t0; animLen.current = ev.ms / rate; await r.anim({ ...ev, ms: ev.ms / rate }); played.current += engineMs(ev.ms * BIP_FACTOR, mins); animAt.current = 0; break; }
        case 'hold': r.hold(ev); break;
        case 'off': r.off(ev); break;
        case 'log': setLog(l => [{ key: ++logKey.current, phase: ev.phase, text: ev.text, tone: ev.tone }, ...l].slice(0, 80)); break;
        case 'banner': setBanner({ text: ev.text, key: Math.random() }); break;
        case 'side': r.setFlip(ev.flip); setFlipped(ev.flip); break;
        case 'wait': await sleep(ev.ms / rate); break;
        case 'score': setScore({ h: ev.h, g: ev.g }); break;
        case 'duel': await new Promise<void>(res => { duelDone.current = () => { setDuel(null); res(); }; setDuel(ev); }); break;
      }
    }
    // Neuer Versuch: erst nach der Szene anbieten (sonst verrät der Knopf den Versuch vorab)
    if (newClip) { setClips(rc.clips); if (autoRef.current && !fast) openReplay(rc.clips.length - 1); }
    if (watchNow) {
      if (lines.length) setTickLines(l => [...l, ...lines].slice(-400));
      const late = lines.find(l => LATE.has(l.kind));
      if (late) setCallout({ line: late, key: Math.random() });
    }
    r.setFlip(screenFlip(u.state));
    r.sync(u.state);
    played.current = 0;
    setFlipped(screenFlip(u.state));
    setState(u.state);
    setScore(u.state.score);
    // Abpfiff: Statistikboard einmal automatisch zeigen
    if (u.state.clock?.over && !overShown.current) { overShown.current = true; setFinal({ s: u.state, simulated: false }); }
    setOrders([]);
    const c = u.state.players.find(p => p.id === u.state.carrier);
    setSel(c && c.team === 'h' && u.state.ball.held === c.id && !tickerRef.current ? [c.id] : []);
    setBusy(false);
  }, []);

  /* ---------- Planung: Befehle setzen ---------- */

  /** Befehle prüfen (gleiche Regeln wie der Server); bei Fehler Hinweis zeigen. */
  const commit = useCallback((next: Order[]): boolean => {
    const s = ui.current.state;
    if (!s) return false;
    try { setOrders(normalizeOrders(s, pruneChain(s, next))); return true; }
    catch (err) { if (err instanceof RuleError) say(err.message); else throw err; return false; }
  }, [say]);

  const setOrder = useCallback((o: Order) => {
    commit([...ui.current.orders.filter(q => q.player !== o.player), o]);
  }, [commit]);

  const send = useCallback((cmd: Command) => {
    if (ui.current.busy) return;
    setBusy(true); setMode('idle');
    inFlight.current = true;
    client.send(cmd);
  }, [client]);

  /** Spielzug prüfen (gleiche Regeln wie der Server) und sofort ausführen. */
  const sendPlay = useCallback((sp0: SetPlay) => {
    const s = ui.current.state;
    if (!s) return;
    // Spielzug nach Pass: Der zuvor gewählte Empfänger startet ihn
    const via = ui.current.draft.via, sp: SetPlay = via && sp0.play !== 'pod' && sp0.play !== 'pickgo' && sp0.play !== 'eight' ? { ...sp0, via } : sp0;
    try { validateSetPlay(s, sp); }
    catch (err) { if (err instanceof RuleError) { say(err.message); return; } throw err; }
    if (ui.current.orders.length) say('Spielzug läuft: Die geplanten Einzelbefehle entfallen.');
    send({ type: 'play', setPlay: sp });
  }, [say, send]);

  const execute = useCallback(() => {
    const { state: s, busy: b, orders: o } = ui.current;
    if (!s || b) return;
    if (s.flags.lineoutSet || s.flags.maulOpt) { say('Entscheide zuerst in der Leiste über Lineout oder Maul.'); return; }
    if (s.flags.ruckDef) { say('Entscheide zuerst, wie viele Spieler in den ' + (s.flags.ruckDef.kind === 'ruck' ? 'Ruck' : 'Maul') + ' gehen.'); return; }
    send({ type: 'turn', orders: o });
  }, [send]);

  const target = useCallback((w: Vec) => {
    const { state: s, sel: sl, mode: m, orders: o } = ui.current;
    if (!s || tickerRef.current) return;
    const ps = sl.map(id => findPlayer(s, id));
    if (m === 'restart') {
      setMode('idle');
      return send({ type: 'restart', x: w.x, y: w.y });
    }
    if (m === 'crossKickAim') {
      const partner = ui.current.draft.partner;
      setMode('idle');
      return partner ? sendPlay({ play: 'crosskick', partner, x: w.x, y: w.y }) : undefined;
    }
    if (kicking(m)) {
      // Kicker: der Ballträger, oder der ausgewählte Passempfänger (fängt im Stand und kickt)
      if (m === 'grub') setOrder({ player: s.flags.ground?.id ?? s.carrier, type: 'kick', x: w.x, y: w.y, grub: true });
      else {
        const c = ps.length === 1 && ps[0].id !== s.carrier && m === 'kick' ? ps[0] : findPlayer(s, s.carrier);
        setOrder({ player: c.id, type: 'kick', x: w.x, y: w.y, free: m !== 'kick', pen: m === 'touch' });
      }
    } else if (ps.length === 1) {
      setOrder({ player: ps[0].id, type: m === 'step' ? 'step' : 'run', x: w.x, y: w.y });
    } else if (ps.length > 1) {
      const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      const rest = o.filter(q => !sl.includes(q.player));
      commit([...rest, ...ps.map(p => ({ player: p.id, type: 'run' as const, x: p.x + w.x - cx, y: p.y + w.y - cy }))]);
    }
    setMode('idle');
  }, [commit, setOrder, send, sendPlay]);

  const tapPlayer = useCallback((id: string, shift: boolean) => {
    const { state: s, busy: b, mode: m, sel: sl, draft: dr } = ui.current;
    if (!s || b || tickerRef.current) return;
    const p = findPlayer(s, id);
    if (aiming(m)) return target({ x: p.x, y: p.y });
    if (m === 'loop' || m === 'cross' || m === 'crossTo' || m === 'podTo' || m === 'crossKick' || m === 'pickgo') {
      const ok = (list: PlayerState[]) => list.some(q => q.id === id);
      if (m === 'pickgo') return ok(pickGoPartners(s)) ? sendPlay({ play: 'pickgo', partner: id }) : say('Nur der letzte Spieler hinten am Ruck kann den Ball aufnehmen.');
      const sv = playState(s, dr.via);
      if (m === 'crossKick') return ok(crossKickTargets(sv)) ? (setDraft(d => ({ ...d, partner: id })), setMode('crossKickAim')) : say('Wähle einen grün markierten Jäger: einen Back mindestens 15 m seitlich, neben oder hinter dem Ball.');
      if (m === 'loop') return ok(loopPartners(sv)) ? sendPlay({ play: 'loop', partner: id }) : say('Wähle einen grün markierten Partner neben oder hinter dem Ballträger.');
      if (m === 'cross') {
        if (!ok(crossPartners(sv))) return say('Wähle einen grün markierten Mitspieler bis 10 m neben oder hinter dem Ballträger.');
        setDraft(d => ({ ...d, partner: id }));
        return setMode('crossOpt');
      }
      if (m === 'crossTo') return ok(dummyPassTargets(sv, dr.partner!)) ? sendPlay({ play: 'cross', partner: dr.partner!, option: 'dummyPass', to: id }) : say('Wähle einen grün markierten Mitspieler außen.');
      return ok(podTargets(s, dr.pod!, dr.option!)) ? sendPlay({ play: 'pod', pod: dr.pod!, option: dr.option!, to: id }) : say('Wähle einen grün markierten Empfänger.');
    }
    if (m === 'pass' || m === 'offload') {
      const c = m === 'pass' ? passerOf(s, ui.current.orders, sl) : findPlayer(s, s.carrier);
      if (m === 'offload') {
        if (!canOffload(c, p)) return say('Offload nur auf einen Mitspieler bis 6 m, neben oder hinter dem Ballträger.');
        setOrder({ player: c.id, type: 'contact', how: 'offload', to: p.id });
        return setMode('idle');
      }
      if (p.team !== 'h' || p === c) return say('Wähle einen eigenen Mitspieler als Passempfänger.');
      if (s.flags.bound?.includes(p.id)) return say(`Nr. ${p.shirt ?? p.n} ist noch gebunden (Scrum, Ruck oder Maul) und kann nicht angespielt werden.`);
      if (p.x > c.x + 0.5) return say('Vorpass! Im Rugby darf nur seitlich oder nach hinten gepasst werden.');
      if (!canPass(c, p)) return say(`Zu weit: Nr. ${c.shirt ?? c.n} schafft höchstens ${passRange(c)} m.`);
      if (c.id !== s.carrier && passChain(ui.current.orders, s.carrier).includes(p.id)) return say(`Nr. ${p.shirt ?? p.n} hatte den Ball in dieser Passkette schon.`);
      setOrder({ player: c.id, type: 'pass', to: p.id });
      setSel([p.id]);
      return setMode('idle');
    }
    if (p.team === 'g') { setSel([]); return say('Die Mannschaft von Weiß steuert der Computer.'); }
    if (p.off) return;
    if (s.flags.bound?.includes(p.id) && p.id !== s.carrier) { setSel([]); return say(`Nr. ${p.shirt ?? p.n} ist noch gebunden (Scrum, Ruck oder Maul) und kann in dieser Phase nichts tun.`); }
    setSel(shift ? (sl.includes(id) ? sl.filter(i => i !== id) : [...sl, id]) : [id]);
  }, [say, sendPlay, setOrder, target]);

  /* ---------- Renderer anlegen ---------- */

  useEffect(() => {
    const el = wrapRef.current!;
    const r = new PitchRenderer(el, {
      onPlayerTap: (id, shift) => tapPlayer(id, shift),
      onHover: id => setHover(id),
      onFieldDown: w => {
        const { busy: b, mode: m } = ui.current;
        if (b) return true;
        if (aiming(m)) { target(w); return true; }
        if (picking(m)) { say('Klicke einen grün markierten Mitspieler an oder brich mit Esc ab.'); return true; }
        if (m === 'crossOpt' || m === 'podOpt') { say('Wähle zuerst eine Option in der Aktionsleiste oder brich mit Esc ab.'); return true; }
        return false;
      },
      // Klick ins leere Feld hebt die Auswahl auf (kein Rahmen-Ziehen)
      onDragSelect: (_rect, shift) => { if (!shift) setSel([]); },
      onPlayerChoice: (ids, at, shift) => setPick({ ids, x: at.x, y: at.y, shift }),
      onZoom: z => setZoom(z),
    });
    rendRef.current = r;
    let alive = true;
    client.start(
      u => { queue.current = queue.current.then(() => (alive ? play(u) : undefined)); },
      msg => { say(msg); setBusy(false); inFlight.current = false; if (bufOn.current) waitStep.current = true; },
    ).catch(() => {});
    return () => { alive = false; client.close(); r.destroy(); rendRef.current = null; };
  }, [client, play, say, tapPlayer, target]);

  /* ---------- 3D zeitversetzt: vorausrechnen und Szenen freigeben ---------- */

  const stepAhead = useRef(() => {});
  stepAhead.current = () => {
    const s0 = simState.current;
    if (!bufOn.current || !s0 || s0.clock?.over) return;
    if (blockRef.current || inFlight.current) { waitStep.current = true; return; }
    waitStep.current = false;
    inFlight.current = true;
    tickRng.current ??= new Rng((s0.seed * 7 + 13) | 0);
    client.send(autoStep(s0, tickRng.current));
  };
  const onTime = useCallback((t: number) => {
    playT.current = t;
    const p = pending.current;
    while (p.length && p[0].at <= t + 1) p.shift()!.apply();
    const end = tlRef.current?.end ?? 0;
    if (waitStep.current && end - t < AHEAD_MIN) stepAhead.current();
  }, []);
  useEffect(() => {
    if (buffered) {
      const t = new Timeline();
      t.push(rec.current.still());
      rec.current.sink = g => t.push(g);
      tlRef.current = t; setTl(t);
      pending.current = []; playT.current = 0;
      simState.current ??= ui.current.state; waitStep.current = true;
      return;
    }
    if (!tlRef.current) return;
    // Zurück zur Draufsicht: alles schon Berechnete sofort zeigen
    rec.current.sink = null; tlRef.current = null; setTl(null);
    const p = pending.current; pending.current = [];
    for (const x of p) x.apply();
    waitStep.current = false;
  }, [buffered]);

  /* ---------- Liveticker: Autopilot Zug für Zug ---------- */

  useEffect(() => {
    if (buffered || !ticker || tickPaused || hold || busy || !state || final || tacticsOpen || confirmLeave || state.clock?.over || state.flags.halftime) return;
    const t = setTimeout(() => {
      const s = ui.current.state;
      if (!s || ui.current.busy) return;
      tickRng.current ??= new Rng((s.seed * 7 + 13) | 0);
      send(autoStep(s, tickRng.current));
    }, state.phase === 0 ? 600 : TICK_DELAY[tickSpeed]);
    return () => clearTimeout(t);
  }, [buffered, ticker, tickPaused, hold, busy, state, final, tacticsOpen, confirmLeave, tickSpeed, send]);

  /* ---------- Tastatur ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPick(null); if (ui.current.mode !== 'idle') setMode('idle'); else setSel([]); }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') execute();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [execute]);

  /* ---------- Spieluhr (Echtzeit) ---------- */

  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(t);
  }, []);

  const clockView = (() => {
    const c = state?.clock;
    if (!c || !state || state.phase === 0) return null;
    const ms = c.over ? c.ms : c.ms + played.current + (animAt.current ? engineMs(Math.min(animLen.current, Math.max(0, now - animAt.current)) * playRate(c.minutes) * BIP_FACTOR, c.minutes) : 0);
    const end = (c.minutes * 60_000) / (c.half === 1 ? 2 : 1);
    const up = !c.over && ms >= end;
    // Angezeigt wird die offizielle Spielzeit (80 Minuten), die gewählte Spieldauer ist die echte Zeit
    const shown = officialMs(Math.min(ms, end + 59 * 60_000 * (c.minutes / OFFICIAL_MINUTES)), c.minutes);
    const mm = Math.floor(shown / 60_000), ss = Math.floor((shown % 60_000) / 1000);
    const txt = `${mm}:${String(ss).padStart(2, '0')}`;
    const label = c.over ? 'Abpfiff' : `${c.half}. Halbzeit`;
    return <span className={`clock${up ? ' up' : ''}${c.over ? ' over' : ''}`} title={up ? 'Zeit abgelaufen: Beim nächsten toten Ball ist ' + (c.half === 1 ? 'Halbzeit' : 'Schluss') : `Offizielle Spielzeit (${OFFICIAL_MINUTES} Minuten). Eingestellte Spieldauer ${c.minutes} Minuten: ${playRate(c.minutes) > 1 ? `Animationen laufen ${String(Math.round(playRate(c.minutes) * 10) / 10).replace('.', ',')}-mal so schnell` : 'Animationen in normalem Tempo'}`}>
      {label} · {txt}{up ? ' · Zeit um' : ''}
    </span>;
  })();

  /* ---------- Overlay (Befehle, Reichweiten, Markierungen) ---------- */

  useEffect(() => {
    const r = rendRef.current;
    if (!r) return;
    const o: Overlay = { selected: busy ? [] : sel, hover, carrier: state?.carrier ?? null, arrows: [], ranges: [], targets: [], contactDef: null, groups: [] };
    if (state && !busy) {
      const P = (id: string) => findPlayer(state, id);
      for (const q of orders) {
        const p = P(q.player);
        if (q.type === 'run') o.arrows.push({ from: p, to: q, color: p.id === state.carrier ? 0xffd23f : 0xffffff, dashed: p.id !== state.carrier });
        else if (q.type === 'step') o.arrows.push({ from: p, to: q, color: 0x5ce1e6, dashed: false, zigzag: true });
        else if (q.type === 'kick') o.arrows.push({ from: p, to: q, color: 0xff9f1c, dashed: true, target: true });
        else if (q.type === 'pass' || (q.type === 'contact' && q.how === 'offload' && q.to)) {
          const rid = q.type === 'pass' ? q.to : q.to!;
          const rec = P(rid), ro = orders.find(x => x.player === rid && (x.type === 'run' || x.type === 'step'));
          const cp = q.type === 'pass' && ro && 'x' in ro ? catchPoint(p, rec, ro) : null;
          o.arrows.push({ from: p, to: cp ?? rec, color: 0xffd23f, dashed: true, pad: cp ? 0 : 13, dot: !!cp });
        }
      }
      // Kreis nur beim Kick (Reichweite); beim Laufen zählt nur die Richtung
      if (mode === 'restart' && state.flags.restart) { const k = P(state.flags.restart.kicker); o.ranges.push({ at: k, r: dropKickRange(k) }); }
      if (mode === 'grub') { const p = P(state.flags.ground?.id ?? state.carrier); o.ranges.push({ at: p, r: grubRange(p) }); }
      else if (mode === 'crossKickAim') { const p = P(draft.via ?? state.carrier); o.ranges.push({ at: p, r: kickRange(p) }); if (draft.partner) o.targets = [draft.partner]; }
      else if (kicking(mode)) for (const id of sel) { const p = P(id); o.ranges.push({ at: p, r: mode === 'kick' ? kickRange(p) : freeKickRange(p) }); }
      if (mode === 'pass' || mode === 'offload') {
        const c = mode === 'pass' ? passerOf(state, orders, sel) : P(state.carrier), ok = mode === 'pass' ? canPass : canOffload;
        const used = c.id !== state.carrier ? passChain(orders, state.carrier) : [];
        o.targets = state.players.filter(p => ok(c, p) && !used.includes(p.id) && !state.flags.bound?.includes(p.id)).map(p => p.id);
      }
      const sv = playState(state, draft.via);
      if (mode === 'pickgo') o.targets = pickGoPartners(state).map(p => p.id);
      if (mode === 'loop') o.targets = loopPartners(sv).map(p => p.id);
      if (mode === 'crossKick') o.targets = crossKickTargets(sv).map(p => p.id);
      if (mode === 'cross') o.targets = crossPartners(sv).map(p => p.id);
      if (mode === 'crossTo' && draft.partner) o.targets = dummyPassTargets(sv, draft.partner).map(p => p.id);
      if (mode === 'podTo' && draft.pod !== undefined && draft.option) o.targets = podTargets(state, draft.pod, draft.option).map(p => p.id);
      if (mode === 'crossOpt' && draft.partner) o.targets = [draft.partner];
      o.groups = activePods(state);
      o.contactDef = state.flags.contact?.def ?? null;
      o.bound = state.flags.bound ?? [];
      o.offside = state.flags.offside?.id ?? null;
      o.kickOff = state.flags.kickOff?.ids ?? [];
      const ls = state.flags.lineoutSet;
      if (ls?.count) o.groups = lineoutGroups(state.players, 'h', ls.count).filter(g => g.lifters.length).map(g => [g.catcher, ...g.lifters]);
      if (state.flags.ruckDef && commitHover !== null) o.targets = commitHelpers(state, commitHover).map(p => p.id);
    }
    r.setOverlay(o);
  }, [state, busy, sel, hover, mode, orders, draft, commitHover]);

  /* ---------- Aktionsleiste ---------- */

  // Verkettung am Scrum: Schritt 1 entscheidet, wer den Ball spielt (8 bricht aus oder die 9).
  // Erst mit „9 spielt den Ball“ erscheinen die gewohnten Aktionen der 9 (Pass, Box-Kick, Spielzüge …).
  const [nineFor, setNineFor] = useState<MatchState | null>(null);
  // Kick-Minispiel für den Penalty aufs Tor: offen für genau diesen Spielstand
  const [kickPen, setKickPen] = useState<MatchState | null>(null);
  const menu = useMemo(() => {
    if (!state || busy || mode !== 'idle' || !sel.length) return null;
    const e8 = eightBreakPartner(state);
    if (e8 && sel.length === 1 && sel[0] === state.carrier && nineFor !== state) {
      const plays = [
        { id: 'eight_l_pass', label: '8 bricht links aus, Pass auf die 9' }, { id: 'eight_r_pass', label: '8 bricht rechts aus, Pass auf die 9' },
        { id: 'eight_l_dummy', label: '8 bricht links aus, Dummy und selbst' }, { id: 'eight_r_dummy', label: '8 bricht rechts aus, Dummy und selbst' },
      ];
      return { title: 'Am Scrum: Wer spielt den Ball?', actions: [{ id: 'nine_go', label: '9 spielt den Ball ▸' }], plays,
        note: `Schritt 1: Die Nr. 8 nimmt auf und bricht aus (links oder rechts in Laufrichtung, die 9 rückt als Anspielstation heraus), oder die 9 spielt. Danach kommen die Aktionen der 9.` };
    }
    const m = availableActions(state, orders, sel);
    return m ? { ...m, plays: setPlayActions(state, sel) } : null;
  }, [state, busy, mode, sel, orders, nineFor]);

  const onAction = (id: string) => {
    if (!state) return;
    const c = state.carrier;
    switch (id) {
      case 'clear': return setOrders(pruneChain(state, orders.filter(o => !sel.includes(o.player))));
      case 'goal': return state.kickGame ? setKickPen(state) : send({ type: 'goal' });
      case 'drop': case 'pscrum': case 'markset': return send({ type: id });
      case 'c_power': case 'c_step': case 'c_ground': return setOrder({ player: c, type: 'contact', how: id.slice(2) as 'power' | 'step' | 'ground' });
      case 'c_offload': return setMode('offload');
      // Passempfänger fängt im Stand: kein Laufweg
      case 'catch': return setOrders(orders.filter(o => !sel.includes(o.player)));
      case 'nine_go': return setNineFor(state);
      case 'eight_l_pass': case 'eight_r_pass': case 'eight_l_dummy': case 'eight_r_dummy': {
        setDraft({});
        const e = eightBreakPartner(state);
        // Links/rechts in Laufrichtung: Rot greift ohne Seitenwechsel nach rechts an (links = oben = kleinere y)
        const left = id[6] === 'l', dir: -1 | 1 = (left !== flipped) ? -1 : 1;
        return e ? sendPlay({ play: 'eight', partner: e.id, option: id.endsWith('pass') ? 'pass' : 'dummy', dir }) : undefined;
      }
      case 'play_pickgo': { setDraft({}); const pg = state ? pickGoPartners(state)[0] : undefined; return pg ? sendPlay({ play: 'pickgo', partner: pg.id }) : undefined; }
      case 'play_loop': setDraft({}); return setMode('loop');
      case 'play_cross': setDraft({}); return setMode('cross');
      case 'play_crosskick': setDraft({}); return setMode('crossKick');
      // Spielzug nach Pass: erst der Pass auf den ausgewählten Spieler, dann startet er den Spielzug
      case 'vplay_loop': setDraft({ via: sel[0] }); return setMode('loop');
      case 'vplay_cross': setDraft({ via: sel[0] }); return setMode('cross');
      case 'vplay_crosskick': setDraft({ via: sel[0] }); return setMode('crossKick');
      // Passempfänger fängt im Stand und tritt sofort einen Drop Kick aufs Tor
      case 'rdrop': return sel.length === 1 ? setOrder({ player: sel[0], type: 'kick', x: POSTS.x, y: POSTS.y, drop: true }) : undefined;
      case 'pickup': return send({ type: 'turn', orders: orders.filter(o => o.type === 'run' && o.player !== state.flags.ground?.id) });
      case 'pass':
        { const pc = passerOf(state, orders, sel);
          if (!state.players.some(p => canPass(pc, p))) return say(`Kein Mitspieler anspielbar: nur seitlich oder nach hinten, höchstens ${passRange(pc)} m.`); }
        return setMode('pass');
      default:
        if (id.startsWith('pod_')) { setDraft({ pod: Number(id.slice(4)) }); return setMode('podOpt'); }
        return setMode(id as Mode);
    }
  };

  /** Coin Toss vor dem Anstoß (Law 12): Kick-off oder Seite wählen */
  const tossBar = () => {
    const t = state!.toss, w = state!.wind0 ?? state!.wind;
    const go = (toss: TossChoice) => send({ type: 'kickoff', toss });
    // Rot greift ohne Tausch in der 1. Halbzeit nach rechts an
    const windFor = (right: boolean) => { const c = Math.cos(w.a) * (right ? 1 : -1); return w.s < 8 ? 'kaum Wind' : c > 0.3 ? 'mit Rückenwind' : c < -0.3 ? 'gegen den Wind' : 'mit Seitenwind'; };
    const cr = state!.crowd, de = (v: number) => String(v).replace('.', ',');
    const fans = cr ? `Zuschauer: ${cr.fans.h.toLocaleString('de-DE')} Rot, ${cr.fans.g.toLocaleString('de-DE')} Weiß (${cr.capacity.toLocaleString('de-DE')} Plätze). Moral in jeder Probe: Rot +${de(moraleBonus(cr, 'h'))}, Weiß +${de(moraleBonus(cr, 'g'))}.` : '';
    const sides = <>
      <button onClick={() => go({ choice: 'end', swap: false })}>Rot spielt zuerst nach rechts ({windFor(true)})</button>
      <button onClick={() => go({ choice: 'end', swap: true })}>Rot spielt zuerst nach links ({windFor(false)})</button>
    </>;
    if (!t) return <><b>Anpfiff</b><button className="go-inline" onClick={() => send({ type: 'kickoff' })}>Kick-off ▸</button></>;
    if (t.winner === 'h') return <>
      <b>Coin Toss: Rot gewinnt!</b>
      <span className="mt">Wähle den Kick-off (Weiß wählt dann die Seite) oder die Seite (Weiß stößt dann an). Rückenwind kannst du gleich nutzen oder für die 2. Halbzeit aufsparen. Wind {w.s} km/h, er dreht im Spiel leicht. {fans}</span>
      <button onClick={() => go({ choice: 'kick' })}>Kick-off wählen</button>{sides}
    </>;
    if (t.guest.choice === 'kick') return <>
      <b>Coin Toss: Weiß gewinnt und wählt den Kick-off</b>
      <span className="mt">Du wählst die Seite. Wind {w.s} km/h, er dreht im Spiel leicht. {fans}</span>{sides}
    </>;
    return <>
      <b>Coin Toss: Weiß gewinnt und wählt die Seite</b>
      <span className="mt">Weiß spielt in der 1. Halbzeit {t.guest.swap ? 'nach rechts' : 'nach links'} ({windFor(!!t.guest.swap) === 'gegen den Wind' ? 'gegen den Wind, Weiß spart sich den Rückenwind für die 2. Halbzeit auf' : windFor(!!t.guest.swap)}), Rot stößt an. {fans}</span>
      <button className="go-inline" onClick={() => go({ choice: 'kick' })}>Zum Kick-off ▸</button>
    </>;
  };

  /** Optionen eines Spielzugs (Crosslauf, Pod) in der Aktionsleiste */
  const playOptions = () => {
    if (!state) return null;
    const cancel = <button className="ghost" onClick={() => setMode('idle')}>Abbrechen</button>;
    if (mode === 'crossOpt' && draft.partner) {
      const b = findPlayer(state, draft.partner), a = findPlayer(state, draft.via ?? state.carrier);
      return <>
        <b>Crosslauf Nr. {a.shirt ?? a.n} ⇄ Nr. {b.shirt ?? b.n}</b>
        <button onClick={() => sendPlay({ play: 'cross', partner: b.id, option: 'give' })}>Ball an Nr. {b.shirt ?? b.n} geben</button>
        <button onClick={() => sendPlay({ play: 'cross', partner: b.id, option: 'dummy' })}>Dummy: selbst laufen</button>
        {dummyPassTargets(playState(state, draft.via), b.id).length > 0 && <button onClick={() => setMode('crossTo')}>Dummy: Pass nach außen</button>}
        {cancel}
      </>;
    }
    if (mode === 'podOpt' && draft.pod !== undefined) {
      const ids = activePods(state)[draft.pod];
      if (!ids) return null;
      const lead = findPlayer(state, ids[0]);
      return <>
        <b>Pod {ids.map(i => i.slice(1)).join('-')}</b>
        <button onClick={() => sendPlay({ play: 'pod', pod: draft.pod!, option: 'crash' })}>Crash: Nr. {lead.shirt ?? lead.n} rennt rein</button>
        <button onClick={() => { setDraft({ pod: draft.pod, option: 'pop' }); setMode('podTo'); }}>Pop-Pass im Pod</button>
        {podTargets(state, draft.pod, 'back').length > 0 && <button title="Ein Back von der Seite, von der der Ball kommt, hinterläuft den Pod und bekommt den Ball in den Lauf. Der Pod schirmt ihn ab, danach spielst du auf der anderen Seite weiter." onClick={() => { setDraft({ pod: draft.pod, option: 'back' }); setMode('podTo'); }}>Hinter den Pod passen</button>}
        {cancel}
      </>;
    }
    return null;
  };

  /** Law 18: schneller Einwurf nach einem Kick ins Aus */
  const quickBar = () => {
    const q = state?.flags.quickThrow;
    if (!state || !q) return null;
    const t = findPlayer(state, q.thrower);
    return <>
      {q.why && <span className="why">Warum? {colorText(q.why)}</span>}
      <b>Ball im Aus: schneller Einwurf durch Nr. {t.shirt ?? t.n} {t.name}?</b>
      <button className="play" onClick={() => send({ type: 'quickthrow', go: true })}>Schneller Einwurf</button>
      <button className="play" onClick={() => send({ type: 'quickthrow', go: false })}>Lineout bilden</button>
      <span className="mt">Law 18: Erlaubt, solange keine Lineout gebildet ist und nur der Einwerfer den Ball berührt hat. Geworfen wird an der Stelle, wo der Ball ins Aus ging, oder weiter hinten, parallel zur Seitenlinie oder nach hinten, mindestens bis zur 5-m-Linie. Die Abwehr ist noch nicht sortiert. Misslingt der Wurf, wirft der Gegner ein.</span>
    </>;
  };

  /** Law 21.11: langer Kick von Weiß Richtung Malfeld, fangen oder ins Aus gehen lassen */
  const letGoBar = () => {
    const lg = state?.flags.letGo;
    if (!state || !lg) return null;
    const c = findPlayer(state, lg.catcher);
    return <>
      <b>Kick Richtung Malfeld: Nr. {c.shirt ?? c.n} fangen lassen?</b>
      <button className="play" onClick={() => send({ type: 'letgo', go: false })}>Fangen (Nr. {c.shirt ?? c.n})</button>
      <button className="play" onClick={() => send({ type: 'letgo', go: true })}>Ins Aus gehen lassen · ~{Math.round(lg.chance * 100)} %</button>
      <span className="mt">Geht der Ball unberührt im Malfeld ins Aus, wählt Rot: Scrum mit eigenem Einwurf am Abstoßpunkt ({Math.round(lg.from.x - 10)} m vor der eigenen Mallinie) oder 22-m-Drop-out (Law 21.11). Bleibt er im Feld, können die Jäger von Weiß ihn erreichen.</span>
    </>;
  };

  /** Law 21.11: Ball ist im Malfeld tot, Rot wählt */
  const deadBar = () => {
    const dc = state?.flags.deadChoice;
    if (!state || !dc) return null;
    return <>
      <b>Ball im Malfeld tot (Law 21.11): Was wählt Rot?</b>
      <button className="play" onClick={() => send({ type: 'deadball', pick: 'scrum' })}>Scrum am Abstoßpunkt ({Math.round(dc.x - 10)} m)</button>
      <button className="play" onClick={() => send({ type: 'deadball', pick: 'dropout' })}>22-m-Drop-out</button>
    </>;
  };

  /** Law 12: Kick-off von Weiß erreicht die 10-m-Linie nicht, Rot wählt */
  const shortKoBar = () => {
    const sk = state?.flags.shortKo;
    if (!state || !sk) return null;
    const c = sk.catcher ? findPlayer(state, sk.catcher) : null;
    return <>
      <b>Kick-off zu kurz (Law 12): Was macht Rot?</b>
      {c && <button className="play" onClick={() => send({ type: 'shortko', pick: 'play' })}>Ball spielen (Nr. {c.shirt ?? c.n})</button>}
      <button className="play" onClick={() => send({ type: 'shortko', pick: 'scrum' })}>Scrum in der Mitte</button>
      <button className="play" onClick={() => send({ type: 'shortko', pick: 'rekick' })}>Kick-off wiederholen</button>
      <span className="mt">Spielt Rot den Ball, läuft das Spiel weiter. Sonst Scrum mit eigenem Einwurf an der Mittellinie oder Weiß tritt neu an.</span>
    </>;
  };

  /** Abwehr am Ruck oder Maul des Gasts: Anzahl der Spieler wählen */
  const defenseBar = () => {
    const rd = state?.flags.ruckDef;
    if (!state || !rd) return null;
    const c = findPlayer(state, rd.carrier);
    const blitzBall = rd.kind === 'ruck' ? blitzBallOption(state) : null;
    // Vorauswahl nach der Taktik; Blitz (Ball) nur, wenn gerade ein Verteidiger den ersten Pass erreichen kann
    const tb = state.tactics?.blitz ?? 'none';
    const blitzDef: 'none' | 'space' | 'ball' = tb === 'ball' && !blitzBall ? 'none' : tb;
    const blitzNow = blitzSel === 'ball' && !blitzBall ? blitzDef : blitzSel ?? blitzDef;
    const fromTactic = (v: string) => (blitzSel === null && tb !== 'none' && v === blitzDef ? ' (Taktik)' : '');
    return <>
      <b>{rd.kind === 'ruck' ? `Ruck bei Weiß Nr. ${c.shirt ?? c.n}: Wie viele Spieler gehen rein?` : `Maul um Weiß Nr. ${c.shirt ?? c.n}: Wie viele Stürmer binden?`}</b>
      {commitOptions(state).map(o => (
        <button key={o.n} className="play" onMouseEnter={() => setCommitHover(o.n)} onMouseLeave={() => setCommitHover(null)} onFocus={() => setCommitHover(o.n)} onBlur={() => setCommitHover(null)}
          onClick={() => { setCommitHover(null); const b = rd.kind === 'ruck' ? blitzNow : undefined; setBlitzSel(null); send({ type: 'commit', n: o.n, blitz: b }); }}>
          {o.label} · {Math.round(o.chance * 100)} %
        </button>
      ))}
      {rd.kind === 'ruck' && <>
        <b>Abwehrlinie:</b>
        <button className={blitzNow === 'none' ? 'play on' : 'play'} aria-pressed={blitzNow === 'none'} onClick={() => setBlitzSel('none')}>Ohne Blitz{fromTactic('none')}</button>
        <button className={blitzNow === 'space' ? 'play on' : 'play'} aria-pressed={blitzNow === 'space'} onClick={() => setBlitzSel('space')}>Blitz (Raum){fromTactic('space')}</button>
        {blitzBall && <button className={blitzNow === 'ball' ? 'play on' : 'play'} aria-pressed={blitzNow === 'ball'} onClick={() => setBlitzSel('ball')}>
          Blitz (Ball){fromTactic('ball')} · Nr. {findPlayer(state, blitzBall.id).n} · {Math.round(blitzBall.chance * 100)} %
        </button>}
        <span className="mt">Vorausgewählt ist die Einstellung aus der Taktik. Sie gilt erst, wenn du oben wählst, wie viele Spieler in den Ruck gehen. Blitz kostet Kondition, alle müssen danach wieder hinter die Abseitslinie. Raum: Linie rückt 4 m auf, Bonus im ersten Tackle. Ball: Chance, den ersten Pass rauszufangen (Entfernung, Tempo, Ballsicherheit). Misslingt es, klafft dort eine Lücke. Gegen einen Kick läuft der Blitz ins Leere.</span>
      </>}
      <span className="mt">{rd.kind === 'ruck' ? 'Prozent: Chance auf Ballgewinn. Nur wer den Ruck in 3 Sekunden erreicht, steht zur Verfügung. Weiß schickt dann ebenfalls Unterstützer nach. Wer reingeht, fehlt in der nächsten Abwehrlinie.' : 'Prozent: Chance, den Maul zu stoppen (Scrum für Rot). Gebundene Stürmer fehlen danach in der Abwehr.'}</span>
    </>;
  };

  /** Lineout: Spielerzahl, Einwurfziel oder (Einwurf Gast) wo Heim hebt */
  const lineoutBar = () => {
    const ls = state?.flags.lineoutSet;
    if (!state || !ls) return null;
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    const why = ls.why ? <span className="why">Warum? {colorText(ls.why)}</span> : null;
    if (ls.thr === 'h' && !ls.count) return <>
      {why}
      <b>Lineout, eigener Einwurf: Wie viele Spieler?</b>
      <button className="play" onClick={() => send({ type: 'lineout', count: 4 })}>5er-Lineout (Hooker, 1 Gruppe + Schlussmann)</button>
      <button className="play" onClick={() => send({ type: 'lineout', count: 7 })}>8er-Lineout (Hooker, 2 Gruppen + Schlussmann)</button>
      <span className="mt">Der Hooker als Einwerfer zählt mit. Gruppe = Fänger mit zwei Liftern. Bei der 5er-Lineout bilden Nr. 6, 7 und 8 einen Pod um die 10. Wer nicht in der Gasse steht, läuft in der nächsten Phase mit.</span>
    </>;
    const count = ls.count!;
    if (ls.thr === 'h') return <>
      {why}
      <b>Einwurf ({lineoutLabel(count)}): Wohin?</b>
      {lineoutTargets(state.players, 'h', count).map((t: LineoutTarget) => (
        <button key={t} className="play" onClick={() => send({ type: 'lineout', target: t })}>
          {TARGET_LABEL[t]} · Wurf kommt an {pct(throwOdds(state.players, 'h', t).good)} · verfehlt {pct(throwOdds(state.players, 'h', t).miss)} · schief {pct(throwOdds(state.players, 'h', t).crooked)} · Abstimmung Gruppe {pct(syncChance(state.players, 'h', count, t, teamBonus(state.team?.h.sync) + moraleBonus(state.crowd, 'h')))} · Klau-Risiko, falls der Gegner dort hebt {pct(stealChance(state, 'h', count, t))}
        </button>
      ))}
      <span className="mt">Der Einwurf hängt vom Passen des Hookers (Nr. 2) ab: Er kann schief kommen (Scrum für den Gegner) oder gerade, aber zu kurz oder zu lang, dann wird um den freien Ball gerangelt. Danach muss die Gruppe zusammenpassen: Fänger (Fangen) und Lifter (Kraft) gehen gemeinsam hoch, sonst fällt der Ball ebenfalls frei. Wo der Gegner hebt, ist ein Ratespiel. Hinten: langer Wurf ohne Lifter.</span>
    </>;
    return <>
      {why}
      <b>Einwurf {state.teamNames.g} ({lineoutLabel(count)}): Wo hebst du?</b>
      {lineoutTargets(state.players, 'g', count).map((t: LineoutTarget) => (
        <button key={t} className="play" onClick={() => send({ type: 'lineout', target: t })}>{TARGET_LABEL[t]}</button>
      ))}
      <button className="play" onClick={() => send({ type: 'lineout', target: 'none' })}>Nicht heben</button>
      <span className="mt">Ein Ratespiel: Hebst du genau dort, wo der Gegner einwirft, bekommst du im Luftkampf einen Bonus (+{LINEOUT_DEF_BONUS}). Liegst du falsch, fängt er ungestört.</span>
    </>;
  };

  /** Maul nach gewonnener Gasse */
  const maulBar = () => {
    const mo = state?.flags.maulOpt;
    if (!state || !mo) return null;
    const j = findPlayer(state, mo.jumper);
    const bp = maulBreakers(state, mo);
    const bc = bp && findPlayer(state, bp.carrier), bm = bp && findPlayer(state, bp.partner);
    // Links/rechts in Laufrichtung (wie beim Ausbruch der 8 am Scrum)
    const brk = (left: boolean, option: 'pass' | 'dummy') => send({ type: 'maul', push: false, brk: { option, dir: (left !== flipped) ? -1 : 1 } });
    return <>
      <b>{mo.drives ? `Maul (${mo.drives}. Schub geschafft): weiter?` : `Lineout gewonnen, Nr. ${j.shirt ?? j.n} hat den Ball`}</b>
      <button className="play" onClick={() => send({ type: 'maul', push: true })}>{mo.drives ? 'Weiter schieben' : 'Maul bilden'}</button>
      <button className="play" onClick={() => send({ type: 'maul', push: false })}>{mo.drives ? 'Ball raus zur Nr. 9' : 'Schnell zur Nr. 9'}</button>
      {bc && bm && <>
        <button className="play" onClick={() => brk(true, 'pass')} title={`Nr. ${bc.shirt ?? bc.n} bricht hinten links aus und spielt auf Nr. ${bm.shirt ?? bm.n}`}>Ausbruch links, Pass</button>
        <button className="play" onClick={() => brk(false, 'pass')} title={`Nr. ${bc.shirt ?? bc.n} bricht hinten rechts aus und spielt auf Nr. ${bm.shirt ?? bm.n}`}>Ausbruch rechts, Pass</button>
        <button className="play" onClick={() => brk(true, 'dummy')} title={`Nr. ${bc.shirt ?? bc.n} bricht links aus, täuscht den Pass auf Nr. ${bm.shirt ?? bm.n} an und läuft selbst`}>Ausbruch links, Dummy</button>
        <button className="play" onClick={() => brk(false, 'dummy')} title={`Nr. ${bc.shirt ?? bc.n} bricht rechts aus, täuscht den Pass auf Nr. ${bm.shirt ?? bm.n} an und läuft selbst`}>Ausbruch rechts, Dummy</button>
      </>}
      <span className="mt">{bc && bm ? `Ausbruch: Der Ball geht nach hinten zu Nr. ${bc.shirt ?? bc.n}, Nr. ${bm.shirt ?? bm.n} löst sich mit ihm als Partner. ` : ''}{mo.drives ? 'Höchstens 3 Schübe. Spieler im Maul fehlen in der nächsten Phase.' : 'Im Maul schiebt die Packung; schnell zur 9 bringt Tempo, solange der Gegner noch in der Gasse steht.'}</span>
    </>;
  };

  const goBtn = <button className="go go-inline" disabled={busy} onClick={execute}>Zug ausführen ▸</button>;

  const setKickoff = (k: KickoffStyle) => {
    if (!state || busy || state.tactics?.kickoff === k) return;
    send({ type: 'tactic', kickoff: k });
  };

  const shown: PlayerState | null = state ? state.players.find(p => p.id === (hover ?? sel[0])) ?? null : null;
  const offList = state?.players.filter(p => p.off) ?? [];
  const phaseLabel = state
    ? [`Phase ${state.flags.phaseNo ?? 1}`, state.flags.ruckDef ? (state.flags.ruckDef.kind === 'ruck' ? 'Ruck-Abwehr' : 'Maul-Abwehr') : '', state.flags.adv ? colorText(`Vorteil Rot, sonst ${state.flags.adv.kind === 'scrum' ? 'Scrum' : 'Penalty'} (${state.flags.adv.why})`) : '', state.flags.gadv ? colorText(`Vorteil Weiß, sonst ${state.flags.gadv.kind === 'scrum' ? 'Scrum' : 'Penalty'} (${state.flags.gadv.why})`) : '', activePods(state).length ? 'Pods' : '', state.flags.edge ? 'Spielzug-Vorteil +1' : '', ...offList.map(p => p.off! >= RED_OFF ? `Rote Karte Nr. ${p.shirt ?? p.n}` : `Gelb Nr. ${p.shirt ?? p.n} (${p.off})`)].filter(Boolean).join(' · ')
    : 'Verbinde …';

  /** Grafik-Ticker: nur Highlights als Text (keine Spielzug-Beschreibungen), die neuesten zuerst */
  const highlights = tickLines.filter(l => HIGHLIGHT.has(l.kind)).slice(-3).reverse();

  /** Stabiles eigenes Scrum: weiter schieben, bevor die 9 den Ball spielt (Law 19) */
  const scrumBtn = state?.flags.scrumOpen && state.ball.held === 'h9' && (state.flags.scrumPushes ?? 0) < SCRUM_PUSH_MAX && !busy
    ? <button className="play" onClick={() => send({ type: 'scrumPush' })} title="Die Packung schiebt das stabile Scrum weiter nach vorn. Alle anderen rücken mit, die Verteidigung weicht mit der Abseitslinie zurück. Über die Mallinie: Pushover Try.">Scrum schieben</button>
    : null;

  /** Liveticker als Grafik: Feld auf den aktuellen Stand bringen, Autopilot läuft weiter */
  function watchGfx() { setTickPaused(false); setTickGfx(true); setTicker(true); setMode('idle'); setSel([]); setOrders([]); if (state) rendRef.current?.sync(state); }
  /** Erst „Selbst spielen“ gibt die Steuerung frei */
  function takeOver() {
    // Gesteuert wird auf der Draufsicht (Spieler anklicken); ein noch laufender Autopilot-Zug wird erst abgewartet
    setTicker(false); setTickGfx(false); setView3d(false); setMode('idle'); setSel([]); setOrders([]);
    if (inFlight.current) setBusy(true);
    if (state) rendRef.current?.sync(state);
  }
  function endTicker() {
    if (!state) return;
    if (state.clock?.over) return setFinal({ s: state, simulated: false });
    try { setFinal({ s: simulateToEnd(state), simulated: true }); } catch { /* weiter im Ticker */ }
  }

  return (
    <div ref={rootRef} className="mv-root" style={{ display: 'contents', ...kitVars(kits) } as React.CSSProperties}>
      <header className="top mv-top">
        <div className="ttl"><h1>Match-Ansicht</h1><p>Rugby-Manager · {state?.kits ? "Ligaspiel" : "Freundschaftsspiel"}</p></div>
        <div className="score" aria-live="polite">
          <span className="tm h">{state?.teamNames.h ?? 'Rot'}</span><b>{score.h}</b><span>:</span><b>{score.g}</b>
          <span className="tm g">{state?.teamNames.g ?? 'Weiß'}</span>
        </div>
        {clockView}
        <span className="phase">{phaseLabel}</span>
        <div className="mv-acts">
        {state && <button className="ghost" onClick={() => setTacticsOpen(true)} disabled={!!state.clock?.over}>Taktik</button>}
        {state && !state.clock?.over && <button className="ghost" onClick={() => { setTickPaused(false); setTickGfx(false); setTicker(true); }} title="Das Spiel läuft mit dem Autopiloten weiter, jede Szene wird kommentiert" aria-label="Liveticker"><span className="lbl-l">Liveticker</span><span className="lbl-s">Ticker</span></button>}
        {state && !state.clock?.over && !(ticker && tickGfx) && <button className="ghost" onClick={watchGfx} title="Der Autopilot spielt weiter, du schaust auf dem Spielfeld zu" aria-label="Grafik-Ticker"><span className="lbl-l">Grafik-Ticker</span><span className="lbl-s">Zuschauen</span></button>}
        {onExit && <button className="ghost" onClick={() => {
          if (state?.clock?.over) return setFinal({ s: state, simulated: false });
          if (state && state.clock && state.phase > 0) return setConfirmLeave(true);
          onExit({ minutes: 0, over: false });
        }} title="Gespielte Minuten zählen für Frische und Verletzungen" aria-label={state?.clock?.over ? 'Statistik & Training ▸' : '← Spiel verlassen'}>{state?.clock?.over ? <><span className="lbl-l">Statistik & Training ▸</span><span className="lbl-s">Weiter ▸</span></> : <><span className="lbl-l">← Spiel verlassen</span><span className="lbl-s">← Verlassen</span></>}</button>}
        </div>
      </header>
      <main className="game">
        <section ref={stageRef} className={full !== 'off' ? `stage-full ${full}` : undefined}>
          <div id="wrap" ref={wrapRef}>
            {state && (
              <div className="wind" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 12h15M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${flipped ? Math.PI - state.wind.a : state.wind.a}rad)`, transformOrigin: '12px 12px' }} /></svg>
                <span>{state.wind.s} km/h</span>
              </div>
            )}
            {view3d && <Suspense fallback={<div className="live3d"><p className="r3d-err">3D-Stadion wird geladen …</p></div>}><Live3D snap={() => rendRef.current?.snapshot() ?? null} kits={kits} crowd={state?.crowd} names={state?.teamNames} cam={cam3d}
              buf={buffered && tl ? { tl, roster: () => rec.current.roster, rate: playRate(state?.clock?.minutes ?? OFFICIAL_MINUTES) * (tickSpeed === 'fast' ? 2 : 1), paused: blockRef.current, onTime } : null} /></Suspense>}
            <div className="zoom" role="group" aria-label="Zoom">
              <button onClick={() => rendRef.current?.zoomBy(1.4)} disabled={zoom >= ZOOM_MAX} aria-label="Hineinzoomen" title="Hineinzoomen (auch Mausrad oder zwei Finger)">+</button>
              <button onClick={() => rendRef.current?.zoomBy(1 / 1.4)} disabled={zoom <= 1} aria-label="Herauszoomen" title="Herauszoomen">−</button>
              <button onClick={() => rendRef.current?.resetZoom()} disabled={zoom <= 1} aria-label="Ganzes Feld" title="Ganzes Feld zeigen">⤢</button>
              <button className="v3d-btn" onClick={() => setView3d(v => !v)} aria-pressed={view3d} title={view3d ? 'Zurück zur Draufsicht (zum Spielen: Spieler auf dem Feld anklicken)' : 'Das Spiel im 3D-Stadion verfolgen'}>{view3d ? '2D' : '3D'}</button>
              <button className="fs-btn" onClick={toggleFull} aria-pressed={full !== 'off'} aria-label={full !== 'off' ? 'Vollbild beenden' : 'Vollbild'} title={full !== 'off' ? 'Vollbild beenden (Esc)' : 'Spielfeld im Vollbild'}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={full !== 'off' ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
            {pick && state && (
              <div className="pick" style={{ left: pick.x, top: pick.y }} role="dialog" aria-label="Spieler auswählen">
                <b>Welcher Spieler?</b>
                {pick.ids.map(id => { const p = findPlayer(state, id); return (
                  <button key={id} className={p.team === 'h' ? 'home' : 'away'} onClick={() => { setPick(null); tapPlayer(id, pick.shift); }}>
                    {p.team === 'h' ? 'Rot' : 'Weiß'} Nr. {p.shirt ?? p.n} {p.name}
                  </button>); })}
                <button className="x" onClick={() => setPick(null)}>Abbrechen</button>
              </div>
            )}
            {toast && <div key={toast.key} className="toast" onAnimationEnd={() => setToast(null)}>{toast.text}</div>}
            {banner && <div key={banner.key} className="banner" onAnimationEnd={() => setBanner(null)}>{banner.text}</div>}
            {callout && ticker && tickGfx && <div key={callout.key} className={`callout ${callout.line.kind}${callout.line.team ? ' ' + callout.line.team : ''}`} onAnimationEnd={() => setCallout(null)}><span aria-hidden="true">{ICON[callout.line.kind]}</span> {callout.line.text}</div>}
            {duel && <DuelOverlay duel={duel} onDone={duelDone.current} />}
            {state && !busy && !duel && !ticker && replay === null && state.flags.conv && <KickGame key={'c' + (state.clock?.ms ?? 0)} kind="conv" kicker={findPlayer(state, state.flags.conv.kicker)} from={state.flags.conv.spot} wind={state.wind} onKick={aim => send({ type: 'conv', aim })} />}
            {state && !busy && !duel && !ticker && replay === null && kickPen === state && state.flags.pen && <KickGame key={'p' + (state.clock?.ms ?? 0)} kind="pen" kicker={bestKickerOf(state)} from={findPlayer(state, state.flags.pen)} wind={state.wind} onCancel={() => setKickPen(null)} onKick={aim => { setKickPen(null); send({ type: 'goal', aim }); }} />}
          </div>
          {view3d && (
            <div className="v3d-bar">
              <div className="seg" role="group" aria-label="Kamera">
                {CAMS3D.map(([k, l]) => <button key={k} className={cam3d === k ? 'on' : ''} aria-pressed={cam3d === k} onClick={() => setCam3d(k)}>{l}</button>)}
              </div>
              {state?.crowd && <span className="v3d-fans" title="Zuschauer im Stadion">👥 {(state.crowd.fans.h + state.crowd.fans.g).toLocaleString('de-DE')} Zuschauer · {Math.round(Math.min(1, (state.crowd.fans.h + state.crowd.fans.g) / state.crowd.capacity) * 100)} % ausgelastet</span>}
            </div>
          )}
          {ticker && tickGfx && state ? <div className="acts watch" aria-live="polite">
            <b>Grafik-Ticker</b>
            <ol className="whl" aria-label="Highlights">
              {highlights.length ? highlights.map((l, i) => <li key={tickLines.length - i} className={l.team ?? ''}><span className="min">{l.min}'</span><span aria-hidden="true">{ICON[l.kind]}</span> {l.text}</li>)
                : <li className="mt">Der Autopilot spielt, du schaust zu. Hier stehen nur die Highlights, Standardsituationen erscheinen auf dem Feld.</li>}
            </ol>
            {!state.clock?.over && <button className="go-inline" onClick={() => setTickPaused(p => !p)}>{tickPaused ? '▶ Weiter' : '❚❚ Pause'}</button>}
            {!state.clock?.over && <SpeedButtons speed={tickSpeed} onSpeed={setTickSpeed} />}
            <button className="ghost" onClick={endTicker}>{state.clock?.over ? 'Statistik ▸' : 'Zum Abpfiff simulieren'}</button>
            <button className="ghost" onClick={() => setTickGfx(false)}>Textansicht</button>
            {!state.clock?.over && <button className="ghost" onClick={() => setTacticsOpen(true)}>Taktik & Wechsel</button>}
            {!state.clock?.over && <button className="play w-wide" onClick={takeOver}>Selbst spielen ▸</button>}
          </div> : <div className="acts" aria-live="polite">
            {!busy && state && (state.flags.adv || state.flags.gadv) && <span className="why">{colorText(state.flags.adv
              ? `Vorteil für Rot läuft (sonst ${state.flags.adv.kind === 'scrum' ? 'Scrum' : 'Penalty'}): ${state.flags.adv.why}. Du kannst jetzt etwas riskieren. Verliert Rot den Ball, gibt es den ${state.flags.adv.kind === 'scrum' ? 'Scrum' : 'Penalty'} für Rot.`
              : `Vorteil für Weiß läuft (sonst ${state.flags.gadv!.kind === 'scrum' ? 'Scrum' : 'Penalty'}): ${state.flags.gadv!.why}.`)}</span>}
            {busy ? <span className="mt">Aktion läuft …</span>
              : state && state.phase === 0 ? tossBar()
              : state?.flags.quickThrow ? quickBar()
              : state?.flags.letGo ? letGoBar()
              : state?.flags.deadChoice ? deadBar()
              : state?.flags.shortKo ? shortKoBar()
              : state?.flags.ruckDef ? defenseBar()
              : state?.flags.notice ? <><b>{state.flags.notice.kind === 'pen' ? 'Penalty für Weiß' : state.flags.notice.kind === 'scrum' ? `Scrum für ${state.flags.notice.feed === 'g' ? 'Weiß' : 'Rot'}` : 'Free Kick für Weiß'}</b><span className="mt why">{colorText(`Grund: ${state.flags.notice.why.replace(/\.$/, "")}.`)}</span><button className="go-inline" onClick={() => send({ type: 'ack' })}>Verstanden, weiter ▸</button></>
              : state?.flags.restart ? <><b>{state.flags.restart.kind === 'kickoff' ? 'Eigener Kick-off' : '22-m-Drop-out'}</b><span className="mt">{HINT.restart}</span>{mode !== 'restart' && <button onClick={() => setMode('restart')}>Ziel wählen</button>}</>
              : state?.flags.lineoutSet ? lineoutBar()
              : state?.flags.maulOpt ? maulBar()
              : state?.flags.halftime ? <><b>Halbzeit</b><span className="mt">Die Mannschaft ist in der Kabine.</span></>
              : state?.flags.conv ? <><b>Conversion</b><span className="mt">Stoppe den Pfeil im Kick-Fenster.</span></>
              : mode === 'crossOpt' || mode === 'podOpt' ? playOptions()
              : mode !== 'idle' ? <><span className="mt">{HINT[mode]}</span><button onClick={() => setMode('idle')}>Abbrechen</button></>
              : !menu ? <><span className="mt">Kein Spieler ausgewählt. Klicke einen eigenen Spieler an.</span>{goBtn}</>
              : <>
                  <b>{menu.title}</b>
                  {menu.actions.map(a => <button key={a.id} onClick={() => onAction(a.id)}>{a.label}</button>)}
                  {menu.plays.map(a => <button key={a.id} className="play" onClick={() => onAction(a.id)}>{a.label}</button>)}
                  {menu.note && <span className={menu.note.startsWith('Grund') ? 'mt why' : 'mt'}>{menu.note}</span>}
                  {scrumBtn}
                  {goBtn}
                </>}
          </div>}
          {!(ticker && tickGfx) && <div className="bar">
            <div className="hintbox">
              <span>{busy ? 'Zug wird ausgeführt …' : state?.flags.lineoutSet || state?.flags.maulOpt ? 'Entscheide oben in der Leiste.' : state?.flags.ruckDef ? 'Abwehr: Wähle oben, wie viele Spieler reingehen. Fahre über eine Zahl, um sie grün zu sehen.' : HINT[mode]}</span>
              <small>{orders.length ? `${orders.length} Befehl${orders.length > 1 ? 'e' : ''} geplant` : 'Noch keine Befehle geplant'}</small>
            </div>
            <div className="btns">
              <button className="ghost" disabled={busy || !orders.length} onClick={() => setOrders([])}>Befehle löschen</button>
            </div>
          </div>}
          <p className="dir">{flipped
            ? <><span>← Angriffsrichtung Rot</span><span className="wdesc">{state ? windText(state.wind, flipped) : ''}</span><span>Malfeld Rot →</span></>
            : <><span>← Malfeld Rot</span><span className="wdesc">{state ? windText(state.wind, flipped) : ''}</span><span>Angriffsrichtung Rot →</span></>}</p>
        </section>
        <aside>
          <PlayerCard p={shown} carrier={state?.carrier ?? null} teamNames={state?.teamNames} receiver={!!shown && isReceiver(orders, shown.id)} />
          {state && (() => {
            const ps = podSystem(state);
            return (
              <div className="panel">
                <h2>Spielzüge</h2>
                <p className="muted">Loop und Crosslauf mit Dummy: Ballträger auswählen, dann in der Aktionsleiste den Spielzug wählen. Gelingt die Täuschung, binden Lockläufer Verteidiger und der Ballträger geht in die Lücke (+1 im nächsten Kontakt).</p>
                <p className="muted pods-info">
                  Pod-System: <b>{ps.active ? 'aktiv' : 'gesperrt'}</b>{ps.active && !ps.unlocked ? ' (Demo)' : ''} · Teamskill {Math.round(1 + ps.skill * 33)}, Freischaltung ab {Math.round(1 + ps.min * 33)} (Skala 1–100).
                  Nach einem gewonnenen Ruck stehen die freien Stürmer in Pods aus 2 bis 3 Spielern (gelb umrandet); der Scrum-half startet den Pod-Spielzug.
                  Ballträger, Tackler und Ruck-Spieler sind gebunden (grau gestrichelt) und fehlen in Pods und Abwehr.
                </p>
                <h3>Kick-off-Aufstellung</h3>
                <div className="seg" role="group" aria-label="Kick-off-Aufstellung">
                  {([['splitTop', 'Stürmer oben'], ['splitBottom', 'Stürmer unten'], ['even', 'Gleichmäßig']] as [KickoffStyle, string][]).map(([k, l]) => (
                    <button key={k} className={(state.tactics?.kickoff ?? 'splitTop') === k ? 'on' : ''} aria-pressed={(state.tactics?.kickoff ?? 'splitTop') === k} disabled={busy} onClick={() => setKickoff(k)}>{l}</button>
                  ))}
                </div>
                <p className="muted">Gilt für eigene Kick-offs: aufgeteilt kickt Nr. 10 zur Seite der Stürmer, gleichmäßig verteilt alle Jäger über die Breite. Beim Fangen stehen die Stürmer in 2er-Pods.</p>
              </div>
            );
          })()}
          <div className="panel"><h2>Ticker</h2><Ticker items={state?.stats?.ticker ?? []} max={12} /></div>
          <HowTo />
          <div className="panel"><h2>Spielbericht</h2>
            <ul className="log">{log.map(l => <li key={l.key} className={l.tone ?? ''}><span>P{l.phase}</span>{l.text}</li>)}</ul>
          </div>
          <p className="muted">Erfundene Teams und Spielerwerte. Gewürfelt wird auf dem Server mit festem Startwert: gleiche Befehle ergeben denselben Spielverlauf.</p>
        </aside>
      </main>
      {ticker && !tickGfx && state && !final && <LiveTicker s={state} lines={tickLines} speed={tickSpeed} paused={tickPaused} view={tickView} onView={setTickView}
        onSpeed={setTickSpeed} onPause={() => setTickPaused(p => !p)} onTactics={() => setTacticsOpen(true)}
        onGraphic={watchGfx} onTakeOver={takeOver} onEnd={endTicker} replays={clips.length} onReplay={() => openReplay(clips.length - 1)} />}
      {replay !== null && clips.length > 0 && <Suspense fallback={<div className="r3d"><p className="r3d-err">3D-Stadion wird geladen …</p></div>}>
        <Replay3D clips={clips} start={replay} auto={autoReplay} onAuto={toggleAuto} onClose={() => { setReplay(null); setTickPaused(false); }} />
      </Suspense>}
      {state?.flags.halftime && !busy && !tacticsOpen && !final && replay === null && <Locker s={state} onTactics={() => setTacticsOpen(true)} onGo={talk => send({ type: 'halftime', talk })} />}
      {tacticsOpen && state && <TacticsScreen s={state} send={send} onClose={() => setTacticsOpen(false)} />}
      {confirmLeave && state && <ConfirmLeave onNo={() => setConfirmLeave(false)} onTicker={() => { setConfirmLeave(false); setTickPaused(false); setTicker(true); }} onYes={() => {
        setConfirmLeave(false);
        try { setFinal({ s: simulateToEnd(state), simulated: true }); }
        catch { onExit?.({ minutes: state.clock ? Math.floor(state.clock.ms / 60_000) : 0, over: false }); }
      }} />}
      {final && <StatsBoard s={final.s} simulated={final.simulated} onContinue={() => {
        const m = final.s.clock?.minutes ?? 0;
        onExit?.({ minutes: m, over: true, played: playedMinutes(final.s, m), state: final.s });
      }} />}
    </div>
  );
}
