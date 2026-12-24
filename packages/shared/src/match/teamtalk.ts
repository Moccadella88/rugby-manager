/**
 * Halbzeitansprache in der Kabine: Je nachdem, wie gut sie zum bisherigen Spiel passt, steigt oder sinkt die Moral
 * der Mannschaft für die zweite Halbzeit (Bonus auf alle Proben) oder bleibt gleich.
 */
import type { MatchState } from './types.ts';

export type TalkId = 'calm' | 'praise' | 'demand' | 'fire' | 'angry';

export const TALKS: { id: TalkId; label: string; info: string }[] = [
  { id: 'calm', label: 'Ruhig analysieren', info: 'Sachlich, was klappt und was nicht. Gibt Sicherheit, wenn es läuft.' },
  { id: 'praise', label: 'Loben', info: 'Die Mannschaft für die erste Halbzeit loben. Passt bei einer klaren Führung.' },
  { id: 'demand', label: 'Mehr fordern', info: 'Klare Ansage: Da geht noch mehr. Wirkt in engen Spielen.' },
  { id: 'fire', label: 'Anstacheln', info: 'Emotional anfeuern, alles reinwerfen. Hilft, wenn man hinten liegt.' },
  { id: 'angry', label: 'Wutrede', info: 'Laut werden, Tassen fliegen. Kann bei einem klaren Rückstand wachrütteln, sonst schadet sie.' },
];

/** Moralbonus je Stufe (auf alle Proben der zweiten Halbzeit) */
export const TALK_STEP = 0.5;

/** Spielstand aus Sicht von Heim: klare Führung, knapp vorn, gleich, knapp hinten, klar hinten */
export type HalfSituation = 'leadBig' | 'lead' | 'level' | 'behind' | 'behindBig';

export function halfSituation(s: Pick<MatchState, 'score'>): HalfSituation {
  const d = s.score.h - s.score.g;
  return d >= 8 ? 'leadBig' : d > 0 ? 'lead' : d === 0 ? 'level' : d > -8 ? 'behind' : 'behindBig';
}

const FIT: Record<HalfSituation, Record<TalkId, -1 | 0 | 1>> = {
  leadBig: { calm: 1, praise: 1, demand: 0, fire: 0, angry: -1 },
  lead: { calm: 1, praise: 0, demand: 1, fire: 0, angry: -1 },
  level: { calm: 0, praise: 0, demand: 1, fire: 1, angry: -1 },
  behind: { calm: 0, praise: -1, demand: 1, fire: 1, angry: 0 },
  behindBig: { calm: -1, praise: -1, demand: 0, fire: 1, angry: 1 },
};

const SIT_TEXT: Record<HalfSituation, string> = {
  leadBig: 'klar in Führung', lead: 'knapp vorn', level: 'gleichauf', behind: 'knapp hinten', behindBig: 'deutlich im Rückstand',
};

/** Wirkung der Ansprache: Stufe −1/0/+1, Moralbonus und ein Satz für den Spielbericht */
export function talkEffect(talk: TalkId, s: Pick<MatchState, 'score'>): { step: -1 | 0 | 1; bonus: number; text: string } {
  const sit = halfSituation(s), step = FIT[sit][talk], t = TALKS.find(x => x.id === talk)!;
  const text = step > 0 ? `Die Halbzeitansprache (${t.label}) kommt an: Die Mannschaft geht motiviert in die zweite Halbzeit (Moral +${TALK_STEP}).`
    : step < 0 ? `Die Halbzeitansprache (${t.label}) passt nicht zur Lage (${SIT_TEXT[sit]}): Die Stimmung leidet (Moral −${TALK_STEP}).`
    : `Die Halbzeitansprache (${t.label}) verpufft, die Stimmung bleibt gleich.`;
  return { step, bonus: step * TALK_STEP, text };
}
