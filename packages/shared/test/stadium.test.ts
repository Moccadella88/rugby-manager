import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Rng, SAMPLE_SQUADS, advanceDay, attendance, capacityOf, createClub, createFinances, createSeason, fireStaff, hireStaff, incomeForecast, leagueCrowd,
  merchWeek, orderMerch, refTicket, seatStep, setOnline, setTicket, stadiumOf, staffCandidates, staffEffects, startBuild, stadiumDay, weeklyDemand, levelCap, tierFor, seatsFor, stadiumFor, vipIncome, newStadiumOffer, startNewStadium, tierOf, attraction, type Club, type Season,
} from '../src/index.ts';

const setup = (): { season: Season; club: Club } => {
  const season = createSeason(7), c = createClub(SAMPLE_SQUADS.h, 3);
  const ages = Object.fromEntries(Object.entries(c.dev).map(([id, d]) => [id, d.age]));
  return { season, club: { ...c, fin: createFinances(c.squad, ages, season) } };
};

test('Saison beginnt am 1. August mit Vorbereitung', () => {
  const { season } = setup();
  assert.equal(season.date, '2026-08-01');
  assert.ok(season.fixtures.every(f => f.date > '2026-08-25'));
  assert.match(season.events[0].text, /Saisonvorbereitung/);
});

test('Eintrittspreis: billiger bringt mehr Zuschauer, aber weniger Geld je Platz', () => {
  const { season, club } = setup();
  const st = stadiumOf(club.fin, season), ref = refTicket(season);
  const big = { ...st, base: 40000 };
  const cheap = attendance(big, season, 50, ref * 0.6), dear = attendance(big, season, 50, ref * 1.5);
  assert.ok(cheap > dear);
  assert.ok(cheap * ref * 0.6 < attendance(big, season, 50, ref) * ref * 1.2);
  const f = setTicket(club.fin!, season, 1);
  assert.ok(f.stadium!.ticket >= ref * 0.4);
  // Zuschauer nie mehr als Plätze
  assert.ok(attendance(st, season, 100, 1) <= capacityOf(st));
  const inc = incomeForecast(season, f);
  assert.ok(inc.some(x => /Gastronomie/.test(x.label)));
});

test('Stadionausbau: zahlt sofort, fertig nach der Bauzeit, mehr Plätze im 3D-Stadion', () => {
  const { season, club } = setup();
  const f0 = { ...club.fin!, balance: 1e6 };
  const st0 = stadiumOf(f0, season);
  const r = startBuild(f0, season, 'seats');
  assert.ok(r.fin.balance < f0.balance);
  assert.throws(() => startBuild(r.fin, season, 'catering'), /schon gebaut/);
  const later = { ...season, date: r.fin.stadium!.build!.done };
  const st = stadiumDay(r.fin, later).fin.stadium!;
  assert.equal(capacityOf(st), capacityOf(st0) + seatStep(st0));
  assert.ok(!st.build);
  // Kleine Baustelle im Tagesablauf
  let s = season, c: Club = { ...club, fin: startBuild(f0, season, 'stewards').fin };
  for (let i = 0; i < 30 && c.fin!.stadium!.build; i++) { const d = advanceDay(s, c); s = d.season; c = d.club; }
  assert.ok(s.events.some(e => e.title === 'Stadionausbau fertig'));
  const crowd = leagueCrowd('haf', false, false, s.user, { capacity: capacityOf(st), fans: attendance(st, s, 50), look: { lights: 2 } })!;
  assert.equal(crowd.capacity, capacityOf(st));
  assert.equal(crowd.look!.lights, 2);
  // Auswärts zählt das eigene Stadion nicht
  assert.notEqual(leagueCrowd('haf', true, false, s.user, { capacity: 99999, fans: 99999 })!.capacity, 99999);
});

test('Fanartikel: Bestellung, Wochenverkauf, Onlineshop', () => {
  const { season, club } = setup();
  let f = { ...club.fin!, balance: 1000 };
  const o = orderMerch(f, season, 'jersey', 600);
  assert.ok(o.fin.balance < f.balance && /Mengenrabatt/.test(o.text));
  f = o.fin;
  const shopOnly = weeklyDemand(f, season, 50, 'jersey', true);
  f = setOnline(f, season, true).fin;
  assert.ok(weeklyDemand(f, season, 50, 'jersey', false) > 0);
  assert.ok(weeklyDemand(f, season, 50, 'jersey', true) > shopOnly);
  const w = merchWeek(f, season, 50, true, new Rng(3));
  assert.ok(w.merch!.items.jersey.stock < f.merch!.items.jersey.stock);
  assert.ok(w.balance > f.balance);
});

test('Mitarbeiterstab: Kompetenz bringt Boni, Entlassung kostet Abfindung', () => {
  const { season, club } = setup();
  const f = { ...club.fin!, balance: 5000 };
  const top = staffCandidates(f, season, 'doctor').sort((a, b) => b.skill - a.skill)[0];
  const h = hireStaff(f, season, top, 2);
  assert.ok(h.fin.staff!.members.some(m => m.name === top.name && m.role === 'doctor'));
  const e = staffEffects(h.fin.staff);
  assert.ok(e.weeks < 1, 'guter Arzt: kürzere Verletzungen');
  const doc = h.fin.staff!.members.find(m => m.role === 'doctor')!;
  const fired = fireStaff(h.fin, season, doc.id);
  assert.ok(fired.fin.balance < h.fin.balance);
  assert.ok(staffEffects(fired.fin.staff).weeks > 1, 'ohne Arzt: längere Verletzungen');
  // Training: besserer Cheftrainer, mehr Zuwachs
  const good = staffEffects({ members: [{ id: 'a', name: 'A', role: 'head', skill: 90, salary: 1, until: 2030 }], nextId: 2 });
  const bad = staffEffects({ members: [{ id: 'a', name: 'A', role: 'head', skill: 25, salary: 1, until: 2030 }], nextId: 2 });
  assert.ok(good.train.str > bad.train.str);
});

test('Neubau: größerer Stadiontyp, größere Tribünen, weitere Ausbaustufen', () => {
  const { season, club } = setup();
  const f0 = { ...club.fin!, balance: 1e8 };
  const st0 = stadiumOf(f0, season), t0 = tierOf(st0);
  const o = newStadiumOffer(st0, season, t0 + 1)!;
  assert.ok(o.capacity > capacityOf(st0));
  const r = startNewStadium(f0, season, t0 + 1);
  assert.equal(r.fin.balance, f0.balance - o.cost);
  assert.throws(() => startBuild(r.fin, season, 'catering'), /schon gebaut/);
  const st = stadiumDay(r.fin, { ...season, date: r.fin.stadium!.build!.done }).fin.stadium!;
  assert.equal(tierOf(st), t0 + 1);
  assert.equal(capacityOf(st), o.capacity);
  assert.ok(levelCap(st, 'catering') >= levelCap(st0, 'catering'));
  assert.ok(attraction(st) > attraction(st0));
  assert.equal(newStadiumOffer(st, season, t0), null);
});

test('Stadiontypen: Sportplatz bis Arena, offene Kurven, VIP ab großem Stadion', () => {
  assert.equal(tierFor(1500), 1); assert.equal(tierFor(8000), 2); assert.equal(tierFor(25000), 3); assert.equal(tierFor(50000), 4); assert.equal(tierFor(65000), 5); assert.equal(tierFor(90000), 6);
  assert.equal(seatsFor(1, 0), 2000); assert.equal(seatsFor(1, 1), 2500);
  assert.equal(seatsFor(2, 4), 10000); assert.equal(seatsFor(2, 1), 2500 + 3 * 500);
  assert.equal(seatsFor(4, 4), 50000); assert.equal(seatsFor(6, 4), 90000);
  const eden = stadiumFor(50000, 20);
  assert.equal(tierOf(eden), 4); assert.equal(capacityOf(eden), 50000);
  assert.ok(eden.level.vip >= 1 && eden.level.catering >= 3 && eden.level.scoreboard >= 2);
  assert.equal(stadiumFor(25000, 20).level.vip, 0);
  assert.ok(vipIncome(eden, { league: undefined } as never) > 0);
  // Ungerade echte Größe bleibt erhalten
  assert.equal(capacityOf(stadiumFor(14300, 20)), 14300);
  // Alter Stand (vier Fundamente) wird mit gleichen Plätzen umgerechnet
  const old = { base: 20000, level: { seats: 2, catering: 2, scoreboard: 1, stewards: 1, parking: 1, roof: 1, lights: 1, shop: 1, fest: 0 }, ticket: 20 };
  const m = stadiumOf({ stadium: old } as never, { user: 'rhe', league: undefined } as never);
  assert.equal(capacityOf(m), 28000); assert.equal(m.v, 2);
});
