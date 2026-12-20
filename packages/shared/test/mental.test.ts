import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MENTAL_KEYS, SAMPLE_SQUADS, SAMPLE_TEAMS, clubMatchData, clubTeam, createClub, defaultLineup, endWeek, foulFactor, handOf, handText,
  passSideMalus, ratingOf, runLine, syncSquad, trainDay, visionOf, findsSpace, type Club,
} from '../src/index.ts';

test('Mentale Werte: jeder Spieler hat Disziplin, Spielübersicht und Kreativität (1–100)', () => {
  for (const p of [...SAMPLE_TEAMS.h.players, ...SAMPLE_TEAMS.g.players]) for (const k of MENTAL_KEYS) {
    const v = ratingOf(p, k);
    assert.ok(v >= 1 && v <= 100, `${p.name} ${k} ${v}`);
  }
  // Der Fly-half liest das Spiel im Schnitt besser als ein Prop
  const avg = (n: number) => (ratingOf(SAMPLE_TEAMS.h.players[n - 1], 'vis') + ratingOf(SAMPLE_TEAMS.g.players[n - 1], 'vis')) / 2;
  assert.ok(avg(10) > avg(1));
  // Alte Spielstände ohne mentale Werte: 50
  assert.equal(ratingOf({ ...SAMPLE_TEAMS.h.players[0], rt: undefined, dis: undefined }, 'dis'), 50);
});

test('Disziplin: wenig Disziplin = mehr Fouls, viel Disziplin = weniger', () => {
  assert.ok(foulFactor(20) > 1.4 && foulFactor(59) === 1 && foulFactor(95) < 0.6);
  for (let d = 2; d <= 100; d++) assert.ok(foulFactor(d) <= foulFactor(d - 1));
});

test('Spielübersicht: Wer das Feld nicht liest, sieht die weite Lücke nicht', () => {
  const base = SAMPLE_TEAMS.h.players[12];
  const blind = { ...base, rt: { ...base.rt!, vis: 30, cre: 90 } }, seer = { ...base, rt: { ...base.rt!, vis: 95, cre: 90 } };
  assert.ok(visionOf(seer).sway > visionOf(blind).sway && visionOf(seer).view > visionOf(blind).view);
  // Ein Verteidiger steht 20 m voraus genau auf der Laufbahn: Nur wer weit schaut, weicht schon jetzt aus
  const from = { x: 50, y: 35 }, defs = [{ x: 70, y: 35 }];
  const a = runLine(from, 1, 8, defs, 'evade', 35, visionOf(blind)), b = runLine(from, 1, 8, defs, 'evade', 35, visionOf(seer));
  assert.equal(a.y, 35);
  assert.ok(Math.abs(b.y - 35) > 2, `blind ${a.y}, Übersicht ${b.y}`);
  assert.ok(findsSpace(seer) > findsSpace(blind));
});

test('Kreativität: kreative Spieler laufen eher schräg in die Lücke, wenig Kreativität macht den Laufweg ungenau', () => {
  const base = SAMPLE_TEAMS.h.players[12];
  const dull = visionOf({ ...base, rt: { ...base.rt!, vis: 70, cre: 30 } }), art = visionOf({ ...base, rt: { ...base.rt!, vis: 70, cre: 95 } });
  assert.ok(art.cross < dull.cross);
  assert.ok(dull.noise > 0 && art.noise === 0);
});

test('Schwache Seite: Einzeltraining gleicht die schwache Hand an, der Malus sinkt bis auf 0', () => {
  let c: Club = createClub(SAMPLE_SQUADS.h, 5);
  const p = c.squad.players.find(x => handOf(x) !== 'B')!;
  const from = { x: 50, y: 35 }, weakTo = { x: 48, y: handOf(p) === 'R' ? 50 : 20 };
  const m0 = passSideMalus(p, 'h', from, weakTo);
  assert.ok(m0 > 0);
  c.individual[p.id] = { kind: 'program', id: 'weakhand' };
  for (let w = 0; w < 3; w++) { for (let d = 0; d < 7; d++) c = trainDay(c, d); c = endWeek(c); }
  const w1 = c.dev[p.id].weak!.hand;
  assert.ok(w1 > 0, 'Fortschritt nach drei Wochen');
  const q = c.squad.players.find(x => x.id === p.id)!;
  assert.ok(passSideMalus(q, 'h', from, weakTo) < m0);
  assert.match(handText(q), /%\)$/);
  // Im Match kommt der Ausgleich an
  for (const d of Object.values(c.dev)) d.injury = null;
  const team = clubTeam(SAMPLE_SQUADS.h, defaultLineup(SAMPLE_SQUADS.h), clubMatchData(c));
  const inMatch = [...team.players, ...(team.bench ?? [])].find(x => x.name === p.name);
  if (inMatch) assert.equal(inMatch.weak?.hand, w1);
  // Voll angeglichen: beidhändig, kein Malus mehr
  c.dev[p.id].weak!.hand = 100;
  c = syncSquad(c);
  const full = c.squad.players.find(x => x.id === p.id)!;
  assert.equal(handOf(full), 'B');
  assert.equal(passSideMalus(full, 'h', from, weakTo), 0);
});

test('Feldposition: zwischen Mittellinie und 22 ab der Mittellinie gezählt, in der 22 als Abstand zur Mallinie', async () => {
  const { fieldPos } = await import('../src/index.ts');
  assert.equal(fieldPos(60), 'an der Mittellinie');
  assert.equal(fieldPos(48), '12 m in der Hälfte von Rot');
  assert.equal(fieldPos(32), 'an der 22-m-Linie von Rot');
  assert.equal(fieldPos(20), '10 m vor dem Malfeld von Rot');
  assert.equal(fieldPos(100), '10 m vor dem Malfeld von Weiß');
  assert.equal(fieldPos(75), '15 m in der Hälfte von Weiß');
});
