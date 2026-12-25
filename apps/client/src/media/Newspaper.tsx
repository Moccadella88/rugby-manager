import type { JSX } from 'react';
import type { Newspaper as Paper, PaperArticle, PaperImage } from '@rugby/shared';

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const longDate = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`; };

/** Gedruckt wirkende Schwarzweiß-Illustrationen mit Rasterpunkten */
function PaperImg({ kind, caption }: { kind: PaperImage; caption?: string }) {
  const fig = (x: number, y: number, s = 1, lean = 0) => (
    <g transform={`translate(${x} ${y}) scale(${s}) rotate(${lean})`}>
      <circle cx="0" cy="-46" r="9" /><path d="M-11 -36 L11 -36 L14 -6 L8 -6 L6 18 L-6 18 L-8 -6 L-14 -6 Z" /><path d="M-6 18 L-12 44 L-4 44 L0 22 L4 44 L12 44 L6 18 Z" />
    </g>
  );
  const scene: Record<PaperImage, JSX.Element> = {
    action: <>
      <rect x="0" y="92" width="240" height="48" fill="#888" />{fig(90, 92, 1.15, -18)}{fig(140, 96, 1.1, 22)}{fig(40, 100, 0.8, -8)}{fig(200, 102, 0.75, 6)}
      <ellipse cx="116" cy="44" rx="10" ry="6" fill="#fff" stroke="#111" strokeWidth="2" transform="rotate(-25 116 44)" />
    </>,
    ball: <><rect x="0" y="100" width="240" height="40" fill="#888" /><path d="M112 118 L128 118 L124 104 L116 104 Z" /><ellipse cx="120" cy="72" rx="22" ry="34" fill="#eee" stroke="#111" strokeWidth="3" /><path d="M120 40 L120 104 M112 60 L128 60 M112 72 L128 72 M112 84 L128 84" stroke="#111" strokeWidth="2" /></>,
    rain: <><rect x="0" y="100" width="240" height="40" fill="#777" />{fig(120, 100, 1.2, 12)}{Array.from({ length: 40 }, (_, i) => <line key={i} x1={(i * 37) % 240} y1={(i * 23) % 100} x2={(i * 37) % 240 - 6} y2={(i * 23) % 100 + 16} stroke="#333" strokeWidth="1.5" />)}</>,
    coach: <><rect x="0" y="0" width="240" height="140" fill="#999" />{fig(120, 104, 1.4)}<path d="M104 30 L136 30 L140 38 L100 38 Z" />{[70, 168, 190].map((x, i) => <g key={i}><rect x={x} y={60 + i * 6} width="10" height="18" rx="4" fill="#fff" stroke="#111" strokeWidth="2" /><line x1={x + 5} y1={78 + i * 6} x2={x + 5 + (x < 120 ? 10 : -10)} y2="140" stroke="#111" strokeWidth="3" /></g>)}</>,
    player: <><rect x="0" y="0" width="240" height="140" fill="#aaa" /><circle cx="120" cy="56" r="26" /><path d="M70 140 Q120 70 170 140 Z" /><rect x="150" y="70" width="10" height="20" rx="4" fill="#fff" stroke="#111" strokeWidth="2" /></>,
    crowd: <>{Array.from({ length: 4 }, (_, row) => Array.from({ length: 13 }, (_, i) => <g key={`${row}-${i}`}><circle cx={i * 19 + (row % 2) * 9} cy={40 + row * 26} r="8" /><rect x={i * 19 + (row % 2) * 9 - 9} y={48 + row * 26} width="18" height="18" rx="5" /></g>))}</>,
    trophy: <><rect x="0" y="0" width="240" height="140" fill="#999" /><path d="M95 30 L145 30 L140 70 Q120 90 100 70 Z" fill="#eee" stroke="#111" strokeWidth="3" /><rect x="112" y="84" width="16" height="20" /><rect x="98" y="104" width="44" height="12" /></>,
  };
  return (
    <figure className="np-fig">
      <svg viewBox="0 0 240 140" role="img" aria-label={caption ?? 'Pressefoto'}>
        <defs><pattern id={`dots-${kind}`} width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.9" fill="#000" opacity=".35" /></pattern></defs>
        <rect width="240" height="140" fill="#cfcfcf" />
        <g fill="#1a1a1a">{scene[kind]}</g>
        <rect width="240" height="140" fill={`url(#dots-${kind})`} />
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function Article({ a, big }: { a: PaperArticle; big?: boolean }) {
  return (
    <article className={`np-art np-${a.kind}${big ? ' np-lead' : ''}`}>
      {a.kicker && <div className="np-kicker">{a.kicker}</div>}
      {a.kind === 'number' ? <div className="np-num">{a.title}</div> : <h3>{a.title}</h3>}
      {a.img && <PaperImg kind={a.img} caption={a.caption} />}
      {a.quote && <blockquote>„{a.quote.text}“<cite>{a.quote.who}</cite></blockquote>}
      {a.rows && (
        <table className="np-tbl"><tbody>{a.rows.map(r => <tr key={r.team} className={r.me ? 'me' : ''}><td>{r.pos}.</td><td>{r.team}</td><td>{r.played}</td><td><b>{r.pts}</b></td></tr>)}</tbody></table>
      )}
      <div className={big ? 'np-cols' : undefined}>{a.body.map((p, i) => <p key={i}>{p}</p>)}</div>
      {a.byline && <div className="np-by">Von {a.byline}</div>}
    </article>
  );
}

/** Pressespiegel als Zeitungsseite */
export function Newspaper({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  return (
    <div className="np-bg" role="dialog" aria-modal="true" aria-label="Pressespiegel" onClick={onClose}>
      <div className="np-bar">Pressespiegel · Zeitung vom {longDate(paper.date)}<button className="np-x" onClick={onClose} aria-label="Zeitung zuklappen">✕</button></div>
      <div className="np" onClick={e => e.stopPropagation()}>
        <header className="np-mast">
          <svg className="np-logo" viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="20" cy="20" rx="17" ry="11" transform="rotate(-30 20 20)" /><path d="M11 25 L29 15 M15 19 l3 4 M19 17 l3 4 M23 15 l3 4" stroke="#f4f0e6" strokeWidth="2" /></svg>
          <h1>{paper.name}</h1>
        </header>
        <div className="np-meta"><span>{paper.edition}</span><span>Nr. {paper.issue}</span><span>{longDate(paper.date)}</span><span>{paper.price}</span></div>
        <h2 className="np-head">{paper.headline}</h2>
        {paper.sub && <p className="np-sub">{paper.sub}</p>}
        {paper.lead && <Article a={paper.lead} big />}
        <div className="np-grid">{paper.articles.map((a, i) => <Article key={i} a={a} />)}</div>
        <footer className="np-foot"><button className="np-close" onClick={onClose}>Zeitung zuklappen</button></footer>
      </div>
    </div>
  );
}
