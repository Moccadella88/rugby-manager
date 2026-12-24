import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSplit, createClub, createFinances, daySessions, scheduleOf, sessionContent, sessionLabel, setSplitUnit, splitBonus, startGame, trainDay } from '../src/index.ts';

test('Getrenntes Training: Sturm und Hintermannschaft mit eigenem Schwerpunkt, Spezialtrainer geben Bonus', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  const c0 = createClub(squad, 6);
  const fin = createFinances(c0.squad, Object.fromEntries(Object.entries(c0.dev).map(([id, d]) => [id, d.age])), season);
  const st = fin.staff!;
  const mk = (roles: string[]) => ({ ...c0, fin: { ...fin, staff: { ...st, members: roles.map((role, i) => ({ id: 'x' + i, name: 'T' + i, role: role as never, skill: 80, salary: 10, until: 2030 })) } } });
  const day = scheduleOf(c0).findIndex(r => r.some(Boolean)), slot = scheduleOf(c0)[day].findIndex(Boolean);
  const idx = daySessions(c0, day)[0].index;
  const fwd = c0.squad.players.find(p => p.natural <= 8)!, back = c0.squad.players.find(p => p.natural >= 9)!;
  // Ohne Co-Trainer: kein getrenntes Training
  const only = setSplitUnit(mk(['head']), day, slot, 'fwd', 'set');
  assert.equal(canSplit(only), false);
  assert.notEqual((sessionContent(only, idx, fwd.id) as { split?: string }).split, 'fwd');
  // Chef- und Co-Trainer: Sturm Gedränge/Gasse, Hintermannschaft Kicken
  let c = setSplitUnit(setSplitUnit(mk(['head', 'assistant']), day, slot, 'fwd', 'set'), day, slot, 'backs', 'kick');
  assert.ok(canSplit(c));
  assert.deepEqual(sessionContent(c, idx, fwd.id), { kind: 'team', unit: 'set', split: 'fwd' });
  assert.deepEqual(sessionContent(c, idx, back.id), { kind: 'team', unit: 'kick', split: 'backs' });
  assert.match(sessionLabel(c, idx), /^S: .* · H: /);
  assert.equal(splitBonus(c, 'fwd'), 1);
  const withCoach = { ...c, fin: { ...c.fin!, staff: { ...c.fin!.staff!, members: [...c.fin!.staff!.members, { id: 'f', name: 'F', role: 'forwards' as never, skill: 80, salary: 10, until: 2030 }] } } };
  assert.ok(splitBonus(withCoach, 'fwd') > 1.1);
  assert.equal(splitBonus(withCoach, 'backs'), 1);
  // Der Bonus wirkt im Training: Der Stürmer legt mit Sturmtrainer mehr zu
  const gain = (x: typeof c) => { const t = trainDay(x, day); return Object.values(t.rt[fwd.id]).reduce((a, v) => a + v, 0) - Object.values(x.rt[fwd.id]).reduce((a, v) => a + v, 0); };
  assert.ok(gain(withCoach) > gain(c), `${gain(withCoach)} > ${gain(c)}`);
  c = setSplitUnit(c, day, slot, 'fwd', null);
  assert.equal(sessionContent(c, idx, fwd.id).kind === 'team' && (sessionContent(c, idx, fwd.id) as { split?: string }).split, undefined);
});
