import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SQUADS, arcadeConfig, arcadeLevel, buyUpgrade, createClub, createFinances, createSeason, emptySave, finishShift, initialStadium, popularityOf, stadiumOf, weekLeft, ARCADE_WEEK_CAP } from '../src/index.ts';

test('Arcade: Stufen aus dem Hauptspiel, Wochengrenze, Verbesserungen', () => {
  const s = createSeason(7);
  const base = createClub(SAMPLE_SQUADS.h, 3);
  const fin = createFinances(base.squad, Object.fromEntries(Object.entries(base.dev).map(([id, d]) => [id, d.age])), s);
  const c = { ...base, fin };
  assert.equal(arcadeLevel(c, s, 'imbiss'), Math.min(3, stadiumOf(fin, s).level.catering));
  assert.equal(arcadeLevel(c, s, 'fest'), 0, 'ohne Festplatz kein Festzelt');
  assert.throws(() => finishShift(c, s, 'fest', { served: 5, missed: 0, coins: 10 }));
  // alter Stand ohne Festplatz: wird mit 0 ergänzt
  const old = { ...fin, stadium: { ...initialStadium(s), level: { ...initialStadium(s).level, fest: undefined as unknown as number } } };
  assert.equal(stadiumOf(old, s).level.fest, 0);
  // Angebot wächst mit der Gastronomie
  assert.deepEqual(arcadeConfig('imbiss', 1).items.map(i => i.id), ['fries', 'wurst']);
  assert.ok(arcadeConfig('imbiss', 3).items.some(i => i.id === 'pizza'));
  assert.equal(arcadeConfig('fest', 3).spots, 12);
  // Bonus: höchstens ARCADE_WEEK_CAP je Woche
  const p0 = popularityOf(c, s);
  const a = finishShift(c, s, 'imbiss', { served: 40, missed: 0, coins: 120 });
  assert.equal(a.pop, ARCADE_WEEK_CAP);
  assert.equal(popularityOf(a.club, s), Math.round((p0 + ARCADE_WEEK_CAP) * 10) / 10);
  const b = finishShift(a.club, s, 'imbiss', { served: 40, missed: 0, coins: 120 });
  assert.equal(b.pop, 0);
  assert.equal(b.club.arcade?.imbiss?.coins, 240);
  assert.equal(weekLeft(b.club, s, 'imbiss'), 0);
  // neue Woche: wieder Bonus
  const s2 = { ...s, date: new Date(Date.parse(`${s.date}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10) };
  assert.equal(weekLeft(b.club, s2, 'imbiss'), ARCADE_WEEK_CAP);
  // Verbesserungen kosten Taler
  const sv = buyUpgrade({ ...emptySave(), coins: 100 }, 'imbiss', 'carry');
  assert.equal(sv.up.carry, 1);
  assert.equal(sv.coins, 75);
  assert.throws(() => buyUpgrade(emptySave(), 'imbiss', 'helper'));
});

test('Parkplatz: erzeugte Plätze sind immer lösbar, Stufe aus den Parkplätzen', async () => {
  const { genLot, solvable, drive, arcadeConfig } = await import('../src/index.ts');
  for (let seed = 1; seed < 200; seed++) {
    const cfg = arcadeConfig('park', 1 + (seed % 4));
    const lot = genLot(cfg.lot.size, cfg.lot.cars, seed, cfg.lot.bus);
    assert.ok(lot.cars.length >= cfg.lot.cars * 0.7, `genug Autos (${lot.cars.length})`);
    assert.ok(solvable(lot), `Platz ${seed} lösbar`);
    assert.ok(lot.cars.some((_, i) => drive(lot, i).free));
  }
  assert.equal(arcadeConfig('park', 1, { time: 2 }).seconds, 110);
});
