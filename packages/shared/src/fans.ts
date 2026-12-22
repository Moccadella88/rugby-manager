/**
 * Zuschauer und Moralbonus. Später kommen Ticketverkäufe dazu: Gästefans reisen dann je nach Popularität,
 * Reisebereitschaft, Entfernung und Form des Teams an. Bis dahin gilt ein fester Standard für Freundschaftsspiele.
 */
import type { TeamId } from './players.ts';

export interface Crowd {
  /** Plätze im Stadion */
  capacity: number;
  /** Zuschauer je Team (Heimfans beim Heimteam, Gästefans beim Gast) */
  fans: Record<TeamId, number>;
  /** Wer zu Hause spielt */
  home: TeamId;
  /** Ausbau des Stadions für die 3D-Ansicht (Flutlicht, Anzeigetafel, Dach je 0 bis 2) */
  look?: { lights: number; scoreboard: number; roof: number };
}

/** Wer als Gästefan mitreist, zeigt besondere Bereitschaft: zusätzlicher Faktor, sobald Gästefans da sind */
export const AWAY_TRAVEL_BONUS = 0.5;
/** Moralbonus je Probe = MORALE_SCALE × Fan-Faktor */
export const MORALE_SCALE = 0.5;

/** Freundschaftsspiel ohne Ticketverkauf: 5.000 Plätze, 90 % Heimfans, 10 % Gästefans */
export function defaultCrowd(home: TeamId = 'h'): Crowd {
  const away: TeamId = home === 'h' ? 'g' : 'h';
  return { capacity: 5000, home, fans: { [home]: 4500, [away]: 500 } as Record<TeamId, number> };
}

/** Fan-Faktor: Anteil der eigenen Fans an den Plätzen, Gäste zusätzlich +0,5 für die Reisebereitschaft (z. B. 0,9 und 0,6) */
export function fanFactor(c: Crowd, team: TeamId): number {
  const cap = Math.max(1, c.capacity), n = Math.max(0, c.fans[team] ?? 0);
  const share = Math.min(1, n / cap);
  return Math.round((share + (team !== c.home && n > 0 ? AWAY_TRAVEL_BONUS : 0)) * 100) / 100;
}

/** Moralbonus in jeder Probe (Würfel + Werte + Moral) */
export const moraleBonus = (c: Crowd | undefined, team: TeamId): number => (c ? Math.round(MORALE_SCALE * fanFactor(c, team) * 100) / 100 : 0);
