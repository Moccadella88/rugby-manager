// Spielfeld im Modell (Law 1): 100 × 70 m plus 10 m Malfeld je Seite.
// x läuft von der Heim-Totlinie (0) zur Gast-Totlinie (120). Heim greift nach rechts an.
export const W = 120;
export const H = 70;
/** Mallinie des Gasts: Heim legt hier ab. */
export const TRY = 110;
/** Mallinie von Heim. */
export const OWN_TRY = 10;
/** 22-m-Linie von Heim (Mark nur bis hierher, Law 17). */
export const MARK_LINE = 32;
/** 22-m-Linie des Gasts (für 50:22). */
export const OPP_22 = 88;
export const HALFWAY = 60;
/** Mitte der Gast-Torstangen (Heim kickt aufs Tor). */
export const POSTS = { x: 110, y: 35 };
/** Mitte der Heim-Torstangen. */
export const OWN_POSTS = { x: 10, y: 35 };

/** Reaktionszeit der Verteidiger in Phasen (1 Phase = 1 Zeiteinheit). */
export const REACT = 0.15;
/** Armreichweite beim Tackling in Metern. */
export const ARM = 1.2;
/** Gelbe Karte: Anzahl Phasen vom Feld (Annahme für 10 Spielminuten). */
export const YELLOW_PHASES = 6;
/** Ruck-Foul-Chance je Team und Ruck. */
export const RUCK_FOUL_CHANCE = 1 / 26;
/** Anteil der natürlichen 1 des Verteidigers, die als hohes Tackling gewertet wird. */
export const HIGH_TACKLE_CHANCE = 0.25;
/** Anteil hoher Tacklings mit Gelber Karte. */
export const YELLOW_CHANCE = 0.35;
/** Anteil der Karten-Fouls, die so gefährlich sind, dass es Rot gibt (Law 9): Platzverweis bis zum Spielende */
export const RED_SHARE = 0.2;
/** Markierung für einen Platzverweis: so viele Phasen läuft keine Strafzeit ab */
export const RED_OFF = 99999;
