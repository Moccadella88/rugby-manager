/**
 * Echte Karriere: Angebote nach Profil (Kompetenzen, Bekanntheit, Erfolge), Vertragsverhandlung mit Grundgehalt,
 * Laufzeit und Erfolgsprämien, Erwartungen des Präsidiums (sportlich, wirtschaftlich oder Nachwuchs),
 * Vertrauen und Entlassung, Wechsel zu einem anderen Verein.
 */
import { addPlayerCoach } from './playercoach.ts';
import { RuleError } from '../match/rules.ts';
import { Rng } from '../rng.ts';
import { createClub, type Club } from '../club.ts';
import { MGR_SKILLS, defaultSalary, startStation, type Manager } from './manager.ts';
import { clubStrength } from './transfers.ts';
import { seasonEnd } from './finance.ts';
import { addDays, createSeason, dueFixture, quickResult, recordUserResult, advanceDay, table, teamStrength, weekday, type Season } from './season.ts';
import { teamById, tierGroups, tierTeamIds } from './teams.ts';
import { COUNTRIES, countryById, type CountryId } from './world.ts';
import { userSquad } from './newgame.ts';

export type BoardFocus = 'sport' | 'money' | 'youth';
export const FOCUS_LABEL: Record<BoardFocus, string> = {
  sport: 'Sportlicher Erfolg zählt',
  money: 'Wirtschaftlich solide bleiben',
  youth: 'Eigene Talente entwickeln',
};

export interface MgrBonus { /** Meistertitel */ title: number; /** Vereinspokal gewonnen */ cup: number; /** Saisonziel erreicht */ goal: number }
export interface MgrOffer {
  id: string;
  club: string;
  country: CountryId;
  tier: number;
  /** Angebot des Vereins: Grundgehalt T€ pro Jahr, Laufzeit, Prämien */
  salary: number;
  years: number;
  bonus: MgrBonus;
  /** Bis dahin höchstens (Gesamtwert pro Jahr), Verhandlungsrunden */
  max: number;
  rounds: number;
  closed?: boolean;
  focus: BoardFocus;
  goalPos: number;
  /** Angebot gilt bis */
  until: string;
}
export interface MgrJob {
  club: string;
  salary: number;
  /** Vertrag bis 30. Juni dieses Jahres */
  until: number;
  bonus: MgrBonus;
  focus: BoardFocus;
  /** Saisonziel: Platz nach der Hauptrunde */
  goalPos: number;
  /** Vertrauen des Präsidiums 0–100 */
  trust: number;
  /** Kontostand zu Saisonbeginn (wirtschaftliches Ziel) */
  startBalance?: number;
  warned?: boolean;
  /** Entlassen am (Datum): Das Spiel wartet auf einen neuen Verein */
  fired?: string;
  /** Angebote anderer Vereine */
  offers: MgrOffer[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r5 = (v: number) => Math.round(v / 5) * 5;
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

/** Wert des Profils 0–100: Kompetenzen, Bekanntheit und Erfolge */
export function profileScore(m: Manager): number {
  const avg = MGR_SKILLS.reduce((a, k) => a + m.skills[k], 0) / MGR_SKILLS.length;
  const titles = m.career.reduce((a, st) => a + st.titles.length, 0);
  const games = m.career.reduce((a, st) => a + st.games, 0), won = m.career.reduce((a, st) => a + st.won, 0);
  const winRate = games >= 10 ? won / games : 0.5;
  return clamp(avg * 0.65 + m.rep * 0.35 + titles * 3 + (winRate - 0.5) * 20, 0, 100);
}
/** Anspruch eines Vereins an den Manager (nach Vereinsgröße) */
export const clubNeed = (id: string): number => 50 + teamById(id).level * 1.6;

const leagueOf = (id: string): { country: CountryId; tier: number } | null => {
  for (const c of COUNTRIES) for (let t = 1; t <= c.tiers.length; t++) if (tierTeamIds(c.id, t).includes(id)) return { country: c.id, tier: t };
  return null;
};
export const offerLeague = (o: Pick<MgrOffer, 'country' | 'tier'>): string => `${countryById(o.country).tiers[o.tier - 1].name} (${countryById(o.country).name})`;

/** Erwartung des Präsidiums: Platz nach Stärke in der Liga, etwas Luft */
export function boardGoal(id: string, country: CountryId, tier: number): number {
  const ids = tierGroups(country, tier).find(g => g.teams.includes(id))?.teams ?? tierTeamIds(country, tier);
  const rank = [...ids].sort((a, b) => clubStrength(b) - clubStrength(a)).indexOf(id) + 1;
  return clamp(rank + 1, 1, ids.length - 2);
}
export const goalText = (goalPos: number, n: number): string =>
  goalPos <= 2 ? `um den Titel mitspielen (Platz ${goalPos} oder besser)` : goalPos <= 6 ? `Play-offs erreichen (Platz ${goalPos} oder besser)` : goalPos >= n - 2 ? `Klassenerhalt (Platz ${goalPos} oder besser)` : `Platz ${goalPos} oder besser`;

function focusOf(id: string): BoardFocus {
  const h = hash(`focus:${id}`) % 100, lv = teamById(id).level;
  return h < (lv > 0 ? 70 : 45) ? 'sport' : h < 85 ? 'money' : 'youth';
}

/**
 * Angebote passend zum Profil: Vereine, deren Anspruch zum Profilwert passt (aus mehreren Ländern),
 * dazu ein Verein knapp über dem Profil. low: nach einer Entlassung eher kleinere Vereine.
 */
export function careerOffers(m: Manager, date: string, seed: number, opts: { low?: boolean; exclude?: string[]; count?: number } = {}): MgrOffer[] {
  const score = profileScore(m) - (opts.low ? 6 : 0), r = new Rng(seed ^ hash(date));
  const all: { id: string; country: CountryId; tier: number; d: number }[] = [];
  for (const c of COUNTRIES) for (let t = 1; t <= c.tiers.length; t++) for (const id of tierTeamIds(c.id, t)) {
    if (opts.exclude?.includes(id)) continue;
    all.push({ id, country: c.id, tier: t, d: clubNeed(id) - score + (c.id === m.nat ? -3 : 0) + (r.next() - 0.5) * 8 });
  }
  const fit = all.filter(x => x.d <= 4 && x.d >= -14).sort((a, b) => Math.abs(a.d + 4) - Math.abs(b.d + 4));
  const out: typeof all = [], used = new Set<string>();
  for (const x of fit) { if (out.length >= (opts.count ?? 4) - 1) break; if (used.has(x.country) && r.next() < 0.7) continue; used.add(x.country); out.push(x); }
  const reach = all.filter(x => x.d > 4 && x.d <= 10 && !out.includes(x)).sort((a, b) => a.d - b.d)[0];
  if (reach && !opts.low) out.push(reach);
  if (!out.length) out.push(...all.sort((a, b) => Math.abs(a.d) - Math.abs(b.d)).slice(0, 3));
  return out.map((x, i) => makeOffer(m, x.id, x.country, x.tier, date, `${date}-${i}-${x.id}`, r));
}

function makeOffer(m: Manager, id: string, country: CountryId, tier: number, date: string, key: string, r: Rng): MgrOffer {
  const base = defaultSalary({ league: { country, tier, name: '' }, user: id });
  const want = clamp(0.8 + (profileScore(m) - clubNeed(id)) / 60, 0.7, 1.25);
  const salary = r5(base * want * (0.85 + r.next() * 0.1));
  return {
    id: key, club: id, country, tier, salary, years: 2,
    bonus: { title: r5(salary * 0.25), cup: r5(salary * 0.15), goal: r5(salary * 0.1) },
    max: Math.round(salary * (1.12 + r.next() * 0.12) * 1.25), rounds: 0, focus: focusOf(id), goalPos: boardGoal(id, country, tier), until: addDays(date, 21),
  };
}

/** Gesamtwert eines Vertragsangebots pro Jahr aus Sicht des Vereins (Prämien nach Wahrscheinlichkeit) */
export const offerValue = (salary: number, b: MgrBonus): number => salary + b.title * 0.3 + b.cup * 0.2 + b.goal * 0.6;

/**
 * Verhandeln: Der Manager fordert Grundgehalt, Laufzeit und Prämien. Der Verein nimmt an, wenn der Gesamtwert passt
 * (Verhandlungsgeschick hilft), macht sonst ein Gegenangebot. Nach drei Runden ohne Einigung zieht er zurück.
 */
export function negotiate(m: Manager, o: MgrOffer, ask: { salary: number; years: number; bonus: MgrBonus }): { offer: MgrOffer; ok: boolean; text: string } {
  if (o.closed) throw new RuleError('Der Verein hat sein Angebot zurückgezogen.');
  if (!(ask.years >= 1 && ask.years <= 4)) throw new RuleError('Managerverträge laufen 1 bis 4 Jahre.');
  if (ask.salary < 10 || Object.values(ask.bonus).some(v => v < 0)) throw new RuleError('Bitte gültige Beträge eingeben.');
  const nego = (m.skills.negotiation - 50) / 50;
  const limit = o.max * (1 + 0.12 * nego) * (ask.years === 1 ? 0.95 : ask.years >= 4 ? 0.95 : 1);
  const value = offerValue(ask.salary, ask.bonus);
  const name = teamById(o.club).name;
  if (value <= limit) return { offer: { ...o, salary: r5(ask.salary), years: ask.years, bonus: ask.bonus }, ok: true, text: `${name} ist einverstanden: ${ask.years} Jahr${ask.years === 1 ? '' : 'e'}, ${ask.salary} T€ Grundgehalt pro Jahr und die Prämien wie gefordert.` };
  const rounds = o.rounds + 1;
  if (rounds >= 3 || value > limit * 1.6) return { offer: { ...o, rounds, closed: true }, ok: false, text: `${name} zieht das Angebot zurück: Die Forderung ist dem Präsidium zu hoch.` };
  // Gegenangebot: in der Mitte, Prämien bleiben wie gefordert, wenn möglich
  const room = limit - (ask.bonus.title * 0.3 + ask.bonus.cup * 0.2 + ask.bonus.goal * 0.6);
  const salary = r5(Math.max(o.salary, Math.min(ask.salary, room > o.salary ? (room + o.salary) / 2 : o.salary)));
  return { offer: { ...o, rounds, salary, bonus: room > o.salary ? ask.bonus : o.bonus }, ok: false, text: `${name} lehnt ab und bietet ${salary} T€ Grundgehalt${room > o.salary ? ' mit deinen Prämien' : ' mit den bisherigen Prämien'} (Runde ${rounds} von 3).` };
}

/** Kader auf einen Tag vorspulen: eigene Spiele werden kurz berechnet (Vereinswechsel während der Saison) */
function catchUp(season: Season, club0: Club, date: string): { season: Season; club: Club } {
  let s = season, c = club0, guard = 0;
  while (s.date < date && guard++ < 400) {
    const f = dueFixture(s);
    if (f) {
      const r = new Rng(hash(f.id + s.date)), x = quickResult(r, teamStrength(f.home, c, s).overall, teamStrength(f.away, c, s).overall, f.stage !== 'league' && (f.stage !== 'cup' || !!f.ko));
      s = recordUserResult(s, c, f.id, { h: x.h, a: x.a, th: x.th, ta: x.ta, sim: true });
      continue;
    }
    const d = advanceDay(s, c); s = d.season; c = d.club;
  }
  s = { ...s, events: s.events.filter(e => e.date >= date || e.kind === 'stage') };
  return { season: s, club: c };
}

/**
 * Stelle antreten: neuer Verein, neue Saison (oder die laufende, bis heute vorgespult). Das Profil zieht mit um,
 * die alte Station endet.
 */
export function takeJob(m0: Manager, o: MgrOffer, now: Season | null, seed: number): { season: Season; club: Club } {
  const lg = leagueOf(o.club);
  if (!lg) throw new RuleError('Diesen Verein gibt es nicht.');
  const c = countryById(lg.country), ids = tierTeamIds(lg.country, lg.tier);
  const over = !now || !!now.champion;
  const year = now ? (over ? seasonEnd(now) : seasonEnd(now) - 1) : 2026;
  let season = createSeason(seed, o.club, { teams: ids, league: { country: lg.country, tier: lg.tier, name: c.tiers[lg.tier - 1].name }, year });
  let club = createClub(userSquad(o.club), seed);
  if (now && !over && now.date > season.date) ({ season, club } = catchUp(season, club, now.date));
  const end = seasonEnd(season);
  const career = m0.career.map((st, i) => i === m0.career.length - 1 && !st.to ? { ...st, to: now?.label ?? st.from, left: m0.job?.fired ? 'entlassen' : 'gewechselt' } : st);
  let m: Manager = { ...m0, career, salary: o.salary, seen: [] };
  m = startStation(m, season);
  m.job = { club: o.club, salary: o.salary, until: end + o.years - 1, bonus: o.bonus, focus: o.focus, goalPos: o.goalPos, trust: 60, offers: [] };
  club = addPlayerCoach({ ...club, mgr: m });
  m = club.mgr!;
  season.events.push({ id: season.nextId++, date: season.date, kind: 'info', title: `Willkommen bei ${teamById(o.club).name}`, pause: true,
    text: `Du bist neuer Manager in der ${c.tiers[lg.tier - 1].name}. Vertrag bis 30.6.${m.job!.until}, ${o.salary} T€ Grundgehalt pro Jahr. Das Präsidium erwartet: ${goalText(o.goalPos, (tierGroups(lg.country, lg.tier).find(g => g.teams.includes(o.club))?.teams ?? ids).length)}; ${FOCUS_LABEL[o.focus].toLowerCase()}.` });
  return { season, club };
}

/* ---------- Präsidium ---------- */

/** Zufriedenheit des Präsidiums 0–100 nach seinem Schwerpunkt (ohne Glättung) */
export function boardMood(s: Season, c: Club): { score: number; sport: number; money: number; youth: number } {
  const job = c.mgr?.job;
  if (!job) return { score: 50, sport: 50, money: 50, youth: 50 };
  const t = table(s), pos = t.findIndex(x => x.team === s.user) + 1, played = t[pos - 1]?.played ?? 0;
  const own = s.fixtures.filter(f => f.result && (f.home === s.user || f.away === s.user)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const form = own.reduce((a, f) => { const h = f.home === s.user, me = h ? f.result!.h : f.result!.a, ot = h ? f.result!.a : f.result!.h; return a + (me > ot ? 1 : me < ot ? -1 : 0); }, 0);
  const sport = played ? clamp(50 + (job.goalPos - pos) * 8 + form * 5, 0, 100) : 55;
  const bal = c.fin?.balance ?? 0, start = job.startBalance ?? bal;
  const money = clamp(55 + ((bal - start) / Math.max(150, Math.abs(start) * 0.3)) * 25 - (bal < 0 ? 20 : 0), 0, 100);
  const young = c.squad.players.filter(p => (c.dev[p.id]?.age ?? 25) <= 22).length;
  const youth = clamp(35 + young * 5, 0, 100);
  const w = job.focus === 'sport' ? [0.75, 0.25, 0] : job.focus === 'money' ? [0.35, 0.65, 0] : [0.4, 0.2, 0.4];
  return { score: Math.round(sport * w[0] + money * w[1] + youth * w[2]), sport: Math.round(sport), money: Math.round(money), youth: Math.round(youth) };
}

/**
 * Wochenbilanz des Präsidiums (sonntags): Vertrauen nähert sich der Zufriedenheit. Unter 40 gibt es eine Warnung,
 * unter 25 nach mindestens sechs Spielen die Entlassung. Angebote anderer Vereine verfallen.
 */
export function boardWeek(s: Season, c: Club, seed: number): { club: Club; lines: { title: string; text: string; pause: boolean }[] } {
  const m = c.mgr, job = m?.job;
  if (!m || !job || job.fired || weekday(s.date) !== 6) return { club: c, lines: [] };
  const lines: { title: string; text: string; pause: boolean }[] = [];
  const played = s.fixtures.filter(f => f.stage === 'league' && f.result && (f.home === s.user || f.away === s.user)).length;
  const mood = boardMood(s, c);
  let trust = played ? Math.round((job.trust + (mood.score - job.trust) * 0.18) * 10) / 10 : job.trust;
  let j: MgrJob = { ...job, trust, offers: job.offers.filter(o => o.until >= s.date) };
  if (trust < 40 && !job.warned) { j.warned = true; lines.push({ title: 'Das Präsidium ist unzufrieden', pause: true, text: `Vertrauen nur noch ${Math.round(trust)} von 100. Die Erwartung: ${goalText(job.goalPos, table(s).length)}; ${FOCUS_LABEL[job.focus].toLowerCase()}. Wird es nicht besser, droht die Entlassung.` }); }
  if (trust >= 50) j.warned = false;
  if (trust < 25 && played >= 6) {
    j = { ...j, fired: s.date, offers: careerOffers(m, s.date, seed, { low: true, exclude: [s.user] }) };
    lines.push({ title: 'Entlassen', pause: true, text: `Das Präsidium von ${teamById(s.user).name} trennt sich von dir. Im Reiter „Karriere“ warten ${j.offers.length} Angebote anderer Vereine.` });
  }
  // Interesse anderer Vereine: am Monatsanfang, wenn das Profil stark ist
  if (!j.fired && s.date.slice(8) <= '07' && new Rng(hash(s.date + m.name)).next() < 0.25 + m.rep / 200 && j.offers.length < 2) {
    const o = careerOffers(m, s.date, seed, { exclude: [s.user], count: 2 }).filter(x => clubNeed(x.club) > clubNeed(s.user) - 4)[0];
    if (o) { j.offers = [...j.offers, o]; lines.push({ title: 'Angebot für dich', pause: false, text: `${teamById(o.club).name} (${offerLeague(o)}) möchte dich als Manager. Details im Reiter „Karriere“, das Angebot gilt drei Wochen.` }); }
  }
  return { club: { ...c, mgr: { ...m, job: j } }, lines };
}

/**
 * Saisonende: Prämien (Meister, Pokal, Saisonziel), Bekanntheit, Vertrag verlängern oder auslaufen lassen.
 * Liefert den neuen Manager und Meldungen; die Prämien gehen brutto zu Lasten des Vereins.
 */
export function careerSeasonEnd(old: Season, c: Club): { mgr: Manager | undefined; pay: number; lines: string[] } {
  const m = c.mgr;
  if (!m) return { mgr: m, pay: 0, lines: [] };
  const lines: string[] = [];
  const pos = table(old).findIndex(x => x.team === old.user) + 1;
  const champ = old.champion === old.user;
  const cup = (old.intl ?? []).filter(r => r.kind === 'club' && r.winner === old.user);
  let pay = 0, rep = m.rep;
  const titles = [...(champ ? [`Meister ${old.label}`] : []), ...cup.map(r => `${r.name} ${old.label}`)];
  rep = clamp(rep + (champ ? 8 : 0) + cup.length * 6 + (m.job && pos <= m.job.goalPos ? 3 : m.job ? -3 : 0), 0, 100);
  const st = m.career.at(-1);
  let career = st && !st.to && titles.length ? [...m.career.slice(0, -1), { ...st, titles: [...st.titles, ...titles] }] : m.career;
  let job = m.job;
  if (job) {
    if (champ) { pay += job.bonus.title; lines.push(`Meisterprämie ${job.bonus.title} T€`); }
    if (cup.length) { pay += job.bonus.cup * cup.length; lines.push(`Pokalprämie ${job.bonus.cup * cup.length} T€`); }
    const goal = pos <= job.goalPos;
    if (goal) { pay += job.bonus.goal; lines.push(`Saisonziel erreicht (Platz ${pos}): Prämie ${job.bonus.goal} T€`); }
    let trust = clamp(job.trust + (goal ? 12 : -10) + (champ ? 15 : 0), 0, 100);
    const end = seasonEnd(old);
    if (job.until <= end) {
      if (trust >= 50) {
        const salary = r5(job.salary * (1.08 + (champ ? 0.12 : 0)));
        job = { ...job, until: end + 2, salary };
        lines.push(`Dein Vertrag lief aus: Das Präsidium verlängert um zwei Jahre, neues Grundgehalt ${salary} T€.`);
      } else {
        job = { ...job, fired: old.date, offers: careerOffers({ ...m, rep }, old.date, old.seed, { exclude: [old.user] }) };
        lines.push('Dein Vertrag läuft aus und das Präsidium verlängert nicht. Neue Angebote stehen im Reiter „Karriere“.');
        if (career.at(-1) && !career.at(-1)!.to) career = [...career.slice(0, -1), { ...career.at(-1)!, to: old.label, left: 'Vertrag ausgelaufen' }];
      }
    }
    job = { ...job, trust, warned: false, startBalance: undefined, goalPos: boardGoal(old.user, old.league?.country ?? 'fr', old.league?.tier ?? 1) };
  }
  return { mgr: { ...m, rep, career, job, money: Math.round((m.money + pay * 0.6) * 10) / 10, age: m.age + 1, salary: job?.salary ?? m.salary }, pay, lines };
}
