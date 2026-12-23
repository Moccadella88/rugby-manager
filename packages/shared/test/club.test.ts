import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daySessions, sessionLabel, setSlotUnit,
  SAMPLE_SQUADS, RuleError, STARTERS, createClub, trainWeek, afterMatch, matchSquad, checkFit, minutesFromLineup, defaultLineup,
  matchFreshLoss, restGain, capFactor, injuryRisk, talentHint, validateCustom, createMatch, lineupToTeam, teamBonus, SAMPLE_TEAMS, clubMatchData, clubTeam, regenMethod, DRILL_AREAS, trainDay, syncSquad, traitFits, type Club,
} from '../src/index.ts';

const club = () => createClub(SAMPLE_SQUADS.h, 7);

test('Verein: Talent liegt über dem aktuellen Wert und ist fest aus dem Namen', () => {
  const a = club(), b = club();
  assert.deepEqual(a.dev, b.dev);
  for (const p of a.squad.players) {
    const d = a.dev[p.id];
    assert.ok(d.age >= 19 && d.age <= 33);
    assert.ok(d.talent.str >= a.rt[p.id].str);
    assert.ok(/talent/i.test(talentHint(a, p.id)));
  }
});

test('Training: Werte steigen, am Talent-Deckel nicht mehr', () => {
  let c = club();
  const id = c.squad.players[0].id;
  const before = c.rt[id].str;
  c = { ...c, plan: 'preseason' };
  for (let i = 0; i < 4; i++) c = trainWeek(c);
  assert.ok(c.rt[id].str > before, 'Kraft steigt in der Vorbereitung');
  assert.ok(c.rt[id].str <= c.dev[id].talent.str);
  assert.equal(capFactor(80, 80), 0);
  assert.equal(c.week, 5);
  assert.ok(c.report && c.report.lines.length === c.squad.players.length);
});

test('Frische: Spiel kostet je nach Kondition, Ruhe gibt zurück', () => {
  assert.ok(matchFreshLoss(80, 40) > matchFreshLoss(80, 90));
  assert.equal(matchFreshLoss(40, 60), matchFreshLoss(80, 60) / 2);
  let c = club();
  const lu = defaultLineup(c.squad);
  c = afterMatch(c, minutesFromLineup(lu));
  const starter = c.dev[lu[0]], bench = c.dev[lu[STARTERS]];
  assert.ok(starter.injury || starter.fresh < 100);
  assert.equal(bench.fresh, 100);
  const d = { ...starter, kon: 50, age: 25 };
  assert.equal(restGain(d), 10);
  assert.ok(restGain({ ...d, age: 31 }) < 10);
});

test('Regeneration erholt besser als Spielvorbereitung', () => {
  let c = club();
  for (const id of Object.keys(c.dev)) c.dev[id].fresh = 50;
  const regen = trainWeek({ ...c, plan: 'regen' }), prep = trainWeek({ ...c, plan: 'matchprep' });
  const avg = (x: typeof c) => Object.values(x.dev).reduce((s, d) => s + d.fresh, 0) / Object.keys(x.dev).length;
  assert.ok(avg(regen) > avg(prep));
});

test('Regeneration: Maßnahmen reihum, Frische zurück, keine Werte, kein Minispiel', () => {
  let c = club();
  for (const id of Object.keys(c.dev)) c.dev[id].fresh = 50;
  const custom = { cond: 0, str: 0, speed: 0, contact: 0, ball: 0, kick: 0, set: 0, setplay: 0, pod: 0, regen: 5 };
  const r = trainDay({ ...c, plan: 'custom', custom }, 0), rest = trainDay({ ...c, schedule: c.schedule!.map(d => d.map(() => false)) as typeof c.schedule }, 0);
  const avg = (x: typeof c) => Object.values(x.dev).reduce((s, d) => s + d.fresh, 0) / Object.keys(x.dev).length;
  assert.ok(avg(r) > avg(rest), `Regeneration ${avg(r)} > Ruhe ${avg(rest)}`);
  const id = c.squad.players[0].id;
  assert.equal(r.rt[id].str, c.rt[id].str);
  assert.deepEqual([0, 1, 2, 3, 4].map(i => regenMethod(i).label), ['Aktive Regeneration', 'Wassergymnastik', 'Massage', 'Eisbad', 'Aktive Regeneration']);
  assert.ok(!DRILL_AREAS.includes('regen'));
});

test('Müdigkeit: Frische unter 70 % verringert Werte im Spiel', () => {
  const c = club();
  const p = c.squad.players[0];
  c.dev[p.id].fresh = 40;
  const m = matchSquad(c).players.find(x => x.id === p.id)!;
  assert.ok(m.spd < p.spd && m.str < p.str);
  c.dev[p.id].fresh = 80;
  assert.deepEqual(matchSquad(c).players.find(x => x.id === p.id), p);
});

test('Verletzung: Risiko steigt mit Müdigkeit, Verletzte dürfen nicht starten und kehren zurück', () => {
  const c = club();
  const d = c.dev[c.squad.players[0].id];
  assert.ok(injuryRisk({ ...d, fresh: 40 }, 0.04) > injuryRisk({ ...d, fresh: 100 }, 0.04));
  const lu = defaultLineup(c.squad);
  c.dev[lu[0]].injury = { what: 'Zerrung', weeks: 1 };
  assert.throws(() => checkFit(c, lu), RuleError);
  const next = trainWeek(c);
  assert.equal(next.dev[lu[0]].injury, null);
  assert.equal(next.dev[lu[0]].fresh, 70);
  checkFit(next, lu);
});

test('Eigene Verteilung: 1 bis 21 Einheiten', () => {
  assert.throws(() => validateCustom({ cond: 0, str: 0, speed: 0, contact: 0, ball: 0, kick: 0, set: 0, setplay: 0, pod: 0, regen: 0 }), RuleError);
  assert.throws(() => validateCustom({ cond: 12, str: 10, speed: 0, contact: 0, ball: 0, kick: 0, set: 0, setplay: 0, pod: 0, regen: 0 }), RuleError);
  assert.doesNotThrow(() => trainWeek({ ...club(), plan: 'custom', custom: { cond: 0, str: 0, speed: 0, contact: 0, ball: 0, kick: 0, set: 1, setplay: 2, pod: 2, regen: 0 } }));
});

test('Teamwerte: Standards, Set-Plays und Pod-Play steigen mit Training, sinken ohne und wirken als Bonus oder Malus', () => {
  let c: Club = { ...club(), plan: 'matchprep' };
  const s0 = c.sync, p0 = c.setplay, d0 = c.pod;
  for (let i = 0; i < 3; i++) c = trainWeek(c);
  assert.ok(c.sync > s0 && c.sync <= 100);
  assert.ok(c.setplay > p0 && c.pod > d0);
  let n: Club = { ...c, plan: 'preseason' };
  for (let i = 0; i < 4; i++) n = trainWeek(n);
  assert.ok(n.sync < c.sync && n.setplay < c.setplay && n.pod < c.pod, 'ohne Training verfallen die Teamwerte');
  assert.equal(teamBonus(50), 0);
  assert.equal(teamBonus(100), 1);
  assert.equal(teamBonus(1), -1);
  assert.equal(teamBonus(30), -0.4);
  const team = { ...lineupToTeam(matchSquad(c), defaultLineup(c.squad)), sync: c.sync, setplay: c.setplay, pod: c.pod };
  const s = createMatch({ id: 'x', seed: 1, teams: { h: team, g: SAMPLE_TEAMS.g } });
  assert.equal(s.team?.h.pod, c.pod);
  assert.equal(s.team?.g.setplay, 50);
});

test('Match-Übergabe: Vereinsdaten werden begrenzt, Verletzte abgelehnt, Müdigkeit wirkt', () => {
  const c = club();
  const lu = defaultLineup(c.squad);
  const data = clubMatchData(c);
  data.rt[lu[0]] = { ...data.rt[lu[0]], str: 999 };
  data.fresh[lu[1]] = 30;
  data.sync = 999;
  const t = clubTeam(c.squad, lu, data);
  assert.equal(t.sync, 100);
  assert.equal(t.players[0].rt?.str, 100);
  const plain = clubTeam(c.squad, lu, clubMatchData(c));
  assert.ok(t.players[1].spd < plain.players[1].spd);
  assert.throws(() => clubTeam(c.squad, lu, { ...data, injured: [lu[2]] }), RuleError);
});

test('Training als Minispiel: Faktor 0,9 bis 1,2 auf die Einheit, danach verbraucht', async () => {
  const { createClub, trainDay, setDrill, drillFactor, daySessions, sessionContent, SAMPLE_SQUADS } = await import('../src/index.ts');
  assert.equal(drillFactor(0), 0.9); assert.equal(drillFactor(1), 1.2); assert.equal(drillFactor(1 / 3), 1);
  const c0 = createClub(SAMPLE_SQUADS.h, 3);
  const dow = 0, ses = daySessions(c0, dow).find(x => sessionContent(c0, x.index).kind === 'team')!;
  const gain = (c: { rt: Record<string, Record<string, number>> }) => Object.values(c.rt).reduce((a, r) => a + Object.values(r).reduce((x, y) => x + y, 0), 0);
  const base = gain(c0);
  const plain = gain(trainDay(c0, dow)) - base;
  const hi = trainDay(setDrill(c0, dow, ses.index, 1), dow);
  const lo = trainDay(setDrill(c0, dow, ses.index, 0), dow);
  assert.ok(gain(hi) - base > plain, 'Bonus bringt mehr');
  assert.ok(gain(lo) - base < plain, 'Malus bringt weniger');
  assert.equal(Object.keys(hi.drills ?? {}).length, 0, 'verbraucht');
});

test('Fähigkeiten passen zu Position und Werten: kein Box-Kick-Spezialist in der Zweiten Reihe', () => {
  const c = createClub(SAMPLE_SQUADS.h, 3);
  const lock = c.squad.players.find(p => p.natural === 4)!;
  lock.traits = ['boxkick', 'jumper'];
  const fixed = syncSquad(c).squad.players.find(p => p.id === lock.id)!;
  assert.ok(!fixed.traits!.includes('boxkick'), `${fixed.traits}`);
  assert.equal(fixed.traits!.length, 2);
  for (const t of fixed.traits!) assert.ok(traitFits(t, { natural: fixed.natural, rt: fixed.rt, ht: fixed.ht }));
  assert.ok(!traitFits('boxkick', { natural: 9, rt: { kck: 25 } }));
  assert.ok(traitFits('boxkick', { natural: 9, rt: { kck: 60 } }));
  assert.ok(!traitFits('scrummer', { natural: 10 }));
});

test('Trainingstag: verschiedene Einheiten am selben Tag, Inhalt je Tageszeit wählbar', () => {
  const c = createClub(SAMPLE_SQUADS.h, 1);
  const mon = daySessions(c, 0).map(x => sessionLabel(c, x.index));
  assert.equal(mon.length, 2);
  assert.notEqual(mon[0], mon[1]);
  const c2 = setSlotUnit(c, 0, 2, 'kick');
  assert.equal(sessionLabel(c2, daySessions(c2, 0)[1].index), 'Kicken');
  assert.equal(sessionLabel(setSlotUnit(c2, 0, 2, null), daySessions(c2, 0)[1].index), mon[1]);
});

test('Trainingsplan aus Vorgabe: Tage, Einheiten, Spieltag frei; eigene Verteilung bis 21', async () => {
  const { presetSchedule, sessionsPerWeek, sessionContent, createClub, SAMPLE_SQUADS } = await import('../src/index.ts');
  const c0 = createClub(SAMPLE_SQUADS.h, 1);
  assert.equal(sessionsPerWeek({ ...c0, schedule: presetSchedule(7, 3) }), 21);
  const sch = presetSchedule(7, 2, [5]);
  assert.equal(sch[5].some(Boolean), false, 'kein Training am Spieltag');
  assert.equal(sessionsPerWeek({ ...c0, schedule: sch }), 12);
  assert.deepEqual(presetSchedule(5, 1).map(r => r[0]), [true, true, true, true, true, false, false]);
  const c = { ...c0, plan: 'custom' as const, schedule: presetSchedule(7, 3), custom: { cond: 7, str: 7, speed: 7, contact: 0, ball: 0, kick: 0, set: 0, setplay: 0, pod: 0, regen: 0 } };
  const kinds = Array.from({ length: 21 }, (_, i) => sessionContent(c, i));
  assert.ok(kinds.every(k => k.kind === 'team'));
  assert.equal(kinds.filter(k => k.kind === 'team' && k.unit === 'str').length, 7);
});

test('Talent: Maximalstärke, Stufen, vorgegebenes Talent', async () => {
  const { talentOf, talentLabel, newDev, overall } = await import('../src/index.ts');
  assert.equal(talentLabel(40), 'kein Talent'); assert.equal(talentLabel(55), 'etwas Talent'); assert.equal(talentLabel(80), 'viel Talent'); assert.equal(talentLabel(97), 'Megatalent');
  const a = club();
  for (const p of a.squad.players) { const t = talentOf(a, p.id); assert.ok(t.max >= t.now); assert.equal(t.hint === null, t.room < 2); }
  const p = { ...a.squad.players[0], pot: 88 };
  const n = newDev(p, 22);
  assert.ok(Math.abs(overall({ rt: n.dev.talent as never, natural: p.natural } as never) - 88) <= 1);
  const top = newDev({ ...p, pot: 40 }, 22);
  assert.deepEqual(Object.fromEntries(Object.keys(top.rt).map(k => [k, top.dev.talent[k as 'str']])), top.rt, 'Talent unter der Stärke: keine Luft');
});
