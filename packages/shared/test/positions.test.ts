import assert from 'node:assert/strict';
import { test } from 'node:test';
import { altOf, defaultAlt, posFit, overallAt, SAMPLE_SQUADS, parseRoster, autoLineup, squadStrength } from '../src/index.ts';

test('Nebenpositionen: große Flanker können Lock, Center tauschen, Schwesterpositionen ohne Malus', () => {
  assert.deepEqual(defaultAlt({ name: 'X', natural: 6, ht: 196 }), [4]);
  assert.equal(posFit({ name: 'X', natural: 6, ht: 196 }, 5), 'alt');
  assert.equal(posFit({ name: 'Y', natural: 4 }, 5), 'natural');
  assert.equal(posFit({ name: 'Y', natural: 11 }, 14), 'natural');
  assert.equal(posFit({ name: 'Z', natural: 12, alt: [13] }, 13), 'alt');
  assert.equal(posFit({ name: 'Z', natural: 12, alt: [13] }, 1), 'off');
  // Viele, aber nicht alle Center haben die andere Center-Position als Nebenposition
  const c = Array.from({ length: 200 }, (_, i) => defaultAlt({ name: `C${i}`, natural: 12 }));
  const n = c.filter(a => a.includes(13)).length;
  assert.ok(n > 80 && n < 180, String(n));
  // Malus: Nebenposition kleiner als fremde Position
  const p = { ...SAMPLE_SQUADS.h.players[11], alt: [13] };
  const nat = overallAt(p, 11), alt = overallAt(p, 12), off = overallAt(p, 0);
  assert.ok(nat > alt && alt > off, `${nat} ${alt} ${off}`);
});

test('Nebenpositionen aus der Kaderdatei und in der Aufstellung', () => {
  const r = parseRoster(JSON.stringify({ vereine: [{ verein: 'rhe', spieler: [{ name: 'Max Muster', position: 6, nebenposition: ['Lock', 8] }, { name: 'Ole Test', position: 12, nebenposition: 13 }] }] }));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.clubs.rhe.players[0].alt, [4, 8]);
  assert.deepEqual(r.clubs.rhe.players[1].alt, [13]);
  assert.deepEqual(altOf({ name: 'a', natural: 6, alt: [6, 4] }), [4]);
  const sq = SAMPLE_SQUADS.g, l = autoLineup(sq);
  assert.equal(new Set(l).size, l.length);
  assert.ok(squadStrength(sq).overall > 0);
});
