/**
 * Feldposition als Text, wie ein Kommentator sie nennt:
 * zwischen Mittellinie und 22 gezählt ab der Mittellinie („12 m in der Hälfte von Rot“),
 * innerhalb der 22 als Abstand zur Mallinie („8 m vor dem Malfeld von Rot“).
 * x ist die Feldkoordinate (Rot-Mallinie bei 10, Weiß-Mallinie bei 110).
 */
import { HALFWAY, OWN_TRY, TRY } from '../constants.ts';

export function fieldPos(x: number): string {
  const home = x <= HALFWAY, team = home ? 'Rot' : 'Weiß';
  const toLine = Math.round(home ? x - OWN_TRY : TRY - x);
  const fromHalf = Math.round(Math.abs(x - HALFWAY));
  if (fromHalf === 0) return 'an der Mittellinie';
  if (toLine <= 0) return `im Malfeld von ${team}`;
  if (toLine === 22) return `an der 22-m-Linie von ${team}`;
  if (toLine < 22) return `${toLine} m vor dem Malfeld von ${team}`;
  return `${fromHalf} m in der Hälfte von ${team}`;
}
