import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseSquad, overall, parseRoster, rosterTemplate, setImported, teamById, parsePos } from '../src/index.ts';

test('Kaderimport: JSON und CSV, Positionen, Stärke, Vereinsname, Vorlage', () => {
  assert.equal(parsePos('Gedrängehalb'), 9); assert.equal(parsePos('Fly-half'), 10); assert.equal(parsePos('Tighthead Prop'), 3); assert.equal(parsePos(14), 14);
  const tpl = JSON.parse(rosterTemplate('fr', 1));
  assert.equal(tpl.vereine.length, 14);
  tpl.vereine[0].name = 'Mein Testverein'; tpl.vereine[0].kurz = 'mtv';
  tpl.vereine[0].spieler[8] = { name: 'Test Neun', position: 'Gedrängehalb', alter: 28, nation: 'fr', staerke: 90 };
  const r = parseRoster(JSON.stringify(tpl));
  assert.deepEqual(r.errors, []);
  assert.equal(Object.keys(r.clubs).length, 14);
  setImported(r.clubs);
  const id = Object.keys(r.clubs)[0];
  assert.equal(teamById(id).name, 'Mein Testverein');
  assert.equal(teamById(id).short, 'MTV');
  const p = baseSquad(id).players.find(x => x.name === 'Test Neun')!;
  assert.equal(p.natural, 9);
  assert.ok(Math.abs(overall(p) - 90) <= 2, `Stärke ${overall(p)}`);
  // CSV mit wenigen Spielern: Rest wird aufgefüllt, Fehler werden gemeldet
  const csv = 'verein;name;position;alter;nation;staerke\nMein Testverein;A. Eins;1;30;fr;70\nMein Testverein;B. Zwei;Hooker;25;xx;72\nGibtsNicht FC;C. Drei;3;;;\nMein Testverein;D. Vier;Torwart;;;';
  const c = parseRoster(csv);
  assert.equal(c.players, 2);
  assert.ok(c.errors.some(e => /GibtsNicht/.test(e)) && c.errors.some(e => /Torwart/.test(e)));
  setImported(c.clubs);
  assert.equal(baseSquad(id).players.length, 30);
  setImported(null);
  assert.notEqual(teamById(id).name, 'Mein Testverein');
});
