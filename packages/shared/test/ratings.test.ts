import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_SQUADS, lineupToTeam, Rng, applyCommand, autoStep, commentate, createMatch, emptyPStats, matchRating, posGroup, ratingFactors, type MatchState, type TickerLine } from '../src/index.ts';

test('Bewertung: ohne Aktion 6,0, Grenzen 1 bis 10, positionsabhängige Gewichte', () => {
  assert.equal(matchRating(undefined, 7), 6);
  assert.equal(matchRating(emptyPStats(), 7), 6);
  const tk = { ...emptyPStats(), tackles: 8 };
  // Ein Tackle zählt für den Flanker mehr als für den Außen
  assert.ok(matchRating(tk, 7) > matchRating(tk, 11));
  // Ein Fehlkick schadet, ein präziser Kick zählt für den Verbinder mehr als für den Pfeiler
  const k = { ...emptyPStats(), kicks: 6, kicksGood: 6 };
  assert.ok(matchRating(k, 10) > matchRating(k, 1));
  // Gewonnene Scrums zählen für die erste Reihe, nicht für die Backs
  const sc = { ...emptyPStats(), scrumsWon: 6 };
  assert.ok(matchRating(sc, 3) > 6 && matchRating(sc, 13) === 6);
  // Fehler und Karten drücken die Note
  assert.ok(matchRating({ ...emptyPStats(), errors: 3, yellow: 1 }, 12) < 5);
  // Extreme bleiben in den Grenzen
  assert.equal(matchRating({ ...emptyPStats(), tries: 30 }, 14), 10);
  assert.equal(matchRating({ ...emptyPStats(), red: 5, errors: 20 }, 14), 1);
  assert.deepEqual(['front', 'lock', 'back', 'nine', 'ten', 'centre', 'three'], [1, 4, 7, 9, 10, 13, 15].map(posGroup));
  // Begründung: Beiträge nach Größe sortiert
  const f = ratingFactors({ ...emptyPStats(), tackles: 10, missed: 1 }, 6);
  assert.equal(f[0].key, 'tackles');
  assert.ok(f.some(x => x.key === 'missed' && x.pts < 0));
});

const play = (seed: number, minutes = 20): { s: MatchState; lines: TickerLine[] } => {
  let s = createMatch({ id: 't', seed, minutes });
  const r = new Rng(seed * 3), lines: TickerLine[] = [];
  for (let n = 0; n < 3000 && !s.clock?.over; n++) {
    const res = applyCommand(s, autoStep(s, r));
    lines.push(...commentate(res.events, s, res.state, 0, 'text'));
    s = res.state;
  }
  return { s, lines };
};

test('Spielerstatistik: Zähler passen zu den Teamwerten, Try-Punkte beim Ableger', () => {
  const { s } = play(5);
  const ps = s.stats!.players!;
  const ids = (t: 'h' | 'g') => [...s.players.filter(p => p.team === t).map(p => p.id), ...(s.bench?.[t] ?? []).filter(b => b.out).map(b => b.id)];
  for (const t of ['h', 'g'] as const) {
    const sum = (k: 'tries' | 'tackles' | 'carries') => ids(t).reduce((a, id) => a + (ps[id]?.[k] ?? 0), 0);
    assert.equal(sum('tries'), s.stats![t].tries);
    assert.equal(sum('tackles'), s.stats![t].tackles);
    assert.equal(sum('carries'), s.stats![t].carries);
  }
  const pts = Object.values(ps).reduce((a, p) => a + p.points, 0);
  assert.equal(pts, s.score.h + s.score.g);
});

test('Wechsel: Der Ausgewechselte behält seine Zahlen, der Neue startet bei null', () => {
  let s = createMatch({ id: 't', seed: 8, minutes: 40, teams: { h: lineupToTeam(SAMPLE_SQUADS.h), g: lineupToTeam(SAMPLE_SQUADS.g) } });
  const r = new Rng(4);
  for (let n = 0; n < 60; n++) s = applyCommand(s, autoStep(s, r)).state;
  const before = structuredClone(s.stats!.players!.h7 ?? null);
  const bench = s.bench!.h.find(b => !b.used && !b.out)!;
  s = applyCommand(s, { type: 'sub', slot: 'h7', bench: bench.id }).state;
  for (let n = 0; n < 200 && !s.subs?.length; n++) s = applyCommand(s, autoStep(s, r)).state;
  assert.ok(s.subs?.length);
  const out = s.bench!.h.find(b => b.out)!;
  if (before) assert.ok((s.stats!.players![out.id]?.tackles ?? 0) >= before.tackles);
  assert.equal(s.players.find(p => p.id === 'h7')!.name, bench.name);
});

test('Liveticker-Textmodus: Spielzüge mit Namen und Leistungskommentare mit Note', () => {
  const { s, lines } = play(3, 30);
  const names = s.players.map(p => p.name);
  const plays = lines.filter(l => l.kind === 'play');
  assert.ok(plays.length > 30);
  assert.ok(plays.filter(l => names.some(n => l.text.includes(n))).length / plays.length > 0.9);
  assert.ok(lines.some(l => l.kind === 'form' && /Note \d+,\d/.test(l.text)));
  assert.ok(lines.some(l => l.kind === 'form' && /Spieler des Spiels/.test(l.text)));
});
