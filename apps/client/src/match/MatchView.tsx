import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RuleError, availableActions, canOffload, canPass, catchPoint, findPlayer, isReceiver, kickRange, normalizeOrders, passRange, runRange,
  windText, type Command, type MatchState, type Order, type PlayerState, type Vec,
} from '@rugby/shared';
import type { MatchClient, MatchUpdate } from '../net/matchClient.ts';
import { DuelOverlay, type DuelEvent } from './DuelOverlay.tsx';
import { PitchRenderer, type Overlay } from './PitchRenderer.ts';
import { HowTo } from './HowTo.tsx';
import { PlayerCard } from './PlayerCard.tsx';

type Mode = 'idle' | 'run' | 'step' | 'pass' | 'kick' | 'mark' | 'touch' | 'offload';

const HINT: Record<Mode, string> = {
  idle: 'Klicke einen roten Spieler an (Shift oder Rahmen ziehen für mehrere).',
  run: 'Klicke aufs Feld: Laufziel im gelben Kreis. Esc bricht ab.',
  step: 'Klicke aufs Feld: Ziel des Side-Step-Laufs im gelben Kreis. Esc bricht ab.',
  pass: 'Klicke einen grün markierten Mitspieler an. Esc bricht ab.',
  kick: 'Klicke aufs Feld: Kickziel im gelben Kreis. Achte auf den Wind! Esc bricht ab.',
  mark: 'Freitritt: Klicke aufs Feld, Kick ohne Gegnerdruck. Achte auf den Wind! Esc bricht ab.',
  touch: 'Straftritt: Klicke auf oder hinter die Seitenlinie. Geht der Ball ins Aus, wirft Heim ein. Esc bricht ab.',
  offload: 'Klicke einen grün markierten Mitspieler (bis 6 m) für den Offload an. Esc bricht ab.',
};

const aiming = (m: Mode) => m === 'run' || m === 'step' || m === 'kick' || m === 'mark' || m === 'touch';
const kicking = (m: Mode) => m === 'kick' || m === 'mark' || m === 'touch';
const sleep = (ms: number) => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? ms * 0.4 : ms));

interface LogLine { key: number; phase: number; text: string; tone?: 'ok' | 'bad' }

export function MatchView({ client, onExit }: { client: MatchClient; onExit?: () => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const rendRef = useRef<PitchRenderer | null>(null);
  const [state, setState] = useState<MatchState | null>(null);
  const [busy, setBusy] = useState(true);
  const [sel, setSel] = useState<string[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const [orders, setOrders] = useState<Order[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [score, setScore] = useState({ h: 0, g: 0 });
  const [duel, setDuel] = useState<DuelEvent | null>(null);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const duelDone = useRef<() => void>(() => {});
  const queue = useRef(Promise.resolve());
  const logKey = useRef(0);

  // Aktuelle Werte für die Callbacks des Renderers (der nur einmal erzeugt wird)
  const ui = useRef({ state, busy, sel, mode, orders });
  ui.current = { state, busy, sel, mode, orders };

  const say = useCallback((text: string) => setToast({ text, key: Math.random() }), []);

  /* ---------- Ereignisse vom Server abspielen ---------- */

  const play = useCallback(async (u: MatchUpdate) => {
    const r = rendRef.current;
    if (!r) return;
    setBusy(true); setMode('idle'); setSel([]);
    r.ensure(u.state);
    for (const ev of u.events) {
      switch (ev.type) {
        case 'anim': await r.anim(ev); break;
        case 'hold': r.hold(ev); break;
        case 'off': r.off(ev); break;
        case 'log': setLog(l => [{ key: ++logKey.current, phase: ev.phase, text: ev.text, tone: ev.tone }, ...l].slice(0, 80)); break;
        case 'banner': setBanner({ text: ev.text, key: Math.random() }); break;
        case 'wait': await sleep(ev.ms); break;
        case 'score': setScore({ h: ev.h, g: ev.g }); break;
        case 'duel': await new Promise<void>(res => { duelDone.current = () => { setDuel(null); res(); }; setDuel(ev); }); break;
      }
    }
    r.sync(u.state);
    setState(u.state);
    setScore(u.state.score);
    setOrders([]);
    const c = u.state.players.find(p => p.id === u.state.carrier);
    setSel(c && c.team === 'h' && u.state.ball.held === c.id ? [c.id] : []);
    setBusy(false);
  }, []);

  /* ---------- Planung: Befehle setzen ---------- */

  /** Befehle prüfen (gleiche Regeln wie der Server); bei Fehler Hinweis zeigen. */
  const commit = useCallback((next: Order[]): boolean => {
    const s = ui.current.state;
    if (!s) return false;
    try { setOrders(normalizeOrders(s, next)); return true; }
    catch (err) { if (err instanceof RuleError) say(err.message); else throw err; return false; }
  }, [say]);

  const setOrder = useCallback((o: Order) => {
    commit([...ui.current.orders.filter(q => q.player !== o.player), o]);
  }, [commit]);

  const send = useCallback((cmd: Command) => {
    if (ui.current.busy) return;
    setBusy(true); setMode('idle');
    client.send(cmd);
  }, [client]);

  const execute = useCallback(() => {
    const { state: s, busy: b, orders: o } = ui.current;
    if (!s || b) return;
    send({ type: 'turn', orders: o });
  }, [send]);

  const target = useCallback((w: Vec) => {
    const { state: s, sel: sl, mode: m, orders: o } = ui.current;
    if (!s) return;
    const ps = sl.map(id => findPlayer(s, id));
    if (kicking(m)) {
      const c = findPlayer(s, s.carrier);
      setOrder({ player: c.id, type: 'kick', x: w.x, y: w.y, free: m !== 'kick', pen: m === 'touch' });
    } else if (ps.length === 1) {
      setOrder({ player: ps[0].id, type: m === 'step' ? 'step' : 'run', x: w.x, y: w.y });
    } else if (ps.length > 1) {
      const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      const rest = o.filter(q => !sl.includes(q.player));
      commit([...rest, ...ps.map(p => ({ player: p.id, type: 'run' as const, x: p.x + w.x - cx, y: p.y + w.y - cy }))]);
    }
    setMode('idle');
  }, [commit, setOrder]);

  const tapPlayer = useCallback((id: string, shift: boolean) => {
    const { state: s, busy: b, mode: m, sel: sl } = ui.current;
    if (!s || b) return;
    const p = findPlayer(s, id);
    if (aiming(m)) return target({ x: p.x, y: p.y });
    if (m === 'pass' || m === 'offload') {
      const c = findPlayer(s, s.carrier);
      if (m === 'offload') {
        if (!canOffload(c, p)) return say('Offload nur auf einen Mitspieler bis 6 m, neben oder hinter dem Ballträger.');
        setOrder({ player: c.id, type: 'contact', how: 'offload', to: p.id });
        return setMode('idle');
      }
      if (p.team !== 'h' || p === c) return say('Wähle einen roten Mitspieler als Passempfänger.');
      if (p.x > c.x + 0.5) return say('Vorpass! Im Rugby darf nur seitlich oder nach hinten gepasst werden.');
      if (!canPass(c, p)) return say(`Zu weit: Nr. ${c.n} schafft höchstens ${passRange(c)} m.`);
      setOrder({ player: c.id, type: 'pass', to: p.id });
      setSel([p.id]);
      return setMode('idle');
    }
    if (p.team === 'g') { setSel([]); return say('Die Gastmannschaft steuert der Computer.'); }
    if (p.off) return;
    setSel(shift ? (sl.includes(id) ? sl.filter(i => i !== id) : [...sl, id]) : [id]);
  }, [say, setOrder, target]);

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
        if (m === 'pass' || m === 'offload') { say('Klicke einen grün markierten Mitspieler an oder brich mit Esc ab.'); return true; }
        return false;
      },
      onDragSelect: (rect, shift, click) => {
        if (click) { if (!shift) setSel([]); return; }
        const ids = r.idsInRect(rect, 'h');
        setSel(sl => (shift ? [...new Set([...sl, ...ids])] : ids));
      },
    });
    rendRef.current = r;
    let alive = true;
    client.start(
      u => { queue.current = queue.current.then(() => (alive ? play(u) : undefined)); },
      msg => { say(msg); setBusy(false); },
    ).catch(() => {});
    return () => { alive = false; client.close(); r.destroy(); rendRef.current = null; };
  }, [client, play, say, tapPlayer, target]);

  /* ---------- Tastatur ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (ui.current.mode !== 'idle') setMode('idle'); else setSel([]); }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') execute();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [execute]);

  /* ---------- Overlay (Befehle, Reichweiten, Markierungen) ---------- */

  useEffect(() => {
    const r = rendRef.current;
    if (!r) return;
    const o: Overlay = { selected: busy ? [] : sel, hover, carrier: state?.carrier ?? null, arrows: [], ranges: [], targets: [], contactDef: null };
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
      if (aiming(mode)) for (const id of sel) { const p = P(id); o.ranges.push({ at: p, r: kicking(mode) ? kickRange(p) + (mode === 'kick' ? 0 : 15) : runRange(p, orders) }); }
      if (mode === 'pass' || mode === 'offload') {
        const c = P(state.carrier), ok = mode === 'pass' ? canPass : canOffload;
        o.targets = state.players.filter(p => ok(c, p)).map(p => p.id);
      }
      o.contactDef = state.flags.contact?.def ?? null;
    }
    r.setOverlay(o);
  }, [state, busy, sel, hover, mode, orders]);

  /* ---------- Aktionsleiste ---------- */

  const menu = useMemo(() => (state && !busy && mode === 'idle' && sel.length ? availableActions(state, orders, sel) : null), [state, busy, mode, sel, orders]);

  const onAction = (id: string) => {
    if (!state) return;
    const c = state.carrier;
    switch (id) {
      case 'clear': return setOrders(orders.filter(o => !sel.includes(o.player)));
      case 'goal': case 'drop': case 'pscrum': case 'markset': return send({ type: id });
      case 'c_power': case 'c_step': case 'c_ground': return setOrder({ player: c, type: 'contact', how: id.slice(2) as 'power' | 'step' | 'ground' });
      case 'c_offload': return setMode('offload');
      case 'pass':
        if (!state.players.some(p => canPass(findPlayer(state, c), p))) return say(`Kein Mitspieler anspielbar: nur seitlich oder nach hinten, höchstens ${passRange(findPlayer(state, c))} m.`);
        return setMode('pass');
      default: return setMode(id as Mode);
    }
  };

  const shown: PlayerState | null = state ? state.players.find(p => p.id === (hover ?? sel[0])) ?? null : null;
  const offList = state?.players.filter(p => p.off) ?? [];
  const phaseLabel = state
    ? [`Phase ${state.phase}`, state.flags.adv ? 'Vorteil Heim' : '', ...offList.map(p => `Gelb Nr. ${p.n} (${p.off})`)].filter(Boolean).join(' · ')
    : 'Verbinde …';

  return (
    <>
      <header className="top">
        <div className="ttl"><h1>Match-Ansicht</h1><p>Rugby-Manager · Freundschaftsspiel</p></div>
        <div className="score" aria-live="polite">
          <span className="tm h">{state?.teamNames.h ?? 'Heim'}</span><b>{score.h}</b><span>:</span><b>{score.g}</b>
          <span className="tm g">{state?.teamNames.g ?? 'Gast'}</span>
        </div>
        <span className="phase">{phaseLabel}</span>
        {onExit && <button className="ghost" onClick={onExit}>← Aufstellung</button>}
      </header>
      <main className="game">
        <section>
          <div id="wrap" ref={wrapRef}>
            {state && (
              <div className="wind" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 12h15M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${state.wind.a}rad)`, transformOrigin: '12px 12px' }} /></svg>
                <span>{state.wind.s} km/h</span>
              </div>
            )}
            {toast && <div key={toast.key} className="toast" onAnimationEnd={() => setToast(null)}>{toast.text}</div>}
            {banner && <div key={banner.key} className="banner" onAnimationEnd={() => setBanner(null)}>{banner.text}</div>}
            {duel && <DuelOverlay duel={duel} onDone={duelDone.current} />}
          </div>
          <div className="acts" aria-live="polite">
            {busy ? <span className="mt">Aktion läuft …</span>
              : mode !== 'idle' ? <><span className="mt">{HINT[mode]}</span><button onClick={() => setMode('idle')}>Abbrechen</button></>
              : !menu ? <span className="mt">Kein Spieler ausgewählt. Klicke einen roten Spieler an.</span>
              : <>
                  <b>{menu.title}</b>
                  {menu.actions.map(a => <button key={a.id} onClick={() => onAction(a.id)}>{a.label}</button>)}
                  {menu.note && <span className="mt">{menu.note}</span>}
                </>}
          </div>
          <div className="bar">
            <div className="hintbox">
              <span>{busy ? 'Zug wird ausgeführt …' : HINT[mode]}</span>
              <small>{orders.length ? `${orders.length} Befehl${orders.length > 1 ? 'e' : ''} geplant` : 'Noch keine Befehle geplant'}</small>
            </div>
            <div className="btns">
              <button className="ghost" disabled={busy || !orders.length} onClick={() => setOrders([])}>Befehle löschen</button>
              <button className="go" disabled={busy} onClick={execute}>Zug ausführen ▸</button>
            </div>
          </div>
          <p className="dir"><span>← Malfeld Heim</span><span className="wdesc">{state ? windText(state.wind) : ''}</span><span>Angriffsrichtung Heim →</span></p>
        </section>
        <aside>
          <PlayerCard p={shown} carrier={state?.carrier ?? null} teamNames={state?.teamNames} receiver={!!shown && isReceiver(orders, shown.id)} />
          <HowTo />
          <div className="panel"><h2>Spielbericht</h2>
            <ul className="log">{log.map(l => <li key={l.key} className={l.tone ?? ''}><span>P{l.phase}</span>{l.text}</li>)}</ul>
          </div>
          <p className="muted">Erfundene Teams und Spielerwerte. Gewürfelt wird auf dem Server mit festem Startwert: gleiche Befehle ergeben denselben Spielverlauf.</p>
        </aside>
      </main>
    </>
  );
}
