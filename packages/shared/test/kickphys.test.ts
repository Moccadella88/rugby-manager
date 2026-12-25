import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOUNCE_BACK_MAX, bounceBase, bounceRoll, freeKickFormation, createMatch } from '../src/index.ts';
import { Rng } from '../src/rng.ts';

test('Aufsprung: nie weiter als 2,5 m zurück, hohe Kicks bleiben fast liegen, flache rollen weiter', () => {
  const r = new Rng(5), rnd = () => r.next();
  let maxBack = 0, high = 0, low = 0;
  for (let i = 0; i < 4000; i++) {
    const b = bounceRoll(0.5, bounceBase(40, 3), rnd);
    const back = -Math.cos(b.ang) * b.roll;
    if (back > maxBack) maxBack = back;
    high += bounceRoll(0.5, bounceBase(25, 4.2), rnd).roll;
    low += bounceRoll(0.5, bounceBase(45, 2.6), rnd).roll;
  }
  assert.ok(maxBack <= BOUNCE_BACK_MAX + 0.5, `zurück ${maxBack.toFixed(1)} m`);
  assert.ok(high / 4000 < 5, `Box-Kick rollt im Schnitt ${(high / 4000).toFixed(1)} m`);
  assert.ok(low / 4000 > high / 4000 * 1.5);
});

test('Penalty: Angreifer hinter der Marke, Flügel der Verteidigung an den Seitenlinien', () => {
  const s = createMatch({ id: 'p', seed: 3 });
  const home = s.players.filter(p => p.team === 'h'), k = { ...home.find(p => p.n === 10)!, x: 60, y: 30 };
  const f = freeKickFormation(k, home);
  for (const p of home) if (p.id !== k.id) assert.ok(f[p.id].x < 60, `${p.id} vor der Marke`);
  assert.ok(f.g11.y <= 6 && f.g14.y >= 64);
});

test('Kick-Minispiel: Je spitzer der Winkel, desto schmaler das Ziel', async () => {
  const { kickAim, kickResult, POST_HALF } = await import('../src/index.ts');
  const k = { kck: 2, tec: 2, rt: { tec: 70 } } as never;
  const front = kickAim(k, { x: 85, y: 35 }, { a: 0, s: 0 }), wide = kickAim(k, { x: 95, y: 6 }, { a: 0, s: 0 });
  assert.ok(Math.abs(front.half - POST_HALF) < 0.01 && front.angle === 90);
  assert.ok(wide.half < POST_HALF * 0.5 && wide.angle < 35, `${wide.half} ${wide.angle}`);
  // Leicht neben der Mitte: von vorn drin, von der Seite vorbei
  const aim = 1.5;
  assert.ok(kickResult(front, aim / front.spread).ok);
  assert.ok(!kickResult(wide, aim / wide.spread).ok);
});
