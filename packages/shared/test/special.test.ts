import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClub, startGame, setSpecial, specialOptions, specialWeek, stopSpecial, SPECIAL_COST, TRAITS } from '../src/index.ts';

test('Sondertraining: Spezialität entwickeln, Schwäche abtrainieren, Kosten und Frische', () => {
  const g = startGame({ mode: 'takeover', country: 'fr', tier: 1, team: 'rhe' }, 5);
  let c = createClub(g.squad, 5);
  c = { ...c, fin: { balance: 1000, ledger: [] } as never };
  const p = c.squad.players.find(x => specialOptions(c, x.id).develop.length > 0)!;
  const opt = specialOptions(c, p.id);
  assert.ok(opt.develop.every(t => !TRAITS[t].weak));
  assert.ok(!opt.develop.includes('leader'));
  c = setSpecial(c, p.id, { kind: 'trait', trait: opt.develop[0] }, 3, g.season.date);
  const fresh0 = c.dev[p.id].fresh;
  const w1 = specialWeek(c, g.season);
  assert.ok(w1.club.special![p.id].progress > 5);
  assert.ok(w1.club.dev[p.id].fresh < fresh0 || fresh0 === 0);
  assert.equal((w1.club.fin as { balance: number }).balance, 1000 - 3 * SPECIAL_COST);
  // Bis zum Ziel: die Stärke kommt dazu, das Sondertraining endet mit einer Meldung
  let cc = w1.club, done = false;
  for (let i = 0; i < 30 && !done; i++) { cc.dev[p.id].injury = null; const w = specialWeek(cc, g.season); cc = w.club; done = w.events.some(e => e.title.startsWith('Sondertraining geschafft')); }
  assert.ok(done);
  assert.ok(cc.squad.players.find(x => x.id === p.id)!.traits!.includes(opt.develop[0]));
  assert.equal(cc.special?.[p.id], undefined);
  // Ungültige Ziele
  assert.throws(() => setSpecial(c, p.id, { kind: 'fix', trait: 'diva' }, 1, g.season.date));
  assert.equal(stopSpecial(c, p.id).special?.[p.id], undefined);
});

test('Sondertraining: einzelner Wert steigt', () => {
  const g = startGame({ mode: 'takeover', country: 'fr', tier: 1, team: 'rhe' }, 6);
  let c = createClub(g.squad, 6);
  const p = c.squad.players[9], k = specialOptions(c, p.id).values.find(x => x !== 'cond')!;
  const before = c.rt[p.id][k as 'tck'];
  c = setSpecial(c, p.id, { kind: 'value', key: k }, 2, g.season.date);
  const w = specialWeek(c, g.season);
  assert.ok(w.club.rt[p.id][k as 'tck'] > before);
});
