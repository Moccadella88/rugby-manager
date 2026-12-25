import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, autoStep, commentate, createMatch, Rng } from '../src/index.ts';

test('Textticker fasst Passketten zusammen: kein Pass-für-Pass, Ziel und Ende in einem Satz', () => {
  let s = createMatch({ id: 't', seed: 5, minutes: 20 }); const r = new Rng(9); let quiet = 0; const out: string[] = [];
  for (let n = 0; n < 3000 && !s.clock?.over; n++) { const res = applyCommand(s, autoStep(s, r)); const l = commentate(res.events, s, res.state, quiet, 'text'); quiet = l.length ? 0 : quiet + 1; out.push(...l.map(x => x.text)); s = res.state; }
  assert.ok(!out.some(t => /der Ball läuft über .*, .* zu /.test(t)), 'keine Namenskette mehr');
  assert.ok(out.some(t => /landet .*, der nach \d+ m zu Fall gebracht wird|landet .*, der sofort gestellt wird/.test(t)));
  assert.ok(!out.some(t => /bricht durch den Tackle von \S+\. \S+ \(\d+\) bricht durch den Tackle/.test(t)));
});
