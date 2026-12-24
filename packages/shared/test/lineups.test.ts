import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTemplate, autoLineup, createClub, deleteTemplate, repairLineup, saveTemplate, startGame, swapInLineup, templatesOf, validateLineup, RuleError, STARTERS } from '../src/index.ts';

const setup = () => { const { squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 4); return createClub(squad, 4); };

test('Aufstellung reparieren: eigene Plätze bleiben, nur Lücken werden gefüllt', () => {
  const c = setup();
  const best = autoLineup(c.squad);
  assert.deepEqual(repairLineup(c.squad, []), best, 'ohne Vorlage wie die beste Aufstellung');
  // Eigene Umstellung: Nr. 1 und ein Bankspieler getauscht
  const mine = swapInLineup(best, best[0], best[STARTERS]);
  assert.deepEqual(repairLineup(c.squad, mine), mine, 'gültige Aufstellung bleibt unverändert');
  // Ein Starter ist weg (verkauft) und einer verletzt: nur diese zwei Plätze ändern sich
  const sold = mine[4], hurt = mine[10];
  const sq = { ...c.squad, players: c.squad.players.filter(p => p.id !== sold) };
  const fixed = validateLineup(sq, repairLineup(sq, mine, new Set([hurt])));
  const changed = fixed.map((id, i) => (id !== mine[i] ? i : -1)).filter(i => i >= 0);
  assert.ok(changed.includes(4) && changed.includes(10), `${changed}`);
  assert.ok(changed.length <= 4, `nur die Lücken (und wer dafür von der Bank kam): ${changed}`);
  assert.ok(!fixed.includes(sold) && fixed[10] !== hurt);
});

test('Vorlagen: speichern, überschreiben, laden mit Ersatz für Fehlende, löschen', () => {
  let c = setup();
  const best = autoLineup(c.squad), mine = swapInLineup(best, best[1], best[STARTERS + 1]);
  c = saveTemplate(c, '  Stammformation ', mine, '2026-08-01');
  c = saveTemplate(c, 'Nachwuchs', best);
  assert.deepEqual(templatesOf(c).map(t => t.name), ['Stammformation', 'Nachwuchs']);
  c = saveTemplate(c, 'stammformation', best);
  assert.equal(templatesOf(c).length, 2, 'gleicher Name überschreibt');
  c = saveTemplate(c, 'Stammformation', mine);
  assert.deepEqual(applyTemplate(c, 'Stammformation').lineup, mine);
  const r = applyTemplate(c, 'Stammformation', new Set([mine[3]]));
  assert.ok(r.missing >= 1 && !r.lineup.slice(0, STARTERS).includes(mine[3]));
  assert.throws(() => saveTemplate(c, '   ', mine), RuleError);
  assert.throws(() => applyTemplate(c, 'Gibt es nicht'), RuleError);
  c = deleteTemplate(c, 'Nachwuchs');
  assert.deepEqual(templatesOf(c).map(t => t.name), ['Stammformation']);
});

test('Neu gegründeter Verein: Mitarbeiterstab startet leer, übernommener Verein hat seinen Stab', async () => {
  const { createFinances, staffEffects, pcHead, createManager, tierTeamIds, bottomTier, countryById } = await import('../src/index.ts');
  const ids = tierTeamIds('de', bottomTier(countryById('de')));
  const g = startGame({ mode: 'found', club: { name: 'RC Neu', city: 'Neustadt', color: 2, country: 'de', replace: ids[0], stadium: 'Neuer Platz', capacity: 1800 } }, 5);
  const f = createFinances(g.squad, {}, g.season);
  assert.equal(f.staff!.members.length, 0);
  assert.ok(staffEffects(f.staff).train.ball < 1, 'ohne Cheftrainer schwächeres Training');
  const m = createManager({ name: 'Chris Coach', nat: 'de', age: 34, bg: 'teacher', extra: {}, pc: { pos: 10, alt: 12 } }, g.season.date);
  assert.deepEqual(pcHead(f, m).staff!.members.map(x => x.role), ['head'], 'Spielertrainer besetzt nur die Cheftrainerstelle');
  const t = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 5);
  assert.ok(createFinances(t.squad, {}, t.season).staff!.members.length >= 5);
});
