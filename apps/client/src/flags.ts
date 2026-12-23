/**
 * Flaggen auch dort, wo das System keine Flaggen-Emojis hat (Windows): Twemoji-Flaggen als Schrift,
 * nur für die Flaggen-Zeichen. Eingebettet und über die FontFace-API geladen, weil die Seite
 * keine Schriften von der eigenen Adresse laden darf.
 */
import woff2 from './fonts/TwemojiCountryFlags.woff2?inline';

export function loadFlagFont(): void {
  try {
    if (typeof FontFace === 'undefined') return;
    const b64 = woff2.slice(woff2.indexOf(',') + 1), bin = atob(b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const f = new FontFace('Twemoji Country Flags', buf.buffer, { unicodeRange: 'U+1F1E6-1F1FF, U+1F3F4, U+E0062-E007F', display: 'swap' });
    void f.load().then(x => document.fonts.add(x)).catch(() => { /* ohne Flaggen weiter */ });
  } catch { /* ohne Flaggen weiter */ }
}
