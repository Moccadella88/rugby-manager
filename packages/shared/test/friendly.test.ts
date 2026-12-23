import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addPlan, advanceDay, cancelPlan, createClub, dueFixture, friendlyOpponents, recordUserResult, startGame, table, formOf, addDays, type Season } from '../src/index.ts';

const run = (s0: Season, c0: ReturnType<typeof createClub>, until: string) => {
  let s = s0, c = c0;
  const events: string[] = [];
  while (s.date < until) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, f.home === s.user ? { h: 20, a: 10, th: 2, ta: 1 } : { h: 10, a: 20, th: 1, ta: 2 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club; events.push(...d.events.map(e => e.title));
  }
  return { s, c, events };
};

test('Freundschaftsspiel: eigener Termin im Spielplan, zählt nicht für Tabelle und Form, Absage entfernt es', () => {
  const g = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 4);
  const c = createClub(g.squad, 4);
  const opp = friendlyOpponents(g.season).find(o => o.tier === 2)!;
  const s1 = addPlan(g.season, 'match', 'friendly_home', '2026-08-15', 1, { opp: opp.id });
  const fx = s1.fixtures.find(f => f.friendly)!;
  assert.equal(fx.home, 'de1-03'); assert.equal(fx.away, opp.id); assert.equal(fx.date, '2026-08-15');
  assert.throws(() => addPlan(g.season, 'match', 'friendly_home', '2026-08-15'), /Gegner/);
  const r = run(s1, c, '2026-08-17');
  assert.ok(r.s.fixtures.find(f => f.friendly)!.result);
  assert.ok(table(r.s).every(x => x.played === 0));
  assert.equal(formOf(r.s, 'de1-03').length, 0);
  const s2 = addPlan(g.season, 'match', 'friendly_away', '2026-08-22', 1, { opp: opp.id });
  const id = s2.plans!.at(-1)!.id;
  assert.ok(!cancelPlan(s2, c, id).season.fixtures.some(f => f.friendly));
});

test('7er-Turniere nur im Sommer, Spaßturnier: weniger Frische, mehr Moral und Teamgeist', () => {
  const g = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-05' }, 8);
  const c = createClub(g.squad, 8);
  assert.throws(() => addPlan(g.season, 'match', 'sevens_cup', '2026-10-10'), /Sommer/);
  const s1 = addPlan(g.season, 'match', 'sevens_cup', '2026-08-08');
  assert.equal(s1.plans![0].title, 'Deutsche 7er-Meisterschaft');
  const s2 = addPlan(s1, 'match', 'sevens_fun', '2026-08-22', 1, { squad: 'fringe' });
  const r = run(s2, c, '2026-08-25');
  assert.ok(r.events.some(e => e.startsWith('Deutsche 7er-Meisterschaft:')), r.events.join(' | '));
  assert.ok(r.events.some(e => e.startsWith('Spaß-7er-Turnier:')));
  assert.ok(r.s.mods.some(m => m.label === 'Spaß-7er-Turnier' && m.morale >= 7) || r.s.date > addDays('2026-08-23', 13));
  assert.ok((r.c.spirit ?? 50) > 50);
});
