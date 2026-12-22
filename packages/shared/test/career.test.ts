import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSES, advanceDay, bookCourse, careerOffers, clubNeed, createManager, dueFixture, mgrEffects, negotiate, offerValue, profileScore, recordUserResult, takeJob, teamById, type Manager } from '../src/index.ts';

const mk = (bg: Manager['bg'] = 'teacher', extra = {}) => createManager({ name: 'Alex Test', nat: 'de', age: 40, bg, extra }, '2026-08-01');

test('Managerprofil: Werdegang, freie Punkte, Wirkung', () => {
  const m = mk('analyst', { tactics: 10, training: 10 });
  assert.equal(m.skills.tactics, 70);
  assert.throws(() => mk('analyst', { tactics: 11 }), /höchstens 10/);
  assert.throws(() => mk('analyst', { tactics: 10, training: 10, media: 5 }), /20 freie Punkte/);
  const fx = mgrEffects(m);
  assert.ok(fx.train('setplay') > fx.train('kick'), 'Taktiker: Spielzüge stärker');
  assert.ok(mgrEffects({ ...m, skills: { ...m.skills, negotiation: 90 } }).deal < 1);
});

test('Lehrgang: kostet Privatgeld, wirkt nach Ende, Voraussetzungen', () => {
  let m = mk();
  assert.throws(() => bookCourse(m, { date: '2026-08-01' }, 'lic-b'), /erst nach/);
  const b = bookCourse(m, { date: '2026-08-01' }, 'lic-c');
  assert.equal(b.mgr.money, m.money - COURSES[0].cost);
  assert.ok(b.mgr.course);
  m = b.mgr;
  // Ablauf über die Saison
  const { season, club } = takeJob(m, careerOffers(m, '2026-07-20', 1)[0], null, 3);
  let s = season, c = club;
  for (let i = 0; i < 6; i++) { const d = advanceDay(s, c); s = d.season; c = d.club; }
  assert.ok(!c.mgr!.course, 'Lehrgang beendet');
  assert.ok(c.mgr!.done.includes('lic-c'));
  assert.ok(c.mgr!.skills.training > m.skills.training + 3);
});

test('Angebote nach Profil und Verhandlung', () => {
  const rookie = mk(), pro = mk('player', { leadership: 10, media: 10 });
  const ro = careerOffers({ ...rookie, rep: 5 }, '2026-07-01', 7), po = careerOffers({ ...pro, rep: 70 }, '2026-07-01', 7);
  assert.ok(ro.length >= 3 && po.length >= 3);
  const avg = (os: typeof ro) => os.reduce((a, o) => a + clubNeed(o.club), 0) / os.length;
  assert.ok(avg(po) > avg(ro), 'Bekannter Manager bekommt größere Vereine');
  assert.ok(profileScore({ ...pro, rep: 70 }) > profileScore({ ...rookie, rep: 5 }));
  const o = ro[0];
  const fair = negotiate(rookie, o, { salary: o.salary, years: 2, bonus: o.bonus });
  assert.ok(fair.ok);
  let cur = o, res;
  for (let i = 0; i < 3; i++) { res = negotiate(rookie, cur, { salary: o.salary * 1.5, years: 2, bonus: { title: o.bonus.title * 2, cup: o.bonus.cup, goal: o.bonus.goal * 2 } }); cur = res.offer; if (cur.closed) break; }
  assert.ok(cur.closed, 'Zu gierig: Angebot zurückgezogen');
  assert.ok(offerValue(100, { title: 10, cup: 0, goal: 0 }) > 100);
});

test('Präsidium: Niederlagenserie führt zur Entlassung, neuer Verein während der Saison', () => {
  const m = mk();
  const o = careerOffers(m, '2026-07-20', 5)[0];
  let { season: s, club: c } = takeJob(m, { ...o, focus: 'sport' }, null, 9);
  assert.equal(c.mgr!.job!.club, o.club);
  let guard = 0;
  while (!c.mgr!.job!.fired && guard++ < 400 && !s.champion) {
    const f = dueFixture(s);
    if (f) { s = recordUserResult(s, c, f.id, f.home === s.user ? { h: 3, a: 40, th: 0, ta: 6 } : { h: 40, a: 3, th: 6, ta: 0 }); continue; }
    const d = advanceDay(s, c); s = d.season; c = d.club;
  }
  assert.ok(c.mgr!.job!.fired, 'entlassen');
  assert.ok(s.events.some(e => e.title === 'Das Präsidium ist unzufrieden'));
  assert.throws(() => advanceDay(s, c), /entlassen/);
  const offers = c.mgr!.job!.offers;
  assert.ok(offers.length >= 1 && offers.every(x => x.club !== s.user));
  const n = takeJob(c.mgr!, offers[0], s, 11);
  assert.equal(n.season.user, offers[0].club);
  assert.ok(n.season.date >= s.date, 'neuer Verein auf das heutige Datum vorgespult');
  assert.equal(n.club.mgr!.career.length, 2);
  assert.equal(n.club.mgr!.career[0].left, 'entlassen');
  assert.ok(n.club.mgr!.career[0].games >= 6);
  assert.ok(teamById(n.season.user));
});

test('Alte Spielstände bekommen ein Standardprofil', async () => {
  const { mgrOf, createSeason, createClub, SAMPLE_SQUADS } = await import('../src/index.ts');
  const s = createSeason(1), m = mgrOf(createClub(SAMPLE_SQUADS.h, 1), s);
  assert.ok(m.salary > 0 && m.career.length === 1);
});
