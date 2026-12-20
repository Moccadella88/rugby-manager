import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_STYLE, MARK_LINE, OPP_22, createMatch, kickChance, kickTarget, liveStyle, penaltyChoice, pickKick, zoneOf } from '../src/index.ts';

test('Kicken nach Feldzone: eigene 22 befreien, gegnerische Hälfte selten', () => {
  assert.equal(zoneOf('h', 25), 'own22');
  assert.equal(zoneOf('g', 95), 'own22');
  assert.equal(zoneOf('h', 95), 'opp22');
  const p = (z: Parameters<typeof kickChance>[0]) => kickChance(z, 0, DEFAULT_STYLE, false);
  assert.ok(p('own22') > p('ownHalf') && p('ownHalf') > p('oppHalf') && p('oppHalf') > p('opp22'));
  // Viele Phasen ohne Raumgewinn: in der eigenen Hälfte steigt die Kick-Lust, in der gegnerischen nicht
  assert.ok(kickChance('ownHalf', 8, DEFAULT_STYLE, false) > p('ownHalf'));
  assert.equal(kickChance('oppHalf', 8, DEFAULT_STYLE, false), p('oppHalf'));
  // Offenes Hinterfeld: taktischer Kick in den freien Raum
  assert.ok(kickChance('oppHalf', 0, DEFAULT_STYLE, true) > p('oppHalf') * 3);
  // Taktik Raumgewinn kickt mehr als Ballbesitz
  assert.ok(kickChance('ownHalf', 0, { kicking: 'territory', risk: 'normal' }, false) > kickChance('ownHalf', 0, { kicking: 'possession', risk: 'normal' }, false));
});

test('Mark-Risiko: lange Kicks landen vor der gegnerischen 22, in der 22 nur Grubber und Cross-Kick', () => {
  let u = 0; const rnd = () => (u = (u + 0.37) % 1);
  for (let i = 0; i < 30; i++) {
    for (const k of ['long', 'box'] as const) {
      assert.ok(kickTarget(k, 'h', { x: 60, y: 35 }, { side: 8 }, rnd).x <= OPP_22 - 2);
      assert.ok(kickTarget(k, 'g', { x: 60, y: 35 }, { side: 8 }, rnd).x >= MARK_LINE + 2);
    }
    assert.ok(['grubber', 'cross'].includes(pickKick('opp22', DEFAULT_STYLE, false, { n: 10 }, i / 30)));
  }
  assert.equal(pickKick('own22', DEFAULT_STYLE, false, { n: 10 }, 0.1), 'touch');
});

test('Spielstand und Restzeit: Rückstand kurz vor Schluss = Ballbesitz und Lineout statt drei Punkte', () => {
  const s = createMatch({ id: 't', seed: 1, minutes: 80 });
  s.clock = { minutes: 80, half: 2, ms: 78 * 60000, over: false };
  s.score = { h: 10, g: 17 };
  assert.equal(liveStyle(DEFAULT_STYLE, s, 'h').kicking, 'possession');
  assert.notEqual(penaltyChoice(s, 'h', 'opp22', 20, DEFAULT_STYLE), 'goal');
  s.score = { h: 17, g: 15 };
  assert.equal(liveStyle(DEFAULT_STYLE, s, 'h').kicking, 'territory');
  s.clock.ms = 20 * 60000; s.score = { h: 0, g: 0 };
  assert.equal(penaltyChoice(s, 'h', 'opp22', 20, DEFAULT_STYLE), 'goal');
  assert.equal(penaltyChoice(s, 'h', 'ownHalf', 55, DEFAULT_STYLE), 'touch');
});

test('Ruck: schnelle Unterstützung gibt Bonus, späte Unterstützung Malus', async () => {
  const { raceBonus, RACE_MAX } = await import('../src/match/engine.ts');
  assert.ok(raceBonus({ tA: 0.5, tD: 1.5 }) > 0);
  assert.ok(raceBonus({ tA: 1.6, tD: 1.0 }) < 0);
  assert.equal(raceBonus({ tA: 0, tD: 9 }), RACE_MAX);
});

test('Befreiungskick: meist weit ins Aus, ohne Jäger kein hoher Kick kurz vor der gegnerischen 22', () => {
  let touch = 0;
  for (let i = 0; i < 100; i++) if (pickKick('own22', DEFAULT_STYLE, false, { n: 10 }, i / 100) === 'touch') touch++;
  assert.ok(touch >= 75);
  const t = kickTarget('touch', 'h', { x: 25, y: 20 }, { side: 8 }, () => 0.5);
  assert.ok(t.y < -4, 'weit ins Publikum, kein schneller Einwurf');
  for (let i = 0; i < 20; i++) {
    const k = pickKick('oppHalf', DEFAULT_STYLE, false, { n: 10 }, i / 20, 70, false);
    assert.equal(k, 'grubber');
  }
});
