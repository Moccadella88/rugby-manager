import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEECHES, createClub, giveSpeech, speechContext, speechFit, speechOptions, activeMods, startGame, type SpeechContext } from '../src/index.ts';

const setup = () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 6);
  const club = createClub(squad, 6);
  const f = season.fixtures.find(x => x.home === season.user || x.away === season.user)!;
  return { season, club, f };
};

test('Großer Vorrat: je Art mindestens 25 Ansprachen in mindestens 10 Tonlagen', () => {
  for (const k of ['pre', 'post'] as const) {
    const l = SPEECHES.filter(x => x.kind === k);
    assert.ok(l.length >= 25, k);
    assert.ok(new Set(l.map(x => x.tone)).size >= 10, k);
  }
  assert.equal(new Set(SPEECHES.map(x => x.id)).size, SPEECHES.length);
});

test('Vier Vorschläge in verschiedenen Tonlagen, einer passt, gehaltene Ansprachen wiederholen sich nicht sofort', () => {
  let { season, club, f } = setup();
  const ctx = speechContext(season, club, f, 'pre');
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const o = speechOptions(club, ctx, 100 + i);
    assert.equal(o.length, 4);
    assert.equal(new Set(o.map(x => x.tone)).size, 4);
    assert.ok(o.some(x => speechFit(x, ctx) >= 1));
    for (const x of o) assert.ok(!seen.has(x.id), `${x.id} kam zu schnell wieder`);
    const r = giveSpeech(season, club, o[0], ctx, i);
    seen.add(o[0].id);
    season = r.season; club = r.club;
  }
});

test('Passende Ansprache hebt die Moral, unpassende senkt sie, derselbe Ton nutzt sich ab', () => {
  const { season, club, f } = setup();
  const won: SpeechContext = { kind: 'post', tags: ['home', 'even', 'normal', 'winBig', 'win'], opp: 'X', streak: 0, fixture: f.id };
  const angry = SPEECHES.find(x => x.id === 'q-angry')!, praise = SPEECHES.find(x => x.id === 'q-praise')!, fight = SPEECHES.find(x => x.id === 'q-fight')!;
  const good = giveSpeech(season, club, praise, won, 1);
  assert.ok(good.result.morale > 0);
  const p0 = club.squad.players[0].id;
  assert.ok(activeMods(good.season)[p0].morale > 0, 'wirkt auf die Spieler');
  assert.ok(giveSpeech(season, club, angry, won, 1).result.morale < 0);
  // Zweimal hintereinander lobend: schwächer
  const again = giveSpeech(good.season, good.club, fight, won, 2);
  const fresh = giveSpeech(season, club, fight, won, 2);
  assert.ok(again.result.morale < fresh.result.morale && again.result.repeated);
});
