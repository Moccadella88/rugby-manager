import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SAMPLE_SQUADS, answerOffer, careerOf, createClub, createFinances, createSeason, extendContract, bonusWorth, incomeForecast, marketValue,
  payroll, salaryDemand, seasonEnd, setMarket, syncFinances, yearsLeft, RuleError,
} from '../src/index.ts';

const setup = () => {
  const season = createSeason(7), club = createClub(SAMPLE_SQUADS.h, 3);
  const ages = Object.fromEntries(Object.entries(club.dev).map(([id, d]) => [id, d.age]));
  return { season, club, ages, fin: createFinances(club.squad, ages, season) };
};

test('Finanzen: Verträge für alle Spieler, Budget deckt die Gehälter', () => {
  const { season, club, fin } = setup();
  assert.equal(seasonEnd(season), 2027);
  assert.equal(Object.keys(fin.contracts).length, club.squad.players.length);
  for (const c of Object.values(fin.contracts)) {
    assert.ok(c.until >= 2027 && c.until <= 2030, `bis ${c.until}`);
    assert.ok(c.since <= 2026);
  }
  assert.ok(fin.wageBudget >= payroll(fin));
  assert.ok(incomeForecast(season).every(x => x.amount > 0));
});

test('Marktwert: auslaufender Vertrag drückt den Wert, junge Spieler sind mehr wert', () => {
  const { club } = setup();
  const p = club.squad.players[9];
  const long = marketValue(p, 25, { salary: 100, until: 2030, since: 2024 }, 2027);
  const exp = marketValue(p, 25, { salary: 100, until: 2027, since: 2024 }, 2027);
  assert.ok(exp < long);
  assert.ok(marketValue(p, 21, { salary: 100, until: 2030, since: 2024 }, 2027) > marketValue(p, 33, { salary: 100, until: 2030, since: 2024 }, 2027));
  assert.equal(yearsLeft({ salary: 1, until: 2027, since: 2020 }, 2027), 0);
});

test('Vertragsverlängerung: Forderung wird angenommen, zu wenig abgelehnt, Budget geprüft', () => {
  const { season, club, ages, fin } = setup();
  const p = club.squad.players[9], age = ages[p.id];
  const d = salaryDemand(p, age, 3);
  assert.equal(answerOffer(p, age, 3, d).ok, true);
  assert.equal(answerOffer(p, age, 3, Math.round(d * 0.7)).ok, false);
  const { fin: f2 } = extendContract(fin, p, age, 3, d, season);
  assert.equal(f2.contracts[p.id].until, 2030);
  assert.equal(f2.contracts[p.id].salary, d);
  assert.match(f2.ledger[0].text, /verlängert/);
  assert.throws(() => extendContract({ ...fin, wageBudget: 10 }, p, age, 3, d, season), RuleError);
});

test('Erfolgsprämien im Vertrag: weniger Grundgehalt, dafür Prämie je Sieg und Titel', () => {
  const { season, club, ages, fin } = setup();
  const p = club.squad.players[9], age = ages[p.id];
  const d = salaryDemand(p, age, 3), low = Math.round(d * 0.75);
  assert.throws(() => extendContract(fin, p, age, 3, low, season), RuleError);
  const bonus = { win: Math.ceil((d - low) / 9) + 1, title: 0 };
  assert.ok(bonusWorth(bonus) >= d - low);
  const { fin: f2 } = extendContract(fin, p, age, 3, low, season, 60, bonus);
  assert.deepEqual(f2.contracts[p.id].bonus, bonus);
  assert.equal(f2.contracts[p.id].salary, low);
});

test('Transfer- und Leihliste, Vereinshistorie, neue Spieler bekommen Verträge', () => {
  const { season, club, ages, fin } = setup();
  const p = club.squad.players[20];
  const f2 = setMarket(fin, p, 'loan', season);
  assert.equal(f2.market[p.id], 'loan');
  assert.equal(setMarket(f2, p, null, season).market[p.id], undefined);
  const car = careerOf(p, ages[p.id], fin.contracts[p.id], 2027, 'RC Rheintal');
  assert.equal(car[0].club, 'RC Rheintal');
  assert.equal(car[0].to, null);
  for (let i = 1; i < car.length; i++) assert.ok(car[i].to! <= car[i - 1].from, JSON.stringify(car));
  const { [p.id]: _gone, ...rest } = fin.contracts;
  assert.ok(syncFinances({ ...fin, contracts: rest }, club.squad, ages, season).contracts[p.id]);
});
