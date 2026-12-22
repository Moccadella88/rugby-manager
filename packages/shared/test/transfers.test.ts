import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Rng, RuleError, SAMPLE_SQUADS, SQUAD_SIZE, addPlayer, autoLineup, clubMatchData, clubTeam, createClub, createFinances, createSeason, loanIn, loanMinShare,
  marketDay, moveDemand, ownStrength, talkPlayer, expiring, rivalSalary, askOf, extendContract, payroll, poachYouth, promoteYouth, removePlayer, respondOffer, seasonEnd, setMarket, signPlayer, startNextSeason,
  transferMarket, transferWindow, upgradeAcademy, youthOf, youthOvr, youthScouting, youthSeason, youthWeek, youthWilling, type Club, type Season,
} from '../src/index.ts';

const setup = (): { season: Season; club: Club } => {
  const season = createSeason(7), c = createClub(SAMPLE_SQUADS.h, 3);
  const ages = Object.fromEntries(Object.entries(c.dev).map(([id, d]) => [id, d.age]));
  const fin = createFinances(c.squad, ages, season);
  return { season, club: { ...c, fin: { ...fin, balance: 5000, transferBudget: 3000, wageBudget: fin.wageBudget + 2000 } } };
};
const on = (s: Season, date: string): Season => ({ ...s, date });

test('Transferfenster: Sommer und Januar offen, sonst zu', () => {
  assert.ok(transferWindow('2026-08-30').open && transferWindow('2026-09-30').open && transferWindow('2027-01-15').open);
  assert.ok(!transferWindow('2026-10-01').open && !transferWindow('2027-03-01').open);
});

test('Kader veränderbar: Neuzugang spielt im Match mit, Abgang verschwindet', () => {
  const { season, club } = setup();
  const p = { ...SAMPLE_SQUADS.h.players[0], id: 'x99', name: 'N. Neuling' };
  const c2 = addPlayer(club, p, 24);
  assert.equal(c2.squad.players.length, club.squad.players.length + 1);
  const lineup = autoLineup(club.squad);
  const swapped = [p.id, ...lineup.slice(1)];
  const team = clubTeam(SAMPLE_SQUADS.h, swapped, clubMatchData(c2));
  assert.equal(team.players[0].name, 'N. Neuling');
  const c3 = removePlayer(c2, 'x99').club;
  assert.ok(!c3.squad.players.some(x => x.id === 'x99') && !c3.dev.x99);
  void season;
});

test('Angebote: gelistete Spieler bekommen im Fenster Angebote, Nachverhandeln mit letztem Angebot', () => {
  const { season, club } = setup();
  const p = club.squad.players[30];
  let c: Club = { ...club, fin: setMarket(club.fin!, p, 'transfer', season) };
  const r = new Rng(11);
  let s = on(season, '2026-09-01');
  for (let d = 0; d < 25 && !c.fin!.offers?.some(o => o.player === p.id); d++) { s = on(s, `2026-09-${String(d + 1).padStart(2, '0')}`); c = marketDay(s, c, r).club; }
  const o = c.fin!.offers!.find(x => x.player === p.id);
  assert.ok(o, 'Angebot kam');
  // Zu viel verlangt: erst nachgebessert, dann zurückgezogen
  const r1 = respondOffer(c, s, o!.id, 'counter', o!.max * 3);
  const o2 = r1.club.fin!.offers!.find(x => x.id === o!.id)!;
  assert.ok(o2.final && o2.fee >= o!.fee);
  const r2 = respondOffer(r1.club, s, o!.id, 'counter', o!.max * 3);
  assert.ok(!r2.club.fin!.offers!.some(x => x.id === o!.id));
  // Annehmen: Spieler weg, Geld da
  const r3 = respondOffer(r1.club, s, o!.id, 'accept');
  assert.ok(!r3.club.squad.players.some(x => x.id === p.id));
  assert.equal(r3.club.fin!.balance, c.fin!.balance + o2.fee);
  assert.ok(!r3.club.fin!.contracts[p.id]);
  // Außerhalb des Fensters keine neuen Angebote
  const c4 = { ...club, fin: setMarket(club.fin!, p, 'transfer', season) };
  let n = 0;
  for (let d = 1; d <= 28; d++) n += marketDay(on(season, `2026-11-${String(d).padStart(2, '0')}`), c4, new Rng(d)).club.fin!.offers!.length;
  assert.equal(n, 0);
});

test('Leihe nach außen: Gehaltsanteil spart Geld, Spieler kehrt mit Trainingsstand zurück', () => {
  const { season, club } = setup();
  const p = club.squad.players[35];
  let c: Club = { ...club, fin: setMarket(club.fin!, p, 'loan', season) };
  const r = new Rng(5);
  let s = season;
  for (let d = 1; d <= 30 && !c.fin!.offers?.some(x => x.player === p.id); d++) { s = on(season, `2026-09-${String(d).padStart(2, '0')}`); c = marketDay(s, c, r).club; }
  const o = c.fin!.offers!.find(x => x.player === p.id)!;
  assert.equal(o.kind, 'loan');
  const before = payroll(c.fin!);
  const a = respondOffer(c, s, o.id, 'accept').club;
  assert.ok(!a.squad.players.some(x => x.id === p.id));
  assert.ok(payroll(a.fin!) < before);
  const back = marketDay(on(s, o.until), a, new Rng(1)).club;
  assert.ok(back.squad.players.some(x => x.id === p.id));
  assert.equal(back.dev[p.id].age, club.dev[p.id].age);
  assert.equal(back.fin!.loans!.length, 0);
});

test('Transfermarkt: weltweite Spieler, Ablöse verhandeln, Spieler fordert Gehalt', () => {
  const { season, club } = setup();
  const s = on(season, '2026-09-02');
  const m = transferMarket(s, club.fin!);
  assert.ok(m.length >= 40);
  assert.ok(new Set(m.map(x => x.p.nat)).size >= 5, 'viele Nationen');
  assert.ok(m.every(x => !(season.teams ?? []).includes(x.club ?? '')));
  const mp = m.find(x => x.club && x.ask > 50 && x.years > 1)!;
  // Ohne Einigung mit dem Spieler keine Ablöseverhandlung
  assert.throws(() => signPlayer(club, s, mp, mp.ask), /zuerst/);
  const demand = moveDemand(mp, 2, ownStrength(club));
  const poor = talkPlayer(club, s, mp, 2, demand - 20);
  assert.ok(!poor.ok && /fordert/.test(poor.text));
  const agree = talkPlayer(poor.club, s, mp, 2, demand);
  assert.ok(!agree.ok && agree.agreed, agree.text);
  const low = signPlayer(agree.club, s, mp, mp.ask * 0.7);
  assert.ok(!low.ok && low.counter! > mp.ask * 0.7);
  const ok = signPlayer(low.club, s, mp, mp.ask);
  assert.ok(ok.ok, ok.text);
  assert.equal(ok.club.squad.players.length, club.squad.players.length + 1);
  assert.equal(ok.club.fin!.balance, club.fin!.balance - mp.ask);
  assert.equal(ok.club.fin!.contracts[ok.club.squad.players.at(-1)!.id].salary, demand);
  assert.ok(!transferMarket(s, ok.club.fin!).some(x => x.key === mp.key), 'nicht doppelt');
  // Fenster zu: keine Ablöse
  assert.throws(() => signPlayer(agree.club, on(season, '2026-11-02'), mp, mp.ask), RuleError);
});

test('Auslaufender Vertrag: alter Verein zieht nach, ab Januar Vorvertrag ohne Ablöse', () => {
  const { season, club } = setup();
  const s = on(season, '2026-09-02');
  const mp = transferMarket(s, club.fin!).find(x => expiring(x))!;
  const own = ownStrength(club), demand = moveDemand(mp, 2, own), rival = rivalSalary(mp, 2, own);
  assert.ok(rival > demand);
  const r1 = talkPlayer(club, s, mp, 2, demand);
  assert.ok(!r1.ok && /halten/.test(r1.text), r1.text);
  const r2 = talkPlayer(r1.club, s, mp, 2, rival);
  assert.ok(!r2.ok && r2.agreed, r2.text);
  assert.ok(askOf(mp) < mp.ask);
  // Im Januar: Vorvertrag, kommt zur neuen Saison
  const j = on(season, '2027-01-12');
  const pre = talkPlayer(club, j, mp, 2, rival);
  assert.ok(pre.ok, pre.text);
  assert.equal(pre.club.squad.players.length, club.squad.players.length);
  assert.equal(pre.club.fin!.incoming!.length, 1);
  const next = startNextSeason(j, pre.club, 9);
  assert.ok(next.club.squad.players.some(p => p.name === mp.p.name));
  assert.equal(next.season.date, '2027-08-01');
});

test('Eigener Spieler mit auslaufendem Vertrag: fremdes Angebot, nachziehen hält ihn', () => {
  const { season, club } = setup();
  const p = club.squad.players[3];
  const f = { ...club.fin!, poach: { [p.id]: { club: 'x', clubName: 'Fremdverein', salary: club.fin!.contracts[p.id].salary + 40, years: 2, expires: '2027-02-10' } } };
  const s = on(season, '2027-02-03');
  const po = f.poach[p.id];
  assert.throws(() => extendContract(f, p, 26, 2, po.salary - 5, s, 60), /mindestens/);
  const ok = extendContract({ ...f, wageBudget: 1e6 }, p, 26, 2, po.salary, s, 60);
  assert.ok(!ok.fin.poach![p.id]);
  // Ohne Nachziehen: Vorvertrag beim anderen Verein
  const c2 = { ...club, fin: { ...f, poach: { [p.id]: { ...po, expires: '2027-02-02' } } } };
  const r = marketDay(s, c2, new Rng(1));
  assert.equal(r.club.fin!.leaving![p.id], 'Fremdverein');
});

test('Leihe nach innen: Mindestanteil, endet zum Stichtag', () => {
  const { season, club } = setup();
  const s = on(season, '2026-09-02');
  const mp = transferMarket(s, club.fin!).find(x => x.loan && x.club)!;
  const need = loanMinShare(mp);
  assert.ok(!loanIn(club, s, mp, need - 0.1).ok);
  const r = loanIn(club, s, mp, need);
  assert.ok(r.ok);
  const id = r.club.fin!.loans![0].player;
  assert.ok(r.club.squad.players.some(x => x.id === id));
  const end = marketDay(on(s, r.club.fin!.loans![0].until), r.club, new Rng(2)).club;
  assert.ok(!end.squad.players.some(x => x.id === id));
});

test('Saisonwechsel: neues Jahr, auslaufende Verträge enden, Kader bleibt spielfähig', () => {
  const { season, club } = setup();
  const end = seasonEnd(season);
  const expiring = club.squad.players.filter(p => club.fin!.contracts[p.id].until <= end).map(p => p.id);
  assert.ok(expiring.length > 0);
  const r = startNextSeason(season, club, 9);
  assert.equal(r.season.label, '2027/28');
  assert.ok(r.season.fixtures[0].date.startsWith('2027-09'));
  assert.ok(expiring.every(id => !r.club.squad.players.some(p => p.id === id)));
  assert.ok(r.club.squad.players.length >= SQUAD_SIZE);
  assert.ok(r.events.some(e => e.title === 'Verträge ausgelaufen'));
  assert.ok(r.club.youth!.players.some(y => y.age === 16), 'neuer Jahrgang');
  assert.equal(seasonEnd(r.season), end + 1);
});

test('Jugend: entwickelt sich, Hochziehen mit Profivertrag, Abwerben, Akademie ausbauen', () => {
  const { season, club } = setup();
  const yt = youthOf(club, season);
  assert.ok(yt.players.length >= 12 && yt.players.every(y => y.age >= 16 && y.age <= 19));
  let c: Club = { ...club, youth: yt };
  const before = youthOvr(yt.players[0]);
  for (let i = 0; i < 20; i++) c = youthWeek(c);
  assert.ok(youthOvr(c.youth!.players[0]) > before);
  const y = c.youth!.players[0];
  const pr = promoteYouth(c, season, y.id);
  const np = pr.club.squad.players.find(p => p.name === y.name)!;
  assert.ok(np && pr.club.fin!.contracts[np.id] && pr.club.dev[np.id]);
  assert.ok(!pr.club.youth!.players.some(x => x.id === y.id));
  const up = upgradeAcademy(pr.club, season).club;
  assert.equal(up.youth!.level, yt.level + 1);
  const t = youthScouting(season, up).find(x => youthWilling(x, up.youth!.level) && x.fee <= up.fin!.transferBudget)!;
  const po = poachYouth(up, season, t).club;
  assert.ok(po.youth!.players.some(x => x.name === t.y.name && x.from === t.clubName));
  const ys = youthSeason(po, createSeason(3, season.user, { year: 2027 })).club;
  assert.ok(ys.youth!.players.every(x => x.age < 20));
});
