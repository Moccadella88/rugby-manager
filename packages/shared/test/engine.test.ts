import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  H, MatchEngine, Rng, RuleError, W, applyCommand, availableActions, canOffload, canPass, createMatch, dist, findPlayer,
  normalizeOrders, passRange, windDrift, BENCH, SAMPLE_SQUADS, SAMPLE_TEAMS, STARTERS, defaultLineup, lineupToTeam, outOfPosition,
  swapInLineup, validateLineup, POD_GROUPS, activePods, crossPartners, dummyPassTargets, loopPartners, podSystem, podTargets, setPlayActions,
  teamSkill, validateSetPlay, commitOptions, formPods, kickoffFormation, commitHelpers, jumpBonus, packWeight, weightEdge, type Command, type MatchState, type Order,
} from '../src/index.ts';

const started = (seed = 42): MatchState => applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' }).state;

/** Wählt zufällige, regelkonforme Befehle aus dem Aktionsmenü (wie ein Spieler am Bildschirm). */
function randomCommand(s: MatchState, r: Rng): Command {
  if (s.flags.ruckDef) return { type: 'commit', n: Math.floor(r.next() * commitOptions(s).length) };
  const c = findPlayer(s, s.carrier);
  if (c.team !== 'h' || s.ball.held !== c.id) return { type: 'turn', orders: [] };
  const menu = availableActions(s, [], [c.id]);
  const ids = [...(menu?.actions.map(a => a.id).filter(id => id !== 'clear') ?? []), ...setPlayActions(s, [c.id]).map(a => a.id)];
  const pick = ids[Math.floor(r.next() * ids.length)];
  const orders: Order[] = [];
  // Unterstützer schicken
  for (const p of s.players) if (p.team === 'h' && !p.off && p !== c && r.next() < 0.2) orders.push({ player: p.id, type: 'run', x: c.x - 2, y: c.y + (r.next() - 0.5) * 6 });
  switch (pick) {
    case 'goal': case 'drop': case 'pscrum': case 'markset': return { type: pick };
    case 'play_loop': return { type: 'play', setPlay: { play: 'loop', partner: loopPartners(s)[0].id } };
    case 'play_cross': {
      const b = crossPartners(s)[0], opt = (['give', 'dummy', 'dummyPass'] as const)[Math.floor(r.next() * 3)];
      const out = dummyPassTargets(s, b.id)[0];
      if (opt === 'dummyPass' && out) return { type: 'play', setPlay: { play: 'cross', partner: b.id, option: 'dummyPass', to: out.id } };
      return { type: 'play', setPlay: { play: 'cross', partner: b.id, option: opt === 'dummyPass' ? 'dummy' : opt } };
    }
    case 'pod_0': case 'pod_1': {
      const pod = Number(pick.slice(4)), opt = (['crash', 'pop', 'back'] as const)[Math.floor(r.next() * 3)];
      if (opt === 'crash') return { type: 'play', setPlay: { play: 'pod', pod, option: 'crash' } };
      const t = podTargets(s, pod, opt)[0];
      return t ? { type: 'play', setPlay: { play: 'pod', pod, option: opt, to: t.id } } : { type: 'play', setPlay: { play: 'pod', pod, option: 'crash' } };
    }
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
  l = swapInLineup(l, 'h-1', 'h-11');   // Loosehead Prop Becker ↔ Left Wing Roth
  l = swapInLineup(l, 'h-10', 'h-22');  // Fly-half Frank ↔ Bankspieler Weber
  const team = lineupToTeam(sq, l);
  assert.equal(team.players.length, 15);
  const p1 = team.players.find(p => p.id === 'h1')!, p11 = team.players.find(p => p.id === 'h11')!, p10 = team.players.find(p => p.id === 'h10')!;
  assert.equal(p1.name, 'Roth'); assert.equal(p1.pos, 'Loosehead Prop'); assert.equal(p1.spd, 10);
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

/* ---------- Spielzüge und Pods ---------- */

/** Spielstand direkt nach einem gewonnenen Ruck bei x/y (Pods aufgestellt). */
function afterRuck(seed: number, x = 50, y = 30): MatchState {
  const e = new MatchEngine(structuredClone(started(seed)));
  e.act(() => e.reform(x, y));
  e.finish();
  return e.s;
}

/** Spielstand mit freiem Ballbesitz für Nr. 10 nach einem Ruck. */
function tenHasBall(seed: number): MatchState {
  const s = afterRuck(seed);
  s.flags.pods = null;
  s.carrier = 'h10';
  s.ball.held = 'h10';
  return s;
}

test('Pods: nach dem Ruck 1-3-3-1, Teamskill wird berechnet (Demo: immer aktiv)', () => {
  const s = afterRuck(5);
  const info = podSystem(s);
  assert.ok(info.active);
  assert.ok(info.skill > 0 && info.skill <= 3);
  assert.equal(teamSkill(s.players.filter(p => p.team === 'h')), info.skill);
  assert.deepEqual(activePods(s), POD_GROUPS.map(g => g.map(n => 'h' + n)));
  // Pod-Partner stehen dicht beim Führer
  for (const g of activePods(s)) for (const id of g.slice(1)) assert.ok(dist(findPlayer(s, g[0]), findPlayer(s, id)) < 4);
  assert.ok(setPlayActions(s, ['h9']).some(a => a.id === 'pod_0'));
  // Ein Einzelbefehl löst die Pods wieder auf
  const t = applyCommand(s, { type: 'turn', orders: [] }).state;
  assert.equal(t.flags.pods, null);
});

test('Loop 10-12-10: Nr. 10 bekommt den Ball zurück (oder Knock-on)', () => {
  let back = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = tenHasBall(seed);
    const partner = loopPartners(s).find(p => p.id === 'h12') ?? loopPartners(s)[0];
    assert.ok(partner, 'Loop-Partner vorhanden');
    const res = applyCommand(s, { type: 'play', setPlay: { play: 'loop', partner: partner.id } });
    assert.ok(res.events.some(e => e.type === 'banner' && e.text === 'LOOP'));
    const holds = res.events.filter(e => e.type === 'hold' && e.id).map(e => (e as { id: string }).id);
    if (holds[0] === partner.id && holds[1] === 'h10') back++;
  }
  assert.ok(back > 20, `Rückpass in den meisten Spielen angekommen (${back}/40)`);
});

test('Crosslauf: Ball geben, Dummy und Dummy mit Pass nach außen', () => {
  const seen = { give: 0, dummy: 0, dummyPass: 0 };
  for (let seed = 1; seed <= 30; seed++) {
    const s = tenHasBall(seed), b = crossPartners(s)[0];
    assert.ok(b);
    for (const option of ['give', 'dummy', 'dummyPass'] as const) {
      const to = option === 'dummyPass' ? dummyPassTargets(s, b.id).find(p => p.n >= 11)?.id : undefined;
      if (option === 'dummyPass' && !to) continue;
      const res = applyCommand(s, { type: 'play', setPlay: { play: 'cross', partner: b.id, option, to } });
      const firstHold = res.events.find(e => e.type === 'hold' && e.id) as { id: string } | undefined;
      if (option === 'give' && firstHold?.id === b.id) seen.give++;
      if (option === 'dummy' && (!firstHold || firstHold.id === 'h10' || res.state.carrier === 'h10')) seen.dummy++;
      if (option === 'dummyPass' && firstHold?.id === to) seen.dummyPass++;
    }
  }
  assert.ok(seen.give > 10 && seen.dummy > 10 && seen.dummyPass > 10, JSON.stringify(seen));
});

test('Täuschung gelingt: ausgespielte Verteidiger können nicht tackeln', () => {
  let bitten = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = tenHasBall(seed), b = crossPartners(s)[0];
    const res = applyCommand(s, { type: 'play', setPlay: { play: 'cross', partner: b.id, option: 'dummy' } });
    const duel = res.events.find(e => e.type === 'duel' && e.title === 'Spielzug: Dummy');
    assert.ok(duel);
    if (duel.type === 'duel' && duel.win) {
      bitten++;
      assert.ok(res.events.some(e => e.type === 'log' && e.text.includes('beißt auf den Crossläufer')));
    }
  }
  assert.ok(bitten > 0 && bitten < 40, `Täuschung mal ja, mal nein (${bitten}/40)`);
});

test('Pod-Spielzüge: Crash, Pop-Pass und Pass hinter den Pod', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = afterRuck(seed);
    for (const pod of [0, 1]) {
      const r1 = applyCommand(s, { type: 'play', setPlay: { play: 'pod', pod, option: 'crash' } });
      assert.ok(r1.events.some(e => e.type === 'duel' && e.title === 'Pod: Welche Option?') || r1.events.some(e => e.type === 'duel' && !e.win));
      for (const option of ['pop', 'back'] as const) {
        const t = podTargets(s, pod, option)[0];
        assert.ok(t, `Ziel für ${option}`);
        if (option === 'back') assert.ok(t.n >= 9);
        else assert.ok(activePods(s)[pod].includes(t.id));
        applyCommand(s, { type: 'play', setPlay: { play: 'pod', pod, option, to: t.id } });
      }
    }
  }
});

test('Spielzüge werden geprüft', () => {
  const s = tenHasBall(3);
  assert.throws(() => validateSetPlay(s, { play: 'pod', pod: 0, option: 'crash' }), RuleError);
  const ahead = s.players.find(p => p.team === 'h' && p.x > findPlayer(s, 'h10').x + 1)!;
  assert.throws(() => validateSetPlay(s, { play: 'loop', partner: ahead.id }), RuleError);
  assert.throws(() => validateSetPlay(s, { play: 'loop', partner: 'g10' }), RuleError);
  const r = afterRuck(3);
  assert.throws(() => validateSetPlay(r, { play: 'pod', pod: 0, option: 'pop', to: 'h10' }), RuleError);
  assert.throws(() => validateSetPlay(r, { play: 'pod', pod: 5, option: 'crash' }), RuleError);
  // Im Kontakt keine Spielzüge
  const c = tenHasBall(3);
  c.flags.contact = { carrier: 'h10', def: 'g6' };
  assert.throws(() => validateSetPlay(c, { play: 'loop', partner: loopPartners(tenHasBall(3))[0].id }), RuleError);
});

/* ---------- Größe und Gewicht ---------- */

test('Größe und Gewicht: Werte je Spieler, Lineout-Bonus und Scrum-Gewichtsvorteil', () => {
  for (const p of SAMPLE_SQUADS.h.players) { assert.ok(p.ht >= 165 && p.ht <= 210); assert.ok(p.wt >= 70 && p.wt <= 135); }
  assert.equal(jumpBonus({ ht: 201 }), 2);
  assert.equal(jumpBonus({ ht: 195 }), 1);
  assert.equal(jumpBonus({ ht: 185 }), 0);
  assert.equal(weightEdge(940, 880), 2);
  assert.equal(weightEdge(915, 905), 0);
  assert.equal(weightEdge(900, 960), 0);
  // Leichte Packung (Backs im Sturm) ist im Scrum deutlich leichter
  const sq = SAMPLE_SQUADS.h;
  let l = defaultLineup(sq);
  for (let i = 0; i < 3; i++) l = swapInLineup(l, sq.players[i].id, sq.players[8 + i].id);
  assert.ok(packWeight(lineupToTeam(sq, l).players) < packWeight(lineupToTeam(sq).players) - 80);
});

test('Scrum und Lineout zeigen Gewicht und Größe in der Würfelprobe', () => {
  let scrum = false, lineout = false;
  for (let seed = 1; seed <= 30 && !(scrum && lineout); seed++) {
    const ev = simulate(seed, 40).events;
    scrum ||= ev.some(e => e.type === 'duel' && e.title === 'Scrum' && /Gewicht/.test(e.a.stat ?? ''));
    lineout ||= ev.some(e => e.type === 'duel' && e.title === 'Lineout' && /Größe/.test(e.a.stat ?? '') && /cm/.test(e.a.who));
  }
  assert.ok(scrum && lineout);
});

/* ---------- Gast-Angriff, Aufsprung, Seitenaus (Law 18, 21) ---------- */

/** Heim-Nr. 10 hat den Ball bei x/y, alle Gast-Spieler weit weg im eigenen Malfeld. */
function tenAt(seed: number, x: number, y: number): MatchState {
  const s = tenHasBall(seed);
  const p = findPlayer(s, 'h10');
  p.x = x; p.y = y;
  for (const g of s.players) if (g.team === 'g') { g.x = 116; g.y = 5 + (g.n * 4); }
  for (const h of s.players) if (h.team === 'h' && h.id !== 'h10') { h.x = Math.max(2, x - 15); h.y = 5 + h.n * 4; }
  s.ball = { x: x + 0.9, y: y - 0.9, held: 'h10' };
  s.flags.taken22 = false; s.flags.takenHalf = false;
  return s;
}
const logs = (ev: { type: string; text?: string }[]) => ev.filter(e => e.type === 'log').map(e => e.text!);

test('Direkt ins Aus von außerhalb der 22: Lineout auf Höhe des Kicks', () => {
  const s = tenAt(1, 50, 20);
  s.wind = { a: 0, s: 0 };
  const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 75, y: -8 }] });
  const l = logs(res.events);
  if (l.some(t => t.includes('springt ins Seitenaus') || t.includes('Ball kommt auf'))) return; // Kick landete im Feld (Streuung)
  assert.ok(l.some(t => t.includes('kein Raumgewinn')), l.join(' / '));
  assert.ok(l.some(t => /Lineout bei 50 m/.test(t)), l.join(' / '));
});

test('Direkt ins Aus aus der eigenen 22: Raumgewinn, außer der Ball wurde selbst in die 22 getragen', () => {
  let gain = 0, back = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const a = tenAt(seed, 25, 20);
    a.wind = { a: 0, s: 0 };
    const ra = applyCommand(a, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 50, y: -8 }] });
    if (logs(ra.events).some(t => t.includes('Raumgewinn zählt'))) gain++;
    // Ball selbst aus 36 m in die 22 getragen, dann gekickt
    const b = tenAt(seed, 36, 20);
    b.wind = { a: 0, s: 0 };
    const rb1 = applyCommand(b, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 28, y: 20 }] }).state;
    assert.equal(rb1.flags.taken22, true);
    const rb = applyCommand(rb1, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 55, y: -8 }] });
    if (logs(rb.events).some(t => t.includes('selbst in die eigene 22'))) back++;
  }
  assert.ok(gain >= 5 && back >= 5, `gain ${gain}, back ${back}`);
});

test('Kick in den freien Raum: Ball springt auf und rollt, jemand nimmt ihn auf oder er geht ins Aus', () => {
  let bounced = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = tenAt(seed, 40, 35);
    for (const g of s.players) if (g.team === 'g') { g.x = 112 + (g.n % 3); g.y = 10 + g.n * 3; }
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 80, y: 35 }] });
    const l = logs(res.events);
    if (l.some(t => t.includes('Ball kommt auf'))) {
      bounced++;
      assert.ok(l.some(t => /nimmt den springenden Ball auf|Seitenaus|Malfeld|50:22/.test(t)), l.join(' / '));
    }
  }
  assert.ok(bounced > 20, `Aufsprünge: ${bounced}/30`);
});

/** Gast-Angriff ab x durchspielen; bei jedem Ruck oder Maul schickt Heim n Spieler (oder eine Funktion entscheidet). */
function aiAttackRun(seed: number, x: number, n: number | ((s: MatchState) => number) = 1, steps = 12) {
  const e = new MatchEngine(structuredClone(started(seed)));
  e.act(() => e.turnover(x, 35, 'Test.'));
  let state = e.s, events = e.finish();
  const all = [...events];
  for (let i = 0; i < steps && state.flags.ruckDef; i++) {
    const max = commitOptions(state).length - 1, k = typeof n === 'number' ? Math.min(n, max) : n(state);
    const res = applyCommand(state, { type: 'commit', n: k });
    all.push(...res.events);
    state = res.state;
  }
  return { state, events: all };
}

test('Gast-Angriff variiert: Kicks, Phasen mit Läufen und Pässen', () => {
  const kinds = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    for (const t of logs(aiAttackRun(seed, 60 + (seed % 5) * 8, 2).events)) {
      if (/^Gast Nr\. \d+ .*(kickt|schlägt|setzt)/.test(t)) kinds.add('kick');
      if (/Pick-and-Go/.test(t)) kinds.add('forwards');
      if (/erste Linie|über außen/.test(t)) kinds.add('backs');
      if (/Heim erobert den Ball am Ruck/.test(t)) kinds.add('turnover');
    }
  }
  for (const k of ['kick', 'forwards', 'backs', 'turnover']) assert.ok(kinds.has(k), `fehlt: ${k}`);
});

test('Ruck des Gasts: Heim wählt die Zahl der Spieler, mehr Spieler = mehr Turnover-Chance, aber Lücken in der Abwehr', () => {
  let asked = 0, checked = 0;
  for (let seed = 1; seed <= 40 && checked < 8; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.act(() => e.aiPhase({ x: 70, y: 35 }, 0));
    e.finish();
    const s = e.s, rd = s.flags.ruckDef;
    if (!rd || rd.kind !== 'ruck') continue;
    asked++;
    // Ballträger und Tackler sind gebunden
    assert.deepEqual(s.flags.bound, [rd.carrier, rd.tackler]);
    // Andere Befehle sind gesperrt, bis Heim entschieden hat
    assert.throws(() => applyCommand(s, { type: 'turn', orders: [] }), RuleError);
    const opts = commitOptions(s);
    assert.ok(opts.length >= 2);
    assert.throws(() => applyCommand(s, { type: 'commit', n: opts.length }), RuleError);
    for (let i = 1; i < opts.length; i++) assert.ok(opts[i].chance >= opts[i - 1].chance, 'Chance steigt mit jedem Spieler');
    assert.ok(opts[opts.length - 1].chance > opts[0].chance);
    // Geschickte Spieler fehlen in der nächsten Abwehrlinie: sie tackeln in der folgenden Phase nicht
    const n = opts.length - 1, helpers = commitHelpers(s, n).map(p => p.id);
    const res = applyCommand(s, { type: 'commit', n });
    const l = logs(res.events);
    assert.ok(l.some(t => /Heim schickt \d Spieler in den Ruck/.test(t)), l.join(' / '));
    const next = res.state.flags.ruckDef;
    if (next?.kind === 'ruck') {
      assert.ok(!helpers.includes(next.tackler!), 'Gebundener Spieler darf nicht tackeln');
      checked++;
    }
  }
  assert.ok(asked >= 8 && checked >= 3, `gefragt ${asked}, geprüft ${checked}`);
  // Statistik: alle Mann in den Ruck bringt öfter den Ball als die Linie zu halten
  const rate = (n: number) => {
    let t = 0, k = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const e = new MatchEngine(structuredClone(started(seed)));
      e.act(() => e.aiPhase({ x: 70, y: 35 }, 0));
      e.finish();
      if (e.s.flags.ruckDef?.kind !== 'ruck') continue;
      k++;
      if (logs(applyCommand(e.s, { type: 'commit', n: Math.min(n, commitOptions(e.s).length - 1) }).events).some(x => /Heim erobert den Ball am Ruck/.test(x))) t++;
    }
    return t / k;
  };
  assert.ok(rate(3) > rate(0), `${rate(3)} gegen ${rate(0)}`);
});

test('Gebundene Spieler am eigenen Ruck nehmen nicht an Pods teil', () => {
  const s = started(4);
  const bound = ['h2', 'h1', 'h8', 'g6'];
  const e = new MatchEngine(structuredClone(s));
  e.act(() => e.reform(50, 30, bound));
  e.finish();
  const pods = activePods(e.s);
  assert.deepEqual(e.s.flags.bound, bound);
  assert.deepEqual(pods, formPods(e.s.players, bound));
  for (const g of pods) {
    assert.ok(g.length >= 2 && g.length <= 3);
    for (const id of g) assert.ok(!bound.includes(id));
  }
  // Gebundene Spieler stehen am Ruck
  for (const id of bound) assert.ok(dist(findPlayer(e.s, id), { x: 50, y: 30 }) < 3.5, id);
  // Gebundener Gast-Verteidiger tackelt in der nächsten Phase nicht und bleibt stehen
  const g6 = findPlayer(e.s, 'g6');
  const before = { x: g6.x, y: g6.y };
  const res = applyCommand(e.s, { type: 'turn', orders: [{ player: 'h9', type: 'pass', to: 'h10' }] });
  assert.notEqual(res.state.flags.contact?.def, 'g6');
  const after = findPlayer(res.state, 'g6');
  if (!res.state.flags.ruckDef && res.state.phase === e.s.phase + 1 && !logs(res.events).some(t => /Ruck|Scrum|Lineout|Knock/.test(t))) assert.deepEqual({ x: after.x, y: after.y }, before);
});

test('Maul des Gasts: Heim bindet 0 bis 6 Stürmer, viele Stürmer stoppen den Maul öfter', () => {
  const outcome = (seed: number, n: number) => {
    const e = new MatchEngine(structuredClone(started(seed)));
    const j = findPlayer(e.s, 'g4');
    j.x = 30; j.y = 8;
    for (const p of e.s.players) if (p.n <= 8) { p.x = 30 + (p.team === 'g' ? 1 : -1); p.y = 6 + p.n; }
    e.act(() => e.aiMaul(j, false));
    e.finish();
    assert.equal(e.s.flags.ruckDef?.kind, 'maul');
    assert.equal(commitOptions(e.s).length, 7);
    const l = logs(applyCommand(e.s, { type: 'commit', n }).events);
    return l.some(t => /Maul gestoppt/.test(t)) ? 'stop' : l.some(t => /Try für/.test(t)) ? 'try' : 'gain';
  };
  let stop6 = 0, stop2 = 0, stop0 = 0;
  for (let seed = 1; seed <= 30; seed++) {
    if (outcome(seed, 6) === 'stop') stop6++;
    if (outcome(seed, 2) === 'stop') stop2++;
    if (outcome(seed, 0) === 'stop') stop0++;
  }
  assert.equal(stop0, 0);
  assert.ok(stop6 > stop2, `${stop6} gegen ${stop2}`);
});

test('Kick-off: aufgeteilt (Stürmer auf eine Seite) oder gleichmäßig; Fänger gegenüber, Stürmer in 2er-Pods', () => {
  const f = kickoffFormation('splitTop');
  for (let n = 1; n <= 8; n++) assert.ok(f['g' + n].y < 35, `Stürmer ${n} oben`);
  for (const n of [12, 13, 14]) assert.ok(f['g' + n].y > 35, `Back ${n} unten`);
  const b = kickoffFormation('splitBottom');
  for (let n = 1; n <= 8; n++) assert.ok(b['g' + n].y > 35);
  // Fänger: Stürmer paarweise (Springer + Heber), Abdeckung über das ganze Feld
  for (const [j, l] of [[4, 1], [5, 3], [6, 2], [8, 7]]) assert.ok(dist(f['h' + j], f['h' + l]) < 2.5);
  const ys = Object.entries(f).filter(([id]) => id[0] === 'h').map(([, v]) => v.y);
  assert.ok(Math.min(...ys) < 15 && Math.max(...ys) > 55);
  // Direkter Gegenüber: Heim-Stürmer stehen auf der Seite der Gast-Stürmer
  const avg = (t: string, ns: number[]) => ns.reduce((a, n) => a + f[t + n].y, 0) / ns.length;
  assert.ok(avg('h', [1, 2, 3, 4, 5, 6, 7, 8]) < 35);
  const ev = kickoffFormation('even');
  const gy = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ev['g' + n].y);
  assert.ok(Math.min(...gy) < 15 && Math.max(...gy) > 40);
  // Taktik-Befehl kostet keine Phase
  const s = started(2);
  const t = applyCommand(s, { type: 'tactic', kickoff: 'even' }).state;
  assert.equal(t.tactics?.kickoff, 'even');
  assert.equal(t.phase, s.phase);
  const e = new MatchEngine(structuredClone(t));
  e.act(() => e.homeKickoff());
  assert.ok(logs(e.finish()).some(x => x.includes('gleichmäßig verteilt')));
});

test('Mit Ball laufen: läuft automatisch weiter, bis ein Gegner auf 3 m herankommt oder tackelt', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenAt(seed, 40, 35);
    const g = findPlayer(s, 'g7');
    g.x = 80; g.y = 35;
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 48, y: 35 }] });
    const c = findPlayer(res.state, 'h10'), l = logs(res.events);
    assert.ok(c.x > 55, `weitergelaufen bis ${c.x.toFixed(1)}`);
    assert.ok(l.some(t => /läuft weiter/.test(t)));
    assert.ok(res.state.flags.contact || l.some(t => /kommt auf 3 m|Try!/.test(t)), l.slice(-3).join(' / '));
  }
  // Lauf zurück wird nicht fortgesetzt
  const b = tenAt(1, 40, 35);
  const rb = applyCommand(b, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 33, y: 35 }] });
  assert.ok(Math.abs(findPlayer(rb.state, 'h10').x - 33) < 0.01);
});
