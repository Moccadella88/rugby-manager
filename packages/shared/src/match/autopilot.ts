import { POSTS } from '../constants.ts';
import { dist } from '../geometry.ts';
import { kickRange } from '../players.ts';
import { Rng } from '../rng.ts';
import { applyCommand } from './engine.ts';
import { lineoutTargets } from './lineout.ts';
import { commitOptions } from './plays.ts';
import { RuleError, canOffload, canPass, findPlayer } from './rules.ts';
import type { Command, MatchState, Order } from './types.ts';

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
  if (f.maulOpt) return { type: 'maul', push: r.next() < 0.5 };
  const c = findPlayer(s, s.carrier);
  if (c.team !== 'h' || (s.ball.held !== c.id && f.ground?.id !== c.id)) return { type: 'turn', orders: [] };
  if (f.ground?.id === c.id) return { type: 'turn', orders: [] };
  if (f.pen === c.id) return dist(c, POSTS) <= 40 ? { type: 'goal' } : { type: 'turn', orders: [{ player: c.id, type: 'kick', x: c.x + 30, y: c.y < 35 ? -2 : 72, free: true, pen: true }] };
  if (f.fk === c.id) return { type: 'turn', orders: [{ player: c.id, type: 'run', x: c.x + 8, y: c.y }] };
  if (f.contact) {
    const off = s.players.find(p => canOffload(c, p));
    const u = r.next();
    const o: Order = off && u < 0.15 ? { player: c.id, type: 'contact', how: 'offload', to: off.id } : { player: c.id, type: 'contact', how: u < 0.65 ? 'power' : u < 0.85 ? 'step' : 'ground' };
    return { type: 'turn', orders: [o] };
  }
  const u = r.next();
  // Tief in der eigenen Hälfte: weit kicken
  if (c.x < 35 && u < 0.6) return { type: 'turn', orders: [{ player: c.id, type: 'kick', x: c.x + kickRange(c) * 0.85, y: c.y + (r.next() - 0.5) * 20 }] };
  // Kurze, sichere Pässe wie im echten Spiel (die meisten Pässe gehen über 3 bis 10 m)
  const recs = s.players.filter(p => canPass(c, p) && dist(c, p) >= 2).sort((a, b) => dist(c, a) - dist(c, b));
  if (recs.length && u < 0.72) return { type: 'turn', orders: [{ player: c.id, type: 'pass', to: recs[Math.floor(r.next() * Math.min(2, recs.length))].id }] };
  return { type: 'turn', orders: [{ player: c.id, type: 'run', x: c.x + c.spd, y: c.y + (r.next() - 0.5) * 8 }] };
}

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
