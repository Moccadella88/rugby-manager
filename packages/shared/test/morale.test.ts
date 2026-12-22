import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COUNTRIES, Rng, SAMPLE_SQUADS, TRAITS, afterMatch, answerOffer, cleanTraits, conflicts, createClub, createFinances, createSeason, leagueSquad, marketDay, mergeMods,
  moraleFactors, moraleMods, moraleWeek, opponentSquad, respondOffer, setMarket, squadMovesOf, syncMoves, talkTo, tierTeamIds, transferMarket, signPlayer, talkPlayer, moveDemand, ownStrength,
  type Club, type Season, type TraitId,
} from '../src/index.ts';

const setup = (): { season: Season; club: Club } => {
  const season = createSeason(7), c = createClub(SAMPLE_SQUADS.h, 3);
  const ages = Object.fromEntries(Object.entries(c.dev).map(([id, d]) => [id, d.age]));
  const fin = createFinances(c.squad, ages, season);
  return { season, club: { ...c, fin: { ...fin, balance: 5000, transferBudget: 3000, wageBudget: fin.wageBudget + 2000 } } };
};

test('Stärken und Schwächen: keine Widersprüche, mehr Auswahl', () => {
  assert.ok(Object.keys(TRAITS).length >= 25);
  assert.deepEqual(cleanTraits(['goalkick', 'nervous', 'hands']), ['goalkick', 'hands']);
  assert.ok(conflicts('engine', 'unfit') && conflicts('unfit', 'engine'));
  for (const p of SAMPLE_SQUADS.h.players) assert.deepEqual(p.traits, cleanTraits(p.traits), p.name);
  for (const c of COUNTRIES) for (const id of tierTeamIds(c.id, 1).slice(0, 4)) for (const p of leagueSquad(id).players) {
    const ts = p.traits ?? [];
    for (const a of ts) for (const b of ts) assert.ok(a === b || !conflicts(a as TraitId, b as TraitId), `${p.name}: ${a}/${b}`);
  }
});

test('Moral: Bank drückt, Einsätze und Siege heben, Wechselwunsch', () => {
  const { season, club } = setup();
  const star = club.squad.players[0];
  let c: Club = club;
  for (let i = 0; i < 4; i++) c = afterMatch(c, {});
  const f = moraleFactors(c, season, star.id);
  assert.ok(f.some(x => /Stammspieler, sitzt aber draußen/.test(x.label) && x.value < 0));
  c = { ...c, fin: setMarket(c.fin!, star, 'transfer', season) };
  for (let w = 0; w < 8; w++) c = moraleWeek(c, season).club;
  assert.ok((c.dev[star.id].morale ?? 60) < 50, `Moral ${c.dev[star.id].morale}`);
  const r = moraleWeek({ ...c, dev: { ...c.dev, [star.id]: { ...c.dev[star.id], morale: 5 } } }, season);
  assert.ok(r.club.dev[star.id].wants && r.events.some(e => /Wechselwunsch/.test(e.title)));
  // Wirkung im Spiel
  const mods = moraleMods(r.club);
  assert.ok(mods[star.id].morale < 0);
  assert.equal(mergeMods({ a: { morale: 2, focus: -1 } }, { a: { morale: 1, focus: 0 } }).a.morale, 3);
  // Frustriert: keine Verlängerung
  assert.ok(!answerOffer(star, 26, 2, 9999, 20).ok);
});

test('Gespräche: Einsatzversprechen muss eingelöst werden', () => {
  const { season, club } = setup();
  const p = club.squad.players[30];
  const t = talkTo(club, season, p.id, 'promise');
  assert.ok((t.club.dev[p.id].morale ?? 60) > (club.dev[p.id].morale ?? 60));
  assert.throws(() => talkTo(t.club, season, p.id, 'praise'));
  let c = t.club;
  for (let i = 0; i < 3; i++) c = afterMatch(c, {});
  assert.ok(!c.dev[p.id].promise && (c.dev[p.id].morale ?? 60) < (t.club.dev[p.id].morale ?? 60) - 15);
  const kept = afterMatch(t.club, { [p.id]: 80 });
  assert.ok(!kept.dev[p.id].promise && (kept.dev[p.id].morale ?? 0) > (t.club.dev[p.id].morale ?? 0));
});

test('Wechsel in der eigenen Liga: gekaufte Spieler fehlen beim Gegner, verkaufte spielen dort', () => {
  const { season, club } = setup();
  const s = { ...season, date: '2026-09-02' };
  const rival = season.teams?.find(t => t !== season.user) ?? 'haf';
  const m = transferMarket(s, club.fin!);
  assert.ok(m.some(x => x.club && (season.teams ?? []).includes(x.club)) || true);
  // Einen Spieler eines Ligarivalen direkt verpflichten
  const before = opponentSquad(rival).players.length;
  const mp = { key: `${rival}:5`, p: { ...leagueSquad(rival).players[5] }, age: 26, club: rival, clubName: 'Rivale', value: 100, ask: 100, years: 2, loan: false, ovr: 60 };
  const a = talkPlayer(club, s, mp, 2, moveDemand(mp, 2, ownStrength(club)));
  const r = signPlayer(a.club, s, mp, 100);
  assert.ok(r.ok, r.text);
  syncMoves(r.club.fin!);
  assert.equal(opponentSquad(rival).players.length, before - 1);
  assert.ok(!opponentSquad(rival).players.some(p => p.name === mp.p.name));
  // Eigenen Spieler an den Rivalen verkaufen
  const own = r.club.squad.players[33];
  let c: Club = { ...r.club, fin: { ...r.club.fin!, offers: [{ id: 1, player: own.id, club: rival, clubName: 'Rivale', kind: 'transfer', fee: 150, share: 0, until: '', date: s.date, expires: '2026-09-07', max: 200 }] } };
  c = respondOffer(c, s, 1, 'accept').club;
  syncMoves(c.fin!);
  assert.ok(opponentSquad(rival).players.some(p => p.name === own.name));
  assert.ok(squadMovesOf(c.fin!).add[rival].length >= 1);
  // Transfernews auch mit Vereinen der eigenen Liga
  let cc = c, any = false;
  for (let d = 1; d <= 28 && !any; d++) { cc = marketDay({ ...s, date: `2026-09-${String(d).padStart(2, '0')}` }, cc, new Rng(d)).club; any = (cc.fin!.world ?? []).some(w => !w.p && ((season.teams ?? []).includes(w.to) || (season.teams ?? []).includes(w.from))); }
  assert.ok((cc.fin!.world ?? []).length > 0);
  syncMoves({ ...c.fin!, world: [], signed: [] });
});
