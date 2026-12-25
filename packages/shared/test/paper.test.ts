import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, createClub, dueFixture, recordUserResult, startGame } from '../src/index.ts';

test('Pressespiegel als Zeitung: Spielbericht mit Punktesammlern, Tabelle, Kommentar und mehr', () => {
  const { season, squad } = startGame({ mode: 'takeover', country: 'de', tier: 1, team: 'de1-03' }, 9);
  let s = season, c = createClub(squad, 9);
  let paper;
  for (let i = 0; i < 40 && !paper; i++) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, { h: 31, a: 17, th: 5, ta: 2 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club;
    paper = s.events.find(e => e.paper && s.fixtures.some(f => f.result && (f.home === s.user || f.away === s.user)))?.paper;
  }
  assert.ok(paper, 'Pressespiegel erschienen');
  assert.ok(paper.headline.length > 5);
  assert.ok(paper.lead && paper.lead.kind === 'match');
  assert.ok(paper.lead.body.length >= 3);
  assert.match(paper.lead.body.join(' '), /Versuche legten/);
  const kinds = new Set(paper.articles.map(a => a.kind));
  for (const k of ['table', 'comment', 'number', 'league']) assert.ok(kinds.has(k as never), k);
  const f = s.fixtures.find(x => x.result && (x.home === s.user || x.away === s.user))!;
  assert.ok(Object.keys(f.report ?? {}).length > 0, 'Punktesammler gespeichert');
});
