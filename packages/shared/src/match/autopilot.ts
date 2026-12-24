import { OPP_22, POSTS } from '../constants.ts';
import { dist } from '../geometry.ts';
import { kickRange } from '../players.ts';
import { Rng } from '../rng.ts';
import { applyCommand } from './engine.ts';
import { lineoutTargets } from './lineout.ts';
import { commitOptions, maulBreakers } from './plays.ts';
import { RuleError, canOffload, canPass, findPlayer } from './rules.ts';
import { BACK_STEP, FWD_STEP, isBack, runLine, runStyle } from './runlines.ts';
import type { Command, MatchState, Order } from './types.ts';
import { findsSpace, offloadTry, visionOf } from './mental.ts';
import { backfield, hasChaser, homeStyle, progressOf, kickChance, kickTarget, kicksWell, liveStyle, penaltyChoice, pickKick, zoneOf } from './kicking.ts';

/**
 * Autopilot für Heim („Spiel verlassen und den Rest simulieren“): einfache, regelkonforme Entscheidungen
 * wie ein vorsichtiger Trainer. Gleicher Spielstand ergibt dieselbe Entscheidung.
 */
export function autoCommand(s: MatchState, r: Rng): Command {
  const f = s.flags;
  if (f.ruckDef) {
    const o = commitOptions(s);
    // Blitz nach der Grundeinstellung der Taktik (die Engine setzt sie ohne eigene Wahl selbst ein)
    return { type: 'commit', n: Math.min(o.length - 1, f.ruckDef.kind === 'ruck' ? 1 : 4) };
  }
  const ls = f.lineoutSet;
  if (ls) {
    if (ls.thr === 'h' && !ls.count) return { type: 'lineout', count: 7 };
    const tg = lineoutTargets(s.players, ls.thr, ls.count!);
    return { type: 'lineout', target: tg[Math.floor(r.next() * tg.length)] ?? 'none' };
  }
  if (f.notice) return { type: 'ack' };
  if (f.quickThrow) return { type: 'quickthrow', go: r.next() < 0.5 };
  if (f.letGo) return { type: 'letgo', go: f.letGo.chance >= 0.5 };
  if (f.deadChoice) return { type: 'deadball', pick: 'scrum' };
  if (f.shortKo) return { type: 'shortko', pick: f.shortKo.catcher ? 'play' : 'scrum' };
  if (f.restart) { const k = findPlayer(s, f.restart.kicker); return { type: 'restart', x: k.x + 25, y: 35 + (r.next() - 0.5) * 30 }; }
  if (f.conv) return { type: 'conv' };
  if (f.halftime) return { type: 'halftime' };
  if (f.maulOpt) {
    // Steht der Maul, bricht hinten manchmal der letzte Spieler mit einem Partner aus (Law 16)
    if (maulBreakers(s, f.maulOpt) && r.next() < 0.2) return { type: 'maul', push: false, brk: { option: r.next() < 0.5 ? 'pass' : 'dummy', dir: r.next() < 0.5 ? -1 : 1 } };
    return { type: 'maul', push: r.next() < 0.5 };
  }
  // Stabiles eigenes Scrum nahe der gegnerischen Mallinie: einmal weiter schieben (Chance auf Pushover Try)
  if (f.scrumOpen && s.ball.held === 'h9' && !f.scrumPushes && findPlayer(s, 'h9').x >= OPP_22 && r.next() < 0.6) return { type: 'scrumPush' };
  const c = findPlayer(s, s.carrier);
  if (c.team !== 'h' || (s.ball.held !== c.id && f.ground?.id !== c.id)) return { type: 'turn', orders: [] };
  if (f.ground?.id === c.id) return { type: 'turn', orders: [] };
  const style = liveStyle(homeStyle(s), s, 'h'), zone = zoneOf('h', c.x);
  if (f.pen === c.id) {
    // Straftritt: aufs Tor in Reichweite, sonst ins Aus (Lineout); kurz vor Schluss mit Rückstand auf den Versuch
    const pick = penaltyChoice(s, 'h', zone, dist(c, POSTS), style);
    if (pick === 'goal') return { type: 'goal' };
    return { type: 'turn', orders: [{ player: c.id, type: 'kick', x: Math.min(c.x + 30, 104), y: c.y < 35 ? -2 : 72, free: true, pen: true }] };
  }
  if (f.fk === c.id) return { type: 'turn', orders: [{ player: c.id, type: 'run', x: c.x + 8, y: c.y }] };
  if (f.contact) {
    const off = s.players.find(p => canOffload(c, p));
    const u = r.next();
    // Tendenz wie im echten Spiel: Backs weichen eher aus (Side-Step), Stürmer gehen eher mit Kraft in den Kontakt
    const how = r.next() < (isBack(c) ? BACK_STEP : FWD_STEP) ? 'step' : 'power';
    // Kreative Ballträger versuchen öfter den Offload
    const riskM = style.risk === 'bold' ? 1.6 : style.risk === 'safe' ? 0.4 : 1;
    const o: Order = off && u < offloadTry(c) * riskM ? { player: c.id, type: 'contact', how: 'offload', to: off.id } : { player: c.id, type: 'contact', how: u < 0.85 ? how : 'ground' };
    return { type: 'turn', orders: [o] };
  }
  const u = r.next();
  // Kicken nach Feldzone und Taktik (kicking.ts): eigene 22 befreien, eigene Hälfte Raumgewinn, vorne nur in freien Raum.
  // Kicken die Spieler, die es können (9, 10, 12, 15), in der eigenen 22 notfalls jeder
  if (kicksWell(c) || zone === 'own22') {
    const bf = backfield(s, 'h', c), phase = Math.max(0, (f.phaseNo ?? 1) - 1);
    if (u < kickChance(zone, phase, style, bf.open) * (kicksWell(c) ? 1 : 0.5)) {
      const kind = pickKick(zone, style, bf.open, c, r.next(), progressOf('h', c.x), hasChaser(s, 'h', c, bf.side));
      const t = kickTarget(kind, 'h', c, bf, () => r.next());
      const max = kickRange(c);
      const d = Math.hypot(t.x - c.x, t.y - c.y);
      // Ins Aus: Die Seite bleibt das Ziel, bei zu kurzer Kickweite geht der Kick dafür weniger weit nach vorn
      if (kind === 'touch' && d > max) {
        const dy = Math.abs(t.y - c.y), dx = Math.sqrt(Math.max(0, max * max - dy * dy));
        return { type: 'turn', orders: [{ player: c.id, type: 'kick', x: c.x + dx, y: t.y }] };
      }
      // Nicht weiter zielen, als der Spieler kicken kann
      const k = d > max ? max / d : 1;
      return { type: 'turn', orders: [{ player: c.id, type: 'kick', x: c.x + (t.x - c.x) * k, y: c.y + (t.y - c.y) * k }] };
    }
  }
  // Kurze, sichere Pässe wie im echten Spiel (die meisten Pässe gehen über 3 bis 10 m)
  const defs = s.players.filter(p => p.team !== 'h' && !p.off && !(f.bound ?? []).includes(p.id));
  // Durchbruch: Höchstens zwei Verteidiger stehen noch vor dem Ballträger, der Rest ist überlaufen und muss erst zurück
  // hinter den Ball (Law 10). Dann kein langer Rückpass: weiterlaufen und im Zweifel den Tackle nehmen, die nächste Phase
  // kommt schnell gegen eine ungeordnete Abwehr. Gepasst wird nur auf einen Mitspieler etwa auf gleicher Höhe.
  const broken = defs.filter(d => d.x > c.x + 1).length <= 2;
  const recs = s.players.filter(p => canPass(c, p) && dist(c, p) >= 2 && (!broken || c.x - p.x <= BREAK_BACK)).sort((a, b) => dist(c, a) - dist(c, b));
  if (recs.length && u < (broken ? 0.35 : 0.72)) {
    // Spielübersicht: Wer das Feld liest, findet den Mitspieler mit dem meisten Raum (Abstand zum nächsten Verteidiger)
    const room = (p: { x: number; y: number }) => Math.min(99, ...defs.map(d => dist(d, p)));
    const free = recs.reduce((a, p) => (room(p) > room(a) ? p : a));
    const to = room(free) >= room(recs[0]) + 4 && r.next() < findsSpace(c) ? free : recs[Math.floor(r.next() * Math.min(2, recs.length))];
    return { type: 'turn', orders: [{ player: c.id, type: 'pass', to: to.id }] };
  }
  const e = runLine(c, 1, c.spd, defs, runStyle(c), c.y + (r.next() - 0.5) * 4, visionOf(c), () => r.next());
  return { type: 'turn', orders: [{ player: c.id, type: 'run', x: e.x, y: e.y }] };
}

/** Nach einem Durchbruch: Pass höchstens so weit nach hinten (m) */
export const BREAK_BACK = 3;

/** Spielt den Rest des Spiels mit dem Autopiloten durch (bis zum Abpfiff) und liefert den Endstand. */
export function simulateToEnd(state: MatchState, maxSteps = 4000): MatchState {
  let s = state;
  const r = new Rng((s.seed ^ (s.phase * 2654435761)) | 0);
  if (s.phase === 0) s = applyCommand(s, { type: 'kickoff' }).state;
  for (let i = 0; i < maxSteps && !s.clock?.over; i++) {
    let cmd = autoCommand(s, r);
    try {
      const res = applyCommand(s, cmd);
      s = res.state;
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      cmd = { type: 'turn', orders: [] };
      try { s = applyCommand(s, cmd).state; } catch { break; }
    }
  }
  return s;
}

/** Ein regelkonformer Autopilot-Befehl: wird vorab geprüft, sonst ein leerer Zug (für den Liveticker). */
export function autoStep(s: MatchState, r: Rng): Command {
  if (s.phase === 0) return { type: 'kickoff' };
  const cmd = autoCommand(s, r);
  try { applyCommand(s, cmd); return cmd; } catch (e) { if (!(e instanceof RuleError)) throw e; }
  return { type: 'turn', orders: [] };
}
