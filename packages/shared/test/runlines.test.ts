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

test('Ruck: Abwehrlinie flach an der Abseitslinie, Flügel und Schlussmann decken hinten, Angriff gestaffelt', async () => {
  const { ruckFormation, aiRuckFormation, OFFSIDE_GAP, COVER_DEPTH } = await import('../src/index.ts');
  for (const by of [20, 35, 50]) {
    const f = ruckFormation(60, by);
    const line = Object.entries(f).filter(([id]) => id[0] === 'g' && !['g1', 'g2', 'g3', 'g9', 'g15'].includes(id) && f[id].x < 70);
    for (const [id, p] of line) assert.ok(Math.abs(p.x - (60 + OFFSIDE_GAP)) < 0.01, `${id} steht gerade an der Abseitslinie`);
    // Die 9 steht als Wächter direkt hinter dem Ruck, onside hinter der Abseitslinie
    assert.ok(f.g9.x > 60 + OFFSIDE_GAP && f.g9.x < 60 + OFFSIDE_GAP + 4 && Math.abs(f.g9.y - by) < 3);
    const deep = ['g11', 'g14'].filter(id => f[id].x >= 60 + COVER_DEPTH - 0.01);
    assert.equal(deep.length, 1, 'ein Flügel deckt hinten ab');
    assert.ok(f.g15.x > 80);
    // Angreifer stehen alle hinter dem Ball (onside und anspielbar)
    for (const [id, p] of Object.entries(f)) if (id[0] === 'h' && !['h9'].includes(id)) assert.ok(p.x <= 60.7, `${id} hinter dem Ball`);
    const m = aiRuckFormation(60, by);
    assert.equal(['h11', 'h14'].filter(id => m[id].x <= 60 - COVER_DEPTH + 0.01).length, 1);
  }
});
