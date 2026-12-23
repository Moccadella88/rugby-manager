import test from 'node:test';
import assert from 'node:assert/strict';
import { presetRatings, presetDraft, draftOf, editPlayer, createPlayer, createClub, SAMPLE_SQUADS, overall, MAX_SQUAD } from '../src/index.ts';

test('Editor: Voreinstellung je Position', () => {
  const prop = presetRatings(1), wing = presetRatings(14), fh = presetRatings(10);
  assert.ok(prop.str > wing.str && wing.spd > prop.spd, 'Prop stark, Flügel schnell');
  assert.ok(fh.kck > prop.kck && fh.vis > prop.vis);
  assert.ok(presetDraft(4).ht > presetDraft(9).ht, 'Lock größer als Scrum-half');
});

test('Editor: Spieler bearbeiten und anlegen', () => {
  const c0 = createClub(SAMPLE_SQUADS.h, 1);
  const id = c0.squad.players[0].id;
  const d = draftOf(c0, id);
  const c1 = editPlayer(c0, id, { ...d, name: 'Max Muster', natural: 3, age: 29, rt: { ...d.rt, str: 97 } });
  const p = c1.squad.players.find(x => x.id === id)!;
  assert.equal(p.name, 'Max Muster'); assert.equal(p.natural, 3); assert.equal(c1.dev[id].age, 29);
  assert.equal(c1.rt[id].str, 97); assert.ok(c1.dev[id].talent.str >= 97);
  assert.throws(() => editPlayer(c0, id, { ...d, name: ' ' }));
  const r = createPlayer(c1, { date: '2026-08-01' }, { ...presetDraft(10), name: 'Neu Mann' });
  const np = r.club.squad.players.find(x => x.id === r.id)!;
  assert.equal(r.club.squad.players.length, c1.squad.players.length + 1);
  assert.equal(np.natural, 10); assert.ok(overall(np) > 40);
  const r2 = createPlayer(r.club, { date: '2026-08-01' }, { ...presetDraft(1), name: 'Zwei' });
  assert.notEqual(r2.id, r.id);
  let c = r2.club;
  while (c.squad.players.length < MAX_SQUAD) c = createPlayer(c, { date: '2026-08-01' }, { ...presetDraft(5), name: 'Füll' + c.squad.players.length }).club;
  assert.throws(() => createPlayer(c, { date: '2026-08-01' }, { ...presetDraft(5), name: 'Zuviel' }));
});
