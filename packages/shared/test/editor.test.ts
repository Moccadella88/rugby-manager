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

test('Editor: eigene Spieler aus der Kaderdatei neu berechnen', async () => {
  const { setImported, refreshFromImport, baseSquad, createClub } = await import('../src/index.ts');
  setImported({ rhe: { players: [{ name: 'Test Prop', pos: 1, rating: 80, age: 31 }, { name: 'Test Neun', pos: 9, rating: 75 }] } } as never);
  const sq = baseSquad('rhe', 'h');
  const c0 = createClub(sq, 3);
  const id = c0.squad.players.find(p => p.name === 'Test Prop')!.id;
  const c1 = { ...c0, rt: { ...c0.rt, [id]: { ...c0.rt[id], str: 99, tck: 99 } } };
  const r = refreshFromImport(c1, 'rhe');
  assert.ok(r.n >= 2);
  assert.equal(r.club.dev[id].age, 31);
  assert.equal(r.club.rt[id].str, sq.players.find(p => p.name === 'Test Prop')!.rt!.str);
  setImported(null);
});

test('Editor im Startmenü: Kaderdaten bearbeiten, anlegen, entfernen', async () => {
  const { setImported, baseSquad, rosterSavePlayer, rosterRemovePlayer, draftOfPlayer, presetDraft } = await import('../src/index.ts');
  setImported(null);
  const id = 'rhe', sq = baseSquad(id, 'g');
  const d = draftOfPlayer(sq.players[2]);
  let r = rosterSavePlayer({}, id, 2, { ...d, name: 'Editiert Eins', rt: { ...d.rt, tck: 61 } });
  setImported(r.clubs);
  const after = baseSquad(id, 'g');
  assert.equal(after.players.length, sq.players.length);
  assert.equal(after.players[2].name, 'Editiert Eins'); assert.equal(after.players[2].rt!.tck, 61);
  assert.equal(after.players[5].name, sq.players[5].name);
  assert.deepEqual(after.players[5].rt, sq.players[5].rt, 'andere Spieler bleiben gleich');
  r = rosterSavePlayer(r.clubs, id, null, { ...presetDraft(11), name: 'Neuer Flügel', age: 19 });
  setImported(r.clubs);
  const b = baseSquad(id, 'g');
  assert.equal(b.players.length, sq.players.length + 1); assert.equal(b.players.at(-1)!.age, 19);
  setImported(rosterRemovePlayer(r.clubs, id, r.index));
  assert.equal(baseSquad(id, 'g').players.length, sq.players.length);
  setImported(null);
});

test('Editor: Vereinsdaten bearbeiten; eigener Verein ersetzt die gewählte Mannschaft', async () => {
  const { setImported, teamById, rosterSaveClub, clubDraftOf, startGame, tierTeamIds, bottomTier, countryById, KIT_COLORS } = await import('../src/index.ts');
  setImported(null);
  const d = clubDraftOf('rhe');
  const clubs = rosterSaveClub({}, 'rhe', { ...d, name: 'Rheintal Rhinos', short: 'rr', capacity: 23456, color: 1, cup: 'euro' });
  setImported(clubs);
  const t = teamById('rhe');
  assert.equal(t.name, 'Rheintal Rhinos'); assert.equal(t.short, 'RR'); assert.equal(t.capacity, 23450); assert.equal(t.color, KIT_COLORS[1][1]);
  assert.throws(() => rosterSaveClub({}, 'rhe', { ...d, name: 'X' }));
  setImported(null);
  const tier = bottomTier(countryById('de')), ids = tierTeamIds('de', tier);
  const g = startGame({ mode: 'found', club: { name: 'RC Neu', city: 'Neustadt', color: 2, country: 'de', replace: ids[0], stadium: 'Neuer Platz', capacity: 1800 } }, 5);
  assert.ok(!g.season.teams!.includes(ids[0])); assert.ok(g.season.teams!.includes(ids.at(-1)!)); assert.ok(g.season.teams!.includes('usr'));
  assert.equal(teamById('usr').stadium, 'Neuer Platz'); assert.equal(teamById('usr').capacity, 1800);
});
