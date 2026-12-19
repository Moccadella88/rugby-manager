import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, lineoutFormation, runLine, runStyle, scrumFormation } from '../src/index.ts';

test('Laufwege: Backs suchen die Lücke, Stürmer laufen den Verteidiger an', () => {
  assert.equal(runStyle({ n: 12 }), 'evade');
  assert.equal(runStyle({ n: 4 }), 'seek');
  const from = { x: 50, y: 35 }, defs = [{ x: 56, y: 35 }, { x: 56, y: 27 }];
  const back = runLine(from, 1, 8, defs, 'evade');
  const fwd = runLine(from, 1, 8, defs, 'seek');
  // Der Back weicht dem Verteidiger direkt vor ihm aus, zur Seite ohne Gegner
  assert.ok(back.y > 37, `Back läuft in die Lücke: ${back.y}`);
  // Der Stürmer läuft direkt auf den nächsten Verteidiger zu
  assert.ok(Math.abs(fwd.y - 35) < 0.5, `Stürmer sucht den Kontakt: ${fwd.y}`);
  assert.ok(Math.abs(Math.hypot(back.x - 50, back.y - 35) - 8) < 0.01);
  // Ohne Gegner vor sich: geradeaus
  assert.deepEqual(runLine(from, -1, 8, [{ x: 70, y: 35 }], 'evade'), { x: 42, y: 35 });
});

test('Standards: Hintermannschaft nutzt fast die ganze Breite, Verteidigung 1 gegen 1', () => {
  for (const y of [15, 35, 55]) {
    const f = scrumFormation(60, y, 'h');
    const ys = [10, 11, 12, 13, 14].map(n => f['h' + n].y);
    assert.ok(Math.max(...ys) - Math.min(...ys) >= 42, `Scrum bei y=${y}: Breite ${Math.max(...ys) - Math.min(...ys)}`);
    for (const n of [10, 11, 12, 13, 14]) assert.ok(Math.abs(f['h' + n].y - f['g' + n].y) < 0.01, `Nr. ${n} steht 1 gegen 1`);
  }
  const s = createMatch({ id: 't', seed: 3 });
  const lo = lineoutFormation(60, 0, 'h', s.players);
  assert.ok(lo.h14.y >= 60 && lo.g14.y >= 60, 'Flügel an der gegenüberliegenden Seitenlinie');
});
