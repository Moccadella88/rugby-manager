import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ratingsAt, OFF_MALUS, PASS_RUN_MAX, hasPlaySpace, traitBonus, fatigueFactor, leaderMorale, LEADER_BONUS, scrumLaw, engineMs, BIP_FACTOR, restartHang, kickFlight,
  kickBlockChance, pickGoPartners, eightBreakPartner, maulBreakers, kickAim, kickResult, aimAt, POST_HALF, talkEffect, maulOutChance, playState, TRY, OWN_TRY, aiRuckFormation, breakChance, powerBonus, STOP, blitzBallOption, interceptChance, defaultCrowd, fanFactor, moraleBonus, screenFlip, driftWind, goalWind, H, MatchEngine, Rng, RuleError, W, applyCommand, availableActions, canOffload, canPass, createMatch, dist, findPlayer,
  normalizeOrders, passRange, windDrift, dropKickRange, BENCH, SAMPLE_SQUADS, SAMPLE_TEAMS, STARTERS, defaultLineup, lineupToTeam, outOfPosition,
  swapInLineup, validateLineup, POD_GROUPS, activePods, crossPartners, dummyPassTargets, loopPartners, podSystem, podTargets, setPlayActions,
  teamSkill, validateSetPlay, throwResult, throwOdds, groupSync, syncChance, bounceForward, crossKickTargets, grubRange, MAX_CHAIN, passChain, passChance, passDifficulty, shortPassBonus, podRuckFormation, breakPower, autoStep, commentate, type TickerLine, RATING_KEYS, skillOf, speedOf, kmhOf, lineoutTargets, lineoutGroups, lineoutContest, stealChance, kickRange, ruckFormation, OFFSIDE_GAP, commitOptions, formPods, canSupport, guestRuckers, RUCK_COMMIT_MAX, forwardPassRisk, simulateToEnd, statRows, KICK_MAX, freeKickRange, POSTS, RED_OFF, kickoffFormation, commitHelpers, jumpBonus, packWeight, weightEdge, type Command, type MatchState, type Order,
} from '../src/index.ts';

const started = (seed = 42): MatchState => {
  // Mechanik-Tests ohne Moralbonus der Fans (eigener Test unten)
  const m = createMatch({ id: 't', seed });
  delete m.crowd;
  const s = applyCommand(m, { type: 'kickoff' }).state;
  // Eigener Drop-out wartet auf ein Ziel: für die Tests direkt aus dem offenen Spiel weiter
  s.flags.restart = null;
  // Zu kurzer Kick-off (Law 12): für die Mechanik-Tests direkt weiter
  s.flags.shortKo = null;
  return s;
};

/** Wählt zufällige, regelkonforme Befehle aus dem Aktionsmenü (wie ein Spieler am Bildschirm). */
function randomCommand(s: MatchState, r: Rng): Command {
  if (s.flags.ruckDef) return { type: 'commit', n: Math.floor(r.next() * commitOptions(s).length) };
  const ls = s.flags.lineoutSet;
  if (ls) {
    if (ls.thr === 'h' && !ls.count) return { type: 'lineout', count: r.next() < 0.5 ? 4 : 7 };
    const tg = [...lineoutTargets(s.players, ls.thr, ls.count!), ...(ls.thr === 'g' ? ['none' as const] : [])];
    return { type: 'lineout', target: tg[Math.floor(r.next() * tg.length)] };
  }
  if (s.flags.notice) return { type: 'ack' };
  if (s.flags.quickThrow) return { type: 'quickthrow', go: r.next() < 0.5 };
  if (s.flags.letGo) return { type: 'letgo', go: r.next() < 0.5 };
  if (s.flags.deadChoice) return { type: 'deadball', pick: r.next() < 0.5 ? 'scrum' : 'dropout' };
  if (s.flags.shortKo) return { type: 'shortko', pick: s.flags.shortKo.catcher && r.next() < 0.5 ? 'play' : r.next() < 0.5 ? 'scrum' : 'rekick' };
  if (s.flags.restart) { const k = findPlayer(s, s.flags.restart.kicker); return { type: 'restart', x: k.x + 20 + r.next() * 30, y: 5 + r.next() * 60 }; }
  if (s.flags.maulOpt) return { type: 'maul', push: r.next() < 0.6 };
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
  for (const id of ['h9', 'h1', 'h10']) { const p = findPlayer(s, id); assert.equal(passRange(p), Math.round(12 + p.pas * 5 + p.str * 2)); }
  assert.ok(passRange(findPlayer(s, 'h9')) > passRange(findPlayer(s, 'h1')) + 5);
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
  const s = [8, 9, 10, 11, 12].map(seed => started(seed)).find(st => !st.flags.ruckDef && !st.flags.lineoutSet && !st.flags.maulOpt && !st.flags.notice)!;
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
  // Der eigene Verein hat einen 40er-Kader (Ergänzungsspieler), das Beispiel-Gastteam nur den Spieltagskader
  assert.equal(SAMPLE_SQUADS.h.players.length, 40);
  assert.equal(SAMPLE_SQUADS.g.players.length, STARTERS + BENCH);
  for (const t of ['h', 'g'] as const) {
    assert.equal(defaultLineup(SAMPLE_SQUADS[t]).length, STARTERS + BENCH);
    assert.equal(BENCH, 8);
    const lt = lineupToTeam(SAMPLE_SQUADS[t]);
    assert.deepEqual({ name: lt.name, players: lt.players.map(({ sid: _sid, ...p }) => p) }, SAMPLE_TEAMS[t]);
    assert.equal(lt.bench!.length, BENCH);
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
  assert.equal(p1.name, 'Roth'); assert.equal(p1.pos, 'Loosehead Prop'); assert.ok(p1.spd > 9.4);
  assert.equal(p11.name, 'Becker'); assert.ok(p11.spd < 6.5);
  // Fremde Position: Fertigkeiten mit Malus, Tempo und Kraft bleiben
  const roth = sq.players.find(p => p.name === 'Roth')!;
  assert.deepEqual(p1.rt, ratingsAt(roth.rt!, 'off'));
  assert.equal(p1.rt!.spd, roth.rt!.spd);
  assert.equal(p1.rt!.pas, Math.max(1, roth.rt!.pas - OFF_MALUS));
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
  const st = structuredClone(started(seed));
  // Alle stehen schon in der Nähe ihrer Plätze (wie nach einer normalen Phase)
  const rf = podRuckFormation(x, y, POD_GROUPS.map(g => g.map(n => 'h' + n)));
  for (const p of st.players) if (rf[p.id]) { p.x = rf[p.id].x + 0.5; p.y = rf[p.id].y; }
  const e = new MatchEngine(st);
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
  // Pods aus den Stürmern in der Nähe (laufeffizient, nicht nach Rückennummer)
  assert.equal(activePods(s).length, POD_GROUPS.length);
  for (const g of activePods(s)) { assert.equal(g.length, 3); for (const id of g) assert.ok(findPlayer(s, id).n <= 8); }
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

test('Loop: Linie läuft nach vorn, B zieht nach innen, Verteidiger gehen mit, Lücke außen, Einrücken gibt Überzahl außen', () => {
  let gap = 0, overlap = 0, fwd = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = tenHasBall(seed);
    const partner = loopPartners(s).find(p => p.id === 'h12') ?? loopPartners(s)[0];
    const res = applyCommand(s, { type: 'play', setPlay: { play: 'loop', partner: partner.id } });
    const l = logs(res.events);
    if (l.some(t => /öffnet sich eine Lücke/.test(t))) gap++;
    if (l.some(t => /Überzahl ganz außen/.test(t))) overlap++;
    // Die übrigen Angreifer stehen nach dem Spielzug weiter vorn
    const w = s.players.find(p => p.id === 'h13' && p.id !== partner.id);
    if (w && findPlayer(res.state, w.id).x > w.x + 1) fwd++;
  }
  assert.ok(gap > 5, `Lücke ${gap}`);
  assert.ok(overlap > 0, `Überzahl ${overlap}`);
  assert.ok(fwd > 20, `Linie läuft an ${fwd}`);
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
      // Crash-Ball: keine Täuschungsprobe, der Führer rennt direkt rein
      assert.ok(!r1.events.some(e => e.type === 'duel' && e.title === 'Pod: Welche Option?'));
      assert.ok(r1.events.some(e => e.type === 'log' && /Crash-Ball/.test(e.text)) || r1.events.some(e => e.type === 'duel' && !e.win) || r1.events.some(e => e.type === 'banner' && e.text === 'VORPASS'));
      if (r1.state.flags.contact) assert.equal(r1.state.flags.contact.crash, true);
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
  // Spielzüge gehen auch im Kontakt und nach Antippen eines Penaltys, solange genug Partner bereitstehen und kein freier Gegner in 5 m steht
  const c = tenHasBall(3);
  c.flags.contact = { carrier: 'h10', def: 'g6' };
  assert.equal(validateSetPlay(c, { play: 'loop', partner: loopPartners(tenHasBall(3))[0].id }).play, 'loop');
  assert.ok(setPlayActions(c, ['h10']).some(a => a.id === 'play_loop'));
  const pn = tenHasBall(3); pn.flags.pen = 'h10';
  assert.ok(setPlayActions(pn, ['h10']).length > 0);
  // Ohne Partner in Reichweite kein Loop
  const alone = tenHasBall(3);
  for (const p of alone.players) if (p.team === 'h' && p.id !== 'h10') { p.x = 5; p.y = 5; }
  assert.ok(!setPlayActions(alone, ['h10']).some(a => a.id === 'play_loop'));
});

test('Kick und Grubber gehen im offenen Spiel immer, ein naher Verteidiger kann sie blocken (Charge-down)', () => {
  const c = tenHasBall(3);
  const ten = findPlayer(c, 'h10'), d = findPlayer(c, 'g6');
  d.x = ten.x + 1; d.y = ten.y;
  c.flags.contact = { carrier: 'h10', def: 'g6' };
  const ids = availableActions(c, [], ['h10'])!.actions.map(a => a.id);
  assert.ok(ids.includes('kick') && ids.includes('grub'));
  assert.ok(kickBlockChance(c, ten, false) > kickBlockChance(c, ten, true) && kickBlockChance(c, ten, true) > 0);
  // Weit weg: kein Block-Risiko
  d.x = ten.x + 10;
  assert.equal(kickBlockChance(c, ten, false), 0);
  d.x = ten.x + 0.5;
  let blocked = 0, flew = 0;
  for (let i = 0; i < 40; i++) {
    const t = structuredClone(c); t.rngState = 1000 + i * 7919;
    const res = applyCommand(t, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: ten.x + 30, y: ten.y }] });
    if (res.events.some(e => e.type === 'banner' && e.text === 'ABGEBLOCKT')) blocked++; else flew++;
  }
  assert.ok(blocked > 0 && flew > blocked, `${blocked}/${flew}`);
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
  assert.ok(l.some(t => /Lineout 10 m in der Hälfte von Rot/.test(t)), l.join(' / '));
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
      assert.ok(l.some(t => /nimmt den springenden Ball auf|ist am Ball, der am Boden liegt|Seitenaus|Malfeld|50:22/.test(t)), l.join(' / '));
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
      if (/^Weiß Nr\. \d+ .*(kickt|schlägt|setzt)/.test(t)) kinds.add('kick');
      if (/Pick-and-Go/.test(t)) kinds.add('forwards');
      if (/erste Linie|über außen/.test(t)) kinds.add('backs');
      if (/Rot erobert den Ball am Ruck/.test(t)) kinds.add('turnover');
    }
  }
  for (const k of ['kick', 'forwards', 'backs', 'turnover']) assert.ok(kinds.has(k), `fehlt: ${k}`);
});

test('Ruck des Gasts: Heim wählt die Zahl der Spieler, mehr Spieler = mehr Turnover-Chance, aber Lücken in der Abwehr', () => {
  let asked = 0, checked = 0, rising = 0;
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
    // Ein einzelner Helfer ohne Bonus (z. B. ein Back) kann die Chance unverändert lassen; meist steigt sie
    if (opts[opts.length - 1].chance > opts[0].chance) rising++;
    // Geschickte Spieler fehlen in der nächsten Abwehrlinie: sie tackeln in der folgenden Phase nicht
    const n = opts.length - 1, helpers = commitHelpers(s, n).map(p => p.id);
    const res = applyCommand(s, { type: 'commit', n });
    const l = logs(res.events);
    assert.ok(l.some(t => /Rot schickt \d Spieler in den Ruck/.test(t)), l.join(' / '));
    const next = res.state.flags.ruckDef;
    if (next?.kind === 'ruck') {
      assert.ok(!helpers.includes(next.tackler!), 'Gebundener Spieler darf nicht tackeln');
      checked++;
    }
  }
  assert.ok(asked >= 8 && checked >= 3, `gefragt ${asked}, geprüft ${checked}`);
  assert.ok(rising >= asked - 2, `Chance steigt nur in ${rising} von ${asked} Fällen`);
  // Statistik: alle Mann in den Ruck bringt öfter den Ball als die Linie zu halten
  const rate = (n: number) => {
    let t = 0, k = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const e = new MatchEngine(structuredClone(started(seed)));
      e.act(() => e.aiPhase({ x: 70, y: 35 }, 0));
      e.finish();
      if (e.s.flags.ruckDef?.kind !== 'ruck') continue;
      k++;
      if (logs(applyCommand(e.s, { type: 'commit', n: Math.min(n, commitOptions(e.s).length - 1) }).events).some(x => /Rot erobert den Ball am Ruck/.test(x))) t++;
    }
    return t / k;
  };
  assert.ok(rate(3) > rate(0), `${rate(3)} gegen ${rate(0)}`);
});

test('Gebundene Spieler am eigenen Ruck nehmen nicht an Pods teil', () => {
  const s = started(4);
  const bound = ['h2', 'h1', 'h8', 'g6'];
  // Alle stehen in der Nähe des Rucks (wie nach einem Tackling)
  const rf = podRuckFormation(50, 30, POD_GROUPS.map(g => g.map(n => 'h' + n)));
  for (const p of s.players) if (rf[p.id]) { p.x = rf[p.id].x + 1; p.y = rf[p.id].y; }
  for (const id of bound) { const p = findPlayer(s, id); p.x = 50.5; p.y = 30.5; }
  const e = new MatchEngine(structuredClone(s));
  e.act(() => e.reform(50, 30, bound));
  e.finish();
  const pods = activePods(e.s);
  assert.deepEqual(e.s.flags.bound, bound);
  assert.ok(pods.length >= 1);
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

test('Mit Ball laufen: läuft automatisch weiter, bis ein Gegner auf 5 m herankommt oder tackelt', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenAt(seed, 40, 35);
    const g = findPlayer(s, 'g7');
    g.x = 80; g.y = 35;
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 48, y: 35 }] });
    const c = findPlayer(res.state, 'h10'), l = logs(res.events);
    assert.ok(c.x > 55, `weitergelaufen bis ${c.x.toFixed(1)}`);
    assert.ok(l.some(t => /läuft weiter/.test(t)));
    assert.ok(res.state.flags.contact || l.some(t => /kommt auf 5 m|Try!/.test(t)), l.slice(-3).join(' / '));
  }
  // Lauf zurück wird nicht fortgesetzt
  const b = tenAt(1, 40, 35);
  const rb = applyCommand(b, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 33, y: 35 }] });
  assert.ok(Math.abs(findPlayer(rb.state, 'h10').x - 33) < 0.01);
});

test('Freier Lauf: Ein langsamer Verfolger hinten stoppt den Läufer nicht, er läuft durch bis zum Try', () => {
  let tries = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const s = tenAt(seed, 60, 35);
    const c0 = findPlayer(s, 'h10'); c0.spd = 9;
    // Alle Gegner weit hinten und langsam: keiner kann ihn mehr angreifen
    for (const p of s.players) if (p.team === 'g') { p.x = 52 - (p.n % 5); p.y = 10 + p.n * 3; p.spd = 6; }
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 70, y: 35 }] });
    const l = logs(res.events);
    assert.ok(!l.some(t => /kommt auf 5 m|frei durch/.test(t)), l.slice(-3).join(' / '));
    if (l.some(t => /Try!/.test(t))) tries++;
  }
  assert.equal(tries, 6);
});

/* ---------- Lineout mit Gruppen, Maul, Scrum, Kick-off, Neuformierung, Laufen ohne Ball ---------- */

test('Gestoppter Maul (Law 16): meist Play on nach „Use it“, Scrum für die Verteidiger nur als Ausnahme', () => {
  assert.ok(maulOutChance(2, 0) >= 0.85 && maulOutChance(8, 5) >= 0.75 && maulOutChance(8, 5) < maulOutChance(3, 1));
  let stopped = 0, playOn = 0, scrums = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    const j = findPlayer(e.s, 'g4');
    j.x = 30; j.y = 8;
    for (const p of e.s.players) if (p.n <= 8) { p.x = 30 + (p.team === 'g' ? 1 : -1); p.y = 6 + p.n; }
    e.act(() => e.aiMaul(j, false));
    e.finish();
    const l = logs(applyCommand(e.s, { type: 'commit', n: 6 }).events);
    if (!l.some(t => /Maul gestoppt/.test(t))) continue;
    stopped++;
    if (l.some(t => /Play on/.test(t))) playOn++;
    if (l.some(t => /Ball kommt nicht heraus/.test(t))) scrums++;
  }
  assert.ok(stopped >= 10, `${stopped}`);
  assert.equal(playOn + scrums, stopped);
  assert.ok(playOn > scrums * 2, `Play on ${playOn}, Scrum ${scrums}`);
});

function lineoutState(seed: number, thr: 'h' | 'g', x = 50): MatchState {
  const e = new MatchEngine(structuredClone(started(seed)));
  e.s.flags.adv = null; e.s.flags.gadv = null;
  e.act(() => e.lineout(x, 0, thr));
  e.finish();
  return e.s;
}

test('Lineout: Heim wählt 4 oder 7 Spieler, Gruppen aus Fänger und zwei Liftern, Ziel vorne/Mitte/hinten', () => {
  const s = lineoutState(3, 'h');
  assert.equal(s.flags.lineoutSet?.count, undefined);
  assert.throws(() => applyCommand(s, { type: 'turn', orders: [] }), RuleError);
  assert.throws(() => applyCommand(s, { type: 'lineout', count: 5 }), RuleError);
  const s7 = applyCommand(s, { type: 'lineout', count: 7 }).state;
  assert.deepEqual(lineoutTargets(s7.players, 'h', 7), ['front', 'middle', 'back']);
  const gr = lineoutGroups(s7.players, 'h', 7);
  assert.equal(gr[0].lifters.length, 2);
  assert.equal(gr[2].lifters.length, 0);
  const s4 = applyCommand(s, { type: 'lineout', count: 4 }).state;
  assert.deepEqual(lineoutTargets(s4.players, 'h', 4), ['front', 'back']);
  assert.throws(() => applyCommand(s4, { type: 'lineout', target: 'middle' }), RuleError);
  // Stürmer außerhalb der Gasse stehen weiter hinten
  assert.ok(findPlayer(s4, 'h8').x < 45);
  // Gewinnt Heim, folgt die Wahl Maul oder schnell zur 9
  let maul = 0, steal = 0, crooked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const a = applyCommand(lineoutState(seed, 'h'), { type: 'lineout', count: 7 }).state;
    const r = applyCommand(a, { type: 'lineout', target: 'back' });
    const l = logs(r.events);
    if (r.state.flags.maulOpt) maul++;
    if (l.some(t => /klaut den Einwurf|Weiß klaut/.test(t))) steal++;
    if (l.some(t => /nicht gerade/.test(t))) crooked++;
  }
  // Langer Wurf nach hinten: Hooker und Abstimmung des allein springenden Fängers müssen passen
  assert.ok(maul > 10, `${maul}`);
  assert.ok(crooked > 0, 'langer Einwurf geht manchmal schief');
});

test('Lineout des Gasts: Heim wählt, wo es hebt; richtig geraten gibt einen Bonus im Luftkampf', () => {
  const s = lineoutState(5, 'g');
  const ls = s.flags.lineoutSet!;
  assert.ok(ls.count === 4 || ls.count === 7);
  const c = lineoutContest(s.players, 'g', ls.count!, 'front')!;
  const a = s.players.find(p => p.id === lineoutGroups(s.players, 'g', ls.count!)[0].catcher)!, d = s.players.find(p => p.id === lineoutGroups(s.players, 'h', ls.count!)[0].catcher)!;
  // Angreifer: Timing +1, Verteidiger an der richtigen Stelle: +1 Bonus
  assert.equal(Math.round((c.atk - (a.fng + jumpBonus(a) + 1)) * 10) / 10, 1);
  assert.equal(Math.round((c.def - (d.fng + jumpBonus(d) + 1)) * 10) / 10, 1);
  assert.ok(stealChance(s, 'g', ls.count!, 'front') > 0.2);
  let stolen = 0, contested = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const t = lineoutState(seed, 'g');
    const res = applyCommand(t, { type: 'lineout', target: 'front' });
    if (res.events.some(e => e.type === 'duel' && e.title === 'Lineout')) contested++;
    if (res.state.flags.maulOpt || findPlayer(res.state, res.state.carrier).team === 'h') stolen++;
  }
  assert.ok(contested > 5 && stolen > 3, `${stolen}/${contested}`);
});

test('Eigener Maul: schieben bringt Meter oder wird gestoppt, Ball raus bindet die Maul-Spieler', () => {
  let pushed = 0, stopped = 0;
  for (let seed = 1; seed <= 30; seed++) {
    let st = applyCommand(lineoutState(seed, 'h', 70), { type: 'lineout', count: 7 }).state;
    st = applyCommand(st, { type: 'lineout', target: 'front' }).state;
    if (!st.flags.maulOpt) continue;
    const j = findPlayer(st, st.flags.maulOpt.jumper), x0 = j.x;
    const r = applyCommand(st, { type: 'maul', push: true });
    if (r.state.flags.maulOpt) {
      pushed++;
      assert.ok(findPlayer(r.state, j.id).x > x0);
      const out = applyCommand(r.state, { type: 'maul', push: false }).state;
      assert.equal(out.carrier, 'h9');
      assert.ok(out.flags.bound?.includes(j.id));
      // Weiter schieben: Jeder Schub wird schwerer, irgendwann steht der Maul
      let m = r.state;
      for (let k = 0; k < 6 && m.flags.maulOpt; k++) {
        const q = applyCommand(m, { type: 'maul', push: true });
        if (logs(q.events).some(t => /Maul gestoppt/.test(t))) { stopped++; break; }
        m = q.state;
      }
    } else if (logs(r.events).some(t => /Maul gestoppt/.test(t))) stopped++;
  }
  assert.ok(pushed > 0 && stopped > 0, `${pushed}/${stopped}`);
  // Schnell zur 9: keine gebundenen Spieler
  for (let seed = 1; seed <= 10; seed++) {
    let st = applyCommand(lineoutState(seed, 'h'), { type: 'lineout', count: 4 }).state;
    st = applyCommand(st, { type: 'lineout', target: 'front' }).state;
    if (!st.flags.maulOpt) continue;
    const out = applyCommand(st, { type: 'maul', push: false }).state;
    assert.equal(out.carrier, 'h9');
    assert.ok(!out.flags.bound);
    return;
  }
});

test('Maul: Der letzte Spieler bricht hinten mit einem gebundenen Partner aus (Pass oder Dummy, links oder rechts)', () => {
  let done = 0;
  for (let seed = 1; seed <= 40 && done < 6; seed++) {
    let st = applyCommand(lineoutState(seed, 'h', 70), { type: 'lineout', count: 7 }).state;
    st = applyCommand(st, { type: 'lineout', target: 'front' }).state;
    const mo = st.flags.maulOpt;
    if (!mo) continue;
    // Erst wenn der Maul steht und geschoben hat
    assert.equal(maulBreakers(st, mo), null);
    assert.throws(() => applyCommand(st, { type: 'maul', push: false, brk: { option: 'pass' } }), RuleError);
    const r = applyCommand(st, { type: 'maul', push: true }).state;
    const m2 = r.flags.maulOpt;
    if (!m2) continue;
    const bp = maulBreakers(r, m2)!;
    assert.ok(bp && bp.carrier !== bp.partner && m2.pack.includes(bp.carrier) && m2.pack.includes(bp.partner));
    // Die beiden sind die hintersten im Maul
    const back = m2.pack.map(id => findPlayer(r, id)).sort((a, b) => a.x - b.x).slice(0, 2).map(p => p.id);
    assert.deepEqual(back, [bp.carrier, bp.partner]);
    const option = done % 2 ? 'dummy' : 'pass', dir = done % 2 ? 1 : -1;
    const q = applyCommand(r, { type: 'maul', push: false, brk: { option, dir } });
    const l = logs(q.events);
    assert.ok(l.some(t => /bricht aus/.test(t)), l.join(' / '));
    assert.ok(!q.state.flags.maulOpt);
    // Alle übrigen im Maul fehlen in der Phase, die beiden Ausbrecher nicht
    if (q.state.flags.bound) assert.ok(!q.state.flags.bound.includes(bp.partner));
    done++;
  }
  assert.ok(done >= 3, `${done}`);
});

test('Scrum: der Ball kommt hinten bei der Nr. 8 heraus, die 9 nimmt dort auf', () => {
  const e = new MatchEngine(structuredClone(started(2)));
  e.act(() => e.scrum(50, 35, 'h', 'Test.'));
  const l = logs(e.finish());
  if (l.some(t => /dominiert/.test(t))) return;
  assert.ok(l.some(t => /hinten bei Nr\. \d+ .* heraus, Nr\. 9/.test(t)), l.join(' / '));
  if (e.s.carrier === 'h9') assert.ok(dist(findPlayer(e.s, 'h9'), findPlayer(e.s, 'h8')) < 3);
});

test('Kickweite: Kicktechnik zählt, Wings und Fullback kicken weiter als Props', () => {
  const t = lineupToTeam(SAMPLE_SQUADS.h).players;
  const kr = (n: number) => kickRange(t[n - 1]);
  assert.ok(kr(11) > kr(1) && kr(14) > kr(3));
  assert.ok(kr(15) > kr(11) && kr(10) >= kr(15));
  assert.ok(kr(11) >= 28);
});

test('Kick-off: hoch getreten, Jäger können den Ball erobern (Luftkampf)', () => {
  let contest = 0, chaserWon = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' });
    const d = r.events.find(e => e.type === 'duel' && e.title === 'Luftkampf');
    if (d && d.type === 'duel') { contest++; if (!d.win) chaserWon++; }
  }
  assert.ok(contest > 3, `${contest}`);
  assert.ok(chaserWon > 0, `${chaserWon}`);
  const f = kickoffFormation('splitTop');
  // Stürmer-Pods im erwarteten Kickbereich: 10 bis 20 m hinter der Mittellinie
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) assert.ok(f['h' + n].x >= 38 && f['h' + n].x <= 50, `h${n}`);
  const gy = Object.entries(f).filter(([id]) => id[0] === 'g').map(([, v]) => v.y);
  assert.ok(Math.min(...gy) <= 3 && Math.max(...gy) >= 67);
});

test('Nach dem Ruck: laufeffiziente Neuformierung, Pods aus den Spielern in der Nähe', () => {
  const s = started(6);
  // Alle Heim-Spieler stehen nah am Ruck, aber durcheinander
  const near = s.players.filter(p => p.team === 'h');
  near.forEach((p, i) => { p.x = 44 + (i % 4) * 2; p.y = 20 + ((i * 7) % 15); });
  const e = new MatchEngine(structuredClone(s));
  e.act(() => e.reform(50, 30, ['h5']));
  e.finish();
  // Tauschverfahren: nie schlechter als feste Plätze nach Rückennummer
  const rf = ruckFormation(50, 30), ps = near.filter(p => p.id !== 'h9');
  const sq = (p: { x: number; y: number }, t: { x: number; y: number }) => (p.x - t.x) ** 2 + (p.y - t.y) ** 2;
  const asg = e.assignSlots(rf, ps, ps.map(p => p.id));
  const eff = ps.reduce((a, p) => a + sq(p, rf[asg.get(p.id)!]), 0), fix = ps.reduce((a, p) => a + sq(p, rf[p.id]), 0);
  assert.ok(eff < fix, `${eff.toFixed(0)} < ${fix.toFixed(0)}`);
  assert.ok([...asg].some(([pid, sid]) => pid !== sid), 'neue Konstellation');
  for (const g of activePods(e.s)) assert.ok(!g.includes('h5'));
});

test('Laufen ohne Ball zieht Verteidiger mit', () => {
  let drawn = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = tenHasBall(seed), r = findPlayer(s, 'h13');
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h13', type: 'run', x: r.x + 14, y: r.y + 3 }] });
    if (logs(res.events).some(t => /Laufen ohne Ball: Nr\. 13/.test(t))) drawn++;
  }
  assert.ok(drawn > 10, `${drawn}`);
});

test('Spieluhr: Halbzeit mit Seitenwechsel beim nächsten toten Ball, danach Abpfiff', () => {
  assert.throws(() => createMatch({ id: 't', seed: 1, minutes: 15 }), RuleError);
  let s = applyCommand(createMatch({ id: 't', seed: 9, minutes: 10 }), { type: 'kickoff' }).state;
  assert.equal(s.clock?.minutes, 10);
  const r = new Rng(5);
  let half = false, side = false, over = false;
  let ms = s.clock!.ms;
  for (let i = 0; i < 3000 && !over; i++) {
    // Die Zeit für die Entscheidung zählt nicht: Die Uhr läuft nur während der Animationen
    const windBefore = s.wind.a;
    const res = applyCommand(s, randomCommand(s, r), 20_000);
    const animMs = engineMs(BIP_FACTOR * res.events.reduce((a, e) => a + (e.type === 'anim' ? e.ms : 0), 0), 10);
    if (!res.events.some(e => e.type === 'banner' && e.text === 'HALBZEIT') && !res.state.clock?.over) { const d = res.state.clock!.ms - ms - animMs; assert.ok(d > -1e-6 && d <= 200_000, `Uhr = Animationszeit + Zeit für Ruck, Standards und Kicks (${d})`); }
    ms = res.state.clock!.ms;
    s = res.state;
    if (res.events.some(e => e.type === 'banner' && e.text === 'HALBZEIT')) {
      half = true;
      assert.equal(s.clock?.half, 2);
      // Seitenwechsel: Der Wind kommt für die Teams aus der Gegenrichtung (dazu die leichte Drehung je Phase)
      assert.ok(Math.cos(s.wind.a) * Math.cos(windBefore) < 0 || Math.abs(Math.cos(windBefore)) < 0.2, 'Wind dreht relativ zu den Teams');
    }
    if (res.events.some(e => e.type === 'side')) side = true;
    over = !!s.clock?.over;
  }
  assert.ok(half && side && over);
  assert.ok(s.clock!.ms >= 10 * 60_000);
  assert.throws(() => applyCommand(s, { type: 'turn', orders: [] }), RuleError);
});

test('Spieler ohne Befehl laufen automatisch mit: Backs bleiben hinter dem Ball, Stürmer unterstützen', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenHasBall(seed), c = findPlayer(s, 'h10');
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: c.x + 6, y: c.y }] });
    const st = res.state, b = findPlayer(st, 'h10');
    if (st.flags.ruckDef || st.carrier !== 'h10') continue;
    for (const p of st.players) if (p.team === 'h' && p.n >= 11 && !p.off) assert.ok(p.x <= b.x + 0.5, `Nr. ${p.n} onside`);
  }
});

test('Werte auf der Skala 1–100: feine Abstufung, Engine-Werte daraus abgeleitet', () => {
  for (const sq of [SAMPLE_SQUADS.h, SAMPLE_SQUADS.g]) for (const p of sq.players) {
    for (const k of RATING_KEYS) { const r = p.rt![k]; assert.ok(Number.isInteger(r) && r >= 1 && r <= 100, `${p.name} ${k} ${r}`); }
    assert.ok(p.form >= 1 && p.form <= 100);
    assert.equal(p.str, skillOf(p.rt!.str));
    assert.equal(p.spd, speedOf(p.rt!.spd));
  }
  // Gleiche Grundwerte, trotzdem unterschiedliche Bewertungen
  const props = SAMPLE_SQUADS.h.players.filter(p => p.natural === 1 || p.natural === 3).map(p => p.rt!.str);
  assert.ok(new Set(props).size > 1);
  assert.equal(skillOf(1), 0); assert.equal(skillOf(87), 3); assert.equal(kmhOf(100), 35); assert.equal(speedOf(100), 10.5); assert.ok(speedOf(74) > 5.5 && speedOf(74) < 6.2);
  // Würfelproben laufen mit Kommaboni, Texte mit deutschem Komma
  const ev = simulate(4, 30).events;
  assert.ok(ev.some(e => e.type === 'duel' && !Number.isInteger(e.a.bonus ?? 0)));
  assert.ok(!ev.some(e => e.type === 'log' && /\d\.\d/.test(e.text)));
});

test('Kontinuität: nach dem Ruck läuft niemand weiter als möglich, der Jäger steht beim Luftkampf unter dem Ball', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = started(seed);
    const e = new MatchEngine(structuredClone(s));
    e.act(() => e.reform(70, 40, []));
    e.finish();
    for (const p of e.s.players) {
      const b = findPlayer(s, p.id);
      if (!p.off) assert.ok(dist(p, b) <= b.spd * 1 + 0.01, `Nr. ${p.n} ${p.team} läuft ${dist(p, b).toFixed(1)} m`);
    }
    // Gedrängehalb: Nr. 9, wenn sie nah genug ist, sonst der nächste Spieler
    const half = findPlayer(e.s, e.s.carrier);
    assert.equal(half.team, 'h');
  }
  let checked = 0;
  for (let seed = 1; seed <= 80 && checked < 3; seed++) {
    const r = applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' });
    const d = r.events.find(e => e.type === 'duel' && e.title === 'Luftkampf');
    if (!d || d.type !== 'duel' || d.win) continue;
    // Jäger hat gewonnen: er hält den Ball dort, wo der Ball landete
    const hold = r.events.find(e => e.type === 'hold' && e.id && e.id.startsWith('g') && e.id !== 'g10');
    assert.ok(hold);
    checked++;
  }
});

test('Konter nach gefangenem Kick: der Fänger läuft selbst, Gast-Pässe gehen nie nach vorn', () => {
  let konter = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = started(seed);
    const e = new MatchEngine(structuredClone(s));
    const c = e.P('g11');
    c.x = 40; c.y = 20;
    e.act(() => { e.hold(c.id); e.s.carrier = c.id; e.aiAttack({ x: 40, y: 20 }, 0, true); });
    const ev = e.finish();
    const logs = ev.filter(x => x.type === 'log').map(x => x.type === 'log' ? x.text : '');
    // Kein Pass, kein Ruck-Aufbau: entweder läuft Nr. 11 selbst oder sie kickt
    assert.ok(!logs.some(t => /Pass von Nr\. 11/.test(t)), logs.join(' | '));
    if (logs.some(t => /Weiß: Konter, Nr\. 11/.test(t))) konter++;
  }
  assert.ok(konter > 10);
});

test('Abseits aus Erschöpfung: lange Sequenzen, Eingreifen gibt Vorteil oder Penalty', () => {
  let tired = 0, line = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.s.flags.seq = 12;
    e.act(() => e.reform(70, 35, []));
    e.finish();
    const o = e.s.flags.offside;
    if (!o) continue;
    tired++;
    const p = e.s.players.find(q => q.id === o.id)!;
    assert.equal(p.team, 'g');
    // steht vor der Abseitslinie, die übrigen Verteidiger auf einer Linie dahinter
    if (p.x < 70 + 3.6) line++;
  }
  assert.ok(tired >= 2 && line === tired, `${tired} ${line}`);
  // Toter Ball beendet die Sequenz
  const e = new MatchEngine(structuredClone(started(3)));
  e.s.flags.seq = 9;
  e.act(() => e.scrum(60, 35, 'h', 'Test'));
  assert.ok((e.s.flags.seq ?? 0) < 9, `seq ${e.s.flags.seq}`);
});

test('Gelbe Karte erst bei der nächsten Unterbrechung, Side-Step zieht keine Strafe nach sich', () => {
  const e = new MatchEngine(structuredClone(started(5)));
  const d = e.P('g6'), c = e.P(e.s.carrier);
  // Hohes Tackling, Ballträger kommt durch: Vorteil, Karte wartet
  let res: unknown = null;
  for (let i = 0; i < 200 && !e.s.flags.card; i++) {
    e.s.flags.adv = null;
    res = e.tackleFoul({ win: true, ra: 6, rb: 1, ta: 9, tb: 3 }, d, c);
  }
  assert.equal(res, 'adv');
  assert.equal(e.s.flags.card?.id, 'g6');
  assert.equal(d.off ?? 0, 0, 'keine Karte während der laufenden Aktion');
  e.act(() => e.scrum(60, 35, 'h', 'Unterbrechung'));
  const ev = e.finish();
  assert.ok(e.P('g6').off > 0);
  assert.ok(ev.some(x => x.type === 'off' && x.id === 'g6'));
  // Im Side-Step gibt es kein hohes Tackling
  for (let seed = 1; seed <= 60; seed++) {
    let s = started(seed);
    const r = new Rng(seed);
    for (let i = 0; i < 60; i++) {
      const cmd = s.flags.contact ? { type: 'turn' as const, orders: [{ player: s.flags.contact.carrier, type: 'contact' as const, how: 'step' as const }] } : randomCommand(s, r);
      let out;
      try { out = applyCommand(s, cmd); } catch { break; }
      const logs = out.events.map(x => (x.type === 'log' ? x.text : '')).join('\n');
      if (/Side-Step/.test(logs)) assert.ok(!/Hohes Tackling/.test(logs.split('Side-Step').slice(1).join('')) || /Tackling: /.test(logs), logs);
      s = out.state;
    }
  }
});

test('Vorteil beim Straftritt: Grund im Log, vorbei erst nach 30 m, Ballverlust nach Kick führt zurück zum Penalty', () => {
  const e = new MatchEngine(structuredClone(started(7)));
  const h10 = e.P('h10'), g15 = e.P('g15');
  e.act(() => {
    e.advHome({ x: 50, y: 35 }, 'Hände im Ruck (Law 15)');
    // 20 m erlaufen: Vorteil läuft weiter
    h10.x = 70; e.hold('h10'); e.s.carrier = 'h10';
  });
  assert.ok(e.s.flags.adv, 'Vorteil läuft nach 20 m noch');
  // Kick, Gast fängt: zurück zum Penalty mit allen Optionen
  g15.x = 100; g15.y = 30;
  e.act(() => e.gathered(g15, h10, { x: 100, y: 30 }, 'secured'));
  const ev = e.finish();
  assert.equal(e.s.flags.pen !== null, true);
  assert.ok(ev.some(x => x.type === 'log' && /zurück zum Penalty/.test(x.text)));
  assert.ok(ev.some(x => x.type === 'log' && /Grund: Hände im Ruck/.test(x.text)));
  const menu = availableActions(e.s, [], [e.s.flags.pen!])!;
  for (const id of ['touch', 'goal', 'run', 'pscrum']) assert.ok(menu.actions.some(a => a.id === id), id);
  assert.match(menu.note ?? '', /^Grund: Hände im Ruck/);
  // 30 m erlaufen: Vorteil vorbei
  const f = new MatchEngine(structuredClone(started(7)));
  f.act(() => { f.advHome({ x: 50, y: 35 }, 'Test'); const p = f.P('h12'); p.x = 81; f.hold('h12'); f.s.carrier = 'h12'; });
  assert.equal(f.s.flags.adv, null);
  const fe = f.finish();
  assert.ok(fe.some(x => x.type === 'banner' && x.text === 'VORTEIL VORBEI · PENALTY'));
  assert.ok(fe.some(x => x.type === 'log' && /Vorteil vorbei - Penalty für Rot \(Test\) entfällt/.test(x.text)));
});

test('Ruck-Unterstützung: nur wer in 3 Sekunden da ist, die Angreifer schicken weitere nach', () => {
  const s = structuredClone(started(4));
  const c = s.players.find(p => p.id === 'g8')!, tk = s.players.find(p => p.id === 'h7')!;
  c.x = 60; c.y = 35; tk.x = 59; tk.y = 35;
  s.flags.ruckDef = { kind: 'ruck', carrier: c.id, tackler: tk.id, x: 60, y: 35, phase: 0, max: RUCK_COMMIT_MAX };
  // Heim: einer knapp in Reichweite, einer knapp außerhalb (Tempo × 3 s)
  const inR = s.players.find(p => p.id === 'h6')!, outR = s.players.find(p => p.id === 'h12')!;
  inR.x = 60 - inR.spd * 3 + 0.5; inR.y = 35; outR.x = 60 - outR.spd * 3 - 0.5; outR.y = 35;
  for (const p of s.players) if (p.team === 'h' && p !== tk && p !== inR && p !== outR) { p.x = 5; p.y = 5; }
  const h = commitHelpers(s, 3).map(p => p.id);
  assert.ok(h.includes('h6'), 'in Reichweite');
  assert.ok(!h.includes('h12'), 'zu weit weg');
  assert.ok(!canSupport(outR, c) && canSupport(inR, c));
  // Gast: nur einer dicht dran, weitere in Reichweite. Schickt Heim mehr, sichert der Gast mit mehr Spielern
  const gs = s.players.filter(p => p.team === 'g' && p !== c);
  gs.forEach((p, i) => { p.x = i === 0 ? 62 : i < 4 ? 70 : 110; p.y = 35 + i; });
  assert.equal(guestRuckers(s, c, 0).length, 1);
  assert.equal(guestRuckers(s, c, 3).length, 3);
  assert.ok(guestRuckers(s, c, 3).every(p => canSupport(p, c)));
});

test('Vorpass-Risiko: flach am höchsten, im Lauf etwas höher, mit Tiefe kleiner, ab 4 m weg', () => {
  const from = { x: 50, y: 30 };
  const flat = forwardPassRisk(from, { x: 50, y: 40 }, 'h', false), run = forwardPassRisk(from, { x: 50, y: 40 }, 'h', true);
  const deep2 = forwardPassRisk(from, { x: 48, y: 40 }, 'h', false), deep4 = forwardPassRisk(from, { x: 46, y: 40 }, 'h', true);
  assert.ok(run > flat && flat > deep2 && deep2 > 0, `${run} ${flat} ${deep2}`);
  assert.equal(deep4, 0);
  // Gast spielt Richtung −x: tiefer heißt größeres x
  assert.equal(forwardPassRisk(from, { x: 54, y: 40 }, 'g', false), 0);
  // Im Spiel: flache Pässe gehen ab und zu nach vorn, dann Scrum für den Gegner
  let fwd = 0;
  for (let seed = 1; seed <= 300 && !fwd; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    const a = e.P('h10'), b = e.P('h12');
    a.x = 50; a.y = 30; b.x = 50; b.y = 38; e.hold('h10'); e.s.carrier = 'h10';
    e.act(() => e.quickPass(a, b, { x: 50, y: 38 }));
    const ev = e.finish();
    if (ev.some(x => x.type === 'banner' && x.text === 'VORPASS')) {
      fwd++;
      assert.ok(ev.some(x => x.type === 'banner' && x.text === 'SCRUM'));
    }
  }
  assert.ok(fwd > 0);
});

test('Härtere Sanktion: Läuft ein Penalty-Vorteil, wird aus einem Free Kick ein Penalty', () => {
  const e = new MatchEngine(structuredClone(started(3)));
  e.act(() => { e.advHome({ x: 60, y: 35 }, 'Hände im Ruck (Law 15)'); e.freeKickHome(55, 35, 'Gast wirft im Scrum nicht gerade ein'); });
  const ev = e.finish();
  assert.ok(e.s.flags.pen, 'Penalty statt Free Kick');
  assert.equal(e.s.flags.fk, null);
  assert.ok(ev.some(x => x.type === 'log' && /härtere Sanktion, Penalty statt Free Kick/.test(x.text)));
});

test('Kickweite: höchstens 60 m, Drop-Kick kürzer, Free Kick nie über 60 m', () => {
  const s = started(1);
  for (const p of s.players) {
    assert.ok(kickRange(p) <= KICK_MAX && freeKickRange(p) <= KICK_MAX, `${p.id} ${kickRange(p)}`);
    assert.ok(dropKickRange(p) < kickRange(p));
  }
  const top = { ...findPlayer(s, 'h10'), rt: { ...findPlayer(s, 'h10').rt!, kck: 100, str: 100, tec: 100 } };
  assert.equal(kickRange(top), 60);
  assert.ok(kickRange(findPlayer(s, 'h10')) < 60);
  // Penalty zur Seitenlinie: Ziel wird auf 60 m gekürzt
  const t = structuredClone(s); t.flags.pen = 'h10'; t.carrier = 'h10'; t.ball.held = 'h10';
  const k = findPlayer(t, 'h10'); k.x = 20; k.y = 35;
  const [o] = normalizeOrders(t, [{ player: 'h10', type: 'kick', x: 110, y: -2, free: true, pen: true }]);
  assert.ok(dist(k, o as { x: number; y: number }) <= KICK_MAX + 0.01);
});

test('Passempfänger: Im Stand fangen und Drop Kick, nur in Reichweite', () => {
  const s = tenHasBall(3);
  const r = findPlayer(s, 'h12'), c = findPlayer(s, 'h10');
  c.x = 82; c.y = 30; r.x = 80; r.y = 36;
  const menu = availableActions(s, [{ player: 'h10', type: 'pass', to: 'h12' }], ['h12'])!;
  assert.ok(menu.actions.some(a => a.id === 'rdrop'), menu.actions.map(a => a.id).join(','));
  const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'pass', to: 'h12' }, { player: 'h12', type: 'kick', x: POSTS.x, y: POSTS.y, drop: true }] });
  assert.ok(res.events.some(e => e.type === 'duel' && e.title === 'Drop-Goal') || res.events.some(e => e.type === 'banner' && e.text === 'VORPASS') || res.events.some(e => e.type === 'duel' && e.title === 'Pass' && !e.win));
  // Zu weit weg: keine Option, und der Befehl wird abgelehnt
  const far = tenHasBall(3);
  findPlayer(far, 'h10').x = 32; findPlayer(far, 'h12').x = 30;
  assert.ok(!availableActions(far, [{ player: 'h10', type: 'pass', to: 'h12' }], ['h12'])!.actions.some(a => a.id === 'rdrop'));
  assert.throws(() => normalizeOrders(far, [{ player: 'h10', type: 'pass', to: 'h12' }, { player: 'h12', type: 'kick', x: POSTS.x, y: POSTS.y, drop: true }]), RuleError);
});

test('Grubber im Angriff: flach, kurze Reichweite, darf Richtung Seitenlinie gehen', () => {
  const s = tenHasBall(4);
  const c = findPlayer(s, 'h10');
  c.x = 50; c.y = 60;
  const menu = availableActions(s, [], ['h10'])!;
  assert.ok(menu.actions.some(a => a.id === 'grub'));
  const [o] = normalizeOrders(s, [{ player: 'h10', type: 'kick', x: 90, y: 72, grub: true }]);
  assert.ok(o.type === 'kick' && o.grub && dist(c, o) <= grubRange(c) + 0.01);
  let out = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const t = tenHasBall(seed); const k = findPlayer(t, 'h10'); k.x = 50; k.y = 64;
    const r = applyCommand(t, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 70, y: 72, grub: true }] });
    assert.ok(r.events.some(e => e.type === 'duel' && e.title === 'Grubber'));
    if (logs(r.events).some(x => /springt ins Seitenaus/.test(x))) out++;
  }
  assert.ok(out > 0, 'Grubber springt auch mal ins Aus');
});

test('Rote Karte: erst bei der Unterbrechung, dann Platzverweis bis zum Spielende', () => {
  const e = new MatchEngine(structuredClone(started(6)));
  const d = e.P('g7');
  e.act(() => {
    e.s.flags.card = { id: 'g7', red: true, why: 'Test' };
    e.advHome({ x: 60, y: 35 }, 'hohes Tackling');
  });
  // Vorteil läuft, das Spiel ist nicht unterbrochen: noch keine Karte
  assert.ok(!d.off);
  assert.ok(e.s.flags.card);
  e.act(() => e.scrum(60, 35, 'h', 'Test.'));
  const ev = e.finish();
  assert.ok(ev.some(x => x.type === 'banner' && x.text === 'ROTE KARTE'));
  assert.ok(d.off! >= RED_OFF);
  // Viele Phasen später ist er immer noch draußen
  for (let i = 0; i < 40; i++) e.endPhase();
  assert.ok(d.off! > 0);
});

test('Law 21.11: Kick Richtung Malfeld, Rot darf den Ball ins Aus gehen lassen und dann Scrum oder Drop-out wählen', () => {
  let offered = 0, dead = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    const k = e.P('g10'), c = e.P('h15');
    k.x = 55; k.y = 35; c.x = 13; c.y = 35;
    e.s.flags.adv = null; e.s.flags.gadv = null;
    e.act(() => e.flyAndLand(k, { x: 4, y: 35 }, {}));
    e.finish();
    const lg = e.s.flags.letGo;
    if (!lg) continue;
    offered++;
    assert.ok(lg.chance >= 0.25 && lg.catcher.startsWith('h'));
    assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
    const r = applyCommand(e.s, { type: 'letgo', go: true });
    // Rot spielt den Ball nicht
    assert.ok(!r.events.some(x => x.type === 'log' && /fängt/.test(x.text) && /^Nr\./.test(x.text)));
    if (r.state.flags.deadChoice) {
      dead++;
      const sc = applyCommand(r.state, { type: 'deadball', pick: 'scrum' });
      assert.ok(sc.events.some(x => x.type === 'banner' && x.text === 'SCRUM'));
      const dr = applyCommand(r.state, { type: 'deadball', pick: 'dropout' });
      assert.ok(dr.events.some(x => x.type === 'banner' && x.text === '22 DROP-OUT'), JSON.stringify(dr.events.filter(x => x.type === 'log' || x.type === 'banner')));
    }
    // Fangen geht weiterhin
    const f = applyCommand(e.s, { type: 'letgo', go: false });
    assert.equal(f.state.flags.letGo ?? null, null);
  }
  assert.ok(offered > 0 && dead > 0, `angeboten ${offered}, tot ${dead}`);
  // Kein Vorteil, kein Angebot: Landepunkt mitten im Feld
  const e = new MatchEngine(structuredClone(started(2)));
  const k = e.P('g10'); k.x = 70; k.y = 35;
  e.act(() => e.flyAndLand(k, { x: 40, y: 35 }, {}));
  assert.equal(e.s.flags.letGo ?? null, null);
});

test('Kick-off-Empfang: Stürmer-Pods gegenüber den kickenden Stürmern, Backs versetzt wie ein Schachbrett', () => {
  for (const style of ['splitTop', 'splitBottom', 'even'] as const) {
    const f = kickoffFormation(style);
    const gf = [1, 2, 3, 4, 5, 6, 7, 8].map(n => f['g' + n].y), lo = Math.min(...gf) - 13, hi = Math.max(...gf) + 13;
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) assert.ok(f['h' + n].y >= lo && f['h' + n].y <= hi, `${style} h${n} y ${f['h' + n].y}`);
    // Zwei Reihen: vorne 9/10/12, hinten 11/13/14, im y-Wechsel
    const row = [f.h9, f.h11, f.h10, f.h13, f.h12, f.h14];
    for (let i = 1; i < row.length; i++) assert.ok(row[i].y > row[i - 1].y, `${style}: Schachbrett ${i}`);
    for (const n of [9, 10, 12]) for (const m of [11, 13, 14]) assert.ok(f['h' + n].x > f['h' + m].x + 6);
  }
  // Split: Die Pods stehen auf der Seite der kickenden Stürmer, die Backs auf der anderen
  const t = kickoffFormation('splitTop');
  const podY = [4, 5, 6, 8].map(n => t['h' + n].y), backY = [10, 12, 13].map(n => t['h' + n].y);
  assert.ok(Math.max(...podY) < 45 && Math.min(...backY) > 25, `${podY} / ${backY}`);
});

test('Statistik und Ticker: werden im Spiel erfasst, Autopilot spielt bis zum Abpfiff', () => {
  const end = simulateToEnd(createMatch({ id: 't', seed: 11, minutes: 20 }));
  assert.ok(end.clock?.over, 'Abpfiff');
  const st = end.stats!;
  assert.ok(st.h.possession + st.g.possession > 0 && st.h.territory + st.g.territory > 0);
  assert.ok(st.h.passes + st.g.passes > 0 && st.h.tackles + st.g.tackles > 0);
  assert.equal(st.h.tries * 5 + st.h.conversions * 2 + (st.h.penaltyGoals + st.h.dropGoals) * 3, end.score.h);
  assert.equal(st.g.tries * 5 + st.g.conversions * 2 + (st.g.penaltyGoals + st.g.dropGoals) * 3, end.score.g);
  assert.ok(st.ticker.some(t => t.kind === 'ABPFIFF'));
  const rows = statRows(st);
  assert.equal(rows.find(r => r.label === 'Ballbesitz')!.h + rows.find(r => r.label === 'Ballbesitz')!.g, 100);
});

test('Taktik: Blitz als Grundeinstellung, Tiefe der Backs und Ruck-Tempo', () => {
  const s = started(2);
  const r = applyCommand(s, { type: 'tactic', blitz: 'space', depth: 'flat', ruckSpeed: 'fast' });
  assert.deepEqual({ b: r.state.tactics?.blitz, d: r.state.tactics?.depth, r: r.state.tactics?.ruckSpeed }, { b: 'space', d: 'flat', r: 'fast' });
  assert.ok(r.state.tactics?.kickoff, 'Kick-off-Einstellung bleibt');
  assert.throws(() => applyCommand(s, { type: 'tactic', depth: 'weit' as never }), RuleError);
  // Tief/flach verschiebt die Plätze der Backs nach dem Ruck
  const xs: Record<string, number> = {};
  for (const depth of ['deep', 'flat'] as const) {
    const e = new MatchEngine(structuredClone(afterRuck(4)));
    e.s.tactics = { kickoff: 'even', depth };
    e.act(() => e.reform(50, 35, []));
    e.finish();
    xs[depth] = e.P('h12').x + e.P('h13').x;
  }
  assert.ok(xs.flat > xs.deep, `${xs.flat} ${xs.deep}`);
  // Blitz aus der Grundeinstellung ohne eigene Wahl am Ruck
  let blitzed = 0;
  for (let seed = 1; seed <= 30 && !blitzed; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.s.tactics = { kickoff: 'even', blitz: 'space' };
    e.act(() => e.aiPhase({ x: 70, y: 35 }, 0));
    e.finish();
    if (e.s.flags.ruckDef?.kind !== 'ruck') continue;
    const res = applyCommand(e.s, { type: 'commit', n: 0 });
    if (res.state.blitzSeen === 1) blitzed++;
    assert.ok(!res.events.some(x => x.type === 'banner' && x.text === 'BLITZ'), 'Blitz ist Taktik, kein Banner');
  }
  assert.ok(blitzed > 0);
});

test('Auswechslungen (Law 3): Bankspieler übernimmt den Platz beim nächsten toten Ball, höchstens 8', () => {
  const s0 = createMatch({ id: 't', seed: 3, teams: { h: lineupToTeam(SAMPLE_SQUADS.h), g: lineupToTeam(SAMPLE_SQUADS.g) } });
  assert.equal(s0.bench!.h.length, BENCH);
  const b = s0.bench!.h[0];
  // Vor dem Anstoß ruht der Ball: sofort gewechselt
  const r = applyCommand(s0, { type: 'sub', slot: 'h2', bench: b.id });
  const p = findPlayer(r.state, 'h2');
  assert.equal(p.name, b.name);
  assert.equal(p.n, 2);
  assert.ok(r.state.bench!.h.some(x => x.out && x.sid === s0.players.find(q => q.id === 'h2')!.sid));
  assert.throws(() => applyCommand(r.state, { type: 'sub', slot: 'h3', bench: b.id }), RuleError);
  // Im laufenden Spiel: geplant, ausgeführt beim nächsten toten Ball
  const s1 = started(5);
  s1.bench = structuredClone(r.state.bench!); s1.subs = [];
  const nb = s1.bench.h.find(x => !x.used && !x.out)!;
  const q = applyCommand(s1, { type: 'sub', slot: 'h12', bench: nb.id });
  const e = new MatchEngine(structuredClone(q.state));
  if (e.s.pendingSubs?.length) {
    e.act(() => e.scrum(50, 35, 'h', 'Test.'));
    e.finish();
  }
  assert.equal(e.P('h12').name, nb.name);
  assert.ok(e.s.subs!.length >= 1);
  // Mehr als 8 Wechsel gehen nicht
  const full = structuredClone(r.state);
  full.subs = Array.from({ length: 8 }, () => ({ team: 'h' as const, slot: 'h1', outName: 'a', inName: 'b', min: 1 }));
  const free = full.bench!.h.find(x => !x.used && !x.out)!;
  assert.throws(() => applyCommand(full, { type: 'sub', slot: 'h5', bench: free.id }), RuleError);
});

test('Überkick: Mitspieler bieten sich schon im Flug neben dem Fänger an, andere decken ihren Raum ab', () => {
  let seen = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    const k = e.P('g10'), c = e.P('h11');
    k.x = 60; k.y = 35; c.x = 26; c.y = 15;
    const L = { x: 25, y: 15 };
    const before = new Map(e.s.players.map(p => [p.id, { x: p.x, y: p.y }]));
    let ev: ReturnType<typeof e.finish> = [];
    e.act(() => e.flyAndLand(k, L, {}));
    ev = e.finish();
    const line = ev.find(x => x.type === 'log' && /bieten sich neben Nr\. 11 an/.test(x.text));
    if (!line || line.type !== 'log') continue;
    seen++;
    const fly = ev.find(x => x.type === 'anim' && x.moves.length > 20);
    assert.ok(fly && fly.type === 'anim');
    const ids = [...line.text.matchAll(/Nr\. (\d+)/g)].map(m => +m[1]);
    // Die beiden Anspielstationen stehen danach auf Höhe des Fängers, eine links, eine rechts (oder beide zur offenen Seite)
    const [s1, s2, , c1] = ids.map(n => fly.moves.find(m => m.id === 'h' + n)!);
    // Anspielstationen laufen schon im Flug zum Fänger, nie weiter als 1 m vor ihn
    for (const m of [s1, s2]) {
      assert.ok(dist(m, L) < dist(before.get(m.id)!, L) || dist(m, L) <= 8, `${m.id} läuft nicht zum Fänger`);
      assert.ok(m.x <= L.x + 6, `${m.id} steht weit vor dem Fänger`);
    }
    // Der erste Abdecker läuft auf die alte Position der ersten Anspielstation
    assert.ok(/decken? den Raum dahinter ab/.test(line.text));
    assert.ok(dist(c1, before.get(s1.id)!) < dist(before.get(c1.id)!, before.get(s1.id)!), `${c1.id} deckt nicht ab`);
  }
  assert.ok(seen >= 5, `nur ${seen} Fälle mit Unterstützung`);
});

test('Kick-off: nur die nächsten Spieler laufen zum Ball, der Rest bleibt breit aufgestellt', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' });
    const fly = r.events.find(e => e.type === 'anim' && e.ball && e.ball.h >= 1.5 && e.moves.length > 20);
    if (!fly || fly.type !== 'anim' || !fly.ball) continue;
    const L = fly.ball;
    const close = fly.moves.filter(m => dist(m, L) <= 6).length;
    assert.ok(close <= 16, `seed ${seed}: ${close} Spieler am Ball`);
    // Jäger auf der Kickseite sprinten zum Ball, Flügel und Fullback des kickenden Teams bleiben hinten
    for (const id of ['g11', 'g14', 'g15']) { const m = fly.moves.find(x => x.id === id); if (m) assert.ok(dist(m, L) > 8, `seed ${seed}: ${id} bleibt hinten`); }
    assert.ok(r.events.some(e => e.type === 'log' && /jagt den Neustart/.test(e.text)));
    const ys = fly.moves.map(m => m.y);
    assert.ok(Math.max(...ys) - Math.min(...ys) > 35, `seed ${seed}: Breite ${Math.max(...ys) - Math.min(...ys)}`);
  }
});

test('Kick-off-Jagd: kurze, hohe Neustarts werden öfter umkämpft als weite, flache', () => {
  assert.ok(kickFlight(15, 55, 'restart').angle > kickFlight(40, 55, 'restart').angle && kickFlight(15, 55, 'restart').apex / 15 > kickFlight(40, 55, 'restart').apex / 40);
  let shortC = 0, longC = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' });
    const t = logs(r.events).find(x => /jagt den Neustart/.test(x));
    const ko = logs(r.events).find(x => /Aufstellung/.test(x)) ?? '';
    if (!t) continue;
    if (/gleichmäßig/.test(ko)) { if (/rechtzeitig unter/.test(t)) longC++; } else if (/rechtzeitig unter/.test(t)) shortC++;
  }
  assert.ok(shortC > longC, `${shortC} kurz gegen ${longC} weit`);
});

test('Scrum bleibt gebunden, bis die 9 den Ball spielt; zu frühes Lösen gibt Free Kick', () => {
  let bound = 0, fk = 0, flank = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.s.flags.adv = null; e.s.flags.gadv = null;
    e.act(() => e.scrum(60, 35, 'h', 'Test'));
    const ev = e.finish();
    const logs = ev.filter(x => x.type === 'log').map(x => (x.type === 'log' ? x.text : ''));
    if (logs.some(t => /Free Kick für/.test(t))) {
      fk++;
      assert.ok(logs.some(t => /Grund: .*zu früh aus dem Scrum.*Law 19/.test(t)), logs.join(' | '));
      continue;
    }
    if (e.s.carrier !== 'h9' || e.s.ball.held !== 'h9') continue;
    const pack = e.s.flags.bound ?? [];
    if (pack.length !== 16) continue; // Scrum verloren und später zurückerobert
    const before = new Map(e.s.players.map(p => [p.id, { x: p.x, y: p.y }]));
    // 9 passt zur 10: Das Scrum öffnet sich. Die Flanker sprinten los, die übrigen Stürmer stehen erst auf und folgen langsam
    const r = applyCommand(e.s, { type: 'turn', orders: [{ player: 'h9', type: 'pass', to: 'h10' }] });
    assert.ok(r.events.some(x => x.type === 'log' && /Das Scrum öffnet sich/.test(x.text)));
    if (r.events.some(x => x.type === 'log' && /Scrum (an |im |\d)|Penalty für/.test(x.text))) continue;
    const anims = r.events.filter(x => x.type === 'anim');
    // Die Bewegung aus dem Scrum (nicht der Passflug, in dem die Linie nach vorn läuft)
    const first = anims.find(a => a.type === 'anim' && a.moves.length > 5 && !a.ball);
    if (first && first.type === 'anim') for (const m of first.moves) {
      if (!pack.includes(m.id)) continue;
      const p = findPlayer(e.s, m.id), d = dist(m, before.get(m.id)!);
      if (p.n === 6 || p.n === 7) { if (d > 1) flank++; continue; }
      assert.ok(d <= p.spd * 0.5 + 0.01, `${m.id} läuft zu schnell aus dem Scrum`);
    }
    bound++;
  }
  assert.ok(bound > 5, `${bound}`);
  assert.ok(flank > 5, `Flanker lösen sich: ${flank}`);
  assert.ok(fk >= 1, `${fk}`);
});

test('Eigener Kick-off und Drop-out: Ziel wählen, Drop-Kick mit Malus', () => {
  const e = new MatchEngine(structuredClone(started(5)));
  e.act(() => e.homeKickoff());
  e.finish();
  assert.equal(e.s.flags.restart?.kind, 'kickoff');
  assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
  const k = findPlayer(e.s, 'h10');
  assert.ok(dropKickRange(k) < kickRange(k));
  let hit = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const t = structuredClone(e.s); t.seed = seed; t.rngState = 1000 + seed * 7919;
    const r = applyCommand(t, { type: 'restart', x: 80, y: 20 });
    assert.equal(r.state.flags.restart ?? null, null);
    const d = r.events.find(x => x.type === 'duel' && /Drop-Kick/.test(x.title));
    assert.ok(d && d.type === 'duel' && d.a.stat?.includes('Drop-Kick'));
    const fly = r.events.find(x => x.type === 'anim' && x.ball && x.ball.h >= 0.5 && x.moves.length > 20);
    if (fly && fly.type === 'anim' && fly.ball && dist(fly.ball, { x: 80, y: 20 }) < 12) hit++;
  }
  assert.ok(hit > 10, `${hit}`);
  // Drop-out
  const d = new MatchEngine(structuredClone(started(4)));
  d.act(() => d.dropOut('h'));
  d.finish();
  assert.equal(d.s.flags.restart?.kind, 'dropout');
});

test('Standard-Kicks führt der beste Kicker aus, nach einem Mark der Fänger selbst', () => {
  const e = new MatchEngine(structuredClone(started(6)));
  const best = e.bestKicker('h');
  e.act(() => e.penaltyHome(60, 30, 'Test'));
  assert.equal(e.s.flags.pen, best.id);
  // Mark: der Fänger führt den Free Kick aus
  const m = new MatchEngine(structuredClone(started(6)));
  const c = m.P('h14'); c.x = 20; c.y = 30;
  m.act(() => { m.hold(c.id); m.s.carrier = c.id; m.s.flags.mark = c.id; });
  m.s.flags.mark = c.id;
  const r = applyCommand(m.s, { type: 'markset' });
  assert.equal(r.state.flags.fk, 'h14');
});

test('Pass im Stand fangen: Empfänger hat Zeit, kann direkt kicken', () => {
  let kicks = 0, standing = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenAt(seed, 50, 35);
    const r15 = findPlayer(s, 'h15'); r15.x = 44; r15.y = 40;
    // Im Stand fangen: Phase endet beim Empfänger, ohne Laufweg
    const a = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'pass', to: 'h15' }] });
    if (a.state.carrier === 'h15' && a.state.ball.held === 'h15') {
      const p = findPlayer(a.state, 'h15');
      // Pass im Vorwärtslaufen: Er läuft auf den Ball zu (höchstens 4 m nach vorn, nie zurück, nicht seitlich)
      assert.ok(p.x >= 44 - 0.01 && p.x <= 44 + PASS_RUN_MAX + 0.01 && Math.abs(p.y - 40) < 0.01, `läuft nach vorn: ${p.x}`);
      standing++;
    }
    // Im Stand fangen und kicken
    const b = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'pass', to: 'h15' }, { player: 'h15', type: 'kick', x: 90, y: 20 }] });
    if (b.events.some(e => e.type === 'log' && /fängt im Stand und kickt/.test(e.text))) kicks++;
  }
  assert.ok(standing >= 5 && kicks >= 5, `${standing} ${kicks}`);
  assert.throws(() => normalizeOrders(tenAt(1, 50, 35), [{ player: 'h12', type: 'kick', x: 90, y: 20 }]), RuleError);
});

test('Penalty für Weiß: Grund anzeigen und bestätigen; Gast-Pässe über höchstens zwei Stationen', () => {
  const e = new MatchEngine(structuredClone(started(2)));
  e.act(() => e.penaltyAway(40, 30, 'Test-Grund (Law 15)'));
  e.finish();
  assert.equal(e.s.flags.notice?.kind, 'pen');
  assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
  const r = applyCommand(e.s, { type: 'ack' });
  assert.equal(r.state.flags.notice ?? null, null);
  assert.ok(r.events.some(x => x.type === 'log' && /Penalty für .* Kick/.test(x.text)));
  // Nach einem Scrum: höchstens zwei Pässe bis zum Läufer
  let phases = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = new MatchEngine(structuredClone(started(seed)));
    g.s.flags.adv = null; g.s.flags.gadv = null;
    g.act(() => g.scrum(60, 35, 'g', 'Test'));
    const ev = g.finish();
    const logs = ev.filter(x => x.type === 'log').map(x => (x.type === 'log' ? x.text : ''));
    const i = logs.findIndex(t => /Weiß sichert das eigene Scrum/.test(t));
    if (i < 0) continue;
    const passes = logs.slice(i).filter(t => /^Weiß: Nr\. \d+ → /.test(t));
    for (const p of passes) assert.ok((p.match(/→/g) ?? []).length <= 2, p);
    phases++;
  }
  assert.ok(phases > 5);
});

test('Passkette: Empfänger passt direkt weiter (10 → 12 → 13), Regeln gelten ab jedem Passgeber', () => {
  const place = (s: MatchState) => {
    const at = (id: string, x: number, y: number) => { const p = findPlayer(s, id); p.x = x; p.y = y; };
    at('h12', 48, 41); at('h13', 46, 48); at('h14', 44, 55); at('h11', 51, 38);
    return s;
  };
  const chain: Order[] = [{ player: 'h10', type: 'pass', to: 'h12' }, { player: 'h12', type: 'pass', to: 'h13' }];
  const s0 = place(tenAt(1, 50, 35));
  assert.deepEqual(passChain(chain, 'h10'), ['h10', 'h12', 'h13']);
  assert.equal(normalizeOrders(s0, chain).length, 2);
  // Vorpass vom Empfänger aus, Rückpass an einen Spieler der Kette, Pass ohne Ballbesitz
  assert.throws(() => normalizeOrders(s0, [chain[0], { player: 'h12', type: 'pass', to: 'h11' }]), RuleError);
  assert.throws(() => normalizeOrders(s0, [...chain, { player: 'h13', type: 'pass', to: 'h12' }]), RuleError);
  assert.throws(() => normalizeOrders(s0, [{ player: 'h12', type: 'pass', to: 'h13' }]), RuleError);
  // Höchstens MAX_CHAIN Pässe
  const s1 = place(tenAt(1, 50, 35)); findPlayer(s1, 'h15').x = 43; findPlayer(s1, 'h15').y = 60;
  const long: Order[] = [...chain, { player: 'h13', type: 'pass', to: 'h14' }, { player: 'h14', type: 'pass', to: 'h15' }];
  assert.equal(MAX_CHAIN, 3);
  assert.throws(() => normalizeOrders(s1, long), RuleError);
  assert.equal(normalizeOrders(s1, long.slice(0, 3)).length, 3);
  // Aktionsleiste: Empfänger bekommt "Im Stand fangen und passen"
  assert.ok(availableActions(s0, [chain[0]], ['h12'])!.actions.some(a => a.id === 'pass'));
  // Engine: Ball geht über beide Stationen
  let ok = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const r = applyCommand(place(tenAt(seed, 50, 35)), { type: 'turn', orders: chain });
    const l = logs(r.events);
    if (r.state.carrier === 'h13') { ok++; assert.ok(l.some(t => /fängt im Stand und passt weiter/.test(t)), l.join(' / ')); }
  }
  assert.ok(ok >= 10, `${ok}`);
});

test('Situationen werden erklärt: Lineout nach Kick ins Aus mit "Warum?"', () => {
  let seen = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenAt(seed, 50, 20);
    s.wind = { a: 0, s: 0 };
    const r = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 75, y: -8 }] });
    if (r.state.flags.lineoutSet) {
      seen++;
      assert.ok(r.state.flags.lineoutSet.why, 'Grund am Lineout');
      assert.ok(logs(r.events).some(t => t.startsWith('Warum?')));
    }
  }
  assert.ok(seen >= 3, `${seen}`);
});

test('Abseits nach dem Kick (Law 10): Spieler vor dem Kicker greifen nicht ein, bis ein Mitspieler vorbeiläuft', () => {
  let seen = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const s = tenAt(seed, 40, 35);
    s.wind = { a: 0, s: 0 };
    const h4 = findPlayer(s, 'h4'); h4.x = 76; h4.y = 36;
    const g15 = findPlayer(s, 'g15'); g15.x = 86; g15.y = 35;
    const r = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 82, y: 35 }] });
    const l = logs(r.events);
    assert.ok(l.some(t => /Abseits nach dem Kick \(Law 10\)/.test(t)), l.join(' / '));
    // Nr. 4 darf weder fangen noch tackeln, solange er im Abseits ist
    const before = l.findIndex(t => /Nr\. 4 wieder im Spiel/.test(t));
    const upto = before < 0 ? l : l.slice(0, before);
    assert.ok(!upto.some(t => new RegExp(`Nr\\. 4 ${h4.name} (stellt|stoppt|tackelt|fängt|sichert)`).test(t)), upto.join(' / '));
    if (l.some(t => /Gast Nr\. 15 sichert|Konter/.test(t))) seen++;
  }
  assert.ok(seen >= 1, `${seen}`);
  // Ein Kick des Gegners hebt das Abseits auf, ein Set-Piece beendet es
  const s2 = tenAt(1, 40, 35); findPlayer(s2, 'h4').x = 76;
  const r2 = applyCommand(s2, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 82, y: -5 }] });
  assert.equal(r2.state.flags.kickOff ?? null, null);
});

test('Gast im offenen Spiel: Der Ballträger kickt selbst, die 10 nur, wenn sie anspielbar ist und angespielt wird', () => {
  const s = tenAt(1, 50, 35);
  const e = new MatchEngine(s);
  const g11 = findPlayer(e.s, 'g11'), g10 = findPlayer(e.s, 'g10'), g15 = findPlayer(e.s, 'g15');
  g11.x = 30; g11.y = 10; e.s.carrier = 'g11'; e.s.ball = { x: 30, y: 10, held: 'g11' };
  // 10 und 15 weit weg: Die 11 ist auf sich allein gestellt
  g10.x = 90; g10.y = 50; g15.x = 100; g15.y = 60;
  assert.equal(e.aiKickerByPass(g11, ['g10', 'g15']).id, 'g11');
  assert.equal(e.s.carrier, 'g11');
  // 10 vor dem Ball (Richtung Heim-Mallinie): kein Pass möglich (Vorpass)
  g10.x = 25; g10.y = 14;
  assert.equal(e.aiKickerByPass(g11, ['g10', 'g15']).id, 'g11');
  // 10 hinter dem Ball in Passreichweite: Pass und die 10 kickt, ohne zu "beamen"
  g10.x = 40; g10.y = 24;
  const k = e.aiKickerByPass(g11, ['g10', 'g15']);
  assert.equal(k.id, 'g10');
  assert.equal(e.s.carrier, 'g10');
  assert.ok(dist(k, { x: 40, y: 24 }) < 0.01, 'die 10 kickt von ihrem eigenen Platz');
});

test('Vorteil zeigt die Art: nach Knock-on des Gegners Scrum-Vorteil, ohne Vorteil zurück zum Scrum', () => {
  const s = tenAt(1, 50, 35);
  const e = new MatchEngine(s);
  const g11 = findPlayer(e.s, 'g11'), h14 = findPlayer(e.s, 'h14');
  g11.x = 80; g11.y = 20; h14.x = 82; h14.y = 22;
  e.gathered(g11, findPlayer(e.s, 'h10'), { x: 80, y: 20 }, 'knock');
  assert.equal(e.s.carrier, 'h14');
  assert.equal(e.s.flags.adv?.kind, 'scrum');
  // Penalty-Vorteil wird von einem Scrum-Vorteil nicht überschrieben
  e.s.flags.adv = { x: 70, y: 30, why: 'Hände im Ruck', kind: 'pen' };
  e.advHome({ x: 80, y: 20 }, 'Knock-on', 'scrum');
  assert.equal(e.s.flags.adv?.kind, 'pen');
  // Ballverlust während Scrum-Vorteil: Scrum für Rot
  e.s.flags.adv = { x: 80, y: 20, why: 'Gast Nr. 11 lässt den Ball fallen (Knock-on)', kind: 'scrum' };
  assert.ok(e.advBackHome('Ballverlust.'));
  assert.notEqual(e.s.flags.adv?.kind, 'scrum');
  assert.ok(e.finish().some(ev => ev.type === 'log' && /zurück zum Scrum/.test(ev.text)));
});

test('Die 9 will nach jedem Kontakt den Ball spielen, schafft es aber nur, wenn der Weg nicht zu weit ist', () => {
  const e = new MatchEngine(tenAt(1, 50, 35));
  const h9 = findPlayer(e.s, 'h9'), at = { x: 60, y: 30 };
  h9.x = 55; h9.y = 30;
  assert.equal(e.halfback('h', at, new Set()).id, 'h9');
  h9.x = 20; h9.y = 60;
  const k = e.halfback('h', at, new Set());
  assert.notEqual(k.id, 'h9');
  assert.ok(e.finish().some(ev => ev.type === 'log' && /Nr\. 9 .* schafft es nicht rechtzeitig/.test(ev.text)));
});

test('Die 9 bleibt nah am Ball: Sie sprintet auch über 12 m zum Ruck und steht in der Abwehr als Wächter hinter dem Ruck', () => {
  const e = new MatchEngine(tenAt(1, 50, 35));
  const h9 = findPlayer(e.s, 'h9'), at = { x: 60, y: 30 };
  h9.x = 48; h9.y = 30;
  assert.equal(e.halfback('h', at, new Set()).id, 'h9');
  // Abwehr: Die Gast-9 steht nicht in der Linie, sondern onside direkt hinter dem Ruck
  const f = ruckFormation(50, 30, ['g1', 'g2', 'g3']);
  assert.ok(f.g9.x > 50 + OFFSIDE_GAP && f.g9.x - 50 < 8 && Math.abs(f.g9.y - 30) < 3, JSON.stringify(f.g9));
});

test('Je kürzer der Pass, desto wahrscheinlicher wird er gefangen', () => {
  const s = tenAt(1, 50, 35);
  const c = findPlayer(s, 'h10'), r = findPlayer(s, 'h12');
  const at = (d: number) => ({ x: c.x - d * 0.6, y: c.y + d * 0.8 });
  const p3 = passChance(s, c, r, at(3), false), p10 = passChance(s, c, r, at(10), false), p20 = passChance(s, c, r, at(20), false);
  assert.ok(p3 > p10 && p10 > p20, `${p3} ${p10} ${p20}`);
  assert.ok(passDifficulty(4) < passDifficulty(5), 'stufenlos, nicht in 7-m-Schritten');
  r.x = at(8).x; r.y = at(8).y;
  assert.match(availableActions(s, [{ player: 'h10', type: 'pass', to: 'h12' }], ['h12'])!.note!, /Pass 8 m, kommt zu \d+ % an/);
});

test('Aufsprung: Je besser der Kicker, desto eher springt der Ball nach vorn; Ruck-Turnover bietet alle Angriffsoptionen', () => {
  assert.ok(bounceForward(0) < bounceForward(2) && bounceForward(2) < bounceForward(3.7));
  let fwdGood = 0, fwdBad = 0;
  for (let seed = 1; seed <= 60; seed++) for (const [kck, add] of [[3.7, () => fwdGood++], [0, () => fwdBad++]] as const) {
    const s = tenAt(seed, 40, 35);
    s.wind = { a: 0, s: 0 };
    findPlayer(s, 'h10').kck = kck;
    for (const g of s.players) if (g.team === 'g') { g.x = 118; g.y = 2; }
    const r = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 75, y: 35 }] });
    if (logs(r.events).some(t => /springt flach weiter nach vorn/.test(t))) add();
  }
  assert.ok(fwdGood > fwdBad, `${fwdGood} ${fwdBad}`);
});

test('Cross-Kick: Jäger steht flach, Ball hoch in den Raum vor ihn; Grubber vom Boden', () => {
  let reached = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = tenAt(seed, 60, 30);
    s.wind = { a: 0, s: 0 };
    const w = findPlayer(s, 'h14'); w.x = 52; w.y = 62;
    assert.ok(crossKickTargets(s).some(p => p.id === 'h14'));
    assert.ok(setPlayActions(s, ['h10']).some(a => a.id === 'play_crosskick'));
    const r = applyCommand(s, { type: 'play', setPlay: { play: 'crosskick', partner: 'h14' } });
    const l = logs(r.events);
    assert.ok(l.some(t => /Spielzug Cross-Kick/.test(t)), l.join(' / '));
    if (r.state.carrier === 'h14' || l.some(t => /Nr\. 14 .*(fängt|sichert|ist am Ball)|Jäger Nr\. 14/.test(t))) reached++;
  }
  assert.ok(reached >= 4, `${reached}`);
  // Zu nah am Kicker ist kein Cross-Kick
  const s2 = tenAt(1, 60, 30); const w2 = findPlayer(s2, 'h14'); w2.x = 55; w2.y = 35;
  assert.throws(() => applyCommand(s2, { type: 'play', setPlay: { play: 'crosskick', partner: 'h14' } }), RuleError);

  // Ball am Boden: aufnehmen oder Grubber
  const g = tenAt(1, 60, 30);
  g.flags.ground = { id: 'h10', kicker: 'h10' }; g.ball = { x: 60, y: 30, held: null };
  assert.deepEqual(availableActions(g, [], ['h10'])!.actions.map(a => a.id).slice(0, 2), ['pickup', 'grub']);
  assert.throws(() => normalizeOrders(g, [{ player: 'h10', type: 'pass', to: 'h12' }]), RuleError);
  const k = normalizeOrders(g, [{ player: 'h10', type: 'kick', x: 110, y: 30 }])[0];
  assert.ok(k.type === 'kick' && k.grub && dist(findPlayer(g, 'h10'), k) <= grubRange(findPlayer(g, 'h10')) + 0.01);
  const a = applyCommand(g, { type: 'turn', orders: [] });
  assert.ok(logs(a.events).some(t => /nimmt den Ball vom Boden auf/.test(t)));
  const b = applyCommand(g, { type: 'turn', orders: [k] });
  assert.ok(logs(b.events).some(t => /setzt einen flachen Grubber/.test(t)));
});

test('Einwurf hängt vom Hooker ab: kommt an, verfehlt den Fänger oder schief', () => {
  assert.equal(throwResult(6, 0, 'back'), 'good');
  assert.equal(throwResult(3, 0, 'back'), 'miss');
  assert.equal(throwResult(1, 0, 'back'), 'crooked');
  assert.equal(throwResult(1, 3, 'back'), 'good');
  const weak = { ...findPlayer(tenAt(1, 50, 35), 'h2'), pas: 0 }, good = { ...weak, pas: 3 };
  const o = (p: typeof weak, t: 'front' | 'back') => throwOdds([p], 'h', t);
  assert.ok(o(weak, 'back').good < o(good, 'back').good);
  assert.ok(o(weak, 'back').good < o(weak, 'front').good);
  assert.ok(Math.abs(o(weak, 'back').good + o(weak, 'back').miss + o(weak, 'back').crooked - 1) < 1e-9);
});

test('Lineout-Gruppe: Abstimmung von Fänger und Liftern ist eigene Probe, zwei Lifter sicherer als keiner', () => {
  const s = started(1);
  const gs = lineoutGroups(s.players, 'h', 7);
  const front = gs.find(g => g.target === 'front')!;
  assert.ok(groupSync(s.players, front) > groupSync(s.players, { ...front, lifters: [] }) - 1.5);
  const weak = s.players.map(p => p.team === 'h' ? { ...p, fng: 0, str: 0 } : p);
  assert.ok(syncChance(weak, 'h', 7, 'front') < syncChance(s.players, 'h', 7, 'front'));
  let missed = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const a = applyCommand(lineoutState(seed, 'h'), { type: 'lineout', count: 7 }).state;
    for (const p of a.players) if (p.team === 'h' && p.n <= 8) { p.fng = 0; p.str = 0; }
    findPlayer(a, 'h2').pas = 3.7;
    const r = applyCommand(a, { type: 'lineout', target: 'front' });
    if (logs(r.events).some(t => /Abstimmung in der Gruppe passt nicht/.test(t))) missed++;
  }
  assert.ok(missed > 3, `Guter Hooker, schwache Gruppe: ${missed}`);
});

test('Ballwechsel nach Kick ist kein Turnover (kein Banner, keine Meldung „Ballverlust“)', () => {
  const kicked = new MatchEngine(structuredClone(started(3)));
  kicked.act(() => kicked.turnover(60, 35, 'Gast nimmt den Kick auf.', true, true, true));
  const ev = kicked.finish();
  assert.ok(!ev.some(e => e.type === 'banner' && /TURNOVER/.test(e.text)));
  assert.ok(!ev.some(e => e.type === 'log' && /Ballverlust/.test(e.text)));
  const lost = new MatchEngine(structuredClone(started(3)));
  lost.act(() => lost.turnover(60, 35, 'Ruck verloren.'));
  assert.ok(lost.finish().some(e => e.type === 'banner' && /TURNOVER/.test(e.text)));
});

test('Durchbrechen: Kraft, Tempo und Gewicht gegen Kraft, Tackletechnik (mit Bonus) und Gewicht', () => {
  const s = createMatch({ id: 'b', seed: 1 });
  const c = structuredClone(s.players.find(p => p.id === 'h8')!), d = structuredClone(s.players.find(p => p.id === 'g10')!);
  const base = breakChance(c, d);
  assert.ok(breakChance({ ...c, wt: c.wt + 30 }, d) > base, 'schwerer hilft');
  assert.ok(breakChance({ ...c, rt: { ...c.rt!, spd: 30 }, spd: speedOf(30) }, d) < breakChance({ ...c, rt: { ...c.rt!, spd: 80 }, spd: speedOf(80) }, d), 'schneller hilft');
  assert.ok(breakChance(c, { ...d, tck: d.tck + 1 }) < base, 'bessere Tackletechnik hilft dem Tackler');
  // Gleiche Spieler: Der Technikbonus gibt dem Tackler den Vorteil
  const same = { ...c, rt: { ...c.rt!, spd: 50 }, spd: speedOf(50), tck: c.str };
  assert.ok(powerBonus(same, same).b > powerBonus(same, same).a);
  assert.ok(breakChance(same, same) < 0.5);
});

test('Law 18: Ball selbst in die eigene 22 gebracht (z. B. Pass zurück), Kick direkt ins Aus → Lineout auf Höhe des Kicks; gilt auch für 50:22', () => {
  const logs = (e: MatchEngine) => e.finish().filter(v => v.type === 'log').map(v => (v as { text: string }).text).join(' / ');
  const run = (team: 'h' | 'g', seqX: number, fromX: number) => {
    const e = new MatchEngine(structuredClone(started(4)));
    e.seqStart = { team, x: seqX };
    const k = e.s.players.find(p => p.id === team + '10')!;
    e.directTouch(k, { x: fromX, y: 20 }, { x: team === 'h' ? fromX + 25 : fromX - 25, y: -2 }, {});
    return { lo: e.s.flags.lineoutSet ?? null, ls: e.s, log: logs(e) };
  };
  // Heim: Ruck bei 40 m (vor der 22), Pass zurück auf die 10 bei 28 m, Kick direkt ins Aus → kein Raumgewinn
  const back = run('h', 40, 28);
  assert.match(back.log, /selbst in die eigene 22/);
  // Ball schon in der 22 erhalten → Raumgewinn zählt
  assert.match(run('h', 25, 28).log, /Raumgewinn zählt/);
  // Gast gespiegelt: Phase bei 85 m, Kick aus 95 m
  assert.match(run('g', 85, 95).log, /selbst in die eigene 22/);
  assert.match(run('g', 92, 95).log, /Raumgewinn zählt/);
  // 50:22: Ball in die eigene Hälfte zurückgebracht zählt nicht
  const e = new MatchEngine(structuredClone(started(4)));
  e.seqStart = { team: 'h', x: 64 };
  assert.equal(e.carriedBack('h', 55, true), true);
  assert.equal(e.carriedBack('h', 66, true), false);
  e.seqStart = { team: 'g', x: 55 };
  assert.equal(e.carriedBack('g', 65, true), true);
});

test('Im Stand fangen und passen/kicken: Genauigkeitsbonus statt Malus', () => {
  const s = started(6);
  const c = s.players.find(p => p.id === 'h10')!, r = s.players.find(p => p.id === 'h12')!;
  assert.ok(passChance(s, c, r, r, false, true) >= passChance(s, c, r, r, false, false));
});

test('Kurzer Pass unter 5 m bekommt immer einen Bonus aufs Ankommen', () => {
  assert.equal(shortPassBonus(4.9), 0.5);
  assert.equal(shortPassBonus(5), 0);
  const s = started(6);
  const c = structuredClone(s.players.find(p => p.id === 'h10')!), r = structuredClone(s.players.find(p => p.id === 'h12')!);
  for (const g of s.players) if (g.team === 'g') g.x = 115;
  c.pas = 0; r.bsi = -0.25; r.x = c.x; r.y = c.y + 4.9;
  const near = passChance(s, c, r, r, false);
  r.y = c.y + 5.1;
  assert.ok(near - passChance(s, c, r, r, false) > 0.05, 'Sprung an der 5-m-Grenze durch den Bonus');
});

test('Coin Toss (Law 12): Gewinner wählt Kick-off oder Seite, der Gegner das andere; Wind ändert sich leicht', () => {
  // Seeds für beide Gewinner finden
  const find = (w: 'h' | 'g', guest?: 'kick' | 'end') => {
    for (let seed = 1; seed < 500; seed++) {
      const t = createMatch({ id: 'c', seed }).toss!;
      if (t.winner === w && (!guest || t.guest.choice === guest)) return seed;
    }
    throw new Error('kein Seed');
  };
  // Heim gewinnt, wählt Kick-off: Heim stößt an (Ziel wählen), Gast wählt die Seite
  let s = applyCommand(createMatch({ id: 'c', seed: find('h') }), { type: 'kickoff', toss: { choice: 'kick' } }).state;
  assert.equal(s.ends?.first, 'h');
  assert.equal(s.flags.restart?.kind, 'kickoff');
  // Heim gewinnt, wählt Seite getauscht: Gast stößt an, Feld gespiegelt, Wind gespiegelt
  const m = createMatch({ id: 'c', seed: find('h') });
  const res = applyCommand(m, { type: 'kickoff', toss: { choice: 'end', swap: true } });
  s = res.state;
  assert.equal(s.ends?.first, 'g');
  assert.equal(screenFlip(s), true);
  assert.ok(res.events.some(e => e.type === 'side' && e.flip));
  assert.ok(Math.abs(Math.cos(s.wind.a) + Math.cos(m.wind.a)) < 0.3);
  // Gast gewinnt und nimmt die Seite: Heim stößt an
  s = applyCommand(createMatch({ id: 'c', seed: find('g', 'end') }), { type: 'kickoff', toss: { choice: 'kick' } }).state;
  assert.equal(s.ends?.first, 'h');
  // Gast gewinnt und nimmt den Kick-off: Heim wählt die Seite
  s = applyCommand(createMatch({ id: 'c', seed: find('g', 'kick') }), { type: 'kickoff', toss: { choice: 'end', swap: true } }).state;
  assert.equal(s.ends?.first, 'g');
  assert.equal(s.ends?.swap, true);
  // Wind: kleine Änderung je Phase, deterministisch
  const w0 = { a: 1, s: 20 };
  const w1 = driftWind(w0, 7, 3);
  assert.ok(Math.abs(w1.a - w0.a) <= 0.06 && Math.abs(w1.s - w0.s) <= 1);
  assert.deepEqual(driftWind(w0, 7, 3), w1);
  // Gegenwind auf das Tor des Gasts erschwert seine Torkicks
  assert.ok(goalWind({ a: 0, s: 30 }, { x: 40, y: 35 }, { x: 10, y: 35 }).pen > goalWind({ a: Math.PI, s: 30 }, { x: 40, y: 35 }, { x: 10, y: 35 }).pen);
});

test('Coin Toss: Weiß nutzt den Rückenwind mal gleich, mal spart es ihn für die 2. Halbzeit auf', () => {
  let tail = 0, save = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const m = createMatch({ id: 'w', seed }), sw = m.toss!.guestSwap!;
    if (m.wind.s < 8 || Math.abs(Math.cos(m.wind.a)) < 0.3) continue;
    // Weiß greift ohne Tausch nach links an: Rückenwind, wenn der Wind nach links weht
    const tailwind = (Math.cos(m.wind.a) < 0) !== sw;
    if (tailwind) tail++; else save++;
  }
  assert.ok(tail > save && save > 10, `Rückenwind gleich ${tail}, aufgespart ${save}`);
});

test('Spieluhr: Auch im Ruck und bei Standards vergeht Zeit', () => {
  const e = new MatchEngine(structuredClone(started(8)));
  const before = e.s.clock!.ms;
  e.addTime(STOP.ruck);
  assert.equal(e.s.clock!.ms - before, STOP.ruck);
  assert.ok(STOP.scrum > STOP.ruck && STOP.conversion > STOP.lineout);
});

test('Mark (Law 17): Der Fänger führt den Free Kick aus, ein Passempfänger darf ihn nicht übernehmen', () => {
  const s = started(3);
  s.flags.contact = null; s.flags.ruckDef = null; s.flags.lineoutSet = null; s.flags.maulOpt = null; s.flags.notice = null;
  const p = s.players.find(q => q.id === 'h11')!; p.x = 20; p.y = 20;
  const r = s.players.find(q => q.id === 'h10')!; r.x = 18; r.y = 26;
  s.ball = { x: 20, y: 20, held: 'h11' }; s.carrier = 'h11'; s.flags.mark = 'h11';
  const m = applyCommand(s, { type: 'markset' }).state;
  assert.equal(m.flags.fk, 'h11');
  assert.equal(m.flags.fkMark, true);
  assert.match(availableActions(m, [], ['h11'])!.note ?? '', /Law 17/);
  const k = m.players.find(q => q.id === 'h11')!;
  const r2 = m.players.filter(q => q.team === 'h' && q !== k && q.x <= k.x + 0.5 && dist(q, k) <= 15).sort((a, b) => dist(a, k) - dist(b, k))[0];
  assert.ok(r2, 'Mitspieler in Passweite');
  assert.doesNotThrow(() => normalizeOrders(m, [{ player: 'h11', type: 'pass', to: r2.id }]));
  assert.throws(() => normalizeOrders(m, [{ player: 'h11', type: 'pass', to: r2.id }, { player: r2.id, type: 'kick', x: r2.x + 30, y: r2.y }]), /Law 17/);
});

test('Abwehr Mann-gegen-Mann: Verteidiger werden quer der Reihe nach ihren Gegenspielern zugeordnet, Überzahl bleibt frei', () => {
  const e = new MatchEngine(structuredClone(started(2)));
  const defs = ['g12', 'g13', 'g11'].map(id => e.P(id));
  defs[0].y = 20; defs[1].y = 30; defs[2].y = 40;
  const atk = [{ id: 'a', x: 50, y: 22 }, { id: 'b', x: 50, y: 33 }, { id: 'c', x: 50, y: 44 }, { id: 'd', x: 50, y: 60 }];
  const m = e.manMatch(defs, atk, { x: 50, y: 25 });
  assert.equal(m.get('g12')!.id, 'a');
  assert.equal(m.get('g13')!.id, 'b');
  assert.equal(m.get('g11')!.id, 'c');
  assert.ok(![...m.values()].some(a => a.id === 'd'), 'der äußerste Angreifer bleibt frei (Überzahl)');
});

test('Fans: Moralbonus aus dem Anteil der Fans, Gästefans mit Reisebereitschaft +0,5; wirkt in jeder Probe', () => {
  const c = defaultCrowd('h');
  assert.equal(fanFactor(c, 'h'), 0.9);
  assert.equal(fanFactor(c, 'g'), 0.6);
  assert.equal(fanFactor({ capacity: 50000, home: 'h', fans: { h: 45000, g: 5000 } }, 'g'), 0.6);
  assert.equal(fanFactor({ capacity: 1000, home: 'h', fans: { h: 1000, g: 0 } }, 'g'), 0, 'ohne Gästefans kein Reisebonus');
  assert.equal(moraleBonus(c, 'h'), 0.45);
  assert.equal(moraleBonus(c, 'g'), 0.3);
  // Im Spiel: Proben zeigen den Fan-Anteil
  const s = applyCommand(createMatch({ id: 'f', seed: 5 }), { type: 'kickoff' });
  assert.ok(s.state.crowd);
  const duels = s.events.filter(e => e.type === 'duel') as { a: { stat?: string } }[];
  assert.ok(duels.every(d => /\+Fans/.test(d.a.stat ?? '')), 'Fans in jeder Probe');
  // Durchbrechen: Heimfans verbessern die Chance
  const p = s.state.players.find(q => q.id === 'h8')!, d = s.state.players.find(q => q.id === 'g10')!;
  assert.ok(breakChance(p, d, 0, { capacity: 1000, home: 'h', fans: { h: 1000, g: 0 } }) >= breakChance(p, d));
});

test('Blitz: Raum macht die Linie eng, Ball fängt den Pass raus (Entfernung + Tempo + Ballsicherheit) oder reißt eine Lücke', () => {
  const ruckState = (seed: number) => {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.act(() => e.turnover(60, 35, 'Test.'));
    e.finish();
    return e.s;
  };
  let intercepted = 0, missed = 0, space = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = ruckState(seed);
    if (s.flags.ruckDef?.kind !== 'ruck') continue;
    n++;
    const bo = blitzBallOption(s);
    assert.ok(bo && bo.chance >= 0 && bo.chance <= 1);
    const rb = applyCommand(s, { type: 'commit', n: 0, blitz: 'ball' });
    const logs = rb.events.filter(e => e.type === 'log').map(e => (e as { text: string }).text).join(' / ');
    if (/fängt den Pass .* raus/.test(logs)) { intercepted++; assert.equal(findPlayer(rb.state, rb.state.carrier).team, 'h'); }
    if (/Blitz misslungen|gar keinen Pass/.test(logs)) missed++;
    const rs = applyCommand(s, { type: 'commit', n: 0, blitz: 'space' });
    if (rs.events.some(e => e.type === 'log' && /Blitz \(Raum\)/.test((e as { text: string }).text))) space++;
  }
  assert.ok(n > 10, `Rucks: ${n}`);
  assert.ok(intercepted > 0 && missed > 0, `abgefangen ${intercepted}, misslungen ${missed}`);
  assert.ok(space > 0);
  // Nähe zählt: Ein Verteidiger direkt am Passweg hat eine bessere Chance als einer weit weg
  const s = started(4);
  const d = structuredClone(s.players.find(p => p.id === 'h12')!);
  const near = interceptChance({ ...d, x: 50, y: 30 }, { x: 52, y: 35 }, { x: 54, y: 20 }).chance;
  const far = interceptChance({ ...d, x: 40, y: 30 }, { x: 52, y: 35 }, { x: 54, y: 20 }).chance;
  assert.ok(near > far);
});

test('Kick-off zu kurz (Law 12): Aufspringen über die 10-m-Linie gilt, sonst spielen oder Sanktion wählen', () => {
  let crossed = 0, choice = 0, touched = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const st = structuredClone(started(5)); st.rngState = seed * 7919 + 13;
    const e = new MatchEngine(st);
    const k = e.P('g10');
    e.act(() => { e.deadBall(); k.x = 62; k.y = 35; e.hold(k.id); e.s.carrier = k.id; e.shortKickoff(k, { x: 56, y: 30 }); });
    const txt = e.ev.filter(x => x.type === 'log').map(x => (x as { text: string }).text).join('\n');
    if (/springt aber noch über die 10-m-Linie/.test(txt)) { crossed++; assert.equal(e.s.flags.shortKo ?? null, null); continue; }
    if (/berührt den Ball vor der 10-m-Linie/.test(txt)) touched++;
    const sk = e.s.flags.shortKo;
    assert.ok(sk, 'Rot muss wählen');
    choice++;
    assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
    const sc = applyCommand(structuredClone(e.s), { type: 'shortko', pick: 'scrum' });
    assert.equal(sc.state.flags.shortKo ?? null, null);
    if (sk.catcher) {
      const pl = applyCommand(structuredClone(e.s), { type: 'shortko', pick: 'play' });
      assert.ok(pl.events.some(x => x.type === 'log' && /spielt den Ball trotzdem/.test((x as { text: string }).text)));
    } else assert.throws(() => applyCommand(structuredClone(e.s), { type: 'shortko', pick: 'play' }), RuleError);
    const rk = applyCommand(structuredClone(e.s), { type: 'shortko', pick: 'rekick' });
    assert.ok(rk.events.some(x => x.type === 'banner' && (x as { text: string }).text === 'KICK-OFF'));
  }
  assert.ok(crossed > 5 && choice > 5, `${crossed}/${choice}/${touched}`);
});

test('Pod hinterlaufen: Back bekommt den Ball im Lauf hinter dem Pod und führt die nächste Aktion aus', () => {
  let ok = 0, tried = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = afterRuck(seed);
    const pods = activePods(s);
    const pi = pods.findIndex((_, i) => podTargets(s, i, 'behind').length > 0);
    if (pi < 0) continue;
    const r = podTargets(s, pi, 'behind')[0];
    tried++;
    const res = applyCommand(s, { type: 'play', setPlay: { play: 'pod', pod: pi, option: 'behind', to: r.id } });
    const txt = res.events.filter(x => x.type === 'log').map(x => (x as { text: string }).text);
    assert.ok(txt.some(t => /hinterläuft den Pod/.test(t)));
    const duel = res.events.find(x => x.type === 'duel' && /in den Lauf hinter dem Pod/.test(x.title));
    if (!duel) continue;
    if (res.state.ball.held === r.id) {
      ok++;
      // Kein Kontakt: Der Back hat den Ball hinter dem Pod und entscheidet selbst
      assert.equal(res.state.flags.contact ?? null, null);
      const podX = Math.min(...pods[pi].map(id => findPlayer(s, id).x));
      assert.ok(findPlayer(res.state, r.id).x < podX + 3);
    }
  }
  assert.ok(tried > 5 && ok > 3, `${tried}/${ok}`);
});

test('Box-Kick: so hoch wie möglich, Flügel jagt, Ruck löst sich auf; jeder Kick wird gejagt, Abseitsspieler bleiben stehen (Law 10)', () => {
  let box = 0, two = 0, wing = 0, dissolved = 0, deep = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.act(() => e.reform(50, 30, ['h1', 'h3', 'g2', 'g6']));
    e.finish();
    const s = e.s;
    s.carrier = 'h9'; s.ball.held = 'h9';
    const nine = findPlayer(s, 'h9');
    // Die gebundenen Spieler liegen am Ruck direkt neben der 9
    ['h1', 'h3', 'g2', 'g6'].forEach((id, i) => { const p = findPlayer(s, id); p.x = nine.x + 1.5 + (i % 2); p.y = nine.y + (i < 2 ? -1 : 1); });
    assert.ok(s.flags.bound?.some(id => dist(findPlayer(s, id), nine) <= 4), 'Ruck neben der 9');
    const r = applyCommand(s, { type: 'turn', orders: [{ player: 'h9', type: 'kick', x: nine.x + 25, y: nine.y }] });
    const d = r.events.find(x => x.type === 'duel' && x.title === 'Box-Kick');
    if (!d) continue;
    box++;
    const l = logs(r.events);
    const jl = l.find(t => /jagen dem Box-Kick hinterher/.test(t));
    if (jl) two++;
    if (jl && /^Nr\. 1[14] /.test(jl)) wing++;
    if (l.some(t => /Der Ruck löst sich auf/.test(t))) dissolved++;
    // Fullback und der andere Flügel decken tief den Raum
    const fly = r.events.find(x => x.type === 'anim' && x.moves.some(m => m.id === 'h15'));
    if (fly && fly.type === 'anim') {
      const fb = fly.moves.find(m => m.id === 'h15')!;
      const chasers = [...(jl ?? '').matchAll(/Nr\. (\d+)/g)].map(m => +m[1]);
      const cover = fly.moves.find(m => (m.id === 'h11' || m.id === 'h14') && !chasers.includes(+m.id.slice(1)));
      if (fb.x < nine.x + 10 && (!cover || cover.x < nine.x + 15)) deep++;
    }
  }
  assert.ok(box >= 15 && two >= 10, `${box}/${two}`);
  assert.ok(wing >= box * 0.8, `Flügel jagt: ${wing}/${box}`);
  assert.equal(dissolved, box, 'Ruck löst sich nach dem Box-Kick auf');
  assert.ok(deep >= box * 0.8, `Raum gedeckt: ${deep}/${box}`);
  // Normaler Kick aus dem offenen Spiel: kein Box-Kick, Abseitsspieler außerhalb von 10 m bleiben stehen
  const s = tenAt(3, 50, 35);
  const fwd = findPlayer(s, 'h4'); fwd.x = 70; fwd.y = 10;
  const r = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'kick', x: 85, y: 50 }] });
  assert.ok(!r.events.some(x => x.type === 'duel' && x.title === 'Box-Kick'));
  const fly = r.events.find(x => x.type === 'anim' && x.moves.some(m => m.id === 'h4'));
  if (fly && fly.type === 'anim') { const m = fly.moves.find(m => m.id === 'h4')!; assert.ok(dist(m, { x: 70, y: 10 }) < 0.01, 'Abseits: bleibt stehen'); }
});

test('Cross-Kick platzieren und breite Hintermannschaft im offenen Spiel', () => {
  // Breite: Flügel an der offenen Seitenlinie, Backs über die Feldbreite verteilt
  const f = ruckFormation(50, 20);
  assert.ok(f.h14.y >= 60, `${f.h14.y}`);
  assert.ok(f.h13.y - f.h12.y >= 8 && f.h12.y - f.h10.y >= 6);
  let placed = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = tenAt(seed, 50, 20);
    const w = crossKickTargets(s)[0];
    if (!w) continue;
    const aim = { x: 75, y: 60 };
    const r = applyCommand(s, { type: 'play', setPlay: { play: 'crosskick', partner: w.id, x: aim.x, y: aim.y } });
    const fly = r.events.find(x => x.type === 'anim' && x.ball && x.ball.h >= 1);
    if (fly && fly.type === 'anim' && fly.ball && dist(fly.ball, aim) < 12) placed++;
  }
  assert.ok(placed >= 10, `${placed}`);
  assert.throws(() => applyCommand(tenAt(1, 50, 20), { type: 'play', setPlay: { play: 'crosskick', partner: crossKickTargets(tenAt(1, 50, 20))[0].id, x: 70 } as never }), RuleError);
});

test('Müdigkeit: Frische sinkt im Spiel, Stürmer stärker, unter 70 % werden die Werte schwächer', () => {
  const s = simulateToEnd(createMatch({ id: 't', seed: 7, minutes: 80 }));
  const avg = (ps: { fr?: number }[]) => ps.reduce((a, p) => a + (p.fr ?? 100), 0) / ps.length;
  const fw = s.players.filter(p => p.team === 'h' && p.n <= 8 && !p.off), bk = s.players.filter(p => p.team === 'h' && p.n > 8 && !p.off);
  assert.ok(avg(fw) < 75 && avg(fw) > 45, `${avg(fw)}`);
  assert.ok(avg(fw) < avg(bk));
  // Unter 70 %: Malus auf die Werte, bezogen auf die Werte zu Spielbeginn
  const tired = s.players.find(p => (p.fr ?? 100) < 65 && p.s0 && p.fr0 === 100);
  if (tired) assert.ok(tired.str < (tired.s0!.str ?? 0) || tired.str === 0);
  const e = new MatchEngine(structuredClone(createMatch({ id: 't', seed: 7 })));
  const p = e.P('h4'), str = p.str;
  e.tire(p, 50);
  assert.equal(p.fr, 50);
  assert.ok(Math.abs(p.str - Math.max(0, Math.round((str - 0.2) * 10) / 10)) < 0.01);
  e.tire(p, -50);
  assert.equal(p.str, str);
});

test('Liveticker: Autopilot mit Szenenkommentar bis zum Abpfiff, Tries und Abpfiff werden kommentiert', () => {
  let s = createMatch({ id: 't', seed: 5, minutes: 20 });
  const r = new Rng(9), lines: TickerLine[] = [];
  let quiet = 0;
  for (let n = 0; n < 3000 && !s.clock?.over; n++) {
    const res = applyCommand(s, autoStep(s, r));
    const l = commentate(res.events, s, res.state, quiet);
    quiet = l.length ? 0 : quiet + 1;
    lines.push(...l);
    s = res.state;
  }
  assert.ok(s.clock?.over);
  assert.ok(lines.some(l => l.kind === 'whistle' && /Anpfiff/.test(l.text)));
  assert.ok(lines.some(l => l.kind === 'whistle' && /ABPFIFF/.test(l.text) && l.text.includes(`${s.score.h} : ${s.score.g}`)));
  const tries = (s.stats?.h.tries ?? 0) + (s.stats?.g.tries ?? 0);
  assert.equal(lines.filter(l => l.kind === 'try').length, tries);
  // Angezeigt wird die offizielle Spielzeit: 20 echte Minuten zählen als 80
  assert.ok(lines.every(l => l.min >= 1 && l.min <= 80 && l.text.length > 5));
  assert.ok(lines.some(l => l.min > 60));
});

test('Offenes Spiel: Pod-Ballempfänger ist der durchbruchstärkste Spieler, Plätze füllt, wer nah ist', () => {
  let checked = 0, other10 = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = afterRuck(seed);
    for (const g of s.flags.pods ?? []) {
      const ps = g.map(id => findPlayer(s, id));
      assert.equal(Math.max(...ps.map(breakPower)), breakPower(ps[0]), `Pod ${g.join('-')}`);
      checked++;
    }
    // Die 10 ist am Ruck gebunden: ein anderer Spieler übernimmt ihren Platz in der Struktur
    const st = structuredClone(started(seed));
    const ten = st.players.find(p => p.id === 'h10')!; ten.x = 50; ten.y = 30;
    const e = new MatchEngine(st);
    e.act(() => e.reform(50, 30, ['h10', 'g4']));
    e.finish();
    const slot10 = ruckFormation(50, 30).h10;
    const near = e.s.players.filter(p => p.team === 'h' && p.id !== 'h10').sort((a, b) => dist(a, slot10) - dist(b, slot10))[0];
    if (dist(near, slot10) < 6) other10++;
  }
  assert.ok(checked > 10, `${checked}`);
  assert.ok(other10 >= 10, `${other10}`);
});

test('Crash-Ball und Durchbrechen: Bonus nach Crash, kleines Risiko Ballverlust; kontrolliert zu Boden ohne dieses Risiko', () => {
  let lost = 0, groundLost = 0, crashDuel = 0, n = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const s = tenAt(seed, 50, 35);
    s.flags.contact = { carrier: 'h10', def: 'g10', crash: seed % 2 === 0 };
    const g = findPlayer(s, 'g10'); g.x = 51; g.y = 35;
    const r = applyCommand(structuredClone(s), { type: 'turn', orders: [{ player: 'h10', type: 'contact', how: 'power' }] });
    n++;
    if (r.events.some(e => e.type === 'log' && /Ball im Tackling|springt nach vorn aus den Händen/.test(e.text) && !/^(Heim|Rot) Nr/.test(e.text))) lost++;
    if (r.events.some(e => e.type === 'duel' && e.title === 'Crash-Ball' && e.a.stat?.includes('+Crash'))) crashDuel++;
    const q = applyCommand(structuredClone(s), { type: 'turn', orders: [{ player: 'h10', type: 'contact', how: 'ground' }] });
    if (q.events.some(e => e.type === 'log' && /Ball im Tackling|springt nach vorn aus den Händen/.test(e.text) && !/^(Heim|Rot) Nr/.test(e.text))) groundLost++;
  }
  assert.ok(lost > 0 && lost < n * 0.2, `${lost}/${n}`);
  assert.equal(groundLost, 0);
  assert.ok(crashDuel >= 60, `${crashDuel}`);
});

test('Pick & Go: nur der letzte hinten am Ruck gebundene Spieler nimmt auf und geht in den Kontakt', () => {
  const ruck = (seed: number) => { const t = afterRuck(seed); t.flags.bound = ['h6', 'h4', 'h7', 'g7']; return t; };
  const s = ruck(3);
  assert.deepEqual(pickGoPartners(s).map(p => p.id), ['h7']);
  assert.ok(setPlayActions(s, [s.carrier]).some(a => a.id === 'play_pickgo' && /Nr\. 7/.test(a.label)));
  // Ohne gebundene Unterstützer (nur der Getackelte am Boden) gibt es kein Pick & Go
  const lone = afterRuck(3); lone.flags.bound = ['h6', 'g7'];
  assert.equal(pickGoPartners(lone).length, 0);
  // Fern vom Ruck (die 10 hat den Ball): kein Pick & Go
  assert.ok(!setPlayActions(tenHasBall(3), ['h10']).some(a => a.id === 'play_pickgo'));
  assert.throws(() => validateSetPlay(s, { play: 'pickgo', partner: 'h4' }), RuleError);
  let contact = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const t = ruck(seed);
    const res = applyCommand(t, { type: 'play', setPlay: { play: 'pickgo', partner: 'h7' } });
    assert.ok(res.events.some(e => e.type === 'banner' && e.text === 'PICK & GO'));
    assert.ok(res.events.some(e => e.type === 'hold' && e.id === 'h7'));
    if (res.state.flags.contact?.carrier === 'h7' || res.events.some(e => e.type === 'duel' && /Tackling|Side-Step/.test(e.title))) contact++;
  }
  assert.ok(contact > 5, `${contact}`);
});

test('8 bricht aus nur am Scrum: am Ruck bleiben Pick & Go des Letzten oder die 9', () => {
  const t = afterRuck(3); t.flags.bound = ['h6', 'h4', 'h8', 'g7'];
  assert.ok(t.carrier === 'h9', t.carrier);
  assert.equal(eightBreakPartner(t), undefined);
  assert.throws(() => validateSetPlay(t, { play: 'eight', partner: 'h8', option: 'pass' }), RuleError);
  assert.ok(setPlayActions(t, [t.carrier]).some(a => a.id === 'play_pickgo' && /Nr\. 8/.test(a.label)));
  assert.equal(eightBreakPartner(tenHasBall(3)), undefined);
  // Am Scrum: Pass auf die 9 oder Dummy und selbst
  let nineCarries = 0, eightCarries = 0, readWon = 0, n = 0;
  for (let seed = 1; seed <= 80 && n < 20; seed++) {
    const e = new MatchEngine(createMatch({ id: 't', seed }));
    e.act(() => e.scrumGo(60, 35, 'h'));
    if (!e.s.flags.scrumOpen) continue;
    n++;
    assert.ok(!setPlayActions(e.s, [e.s.carrier]).some(a => a.id.startsWith('play_eight')));
    const p = applyCommand(structuredClone(e.s), { type: 'play', setPlay: { play: 'eight', partner: 'h8', option: 'pass' } });
    assert.ok(p.events.some(ev => ev.type === 'banner' && ev.text === '8 BRICHT AUS'));
    assert.ok(p.events.some(ev => ev.type === 'hold' && ev.id === 'h8'));
    if (p.events.some(ev => ev.type === 'hold' && ev.id === 'h9')) nineCarries++;
    if (p.events.some(ev => ev.type === 'duel' && ev.title === '8 bricht aus: Pass auf die 9' && ev.win)) readWon++;
    const d = applyCommand(structuredClone(e.s), { type: 'play', setPlay: { play: 'eight', partner: 'h8', option: 'dummy' } });
    if (!d.events.some(ev => ev.type === 'hold' && ev.id === 'h9')) eightCarries++;
    assert.throws(() => validateSetPlay(e.s, { play: 'eight', partner: 'h7', option: 'pass' }), RuleError);
  }
  assert.ok(n >= 10, `${n}`);
  assert.ok(nineCarries >= n * 0.7, `Pass kommt bei der 9 an: ${nineCarries}/${n}`);
  assert.ok(eightCarries >= n * 0.9, `Dummy: die 8 trägt selbst: ${eightCarries}/${n}`);
  assert.ok(readWon > 0 && readWon < n, `Täuschung gelingt manchmal: ${readWon}`);
});

test('8 bricht aus dem Scrum aus: Seite links oder rechts frei wählbar, das Scrum öffnet sich', () => {
  let tried = 0;
  for (let seed = 1; seed <= 40 && tried < 8; seed++) {
    const e = new MatchEngine(createMatch({ id: 't', seed }));
    e.act(() => e.scrumGo(60, 35, 'h'));
    if (!e.s.flags.scrumOpen) continue;
    tried++;
    assert.equal(eightBreakPartner(e.s)?.id, 'h8');
    for (const dir of [-1, 1] as const) {
      const r = applyCommand(structuredClone(e.s), { type: 'play', setPlay: { play: 'eight', partner: 'h8', option: 'dummy', dir } });
      assert.ok(r.events.some(ev => ev.type === 'banner' && ev.text === '8 BRICHT AUS'));
      assert.ok(logs(r.events).some(t => /am Fuß des Scrums/.test(t)));
      const mv = r.events.find(ev => ev.type === 'anim' && ev.moves.some(m => m.id === 'h9') && ev.moves.some(m => m.id === 'h8'));
      assert.ok(mv && mv.type === 'anim');
      const n9 = mv.moves.find(m => m.id === 'h9')!;
      assert.ok((n9.y - 35) * dir > 3, `9 rückt zur gewählten Seite heraus (${dir}: ${n9.y})`);
    }
    assert.throws(() => validateSetPlay(e.s, { play: 'eight', partner: 'h8', option: 'pass', dir: 2 as never }), RuleError);
  }
  assert.ok(tried >= 4, `${tried}`);
});

test('Schlussmann: Nach einem Durchbruch rückt die 15 auf den Läufer auf und tackelt, statt im Malfeld zu warten', () => {
  let tackled = 0, inGoal = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const s = tenAt(seed, 80, 35);
    findPlayer(s, 'h10').spd = 8;
    for (const p of s.players) if (p.team === 'g' && p.n !== 15) { p.x = 70 - (p.n % 4); p.y = 8 + p.n * 3.5; }
    const fb = findPlayer(s, 'g15'); fb.x = 103; fb.y = 22;
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 90, y: 38 }] });
    const l = logs(res.events);
    if (res.state.flags.contact?.def === 'g15' || l.some(t => /Nr\. 15 .*stellt|kommt auf 5 m/.test(t))) tackled++;
    if (findPlayer(res.state, 'g15').x > TRY || (l.some(t => /Try!/.test(t)) && !res.events.some(e => e.type === 'anim' && e.moves.some(m => m.id === 'g15' && m.x < 100)))) inGoal++;
  }
  assert.equal(inGoal, 0, 'die 15 bleibt nicht im Malfeld');
  assert.ok(tackled >= 9, `Schlussmann stellt oder kommt heran: ${tackled}/12`);
});

test('Spielzug nach Pass: 9 passt auf 10, die 10 startet den Loop', () => {
  const s = afterRuck(3);
  const ten = findPlayer(s, 'h10');
  const menu = setPlayActions(s, ['h10']);
  assert.ok(menu.some(a => a.id === 'vplay_loop'), JSON.stringify(menu));
  const partner = loopPartners(playState(s, 'h10'))[0];
  assert.equal(validateSetPlay(s, { play: 'loop', partner: partner.id, via: 'h10' }).play, 'loop');
  assert.throws(() => validateSetPlay(s, { play: 'loop', partner: partner.id, via: 'g10' }), RuleError);
  const res = applyCommand(s, { type: 'play', setPlay: { play: 'loop', partner: partner.id, via: 'h10' } });
  const holds = res.events.filter(e => e.type === 'hold' && e.id).map(e => (e as { id: string }).id);
  assert.equal(holds[0], 'h10');
  assert.ok(logs(res.events).some(t => /Loop/.test(t)) || res.events.some(e => e.type === 'banner' && e.text === 'LOOP'));
  void ten;
});

test('Durchbruch zum Try: Läufer zieht im Malfeld Richtung Mitte, bis ein Gegner auf 3 m herankommt', () => {
  const e = new MatchEngine(structuredClone(started(3)));
  const c = e.P('h14');
  for (const p of e.s.players) if (p.team === 'g') { p.x = 60; p.y = 35; }
  c.x = TRY + 1; c.y = 8;
  e.s.flags.bound = null;
  e.act(() => { e.hold(c.id); e.s.carrier = c.id; e.tryScored(c); });
  const ev1 = e.finish();
  const off = (ev: Parameters<typeof logs>[0]) => Number(/(\d+) m neben der Mitte/.exec(logs(ev).find(t => /neben der Mitte/.test(t)) ?? '')?.[1]);
  assert.ok(logs(ev1).some(t => /läuft im Malfeld/.test(t)));
  assert.ok(off(ev1) <= 2, `Ablage ${off(ev1)} m neben der Mitte`);
  // Gegner direkt dahinter: sofort ablegen
  const e2 = new MatchEngine(structuredClone(started(3)));
  const c2 = e2.P('h14'), g = e2.P('g11');
  c2.x = TRY + 1; c2.y = 8; g.x = TRY; g.y = 9;
  e2.s.flags.bound = null;
  e2.act(() => { e2.hold(c2.id); e2.s.carrier = c2.id; e2.tryScored(c2); });
  const ev2 = e2.finish();
  assert.ok(!logs(ev2).some(t => /läuft im Malfeld/.test(t)));
  assert.equal(off(ev2), 27);
});

test('Scrum nach einem Fehler: Grund mit Regel anzeigen und bestätigen (wie beim Penalty)', () => {
  const s0 = structuredClone(started(4)); s0.scrumNotice = true; s0.flags.adv = null; s0.flags.gadv = null;
  const e = new MatchEngine(s0);
  e.act(() => e.scrum(60, 35, 'h', 'Maul gestoppt: Der Weiß-Maul steht und der Ball kommt nicht heraus.'));
  const s = e.finish() && e.s;
  assert.equal(s.flags.notice?.kind, 'scrum');
  assert.equal(s.flags.notice?.feed, 'h');
  assert.match(s.flags.notice!.why, /Law 16/);
  assert.throws(() => applyCommand(s, { type: 'turn', orders: [] }), RuleError);
  const r = applyCommand(s, { type: 'ack' });
  assert.equal(r.state.flags.notice, null);
  assert.ok(r.events.some(ev => ev.type === 'log' && /Gewicht der Packungen/.test(ev.text)));
  // Selbst gewähltes Scrum (statt Penalty) ohne Rückfrage; Begründungen für alle Scrum-Gründe
  for (const why of ['Knock-on: Nr. 12 lässt den Pass fallen.', 'Vorpass von Nr. 10 auf Nr. 12.', 'Einwurf nicht gerade: Hooker wirft schief.', 'Der Kick-off geht direkt ins Aus.', 'Der Drop-out überquert die 22-m-Linie nicht (Law 12).'])
    assert.match(scrumLaw(why, 'g'), /Law \d+/, why);
});

test('Spielzüge brauchen Platz: kein freier Gegner im Umkreis von 5 m', () => {
  const s = tenHasBall(3);
  for (const p of s.players) if (p.team === 'g') { p.x = 100; p.y = 35; }
  assert.ok(hasPlaySpace(s, 'h10'));
  assert.ok(setPlayActions(s, ['h10']).some(a => a.id === 'play_loop'));
  const g = findPlayer(s, 'g12'), c = findPlayer(s, 'h10'); g.x = c.x + 3; g.y = c.y;
  assert.ok(!hasPlaySpace(s, 'h10'));
  assert.ok(!setPlayActions(s, ['h10']).some(a => /^play_(loop|cross|crosskick)$/.test(a.id)));
  const partner = loopPartners(s)[0];
  assert.throws(() => validateSetPlay(s, { play: 'loop', partner: partner.id }), /Kein Platz/);
  // Im Ruck gebundene Gegner zählen nicht
  s.flags.bound = ['g12'];
  assert.ok(hasPlaySpace(s, 'h10'));
});

test('Besondere Fähigkeiten: Boni je Probe, Führungsspieler, Müdigkeit', () => {
  const sit = { trailing: false, clutch: false };
  assert.equal(traitBonus({ traits: ['boxkick'] }, 'box', sit).bonus, 1);
  assert.equal(traitBonus({ traits: ['fighter'] }, 'carry', sit).bonus, 0);
  assert.equal(traitBonus({ traits: ['fighter'] }, 'carry', { ...sit, trailing: true }).bonus, 0.5);
  assert.equal(traitBonus({ traits: ['nervous'] }, 'goal', { ...sit, clutch: true }).bonus, -0.75);
  assert.equal(traitBonus({ traits: ['butter', 'selfish'] }, 'receive', sit).bonus, -0.5);
  assert.deepEqual(traitBonus({ traits: ['power'] }, 'carry', sit).tags, ['+Abrissbirne']);
  assert.ok(fatigueFactor({ traits: ['engine'] }) < 1 && fatigueFactor({ traits: ['unfit'] }) > 1);
  // Beispielkader: Rot hat 2 Führungsspieler (Bonus), Weiß 3 (Reibereien)
  const s = started(2);
  assert.equal(leaderMorale(s.players, 'h'), LEADER_BONUS);
  assert.equal(leaderMorale(s.players, 'g'), -LEADER_BONUS);
  assert.ok(findPlayer(s, 'h9').traits?.includes('boxkick'));
  // Im Würfelfenster stehen Führung und Fähigkeiten
  let tagged = false;
  for (let seed = 1; seed <= 20 && !tagged; seed++) {
    const r = applyCommand(createMatch({ id: 't', seed }), { type: 'kickoff' });
    tagged = r.events.some(e => e.type === 'duel' && /Führung|Zu viele Führungsspieler/.test((e.a.stat ?? '') + (e.b.stat ?? '')));
  }
  assert.ok(tagged);
});

test('Durchbruch des Gasts: Hintermannschaft läuft mit; Ruck ohne Unterstützung geht verloren (Law 14)', () => {
  let followed = 0, n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.s.flags.bound = null; e.s.flags.adv = null; e.s.flags.gadv = null;
    const run = e.P('g11');
    run.x = 70; run.y = 20;
    // Rot steht weit weg: freier Durchbruch
    for (const p of e.team('h')) { p.x = 15; p.y = 60; }
    for (const p of e.team('g')) if (p !== run) { p.x = 85; p.y = 35; }
    e.hold(run.id); e.s.carrier = run.id;
    const before = new Map(e.team('g').map(p => [p.id, p.x]));
    e.act(() => e.aiRun(run, 1, 'Test'));
    e.finish();
    n++;
    const backs = ['g10', 'g12', 'g13', 'g15'].map(id => e.P(id));
    // Gast greift nach −x an: Die Backs rücken mit dem Ball deutlich nach vorn auf
    const moved = 85 - run.x;
    if (moved > 15 && backs.every(b => before.get(b.id)! - b.x >= Math.min(20, moved * 0.4))) followed++; else if (moved <= 15) n--;
  }
  assert.ok(followed >= n - 1, `${followed}/${n}`);
  // Heim-Ballträger allein am Boden: Weiß nimmt den Ball auf
  const s = structuredClone(started(3));
  const e = new MatchEngine(s);
  e.s.flags.bound = null; e.s.flags.adv = null; e.s.flags.gadv = null;
  const c = e.P('h11'); c.x = 60; c.y = 10;
  for (const p of e.team('h')) if (p !== c) { p.x = 30; p.y = 50; }
  const g = e.P('g14'); g.x = 61.5; g.y = 10.5;
  e.hold(c.id); e.s.carrier = c.id;
  const race = e.supportRace(c, g);
  assert.ok(race.lost && race.tA > race.tD);
  e.act(() => e.ruck(c));
  const ev = e.finish();
  assert.ok(logs(ev).some(t => /Kein Rot-Spieler ist rechtzeitig zur Unterstützung da/.test(t)), logs(ev).join(' | '));
  // Mit Unterstützer direkt daneben bildet sich ein Ruck
  const e2 = new MatchEngine(structuredClone(started(3)));
  const c2 = e2.P('h11'); c2.x = 60; c2.y = 10; const sp = e2.P('h13'); sp.x = 58.5; sp.y = 11;
  const g2 = e2.P('g14'); g2.x = 61.5; g2.y = 10.5;
  assert.ok(!e2.supportRace(c2, g2).lost);
});

test('Durchbruch: kein langer Rückpass, der Ballträger läuft weiter oder nimmt den Tackle; die Abwehr hält den Rückraum', () => {
  let passes = 0, long = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = tenAt(seed, 80, 35);
    // Alle Verteidiger außer dem Schlussmann sind überlaufen und stehen hinter dem Ball
    for (const p of s.players) if (p.team === 'g' && p.n !== 15) { p.x = 70 - (p.n % 4); p.y = 8 + p.n * 3.5; }
    for (const p of s.players) if (p.team === 'h' && p.n !== 10) { p.x = 68 + (p.n % 5); p.y = 10 + p.n * 3; }
    findPlayer(s, 'h12').x = 79; findPlayer(s, 'h12').y = 40;
    const c = findPlayer(s, 'h10');
    const cmd = autoStep(s, new Rng(seed));
    if (cmd.type !== 'turn') continue;
    const o = cmd.orders.find(x => x.player === 'h10');
    if (o?.type === 'pass') { passes++; if (c.x - findPlayer(s, o.to).x > 3) long++; }
  }
  assert.equal(long, 0, 'kein Rückpass über mehr als 3 m nach einem Durchbruch');
  assert.ok(passes < 20, `meist weiterlaufen: ${passes}/30 Pässe`);
  // Rückraum: Bei einer normalen Phase rückt der Schlussmann nicht in die Linie auf
  let deep = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = tenAt(seed, 50, 35);
    const fb = findPlayer(s, 'g15');
    const res = applyCommand(s, { type: 'turn', orders: [{ player: 'h10', type: 'run', x: 54, y: 35 }] });
    const mv = res.events.find(e => e.type === 'anim' && e.moves.some(m => m.id === 'g15'));
    const to = mv && mv.type === 'anim' ? mv.moves.find(m => m.id === 'g15')! : fb;
    if (to.x - 54 >= 14) deep++;
  }
  assert.ok(deep >= 8, `Schlussmann bleibt tief: ${deep}/10`);
});

test('Scrum: Die einwerfende Mannschaft gewinnt den Großteil ihrer Scrums (Timing, gerader Einwurf, Law 19)', () => {
  for (const feed of ['h', 'g'] as const) {
    let own = 0, n = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const e = new MatchEngine(createMatch({ id: 't', seed }));
      // Gleich starke Packungen
      for (const p of e.s.players) if (p.n <= 8) { const q = findPlayer(e.s, (p.team === 'h' ? 'g' : 'h') + p.n); if (p.team === 'g') { p.str = q.str; p.wt = q.wt; p.traits = q.traits; } }
      e.act(() => e.scrumGo(60, 35, feed));
      const d = e.finish().find(x => x.type === 'duel' && x.title === 'Scrum');
      if (!d || d.type !== 'duel') continue;
      n++;
      if (d.win === (feed === 'h')) own++;
    }
    assert.ok(own / n >= 0.8 && own / n <= 0.98, `${feed}: ${own}/${n}`);
  }
});

test('Kick-Minispiel: Pfeil schwenkt je nach Kicktechnik langsamer, Wind versetzt, Conversion wartet auf den Kick', () => {
  const k = { ...findPlayer(started(1), 'h10') };
  const slow = kickAim({ ...k, rt: { ...k.rt!, tec: 90 } }, { x: 85, y: 35 }, { a: 0, s: 2 });
  const fast = kickAim({ ...k, rt: { ...k.rt!, tec: 20 } }, { x: 85, y: 35 }, { a: 0, s: 2 });
  assert.ok(slow.sweepMs > fast.sweepMs + 500, `${slow.sweepMs}/${fast.sweepMs}`);
  assert.equal(aimAt(0, 1000), -1); assert.equal(aimAt(500, 1000), 0); assert.equal(aimAt(1000, 1000), 1); assert.equal(aimAt(1500, 1000), 0);
  // Seitenwind nach rechts (y+) versetzt den Ball: mittig gezielt geht er rechts vorbei, links vorgehalten sitzt er
  const side = kickAim(k, { x: 70, y: 35 }, { a: Math.PI / 2, s: 30 });
  assert.ok(side.drift > POST_HALF, `${side.drift}`);
  assert.equal(kickResult(side, 0).ok, false);
  assert.equal(kickResult(side, -side.drift / side.spread).ok, true);
  // Conversion: wartet mit kickGame auf den Befehl, mittig getroffen sitzt sie bei Windstille
  const e = new MatchEngine(structuredClone(started(3)));
  e.s.kickGame = true; e.s.wind = { a: 0, s: 0 };
  const h = e.s.score.h;
  e.act(() => e.tryScored(findPlayer(e.s, 'h11'), false));
  e.finish();
  assert.ok(e.s.flags.conv, 'wartet auf die Conversion');
  assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
  const ok = applyCommand(e.s, { type: 'conv', aim: 0 });
  assert.equal(ok.state.score.h, h + 7);
  assert.ok(!ok.state.flags.conv);
  const miss = applyCommand(e.s, { type: 'conv', aim: 1 });
  assert.equal(miss.state.score.h, h + 5);
  // Ohne Minispiel (Autopilot) wird gewürfelt
  assert.ok(applyCommand(e.s, { type: 'conv' }).state.score.h >= h + 5);
});

test('Mallinie ist die Abseitslinie: Die Abwehr weicht an der eigenen Mallinie nie ins Malfeld zurück', () => {
  for (const bx of [104, 107, 109]) {
    const e = new MatchEngine(structuredClone(started(4)));
    e.act(() => e.reform(bx, 30, ['h4', 'h5', 'g4']));
    e.finish();
    const deep = e.s.players.filter(p => p.team === 'g' && !p.off && p.x > TRY + 0.01);
    assert.deepEqual(deep.map(p => `${p.n}@${p.x.toFixed(1)}`), [], `Ruck bei ${bx}`);
  }
  // Heim verteidigt die eigene Mallinie genauso
  const f = aiRuckFormation(13, 40, ['h4']);
  assert.ok(Object.entries(f).filter(([id]) => id[0] === 'h').every(([, v]) => v.x >= OWN_TRY), JSON.stringify(f));
});

test('Positionstausch auf dem Feld: zwei eigene Spieler tauschen Platz, Werte und Note, ohne Wechsel zu verbrauchen', () => {
  const s = started(5);
  const a0 = { ...findPlayer(s, 'h10') }, b0 = { ...findPlayer(s, 'h15') };
  s.stats = { ...(s.stats ?? {}), players: { ...(s.stats?.players ?? {}), h10: { tries: 1 } as never } } as never;
  const r = applyCommand(s, { type: 'swap', a: 'h10', b: 'h15' }).state;
  const e = new MatchEngine(structuredClone(r));
  e.act(() => e.applySubs());
  const a = findPlayer(e.s, 'h10'), b = findPlayer(e.s, 'h15');
  assert.equal(a.name, b0.name); assert.equal(b.name, a0.name);
  assert.equal(a.kck, b0.kck); assert.equal(a.n, 10); assert.equal(b.pos, b0.pos);
  assert.equal((e.s.stats?.players?.h15 as { tries?: number })?.tries, 1);
  assert.equal((e.s.subs ?? []).length, 0);
  assert.throws(() => applyCommand(s, { type: 'swap', a: 'h10', b: 'g10' }), RuleError);
});

test('Kabine zur Halbzeit: Spiel wartet auf die Ansprache, passende Ansprache gibt Moral, unpassende kostet', () => {
  assert.equal(talkEffect('praise', { score: { h: 20, g: 3 } }).step, 1);
  assert.equal(talkEffect('angry', { score: { h: 20, g: 3 } }).step, -1);
  assert.equal(talkEffect('fire', { score: { h: 3, g: 20 } }).step, 1);
  assert.equal(talkEffect('calm', { score: { h: 3, g: 20 } }).step, -1);
  assert.equal(talkEffect('praise', { score: { h: 10, g: 10 } }).step, 0);
  const e = new MatchEngine(structuredClone(started(6)));
  e.s.locker = true; e.s.score = { h: 3, g: 20 };
  e.s.clock!.ms = (e.s.clock!.minutes * 60_000) / 2 + 1;
  e.act(() => e.deadBallClock());
  e.finish();
  assert.ok(e.s.flags.halftime);
  assert.throws(() => applyCommand(e.s, { type: 'turn', orders: [] }), RuleError);
  const ok = applyCommand(e.s, { type: 'halftime', talk: 'fire' }).state;
  assert.ok(!ok.flags.halftime);
  assert.equal(ok.talk?.h, 0.5);
  assert.equal(applyCommand(e.s, { type: 'halftime', talk: 'calm' }).state.talk?.h, -0.5);
  assert.equal(applyCommand(e.s, { type: 'halftime' }).state.talk, undefined);
});

test('Rückennummer: Der Einwechselspieler behält seine Nummer auf dem Platz (die 19 für die 5)', () => {
  const s = createMatch({ id: 't', seed: 3, teams: { h: lineupToTeam(SAMPLE_SQUADS.h), g: lineupToTeam(SAMPLE_SQUADS.g) } });
  const b = s.bench!.h.find(x => x.n === 19) ?? s.bench!.h[0];
  const e = new MatchEngine(structuredClone(s));
  e.s.pendingSubs = [{ slot: 'h5', bench: b.id }];
  e.act(() => e.applySubs());
  const l = logs(e.finish());
  const p = findPlayer(e.s, 'h5');
  assert.equal(p.n, 5);
  assert.equal(p.shirt, b.n);
  assert.ok(l.some(t => t.includes(`Nr. ${b.n} ${b.name} kommt für Nr. 5`)), l.join(' / '));
  // Ausgewechselter behält auf der Bankliste seine Nummer
  assert.equal(e.s.bench!.h.find(x => x.out)?.shirt, 5);
});

test('Blitz lesen: Blitzt Heim oft, kickt der Gegner öfter in den Raum hinter der Linie und schickt Jäger', () => {
  let read = 0, n = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const e = new MatchEngine(structuredClone(started(seed)));
    e.s.tactics = { kickoff: 'even', blitz: 'space' };
    e.act(() => e.aiPhase({ x: 70, y: 35 }, 0));
    e.finish();
    if (e.s.flags.ruckDef?.kind !== 'ruck') continue;
    n++;
    e.s.blitzSeen = 8;
    const res = applyCommand(e.s, { type: 'commit', n: 0, blitz: 'space' });
    if (logs(res.events).some(t => /viele Blitzen erkannt/.test(t))) read++;
  }
  assert.ok(n > 5 && read > 0 && read < n, `${read}/${n}`);
});
