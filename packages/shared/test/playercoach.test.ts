import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlayerCoach, createClub, createManager, createFinances, overall, pcHead, pcHeadSkill, pcTarget, startGame, staffEffects, takeJob, careerOffers, hireStaff, fireStaff, staffCandidates, RuleError, type Club } from '../src/index.ts';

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

test('Spielertrainer ist automatisch Cheftrainer: ohne Gehalt, nicht entlassbar, Stelle nicht neu besetzbar', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 5);
  const base = createClub(squad, 5);
  const fin0 = createFinances(base.squad, {}, season);
  const oldHead = fin0.staff!.members.find(m => m.role === 'head')!;
  const m = createManager({ name: 'Chris Coach', nat: 'de', age: 34, bg: 'teacher', extra: {}, pc: { pos: 10, alt: 12 } }, season.date);
  const c = addPlayerCoach({ ...base, mgr: m, fin: fin0 });
  const heads = c.fin!.staff!.members.filter(x => x.role === 'head');
  assert.equal(heads.length, 1);
  assert.equal(heads[0].name, 'Chris Coach'); assert.ok(heads[0].pc); assert.equal(heads[0].salary, 0);
  assert.equal(heads[0].skill, pcHeadSkill(m));
  assert.ok(!c.fin!.staff!.members.some(x => x.id === oldHead.id), 'bisheriger Cheftrainer geht');
  // Unverändert: dasselbe Objekt (kein Neuzeichnen in einer Schleife)
  assert.equal(pcHead(c.fin!, c.mgr), c.fin);
  // Auch wenn die Finanzen erst später angelegt werden
  const late = pcHead(createFinances(c.squad, {}, season), c.mgr);
  assert.equal(late.staff!.members.find(x => x.role === 'head')!.name, 'Chris Coach');
  assert.throws(() => fireStaff(c.fin!, season, heads[0].id), RuleError);
  assert.throws(() => hireStaff(c.fin!, season, staffCandidates(c.fin!, season, 'head')[0], 2), RuleError);
  assert.ok(staffEffects(c.fin!.staff).train.ball > 0);
  // Ohne Spielertrainer: kein Eintrag
  assert.ok(!pcHead(c.fin!, { ...c.mgr!, pc: undefined }).staff!.members.some(x => x.pc));
});
