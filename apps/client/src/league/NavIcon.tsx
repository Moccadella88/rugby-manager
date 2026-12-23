/** Kleine Symbole für die Menüpunkte (Strichgrafik, passt sich der Schriftfarbe an) */
import type { ReactElement } from 'react';
export type NavIconName = 'season' | 'year' | 'table' | 'fixtures' | 'lineup' | 'training' | 'youth' | 'finance' | 'stadium' | 'staff' | 'stats' | 'career' | 'whistle' | 'transfer';

const P: Record<NavIconName, ReactElement> = {
  // Kalenderblatt
  season: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><circle cx="8" cy="14.5" r="1" fill="currentColor" /><circle cx="12" cy="14.5" r="1" fill="currentColor" /></>,
  // Jahresplaner mit Fähnchen
  year: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M10 19v-6l5 1.5-5 1.5" /></>,
  // Siegerpodest
  table: <><path d="M9 21V10h6v11M3 21v-6h6M15 21v-8h6v8M2 21h20" /><path d="M12 3l1 2 2 .3-1.5 1.4.4 2.1L12 7.8l-1.9 1 .4-2.1L9 5.3l2-.3z" /></>,
  // Spielplan als Liste
  fixtures: <><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="4.5" cy="6" r="1.5" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="4.5" cy="18" r="1.5" /></>,
  // Trikot
  lineup: <path d="M8 3l-5 3 2 5 2-1v11h10V10l2 1 2-5-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z" />,
  // Hütchen
  training: <><path d="M9.5 4h5L19 18H5z" /><path d="M8 10h8M6.6 14h10.8M2 20h20" /></>,
  // Spross
  youth: <><path d="M12 21v-9" /><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6zM12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5z" /><path d="M7 21h10" /></>,
  // Münze mit Euro
  finance: <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5A4 4 0 0 0 9 10.5v3a4 4 0 0 0 6.5 2M7 11h6M7 13.5h6" /></>,
  // Stadion mit Flutlicht
  stadium: <><path d="M3 12c0-2 4-3.5 9-3.5s9 1.5 9 3.5v6c0 2-4 3.5-9 3.5S3 20 3 18z" /><path d="M3 12c0 2 4 3.5 9 3.5s9-1.5 9-3.5" /><path d="M5 9V3M19 9V3M3.5 3h3M17.5 3h3" /></>,
  // Klemmbrett mit Personen
  staff: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2.5h6V4" /><circle cx="12" cy="10" r="2.2" /><path d="M8 17c.6-2 2.1-3 4-3s3.4 1 4 3" /></>,
  // Balkendiagramm mit Pokal
  stats: <><path d="M3 21h18M5 21v-6h3v6M10.5 21V11h3v10M16 21v-4h3v4" /><path d="M15 3h5v2a2.5 2.5 0 0 1-5 0zM17.5 7.5V9M16 9.5h3" /></>,
  // Person mit Aufwärtspfeil
  career: <><circle cx="9" cy="7" r="3" /><path d="M3 20c.5-3.5 3-5.5 6-5.5s5.5 2 6 5.5" /><path d="M17 13l3-3 3 3M20 10v8" /></>,
  // Trillerpfeife
  transfer: <><path d="M4 8h14M14.5 4.5L18 8l-3.5 3.5M20 16H6M9.5 12.5L6 16l3.5 3.5" /></>,
  whistle: <><path d="M3 11.5a5 5 0 0 0 9.6 2H21V10H12a5 5 0 0 0-9 1.5z" /><circle cx="7.8" cy="12" r="1.6" /><path d="M16 10V7M14 4.5l2 2.5M19 4.5l-2 2.5" /></>,
};

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg className="nav-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
