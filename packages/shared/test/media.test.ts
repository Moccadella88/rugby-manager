import { test } from 'node:test';
import assert from 'node:assert/strict';
import { talkTo, answerInterview, addPlayerInterview, createClub, interviewDone, makeInterview, mediaOf, pressReview, startGame } from '../src/index.ts';

test('Interviews: Manager beantwortet Fragen mit Wirkung, Spieler sprechen ungesehen, Pressespiegel sammelt alles', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  let club = createClub(squad, 6);
  const f = season.fixtures.find(x => x.home === season.user || x.away === season.user)!;
  let mgrSeen = 0, playerSeen = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const r = makeInterview(season, club, f, 'pre', seed);
    if ('iv' in r) {
      mgrSeen++;
      assert.ok(r.iv.questions.length >= 2 && r.iv.questions.every(q => q.answers.length >= 3));
      // Kämpferische Antwort (Index 1 der ersten Frage) bringt Popularität
      const fresh = createClub(squad, 6), a0 = answerInterview(fresh, undefined, r.iv, [1, 0], season.date);
      assert.ok((a0.club.popularity ?? 50) > (fresh.popularity ?? 50));
      const a = answerInterview(club, undefined, r.iv, [1, 0], season.date);
      assert.ok(interviewDone(a.club, f.id, 'pre'));
      assert.equal(mediaOf(a.club).press.length, mediaOf(club).press.length + r.iv.questions.length);
      club = a.club;
    } else {
      playerSeen++;
      const b = addPlayerInterview(club, undefined, f.id, 'pre', r.item, r.effect);
      assert.equal(mediaOf(b.club).press.at(-1)?.who, 'player');
      club = b.club;
    }
  }
  assert.ok(mgrSeen > 10 && playerSeen > 3, `${mgrSeen}/${playerSeen}`);
  const pr = pressReview(season, club)!;
  assert.match(pr.title, /Pressespiegel/);
  assert.ok(pr.text.split('\n').length > 5);
  assert.equal(mediaOf(pr.club).press.length, 0);
  // Nach dem Spiel: Fragen zum Ergebnis
  const g = { ...f, result: { h: 30, a: 10, th: 4, ta: 1 } } as typeof f;
  const s2 = { ...season, fixtures: season.fixtures.map(x => (x.id === f.id ? g : x)) };
  for (let seed = 1; seed <= 10; seed++) {
    const r = makeInterview(s2, club, g, 'post', seed);
    if ('iv' in r) { assert.match(r.iv.questions[0].ask, /30:10|10:30/); break; }
  }
});

test('Einzelgespräche: Aufbauen hilft bei schlechter Stimmung, Anspornen weckt Kämpfer, setzt Niedergeschlagene unter Druck', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  const c = createClub(squad, 6), id = c.squad.players[3].id;
  const at = (m: number) => ({ ...c, squad: { ...c.squad, players: c.squad.players.map(p => (p.id === id ? { ...p, form: 60 } : p)) }, dev: { ...c.dev, [id]: { ...c.dev[id], morale: m, talk: undefined, injury: undefined } } });
  const mo = (x: typeof c) => x.dev[id].morale ?? 60;
  assert.ok(mo(talkTo(at(30), season, id, 'encourage').club) - 30 >= 8);
  assert.ok(mo(talkTo(at(80), season, id, 'encourage').club) - 80 <= 1);
  assert.ok(mo(talkTo(at(30), season, id, 'spur').club) < 30);
  assert.ok(mo(talkTo(at(60), season, id, 'spur').club) > 60);
  assert.ok(mo(talkTo(at(30), season, id, 'listen').club) - 30 >= 9);
  const r = talkTo(at(60), season, id, 'trust');
  assert.ok(r.text.length > 10);
  // Danach erst einmal Pause
  assert.throws(() => talkTo(r.club, season, id, 'praise'));
});
