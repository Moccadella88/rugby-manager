import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  H, MatchEngine, Rng, RuleError, W, applyCommand, availableActions, canOffload, canPass, createMatch, dist, findPlayer,
  normalizeOrders, passRange, windDrift, BENCH, SAMPLE_SQUADS, SAMPLE_TEAMS, STARTERS, defaultLineup, lineupToTeam, outOfPosition,
  swapInLineup, validateLineup, type Command, type MatchState, type Order,
} from '../src/index.ts';

const started = (seed = 42): MatchState => applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' }).state;

/** Wählt zufällige, regelkonforme Befehle aus dem Aktionsmenü (wie ein Spieler am Bildschirm). */
function randomCommand(s: MatchState, r: Rng): Command {
  const c = findPlayer(s, s.carrier);
  if (c.team !== 'h' || s.ball.held !== c.id) return { type: 'turn', orders: [] };
  const menu = availableActions(s, [], [c.id]);
  const ids = menu?.actions.map(a => a.id).filter(id => id !== 'clear') ?? [];
  const pick = ids[Math.floor(r.next() * ids.length)];
  const orders: Order[] = [];
  // Unterstützer schicken
  for (const p of s.players) if (p.team === 'h' && !p.off && p !== c && r.next() < 0.2) orders.push({ player: p.id, type: 'run', x: c.x - 2, y: c.y + (r.next() - 0.5) * 6 });
  switch (pick) {
    case 'goal': case 'drop': case 'pscrum': case 'markset': return { type: pick };
    case 'run': orders.push({ player: c.id, type: 'run', x: c.x + c.spd, y: c.y + (r.next() - 0.5) * 6 }); break;
    case 'step': orders.push({ player: c.id, type: 'step', x: c.x + c.spd, y: c.y }); break;
    case 'pass': {
      const rec = s.players.find(p => canPass(c, p));
      if (rec) { orders.splice(0, orders.length); orders.push({ player: c.id, type: 'pass', to: rec.id }); }
      break;
    }
    case 'kick': orders.push({ player: c.id, type: 'kick', x: c.x + 30, y: r.next() < 0.3 ? -2 : c.y }); break;
    case 'mark': orders.push({ player: c.id, type: 'kick', x: c.x + 35, y: c.y, free: true }); break;
    case 'touch': orders.push({ player: c.id, type: 'kick', x: c.x + 30, y: -2, free: true, pen: true }); break;
    case 'c_power': case 'c_step': case 'c_ground':
      orders.push({ player: c.id, type: 'contact', how: pick.slice(2) as 'power' | 'step' | 'ground' }); break;
    case 'c_offload': {
      const rec = s.players.find(p => canOffload(c, p));
      if (rec) orders.push({ player: c.id, type: 'contact', how: 'offload', to: rec.id });
      break;
    }
  }
  // Im Kontakt keine Laufbefehle für den Ballträger
  return { type: 'turn', orders: orders.filter(o => !(s.flags.contact && o.player === c.id && o.type === 'run')) };
}

function simulate(seed: number, turns: number) {
  let s = started(seed);
  const r = new Rng(seed * 7 + 1);
  const all = [];
  for (let i = 0; i < turns; i++) {
    const cmd = randomCommand(s, r);
    const res = applyCommand(s, cmd);
    all.push(...res.events);
    s = res.state;
  }
  return { s, events: all };
}

test('Zufallsgenerator ist deterministisch', () => {
  const a = new Rng(123), b = new Rng(123);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const d = new Rng(5);
  for (let i = 0; i < 1000; i++) { const v = d.d6(); assert.ok(v >= 1 && v <= 6); }
});

test('Anstoß startet das Spiel und gibt Heim den Ball oder ein Gedränge', () => {
  const s = started(1);
  assert.equal(s.phase, 1);
  const c = findPlayer(s, s.carrier);
  assert.ok(s.ball.held, 'Ball hat einen Besitzer');
  assert.ok(c.team === 'h' || c.team === 'g');
});

test('Passweite hängt von Passen und Kraft ab', () => {
  const s = createMatch({ id: 't', seed: 1 });
  assert.equal(passRange(findPlayer(s, 'h9')), 12 + 3 * 5 + 1 * 2);
  assert.equal(passRange(findPlayer(s, 'h1')), 12 + 0 + 3 * 2);
});

test('Vorpass wird abgelehnt', () => {
  const s = started(3);
  const c = findPlayer(s, s.carrier);
  if (c.team !== 'h') return;
  const ahead = s.players.find(p => p.team === 'h' && p !== c && p.x > c.x + 1);
  if (!ahead) return;
  assert.throws(() => normalizeOrders(s, [{ player: c.id, type: 'pass', to: ahead.id }]), RuleError);
});

test('Laufziele werden auf das Tempo begrenzt', () => {
  const s = started(4);
  const p = s.players.find(q => q.team === 'h' && q.id !== s.carrier)!;
  const [o] = normalizeOrders(s, [{ player: p.id, type: 'run', x: p.x + 50, y: p.y }]);
  assert.ok(o.type === 'run' && Math.abs(dist(p, o) - p.spd) < 1e-6);
});

test('Ein weit entfernter Verteidiger erreicht den Läufer nicht, ein naher schon', () => {
  const s = createMatch({ id: 't', seed: 9 });
  for (const p of s.players) { p.x = p.team === 'h' ? 5 : 115; p.y = 35; }
  const e = new MatchEngine(s);
  const g = findPlayer(s, 'g7');
  g.x = 60; g.y = 20;
  const far = e.defend({ x: 40, y: 50 }, { x: 48, y: 50 }, 8);
  assert.equal(far.tk, null, 'zu weit weg: Läufer kommt durch');
  g.x = 46; g.y = 52;
  const near = e.defend({ x: 40, y: 50 }, { x: 48, y: 50 }, 8);
  assert.equal(near.tk?.def.id, 'g7');
});

test('Wind versetzt Kicks proportional zu Stärke und Weite', () => {
  const d1 = windDrift({ a: 0, s: 30 }, { x: 0, y: 0 }, { x: 40, y: 0 });
  assert.ok(Math.abs(d1.x - 9.6) < 1e-9 && Math.abs(d1.y) < 1e-9);
  const d0 = windDrift({ a: 1, s: 0 }, { x: 0, y: 0 }, { x: 40, y: 0 });
  assert.equal(Math.hypot(d0.x, d0.y), 0);
});

test('Gleicher Seed und gleiche Befehle ergeben dasselbe Spiel', () => {
  const a = simulate(77, 60), b = simulate(77, 60);
  assert.deepEqual(a.s, b.s);
  assert.deepEqual(a.events, b.events);
});

test('Ein Befehl verändert den übergebenen Zustand nicht', () => {
  const s = started(8);
  const copy = structuredClone(s);
  applyCommand(s, { type: 'turn', orders: [] });
  assert.deepEqual(s, copy);
});

test('Lange Zufallsspiele laufen fehlerfrei und bleiben gültig', () => {
  for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const { s, events } = simulate(seed, 150);
    assert.ok(s.phase > 100, `Seed ${seed}: Phasen ${s.phase}`);
    assert.ok(s.score.h >= 0 && s.score.g >= 0);
    for (const p of s.players) assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, `${p.id} außerhalb: ${p.x}/${p.y}`);
    assert.ok(s.ball.held === null || s.players.some(p => p.id === s.ball.held));
    assert.ok(events.some(e => e.type === 'duel'));
  }
});

test('Aktionsmenü im Kontakt bietet die Kontakt-Optionen an', () => {
  let s = started(11);
  const r = new Rng(3);
  for (let i = 0; i < 200 && !s.flags.contact; i++) s = applyCommand(s, randomCommand(s, r)).state;
  if (!s.flags.contact) return;
  const ids = availableActions(s, [], [s.carrier])!.actions.map(a => a.id);
  for (const id of ['c_power', 'c_step', 'c_ground', 'pass']) assert.ok(ids.includes(id), id);
});

/* ---------- Kader und Aufstellung ---------- */

test('Kader: 15 Starter und 8 Ersatzspieler, Standardaufstellung entspricht den Beispielteams', () => {
  for (const t of ['h', 'g'] as const) {
    assert.equal(SAMPLE_SQUADS[t].players.length, STARTERS + BENCH);
    assert.equal(BENCH, 8);
    assert.deepEqual(lineupToTeam(SAMPLE_SQUADS[t]), SAMPLE_TEAMS[t]);
  }
});

test('Aufstellung: Tausch über Positionen und mit der Bank landet im Match', () => {
  const sq = SAMPLE_SQUADS.h;
  let l = defaultLineup(sq);
  l = swapInLineup(l, 'h-1', 'h-11');   // Pfeiler Becker ↔ Außen Roth
  l = swapInLineup(l, 'h-10', 'h-22');  // Verbindungshalb Frank ↔ Bankspieler Weber
  const team = lineupToTeam(sq, l);
  assert.equal(team.players.length, 15);
  const p1 = team.players.find(p => p.id === 'h1')!, p11 = team.players.find(p => p.id === 'h11')!, p10 = team.players.find(p => p.id === 'h10')!;
  assert.equal(p1.name, 'Roth'); assert.equal(p1.pos, 'Pfeiler'); assert.equal(p1.spd, 10);
  assert.equal(p11.name, 'Becker'); assert.equal(p11.spd, 6);
  assert.equal(p10.name, 'Weber');
  assert.ok(!team.players.some(p => p.name === 'Frank'));
  assert.ok(outOfPosition(sq.players[0], 10));
  const s = applyCommand(createMatch({ id: 't', seed: 3, teams: { h: team, g: lineupToTeam(SAMPLE_SQUADS.g) } }), { type: 'kickoff' }).state;
  assert.equal(findPlayer(s, 'h1')?.name, 'Roth');
});

test('Aufstellung: ungültige Aufstellungen werden abgelehnt', () => {
  const sq = SAMPLE_SQUADS.h, l = defaultLineup(sq);
  assert.throws(() => validateLineup(sq, l.slice(0, 22)), RuleError);
  assert.throws(() => validateLineup(sq, [...l.slice(0, 22), l[0]]), RuleError);
  assert.throws(() => validateLineup(sq, [...l.slice(0, 22), 'g-1']), RuleError);
  assert.throws(() => validateLineup(sq, 'quatsch'), RuleError);
});
