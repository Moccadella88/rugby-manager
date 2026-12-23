import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COUNTRIES, CUSTOM_TEAM, advanceDay, createClub, dueFixture, foundClub, isTeam, leagueCrowd, leagueKits, opponentTeam, recordUserResult, startGame,
  table, tables, teamById, teamsOf, tierTeamIds, zone, matchPreview,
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
  // 2. Bundesliga: zwei Staffeln zu acht, danach Aufstiegs-Halbfinale über Kreuz und Aufstiegsfinale
  assert.equal(s.format, 'groups');
  assert.deepEqual(s.groups?.map(g => [g.name, g.teams.length]), [['Nord/Ost', 8], ['Süd/West', 8]]);
  const t = table(s);
  assert.equal(t.length, 8);
  assert.ok(t.every(r => r.played === 14));
  assert.equal(t[0].team, 'de2-03');
  assert.equal(tables(s)[1].rows.length, 8);
  assert.ok(tables(s)[1].rows.every(r => !s.groups![0].teams.includes(r.team)));
  const semis = s.fixtures.filter(f => f.stage === 'semi');
  const other = tables(s)[1].rows.map(r => r.team);
  assert.deepEqual(semis.map(f => [f.home, f.away]), [['de2-03', other[1]], [other[0], t[1].team]]);
  assert.ok(!s.fixtures.some(f => f.stage === 'barrage'));
  assert.equal(s.champion, 'de2-03');
  assert.equal(zone(8, 8, 'groups')?.cls, 'down');
  assert.equal(zone(3, 8, 'groups'), null);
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

test('1. Rugby-Bundesliga: zehn Vereine, Platz 1 und 2 im Finale', () => {
  const g = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-05' }, 11);
  assert.equal(teamsOf(g.season).length, 10);
  const s = playSeason(g);
  const t = table(s);
  assert.ok(t.every(r => r.played === 18));
  const fin = s.fixtures.filter(f => f.stage !== 'league' && f.stage !== 'cup');
  assert.equal(fin.length, 1);
  assert.deepEqual([fin[0].home, fin[0].away], [t[0].team, t[1].team]);
  assert.equal(s.champion, 'de1-05');
  assert.equal(zone(9, 10, 'final')?.cls, 'releg');
  assert.equal(zone(2, 10, 'final')?.label, 'Finale');
});
