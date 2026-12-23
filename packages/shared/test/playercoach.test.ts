import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlayerCoach, createClub, createManager, overall, pcTarget, startGame, takeJob, careerOffers, type Club } from '../src/index.ts';

const ovr = (c: Club, id: string) => { const p = c.squad.players.find(x => x.id === id)!; return overall({ ...p, rt: c.rt[id] }); };

test('Spielertrainer: Top 10 %, nicht besser als der Beste, einer der Ältesten, ersetzt den Schwächsten', () => {
  for (const [pos, alt] of [[10, 12], [7, 6], [1, 3], [15, 14]] as const) {
    const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 7);
    const base = createClub(squad, 7);
    const weakest = [...base.squad.players].sort((a, b) => ovr(base, a.id) - ovr(base, b.id))[0];
    const { p90, best } = pcTarget(base);
    const m = createManager({ name: 'Chris Coach', nat: 'de', age: 34, bg: 'player', extra: {}, pc: { pos, alt } }, season.date);
    const c = addPlayerCoach({ ...base, mgr: m });
    const pc = c.squad.players.find(p => p.pc)!;
    assert.ok(pc, 'Spielertrainer im Kader');
    assert.equal(c.squad.players.length, base.squad.players.length);
    assert.ok(!c.squad.players.some(p => p.id === weakest.id), 'schwächster Spieler ersetzt');
    assert.equal(pc.natural, pos); assert.deepEqual(pc.alt, [alt]); assert.equal(pc.name, 'Chris Coach');
    const v = ovr(c, pc.id);
    assert.ok(v >= p90 && v < best, `Stärke ${v} zwischen ${p90} und ${best}`);
    const ages = c.squad.players.map(p => c.dev[p.id].age).sort((a, b) => b - a);
    assert.ok(c.dev[pc.id].age >= Math.min(ages[2], 38) && c.dev[pc.id].age >= 30, `Alter ${c.dev[pc.id].age}`);
    assert.equal(c.mgr!.age, c.dev[pc.id].age);
    assert.equal(c.mgr!.skills.leadership, m.skills.leadership, 'Managerkompetenzen bleiben');
  }
});

test('Spielertrainer: ohne Auswahl unverändert, Fehler bei gleicher Position, in der Karriere beim neuen Verein dabei', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 3);
  const base = createClub(squad, 3);
  const m0 = createManager({ name: 'Ohne Rolle', nat: 'de', age: 40, bg: 'teacher', extra: {} }, season.date);
  assert.equal(addPlayerCoach({ ...base, mgr: m0 }).squad.players.some(p => p.pc), false);
  assert.throws(() => createManager({ name: 'Doppelt', nat: 'de', age: 34, bg: 'player', extra: {}, pc: { pos: 9, alt: 9 } }, season.date), /Nebenposition/);
  const m = createManager({ name: 'Karriere Coach', nat: 'de', age: 34, bg: 'player', extra: {}, pc: { pos: 9, alt: 10 } }, '2026-07-20');
  const o = careerOffers(m, '2026-07-20', 5)[0];
  const r = takeJob(m, o, null, 5);
  const pc = r.club.squad.players.find(p => p.pc);
  assert.ok(pc && pc.natural === 9 && r.club.mgr?.pc?.id === pc.id);
});
