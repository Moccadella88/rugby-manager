import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterMatch, clubMatchData, createClub, startGame, withXp, xpLevel, xpStart, XP_LEVELS } from '../src/index.ts';

test('Erfahrung: Stufen nach Minuten, Bonus auf alle Werte außer Tempo und Kraft, wächst mit Einsatzzeit', () => {
  assert.equal(xpLevel(0).label, 'Neuling');
  assert.equal(xpLevel(1600).bonus, 1);
  assert.equal(xpLevel(12000).label, 'Veteran');
  assert.equal(xpLevel(99999).next, null);
  assert.ok(XP_LEVELS.every((l, i) => i === 0 || l.min > XP_LEVELS[i - 1].min));
  const r = { spd: 70, str: 70, tck: 70, pas: 70, kck: 70, sst: 70, bsi: 70, fng: 70, tec: 70, dis: 70, vis: 70, cre: 70 } as never;
  const b = withXp(r, 8000) as Record<string, number>;
  assert.equal(b.spd, 70); assert.equal(b.str, 70); assert.equal(b.tck, 73); assert.equal(b.vis, 73);
  assert.equal(xpStart(19, 'x'), 0);
  assert.ok(xpStart(32, 'x') > xpStart(24, 'x'));
  const { squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 2);
  const c = createClub(squad, 2);
  const id = c.squad.players[0].id, x0 = c.dev[id].xp!;
  assert.equal(typeof x0, 'number');
  const after = afterMatch(c, { [id]: 80 });
  assert.equal(after.dev[id].xp, x0 + 80);
  // Im Spiel zählt der Bonus mit
  const lv = xpLevel(x0).bonus;
  assert.equal(clubMatchData(c).rt[id].tck, Math.min(100, c.rt[id].tck + lv));
  // Aufstieg in eine neue Stufe steht im Bericht
  const young = c.squad.players.find(p => xpLevel(c.dev[p.id].xp!).level === 0)!;
  const cy = { ...c, dev: { ...c.dev, [young.id]: { ...c.dev[young.id], xp: 1590 } } };
  assert.ok(afterMatch(cy, { [young.id]: 40 }).report!.team.some(t => t.includes(young.name) && t.includes('Etabliert')));
});
