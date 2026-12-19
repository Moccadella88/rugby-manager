import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MatchEngine, RuleError, findPlayer, forwardPassRisk, lineoutFormation, lineoutPlayers, SAMPLE_SQUADS, lineupToTeam, Rng, applyCommand, autoStep, commentate, createMatch, emptyPStats, matchRating, posGroup, ratingFactors, type MatchState, type TickerLine } from '../src/index.ts';

test('Bewertung: ohne Aktion 6,0, Grenzen 1 bis 10, positionsabhängige Gewichte', () => {
  assert.equal(matchRating(undefined, 7), 6);
  assert.equal(matchRating(emptyPStats(), 7), 6);
  const tk = { ...emptyPStats(), tackles: 8 };
  // Ein Tackle zählt für den Flanker mehr als für den Außen
  assert.ok(matchRating(tk, 7) > matchRating(tk, 11));
  // Ein Fehlkick schadet, ein präziser Kick zählt für den Verbinder mehr als für den Pfeiler
  const k = { ...emptyPStats(), kicks: 6, kicksGood: 6 };
  assert.ok(matchRating(k, 10) > matchRating(k, 1));
  // Gewonnene Scrums zählen für die erste Reihe, nicht für die Backs
  const sc = { ...emptyPStats(), scrumsWon: 6 };
  assert.ok(matchRating(sc, 3) > 6 && matchRating(sc, 13) === 6);
  // Fehler und Karten drücken die Note
  assert.ok(matchRating({ ...emptyPStats(), errors: 3, yellow: 1 }, 12) < 5);
  // Extreme bleiben in den Grenzen
  assert.equal(matchRating({ ...emptyPStats(), tries: 30 }, 14), 10);
  assert.equal(matchRating({ ...emptyPStats(), red: 5, errors: 20 }, 14), 1);
  assert.deepEqual(['front', 'lock', 'back', 'nine', 'ten', 'centre', 'three'], [1, 4, 7, 9, 10, 13, 15].map(posGroup));
  // Begründung: Beiträge nach Größe sortiert
  const f = ratingFactors({ ...emptyPStats(), tackles: 10, missed: 1 }, 6);
  assert.equal(f[0].key, 'tackles');
  assert.ok(f.some(x => x.key === 'missed' && x.pts < 0));
});

const play = (seed: number, minutes = 20): { s: MatchState; lines: TickerLine[] } => {
  let s = createMatch({ id: 't', seed, minutes });
  const r = new Rng(seed * 3), lines: TickerLine[] = [];
  for (let n = 0; n < 3000 && !s.clock?.over; n++) {
    const res = applyCommand(s, autoStep(s, r));
    lines.push(...commentate(res.events, s, res.state, 0, 'text'));
    s = res.state;
  }
  return { s, lines };
};

test('Spielerstatistik: Zähler passen zu den Teamwerten, Try-Punkte beim Ableger', () => {
  const { s } = play(5);
  const ps = s.stats!.players!;
  const ids = (t: 'h' | 'g') => [...s.players.filter(p => p.team === t).map(p => p.id), ...(s.bench?.[t] ?? []).filter(b => b.out).map(b => b.id)];
  for (const t of ['h', 'g'] as const) {
    const sum = (k: 'tries' | 'tackles' | 'carries') => ids(t).reduce((a, id) => a + (ps[id]?.[k] ?? 0), 0);
    assert.equal(sum('tries'), s.stats![t].tries);
    assert.equal(sum('tackles'), s.stats![t].tackles);
    assert.equal(sum('carries'), s.stats![t].carries);
  }
  const pts = Object.values(ps).reduce((a, p) => a + p.points, 0);
  assert.equal(pts, s.score.h + s.score.g);
});

test('Wechsel: Der Ausgewechselte behält seine Zahlen, der Neue startet bei null', () => {
  let s = createMatch({ id: 't', seed: 8, minutes: 40, teams: { h: lineupToTeam(SAMPLE_SQUADS.h), g: lineupToTeam(SAMPLE_SQUADS.g) } });
  const r = new Rng(4);
  for (let n = 0; n < 60; n++) s = applyCommand(s, autoStep(s, r)).state;
  const before = structuredClone(s.stats!.players!.h7 ?? null);
  const bench = s.bench!.h.find(b => !b.used && !b.out)!;
  s = applyCommand(s, { type: 'sub', slot: 'h7', bench: bench.id }).state;
  for (let n = 0; n < 200 && !s.subs?.length; n++) s = applyCommand(s, autoStep(s, r)).state;
  assert.ok(s.subs?.length);
  const out = s.bench!.h.find(b => b.out)!;
  if (before) assert.ok((s.stats!.players![out.id]?.tackles ?? 0) >= before.tackles);
  assert.equal(s.players.find(p => p.id === 'h7')!.name, bench.name);
});

test('Liveticker-Textmodus: Spielzüge mit Namen und Leistungskommentare mit Note', () => {
  const { s, lines } = play(3, 30);
  const names = s.players.map(p => p.name);
  const plays = lines.filter(l => l.kind === 'play');
  assert.ok(plays.length > 30);
  assert.ok(plays.filter(l => names.some(n => l.text.includes(n))).length / plays.length > 0.9);
  assert.ok(lines.some(l => l.kind === 'form' && /Note \d+,\d/.test(l.text)));
  assert.ok(lines.some(l => l.kind === 'form' && /Spieler des Spiels/.test(l.text)));
});

test('Kurze Gasse (4 + Einwerfer): Pod um die 10, Backs tief für den Pass in den Lauf, alle 10 m hinter der Gasse (Law 18)', () => {
  const s = createMatch({ id: 't', seed: 2 });
  const x = 60, f = lineoutFormation(x, -1, 'h', s.players, 4);
  const ten = f.h10;
  for (const n of [6, 7, 8]) assert.ok(Math.hypot(f['h' + n].x - ten.x, f['h' + n].y - ten.y) <= 6, `Nr. ${n} im Pod`);
  const inLine = new Set(lineoutPlayers(s.players, 'h', 4));
  for (const p of s.players.filter(q => q.team === 'h' && !inLine.has(q.id) && q.n !== 2 && q.n !== 9)) assert.ok(x - f[p.id].x >= 10, `Nr. ${p.n} 10 m hinter der Gasse`);
  for (const n of [12, 13, 11, 14]) {
    const b = f['h' + n];
    assert.ok(ten.x - b.x >= 6, `Nr. ${n} tief`);
    // Anlauf 5 m nach vorn: Der Pass in den Lauf wird noch hinter der 10 gefangen, kein Vorpass-Risiko
    assert.equal(forwardPassRisk(ten, { x: b.x + 5, y: b.y }, 'h', true), 0);
  }
  // Der Gegner stellt sich wie gewohnt auf, ebenso die 7er-Gasse
  assert.notDeepEqual(lineoutFormation(x, -1, 'g', s.players, 4).h10, ten);
});

const qtState = (seed: number, near = true): MatchState => {
  const m = createMatch({ id: 't', seed }); delete m.crowd;
  const s0 = applyCommand(m, { type: 'kickoff' }).state; s0.flags.restart = null; s0.flags.shortKo = null;
  const e = new MatchEngine(structuredClone(s0));
  e.s.flags.adv = null; e.s.flags.gadv = null;
  for (const p of e.s.players) if (p.team === 'h') { p.x = near && p.n === 14 ? 61 : 20; p.y = near && p.n === 14 ? 3 : 35; }
  e.act(() => e.lineout(60, 0, 'h', 'Test', true));
  e.finish();
  return e.s;
};

test('Schneller Einwurf (Law 18): Wahl für Rot, Wurf mindestens 5 m ins Feld und nicht nach vorn, misslungen wirft der Gegner ein', () => {
  const s = qtState(1);
  assert.ok(s.flags.quickThrow && !s.flags.lineoutSet);
  assert.equal(s.flags.quickThrow.thrower, 'h14');
  assert.throws(() => applyCommand(s, { type: 'turn', orders: [] }), RuleError);
  // Niemand in der Nähe: kein schneller Einwurf, gleich die Lineout
  assert.ok(!qtState(1, false).flags.quickThrow && qtState(1, false).flags.lineoutSet);
  // Lineout bilden
  assert.ok(applyCommand(s, { type: 'quickthrow', go: false }).state.flags.lineoutSet?.thr === 'h');
  let ok = 0, fail = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = applyCommand(qtState(seed), { type: 'quickthrow', go: true }).state;
    const c = findPlayer(r, r.carrier);
    if (r.flags.lineoutSet?.thr === 'g') { fail++; continue; }
    assert.equal(c.team, 'h'); assert.equal(r.ball.held, c.id);
    assert.ok(c.y >= 5 && c.x <= 60, `Fang bei ${c.x}/${c.y}`);
    assert.equal(r.flags.phaseNo, 1);
    ok++;
  }
  assert.ok(ok > 25 && fail > 0, `${ok}/${fail}`);
});

test('Phasenzähler: beginnt nach jeder Standardsituation bei 1, jeder Ruck zählt weiter', () => {
  let s = createMatch({ id: 't', seed: 4, minutes: 20 });
  const r = new Rng(2);
  let resets = 0, max = 0;
  for (let n = 0; n < 400 && !s.clock?.over; n++) {
    const res = applyCommand(s, autoStep(s, r));
    if (res.events.some(e => e.type === 'banner' && /^(SCRUM|LINEOUT)$/.test(e.text))) { resets++; assert.ok((res.state.flags.phaseNo ?? 1) <= 1 + res.events.filter(e => e.type === 'log' && /Ruck/.test(e.text)).length); }
    max = Math.max(max, res.state.flags.phaseNo ?? 1);
    s = res.state;
  }
  assert.ok(resets > 3 && max > 2 && max < s.phase, `${resets} ${max} ${s.phase}`);
});
