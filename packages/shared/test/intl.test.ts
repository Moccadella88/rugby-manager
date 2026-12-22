import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceDay, createClub, dueFixture, recordUserResult, startGame, startNextSeason, tierTeamIds, userCups, createIntl, entrants, BREAKS, groupTable, leagueTitles, cupTitles, nationTitles, recordWinners, headToHead } from '../src/index.ts';

test('Internationale Wettbewerbe: Gruppen, K.-o.-Runden, Sieger, eigene Pokalspiele im Spielplan', () => {
  const team = entrants('euro', 2026).find(id => tierTeamIds('fr', 1).includes(id))!;
  const g = startGame({ mode: 'takeover', country: 'fr', tier: 1, team }, 4);
  let s = g.season, c = createClub(g.squad, 4);
  const cups = userCups(s.intl, team);
  assert.equal(cups.length, 1, 'Spitzenverein im Europapokal');
  const cupFx = s.fixtures.filter(f => f.stage === 'cup');
  assert.equal(cupFx.length, 4, 'vier Gruppenspiele');
  let guard = 0;
  while (!s.champion && guard++ < 600) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, f.home === team ? { h: 30, a: 10, th: 4, ta: 1 } : { h: 10, a: 30, th: 1, ta: 4 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club;
  }
  assert.ok(s.champion);
  for (const run of s.intl!) assert.ok(run.winner, `${run.name} hat einen Sieger`);
  const euro = s.intl!.find(r => r.id === 'euro')!;
  assert.equal(euro.winner, team, 'alle eigenen Spiele gewonnen: Pokalsieger');
  assert.equal(s.fixtures.filter(f => f.stage === 'cup').length, 7, 'Gruppe, Viertel-, Halbfinale, Finale');
  const six = s.intl!.find(r => r.id === 'six')!;
  assert.equal(six.matches.length, 15);
  // Saisonwechsel: Pokalsieg in der Geschichte
  const n = startNextSeason(s, c, 5);
  const last = n.club.hist!.seasons.at(-1)!;
  assert.equal(last.cups?.euro?.winner, team);
  assert.ok(last.nations?.six?.winner);
  assert.equal(cupTitles('euro', n.club.hist)[0].winner, team);
  assert.ok(userCups(n.season.intl, team).length === 1, 'Meister wieder im Europapokal');
});

test('Weltmeisterschaft 2027: 24 Mannschaften, sechs Gruppen, 16 im Achtelfinale', () => {
  const shift = (b: string) => b.replace('2026', '2027').replace(/^2027-0/, '2028-0');
  const runs = createIntl(2027, BREAKS.map(shift));
  const wc = runs.find(r => r.id === 'wc')!;
  assert.equal(wc.groups.length, 6);
  assert.ok(wc.groups.every(g => g.length === 4));
  assert.equal(wc.matches.length, 36);
  assert.ok(!createIntl(2026, BREAKS).some(r => r.id === 'wc'));
  assert.equal(groupTable(wc, 0).length, 4);
});

test('Statistik vor der ersten Saison: Meisterlisten, Rekordsieger, Direktvergleich', () => {
  const lg = leagueTitles('fr', 1);
  assert.equal(lg.length, 25);
  const rec = recordWinners(lg);
  assert.ok(rec[0].titles >= rec[rec.length - 1].titles);
  assert.equal(rec.reduce((a, r) => a + r.titles, 0), 25);
  const wc = nationTitles('wc');
  assert.equal(wc.find(t => t.year === 2023)?.winner, 'za');
  const [a, b] = tierTeamIds('fr', 1);
  const h = headToHead(a, b, 'fr', 1);
  assert.ok(h.games > 0);
  assert.equal(h.won + h.lost + h.drawn, h.games);
});
