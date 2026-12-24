import type { Mood } from '@rugby/shared';

/** Fester Pseudozufall für die Szenen (gleiches Bild bei jedem Öffnen) */
const rnd = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

const TEXT: Record<Mood, string> = {
  title: 'MEISTER!', cup: 'POKALSIEGER!', promotion: 'AUFSTIEG!', relegation: 'Abstieg',
};

/** Fans als Silhouetten auf der Tribüne: jubelnd (Arme hoch) oder traurig (Kopf gesenkt, Tränen) */
function Crowd({ sad, color }: { sad: boolean; color: string }) {
  const fans = Array.from({ length: 22 }, (_, i) => {
    const x = 12 + i * 17 + (rnd(i) - 0.5) * 6, row = i % 2, y = 196 - row * 16, s = 0.9 + rnd(i + 40) * 0.25;
    const shirt = row ? color : i % 3 ? color : '#f2f2f2';
    return (
      <g key={i} transform={`translate(${x} ${y}) scale(${s})`} className={sad ? 'fan sad' : `fan jump j${i % 4}`}>
        <rect x={-6} y={-6} width={12} height={20} rx={5} fill={shirt} />
        <circle cx={0} cy={sad ? -9 : -12} r={5.5} fill="#e9c6a0" />
        {sad ? <>
          <path d="M-6 -2 L-9 12 M6 -2 L9 12" stroke={shirt} strokeWidth={4} strokeLinecap="round" />
          <circle cx={-2} cy={-6} r={1.3} fill="#7fc8ff" className="tear" />
          <circle cx={2.5} cy={-5} r={1.1} fill="#7fc8ff" className="tear t2" />
        </> : <path d="M-6 -3 L-12 -20 M6 -3 L12 -20" stroke={shirt} strokeWidth={4} strokeLinecap="round" />}
        {!sad && i % 5 === 0 && <><line x1={12} y1={-20} x2={12} y2={-44} stroke="#ddd" strokeWidth={1.5} /><rect x={12} y={-44} width={18} height={11} fill={i % 2 ? '#ffd34d' : color} className="flag" /></>}
      </g>
    );
  });
  return <g>{fans}</g>;
}

/** Bild zum besonderen Moment: Feier mit Pokal, Konfetti und Feuerwerk oder Regen und weinende Fans */
export function Celebration({ mood, color = '#c8102e', team }: { mood: Mood; color?: string; team?: string }) {
  const sad = mood === 'relegation';
  return (
    <figure className={`celebr ${sad ? 'sad' : 'happy'}`} aria-label={sad ? 'Traurige Fans im Regen' : 'Feier im Stadion'}>
      <svg viewBox="0 0 400 230" role="img">
        <defs>
          <linearGradient id={`sky-${mood}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sad ? '#2b3440' : '#0d1b3d'} />
            <stop offset="1" stopColor={sad ? '#4a5563' : '#3a2a6b'} />
          </linearGradient>
          <radialGradient id="cupg" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stopColor="#fff6c2" /><stop offset="0.5" stopColor="#f2c230" /><stop offset="1" stopColor="#a87a10" /></radialGradient>
        </defs>
        <rect width="400" height="230" fill={`url(#sky-${mood})`} />
        {/* Flutlicht */}
        {[[30, 20], [370, 20]].map(([x, y], i) => <g key={i}><rect x={x - 3} y={y} width={6} height={120} fill="#555" /><rect x={x - 14} y={y - 8} width={28} height={12} rx={2} fill={sad ? '#9aa' : '#fff7d0'} />{!sad && <polygon points={`${x - 14},${y + 4} ${x + 14},${y + 4} ${x + (i ? -120 : 120)},230 ${x + (i ? -40 : 40)},230`} fill="#fff7d0" opacity={0.08} />}</g>)}
        {/* Tribüne */}
        <rect x="0" y="150" width="400" height="80" fill={sad ? '#2a2f36' : '#1c2233'} />
        {!sad && Array.from({ length: 5 }, (_, i) => {
          const cx = 60 + i * 70 + rnd(i) * 30, cy = 40 + rnd(i + 9) * 40, c = ['#ffd34d', '#ff6b6b', '#7fd1ff', '#9dff8a', '#ff9df3'][i];
          return <g key={i} className={`firework f${i}`} transform={`translate(${cx} ${cy})`}>{Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return <line key={k} x1={Math.cos(a) * 4} y1={Math.sin(a) * 4} x2={Math.cos(a) * 20} y2={Math.sin(a) * 20} stroke={c} strokeWidth={2} strokeLinecap="round" />; })}</g>;
        })}
        {/* Pokal oder Aufstiegspfeil */}
        {(mood === 'title' || mood === 'cup') && <g transform="translate(200 92)" className="cup">
          <path d="M-26 -40 H26 V-20 C26 0 12 12 0 14 C-12 12 -26 0 -26 -20 Z" fill="url(#cupg)" />
          <path d="M-26 -34 C-44 -34 -44 -8 -22 -6 M26 -34 C44 -34 44 -8 22 -6" stroke="#d8a820" strokeWidth={5} fill="none" />
          <rect x={-5} y={14} width={10} height={16} fill="#c99a18" /><rect x={-20} y={30} width={40} height={10} rx={2} fill="#7a5a14" />
        </g>}
        {mood === 'promotion' && <g transform="translate(200 95)" className="cup"><polygon points="0,-48 32,-10 12,-10 12,32 -12,32 -12,-10 -32,-10" fill="#5fd17a" stroke="#e8ffe9" strokeWidth={3} /></g>}
        {sad && <g transform="translate(200 95)"><polygon points="0,40 32,2 12,2 12,-40 -12,-40 -12,2 -32,2" fill="#8a3b3b" stroke="#d0a0a0" strokeWidth={2} opacity={0.85} /></g>}
        <Crowd sad={sad} color={color} />
        {/* Konfetti oder Regen */}
        {Array.from({ length: sad ? 70 : 60 }, (_, i) => {
          const x = rnd(i + 100) * 400, d = (rnd(i + 200) * 2).toFixed(2);
          return sad
            ? <line key={i} x1={x} y1={-10} x2={x - 3} y2={4} stroke="#9fc3e6" strokeWidth={1.2} opacity={0.6} className="rain" style={{ animationDelay: `-${d}s` }} />
            : <rect key={i} x={x} y={-10} width={4} height={7} fill={['#ffd34d', '#ff6b6b', '#7fd1ff', '#9dff8a', '#fff', color][i % 6]} className="confetti" style={{ animationDelay: `-${d}s`, animationDuration: `${2.4 + rnd(i + 300) * 1.6}s` }} />;
        })}
        <text x="200" y="28" textAnchor="middle" className="celebr-t">{TEXT[mood]}</text>
        {team && <text x="200" y="146" textAnchor="middle" className="celebr-s">{team}</text>}
      </svg>
    </figure>
  );
}
