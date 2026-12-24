/**
 * Mannschaftsansprachen vor und nach dem Spiel (zur Halbzeit: match/teamtalk.ts).
 * Aus einem großen Vorrat kommen je Spiel vier Vorschläge in verschiedenen Tonlagen, abhängig von der Lage:
 * Favorit oder Außenseiter, Heim oder Auswärts, wichtiges Spiel, Serie, Tabellenplatz, Stimmung und (danach) Ergebnis.
 * Passt die Ansprache, steigt die Moral der ganzen Mannschaft, sonst bleibt sie gleich oder sinkt.
 * Wer immer wieder denselben Ton anschlägt, erreicht die Spieler immer weniger.
 */
import { Rng } from '../rng.ts';
import type { Club } from '../club.ts';
import { baseTeamName } from './teams.ts';
import { addDays, matchPreview, table, type Fixture, type PlayerMod, type Season } from './season.ts';

export type SpeechKind = 'pre' | 'post';
export type SpeechTone = 'calm' | 'tactic' | 'fire' | 'demand' | 'praise' | 'trust' | 'humor' | 'pride' | 'respect' | 'pressure' | 'story' | 'angry';

export const TONE_LABEL: Record<SpeechTone, string> = {
  calm: 'ruhig', tactic: 'taktisch', fire: 'emotional', demand: 'fordernd', praise: 'lobend', trust: 'vertrauensvoll', humor: 'locker',
  pride: 'stolz', respect: 'respektvoll', pressure: 'Druck', story: 'Geschichte', angry: 'laut',
};

/** Lage vor oder nach dem Spiel */
export type SpeechTag =
  | 'fav' | 'even' | 'under' | 'big' | 'normal' | 'home' | 'away' | 'top' | 'bottom'
  | 'winStreak' | 'loseStreak' | 'lastWin' | 'lastLoss' | 'lowMorale' | 'highMorale'
  | 'winBig' | 'win' | 'draw' | 'loss' | 'lossBig' | 'upsetWin' | 'upsetLoss';

export interface SpeechLine {
  id: string;
  kind: SpeechKind;
  tone: SpeechTone;
  label: string;
  /** Was der Trainer sagt; {n} = Länge der Serie, {opp} = Gegner */
  quote: string;
  /** Wirkung je Lage (Summe ergibt die Passung) */
  fit: Partial<Record<SpeechTag, number>>;
  base?: number;
  /** Steht nur zur Wahl, wenn diese Lage zutrifft */
  when?: SpeechTag[];
}

const L = (kind: SpeechKind, id: string, tone: SpeechTone, label: string, quote: string, fit: SpeechLine['fit'], base = 0, when?: SpeechTag[]): SpeechLine =>
  ({ id, kind, tone, label, quote, fit, base, when });

export const SPEECHES: SpeechLine[] = [
  // Vor dem Spiel
  L('pre', 'p-plan', 'tactic', 'Den Plan durchgehen', 'Wir haben die ganze Woche an drei Dingen gearbeitet. Wenn wir die umsetzen, kümmert sich das Ergebnis um sich selbst.', { even: 1, fav: 0.5, under: 0.3, big: 0.3 }, 0.2),
  L('pre', 'p-video', 'tactic', 'Schwäche des Gegners zeigen', 'Schaut euch das noch mal an: Bei jedem Ruck lassen sie die Seite offen. Genau da gehen wir heute durch.', { even: 0.8, fav: 0.6, under: 0.3 }, 0.2),
  L('pre', 'p-set', 'tactic', 'Gasse und Gedränge', 'Das Spiel entscheidet sich in Gasse und Gedränge. Wenn wir da stehen, stehen wir überall.', { under: 0.4, big: 0.4, even: 0.3 }, 0.4),
  L('pre', 'p-nofear', 'fire', 'Keine Angst vor großen Namen', 'Die haben auch nur zwei Arme und zwei Beine. Heute zeigen wir, dass Namen keine Tries legen.', { under: 1.5, even: 0.3, fav: -1 }),
  L('pre', 'p-physical', 'fire', 'Den Ton angeben', 'Die ersten zehn Minuten gehören uns. Jeder Kontakt, jede Kollision: Wir geben den Ton an.', { under: 0.6, away: 0.5, big: 0.3 }, 0.3),
  L('pre', 'p-final', 'fire', 'Das Spiel eures Lebens', 'Solche Spiele erzählt ihr euren Enkeln. Ich will, dass ihr hinterher sagen könnt: Ich habe nichts zurückgelassen.', { big: 2, normal: -0.8 }),
  L('pre', 'p-break', 'fire', 'Die Pleitenserie beenden', 'Ich habe genug von diesem Gefühl nach dem Abpfiff. Heute ist Schluss damit, heute drehen wir das.', { loseStreak: 1.3, lowMorale: 0.3 }, 0, ['loseStreak']),
  L('pre', 'p-respect', 'respect', 'Den Gegner ernst nehmen', 'Wer glaubt, das wird ein Spaziergang, bleibt in der Kabine. {opp} kommt nicht, um zu verlieren.', { fav: 1.5, even: 0.5, under: -0.6 }),
  L('pre', 'p-danger', 'respect', 'Vor der Bananenschale warnen', 'Genau solche Spiele verlieren Spitzenteams. Konzentration bis zum Schlusspfiff.', { fav: 1, top: 0.6, under: -1 }, 0, ['fav']),
  L('pre', 'p-fans', 'pride', 'Für die Fans', 'Da draußen sitzen Leute, die die ganze Woche auf diese 80 Minuten warten. Gebt ihnen etwas, worüber sie reden.', { home: 1, big: 0.5, away: -0.4 }, 0.2),
  L('pre', 'p-hostile', 'pride', 'Uns gegen alle', 'Das ganze Stadion ist gegen uns. Gut so. Wenn sie still werden, wisst ihr, dass wir alles richtig machen.', { away: 1.2, home: -1, under: 0.3 }),
  L('pre', 'p-together', 'pride', 'Füreinander', 'Schaut euch um. Für die Jungs neben euch geht ihr heute dahin, wo es wehtut.', { big: 0.5, lowMorale: 0.3 }, 0.6),
  L('pre', 'p-shirt', 'pride', 'Das Trikot', 'Dieses Trikot haben schon viele vor euch getragen. Macht ihnen heute Ehre.', { big: 0.6, home: 0.3, loseStreak: 0.3 }, 0.4),
  L('pre', 'p-trust', 'trust', 'Vertrauen aussprechen', 'Ich habe jeden von euch aus einem Grund aufgestellt. Ich vertraue euch, also vertraut euch gegenseitig.', { lowMorale: 1.2, loseStreak: 0.8 }, 0.3),
  L('pre', 'p-captain', 'trust', 'Dem Kapitän das Wort geben', 'Heute sage ich nichts. Das Wort hat euer Kapitän.', { highMorale: 0.5, big: 0.4 }, 0.5),
  L('pre', 'p-silence', 'calm', 'Wenige Worte', 'Ihr wisst alle, was zu tun ist. Mehr muss ich nicht sagen.', { highMorale: 1.2, winStreak: 0.5, lowMorale: -1 }),
  L('pre', 'p-details', 'calm', 'Die kleinen Duelle', 'Gewinnt die kleinen Duelle: jeden Ruck, jeden Ball in der Luft, jeden Tackle. Der Rest kommt von allein.', { even: 0.4 }, 0.6),
  L('pre', 'p-patience', 'calm', 'Geduld', 'Das wird nicht in fünf Minuten entschieden. Bleibt geduldig, haltet den Ball, die Chancen kommen.', { fav: 0.8, big: 0.5, under: -0.2 }),
  L('pre', 'p-free', 'calm', 'Nichts zu verlieren', 'Keiner erwartet etwas von uns. Also spielen wir frei auf, ohne Angst.', { under: 1.5, fav: -1.5, big: 0.3 }),
  L('pre', 'p-demand', 'demand', 'Klare Erwartung', 'Ein Sieg, keine Ausreden. Das ist unser Anspruch, und den will ich heute sehen.', { fav: 1, winStreak: 0.3, under: -1, lowMorale: -0.8 }),
  L('pre', 'p-streak', 'demand', 'Hungrig bleiben', '{n} Siege am Stück sind nichts wert, wenn wir heute nachlassen. Bleibt hungrig!', { winStreak: 1.3, fav: 0.3 }, 0, ['winStreak']),
  L('pre', 'p-topspot', 'demand', 'Oben bleiben', 'Oben bleibt nur, wer jede Woche liefert. Die anderen warten nur darauf, dass wir stolpern.', { top: 1, fav: 0.3 }, 0, ['top']),
  L('pre', 'p-bottom', 'pressure', 'Jeder Punkt zählt', 'Jeder Punkt heute ist ein bisschen weniger Angst im Frühjahr. Wir kämpfen um jeden Zentimeter.', { bottom: 1, lowMorale: -0.3 }, 0, ['bottom']),
  L('pre', 'p-pressure', 'pressure', 'Plätze sind zu vergeben', 'Wer heute patzt, sitzt nächste Woche auf der Tribüne. Jeder Platz ist zu haben.', { highMorale: 0.4, fav: 0.3, lowMorale: -1.5, loseStreak: -0.5 }, -0.1),
  L('pre', 'p-angry', 'angry', 'Auf den Tisch hauen', 'Letzte Woche war peinlich. Ich will heute Leute sehen, die das wiedergutmachen wollen.', { loseStreak: 0.4, highMorale: 0.4, lowMorale: -1.2 }, 0.5, ['lastLoss']),
  L('pre', 'p-joke', 'humor', 'Lockerer Spruch', 'Wer heute den ersten Try legt, muss nicht beim Trikotwaschen helfen. Und jetzt raus mit euch!', { loseStreak: 0.8, highMorale: 0.5, fav: 0.3, big: -0.8 }, 0.1),
  L('pre', 'p-enjoy', 'humor', 'Genießt es', 'Ihr spielt Rugby vor Publikum. Das ist das Beste, was es gibt. Habt Spaß da draußen!', { lowMorale: 0.6, under: 0.5, big: -0.3 }, 0.2),
  L('pre', 'p-story', 'story', 'Eine alte Geschichte', 'Als ich so alt war wie ihr, hatten uns alle abgeschrieben. Wir haben gewonnen, weil keiner aufgegeben hat.', { under: 1.2, loseStreak: 0.5, fav: -0.5 }),
  L('pre', 'p-legend', 'story', 'Der alte Zeugwart', 'Unser Zeugwart ist seit dreißig Jahren dabei. Er sagt, so eine Mannschaft hatte er noch nie. Beweist, dass er recht hat.', { highMorale: 0.5, home: 0.3, big: 0.4 }, 0.3),
  L('pre', 'p-lastwin', 'praise', 'An den letzten Sieg anknüpfen', 'Letzte Woche habt ihr gezeigt, was in euch steckt. Genau das will ich heute wieder sehen.', { winStreak: 0.5, lowMorale: 0.4 }, 0.6, ['lastWin']),

  // Nach dem Spiel
  L('post', 'q-praise', 'praise', 'Großes Lob', 'Das war stark, von der ersten bis zur letzten Minute. Genießt das heute Abend.', { winBig: 1.5, win: 1, draw: -0.3, loss: -1.5, lossBig: -2 }),
  L('post', 'q-fight', 'praise', 'Kampfgeist loben', 'Das war nicht schön, aber das war Kampf. So einen Sieg muss man sich verdienen.', { win: 1.2, draw: 0.6, winBig: -0.3, loss: -0.5 }),
  L('post', 'q-hero', 'praise', 'Einen hervorheben', 'Einer ist heute besonders vorangegangen. Ihr wisst, wen ich meine. Applaus!', { win: 0.9, winBig: 0.8, draw: 0.3, loss: -0.4 }),
  L('post', 'q-streak', 'praise', 'Die Serie würdigen', 'Das ist Sieg Nummer {n} in Folge. So etwas passiert nicht zufällig.', { winStreak: 1.5 }, 0, ['winStreak']),
  L('post', 'q-grounded', 'calm', 'Auf dem Boden bleiben', 'Schöner Sieg, aber nächste Woche zählt das nichts mehr. Morgen früh sind wir wieder bei null.', { winBig: 1, win: 0.5, winStreak: 0.5, loss: -1, lossBig: -1 }),
  L('post', 'q-analysis', 'tactic', 'Sachliche Analyse', 'Wir schauen uns das Video in Ruhe an. Es gab Gutes und es gab Fehler. Beides nehmen wir mit.', { draw: 1, loss: 0.6, win: 0.4, lossBig: 0.2 }),
  L('post', 'q-lucky', 'calm', 'Glück gehabt', 'Heute war das Glück auf unserer Seite. Darauf verlassen wir uns nicht noch mal.', { win: 1 }, 0, ['win']),
  L('post', 'q-rest', 'calm', 'Erholung zuerst', 'Eisbad, Essen, Schlaf. Über das Spiel reden wir morgen.', { lossBig: 0.2 }, 0.5),
  L('post', 'q-silence', 'calm', 'Schweigen', '(Der Trainer sagt kein Wort, schaut jeden Einzelnen an und verlässt die Kabine.)', { lossBig: 0.8, upsetLoss: 0.8, loss: 0.2, win: -1, winBig: -1.2 }),
  L('post', 'q-chin', 'trust', 'Kopf hoch', 'Heute hat es nicht gereicht, aber ich habe gesehen, dass ihr gekämpft habt. Darauf bauen wir auf.', { loss: 1.5, lossBig: 0.6, draw: 0.5, win: -0.5, winBig: -0.8 }),
  L('post', 'q-blame', 'trust', 'Auf die eigene Kappe nehmen', 'Die Niederlage geht auf mich. Ich hätte euch besser vorbereiten müssen.', { loss: 1, lossBig: 1, upsetLoss: 0.5, win: -1, winBig: -1 }),
  L('post', 'q-crisis', 'trust', 'Zusammenhalt in der Krise', 'Draußen werden sie uns jetzt abschreiben. Hier drin halten wir zusammen. Jetzt zeigt sich, wer ein Team ist.', { loseStreak: 1.5 }, 0, ['loseStreak']),
  L('post', 'q-drawok', 'trust', 'Den Punkt mitnehmen', 'Ein Unentschieden ist kein Weltuntergang. Nächste Woche machen wir daraus einen Sieg.', { draw: 1, away: 0.5, under: 0.5, fav: -0.3 }, 0, ['draw']),
  L('post', 'q-drawlost', 'demand', 'Sieg verschenkt', 'Das war ein Sieg, den wir aus der Hand gegeben haben. Daraus müssen wir lernen.', { draw: 0.5, fav: 1, under: -1 }, 0, ['draw']),
  L('post', 'q-more', 'demand', 'Mehr verlangen', 'Gewonnen, ja. Aber so schlagen wir die Großen nicht. Da will ich mehr sehen.', { win: 1, winBig: -0.5, loss: 0.3, lowMorale: -0.8 }),
  L('post', 'q-upset', 'pride', 'Niemand hat an uns geglaubt', 'Die halbe Liga hat uns abgeschrieben. Erinnert euch an dieses Gefühl, das gehört euch.', { upsetWin: 2 }, 0, ['upsetWin']),
  L('post', 'q-fans', 'pride', 'Den Fans danken', 'Geht noch mal raus und bedankt euch bei den Fans. Die waren heute unser 16. Mann.', { home: 0.8, win: 0.5, loss: 0.2 }, 0.2),
  L('post', 'q-party', 'humor', 'Die erste Runde geht auf mich', 'Heute Abend geht die erste Runde auf mich. Und morgen ist trainingsfrei!', { upsetWin: 1.5, winBig: 1, win: 0.5, draw: -0.5, loss: -2, lossBig: -2 }),
  L('post', 'q-gallows', 'humor', 'Galgenhumor', 'Immerhin war die Busfahrt schön. Und jetzt: Mund abwischen, weitermachen.', { loss: 1, draw: 0.5, lossBig: -0.5, upsetLoss: -0.8, win: -0.3 }),
  L('post', 'q-better', 'respect', 'Den Gegner anerkennen', '{opp} war heute einfach besser. Das zuzugeben ist keine Schande, daraus lernen wir.', { lossBig: 0.6, loss: 0.4, under: 0.8, upsetLoss: -1.5, win: -1 }),
  L('post', 'q-tough', 'respect', 'Harter Brocken', 'Gegen {opp} muss man erst mal gewinnen. Das war ein richtig gutes Stück Arbeit.', { win: 0.6, under: 0.8, upsetWin: 0.5, fav: -0.6 }, 0, ['win', 'winBig']),
  L('post', 'q-places', 'pressure', 'Neu aufstellen', 'Einige haben heute Werbung für sich gemacht, andere nicht. Nächste Woche wird neu aufgestellt.', { loss: 0.4, lossBig: 0.5, win: -0.5, winBig: -0.8, lowMorale: -1 }, -0.1),
  L('post', 'q-angry', 'angry', 'Wutrede', 'So etwas will ich nie wieder sehen. Das war nicht unser Rugby, das war Arbeitsverweigerung.', { lossBig: 1, upsetLoss: 0.8, win: -2, winBig: -2, draw: -0.5, lowMorale: -1 }),
  L('post', 'q-ref', 'angry', 'Über den Schiedsrichter schimpfen', 'Mit diesem Schiedsrichter war heute nichts zu holen! Euch mache ich keinen Vorwurf.', { loss: 0.7, lossBig: -0.6, draw: 0.3, win: -1, winBig: -1 }),
  L('post', 'q-story', 'story', 'Die Niederlage von damals', 'Ich habe als Spieler mal mit 50 Punkten verloren. Eine Woche später haben wir den Tabellenführer geschlagen. Kopf hoch.', { lossBig: 1.3, loss: 0.5, win: -0.6, winBig: -0.8 }),
];

/** Zuletzt gehaltene Ansprachen */
export interface SpeechLog { ids: string[]; tones: string[] }

export interface SpeechContext { kind: SpeechKind; tags: SpeechTag[]; opp: string; streak: number; fixture: string }

const avgMorale = (c: Club) => {
  const v = c.squad.players.map(p => c.dev[p.id]?.morale ?? 60);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 60;
};

/** Lage vor dem Spiel (kind 'pre') oder danach (kind 'post', f mit Ergebnis) */
export function speechContext(s: Season, club: Club, f: Fixture, kind: SpeechKind): SpeechContext {
  const home = f.home === s.user, oppId = home ? f.away : f.home;
  const tags: SpeechTag[] = [home ? 'home' : 'away'];
  const rows = table(s), n = rows.length || 14;
  const pos = rows.findIndex(r => r.team === s.user) + 1, opos = rows.findIndex(r => r.team === oppId) + 1;
  const played = rows.find(r => r.team === s.user)?.played ?? 0;
  // Favorit nach der Prognose (Mannschaftsstärke und Heimvorteil), sonst nach Tabelle
  let win: number | null = null;
  try { const o = matchPreview(s, club, f.id).odds; win = home ? o.home : o.away; } catch { /* Prognose nicht verfügbar */ }
  if (win !== null && win > 1) win /= 100;
  const gap = pos && opos && played >= 3 ? opos - pos : 0;
  const odds: SpeechTag = win !== null ? (win >= 0.6 ? 'fav' : win <= 0.3 ? 'under' : 'even')
    : gap >= Math.max(3, n / 4) ? 'fav' : gap <= -Math.max(3, n / 4) ? 'under' : 'even';
  tags.push(odds);
  tags.push(f.stage !== 'league' || f.ko ? 'big' : 'normal');
  if (pos && played >= 3 && pos <= 3) tags.push('top');
  if (pos && played >= 3 && pos > n - 3) tags.push('bottom');
  const past = s.fixtures.filter(x => x.result && !x.friendly && (x.home === s.user || x.away === s.user))
    .sort((a, b) => b.date.localeCompare(a.date));
  const res = (x: Fixture) => { const h = x.home === s.user, u = h ? x.result!.h : x.result!.a, t = h ? x.result!.a : x.result!.h; return { u, t, w: u > t ? 1 : u < t ? -1 : 0 }; };
  let streak = 0;
  for (const x of past) { const w = res(x).w; if (!w || (streak && Math.sign(streak) !== w)) break; streak += w; }
  if (streak >= 3) tags.push('winStreak');
  if (streak <= -3) tags.push('loseStreak');
  const prev = kind === 'pre' ? past[0] : past.find(x => x.id !== f.id);
  if (prev) { const w = res(prev).w; if (w > 0) tags.push('lastWin'); if (w < 0) tags.push('lastLoss'); }
  const mo = avgMorale(club);
  if (mo < 45) tags.push('lowMorale');
  if (mo > 70) tags.push('highMorale');
  if (kind === 'post' && f.result) {
    const { u, t } = res(f), d = u - t;
    tags.push(d >= 15 ? 'winBig' : d > 0 ? 'win' : d === 0 ? 'draw' : d > -15 ? 'loss' : 'lossBig');
    if (d >= 15) tags.push('win');
    if (d <= -15) tags.push('loss');
    if (d > 0 && odds === 'under') tags.push('upsetWin');
    if (d < 0 && odds === 'fav') tags.push('upsetLoss');
  }
  return { kind, tags, opp: baseTeamName(oppId), streak: Math.abs(streak), fixture: f.id };
}

const logOf = (c: Club): SpeechLog => c.speeches ?? { ids: [], tones: [] };

/** Passung einer Ansprache zur Lage (ohne Wiederholung) */
export function speechFit(line: SpeechLine, ctx: SpeechContext): number {
  return (line.base ?? 0) + ctx.tags.reduce((a, t) => a + (line.fit[t] ?? 0), 0);
}

/** Wie oft der Ton zuletzt (letzte drei Ansprachen dieser Art) gewählt wurde */
export function toneRepeats(c: Club, kind: SpeechKind, tone: SpeechTone): number {
  return logOf(c).tones.filter(t => t.startsWith(kind + ':')).slice(-3).filter(t => t === `${kind}:${tone}`).length;
}

export const fillQuote = (q: string, ctx: SpeechContext) => q.replace(/\{n\}/g, String(ctx.streak)).replace(/\{opp\}/g, ctx.opp || 'Der Gegner');

/** Vier Vorschläge in verschiedenen Tonlagen; kürzlich gehaltene Ansprachen sind gesperrt, mindestens einer passt */
export function speechOptions(c: Club, ctx: SpeechContext, seed: number, count = 4): SpeechLine[] {
  const r = new Rng(seed >>> 0), recent = new Set(logOf(c).ids.slice(-10));
  const pool = SPEECHES.filter(l => l.kind === ctx.kind && !recent.has(l.id) && (!l.when || l.when.some(t => ctx.tags.includes(t))));
  const shuffled = pool.map(l => ({ l, k: r.next() })).sort((a, b) => a.k - b.k).map(x => x.l);
  const out: SpeechLine[] = [];
  const good = shuffled.find(l => speechFit(l, ctx) >= 1);
  if (good) out.push(good);
  for (const l of shuffled) {
    if (out.length >= count) break;
    if (!out.includes(l) && !out.some(o => o.tone === l.tone)) out.push(l);
  }
  for (const l of shuffled) { if (out.length >= count) break; if (!out.includes(l)) out.push(l); }
  return out.map(l => ({ l, k: r.next() })).sort((a, b) => a.k - b.k).map(x => x.l);
}

const REACT = {
  great: ['Die Kabine bebt. Man sieht es in den Augen: Die Worte sitzen.', 'Lauter Jubel, die Spieler klatschen sich ab. Genau der richtige Ton.', 'Gänsehaut. Selbst der Physiotherapeut ballt die Faust.'],
  good: ['Die Mannschaft nickt. Die Ansprache kommt an.', 'Ein paar Spieler klopfen sich auf die Brust. Das hat gepasst.', 'Konzentrierte Gesichter. Die Botschaft ist angekommen.'],
  flat: ['Höflicher Applaus, mehr nicht. Die Worte verpuffen.', 'Die Spieler hören zu, aber so richtig erreicht es sie nicht.', 'Einige schauen auf ihre Schuhe. Kein Effekt.'],
  bad: ['Betretenes Schweigen. Das passte überhaupt nicht zur Lage.', 'Ein paar Spieler schütteln den Kopf. Die Stimmung kippt.', 'Unruhe in der Kabine. Diese Ansprache ging nach hinten los.'],
};

export interface SpeechResult { morale: number; text: string; repeated: boolean }

/** Wirkung: Moral der Mannschaft −4 bis +4 (Wiederholung desselben Tons schwächt ab) */
export function speechEffect(c: Club, line: SpeechLine, ctx: SpeechContext, seed: number): SpeechResult {
  const rep = toneRepeats(c, ctx.kind, line.tone), raw = speechFit(line, ctx) - 0.6 * rep;
  const morale = Math.round(Math.max(-2, Math.min(2, raw)) * 2);
  const r = new Rng((seed ^ 0x5eec) >>> 0), pick = (a: string[]) => a[Math.floor(r.next() * a.length)];
  let text = pick(morale >= 3 ? REACT.great : morale >= 1 ? REACT.good : morale <= -1 ? REACT.bad : REACT.flat);
  if (rep) text += rep >= 2 ? ' Manche verdrehen die Augen: Diesen Ton haben sie in letzter Zeit zu oft gehört.' : ' Den Ton kennen die Spieler allerdings schon vom letzten Mal.';
  return { morale, text, repeated: rep > 0 };
}

/** Ansprache halten: Moral wirkt vor dem Spiel bis zum Spieltag, danach eine Woche lang */
export function giveSpeech(s: Season, c: Club, line: SpeechLine, ctx: SpeechContext, seed: number): { season: Season; club: Club; result: SpeechResult } {
  const result = speechEffect(c, line, ctx, seed);
  const log = logOf(c);
  const club: Club = { ...c, speeches: { ids: [...log.ids, line.id].slice(-16), tones: [...log.tones, `${ctx.kind}:${line.tone}`].slice(-12) } };
  if (!result.morale) return { season: s, club, result };
  const until = ctx.kind === 'pre' ? s.date : addDays(s.date, 6);
  const label = ctx.kind === 'pre' ? 'Ansprache vor dem Spiel' : 'Ansprache nach dem Spiel';
  const mods: PlayerMod[] = c.squad.players.map(p => ({ player: p.id, until, morale: result.morale, focus: 0, label }));
  return { season: { ...s, mods: [...s.mods.filter(m => m.label !== label), ...mods] }, club, result };
}
