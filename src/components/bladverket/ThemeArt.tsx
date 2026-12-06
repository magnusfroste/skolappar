// The picture at the top of a sheet, one per theme. Drawn in code (no outside images), with the sheet's
// colour variables: pale fills and coloured lines in colour, white with thin black lines in black and white.

const Star = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3 Z" className="ta-acc" />
);

function Space() {
  return (
    <>
      <circle cx="104" cy="34" r="19" className="ta-mid" />
      <path d="M90 25 Q104 30 118 26 M88 38 Q104 44 120 39" className="ta-line" opacity=".55" />
      <ellipse cx="104" cy="34" rx="33" ry="7.5" transform="rotate(-12 104 34)" className="ta-line" strokeWidth="2.2" />
      <circle cx="146" cy="14" r="7" className="ta-soft" />
      <circle cx="144" cy="12" r="1.6" className="ta-line" /><circle cx="148.5" cy="16.5" r="1.1" className="ta-line" />
      <g transform="translate(30 40) rotate(-35)">
        <path d="M0 -24 C7 -16 8 -6 7 6 H-7 C-8 -6 -7 -16 0 -24 Z" className="ta-soft" />
        <circle cx="0" cy="-9" r="3.6" className="ta-mid" />
        <path d="M-7 0 L-13 9 L-7 7 Z M7 0 L13 9 L7 7 Z" className="ta-mid" />
        <path d="M-4 7 Q0 19 4 7 Z" className="ta-acc" />
      </g>
      <Star x={62} y={12} s={1.1} /><Star x={140} y={50} /><Star x={66} y={52} s={0.8} /><Star x={8} y={12} s={0.7} />
      <circle cx="52" cy="28" r="1.2" className="ta-dot" /><circle cx="128" cy="6" r="1" className="ta-dot" /><circle cx="154" cy="34" r="1" className="ta-dot" />
    </>
  );
}

function Spruce({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 -40 L11 -24 H6 L16 -10 H9 L20 4 H-20 L-9 -10 H-16 L-6 -24 H-11 Z" className="ta-mid" />
      <rect x="-2.6" y="4" width="5.2" height="7" className="ta-soft" />
    </g>
  );
}

function Forest() {
  return (
    <>
      <path d="M0 60 Q40 50 80 57 T160 54 V64 H0 Z" className="ta-soft" />
      <Spruce x={98} y={46} s={1.05} /><Spruce x={128} y={48} s={0.82} /><Spruce x={150} y={50} s={0.6} />
      <g transform="translate(40 50)">
        <path d="M-12 0 C-12 -10 12 -10 12 0 Z" className="ta-acc" />
        <circle cx="-5" cy="-4" r="1.6" className="ta-paper" /><circle cx="4" cy="-5" r="1.3" className="ta-paper" />
        <path d="M-4 0 H4 V8 H-4 Z" className="ta-soft" />
      </g>
      <g transform="translate(66 50)">
        <ellipse cx="0" cy="0" rx="6" ry="7.5" className="ta-soft" />
        <path d="M-5 -3 L5 -3 M-6 1 L6 1 M-4.5 5 L4.5 5" className="ta-line" strokeWidth="1" />
      </g>
      <circle cx="16" cy="16" r="9" className="ta-soft" />
      <path d="M4 34 Q9 30 14 34 M22 26 Q27 22 32 26" className="ta-line" />
    </>
  );
}

function Fish({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M-14 0 C-8 -9 8 -9 12 0 C8 9 -8 9 -14 0 Z" className="ta-mid" />
      <path d="M12 0 L21 -7 L19 0 L21 7 Z" className="ta-mid" />
      <circle cx="-7" cy="-1.5" r="1.6" className="ta-dot" />
      <path d="M-1 -5 Q2 0 -1 5" className="ta-line" strokeWidth="1" />
    </g>
  );
}

function Sea() {
  return (
    <>
      <path d="M0 22 Q10 17 20 22 T40 22 T60 22 T80 22 T100 22 T120 22 T140 22 T160 22" className="ta-line" strokeWidth="2" />
      <path d="M0 22 Q10 17 20 22 T40 22 T60 22 T80 22 T100 22 T120 22 T140 22 T160 22 V64 H0 Z" className="ta-soft" stroke="none" />
      <g transform="translate(128 8)">
        <path d="M0 13 H22 L18 19 H4 Z" className="ta-mid" />
        <path d="M11 12 V-6 L20 10 Z" className="ta-paper" />
        <path d="M11 -6 L3 10 H11" className="ta-acc" />
      </g>
      <Fish x={98} y={44} /><Fish x={62} y={52} s={0.7} flip /><Fish x={28} y={40} s={0.85} />
      <circle cx="84" cy="34" r="2" className="ta-line" /><circle cx="88" cy="28" r="1.4" className="ta-line" /><circle cx="42" cy="30" r="1.6" className="ta-line" />
      <path d="M146 64 C146 56 150 50 150 44 M152 64 C152 58 156 54 156 48" className="ta-line" />
    </>
  );
}

function Football() {
  return (
    <>
      <path d="M0 58 H160" className="ta-line" />
      <path d="M0 58 H160 V64 H0 Z" className="ta-soft" stroke="none" />
      <g transform="translate(78 10)">
        <path d="M0 48 V0 H74 V48" className="ta-line" strokeWidth="2.6" />
        {Array.from({ length: 7 }, (_, i) => <line key={`v${i}`} x1={10 + i * 9} y1="2" x2={10 + i * 9} y2="47" className="ta-line" strokeWidth=".7" opacity=".55" />)}
        {Array.from({ length: 4 }, (_, i) => <line key={`h${i}`} x1="2" y1={10 + i * 10} x2="72" y2={10 + i * 10} className="ta-line" strokeWidth=".7" opacity=".55" />)}
      </g>
      <g transform="translate(44 42)">
        <circle r="14" className="ta-paper" />
        <path d="M0 -5.5 L5.2 -1.7 L3.2 4.5 H-3.2 L-5.2 -1.7 Z" className="ta-acc" />
        <path d="M0 -5.5 V-14 M5.2 -1.7 L13.3 -4.3 M3.2 4.5 L8.2 11.3 M-3.2 4.5 L-8.2 11.3 M-5.2 -1.7 L-13.3 -4.3" className="ta-line" strokeWidth="1.1" />
      </g>
      <path d="M20 56 L24 44 L28 56 Z" className="ta-mid" />
      <path d="M58 22 Q66 14 76 18" className="ta-line" strokeDasharray="2 3" />
    </>
  );
}

function Candy() {
  return (
    <>
      <g transform="translate(36 34) rotate(-18)">
        <ellipse rx="13" ry="9" className="ta-mid" />
        <path d="M-13 0 L-23 -8 L-21 0 L-23 8 Z M13 0 L23 -8 L21 0 L23 8 Z" className="ta-soft" />
        <path d="M-6 -8 L-2 8 M2 -9 L6 7" className="ta-line" strokeWidth="1" />
      </g>
      <g transform="translate(92 26)">
        <line x1="0" y1="10" x2="0" y2="36" className="ta-line" strokeWidth="2.2" />
        <circle r="14" className="ta-soft" />
        <path d="M0 0 m-1.5 0 a1.5 1.5 0 1 1 3 0 a4 4 0 1 1 -7 0 a7 7 0 1 1 13 0 a10 10 0 1 1 -18 0" className="ta-line" strokeWidth="1.5" />
      </g>
      <g transform="translate(128 20)">
        <path d="M-12 4 H12 V38 Q12 42 8 42 H-8 Q-12 42 -12 38 Z" className="ta-paper" />
        <rect x="-14" y="-2" width="28" height="7" rx="2" className="ta-acc" />
        <circle cx="-5" cy="20" r="4" className="ta-mid" /><circle cx="5" cy="28" r="4" className="ta-soft" /><circle cx="-3" cy="34" r="3.5" className="ta-mid" /><circle cx="6" cy="16" r="3" className="ta-soft" />
      </g>
      <circle cx="64" cy="54" r="4" className="ta-acc" /><circle cx="152" cy="54" r="3" className="ta-mid" /><circle cx="10" cy="56" r="3" className="ta-soft" />
    </>
  );
}

function Plain() {
  return (
    <>
      <g transform="translate(26 36) rotate(-30)">
        <path d="M-26 -5 H18 L28 0 L18 5 H-26 Z" className="ta-soft" />
        <path d="M18 -5 L28 0 L18 5 Z" className="ta-paper" />
        <path d="M24.5 -1.6 L28 0 L24.5 1.6 Z" className="ta-dot" />
        <rect x="-30" y="-5" width="6" height="10" className="ta-acc" />
      </g>
      <g transform="translate(64 44)">
        <rect x="0" y="0" width="56" height="12" rx="1.5" className="ta-paper" />
        {Array.from({ length: 12 }, (_, i) => <line key={i} x1={4 + i * 4.4} y1="0" x2={4 + i * 4.4} y2={i % 2 ? 3.2 : 5.5} className="ta-line" strokeWidth=".9" />)}
      </g>
      <path d="M112 30 L126 6 L140 30 Z" className="ta-mid" />
      <circle cx="146" cy="44" r="10" className="ta-soft" />
      <rect x="74" y="8" width="18" height="18" rx="2" className="ta-soft" />
      <path d="M79 17 H87 M83 13 V21" className="ta-line" strokeWidth="2" />
      <path d="M100 36 H108" className="ta-line" strokeWidth="2" />
    </>
  );
}

export function ThemeArt({ theme, className }: { theme: string; className?: string }) {
  return (
    <svg viewBox="0 0 160 64" className={`st-svg st-art ${className || ''}`} aria-hidden="true">
      {theme === 'rymd' ? <Space /> : theme === 'skog' ? <Forest /> : theme === 'hav' ? <Sea /> : theme === 'fotboll' ? <Football /> : theme === 'godis' ? <Candy /> : <Plain />}
    </svg>
  );
}
