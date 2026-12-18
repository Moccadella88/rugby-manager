import { HALFWAY, OWN_TRY, TRY } from '../constants.ts';
import type { MatchEvent, MatchState } from './types.ts';

/**
 * Liveticker mit Kommentar (Textmodus): macht aus den Ereignissen eines Zugs kurze Szenen-Kommentare
 * wie ein Radioreporter. Rein und deterministisch: gleiche Ereignisse ergeben denselben Text.
 */
export type TickerKind = 'try' | 'score' | 'miss' | 'card' | 'pen' | 'big' | 'set' | 'kick' | 'sub' | 'whistle' | 'info';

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


/** Name aus einem Logtext wie "Nr. 7 Brandt" */
const who = (t: string): string | null => {
  const m = /Nr\. (\d+) ([A-ZÄÖÜÉ][^\s.,!:]+)/.exec(t);
  return m ? `${m[2]} (${m[1]})` : null;
};

/**
 * Kommentar zu einem Zug. before: Spielstand vor dem Zug (für Minute und Ballbesitz), after: danach.
 * quiet: Zahl der Züge seit dem letzten Kommentar; nach einigen ruhigen Zügen beschreibt der Reporter die Lage.
 */
export function commentate(events: readonly MatchEvent[], before: MatchState | null, after: MatchState, quiet = 0): TickerLine[] {
  const out: TickerLine[] = [];
  const min = Math.min(after.clock?.minutes ?? 80, Math.floor((after.clock?.ms ?? 0) / 60_000) + 1);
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
    const full = who(t);
    if (full) return full;
    const m = /Nr\. (\d+)/.exec(t);
    if (!m) return fallback;
    const team = /Gast|Weiß/.test(t) ? 'g' : after.players.find(p => p.id === holder)?.team;
    const p = after.players.find(q => q.n === Number(m[1]) && (!team || q.team === team));
    return p ? `${p.name} (${p.n})` : fallback;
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
        const n = t ? name(t, team === 'h' ? 'ein roter Spieler' : 'ein weißer Spieler') : (team === 'h' ? 'ein roter Spieler' : 'ein weißer Spieler');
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
      } else if (b === 'INTERCEPT') add('big', `Abgefangen! ${(find(/fängt den Pass/) && who(find(/fängt den Pass/)!)) ?? 'Ein Verteidiger'} liest den Pass und ist durch!`, 'h');
      else if (b === '50:22') add('big', `50:22! Ein Traumkick, der Ball springt in der gegnerischen 22 ins Aus, und das kickende Team wirft ein.`);
      else if (b === 'SCRUM') {
        const t = find(/Scrum bei/);
        add('set', t ? `Scrum. ${t.replace(/^.*?Scrum bei/, 'Gedränge bei')}` : 'Gedränge.');
      } else if (b === 'LINEOUT') add('set', pick(['Lineout. Die Springer gehen in die Luft …', 'Einwurf an der Seitenlinie, die Gasse formiert sich.'], k));
      else if (b === 'MAUL') add('set', pick(['Die Stürmer binden sich zum Maul und schieben!', 'Maul! Die Packung drückt Meter um Meter.'], k));
      else if (b.startsWith('VORPASS')) add('info', `Vorpass! Der Ball ging nach vorn, Scrum für den Gegner.`);
      else if (b === 'WECHSEL') { const t = find(/Wechsel bei/); if (t) add('sub', t); }
      else if (b === 'HALBZEIT') add('whistle', `Halbzeit! ${fmtScore(after)}. Die Teams gehen in die Kabine und wechseln danach die Seiten.`);
      else if (b === 'ABPFIFF') add('whistle', `ABPFIFF! Endstand: ${fmtScore(after)}. ${sc.h > sc.g ? `Sieg für ${N.h}!` : sc.h < sc.g ? `${N.g} gewinnt.` : 'Unentschieden.'}`);
      else if (b === '22 DROP-OUT') add('set', 'Der Ball ist im Malfeld tot: 22-m-Drop-out.');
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
