import type { CSSProperties } from 'react';

/**
 * Ampelskala für Werte von 1 bis 100: Rot (schlecht) über Gelb (Mitte, 50) bis Grün (gut),
 * dazwischen ein stufenloser Farbverlauf.
 */
export function ampelHue(v: number): number {
  const t = Math.max(0, Math.min(1, (v - 1) / 99));
  return Math.round(t * 120);
}

/** Chip-Farben (Text, Hintergrund, Rand) für einen Wert auf der Ampelskala */
export function ampelStyle(v: number): CSSProperties {
  const h = ampelHue(v);
  return { color: `hsl(${h} 85% 65%)`, background: `hsl(${h} 45% 15%)`, borderColor: `hsl(${h} 45% 32%)` };
}
