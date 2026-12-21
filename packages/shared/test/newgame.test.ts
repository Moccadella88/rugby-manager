import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COUNTRIES, CUSTOM_TEAM, advanceDay, createClub, dueFixture, foundClub, isTeam, leagueCrowd, leagueKits, opponentTeam, recordUserResult, startGame,
  table, teamById, teamsOf, tierTeamIds, zone, matchPreview,
} from '../src/index.ts';

const playSeason = (s0: ReturnType<typeof startGame>) => {
  let s = s0.season, c = createClub(s0.squad, 3), guard = 0;
  while (!s.champion && guard++ < 500) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, f.home === s.user ? { h: 24, a: 10, th: 3, ta: 1 } : { h: 10, a: 24, th: 1, ta: 3 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club;
  }
  return s;
};

test('Länder und Ligen: Top 15 der Weltrangliste plus Deutschland, erfundene Vereine, unten schwächer', () => {
  assert.equal(COUNTRIES.length, 16);
  assert.ok(COUNTRIES.some(c => c.id === 'de'));
  for (const c of COUNTRIES) {
    assert.ok(c.tiers.length >= 1 && c.tiers.length <= 3);
    for (let t = 1; t <= c.tiers.length; t++) {
      const ids = tierTeamIds(c.id, t);
      assert.equal(ids.length, c.tiers[t - 1].size);
      assert.equal(new Set(ids.map(id => teamById(id).name)).size, ids.length, 'eindeutige Namen');
      assert.ok(ids.every(isTeam));
    }
    assert.ok(c.tiers[0].base > c.tiers[c.tiers.length - 1].base || c.tiers.length === 1);
  }
  assert.ok(!isTeam('de9-01') && !isTeam('xx'));
});

test('Neues Spiel: bestehenden Verein übernehmen, ganze Saison mit Play-offs', () => {
  const g = startGame({ mode: 'takeover', country: 'de', tier: 2, team: 'de2-03' }, 7);
  assert.equal(g.season.user, 'de2-03');
  assert.equal(g.season.league?.name, '2. Rugby-Bundesliga');
  assert.equal(g.squad.players.length, 40);
  const s = playSeason(g);
  assert.ok(s.champion);
  const t = table(s);
  assert.equal(t.length, 10);
  assert.ok(t.every(r => r.played === 18));
  assert.equal(t[0].team, 'de2-03');
  assert.equal(zone(10, 10)?.cls, 'down');
  // Ligaspiel in der Engine: Gegner, Zuschauer und Trikots mit dem eigenen Verein
  const opp = teamsOf(s).find(id => id !== s.user)!;
  assert.equal(opponentTeam(opp, s.user).name, teamById(opp).name);
  assert.equal(leagueCrowd(opp, false, false, s.user)?.capacity, teamById(s.user).capacity);
  assert.ok(leagueKits(opp, false, s.user));
  assert.throws(() => startGame({ mode: 'takeover', country: 'de', tier: 2, team: 'rhe' }, 1), /nicht in der gewählten Liga/);
});

test('Neues Spiel: eigener Verein beginnt in der untersten Liga des Landes', () => {
  const g = startGame({ mode: 'found', club: { name: 'RC Teststadt', city: 'Teststadt', color: 3, country: 'en' } }, 9);
  const en = COUNTRIES.find(c => c.id === 'en')!;
  assert.equal(g.season.user, CUSTOM_TEAM);
  assert.equal(g.season.league?.tier, 3);
  assert.equal(teamsOf(g.season).length, en.tiers[2].size);
  assert.equal(g.season.custom?.name, 'RC Teststadt');
  assert.equal(teamById(CUSTOM_TEAM).short, 'TES');
  assert.ok(teamById(CUSTOM_TEAM).level < en.tiers[2].base);
  const pv = matchPreview(g.season, createClub(g.squad, 1), dueFixtureOrNext(g.season));
  assert.ok(pv.home.name && pv.away.name);
  assert.throws(() => foundClub({ name: 'X', city: 'Y', color: 0, country: 'de' }), /mindestens 3/);
});

function dueFixtureOrNext(s: ReturnType<typeof startGame>['season']): string {
  return s.fixtures.find(f => f.home === s.user || f.away === s.user)!.id;
}
