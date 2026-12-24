/**
 * Transfers und Leihen: Angebote anderer Vereine, Ablöseverhandlungen, Leihverträge mit Laufzeit und
 * Gehaltsanteil, der weltweite Transfermarkt mit Neuverpflichtungen, Wechsel unter den anderen Vereinen,
 * Vorverträge und der Saisonwechsel (auslaufende Verträge enden am 30. Juni).
 *
 * Transferfenster: Sommer (Saisonwechsel bis 30. September) und Winter (Januar). Vereinslose Spieler
 * dürfen jederzeit unterschreiben. Alle Beträge in T€.
 */
import { Rng } from '../rng.ts';
import { RuleError } from '../match/rules.ts';
import type { Ratings } from '../players.ts';
import { MAX_SQUAD, SQUAD_SIZE, overall, type SquadPlayer } from '../squad.ts';
import { addPlayer, removePlayer, type Club, type PlayerDev } from '../club.ts';
import { sponsorSeason } from './sponsors.ts';
import { merchSeason } from './merch.ts';
import { recordSeason, seasonRecord } from './history.ts';
import { staffSeason } from './staff.ts';
import { mgrEffects } from './manager.ts';
import { careerSeasonEnd } from './career.ts';
import { bonusWorth, cleanBonus, type PlayerBonus, costForecast, incomeForecast, interestOf, loyaltyOf, marketValue, payroll, salaryDemand, seasonEnd, yearsLeft, type Finances, type Loan, type Offer, type WorldMove } from './finance.ts';
import { ensureCaptain } from './captain.ts';
import { addEvent, createSeason, table, weekStart, type Season, type SeasonEvent } from './season.ts';
import { baseSquad, leagueSquad, makePlayer, setSquadMoves, type SquadMoves, nationName, squadStrength, teamById, tierTeamIds } from './teams.ts';
import { COUNTRIES } from './world.ts';
import { FOREIGN, type NatId } from './nations.ts';
import { ensureSquad, youthSeason } from './youth.ts';

type Ev = Omit<SeasonEvent, 'id'>;

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r5 = (v: number) => Math.max(0, Math.round(v / 5) * 5);
const pct = (v: number) => `${Math.round(v * 100)} %`;
export const fmtT = (v: number): string => `${Math.round(v).toLocaleString('de-DE')} T€`;
const dmy = (iso: string) => iso.split('-').reverse().join('.');
const log = (f: Finances, date: string, text: string, amount = 0) => [{ date, text, amount }, ...f.ledger].slice(0, 80);

/* ---------- Transferfenster ---------- */

export function transferWindow(date: string): { open: boolean; text: string } {
  const m = Number(date.slice(5, 7));
  if (m >= 7 && m <= 9) return { open: true, text: 'Sommer-Transferfenster offen bis 30. September' };
  if (m === 1) return { open: true, text: 'Winter-Transferfenster offen bis 31. Januar' };
  return { open: false, text: m >= 10 ? 'Transferfenster geschlossen, öffnet am 1. Januar' : 'Transferfenster geschlossen, öffnet zur neuen Saison' };
}

/** Finanzen mit allen Listen (alte Spielstände haben sie noch nicht) */
export function finOf(c: Club): Finances {
  if (!c.fin) throw new RuleError('Die Finanzen sind noch nicht angelegt.');
  const f = c.fin;
  return { ...f, contracts: { ...f.contracts }, market: { ...f.market }, offers: [...(f.offers ?? [])], loans: [...(f.loans ?? [])], talks: { ...(f.talks ?? {}) }, signed: [...(f.signed ?? [])], leaving: { ...(f.leaving ?? {}) }, world: [...(f.world ?? [])], nextId: f.nextId ?? 1, incoming: [...(f.incoming ?? [])], poach: { ...(f.poach ?? {}) } };
}

/* ---------- Vereine ---------- */

/** Alle Vereine der Welt außer dem eigenen */
function worldClubs(user: string): string[] {
  const out: string[] = [];
  for (const c of COUNTRIES) for (let t = 1; t <= c.tiers.length; t++) for (const id of tierTeamIds(c.id, t)) if (id !== user) out.push(id);
  return out;
}
/** Vereine außerhalb der eigenen Liga (ihre Kader ändern sich durch Transfers, ohne dass die Gegner im Spiel betroffen sind) */


const strengthCache = new Map<string, number>();
export function clubStrength(id: string): number {
  let v = strengthCache.get(id);
  if (v === undefined) { v = squadStrength(leagueSquad(id)).overall; strengthCache.set(id, v); }
  return v;
}
const clubName = (id: string) => { try { return teamById(id).name; } catch { return 'ein Verein'; } };

/** Interessierter Verein: von sechs zufälligen der, dessen Stärke am besten zum Spieler passt */
function pickClub(s: Season, p: SquadPlayer, r: Rng, ovr: number): string {
  const pool = [...worldClubs(s.user)];
  let best = pool[0], gap = Infinity;
  for (let i = 0; i < 6; i++) {
    const id = pool[Math.floor(r.next() * pool.length)];
    const g = Math.abs(clubStrength(id) - ovr - 2);
    if (g < gap) { gap = g; best = id; }
  }
  return best;
}

const ovrOf = (c: Club, id: string): number => { const r = c.rt[id]; return r ? Object.values(r).reduce((a, v) => a + v, 0) / Object.values(r).length : 50; };

/* ---------- Tagesablauf ---------- */

/** Ende einer Leihe zum Ende der Saison bzw. Ende Januar */
function loanEnd(date: string, end: number, r: Rng): string {
  const m = Number(date.slice(5, 7));
  return m >= 7 && r.next() < 0.35 ? `${end}-01-31` : `${end}-05-31`;
}

/**
 * Ein Tag auf dem Transfermarkt: Angebote verfallen, Leihen enden, gelistete und starke Spieler bekommen
 * Angebote (nur im Transferfenster), Ausstiegsklauseln werden selten gezogen, Vorverträge (Januar bis Mai)
 * und montags die Wechsel unter den anderen Vereinen.
 */
export function marketDay(s: Season, club: Club, r: Rng): { club: Club; events: Ev[] } {
  if (!club.fin) return { club, events: [] };
  let c = club, f = finOf(club);
  const ev: Ev[] = [], date = s.date, end = seasonEnd(s), win = transferWindow(date);
  const nameOf = (id: string) => c.squad.players.find(p => p.id === id)?.name ?? 'ein Spieler';
  // Abgelaufene Angebote
  for (const o of f.offers!.filter(o => o.expires < date)) f.ledger = log(f, date, `Angebot von ${o.clubName} für ${nameOf(o.player)} verfallen`);
  f.offers = f.offers!.filter(o => o.expires >= date);
  // Leihen, die heute enden
  for (const l of f.loans!.filter(l => l.until <= date)) ({ club: c, fin: f } = endLoan(c, f, l, s, ev));
  if (win.open) {
    for (const p of c.squad.players) {
      const ct = f.contracts[p.id];
      if (p.pc || !ct || ct.loan || f.offers!.some(o => o.player === p.id) || f.leaving![p.id]) continue;
      const st = f.market[p.id], age = c.dev[p.id]?.age ?? 26, value = marketValue(p, age, ct, end);
      const wants = c.dev[p.id]?.wants;
      const chance = st ? 0.02 + interestOf(p, value) * 0.008 : wants ? 0.03 : value >= 450 ? 0.003 : 0;
      if (!(r.next() < chance)) continue;
      const other = pickClub(s, p, r, ovrOf(c, p.id));
      const id = f.nextId!++;
      const base = { id, player: p.id, club: other, clubName: clubName(other), date, expires: addDaysIso(date, 5) };
      let o: Offer;
      if (st === 'loan') {
        const share = Math.round((0.3 + r.next() * 0.45) * 20) / 20;
        o = { ...base, kind: 'loan', fee: 0, share, until: loanEnd(date, end, r), max: Math.min(1, share + 0.1 + r.next() * 0.25) };
      } else {
        const fee = r5(Math.max(10, value * (st ? 0.65 + r.next() * 0.35 : 1.05 + r.next() * 0.3)));
        o = { ...base, kind: 'transfer', fee, share: 0, until: '', max: Math.max(fee, value * (st ? 1.0 : 1.3) + r.next() * value * 0.3) };
      }
      f.offers!.push(o);
      ev.push({ date, kind: 'player', title: `Angebot für ${p.name}`, pause: true, players: [p.id],
        text: o.kind === 'loan'
          ? `${o.clubName} möchte ${p.name} bis ${dmy(o.until)} ausleihen und ${pct(o.share)} seines Gehalts übernehmen. Das Angebot gilt bis ${dmy(o.expires)} (Transfers, Angebote).`
          : `${o.clubName} bietet ${fmtT(o.fee)} Ablöse für ${p.name}${st ? '' : ', obwohl er nicht auf der Transferliste steht'}. Das Angebot gilt bis ${dmy(o.expires)} (Transfers, Angebote).` });
    }
    // Ausstiegsklausel: Ein Verein zahlt die festgeschriebene Summe, dann darf der Spieler gehen
    for (const p of [...c.squad.players]) {
      const ct = f.contracts[p.id];
      if (!ct?.clause || ct.loan || c.squad.players.length <= SQUAD_SIZE) continue;
      if (!(r.next() < 0.0006)) continue;
      const other = pickClub(s, p, r, ovrOf(c, p.id) + 4);
      ({ club: c, fin: f } = sell(c, f, s, p.id, ct.clause, clubName(other), other));
      ev.push({ date, kind: 'player', title: `Ausstiegsklausel gezogen: ${p.name}`, pause: true,
        text: `${clubName(other)} zahlt die Ausstiegsklausel von ${fmtT(ct.clause)}. ${p.name} wechselt sofort, der Verein kann es nicht verhindern.` });
    }
  }
  // Vorverträge: Spieler mit auslaufendem Vertrag dürfen ab Januar mit anderen Vereinen abschließen
  const m = Number(date.slice(5, 7));
  if (m >= 1 && m <= 5) {
    for (const p of c.squad.players) {
      const ct = f.contracts[p.id];
      if (!ct || ct.loan || yearsLeft(ct, end) > 0 || f.leaving![p.id]) continue;
      if (f.poach![p.id] || !(r.next() < 0.004 * (1.3 - loyaltyOf(p)))) continue;
      // Ein anderer Verein verhandelt mit dem Spieler; der eigene Verein darf eine Woche lang nachziehen
      const oid = pickClub(s, p, r, ovrOf(c, p.id)), other = clubName(oid);
      const years = 1 + Math.floor(r.next() * 3), age = c.dev[p.id]?.age ?? 26;
      const salary = r5(Math.max(ct.salary * 1.05, salaryDemand(p, age, years) * (1.05 + r.next() * 0.2)));
      f.poach![p.id] = { club: oid, clubName: other, salary, years, expires: addDaysIso(date, 7) };
      f.ledger = log(f, date, `${other} verhandelt mit ${p.name}`);
      ev.push({ date, kind: 'player', title: `${other} will ${p.name}`, pause: true, players: [p.id],
        text: `Der Vertrag von ${p.name} läuft am 30. Juni aus. ${other} bietet ihm ${fmtT(salary)} pro Jahr für ${years} Jahr${years === 1 ? '' : 'e'}. Du darfst bis ${dmy(addDaysIso(date, 7))} nachziehen: Biete ihm auf seiner Spielerseite mindestens so viel, dann bleibt er.` });
    }
  }
  // Nicht nachgezogen: der Spieler unterschreibt beim anderen Verein
  for (const [pid, po] of Object.entries(f.poach!)) {
    if (po.expires >= date) continue;
    delete f.poach![pid];
    const p = c.squad.players.find(x => x.id === pid);
    if (!p || !f.contracts[pid] || f.leaving![pid]) continue;
    f.leaving![pid] = po.clubName;
    f.ledger = log(f, date, `${p.name} unterschreibt einen Vorvertrag bei ${po.clubName}`);
    ev.push({ date, kind: 'player', title: `Vorvertrag: ${p.name}`, pause: true, players: [pid],
      text: `Du hast nicht nachgezogen: ${p.name} hat bei ${po.clubName} einen Vertrag ab dem Sommer unterschrieben. Sein Vertrag hier läuft am 30. Juni aus, er geht dann ablösefrei.` });
  }
  // Erinnerung am 1. März: auslaufende Verträge
  if (date.slice(5) === '03-01') {
    const exp = c.squad.players.filter(p => { const ct = f.contracts[p.id]; return ct && !ct.loan && yearsLeft(ct, end) === 0 && !f.leaving![p.id]; });
    if (exp.length) ev.push({ date, kind: 'info', title: 'Auslaufende Verträge', pause: true, text: `Am 30. Juni enden die Verträge von ${exp.map(p => p.name).join(', ')}. Wer bleiben soll, braucht eine Verlängerung (Finanzen, Verträge).` });
  }
  // Montags: Wechsel unter den anderen Vereinen (Transfernews)
  if (win.open && weekdayOf(date) === 0) {
    const news = worldMoves(s, f, r);
    if (news.length) ev.push({ date, kind: 'info', title: 'Transfernews', pause: false, text: news.map(n => `${n.name}: ${n.fromName} → ${n.toName}${n.fee ? ` (${fmtT(n.fee)})` : ' (ablösefrei)'}`).join(' · ') });
  }
  syncMoves(f);
  return { club: { ...c, fin: f }, events: ev };
}

/**
 * Wechsel des Spielstands für alle Kader: gekaufte Spieler fehlen beim alten Verein, Wechsel unter
 * anderen Vereinen und verkaufte eigene Spieler stehen beim neuen.
 */
export function squadMovesOf(f: Finances): SquadMoves {
  const m: SquadMoves = { out: {}, add: {} };
  const out = (key: string) => { const [club, i] = key.split(':'); const n = Number(i); if (!club || club === 'fa' || club === 'own' || !Number.isInteger(n)) return; (m.out[club] ??= []).push(n); };
  for (const k of f.signed ?? []) out(k);
  for (const w of [...(f.world ?? [])].reverse()) {
    if (w.p) { (m.add[w.to] ??= []).push(w.p); continue; }
    out(w.key);
    const [club, i] = w.key.split(':');
    try { const p = baseSquad(club).players[Number(i)]; if (p) (m.add[w.to] ??= []).push(p); } catch { /* Verein unbekannt */ }
  }
  return m;
}
export const syncMoves = (f: Finances): void => setSquadMoves(squadMovesOf(f));

const addDaysIso = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekdayOf = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;

/* ---------- Wechsel unter anderen Vereinen ---------- */


function worldMoves(s: Season, f: Finances, r: Rng): WorldMove[] {
  const pool = worldClubs(s.user), out: WorldMove[] = [];
  const n = 2 + Math.floor(r.next() * 3);
  for (let i = 0; i < n; i++) {
    const a = pool[Math.floor(r.next() * pool.length)], b = pool[Math.floor(r.next() * pool.length)];
    const idx = Math.floor(r.next() * 40);
    const key = `${a}:${idx}`;
    if (a === b || f.signed!.includes(key) || f.world!.some(w => w.key === key)) continue;
    const p = baseSquad(a).players[idx];
    const v = marketValue(p, p.age ?? 26, { salary: p.salary ?? 50, until: seasonEnd(s) + (hash(key) % 3), since: 0 }, seasonEnd(s));
    const free = hash(key + 'free') % 5 === 0;
    const mv: WorldMove = { key, name: p.name, from: a, fromName: clubName(a), to: b, toName: clubName(b), fee: free ? 0 : r5(v * (0.9 + r.next() * 0.4)), date: s.date };
    out.push(mv);
  }
  f.world = [...out, ...f.world!].slice(0, 80);
  return out;
}

/* ---------- Verkaufen und Verleihen ---------- */

function needSquad(c: Club): void {
  if (c.squad.players.length - 1 < SQUAD_SIZE) throw new RuleError(`Der Kader braucht mindestens ${SQUAD_SIZE} Spieler. Verpflichte erst Ersatz oder ziehe einen Jugendspieler hoch.`);
}

function sell(c0: Club, f0: Finances, s: Season, id: string, fee: number, to: string, toId?: string): { club: Club; fin: Finances } {
  const { club, p } = removePlayer(c0, id);
  const f = { ...f0, contracts: { ...f0.contracts }, market: { ...f0.market }, leaving: { ...f0.leaving } };
  delete f.contracts[id]; delete f.market[id]; delete f.leaving[id];
  f.offers = (f.offers ?? []).filter(o => o.player !== id);
  f.balance += fee;
  // Der Vorstand gibt die Hälfte der Ablöse für neue Spieler frei
  f.transferBudget += r5(fee / 2);
  f.ledger = log(f, s.date, `${p.name} an ${to} verkauft`, fee);
  // Der Spieler steht ab jetzt im Kader des neuen Vereins (auch als Gegner in der eigenen Liga)
  if (toId) f.world = [{ key: `own:${id}:${s.date}`, name: p.name, from: s.user, fromName: 'eigener Verein', to: toId, toName: to, fee, date: s.date, p: { ...p, rt: c0.rt[id] ? Object.fromEntries(Object.entries(c0.rt[id]).map(([k, v]) => [k, Math.round(v)])) as Ratings : p.rt } }, ...(f.world ?? [])].slice(0, 80);
  syncMoves(f);
  return { club, fin: f };
}

function loanOut(c0: Club, f0: Finances, s: Season, o: Offer): { club: Club; fin: Finances } {
  const { club, p, keep } = removePlayer(c0, o.player);
  const f = { ...f0, market: { ...f0.market } };
  delete f.market[o.player];
  f.offers = (f.offers ?? []).filter(x => x.player !== o.player);
  f.loans = [...(f.loans ?? []), { player: p.id, name: p.name, dir: 'out', club: o.club, clubName: o.clubName, until: o.until, share: o.share, keep: { p, rt: keep.rt as unknown as Record<string, number>, dev: keep.dev } }];
  f.ledger = log(f, s.date, `${p.name} bis ${dmy(o.until)} an ${o.clubName} verliehen (${pct(o.share)} des Gehalts zahlt ${o.clubName})`);
  return { club, fin: f };
}

/** Leihe beenden: eigener Spieler kehrt zurück, eingeliehener geht zu seinem Verein */
function endLoan(c0: Club, f0: Finances, l: Loan, s: Season, ev: Ev[]): { club: Club; fin: Finances } {
  let c = c0;
  const f = { ...f0, contracts: { ...f0.contracts }, loans: (f0.loans ?? []).filter(x => x !== l) };
  if (l.dir === 'out' && l.keep) {
    c = addPlayer(c, l.keep.p, (l.keep.dev as PlayerDev).age, { rt: l.keep.rt as unknown as Ratings, dev: l.keep.dev as PlayerDev });
    ev.push({ date: s.date, kind: 'player', title: `Rückkehr von der Leihe: ${l.name}`, pause: false, players: [l.player], text: `${l.name} kehrt von ${l.clubName} zurück und steht wieder im Kader.` });
    f.ledger = log(f, s.date, `${l.name} kehrt von der Leihe bei ${l.clubName} zurück`);
  } else if (l.dir === 'in' && c.squad.players.some(p => p.id === l.player)) {
    c = removePlayer(c, l.player).club;
    delete f.contracts[l.player];
    ev.push({ date: s.date, kind: 'player', title: `Leihe beendet: ${l.name}`, pause: false, text: `Die Leihe von ${l.name} endet, er kehrt zu ${l.clubName} zurück.` });
    f.ledger = log(f, s.date, `Leihe von ${l.name} beendet, zurück zu ${l.clubName}`);
  }
  return { club: c, fin: f };
}

export type OfferAction = 'accept' | 'reject' | 'counter';

/**
 * Auf ein Angebot antworten. Nachverhandeln: Liegt die Forderung im Rahmen des anderen Vereins, gilt sie.
 * Sonst bessert er einmal nach (letztes Angebot); wer dann noch mehr will, verliert das Angebot.
 * Bei Leihen geht es um den Gehaltsanteil (demand 0–1), bei Transfers um die Ablöse.
 */
export function respondOffer(club: Club, s: Season, offerId: number, action: OfferAction, demand?: number): { club: Club; text: string } {
  const f = finOf(club);
  const o = f.offers!.find(x => x.id === offerId);
  if (!o) throw new RuleError('Dieses Angebot gibt es nicht mehr.');
  const p = club.squad.players.find(x => x.id === o.player);
  if (!p) throw new RuleError('Der Spieler steht nicht mehr im Kader.');
  const accept = (fee: number, share: number): { club: Club; text: string } => {
    needSquad(club);
    if (o.kind === 'transfer') {
      const r = sell(club, f, s, p.id, fee, o.clubName, o.club);
      return { club: { ...r.club, fin: r.fin }, text: `${p.name} wechselt für ${fmtT(fee)} zu ${o.clubName}.` };
    }
    const r = loanOut(club, f, s, { ...o, share });
    return { club: { ...r.club, fin: r.fin }, text: `${p.name} geht bis ${dmy(o.until)} zu ${o.clubName}, dort zahlt man ${pct(share)} seines Gehalts.` };
  };
  if (action === 'accept') return accept(o.fee, o.share);
  if (action === 'reject') {
    f.offers = f.offers!.filter(x => x.id !== o.id);
    f.ledger = log(f, s.date, `Angebot von ${o.clubName} für ${p.name} abgelehnt`);
    return { club: { ...club, fin: f }, text: `Du hast das Angebot von ${o.clubName} abgelehnt.` };
  }
  const loan = o.kind === 'loan';
  const want = loan ? clamp(Number(demand), 0, 1) : r5(Number(demand));
  if (!Number.isFinite(want) || want <= 0) throw new RuleError(loan ? 'Gib einen Gehaltsanteil an.' : 'Gib eine Ablöse an.');
  const cur = loan ? o.share : o.fee;
  if (want <= cur) return accept(o.fee, o.share);
  if (want <= o.max) return loan ? accept(0, want) : accept(want, 0);
  if (o.final) {
    f.offers = f.offers!.filter(x => x.id !== o.id);
    f.ledger = log(f, s.date, `${o.clubName} zieht das Angebot für ${p.name} zurück`);
    return { club: { ...club, fin: f }, text: `${o.clubName} geht nicht weiter mit und zieht das Angebot zurück.` };
  }
  const better = loan ? Math.floor(o.max * 20) / 20 : Math.floor(o.max / 5) * 5;
  f.offers = f.offers!.map(x => x.id === o.id ? { ...x, ...(loan ? { share: Math.max(x.share, better) } : { fee: Math.max(x.fee, better) }), final: true, expires: addDaysIso(s.date, 3) } : x);
  return { club: { ...club, fin: f }, text: `${o.clubName} bessert nach: ${loan ? `${pct(Math.max(o.share, better))} des Gehalts` : fmtT(Math.max(o.fee, better))}. Das ist das letzte Angebot.` };
}

/* ---------- Transfermarkt ---------- */

export interface MarketPlayer {
  /** Fester Schlüssel: „Verein:Index“, vereinslose „fa:Woche:Nr“ */
  key: string;
  p: SquadPlayer;
  age: number;
  /** Aktueller Verein (null: vereinslos) */
  club: string | null;
  clubName: string;
  value: number;
  /** Geforderte Ablöse (vereinslos: 0) */
  ask: number;
  /** Restlaufzeit beim jetzigen Verein */
  years: number;
  /** Ausleihbar (junge Spieler und Ergänzungsspieler) */
  loan: boolean;
  ovr: number;
}

const marketCache = new Map<string, MarketPlayer[]>();

/**
 * Transfermarkt der Woche: Spieler von Vereinen aus aller Welt (außerhalb der eigenen Liga) und vereinslose
 * Spieler. Die Auswahl wechselt jede Woche. Wechsel unter anderen Vereinen sind berücksichtigt.
 */
export function transferMarket(s: Season, f: Finances): MarketPlayer[] {
  const wk = weekStart(s.date), ck = `${s.user}:${s.seed}:${wk}:${(f.signed ?? []).length}:${(f.world ?? []).length}`;
  const hit = marketCache.get(ck);
  if (hit) return hit;
  const end = seasonEnd(s), r = new Rng(hash(`${s.seed}:${wk}`));
  const pool = worldClubs(s.user), signed = new Set(f.signed ?? []), out: MarketPlayer[] = [];
  const moved = new Map((f.world ?? []).map(w => [w.key, w]));
  const seen = new Set<string>();
  for (let i = 0; i < 26; i++) {
    const id = pool[Math.floor(r.next() * pool.length)];
    const sq = baseSquad(id);
    for (let k = 0; k < 2; k++) {
      const idx = Math.floor(r.next() * sq.players.length), key = `${id}:${idx}`;
      if (signed.has(key) || seen.has(key)) continue;
      seen.add(key);
      const p = sq.players[idx], age = p.age ?? 26, years = 1 + (hash(key) % 3);
      const value = marketValue(p, age, { salary: p.salary ?? 50, until: end + years - 1, since: 0 }, end);
      const mv = moved.get(key), cur = mv ? mv.to : id;
      out.push({ key, p, age, club: cur, clubName: clubName(cur), value, ask: r5(value * 1.25), years, loan: age <= 23 || idx >= SQUAD_SIZE, ovr: Math.round(overall(p)) });
    }
  }
  // Vereinslose Spieler: oft älter oder ohne Anschlussvertrag, dafür ohne Ablöse
  const sum = FOREIGN.reduce((a, [, w]) => a + w, 0);
  for (let i = 0; i < 8; i++) {
    let w = Math.floor(r.next() * sum), nat: NatId = 'fj';
    for (const [n, x] of FOREIGN) { if (w < x) { nat = n; break; } w -= x; }
    const key = `fa:${wk}:${i}`;
    if (signed.has(key)) continue;
    const natural = 1 + Math.floor(r.next() * 15), age = 24 + Math.floor(r.next() * 11);
    const p = makePlayer({ id: key, team: 'g', name: nationName(nat, key), nat, natural, shift: -6 + Math.floor(r.next() * 8), age, salt: key });
    const value = marketValue(p, age, { salary: 0, until: end - 1, since: 0 }, end);
    out.push({ key, p: { ...p, salary: Math.round(value / 3 / 5) * 5 + 20 }, age, club: null, clubName: 'vereinslos', value, ask: 0, years: 0, loan: false, ovr: Math.round(overall(p)) });
  }
  out.sort((a, b) => b.ovr - a.ovr);
  marketCache.set(ck, out);
  return out;
}

/** Gehaltsforderung für einen Wechsel: etwas mehr als bei einer Verlängerung, mehr bei einem schwächeren Verein */
export function moveDemand(mp: MarketPlayer, years: number, own: number): number {
  const up = mp.ovr > own + 5 ? 1.25 : 1.1;
  return r5(salaryDemand(mp.p, mp.age, years) * up);
}

/** Mindestanteil am Gehalt, den der abgebende Verein bei einer Leihe verlangt */
export const loanMinShare = (mp: MarketPlayer): number => 0.4 + (hash(mp.key + 'loan') % 5) / 10;

export type SignResult = { ok: true; club: Club; text: string } | { ok: false; club: Club; text: string; counter?: number; agreed?: boolean };

/** Eigene Mannschaftsstärke (beste 15) */
export const ownStrength = (c: Club): number => squadStrength(c.squad, new Set(), p => ovrOf(c, p.id)).overall;

/** Spieler, deren Vertrag beim jetzigen Verein am Saisonende ausläuft */
export const expiring = (mp: MarketPlayer): boolean => !!mp.club && mp.years === 1;
/** Vorvertragszeit: Spieler mit auslaufendem Vertrag dürfen von Januar bis Mai für die neue Saison unterschreiben */
export const preContractTime = (date: string): boolean => { const m = Number(date.slice(5, 7)); return m >= 1 && m <= 5; };

function basics(club: Club, s: Season, mp: MarketPlayer, f: Finances): void {
  if (club.squad.players.length >= MAX_SQUAD) throw new RuleError(`Der Kader ist mit ${MAX_SQUAD} Spielern voll. Gib erst jemanden ab.`);
  if (f.signed!.includes(mp.key)) throw new RuleError(`${mp.p.name} hat schon bei dir unterschrieben.`);
  void s;
}

/** Gehalt, mit dem der bisherige Verein einen Spieler mit auslaufendem Vertrag halten will */
export const rivalSalary = (mp: MarketPlayer, years: number, own: number): number => r5(moveDemand(mp, years, own) * (1.06 + (hash(mp.key + 'stay') % 12) / 100));

/**
 * Schritt 1: Vertragsgespräch mit dem Spieler (Gehalt und Laufzeit). Erst wenn er zusagt, verhandelt man mit seinem
 * Verein über die Ablöse. Vereinslose Spieler unterschreiben sofort. Läuft sein Vertrag aus, steigt sein Verein
 * mit einem eigenen Angebot ein: dann muss man ihn überbieten. Von Januar bis Mai wird daraus ein ablösefreier
 * Vorvertrag zur neuen Saison. Nach vier Absagen bricht der Spieler die Gespräche ab.
 */
export function talkPlayer(club: Club, s: Season, mp: MarketPlayer, years: number, salary: number, bonus0?: PlayerBonus): SignResult {
  const bonus = cleanBonus(bonus0), worth = bonusWorth(bonus);
  const f = finOf(club), name = mp.p.name;
  basics(club, s, mp, f);
  if (!(years >= 1 && years <= 5)) throw new RuleError('Verträge laufen 1 bis 5 Jahre.');
  if (mp.age >= 34 && years > 2) throw new RuleError(`${name} will in seinem Alter höchstens noch zwei Jahre unterschreiben.`);
  const talk = f.talks![mp.key] ?? { rounds: 0 };
  if (talk.closed) throw new RuleError(`${mp.club ? mp.clubName : name} verhandelt in diesem Transferfenster nicht mehr über einen Wechsel.`);
  salary = r5(salary);
  const sum = payroll(f) + salary;
  if (sum > f.wageBudget) throw new RuleError(`Das Gehaltsbudget reicht nicht: ${fmtT(sum)} von ${fmtT(f.wageBudget)} pro Jahr.`);
  const own = ownStrength(club), demand = r5(moveDemand(mp, years, own) * mgrEffects(club.mgr).deal);
  const rival = expiring(mp) ? rivalSalary(mp, years, own) : 0;
  const fail = (text: string): SignResult => {
    const prounds = (talk.prounds ?? 0) + 1;
    if (prounds >= 4) {
      f.talks![mp.key] = { ...talk, prounds, closed: true };
      f.ledger = log(f, s.date, `${name} bricht die Vertragsgespräche ab`);
      return { ok: false, club: { ...club, fin: f }, text: `${name} hat genug gehört und bricht die Gespräche ab.` };
    }
    f.talks![mp.key] = { ...talk, prounds, ...(rival && salary + worth >= demand ? { rival } : {}) };
    return { ok: false, club: { ...club, fin: f }, text: `${text} (Gespräch ${prounds} von 4)` };
  };
  if (salary + worth < demand) {
    const why = mp.ovr > own + 5 ? ' Er sieht sich sportlich eher bei einem stärkeren Verein und will dafür mehr Geld.' : '';
    return fail(`${name} lehnt ab. Er fordert ${fmtT(demand)} pro Jahr.${why}`);
  }
  if (rival && salary + worth < rival) return fail(`${mp.clubName} will ${name} halten und bietet ihm ${fmtT(rival)} pro Jahr für die Verlängerung. Überbiete das Angebot, sonst bleibt er.`);
  // Einigung mit dem Spieler
  if (!mp.club) return complete(club, f, s, mp, 0, years, salary, bonus);
  if (expiring(mp) && preContractTime(s.date)) {
    const end = seasonEnd(s);
    f.incoming = [...f.incoming!, { key: mp.key, p: mp.p, age: mp.age + 1, salary, years, ...(bonus ? { bonus } : {}), fromName: mp.clubName, date: s.date }];
    f.signed!.push(mp.key);
    delete f.talks![mp.key];
    f.ledger = log(f, s.date, `Vorvertrag mit ${name} (${mp.clubName}) ab 1.7.${end}, Vertrag bis 30.6.${end + years}`);
    return { ok: true, club: { ...club, fin: f }, text: `${name} unterschreibt einen Vorvertrag: Sein Vertrag bei ${mp.clubName} läuft aus, er kommt am 1. Juli ablösefrei und bleibt bis 30.6.${end + years}.` };
  }
  f.talks![mp.key] = { ...talk, agreed: { years, salary, ...(bonus ? { bonus } : {}) } };
  f.ledger = log(f, s.date, `Einigung mit ${name}: ${years} Jahr${years === 1 ? '' : 'e'}, ${fmtT(salary)} pro Jahr`);
  return { ok: false, club: { ...club, fin: f }, agreed: true, text: `${name} ist einverstanden (${years} Jahr${years === 1 ? '' : 'e'}, ${fmtT(salary)} pro Jahr${bonus ? `, Prämien ${bonus.win} T€ je Sieg und ${bonus.title} T€ je Titel` : ''}). Jetzt geht es mit ${mp.clubName} um die Ablöse${expiring(mp) ? ', die wegen des auslaufenden Vertrags niedriger ausfällt' : ''}.` };
}

/**
 * Schritt 2: Ablöse mit dem abgebenden Verein (bis zu drei Runden, dann bricht der Verein ab).
 * Setzt die Einigung mit dem Spieler voraus, nur im Transferfenster.
 */
export function signPlayer(club: Club, s: Season, mp: MarketPlayer, fee: number): SignResult {
  const f = finOf(club), name = mp.p.name;
  basics(club, s, mp, f);
  const talk = f.talks![mp.key] ?? { rounds: 0 };
  if (!mp.club) throw new RuleError(`${name} ist vereinslos: Es gibt keine Ablöse, nur das Vertragsgespräch.`);
  if (!talk.agreed) throw new RuleError(`Einige dich zuerst mit ${name} über seinen Vertrag. Erst dann verhandelt ${mp.clubName} über eine Ablöse.`);
  if (!transferWindow(s.date).open) throw new RuleError(`${transferWindow(s.date).text}.${expiring(mp) && preContractTime(s.date) ? ' Sein Vertrag läuft aus: Ein Vorvertrag ist ohne Ablöse möglich.' : ''}`);
  if (talk.closed) throw new RuleError(`${mp.clubName} verhandelt in diesem Transferfenster nicht mehr über ${name}.`);
  fee = r5(fee);
  const ask = r5(askOf(mp) * mgrEffects(club.mgr).deal);
  const min = r5(ask * (0.85 + (hash(mp.key + 'min') % 13) / 100));
  if (fee < min) {
    const rounds = talk.rounds + 1;
    if (rounds >= 3 || fee < ask * 0.5) {
      f.talks![mp.key] = { ...talk, rounds, closed: true };
      f.ledger = log(f, s.date, `${mp.clubName} bricht die Gespräche über ${name} ab`);
      return { ok: false, club: { ...club, fin: f }, text: `${mp.clubName} fühlt sich nicht ernst genommen und bricht die Gespräche ab.` };
    }
    const counter = r5(Math.max(min, (fee + ask) / 2));
    f.talks![mp.key] = { ...talk, rounds, counter };
    return { ok: false, club: { ...club, fin: f }, counter, text: `${mp.clubName} lehnt ${fmtT(fee)} ab und verlangt ${fmtT(counter)} (Runde ${rounds} von 3).` };
  }
  if (fee > f.transferBudget) throw new RuleError(`Das Transferbudget reicht nicht: ${fmtT(fee)} von ${fmtT(f.transferBudget)}.`);
  if (fee > f.balance) throw new RuleError(`Der Kontostand reicht nicht für ${fmtT(fee)}.`);
  return complete(club, f, s, mp, fee, talk.agreed.years, talk.agreed.salary, talk.agreed.bonus);
}

/** Geforderte Ablöse: bei auslaufendem Vertrag deutlich weniger (sonst geht er im Sommer umsonst) */
export const askOf = (mp: MarketPlayer): number => expiring(mp) ? r5(mp.ask * 0.45) : mp.ask;

function complete(club: Club, f: Finances, s: Season, mp: MarketPlayer, fee: number, years: number, salary: number, bonus?: PlayerBonus): SignResult {
  const end = seasonEnd(s), name = mp.p.name;
  const sum = payroll(f) + salary;
  if (sum > f.wageBudget) throw new RuleError(`Das Gehaltsbudget reicht nicht: ${fmtT(sum)} von ${fmtT(f.wageBudget)} pro Jahr.`);
  const id = `x${f.nextId!++}`;
  const c = joined(addPlayer(club, { ...mp.p, id, team: club.squad.team }, mp.age), id, s.date);
  const until = end + years - 1;
  f.contracts = { ...f.contracts, [id]: { salary, until, since: end - 1, ...(bonus ? { bonus } : {}) } };
  f.balance -= fee; f.transferBudget -= fee;
  f.signed!.push(mp.key);
  delete f.talks![mp.key];
  f.ledger = log(f, s.date, `${name} ${mp.club ? `von ${mp.clubName}` : '(vereinslos)'} verpflichtet, Vertrag bis 30.6.${until}`, -fee);
  return { ok: true, club: { ...c, fin: f }, text: `${name} unterschreibt bis 30.6.${until} für ${fmtT(salary)} pro Jahr${fee ? `, Ablöse ${fmtT(fee)}` : ''}. Willkommen!` };
}

/** Spieler bis Saisonende ausleihen: der abgebende Verein verlangt einen Mindestanteil am Gehalt */
export function loanIn(club: Club, s: Season, mp: MarketPlayer, share: number): SignResult {
  const f = finOf(club), end = seasonEnd(s), name = mp.p.name;
  if (!mp.club || !mp.loan) throw new RuleError(`${name} ist nicht ausleihbar.`);
  if (!transferWindow(s.date).open) throw new RuleError(`${transferWindow(s.date).text}.`);
  if (club.squad.players.length >= MAX_SQUAD) throw new RuleError(`Der Kader ist mit ${MAX_SQUAD} Spielern voll.`);
  share = clamp(Math.round(share * 20) / 20, 0, 1);
  const need = loanMinShare(mp);
  if (share < need) return { ok: false, club, text: `${mp.clubName} will, dass du mindestens ${pct(need)} des Gehalts übernimmst.`, counter: need };
  const salary = r5((mp.p.salary ?? 50) * share);
  const sum = payroll(f) + salary;
  if (sum > f.wageBudget) throw new RuleError(`Das Gehaltsbudget reicht nicht: ${fmtT(sum)} von ${fmtT(f.wageBudget)} pro Jahr.`);
  const id = `x${f.nextId!++}`, until = `${end}-05-31`;
  const c = joined(addPlayer(club, { ...mp.p, id, team: club.squad.team }, mp.age), id, s.date);
  f.contracts = { ...f.contracts, [id]: { salary, until: end, since: end - 1, loan: true } };
  f.loans = [...f.loans!, { player: id, name, dir: 'in', club: mp.club, clubName: mp.clubName, until, share }];
  f.signed!.push(mp.key);
  f.ledger = log(f, s.date, `${name} von ${mp.clubName} bis ${dmy(until)} ausgeliehen (${pct(share)} des Gehalts)`);
  return { ok: true, club: { ...c, fin: f }, text: `${name} kommt bis ${dmy(until)} auf Leihbasis. Du zahlst ${pct(share)} seines Gehalts (${fmtT(salary)} pro Jahr).` };
}

const joined = (c: Club, id: string, date: string): Club => ({ ...c, dev: { ...c.dev, [id]: { ...c.dev[id], joined: date, morale: 66 } } });

/* ---------- Saisonwechsel ---------- */

/**
 * Neue Saison (1. Juli): Leihen enden, auslaufende Verträge und Vorverträge führen zum Abgang,
 * die Jugend bekommt einen neuen Jahrgang, fehlende Plätze füllt die Jugend auf. Das Ergebnis der Saison
 * wird gebucht, der Vorstand gibt neue Budgets frei. Die Ereignisse stehen im Kalender der neuen Saison.
 */
export function startNextSeason(season: Season, club0: Club, seed: number): { season: Season; club: Club; events: SeasonEvent[] } {
  const year = seasonEnd(season);
  const order = table(season).map(r => r.team); if (season.champion) order.sort((a, b) => (b === season.champion ? 1 : 0) - (a === season.champion ? 1 : 0));
  const s = createSeason(seed, season.user, { teams: season.teams, league: season.league, custom: season.custom, year, order });
  const first = s.nextId;
  // Vereinsgeschichte: die abgelaufene Saison festhalten
  let c = recordSeason(club0, seasonRecord(season, club0));
  const ev: Ev[] = [];
  // Manager: Prämien, Bekanntheit, Vertrag
  const ce = careerSeasonEnd(season, c);
  if (ce.mgr) c = { ...c, mgr: ce.mgr };
  if (ce.pay && c.fin) c = { ...c, fin: { ...c.fin, balance: c.fin.balance - ce.pay, ledger: log(c.fin, s.date, 'Prämien des Managers', -ce.pay) } };
  if (ce.lines.length) ev.push({ date: s.date, kind: 'info', title: 'Deine Karriere', pause: true, text: ce.lines.join(' ') });
  // Titelprämien der Spieler (Meister, Vereinspokal)
  const titles = (season.champion === season.user ? 1 : 0) + (season.intl ?? []).filter(r => r.kind === 'club' && r.winner === season.user).length;
  const titlePay = titles && c.fin ? Object.values(c.fin.contracts).reduce((a, ct) => a + (ct.bonus?.title ?? 0), 0) * titles : 0;
  if (titlePay && c.fin) { c = { ...c, fin: { ...c.fin, balance: c.fin.balance - titlePay, ledger: log(c.fin, s.date, 'Titelprämien der Spieler', -titlePay) } }; ev.push({ date: s.date, kind: 'info', title: 'Titelprämien', pause: false, text: `Die Spieler erhalten ihre Titelprämien: ${fmtT(titlePay)}.` }); }
  if (c.fin) {
    let f = finOf(c);
    for (const l of [...f.loans!]) ({ club: c, fin: f } = endLoan(c, f, l, s, ev));
    const gone: string[] = [];
    for (const p of [...c.squad.players]) {
      const ct = f.contracts[p.id], to = f.leaving![p.id];
      if (!ct || (ct.until > year && !to)) continue;
      c = removePlayer(c, p.id).club;
      delete f.contracts[p.id]; delete f.market[p.id];
      gone.push(to ? `${p.name} (zu ${to})` : p.name);
    }
    if (gone.length) ev.push({ date: s.date, kind: 'player', title: 'Verträge ausgelaufen', pause: true, text: `Am 30. Juni endeten die Verträge von ${gone.join(', ')}. Sie haben den Verein ablösefrei verlassen.` });
    // Saisonabschluss: Einnahmen minus Gehälter, Staff und Betrieb
    const income = incomeForecast(season, club0.fin, club0.popularity).reduce((a, x) => a + x.amount, 0);
    const costs = costForecast(season, club0.fin, income);
    const wages = payroll(club0.fin!), staff = costs[0].amount, ops = costs[1].amount + costs[2].amount;
    const result = income - wages - staff - ops;
    const ms = merchSeason(f); f = ms.fin;
    if (ms.line) ev.push({ date: s.date, kind: 'info', title: 'Fanartikel', pause: false, text: ms.line + '.' });
    const ss = staffSeason(f, s); f = ss.fin;
    if (ss.line) ev.push({ date: s.date, kind: 'info', title: 'Mitarbeiterstab', pause: true, text: ss.line });
    f.balance += result;
    const sps = sponsorSeason(f, season, s);
    f = sps.fin;
    if (sps.lines.length) ev.push({ date: s.date, kind: 'info', title: 'Sponsoren', pause: false, text: sps.lines.join('. ') + '.' });
    const nextIncome = incomeForecast(s, f, club0.popularity).reduce((a, x) => a + x.amount, 0);
    f.transferBudget = r5(Math.max(100, nextIncome * 0.08) + Math.max(0, result) * 0.25 + Math.max(0, f.transferBudget) * 0.5);
    f.wageBudget = r5(Math.max(f.wageBudget, payroll(f) * 1.05));
    f.ledger = log(f, s.date, `Saison ${season.label} abgeschlossen: ${result >= 0 ? 'Überschuss' : 'Fehlbetrag'} ${fmtT(Math.abs(result))}`, result);
    f.ledger = log(f, s.date, `Neue Saison ${s.label}: Transferbudget ${fmtT(f.transferBudget)}, Gehaltsbudget ${fmtT(f.wageBudget)}`);
    // Vorverträge: neue Spieler kommen ablösefrei
    const came: string[] = [];
    for (const n of f.incoming ?? []) {
      if (c.squad.players.length >= MAX_SQUAD) break;
      const id = `x${f.nextId!++}`;
      c = joined(addPlayer(c, { ...n.p, id, team: c.squad.team }, n.age), id, s.date);
      f.contracts = { ...f.contracts, [id]: { salary: n.salary, until: year + n.years - 1, since: year - 1, ...(n.bonus ? { bonus: n.bonus } : {}) } };
      came.push(`${n.p.name} (von ${n.fromName})`);
    }
    if (came.length) ev.push({ date: s.date, kind: 'player', title: 'Neuzugänge mit Vorvertrag', pause: true, text: `Ablösefrei neu im Kader: ${came.join(', ')}.` });
    f.incoming = []; f.poach = {};
    f.offers = []; f.talks = {}; f.leaving = {}; f.market = Object.fromEntries(Object.entries(f.market).filter(([id]) => c.squad.players.some(p => p.id === id)));
    ev.push({ date: s.date, kind: 'info', title: `Bilanz der Saison ${season.label}`, pause: false, text: `Einnahmen ${fmtT(income)}, Gehälter ${fmtT(wages)}, Mitarbeiterstab ${fmtT(staff)}, Stadion und Betrieb ${fmtT(ops)}. ${result >= 0 ? 'Überschuss' : 'Fehlbetrag'}: ${fmtT(Math.abs(result))}. Neues Transferbudget: ${fmtT(f.transferBudget)}.` });
    c = { ...c, fin: f };
  }
  const y = youthSeason(c, s);
  c = y.club; ev.push(...y.events);
  const filled = ensureSquad(c, s);
  c = filled.club; ev.push(...filled.events);
  // Vor jeder Saison wählt die Mannschaft ihren Kapitän neu (Wiederwahl möglich)
  const prevCap = c.captain?.id;
  c = ensureCaptain(c, true);
  if (c.captain) {
    const name = c.squad.players.find(p => p.id === c.captain!.id)?.name ?? '';
    ev.push({ date: s.date, kind: 'player', title: 'Kapitänswahl', pause: true, text: c.captain.id === prevCap ? `Die Mannschaft hat ${name} als Kapitän wiedergewählt.` : `Die Mannschaft hat ${name} zum neuen Kapitän gewählt. Unter Kader kannst du einen anderen bestimmen, gegen den Willen der Mannschaft kostet das aber Moral.` });
  }
  for (const e of ev) addEvent(s, { ...e, date: s.date });
  return { season: s, club: c, events: s.events.filter(e => e.id >= first) };
}
