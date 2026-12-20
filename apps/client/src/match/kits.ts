import { useLayoutEffect, type RefObject } from 'react';
import { DEFAULT_KITS, kitText, type Kit } from '@rugby/shared';

type Kits = { h: Kit; g: Kit };

/** Trikots eines Spiels (fehlt: Heim Rot, Gast Weiß) */
export const kitsOf = (s?: { kits?: Kits } | null): Kits => s?.kits ?? DEFAULT_KITS;

/** Vereinsfarben als CSS-Variablen für Anzeigetafel, Nummern und Ticker */
export function kitVars(k: Kits): Record<string, string> {
  return { '--kit-h': k.h.color, '--kit-h-ink': k.h.ink, '--kit-h-edge': k.h.edge, '--kit-g': k.g.color, '--kit-g-ink': k.g.ink, '--kit-g-edge': k.g.edge };
}

/**
 * Die Engine nennt die Teams Rot und Weiß. Spielen sie in Vereinsfarben, ersetzt dieser Hook
 * alle Texte unterhalb von root (auch in Unterkomponenten) durch die Farbnamen der Trikots.
 * Eigene Änderungen lösen keine neue Runde aus (takeRecords).
 */
export function useKitText(root: RefObject<HTMLElement | null>, kits?: Kits | null): void {
  const hn = kits?.h.name, gn = kits?.g.name;
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !kits || (hn === 'Rot' && gn === 'Weiß')) return;
    const fix = (n: Node) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const v = n.nodeValue ?? '', t = kitText(v, kits);
        if (t !== v) n.nodeValue = t;
      } else if (n.nodeType === Node.ELEMENT_NODE && (n as Element).tagName !== 'CANVAS') n.childNodes.forEach(fix);
    };
    fix(el);
    const mo = new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') fix(m.target);
        else m.addedNodes.forEach(fix);
      }
      mo.takeRecords();
    });
    mo.observe(el, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, hn, gn]);
}
