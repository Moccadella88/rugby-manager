import test from 'node:test';
import assert from 'node:assert/strict';
import { estimate, RANGE, createSeason, createClub, SAMPLE_SQUADS, createFinances, scoutWeek, setScoutTask, playerEstimate, teamKnowledge, opponentSquad, playStyle, hireStaff, staffCandidates, type Club } from '../src/index.ts';

test('Schätzung: Spanne 15, echter Wert liegt darin, Wissen verkleinert sie', () => {
  for (let v = 1; v <= 100; v += 7) for (const k of [0, 0.3, 0.7, 1]) {
    const e = estimate(v, k, `x${v}`);
    assert.ok(e.lo <= v && v <= e.hi && e.lo >= 1 && e.hi <= 100);
    assert.equal(e.hi - e.lo, Math.round(RANGE * (1 - k)));
  }
  assert.ok(estimate(50, 1, 'a').exact);
});

test('Scout: Mannschaft beobachten, Spieler im Fokus', () => {
  const s = createSeason(3);
  const base = createClub(SAMPLE_SQUADS.h, 1);
  const fin0 = createFinances(base.squad, Object.fromEntries(Object.entries(base.dev).map(([id, d]) => [id, d.age])), s);
  assert.throws(() => setScoutTask({ ...base, fin: fin0 }, s, { kind: 'team', team: 'x' }), /keinen Scout/);
  const cand = staffCandidates({ ...fin0, balance: 1e6 }, s, 'scout')[0];
  const fin = hireStaff({ ...fin0, balance: 1e6 }, s, cand, 2).fin;
  const opp = s.fixtures.map(f => f.home).find(t => t !== s.user)!;
  let c: Club = setScoutTask({ ...base, fin }, s, { kind: 'team', team: opp });
  const p = opponentSquad(opp).players[0];
  const before = playerEstimate(c, s, opp, p).overall;
  c = scoutWeek(c, s).club;
  assert.ok(teamKnowledge(c, s, opp) > 0.2);
  const mid = playerEstimate(c, s, opp, p).overall;
  assert.ok(mid.hi - mid.lo < before.hi - before.lo);
  c = setScoutTask(c, s, { kind: 'player', team: opp, name: p.name });
  for (let i = 0; i < 4; i++) c = scoutWeek(c, s).club;
  assert.ok(playerEstimate(c, s, opp, p).overall.exact);
  assert.equal(c.scout!.task, null, 'Auftrag erledigt');
  assert.ok(playStyle(opp).length >= 4);
});
