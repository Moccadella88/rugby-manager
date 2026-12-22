import { useEffect, useState } from 'react';

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const fsElement = () => document.fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

/** Ob der Browser hier Vollbild erlaubt (in eingebetteten Ansichten oft gesperrt, auf dem iPhone nicht vorhanden) */
export const fullscreenAvailable = (): boolean => !!(document.fullscreenEnabled || (document.documentElement as FsEl).webkitRequestFullscreen);

/** Ganzes Spiel im Vollbild: Fullscreen API auf dem ganzen Dokument */
export function useAppFullscreen(): { on: boolean; toggle: () => void; hint: string | null } {
  const [on, setOn] = useState(() => !!fsElement());
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    const f = () => setOn(!!fsElement());
    document.addEventListener('fullscreenchange', f);
    document.addEventListener('webkitfullscreenchange', f);
    return () => { document.removeEventListener('fullscreenchange', f); document.removeEventListener('webkitfullscreenchange', f); };
  }, []);
  useEffect(() => { if (!hint) return; const t = setTimeout(() => setHint(null), 6000); return () => clearTimeout(t); }, [hint]);
  const blocked = () => setHint('Der Browser erlaubt hier kein Vollbild. Öffne das Spiel in einem eigenen Tab (dort klappt es) oder nutze F11 bzw. „Zum Home-Bildschirm“ auf dem Handy.');
  const toggle = () => {
    if (fsElement()) { const d = document as FsDoc; void (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.()); return; }
    const el = document.documentElement as FsEl;
    try {
      const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
      if (!p && !el.requestFullscreen && !el.webkitRequestFullscreen) return blocked();
      if (p && 'catch' in p) p.catch(blocked);
    } catch { blocked(); }
  };
  return { on, toggle, hint };
}

/** Knopf für das ganze Spiel im Vollbild */
export function FullscreenButton({ className = '' }: { className?: string }) {
  const { on, toggle, hint } = useAppFullscreen();
  return (
    <>
      <button className={`app-fs ${className}`} onClick={toggle} aria-pressed={on} aria-label={on ? 'Vollbild beenden' : 'Ganzes Spiel im Vollbild'} title={on ? 'Vollbild beenden (Esc)' : 'Ganzes Spiel im Vollbild'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {hint && <div className="app-fs-hint" role="status">{hint}</div>}
    </>
  );
}
