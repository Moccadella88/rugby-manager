/**
 * Moral der eigenen Spieler (0–100, 60 normal). Sie strebt jede Woche zu einem Zielwert, der sich aus vielen
 * Einflüssen ergibt: Spielzeit gemessen an der Erwartung, Vertrag und Gehalt, Transferliste, Teamerfolg,
 * Landsleute im Kader, Führungsspieler, Diven und Teamplayer, Form, Verletzung, Zeit im Verein und Gespräche
 * mit dem Trainer. Sie wirkt im Spiel (Bewertungen), im Training und bei Vertragsverhandlungen. Sehr unzufriedene
 * Spieler äußern einen Wechselwunsch.
 */
import { staffEffects } from './staff.ts';
import { mgrEffects } from './manager.ts';
import { RuleError } from '../match/rules.ts';
import { RATING_KEYS } from '../players.ts';
import { salaryOf, type SquadPlayer } from '../squad.ts';
import { TALK_FACTOR, type Club, type PlayerDev, type TalkKind } from '../club.ts';
import { seasonEnd, yearsLeft } from './finance.ts';
import { addDays, isUserFixture, type Season, type SeasonEvent } from './season.ts';

type Ev = Omit<SeasonEvent, 'id'>;
export interface MoraleFactor { label: string; value: number }

export const MORALE_BASE = 60;
export const WANTS_OUT = 25;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const has = (p: SquadPlayer, t: string) => !!p.traits?.includes(t as never);

export const moraleOf = (c: Club, id: string): number => clamp(c.dev[id]?.morale ?? MORALE_BASE, 0, 100);

export function moraleLabel(m: number): { text: string; icon: string; cls: string } {
  if (m >= 80) return { text: 'Begeistert', icon: '😃', cls: 'top' };
  if (m >= 65) return { text: 'Zufrieden', icon: '🙂', cls: 'good' };
  if (m >= 45) return { text: 'Ausgeglichen', icon: '😐', cls: 'ok' };
  if (m >= WANTS_OUT) return { text: 'Unzufrieden', icon: '🙁', cls: 'weak' };
  return { text: 'Frustriert', icon: '😠', cls: 'bad' };
}

const ovr = (c: Club, id: string) => { const r = c.rt[id]; return r ? RATING_KEYS.reduce((a, k) => a + r[k], 0) / RATING_KEYS.length : 50; };

/** Erwartete Rolle: Rang unter den Spielern derselben Stammposition (0 = Stammspieler) */
export function roleOf(c: Club, p: SquadPlayer): 'starter' | 'rotation' | 'reserve' {
  const same = c.squad.players.filter(x => x.natural === p.natural).sort((a, b) => ovr(c, b.id) - ovr(c, a.id));
  const i = same.findIndex(x => x.id === p.id);
  return i <= 0 ? 'starter' : i === 1 ? 'rotation' : 'reserve';
}
export const ROLE_LABEL = { starter: 'Stammspieler', rotation: 'Rotationsspieler', reserve: 'Ergänzungsspieler' } as const;

/** Alle Einflüsse auf die Moral eines Spielers (für Anzeige und Wochenrechnung) */
export function moraleFactors(c: Club, s: Season, id: string): MoraleFactor[] {
  const p = c.squad.players.find(x => x.id === id), d: PlayerDev | undefined = c.dev[id];
  if (!p || !d) return [];
  const out: MoraleFactor[] = [];
  const add = (label: string, value: number) => { if (value) out.push({ label, value }); };
  const end = seasonEnd(s), f = c.fin, ct = f?.contracts[id];
  // Spielzeit gemessen an der Rolle
  const apps = d.apps ?? [], role = roleOf(c, p);
  if (apps.length >= 2) {
    const avg = apps.reduce((a, m) => a + m, 0) / apps.length, played = apps.filter(m => m >= 40).length;
    if (role === 'starter') add(avg < 30 ? 'Sieht sich als Stammspieler, sitzt aber draußen' : avg >= 50 ? 'Gesetzt als Stammspieler' : 'Nicht immer in der Startformation', avg < 30 ? -12 : avg >= 50 ? 4 : -3);
    else if (role === 'rotation') add(avg >= 20 ? 'Bekommt regelmäßig Einsätze' : 'Kaum Einsätze', avg >= 20 ? 3 : -5);
    else add(played ? 'Hat seine Chance bekommen' : 'Wartet auf seine Chance', played ? 6 : (d.age >= 27 ? -5 : -1));
  }
  // Vertrag und Gehalt
  if (ct) {
    const fair = salaryOf(p, d.age, role !== 'reserve');
    const q = ct.salary / Math.max(10, fair);
    if (ct.loan) add('Leihspieler: will sich empfehlen', 3);
    else if (q < 0.8) add('Fühlt sich unterbezahlt', -8);
    else if (q >= 1.15) add('Gut bezahlt', 4);
    const month = Number(s.date.slice(5, 7));
    if (!ct.loan && yearsLeft(ct, end) === 0 && month >= 1 && month <= 6 && !f?.leaving?.[id]) add('Ungewisse Zukunft: Vertrag läuft aus', -4);
    if (!ct.loan && yearsLeft(ct, end) >= 2) add('Langfristiger Vertrag gibt Sicherheit', 2);
    if (end - 1 - ct.since >= 4) add('Mit dem Verein verwurzelt', 3);
  }
  const st = f?.market[id];
  if (st === 'transfer') add('Steht auf der Transferliste', -10);
  if (st === 'loan') add(d.age <= 22 ? 'Freut sich auf Spielpraxis bei einer Leihe' : 'Soll verliehen werden', d.age <= 22 ? 2 : -4);
  // Neu im Verein, Landsleute
  const fresh = d.joined && addDays(d.joined, 42) >= s.date;
  if (fresh) add('Neu im Verein, voller Tatendrang', 6);
  const mates = c.squad.players.filter(x => x.id !== id && x.nat && x.nat === p.nat).length;
  if (p.nat && mates === 0) add(fresh ? 'Einziger Landsmann: Sprache und Heimweh' : 'Einziger Landsmann im Kader', fresh ? -6 : -3);
  else if (mates >= 3) add('Viele Landsleute im Kader', 2);
  // Sportpsychologe im Stab
  const psy = staffEffects(f?.staff).morale;
  if (psy) add(psy > 0 ? 'Sportpsychologe stärkt den Kopf' : 'Sportpsychologe ohne Draht zur Mannschaft', psy);
  // Menschenführung des Managers
  const lead = c.mgr ? mgrEffects(c.mgr).morale : 0;
  if (lead) add(lead > 0 ? 'Der Manager findet die richtigen Worte' : 'Der Manager erreicht die Mannschaft nicht', lead);
  // Mannschaft
  const leaders = c.squad.players.filter(x => has(x, 'leader')).length;
  if (leaders === 1 || leaders === 2) add('Führungsspieler geben Halt', 2);
  else if (leaders >= 3) add('Zu viele Häuptlinge in der Kabine', -2);
  const divas = c.squad.players.filter(x => x.id !== id && has(x, 'diva')).length;
  if (divas) add('Unruhe durch Diven im Kader', -Math.min(4, divas * 2));
  const tps = c.squad.players.filter(x => x.id !== id && has(x, 'teamplayer')).length;
  if (tps) add('Teamplayer sorgen für gute Stimmung', Math.min(3, tps));
  // Mannschaftsgefühl (Trainingslager, Vereinsabende)
  const spirit = c.spirit ?? 50;
  add(spirit >= 60 ? 'Starkes Mannschaftsgefühl' : spirit <= 40 ? 'Wenig Zusammenhalt in der Mannschaft' : 'Mannschaftsgefühl', Math.round((spirit - 50) / 6));
  const unhappy = c.squad.players.filter(x => x.id !== id && c.dev[x.id]?.wants).length;
  if (unhappy >= 2) add('Mehrere Spieler wollen weg', -3);
  // Teamerfolg (letzte fünf Spiele)
  const last = s.fixtures.filter(x => x.result && isUserFixture(s, x)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  if (last.length) {
    const bal = last.reduce((a, x) => { const own = x.home === s.user ? x.result!.h : x.result!.a, opp = x.home === s.user ? x.result!.a : x.result!.h; return a + Math.sign(own - opp); }, 0);
    add(bal >= 3 ? 'Siegesserie' : bal > 0 ? 'Das Team gewinnt' : bal < -2 ? 'Niederlagenserie' : bal < 0 ? 'Das Team verliert zu oft' : '', bal * 2);
  }
  // Persönliches
  if (p.form >= 65) add('In Topform', 3); else if (p.form <= 35) add('Formtief', -3);
  if (d.injury) add(`Verletzt (${d.injury.what})`, -6);
  if (has(p, 'pro')) add('Musterprofi', 2);
  if (d.talk && d.talk.until >= s.date) add(TALK_FACTOR[d.talk.kind] ?? 'Gespräch mit dem Trainer', d.talk.value);
  // Diven reagieren stärker auf Negatives, Teamplayer gelassener
  const k = has(p, 'diva') ? 2 : has(p, 'teamplayer') ? 0.5 : 1;
  return out.map(x => (x.value < 0 && k !== 1 ? { ...x, value: Math.round(x.value * k) } : x));
}

export const moraleTarget = (c: Club, s: Season, id: string): number => clamp(MORALE_BASE + moraleFactors(c, s, id).reduce((a, x) => a + x.value, 0), 0, 100);

/** Wochenrechnung (sonntags): Moral bewegt sich zum Zielwert, Wechselwünsche entstehen oder verschwinden */
export function moraleWeek(c0: Club, s: Season): { club: Club; events: Ev[] } {
  const dev = { ...c0.dev }, ev: Ev[] = [];
  const c = { ...c0, dev };
  for (const p of c0.squad.players) {
    const d0 = c0.dev[p.id];
    if (!d0) continue;
    const m0 = d0.morale ?? MORALE_BASE, target = moraleTarget(c0, s, p.id);
    const rate = has(p, 'pro') ? 0.25 : 0.35;
    const m = clamp(Math.round(m0 + (target - m0) * rate), 0, 100);
    const d: PlayerDev = { ...d0, morale: m };
    if (d.talk && d.talk.until < s.date) delete d.talk;
    if (m < WANTS_OUT && !d.wants && !p.pc) {
      d.wants = true;
      const worst = moraleFactors(c0, s, p.id).sort((a, b) => a.value - b.value)[0];
      ev.push({ date: s.date, kind: 'player', title: `Wechselwunsch: ${p.name}`, pause: true, players: [p.id],
        text: `${p.name} ist frustriert${worst ? ` (${worst.label})` : ''} und bittet um einen Wechsel. Andere Vereine bekommen das mit. Ein Gespräch, mehr Einsatzzeit oder ein besserer Vertrag können ihn umstimmen.` });
    } else if (d.wants && m >= 45) {
      d.wants = false;
      ev.push({ date: s.date, kind: 'player', title: `${p.name} bleibt gern`, pause: false, players: [p.id], text: `${p.name} hat seinen Wechselwunsch zurückgezogen, die Stimmung ist wieder besser.` });
    }
    dev[p.id] = d;
  }
  return { club: c, events: ev };
}

/** Moral als Wirkung im Spiel (gleiche Skala wie Ereignisse: ±15 → Bewertungen) */
export function moraleMods(c: Club): Record<string, { morale: number; focus: number }> {
  const out: Record<string, { morale: number; focus: number }> = {};
  for (const p of c.squad.players) {
    const m = c.dev[p.id]?.morale;
    if (m === undefined) continue;
    const v = Math.round((m - MORALE_BASE) / 6);
    if (v) out[p.id] = { morale: v, focus: 0 };
  }
  return out;
}

/** Ereignis- und Moralwirkung zusammenführen */
export function mergeMods(...ms: Record<string, { morale: number; focus: number }>[]): Record<string, { morale: number; focus: number }> {
  const out: Record<string, { morale: number; focus: number }> = {};
  for (const m of ms) for (const [id, v] of Object.entries(m)) { const o = out[id] ?? { morale: 0, focus: 0 }; out[id] = { morale: o.morale + v.morale, focus: o.focus + v.focus }; }
  return out;
}

/**
 * Gespräch mit dem Trainer (einmal in zwei Wochen je Spieler). Loben wirkt bei guter Form, Kritik weckt
 * Kämpfer und Musterprofis, kränkt aber Diven. Ein Einsatzversprechen hebt die Moral sofort, muss aber
 * in den nächsten drei Spielen eingelöst werden (mindestens 40 Minuten), sonst fühlt er sich belogen.
 */
export function talkTo(c: Club, s: Season, id: string, kind: TalkKind): { club: Club; text: string } {
  const p = c.squad.players.find(x => x.id === id), d = c.dev[id];
  if (!p || !d) throw new RuleError('Diesen Spieler gibt es nicht.');
  if (d.talk && d.talk.until > addDays(s.date, 7)) throw new RuleError(`Du hast erst kürzlich mit ${p.name} gesprochen. Gib ihm etwas Zeit.`);
  if (kind === 'promise' && d.promise) throw new RuleError(`Du hast ${p.name} schon Einsätze versprochen.`);
  let value = 0, text = '', now = 0, form = 0;
  const diva = has(p, 'diva'), tough = has(p, 'fighter') || has(p, 'pro');
  if (kind === 'praise') {
    value = p.form >= 55 ? 6 : 2; now = value;
    text = p.form >= 55 ? `${p.name} freut sich über das Lob, er weiß, dass er gut drauf ist.` : `${p.name} nimmt das Lob höflich an, ahnt aber, dass er gerade nicht seine beste Phase hat.`;
  } else if (kind === 'encourage') {
    // Aufbauen: je schlechter es ihm geht, desto mehr hilft es
    const low = (d.morale ?? MORALE_BASE) < 45 || p.form <= 40 || !!d.injury;
    value = low ? 8 : (d.morale ?? MORALE_BASE) > 70 ? 1 : 3; now = value; form = low ? 2 : 0;
    text = low ? `${p.name} tut das Gespräch sichtlich gut. Er weiß jetzt, dass der Trainer an ihn glaubt.` : (d.morale ?? MORALE_BASE) > 70 ? `${p.name} lächelt: Aufbauen muss man ihn gerade nicht.` : `${p.name} bedankt sich für die aufmunternden Worte.`;
  } else if (kind === 'spur') {
    // Anspornen: klares Ziel, Kämpfer blühen auf; wer schon am Boden ist, fühlt sich unter Druck gesetzt
    const m = d.morale ?? MORALE_BASE;
    if (m < 40) { value = -4; now = -4; form = 0; text = `${p.name} fühlt sich unter Druck gesetzt. In seiner Lage hätte er eher Zuspruch gebraucht.`; }
    else { value = tough ? 5 : diva ? 2 : 3; now = value; form = tough ? 6 : 3; text = tough ? `${p.name} nimmt die Herausforderung an: Er will dir im Training beweisen, dass er mehr kann.` : `${p.name} nickt: Das Ziel ist klar, er will daran arbeiten.`; }
  } else if (kind === 'trust') {
    const role = roleOf(c, p);
    value = role === 'starter' ? 6 : role === 'rotation' ? 3 : 0; now = value;
    text = role === 'starter' ? `${p.name} fühlt sich in seiner Rolle bestärkt.` : role === 'rotation' ? `${p.name} freut sich, auch wenn er nicht immer spielt.` : `${p.name} glaubt dir nicht ganz: Er spielt ja kaum.`;
  } else if (kind === 'listen') {
    const m = d.morale ?? MORALE_BASE, worried = m < 45 || !!d.wants;
    value = worried ? 9 : 2; now = value;
    text = worried ? `${p.name} redet sich die Sorgen von der Seele. Danach wirkt er deutlich erleichtert.` : `${p.name} plaudert ein wenig, große Sorgen hat er gerade nicht.`;
  } else if (kind === 'criticize') {
    value = diva ? -12 : tough ? -2 : -6; now = value; form = tough ? 6 : diva ? -4 : 2;
    text = diva ? `${p.name} ist schwer gekränkt und schmollt.` : tough ? `${p.name} nimmt die Kritik an und will es im Training allen zeigen.` : `${p.name} schluckt die Kritik. Etwas Wirkung zeigt sie trotzdem.`;
  } else if (kind === 'promise') {
    value = 10; now = 8;
    text = `${p.name} ist erleichtert. Jetzt muss er in den nächsten drei Spielen auch spielen (mindestens 40 Minuten), sonst ist das Vertrauen weg.`;
  } else {
    value = d.age <= 23 ? 7 : 3; now = value;
    text = d.age <= 23 ? `${p.name} hört genau zu: Ein klarer Plan für seine Entwicklung motiviert ihn.` : `${p.name} hört zu, kennt solche Gespräche aber schon.`;
  }
  const nd: PlayerDev = { ...d, morale: clamp((d.morale ?? MORALE_BASE) + now, 0, 100), talk: { kind, value, until: addDays(s.date, 14) }, ...(kind === 'promise' ? { promise: 3 } : {}) };
  const squad = form ? { ...c.squad, players: c.squad.players.map(x => x.id === id ? { ...x, form: clamp(x.form + form, 1, 100) } : x) } : c.squad;
  return { club: { ...c, squad, dev: { ...c.dev, [id]: nd } }, text };
}
