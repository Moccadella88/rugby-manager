import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_EVENTS, CALLUP_OVR, rollPlayerEvent, type EventCtx } from '../src/league/events.ts';
import { Rng } from '../src/rng.ts';

const base: EventCtx = { ovr: 60, form: 50, age: 25, tier: 1, starter: true, foreign: false, dis: 50, morale: 60 };
const fitsFor = (c: EventCtx) => (e: (typeof PLAYER_EVENTS)[number]) => !e.who || e.who(c);
const ids = (c: EventCtx) => { const r = new Rng(7), out = new Set<string>(); for (let i = 0; i < 3000; i++) out.add(rollPlayerEvent(r, fitsFor(c)).def.id); return out; };

test('Nationalmannschaft nur für starke Spieler in Form, in unteren Ligen noch stärker', () => {
  assert.ok(!ids({ ...base, ovr: 42, form: 35, tier: 3 }).has('callup'));
  assert.ok(!ids({ ...base, ovr: 80, form: 40, tier: 1 }).has('callup'), 'schlechte Form');
  assert.ok(ids({ ...base, ovr: 80, form: 65, tier: 1 }).has('callup'));
  assert.ok(!ids({ ...base, ovr: 80, form: 65, tier: 3 }).has('callup'), 'dritte Liga braucht mehr');
  assert.ok(ids({ ...base, ovr: CALLUP_OVR[2], form: 65, tier: 3 }).has('callup'));
});

test('Lob nur bei guter Form, Kritik nur bei schwacher, Heimweh nur für Ausländer', () => {
  assert.ok(!ids({ ...base, form: 40 }).has('praise'));
  assert.ok(ids({ ...base, form: 40 }).has('critic'));
  assert.ok(!ids({ ...base, form: 70 }).has('critic'));
  assert.ok(!ids(base).has('homesick'));
  assert.ok(ids({ ...base, foreign: true }).has('homesick'));
  assert.ok(!ids({ ...base, age: 19 }).has('wedding'));
});

test('Positive Presse- und Ehrungsereignisse wirken mindestens zwei Wochen', () => {
  for (const id of ['praise', 'callup', 'potm', 'sponsor', 'fanclub', 'charity']) {
    const e = PLAYER_EVENTS.find(x => x.id === id)!;
    assert.ok(e.days[0] >= 14, id);
  }
});
