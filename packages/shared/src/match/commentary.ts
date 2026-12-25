import { HALFWAY, OWN_TRY, TRY } from '../constants.ts';
import { OFFICIAL_MINUTES, officialMinute, type MatchEvent, type MatchState } from './types.ts';
import type { PlayerState } from '../players.ts';
import { emptyPStats, fmtRating, matchRating, type PlayerMatchStats, type PStatKey } from './ratings.ts';

/**
 * Liveticker mit Kommentar (Textmodus): macht aus den Ereignissen eines Zugs kurze Szenen-Kommentare
 * wie ein Radioreporter. Rein und deterministisch: gleiche Ereignisse ergeben denselben Text.
 */
export type TickerKind = 'try' | 'score' | 'miss' | 'card' | 'pen' | 'big' | 'set' | 'kick' | 'sub' | 'whistle' | 'info' | 'play' | 'form';

/** highlights: nur die großen Szenen; text: zusätzlich jeder Spielzug mit Namen und Kommentare zur Leistung der Spieler */
export type TickerMode = 'highlights' | 'text';

export interface TickerLine {
  /** Spielminute */
  min: number;
  kind: TickerKind;
  /** Team, um das es geht (h = Rot, g = Weiß), wenn eindeutig */
  team?: 'h' | 'g';
  text: string;
}

/** Wählt eine Variante abhängig von einem Schlüssel (stabil, ohne Zufall) */
function pick<T>(list: readonly T[], key: number): T {
  return list[Math.abs(Math.imul(key | 0, 2654435761) >>> 0) % list.length];
}


/** Name aus einem Logtext wie "Nr. 7 Jonas Brandt": der erste Spieler, dessen Nummer und voller Name im Text stehen */
const whoIn = (t: string, players: readonly PlayerState[]): string | null => {
  for (const m of t.matchAll(/Nr\. (\d+) /g)) {
    const p = players.find(q => (q.shirt ?? q.n) === Number(m[1]) && t.startsWith(q.name, m.index + m[0].length));
    if (p) return `${p.name} (${p.shirt ?? p.n})`;
  }
  return null;
};

/**
 * Kommentar zu einem Zug. before: Spielstand vor dem Zug (für Minute und Ballbesitz), after: danach.
 * quiet: Zahl der Züge seit dem letzten Kommentar; nach einigen ruhigen Zügen beschreibt der Reporter die Lage.
 */
export function commentate(events: readonly MatchEvent[], before: MatchState | null, after: MatchState, quiet = 0, mode: TickerMode = 'highlights'): TickerLine[] {
  const out: TickerLine[] = [];
  const min = Math.min(OFFICIAL_MINUTES, (after.clock ? officialMinute(after.clock) : 0) + 1);
  const N = after.teamNames, key0 = after.seed * 31 + after.phase * 7;
  const add = (kind: TickerKind, text: string, team?: 'h' | 'g') => out.push({ min, kind, text, team });
  // Die Engine schreibt Farben statt Heim/Gast ("Weiß"); für die Erkennung zurück in die internen Begriffe
  const norm = (t: string) => t.replace(/von Weiß/g, 'des Gasts').replace(/\bWEISS\b/g, 'GAST').replace(/\bWeiß\b/g, 'Gast').replace(/\bROT\b/g, 'HEIM');
  events = events.map(e => (e.type === 'log' || e.type === 'banner' ? { ...e, text: norm(e.text) } : e));
  const logs = events.filter((e): e is Extract<MatchEvent, { type: 'log' }> => e.type === 'log').map(e => e.text);
  // Spielstand zum Zeitpunkt der Szene (mehrere Punkte in einem Zug möglich)
  const sc = { ...(before?.score ?? { h: 0, g: 0 }) };
  const fmtScore = (_s: MatchState) => `${N.h} ${sc.h} : ${sc.g} ${N.g}`;
  let at = 0;
  // Nächster passender Logtext ab dem aktuellen Ereignis (Banner stehen vor ihrem Logtext)
  const find = (re: RegExp) => {
    for (let j = at; j < events.length; j++) { const e = events[j]; if (e.type === 'log' && re.test(e.text)) return e.text; }
    return logs.find(t => re.test(t));
  };
  let i = 0, holder: string | null = before?.ball.held ?? null;
  // Name zu "Nr. 13": im Team des letzten Ballträgers, sonst irgendein Spieler mit der Nummer
  const name = (t: string, fallback: string): string => {
    const full = whoIn(t, after.players);
    if (full) return full;
    const m = /Nr\. (\d+)/.exec(t);
    if (!m) return fallback;
    const team = /Gast|Weiß/.test(t) ? 'g' : after.players.find(p => p.id === holder)?.team;
    const p = after.players.find(q => q.n === Number(m[1]) && (!team || q.team === team));
    return p ? `${p.name} (${p.shirt ?? p.n})` : fallback;
  };
  let big = false;
  const firstSentence = (t: string) => t.split(/\. (?=[A-ZÄÖÜ])/)[0].replace(/\.$/, '');
  for (const ev of events) {
    at = i;
    const k = key0 + i++;
    if (ev.type === 'hold' && ev.id) holder = ev.id;
    if (ev.type === 'score') { sc.h = ev.h; sc.g = ev.g; }
    if (ev.type === 'banner') {
      const b = ev.text;
      if (b === 'KICK-OFF') {
        const t = find(/Kick-off durch/);
        const team = t && t.includes(N.h) ? 'h' : 'g';
        const first = (!before || before.phase === 0) && !out.some(o => o.kind === 'whistle');
        add('whistle', first ? pick([
          `Anpfiff! ${N[team]} stößt an, der Ball steigt hoch in den Himmel.`,
          `Los geht's! ${N[team]} tritt den Kick-off, beide Packungen sind bereit.`,
        ], k) : pick([
          `Wiederanstoß ${N[team]}. Der Ball steigt hoch, die Jäger laufen an.`,
          `${N[team]} tritt den Kick-off, beide Teams sortieren sich neu.`,
        ], k), team);
      } else if (b.startsWith('TRY')) {
        const team = b === 'TRY!' ? 'h' : 'g';
        const t = find(/legt ab/);
        const n = t ? name(t, team === 'h' ? 'ein Spieler von Rot' : 'ein Spieler von Weiß') : (team === 'h' ? 'ein Spieler von Rot' : 'ein Spieler von Weiß');
        add('try', pick([
          `VERSUUUCH! ${n} legt den Ball hinter der Linie ab! ${fmtScore(after)}.`,
          `TRY! Was für ein Abschluss von ${n}! Die Fans von ${N[team]} springen auf. ${fmtScore(after)}.`,
          `Und er ist drin! ${n} drückt den Ball zum Versuch auf den Boden. ${fmtScore(after)}.`,
        ], k), team);
      } else if (b === '+2 CONVERSION') add('score', pick([`Die Erhöhung sitzt, zwei weitere Punkte für ${N.h}.`, `Sauber zwischen die Stangen: Conversion verwandelt.`], k), 'h');
      else if (b === '+3 PENALTY' || b === '+3 DROP-GOAL') {
        const t = find(/sitzt/);
        add('score', `${b === '+3 PENALTY' ? 'Penalty' : 'Drop-Goal'}! ${t ? name(t, 'Der Kicker') : 'Der Kicker'} trifft für ${N.h}. ${fmtScore(after)}.`, 'h');
      } else if (b === 'DROP-GOAL GAST') add('score', `Drop-Goal für ${N.g}! Aus dem Spiel heraus, eiskalt. ${fmtScore(after)}.`, 'g');
      else if (b === 'PENALTY' || b === 'PENALTY GAST') {
        const team = b === 'PENALTY' ? 'h' : 'g';
        const t = find(/Grund: /);
        const why = t ? firstSentence(t.slice(t.indexOf('Grund: ') + 7)) : '';
        add('pen', pick([
          `Pfiff! Penalty für ${N[team]}${why ? `: ${why}` : ''}.`,
          `Der Schiedsrichter hebt den Arm: Straftritt ${N[team]}${why ? `. ${why}` : ''}.`,
        ], k), team);
      } else if (b === 'GELBE KARTE' || b === 'ROTE KARTE') {
        const t = find(/Karte für/);
        add('card', `${b === 'GELBE KARTE' ? 'Gelbe' : 'Rote'} Karte! ${t ? name(t, 'Ein Spieler') : 'Ein Spieler'} muss ${b === 'GELBE KARTE' ? 'für zehn Minuten' : 'endgültig'} vom Platz.`);
      } else if (b === 'TURNOVER') {
        const team = after.players.find(p => p.id === after.ball.held)?.team;
        add('big', pick([
          `Ballgewinn! ${team ? N[team] : 'Die Abwehr'} klaut sich das Leder.`,
          `Turnover! ${team ? N[team] : 'Die Abwehr'} erobert den Ball am Boden.`,
          `Da ist der Ball weg. ${team ? N[team] : 'Der Gegner'} schaltet sofort um.`,
        ], k), team);
      } else if (b === 'INTERCEPT') add('big', `Abgefangen! ${(find(/fängt den Pass/) && whoIn(find(/fängt den Pass/)!, after.players)) ?? 'Ein Verteidiger'} liest den Pass und ist durch!`, 'h');
      else if (b === '50:22') add('big', `50:22! Ein Traumkick, der Ball springt in der gegnerischen 22 ins Aus, und das kickende Team wirft ein.`);
      else if (b === 'SCRUM') {
        const t = find(/Scrum (an |im |\d)/);
        add('set', t ? `Scrum. ${t.replace(/^.*?Scrum (?=an |im |\d)/, 'Gedränge ')}` : 'Gedränge.');
      } else if (b === 'LINEOUT') add('set', pick(['Lineout. Die Springer gehen in die Luft …', 'Einwurf an der Seitenlinie, die Gasse formiert sich.'], k));
      else if (b === 'SCHNELLER EINWURF') {
        const t = find(/Schneller Einwurf: /);
        add('set', pick([`Schneller Einwurf! ${t ? name(t, 'Der Einwerfer') : 'Der Einwerfer'} wartet nicht auf die Gasse, die Abwehr ist noch nicht sortiert.`, `Da geht es schnell: Einwurf ohne Lineout${t ? ` durch ${name(t, 'den Einwerfer')}` : ''}!`], k));
      }
      else if (b === 'MAUL') add('set', pick(['Die Stürmer binden sich zum Maul und schieben!', 'Maul! Die Packung drückt Meter um Meter.'], k));
      else if (b.startsWith('VORPASS')) add('info', `Vorpass! Der Ball ging nach vorn, Scrum für den Gegner.`);
      else if (b === 'WECHSEL') { const t = find(/Wechsel bei/); if (t) add('sub', t); }
      else if (b === 'HALBZEIT') {
        add('whistle', `Halbzeit! ${fmtScore(after)}. Die Teams gehen in die Kabine und wechseln danach die Seiten.`);
        const f = formCheck(after, 'Zur Pause');
        if (f) add('form', f);
      }
      else if (b === 'ABPFIFF') {
        add('whistle', `ABPFIFF! Endstand: ${fmtScore(after)}. ${sc.h > sc.g ? `Sieg für ${N.h}!` : sc.h < sc.g ? `${N.g} gewinnt.` : 'Unentschieden.'}`);
        const best = bestPlayers(after, 1)[0];
        if (best) add('form', `Spieler des Spiels: ${best.p.name} (${best.p.shirt ?? best.p.n}, ${N[best.p.team]}) mit der Note ${fmtRating(best.r)}.`, best.p.team);
      }
      else if (b === '22 DROP-OUT') add('set', 'Der Ball ist im Malfeld tot: 22-m-Drop-out.');
      else if (b === 'PICK & GO') add('info', pick([
        'Pick & Go! Ein Stürmer nimmt den Ball direkt am Ruck auf und geht in den Kontakt.',
        `${N.h} bleibt eng: Pick & Go am Ruck.`,
      ], k), 'h');
      else if (b === 'LOOP' || b === 'CROSSLAUF' || b === 'POD') add('info', pick([
        `Einstudierter Spielzug: ${b === 'POD' ? 'die Stürmer im Pod' : b === 'LOOP' ? 'ein Loop' : 'ein Crosslauf'}!`,
        `${N.h} packt den ${b === 'POD' ? 'Pod-Spielzug' : b === 'LOOP' ? 'Loop' : 'Crosslauf'} aus.`,
      ], k), 'h');
    } else if (ev.type === 'duel') {
      if (ev.title === 'Luftkampf') add('kick', ev.win ? 'Im Luftkampf gesichert, starke Hände!' : 'Der Jäger gewinnt den Luftkampf, Ballgewinn in der Luft!');
      else if (ev.title === 'Conversion' && !ev.win) add('miss', 'Die Erhöhung geht vorbei.', 'h');
      else if ((ev.title === 'Penalty aufs Tor' || ev.title === 'Drop-Goal') && !ev.win) add('miss', `${ev.title === 'Drop-Goal' ? 'Das Drop-Goal' : 'Der Penalty'} geht vorbei!`, 'h');
    } else if (ev.type === 'log') {
      const t = ev.text;
      const gain = /(\d+) m/.exec(t);
      if (!big && (/bricht durch/.test(t) || (/läuft durch die Lücke|findet eine Lücke/.test(t) && gain && Number(gain[1]) >= 10))) {
        big = true;
        const n = name(t, 'der Ballträger');
        add('big', pick([
          `Linebreak! ${n} ist durch${gain ? `, ${gain[1]} Meter Raumgewinn` : ''}!`,
          `Was für ein Lauf von ${n}! Die Abwehr greift ins Leere.`,
          `${n} findet die Lücke und zieht davon!`,
        ], k));
      } else if (/Conversion des Gasts sitzt/.test(t)) add('score', `Die Erhöhung für ${N.g} sitzt. ${fmtScore(after)}.`, 'g');
      else if (/Conversion des Gasts verfehlt/.test(t)) add('miss', `${N.g} vergibt die Erhöhung.`, 'g');
      else if (/Gast verfehlt/.test(t)) add('miss', `${N.g} verfehlt den Straftritt.`, 'g');
      else if (/Penalty des Gasts sitzt/.test(t)) add('score', `${N.g} verwandelt den Straftritt. ${fmtScore(after)}.`, 'g');
      else if (/Knock-on/.test(t) && !out.some(o => o.text.includes('Knock-on'))) add('info', pick(['Knock-on! Der Ball fällt nach vorn.', 'Da rutscht ihm der Ball aus den Händen: Knock-on.'], k));
      else if (/Mark!/.test(t)) add('kick', `Mark! ${name(t, 'Der Fänger')} fängt sauber in der eigenen 22.`, 'h');
      else if (/kickt zur Seitenlinie|Kick to Touch/.test(t) && !out.some(o => o.kind === 'kick')) add('kick', pick(['Der Ball segelt ins Seitenaus.', 'Befreiungskick, weit ins Aus.'], k));
      else if (/^Nr\. \d+ .*kickt \d+ m|schlägt den Box-Kick|schlägt den Cross-Kick/.test(t) && !out.some(o => o.kind === 'kick')) { const n = name(t, 'der Kicker'); add('kick', pick([`${n} kickt, der Ball fliegt hoch übers Feld.`, `Kick von ${n}, die Jäger setzen nach.`, /Box-Kick/.test(t) ? `Box-Kick von ${n}, hoch und weit, zwei Jäger hinterher!` : `${n} sucht mit dem Kick den freien Raum.`], k)); }
    }
  }
  // Textmodus: jeder Spielzug mit Namen, danach Kommentare zur Leistung
  if (mode === 'text') {
    const play = playByPlay(events, after, key0);
    // Kicks beschreibt der Spielzug schon mit Namen
    if (play && /[Kk]ick/.test(play.text)) for (let j = out.length - 1; j >= 0; j--) if (out[j].kind === 'kick' && /kickt,|Kick von|Box-Kick von|sucht mit dem Kick/.test(out[j].text)) out.splice(j, 1);
    // Der Spielzug steht vor den Schlagzeilen, nur ein Anstoß kommt davor
    if (play) out.splice(out[0]?.kind === 'whistle' && /Anpfiff|Kick-off|Wiederanstoß|stößt an/.test(out[0].text) ? 1 : 0, 0, { min, kind: 'play', text: play.text, team: play.team });
    for (const r of remarks(events, before, after, key0)) add('form', r.text, r.team);
    // Formcheck alle 20 Minuten (zur Pause gibt es ihn ohnehin)
    const m0 = before?.clock ? officialMinute(before.clock) : 0, m1 = after.clock ? officialMinute(after.clock) : 0;
    const full = OFFICIAL_MINUTES;
    for (const at of [full / 4, (full * 3) / 4]) if (m0 < at && m1 >= at && !after.clock?.over) { const f = formCheck(after, `Formcheck nach ${Math.round(at)} Minuten`); if (f) add('form', f); }
  }
  // Ruhige Phasen: der Reporter beschreibt die Lage
  if (!out.length && quiet >= 3 && !after.clock?.over) {
    const c = after.players.find(p => p.id === after.ball.held);
    if (c) {
      const toGo = Math.round(c.team === 'h' ? TRY - c.x : c.x - OWN_TRY);
      const half = (c.team === 'h' ? c.x > HALFWAY : c.x < HALFWAY) ? 'in der gegnerischen Hälfte' : 'in der eigenen Hälfte';
      add('info', pick([
        `${N[c.team]} hält den Ball ${half}, noch ${toGo} m bis zur Mallinie. Phase um Phase.`,
        `Geduldiger Aufbau von ${N[c.team]}, ${toGo} m vor der Linie.`,
        `${N[c.team]} arbeitet sich nach vorn. Der Ball ist bei ${c.name}.`,
        `Harte Arbeit am Ruck. ${N[c.team]} bleibt in Ballbesitz, ${half}.`,
      ], key0), c.team);
    }
  }
  void before;
  return out;
}

/* ---------- Textmodus: Spielzug für Spielzug ---------- */

const nm = (p: PlayerState | undefined) => (p ? `${p.name} (${p.shirt ?? p.n})` : 'ein Spieler');

/** Rolle als Wort vor dem Namen */
const role = (p: PlayerState): string => ({ 9: 'Gedrängehalb ', 10: 'Verbinder ', 11: 'Flügel ', 12: 'Innencenter ', 13: 'Außencenter ', 14: 'Flügel ', 15: 'Schlussmann ' } as Record<number, string>)[p.n] ?? '';

/** Wo der Ball landet, nach Position des Empfängers */
const landing = (p: PlayerState): string => {
  const n = p.n, who = `${p.name} (${p.shirt ?? p.n})`;
  return n === 11 || n === 14 ? `auf dem Flügel bei ${who}` : n === 15 ? `beim Schlussmann ${who}` : n === 12 || n === 13 ? `in der Mitte bei ${who}` : n === 10 ? `beim Verbinder ${who}` : n === 9 ? `beim Gedrängehalb ${who}` : `bei ${who}`;
};

/**
 * Beschreibt die Aktionen eines Zugs aus den Spielerstatistik-Ereignissen:
 * Pässe, Läufe in den Kontakt, Tackles, Kicks, Fänge, Fehler und Ballgewinne mit Namen.
 */
function playByPlay(events: readonly MatchEvent[], s: MatchState, key: number): { text: string; team?: 'h' | 'g' } | null {
  const P = (id: string) => s.players.find(p => p.id === id);
  const parts: string[] = [];
  let team: 'h' | 'g' | undefined;
  let passers: PlayerState[] = [];
  let passTo: PlayerState | undefined;
  const metres = new Map<string, number>();
  for (const e of events) if (e.type === 'ps' && e.k === 'metres') metres.set(e.id, (metres.get(e.id) ?? 0) + e.n);
  const ps = events.filter((e): e is Extract<MatchEvent, { type: 'ps' }> => e.type === 'ps' && e.k !== 'metres' && e.k !== 'points');
  // Passketten grob zusammengefasst: wer den Ball verteilt (Stürmer, Hintermannschaft) und wo er landet
  let lastTo: PlayerState | undefined;
  const flushPass = (to?: PlayerState) => {
    if (!passers.length) return;
    to = passTo ?? to; passTo = undefined;
    const end = to && to.team === passers[0].team && !passers.includes(to) ? to : undefined;
    const hands = [...passers, ...(end ? [end] : [])];
    const backs = hands.every(q => q.n >= 9), fwds = passers.every(q => q.n <= 8);
    const where = end ? landing(end) : '';
    if (passers.length >= 2) {
      const how = backs ? pick(['der Ball wandert durch die Hände der Hintermannschaft', 'der Ball geht schnell durch die Hintermannschaft nach außen', 'der Ball läuft durch die Reihen der Backs'], key + passers.length)
        : fwds ? pick(['der Ball geht eng von Stürmer zu Stürmer', 'der Ball wandert in kurzen Pässen durch den Sturm'], key + passers.length)
        : pick(['der Ball geht über mehrere Stationen', 'der Ball geht schnell durch mehrere Hände'], key + passers.length);
      parts.push(end ? `${how} und landet ${where}` : how);
    } else parts.push(end ? `${passers[0].name} bedient ${role(end)}${end.name} (${end.shirt ?? end.n})` : `${passers[0].name} spielt den Pass`);
    lastTo = end;
    passers = [];
  };
  const gain = (p: PlayerState) => { const m = Math.round(metres.get(p.id) ?? 0); metres.delete(p.id); return m >= 3 ? `, ${m} m Raumgewinn` : ''; };
  for (let i = 0; i < ps.length; i++) {
    const e = ps[i], p = P(e.id), nx = ps[i + 1];
    if (!p) continue;
    team ??= p.team;
    switch (e.k) {
      case 'passes': case 'offloads':
        if (!passers.includes(p)) passers.push(p);
        passTo = e.to ? P(e.to) : undefined;
        if (e.k === 'offloads') { flushPass(); parts[parts.length - 1] += ' per Offload'; }
        break;
      case 'carries': {
        flushPass(p);
        const d = nx && (nx.k === 'tackles' || nx.k === 'missed') ? P(nx.id) : undefined;
        // Direkt nach der Passkette: als Nebensatz an die Kette hängen („…landet auf dem Flügel, der nach 10 m zu Fall gebracht wird“)
        if (lastTo === p && parts.length && nx?.k === 'tackles') {
          const m = Math.round(metres.get(p.id) ?? 0); metres.delete(p.id);
          parts[parts.length - 1] += m >= 3 ? pick([`, der nach ${m} m zu Fall gebracht wird`, `, der ${m} m macht, bevor ${d?.name ?? 'die Abwehr'} ihn stoppt`], key + i) : pick([`, der sofort gestellt wird`, `, wo ${d?.name ?? 'die Abwehr'} schon wartet`], key + i);
          lastTo = undefined; i++; break;
        }
        lastTo = undefined;
        if (nx?.k === 'tackles') { parts.push(pick([`${nm(p)} geht in den Kontakt${gain(p)}, ${d?.name ?? 'die Abwehr'} stoppt ihn`, `${d ? nm(d) : 'Die Abwehr'} bringt ${p.name} zu Boden${gain(p)}`, `${nm(p)} trägt den Ball an, sauberer Tackle von ${d?.name ?? 'der Abwehr'}`], key + i)); i++; }
        else if (nx?.k === 'beaten' || nx?.k === 'missed') {
          // Mehrere Tackles hintereinander durchbrochen: in einem Satz
          const beat: string[] = [];
          const skip = () => { while (ps[i + 1] && (ps[i + 1].k === 'beaten' || ps[i + 1].k === 'missed')) { const q = ps[++i]; if (q.k === 'missed') { const dd = P(q.id); if (dd) beat.push(dd.name); } } };
          skip();
          while (ps[i + 1]?.k === 'carries' && ps[i + 1].id === e.id && ps[i + 2] && (ps[i + 2].k === 'beaten' || ps[i + 2].k === 'missed')) { i++; skip(); }
          const who = beat.length > 1 ? `die Tackles von ${beat.slice(0, -1).join(', ')} und ${beat[beat.length - 1]}` : beat.length ? `den Tackle von ${beat[0]}` : 'die Abwehr';
          parts.push(beat.length > 1 ? `${nm(p)} bricht durch ${who}${gain(p)}` : pick([`${nm(p)} lässt ${beat[0] ?? 'seinen Gegenspieler'} stehen${gain(p)}`, `${nm(p)} bricht durch ${who}${gain(p)}`], key + i));
        }
        else parts.push(`${nm(p)} trägt den Ball an${gain(p)}`);
        break;
      }
      case 'tackles': parts.push(`${nm(p)} setzt den Tackle`); break;
      case 'missed': parts.push(`${nm(p)} verpasst den Tackle`); break;
      case 'kicks': flushPass(p); parts.push(nx?.k === 'kicksGood' && nx.id === e.id ? pick([`${nm(p)} kickt präzise`, `starker Kick von ${nm(p)}`], key + i) : `${nm(p)} verzieht den Kick`); if (nx?.k === 'kicksGood') i++; break;
      case 'catches': flushPass(); parts.push(pick([`${nm(p)} fängt sicher`, `sichere Hände bei ${nm(p)}`], key + i)); break;
      case 'aerials': parts.push(`${nm(p)} gewinnt den Luftkampf`); break;
      case 'lineouts': parts.push(`${nm(p)} fängt in der Gasse`); break;
      case 'steals': parts.push(`${nm(p)} klaut den Einwurf`); break;
      case 'errors':
        if (passers[passers.length - 1] === p) { passTo = undefined; passers.pop(); flushPass(p); parts.push(`der Pass von ${nm(p)} kommt nicht an`); }
        else { flushPass(); parts.push(pick([`Fehler von ${nm(p)}`, `${nm(p)} verliert die Kontrolle über den Ball`], key + i)); }
        break;
      case 'turnovers': parts.push(pick([`${nm(p)} erobert den Ball`, `Ballgewinn durch ${nm(p)}`], key + i)); break;
      case 'penalties': parts.push(`${nm(p)} verursacht den Straftritt`); break;
      case 'tries': flushPass(p); parts.push(`${nm(p)} legt ab`); break;
      case 'assists': break;
      case 'goals': parts.push(`${nm(p)} trifft`); break;
      case 'goalsMissed': parts.push(`${nm(p)} trifft nicht`); break;
      default: break;
    }
  }
  flushPass();
  // Mehrere durchbrochene Tackles desselben Spielers hintereinander: ein Satz
  for (let j = 1; j < parts.length; j++) {
    const a = /^(.+?) bricht durch (?:den Tackle von|die Tackles von) (.+?)(, \d+ m Raumgewinn)?$/.exec(parts[j - 1]), b = /^(.+?) bricht durch den Tackle von (.+?)(, \d+ m Raumgewinn)?$/.exec(parts[j]);
    if (a && b && a[1] === b[1]) {
      const names = [...a[2].replace(' und ', ', ').split(', '), b[2]];
      parts.splice(j - 1, 2, `${a[1]} bricht durch die Tackles von ${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}${b[3] ?? a[3] ?? ''}`); j--;
    }
  }
  // Raumgewinn ohne Kontakt (z. B. Lauf in die Lücke)
  for (const [id, m] of metres) if (m >= 8) { const p = P(id); if (p) parts.push(`${nm(p)} macht ${Math.round(m)} m`); }
  if (!parts.length) return null;
  const txt = parts.slice(0, 4).join('. ').replace(/(^|\. )([a-zäöü])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return { text: txt + '.', team };
}

/** Meilensteine, bei denen der Reporter die Leistung eines Spielers erwähnt */
const MILESTONES: [PStatKey, number[], (n: string, v: number, r: string) => string][] = [
  ['tackles', [5, 10, 15, 20], (n, v, r) => `${n} schon mit ${v} Tackles, unermüdlich in der Abwehr. Note ${r}.`],
  ['carries', [8, 15, 22], (n, v, r) => `${n} hat jetzt ${v}-mal den Ball in den Kontakt getragen. Note ${r}.`],
  ['metres', [50, 100, 150], (n, v, r) => `${n} hat schon ${v} Meter mit dem Ball gemacht. Note ${r}.`],
  ['beaten', [3, 6], (n, v, r) => `${n} hat bereits ${v} Gegenspieler ausgespielt. Note ${r}.`],
  ['turnovers', [2, 3, 4], (n, v, r) => `Schon der ${v}. Ballgewinn von ${n}! Note ${r}.`],
  ['errors', [2, 3, 4], (n, v, r) => `Das ist schon der ${v}. Fehler von ${n}. Note ${r}.`],
  ['missed', [3, 5], (n, v, r) => `${n} verpasst schon den ${v}. Tackle, da wird es eng in der Abwehr. Note ${r}.`],
  ['penalties', [2, 3], (n, v, r) => `${n} mit dem ${v}. Straftritt gegen sich, der Schiedsrichter hat ihn im Blick. Note ${r}.`],
];

/** Kommentare zur Leistung: Meilensteine und Sprünge der Note in diesem Zug (höchstens zwei) */
function remarks(events: readonly MatchEvent[], before: MatchState | null, after: MatchState, key: number): { text: string; team: 'h' | 'g' }[] {
  const ids = [...new Set(events.filter(e => e.type === 'ps').map(e => (e as { id: string }).id))];
  const b4 = before?.stats?.players ?? {}, now = after.stats?.players ?? {};
  const out: { text: string; team: 'h' | 'g'; w: number }[] = [];
  for (const id of ids) {
    const p = after.players.find(q => q.id === id);
    if (!p) continue;
    const a: PlayerMatchStats = b4[id] ?? emptyPStats(), z = now[id];
    if (!z) continue;
    const ra = matchRating(b4[id], p.n), rz = matchRating(z, p.n), r = fmtRating(rz), n = nm(p);
    for (const [k, steps, txt] of MILESTONES) {
      const hit = steps.filter(v => a[k] < v && z[k] >= v).pop();
      if (hit) out.push({ text: txt(n, k === 'metres' ? hit : z[k], r), team: p.team, w: 2 });
    }
    if (ra < 8 && rz >= 8) out.push({ text: pick([`${n} spielt überragend, Note ${r}!`, `Was für ein Spiel von ${n}: Note ${r}.`], key), team: p.team, w: 3 });
    else if (ra >= 4.5 && rz < 4.5) out.push({ text: pick([`Kein guter Tag für ${n}, Note ${r}.`, `${n} findet nicht ins Spiel, Note ${r}.`], key), team: p.team, w: 3 });
  }
  return out.sort((x, y) => y.w - x.w).slice(0, 2).map(({ text, team }) => ({ text, team }));
}

/** Die besten Spieler auf dem Feld nach Note (mit mindestens einer Aktion) */
export function bestPlayers(s: MatchState, k = 3, team?: 'h' | 'g'): { p: PlayerState; r: number }[] {
  const ps = s.stats?.players ?? {};
  return s.players.filter(p => ps[p.id] && (!team || p.team === team)).map(p => ({ p, r: matchRating(ps[p.id], p.n) })).sort((a, b) => b.r - a.r).slice(0, k);
}

/** Formcheck: bester und schwächster Spieler je Team */
function formCheck(s: MatchState, head: string): string | null {
  const ps = s.stats?.players ?? {}, N = s.teamNames;
  const line = (t: 'h' | 'g') => {
    const l = s.players.filter(p => p.team === t && ps[p.id]).map(p => ({ p, r: matchRating(ps[p.id], p.n) })).sort((a, b) => b.r - a.r);
    if (!l.length) return '';
    const top = l[0], low = l[l.length - 1];
    return `${N[t]}: stark ${top.p.name} (${fmtRating(top.r)})${low !== top && low.r < 6 ? `, schwach ${low.p.name} (${fmtRating(low.r)})` : ''}`;
  };
  const h = line('h'), g = line('g');
  return h || g ? `${head}: ${[h, g].filter(Boolean).join('. ')}.` : null;
}
