import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SAMPLE_SQUADS, createClub, createFinances, createSeason, advanceDay, addDays, addPlan, cancelPlan, checkPlan, planDays, plannedOn, spiritOf,
  isUserFixture, RuleError, requestSponsorOffers, acceptSponsor, counterSponsor, slotValue, sponsorIncome, slotStatus, sponsorsOf, incomeForecast,
  moraleFactors, type Club, type Season,
} from '../src/index.ts';

const setup = () => {
  const season = createSeason(7), club0 = createClub(SAMPLE_SQUADS.h, 3);
  const ages = Object.fromEntries(Object.entries(club0.dev).map(([id, d]) => [id, d.age]));
  const club: Club = { ...club0, fin: createFinances(club0.squad, ages, season) };
  return { season, club };
};
/** Freier Zeitraum ohne eigenes Spiel ab einem Datum */
function freeFrom(s: Season, from: string, len: number): string {
  let d = from;
  for (;;) {
    const days = Array.from({ length: len }, (_, i) => addDays(d, i));
    if (!days.some(x => s.fixtures.some(f => f.date === x && isUserFixture(s, f)))) return d;
    d = addDays(d, 1);
  }
}

test('Jahresplan: Lager mit Reisetagen, nicht an Spieltagen, nicht doppelt, Weihnachtsfeier nur im Winter', () => {
  const { season } = setup();
  const start = freeFrom(season, addDays(season.date, 1), 6);
  const chk = checkPlan(season, 'camp', 'south', start, 4);
  assert.deepEqual(chk.days.map(d => d.role), ['out', 'camp', 'camp', 'camp', 'camp', 'back']);
  assert.ok(chk.cost > 0);
  const fx = season.fixtures.find(f => isUserFixture(season, f))!;
  assert.throws(() => checkPlan(season, 'event', 'teamnight', fx.date), RuleError);
  assert.throws(() => checkPlan(season, 'event', 'xmas', start), RuleError);
  const s2 = addPlan(season, 'camp', 'south', start, 4);
  assert.throws(() => checkPlan(s2, 'event', 'fanclub', addDays(start, 2)), /schon etwas geplant/);
  assert.throws(() => checkPlan(season, 'camp', 'home', season.date, 4), RuleError);
});

test('Trainingslager: Reisetag ohne Training, Lager stärkt das Mannschaftsgefühl, Kosten werden gebucht', () => {
  let { season, club } = setup();
  // Für den Test: die ersten eigenen Spiele weglassen, damit der Kalender ohne Spiel bis zum Lager läuft
  season = { ...season, fixtures: season.fixtures.filter(f => !(isUserFixture(season, f) && f.date < '2026-10-15')) };
  const start = freeFrom(season, addDays(season.date, 1), 6);
  season = addPlan(season, 'camp', 'south', start, 4);
  const bal0 = club.fin!.balance, sp0 = spiritOf(club);
  while (season.date < planDays(season.plans![0]).at(-1)!.date) {
    const on = plannedOn(season, addDays(season.date, 1));
    const r = advanceDay(season, club);
    if (on?.role === 'out') assert.ok(!r.season.events.some(e => e.date === r.season.date && e.title === 'Training' ), 'kein Training am Reisetag');
    season = r.season; club = r.club;
  }
  assert.ok(club.fin!.balance < bal0, 'Kosten gebucht');
  assert.ok(spiritOf(club) > sp0 + 4, `Mannschaftsgefühl ${spiritOf(club)}`);
  assert.ok(season.events.some(e => e.title.startsWith('Rückkehr')));
  assert.ok(moraleFactors(club, season, club.squad.players[0].id).some(f => f.label.includes('Mannschaftsgefühl')));
});

test('Vereinsereignis wirkt am Tag, Absage kurz vorher kostet die Hälfte', () => {
  let { season, club } = setup();
  const d = freeFrom(season, addDays(season.date, 3), 1);
  season = addPlan(season, 'event', 'teamnight', d);
  const c = cancelPlan(season, club, season.plans![0].id);
  assert.ok(c.fee > 0 && c.club.fin!.balance < club.fin!.balance);
  const sp0 = spiritOf(club);
  while (season.date < d) { const r = advanceDay(season, club); season = r.season; club = r.club; }
  assert.equal(spiritOf(club), sp0 + 4);
  assert.ok(season.events.some(e => e.title === 'Mannschaftsabend'));
});

test('Sponsoren: Angebote hängen an Popularität, Nachverhandeln bis zur Grenze, Einnahmen fließen in die Prognose', () => {
  const { season, club } = setup();
  const fin = club.fin!;
  assert.equal(slotStatus(sponsorsOf(fin, season), season, 'naming'), 'open');
  assert.equal(slotStatus(sponsorsOf(fin, season), season, 'main'), 'running');
  assert.throws(() => requestSponsorOffers(fin, season, club, 'main'), RuleError);
  assert.ok(slotValue(season, { ...club, popularity: 80 }, 'naming') > slotValue(season, { ...club, popularity: 30 }, 'naming'));
  const f1 = requestSponsorOffers(fin, season, club, 'naming');
  const offers = f1.sponsors!.offers;
  assert.equal(offers.length, 3);
  assert.ok(new Set(offers.map(o => o.amount)).size > 1, 'unterschiedliche Angebote');
  assert.throws(() => requestSponsorOffers(f1, season, club, 'naming'), /erst ab/);
  const o = offers[0];
  const ok = counterSponsor(f1, season, club, o.id, o.max);
  assert.ok(ok.signed && ok.fin.sponsors!.deals.naming?.amount === o.max);
  const greedy = counterSponsor(f1, season, club, o.id, o.max + 5);
  assert.ok(!greedy.signed && greedy.fin.sponsors!.offers.find(x => x.id === o.id)?.final);
  const gone = counterSponsor(greedy.fin, season, club, o.id, o.max + 5);
  assert.ok(!gone.fin.sponsors!.offers.some(x => x.id === o.id));
  const before = incomeForecast(season, fin).reduce((a, x) => a + x.amount, 0);
  const after = incomeForecast(season, acceptSponsor(f1, season, club, o.id).fin).reduce((a, x) => a + x.amount, 0);
  assert.ok(after > before, `${after} > ${before}`);
  assert.ok(sponsorIncome(fin, season).length >= 1);
  // Auslaufende Fläche: Anschlussvertrag ab der nächsten Saison
  const f2 = requestSponsorOffers(fin, season, club, 'sleeve');
  const n = acceptSponsor(f2, season, club, f2.sponsors!.offers[0].id);
  assert.ok(n.fin.sponsors!.next.sleeve);
});
