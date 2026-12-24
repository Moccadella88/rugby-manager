import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captainOf, captainVote, createClub, ensureCaptain, setCaptain, startGame, CAPTAIN_SNUB_MALUS, CAPTAIN_TEAM_MALUS } from '../src/index.ts';

test('Kapitän: Mannschaft wählt, eigene Wahl gegen die Mannschaft kostet Moral, Rückkehr bringt etwas zurück', () => {
  const { squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  const c0 = createClub(squad, 6);
  const c = ensureCaptain(c0);
  const cap = captainOf(c)!;
  assert.equal(cap.id, captainVote(c0)[0]); assert.equal(cap.elected, cap.id); assert.ok(!cap.imposed);
  assert.equal(ensureCaptain(c), c, 'unverändert: dasselbe Objekt');
  const other = captainVote(c)[5], third = captainVote(c)[6], someone = c.squad.players.find(p => p.id !== cap.id && p.id !== other)!.id;
  const m = (x: typeof c, id: string) => x.dev[id].morale ?? 60;
  const r = setCaptain(c, other);
  assert.equal(captainOf(r.club)!.id, other); assert.ok(captainOf(r.club)!.imposed);
  assert.equal(m(r.club, someone), Math.max(0, m(c, someone) - CAPTAIN_TEAM_MALUS));
  assert.equal(m(r.club, cap.id), Math.max(0, m(c, cap.id) - CAPTAIN_SNUB_MALUS));
  assert.match(r.text, /gegen den Willen/);
  // Weiterer Wechsel unter eigenen Kandidaten: kein zweiter Abzug
  const r2 = setCaptain(r.club, third);
  assert.equal(m(r2.club, someone), m(r.club, someone));
  // Zurück zur Wahl der Mannschaft
  const r3 = setCaptain(r2.club, cap.id);
  assert.ok(!captainOf(r3.club)!.imposed);
  assert.ok(m(r3.club, someone) > m(r2.club, someone) || m(r2.club, someone) === 100);
  // Kapitän verlässt den Verein: die Mannschaft wählt neu
  const gone = { ...r3.club, squad: { ...r3.club.squad, players: r3.club.squad.players.filter(p => p.id !== cap.id) } };
  const n = ensureCaptain(gone);
  assert.ok(captainOf(n) && captainOf(n)!.id !== cap.id && !captainOf(n)!.imposed);
});

test('Kapitän: vor jeder Saison neu gewählt, Wiederwahl möglich, eingesetzter Kapitän verliert das Amt an die Wahl', () => {
  const { squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  const c = ensureCaptain(createClub(squad, 6));
  const again = ensureCaptain(c, true);
  assert.equal(captainOf(again)!.id, captainOf(c)!.id, 'Wiederwahl');
  assert.notEqual(again, c, 'neuer Wahlgang');
  const imposed = setCaptain(c, captainVote(c)[3]).club;
  const vote = ensureCaptain(imposed, true);
  assert.equal(captainOf(vote)!.id, captainVote(imposed)[0]);
  assert.ok(!captainOf(vote)!.imposed);
});
