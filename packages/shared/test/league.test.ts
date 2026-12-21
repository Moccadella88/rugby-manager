import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LEAGUE_TEAMS, BASE_SQUAD, SAMPLE_SQUADS, STARTERS, Rng, addDays, advanceDay, autoLineup, clubTeam, clubMatchData, createClub, createSeason, dueFixture,
  leagueSquad, matchPoints, matchPreview, quickResult, recordUserResult, roundRobin, swapInLineup, defaultLineup, table, validateLineup, weekday, applyMods,
  rollPlayerEvent, effectText, PLAYER_EVENTS, opponentTeam, leagueCrowd,
} from '../src/index.ts';

test('Liga: 14 Teams, jeder Kader 40 Spieler mit Gehalt, deterministisch', () => {
  assert.equal(LEAGUE_TEAMS.length, 14);
  for (const t of LEAGUE_TEAMS.filter(x => x.id !== 'rhe')) {
    const a = leagueSquad(t.id), b = leagueSquad(t.id);
    assert.equal(a.players.length, BASE_SQUAD);
    assert.deepEqual(a, b);
    assert.equal(new Set(a.players.map(p => p.name)).size, BASE_SQUAD, `${t.name}: Namen eindeutig`);
    assert.ok(a.players.every(p => (p.salary ?? 0) > 0));
    // Spieltagskader: jede Position besetzt, alles Stammpositionen
    const l = autoLineup(a), by = new Map(a.players.map(p => [p.id, p]));
    l.slice(0, STARTERS).forEach((id, i) => assert.equal(by.get(id)!.natural, i + 1));
    assert.equal(new Set(l).size, 23);
  }
  assert.equal(SAMPLE_SQUADS.h.players.length, BASE_SQUAD);
});

test('Aufstellung: 23 aus 40, Ergänzungsspieler einwechseln', () => {
  const sq = SAMPLE_SQUADS.h, l = defaultLineup(sq);
  const reserve = sq.players[30].id;
  const l2 = swapInLineup(l, l[3], reserve);
  assert.equal(l2[3], reserve);
  assert.doesNotThrow(() => validateLineup(sq, l2));
  assert.throws(() => validateLineup(sq, [...l2.slice(0, 22), l2[0]]));
});

test('Spielplan: Hin- und Rückrunde, jedes Team einmal pro Spieltag, Heimrecht getauscht', () => {
  const ids = LEAGUE_TEAMS.map(t => t.id), rounds = roundRobin(ids, 5);
  assert.equal(rounds.length, 26);
  for (const rd of rounds) assert.equal(new Set(rd.flat()).size, 14);
  const pairs = new Set(rounds.flat().map(([a, b]) => `${a}-${b}`));
  assert.equal(pairs.size, 14 * 13, 'jede Paarung einmal zu Hause und einmal auswärts');
  const s = createSeason(5);
  assert.ok(s.fixtures.every(f => weekday(f.date) === 5), 'Spieltage am Samstag');
  // Heim- und Auswärtsspiele möglichst im Wechsel: höchstens drei in Folge
  for (const id of ids) {
    const seq = rounds.map(rd => rd.find(p => p.includes(id))![0] === id ? 'H' : 'A').join('');
    assert.ok(!/HHHH|AAAA/.test(seq), `${id}: ${seq}`);
  }
});

test('Punkte nach Top-14-Regeln mit Bonuspunkten', () => {
  assert.deepEqual(matchPoints(30, 10, 4, 1), { points: 5, bonus: 1 });
  assert.deepEqual(matchPoints(30, 10, 3, 1), { points: 4, bonus: 0 });
  assert.deepEqual(matchPoints(20, 20, 2, 2), { points: 2, bonus: 0 });
  assert.deepEqual(matchPoints(20, 25, 2, 3), { points: 1, bonus: 1 });
  assert.deepEqual(matchPoints(18, 25, 2, 3), { points: 0, bonus: 0 });
});

test('Kurzsimulation: realistische Ergebnisse, Heimvorteil', () => {
  const r = new Rng(9);
  let pts = 0, tries = 0, home = 0;
  for (let i = 0; i < 2000; i++) { const x = quickResult(r, 60, 60, false); pts += x.h + x.a; tries += x.th + x.ta; if (x.h > x.a) home++; }
  assert.ok(pts / 2000 > 40 && pts / 2000 < 56, `Punkte ${pts / 2000}`);
  assert.ok(tries / 2000 > 4.5 && tries / 2000 < 6.5, `Versuche ${tries / 2000}`);
  assert.ok(home / 2000 > 0.52 && home / 2000 < 0.72, `Heimsiege ${home / 2000}`);
});

test('Saison: Kalender läuft Tag für Tag, hält am Spieltag, Play-offs und Meister', () => {
  let s = createSeason(11), c = createClub(SAMPLE_SQUADS.h, 11);
  let guard = 0, trainings = 0, players = 0;
  while (!s.champion && guard++ < 500) {
    const f = dueFixture(s);
    if (f) {
      assert.throws(() => advanceDay(s, c), /Spieltag/);
      s = recordUserResult(s, c, f.id, f.home === 'rhe' ? { h: 20, a: 13, th: 2, ta: 1 } : { h: 13, a: 20, th: 1, ta: 2 });
      continue;
    }
    const prev = s.date, d = advanceDay(s, c);
    assert.equal(d.season.date, addDays(prev, 1));
    if (d.events.some(e => e.kind === 'match')) assert.ok(d.pause && dueFixture(d.season));
    trainings += d.events.filter(e => e.kind === 'training').length;
    players += d.events.filter(e => e.kind === 'player').length;
    s = d.season; c = d.club;
  }
  assert.ok(s.champion, 'Saison mit Meister beendet');
  assert.ok(trainings >= 30, `Trainingswochen ${trainings}`);
  assert.ok(players >= 5, `Ereignisse ${players}`);
  const t = table(s);
  assert.ok(t.every(r => r.played === 26));
  assert.equal(s.fixtures.filter(f => f.stage === 'barrage').length, 2);
  assert.equal(s.fixtures.filter(f => f.stage === 'semi').length, 2);
  assert.equal(s.fixtures.filter(f => f.stage === 'final').length, 1);
  // Halbfinale: die beiden Ersten haben Heimrecht
  for (const f of s.fixtures.filter(x => x.stage === 'semi')) assert.ok([t[0].team, t[1].team].includes(f.home));
  // Alle eigenen Spiele gewonnen (20:13): ganz oben
  assert.equal(t[0].team, 'rhe');
});

test('Spielvorschau: Platz, Form, Stärke, Players to watch, Prognose', () => {
  let s = createSeason(3), c = createClub(SAMPLE_SQUADS.h, 3);
  for (let i = 0; i < 60; i++) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, { h: 27, a: 20, th: 3, ta: 2 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club;
  }
  const f = s.fixtures.find(x => !x.result && (x.home === 'rhe' || x.away === 'rhe'))!;
  const pv = matchPreview(s, c, f.id);
  assert.ok(pv.home.pos >= 1 && pv.away.pos <= 14);
  assert.ok(pv.home.form.length > 0);
  assert.equal(pv.odds.home + pv.odds.draw + pv.odds.away, 100);
  assert.ok(pv.home.watch.length >= 3 && pv.away.watch.length >= 3);
  assert.ok(pv.home.strength.overall > 30);
});

test('Ereignisse: Wirkung auf Moral, Konzentration und Frische; im Spiel auf die Werte', () => {
  const r = new Rng(4);
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) seen.add(rollPlayerEvent(r).def.id);
  assert.equal(seen.size, PLAYER_EVENTS.length);
  const baby = PLAYER_EVENTS.find(e => e.id === 'baby')!;
  assert.ok(baby.morale![0] > 0 && baby.focus![1] < 0 && baby.fresh![1] < 0);
  assert.match(effectText({ morale: 7, focus: -4, fresh: -14, days: 7, outWeeks: 0 }), /Moral \+7, Konzentration −4, Frische −14 %, für 7 Tage/);
  const rt = SAMPLE_SQUADS.h.players[9].rt!;
  const m = applyMods(rt, { morale: 0, focus: -6 });
  assert.ok(m.pas < rt.pas && m.fng < rt.fng && m.spd === rt.spd);
  // Im Match: Konzentration senkt das Passen des Spielers
  const c = createClub(SAMPLE_SQUADS.h, 1), l = defaultLineup(SAMPLE_SQUADS.h);
  const a = clubTeam(SAMPLE_SQUADS.h, l, clubMatchData(c)), b = clubTeam(SAMPLE_SQUADS.h, l, { ...clubMatchData(c), mods: { [l[9]]: { morale: 0, focus: -8 } } });
  assert.ok(b.players[9].pas < a.players[9].pas);
});

test('Ligaspiel in der Engine: Gegner aus der Liga, Stadion und Fans', () => {
  const g = opponentTeam('mon');
  assert.equal(g.name, 'Stade Montclair');
  assert.equal(g.players.length, 15);
  assert.ok(g.players.every(p => p.team === 'g' && p.id === `g${p.n}`));
  const home = leagueCrowd('mon', false, false)!, away = leagueCrowd('mon', true, false)!;
  assert.equal(home.home, 'h'); assert.equal(away.home, 'g');
  assert.equal(away.capacity, 24000);
  assert.equal(opponentTeam(undefined).name, 'Hafen Wanderers');
});
