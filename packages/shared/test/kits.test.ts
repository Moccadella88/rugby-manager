import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_KITS, KIT_CLASH, colorDistance, kitFor, kitText, matchKits, leagueKits, LEAGUE_TEAMS,
  createClub, SAMPLE_SQUADS, defaultSchedule, sessionsPerWeek, trainDay, daySessions, createMatch,
  watchText, createSeason, matchPreview, nextUserFixture,
} from '../src/index.ts';

test('Trikots: Vereinsfarben, bei ähnlichen Farben weicht die Gastmannschaft aus', () => {
  const rot = kitFor('#c0392b', 'Rot'), bordeaux = kitFor('#7b1e3a', 'Bordeaux'), blau = kitFor('#2c6fb7', 'Blau');
  assert.ok(colorDistance(rot.color, bordeaux.color) < KIT_CLASH);
  assert.deepEqual(matchKits(rot, blau, 'g'), { h: rot, g: blau });
  assert.equal(matchKits(rot, bordeaux, 'g').g.name, 'Weiß');
  assert.equal(matchKits(rot, bordeaux, 'h').h.name, 'Weiß');
  assert.equal(matchKits(rot, bordeaux, 'h').g.name, 'Bordeaux');
  // Jedes Ligaspiel hat zwei klar unterscheidbare Trikots
  for (const t of LEAGUE_TEAMS.filter(x => x.id !== 'rhe')) for (const away of [false, true]) {
    const k = leagueKits(t.id, away)!;
    assert.ok(colorDistance(k.h.color, k.g.color) >= KIT_CLASH, `${t.kit} ${away}`);
    assert.notEqual(k.h.name, k.g.name);
  }
});

test('Trikots: Texte nennen die Teams nach ihren Farben, auch beim Tausch Rot/Weiß', () => {
  const k = { h: DEFAULT_KITS.g, g: kitFor('#7b1e3a', 'Bordeaux') };
  assert.equal(kitText('Rot greift an, Weiß verteidigt. ROT gegen WEISS. Rote Karte für Weiß-Spieler.', k),
    'Weiß greift an, Bordeaux verteidigt. WEISS gegen BORDEAUX. Rote Karte für Bordeaux-Spieler.');
  assert.equal(kitText('Rot', DEFAULT_KITS), 'Rot');
  const m = createMatch({ id: 't', seed: 1, kits: k });
  assert.equal(m.kits?.g.name, 'Bordeaux');
});

test('Trainingsplan: Standard zweimal täglich Montag bis Freitag, am Wochenende kein Training', () => {
  const sch = defaultSchedule();
  assert.equal(sch.flat().filter(Boolean).length, 10);
  const c = createClub(SAMPLE_SQUADS.h, 3);
  assert.equal(sessionsPerWeek(c), 10);
  assert.equal(daySessions(c, 0).length, 2);
  assert.equal(daySessions(c, 5).length, 0);
  const before = JSON.stringify(c.rt);
  trainDay(c, 5);
  assert.equal(JSON.stringify(c.rt), before, 'Samstag: keine Einheit, keine Werte-Änderung');
  c.schedule = sch.map(() => [true, true, true]);
  assert.equal(sessionsPerWeek(c), 21);
  assert.equal(daySessions(c, 6).length, 3);
});

test('Players to watch: abwechslungsreiche Beschreibungen statt Standardtext', () => {
  const s = createSeason(5), club = createClub(SAMPLE_SQUADS.h, 5);
  const texts = new Set<string>();
  for (const f of s.fixtures.filter(x => x.home === s.user || x.away === s.user).slice(0, 6)) {
    const pv = matchPreview(s, club, f.id);
    for (const w of [...pv.home.watch, ...pv.away.watch]) { assert.ok(!/einer der Besten/.test(w.why)); assert.ok(w.why.length > 25); texts.add(w.why); }
  }
  assert.ok(texts.size >= 20, `nur ${texts.size} verschiedene Texte`);
  const p = SAMPLE_SQUADS.h.players[9];
  assert.match(watchText(p, { rank: 1, overall: 80, tries: 0, points: 0, seed: 'x' }, 'best'), /^Der Star des Teams/);
  assert.match(watchText(p, { rank: 3, overall: 70, tries: 4, points: 20, seed: 'x' }, 'tries'), /4/);
  void nextUserFixture;
});

test('Scrum schieben: stabiles eigenes Scrum rollt nach vorn, alle rücken mit; höchstens zweimal', async () => {
  const { MatchEngine, SCRUM_PUSH_MAX, applyCommand, findPlayer } = await import('../src/index.ts');
  let rolled = 0, tried = 0;
  for (let seed = 1; seed <= 40 && tried < 12; seed++) {
    const m = createMatch({ id: 't', seed });
    const e = new MatchEngine(m);
    e.act(() => e.scrumGo(60, 30, 'h'));
    const s = e.s;
    if (!s.flags.scrumOpen) continue;
    tried++;
    const before = new Map(s.players.map(p => [p.id, p.x]));
    const r = applyCommand(s, { type: 'scrumPush' });
    const after = r.state;
    const h8 = findPlayer(after, 'h8'), dx = h8.x - before.get('h8')!;
    if (dx > 0.5) {
      rolled++;
      // Alle verschieben sich gleich weit: Hintermannschaft rückt nach, Verteidiger weichen zurück
      for (const id of ['h12', 'g12', 'g15']) assert.ok(Math.abs(findPlayer(after, id).x - before.get(id)! - dx) < 0.6, id);
      assert.equal(after.ball.held, 'h9');
      assert.ok(after.flags.scrumOpen);
    }
    if (after.flags.scrumOpen && (after.flags.scrumPushes ?? 0) >= SCRUM_PUSH_MAX) assert.throws(() => applyCommand(after, { type: 'scrumPush' }), /Use it/);
  }
  assert.ok(tried >= 5, `${tried}`);
  assert.ok(rolled >= 1, `${rolled}`);
});

test('Lineout: Die 10 steht versetzt zur 9, nicht direkt dahinter', async () => {
  const { lineoutFormation } = await import('../src/index.ts');
  const m = createMatch({ id: 't', seed: 1 });
  const f = lineoutFormation(50, 0, 'h', m.players, 7);
  assert.ok(Math.abs(f.h10.y - f.h9.y) >= 8, `${f.h9.y} ${f.h10.y}`);
});

test('Starke Hand und starker Fuß: Malus zur schwachen Seite, wächst mit der Weite', async () => {
  const { handOf, footOf, passSideMalus, kickSideMalus, passChance, SAMPLE_SQUADS: SQ, LEAGUE_TEAMS: LT, leagueSquad } = await import('../src/index.ts');
  const r = { name: 'X', hand: 'R' as const, foot: 'R' as const }, l = { name: 'Y', hand: 'L' as const, foot: 'L' as const }, b = { name: 'Z', hand: 'B' as const, foot: 'B' as const };
  // Heim spielt nach +x: links = kleineres y. Rechtshänder passt natürlich nach links
  assert.equal(passSideMalus(r, 'h', { x: 50, y: 40 }, { x: 48, y: 30 }), 0);
  const near = passSideMalus(r, 'h', { x: 50, y: 30 }, { x: 49, y: 35 }), far = passSideMalus(r, 'h', { x: 50, y: 30 }, { x: 48, y: 50 });
  assert.ok(near > 0 && far > near && far <= 1, `${near} ${far}`);
  assert.equal(passSideMalus(l, 'h', { x: 50, y: 30 }, { x: 48, y: 50 }), 0);
  assert.equal(passSideMalus(b, 'h', { x: 50, y: 30 }, { x: 48, y: 50 }), 0);
  // Gast spielt nach −x: Seiten gespiegelt
  assert.equal(passSideMalus(r, 'g', { x: 50, y: 30 }, { x: 52, y: 50 }), 0);
  // Kicks: gerade ohne Malus, schräg zur schwachen Seite mit Malus
  assert.equal(kickSideMalus(r, 'h', { x: 30, y: 35 }, { x: 70, y: 36 }), 0);
  assert.ok(kickSideMalus(r, 'h', { x: 30, y: 35 }, { x: 60, y: 65 }) > 0.5);
  assert.equal(kickSideMalus(r, 'h', { x: 30, y: 35 }, { x: 60, y: 5 }), 0);
  // Verteilung über viele Spieler: alle drei Arten kommen vor, Rechts überwiegt
  const all = [...SQ.h.players, ...LT.flatMap(t => leagueSquad(t.id, 'g').players)];
  const cnt = (f: (p: { name: string }) => string, v: string) => all.filter(p => f(p) === v).length;
  assert.ok(cnt(handOf, 'R') > cnt(handOf, 'L') && cnt(handOf, 'L') > 0 && cnt(handOf, 'B') > 0);
  assert.ok(cnt(footOf, 'R') > cnt(footOf, 'L') && cnt(footOf, 'B') > 0);
  void passChance;
});
