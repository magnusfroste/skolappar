// The drawn parts of a worksheet: clocks, fraction shapes, hundred squares, rulers, coins, figures,
// number lines and bar charts. All SVG, sized in millimetres so the print is true to size (a ruler's
// centimetre is a centimetre at 100 %). Colours come from the sheet's CSS variables, so the same drawing
// is pastel in colour and outlines with light hatching in black and white.
import { Fragment, type ReactNode } from 'react';
import type { Chart, ShapeItem } from '@/lib/bladverket/types';
import { mathRuns } from '@/lib/bladverket/text';

const mm = (x: number) => `${x}mm`;

/** Patterns used by the shaded parts; put once on a page. */
export function SheetDefs() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
      <defs>
        <pattern id="st-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="3" height="3" fill="#fff" />
          <line x1="0" y1="0" x2="0" y2="3" stroke="#555" strokeWidth="0.9" />
        </pattern>
        <pattern id="st-dots" width="2.4" height="2.4" patternUnits="userSpaceOnUse">
          <rect width="2.4" height="2.4" fill="#fff" />
          <circle cx="1.2" cy="1.2" r="0.45" fill="#666" />
        </pattern>
      </defs>
    </svg>
  );
}

// ---------- text with stacked fractions and boxes to write in ----------

/** "{3/4} av 12 = □" -> a stacked fraction and a box. `box` sets the width of the boxes. */
export function Rich({ text, box = 12, answer }: { text: string; box?: number; answer?: string }) {
  const piece = (run: string) => run.split(/(\{\d+\/\d+\}|□)/g).filter((p) => p !== '').map((p, i) => {
    const f = /^\{(\d+)\/(\d+)\}$/.exec(p);
    if (f) return <Frac key={i} a={f[1]} b={f[2]} />;
    if (p === '□') return answer != null ? <span key={i} className="st-filled">{answer}</span> : <span key={i} className="st-box" style={{ width: mm(box) }} />;
    // a number keeps its unit on the same line: 50 %, 12 kr, 4 cm
    return <Fragment key={i}>{p.replace(/(\d) (?=(?:%|kr|cm|mm|km|m²|m)(?![\wåäö]))/g, '$1\u00a0')}</Fragment>;
  });
  // a calculation or a number sequence is never broken over two lines
  return (
    <>
      {mathRuns(text).map((r, i) => (
        <Fragment key={i}>{i > 0 && ' '}{r.math ? <span className="st-nw">{piece(r.text)}</span> : piece(r.text)}</Fragment>
      ))}
    </>
  );
}

export const Frac = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <span className="st-frac"><span>{a}</span><span>{b}</span></span>
);

/** A fraction to fill in: two boxes on a line. */
export const FracBoxes = () => (
  <span className="st-frac st-frac-empty"><span className="st-box st-box-sm" /><span className="st-box st-box-sm" /></span>
);

// ---------- the clock ----------

export function ClockFace({ h, m, hands = true, size = 34, numbers = true }: { h: number; m: number; hands?: boolean; size?: number; numbers?: boolean }) {
  const ticks: ReactNode[] = [];
  for (let i = 0; i < 60; i++) {
    const big = i % 5 === 0;
    const a = (i / 60) * Math.PI * 2;
    const r1 = 46, r2 = big ? 40.5 : 43.5;
    ticks.push(<line key={i} x1={Math.sin(a) * r1} y1={-Math.cos(a) * r1} x2={Math.sin(a) * r2} y2={-Math.cos(a) * r2} className="st-ink" strokeWidth={big ? 2 : 0.8} strokeLinecap="round" />);
  }
  const hourA = (((h % 12) + m / 60) / 12) * Math.PI * 2;
  const minA = (m / 60) * Math.PI * 2;
  return (
    <svg viewBox="-50 -50 100 100" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      <circle r="48" className="st-clock-rim" />
      <circle r="46" className="st-clock-face" />
      {ticks}
      {numbers && Array.from({ length: 12 }, (_, i) => {
        const a = ((i + 1) / 12) * Math.PI * 2;
        return <text key={i} x={Math.sin(a) * 31.5} y={-Math.cos(a) * 31.5 + 4} textAnchor="middle" className="st-clock-num">{i + 1}</text>;
      })}
      {hands && <>
        <line x1="0" y1="0" x2={Math.sin(hourA) * 21} y2={-Math.cos(hourA) * 21} className="st-hand-h" strokeLinecap="round" />
        <line x1="0" y1="0" x2={Math.sin(minA) * 36} y2={-Math.cos(minA) * 36} className="st-hand-m" strokeLinecap="round" />
      </>}
      <circle r="3" className="st-hub" />
    </svg>
  );
}

// ---------- fractions ----------

export function FractionShape({ shape, parts, shaded, size = 26, from = 0 }: { shape: 'circle' | 'rect' | 'bar'; parts: number; shaded: number; size?: number; /** the first shaded part (the shaded ones follow it, round the figure) */ from?: number }) {
  const cls = (i: number) => ((i - from + parts * 2) % parts < shaded ? 'st-shade' : 'st-paper');
  if (shape === 'circle') {
    const r = 45;
    if (parts === 1) return <svg viewBox="-50 -50 100 100" style={{ width: mm(size), height: mm(size) }} className="st-svg"><circle r={r} className={cls(0)} /></svg>;
    return (
      <svg viewBox="-50 -50 100 100" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
        {Array.from({ length: parts }, (_, i) => {
          const a0 = (i / parts) * Math.PI * 2, a1 = ((i + 1) / parts) * Math.PI * 2;
          const p = (a: number) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
          return <path key={i} d={`M0 0 L${p(a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`} className={cls(i)} />;
        })}
      </svg>
    );
  }
  const rows = shape === 'rect' && parts >= 6 && parts % 2 === 0 ? 2 : 1;
  const cols = parts / rows;
  const W = shape === 'bar' ? 100 : 90, H = shape === 'bar' ? 22 : 60;
  const cw = W / cols, ch = H / rows;
  return (
    <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} style={{ width: mm(shape === 'bar' ? size * 1.25 : size * 1.05), height: mm(((H + 4) / (W + 4)) * (shape === 'bar' ? size * 1.25 : size * 1.05)) }} className="st-svg" aria-hidden="true">
      {Array.from({ length: parts }, (_, i) => {
        // shade column by column so the shaded part reads as one piece
        const c = Math.floor(i / rows), r = i % rows;
        return <rect key={i} x={c * cw} y={r * ch} width={cw} height={ch} className={cls(i)} />;
      })}
      <rect x="0" y="0" width={W} height={H} className="st-outline" rx="1" />
    </svg>
  );
}

// ---------- the hundred square ----------

export function HundredGrid({ shaded, size = 34 }: { shaded: number; size?: number }) {
  const cells: ReactNode[] = [];
  for (let c = 0; c < 10; c++) for (let r = 0; r < 10; r++) {
    const i = c * 10 + r; // column by column: full tens first
    cells.push(<rect key={i} x={c * 10} y={r * 10} width="10" height="10" className={i < shaded ? 'st-shade st-cell' : 'st-paper st-cell'} />);
  }
  return (
    <svg viewBox="-1 -1 102 102" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      {cells}
      <line x1="50" y1="0" x2="50" y2="100" className="st-ink" strokeWidth="0.9" />
      <line x1="0" y1="50" x2="100" y2="50" className="st-ink" strokeWidth="0.9" />
      <rect x="0" y="0" width="100" height="100" className="st-outline" />
    </svg>
  );
}

// ---------- a ruler, true to size ----------

export function Ruler({ mm: length, start = 0, cm = 15, label }: { mm: number; start?: number; cm?: number; label?: string }) {
  const zero = 6;
  const w = zero + cm * 10 + 6;
  const ticks: ReactNode[] = [];
  for (let i = 0; i <= cm * 10; i++) {
    const t = i % 10 === 0 ? 4 : i % 5 === 0 ? 2.8 : 1.6;
    ticks.push(<line key={i} x1={zero + i} y1={12} x2={zero + i} y2={12 + t} className="st-ink" strokeWidth={i % 10 === 0 ? 0.32 : 0.2} />);
    if (i % 10 === 0) ticks.push(<text key={`t${i}`} x={zero + i} y={20.6} textAnchor="middle" className="st-ruler-num">{i / 10}</text>);
  }
  const x0 = zero + start, x1 = zero + start + length;
  const tip = Math.min(7, length / 4);
  return (
    <svg viewBox={`0 3.4 ${w} 19.6`} style={{ width: mm(w), height: mm(19.6) }} className="st-svg st-ruler" aria-hidden="true">
      {/* the thing to measure: a pencil */}
      <path d={`M${x0} 4.2 H${x1 - tip} L${x1} 7 L${x1 - tip} 9.8 H${x0} Z`} className="st-pencil" />
      <line x1={x0 + 2.2} y1="4.2" x2={x0 + 2.2} y2="9.8" className="st-ink" strokeWidth="0.25" />
      <path d={`M${x1 - tip * 0.35} 6 L${x1} 7 L${x1 - tip * 0.35} 8 Z`} className="st-ink-fill" />
      {label && <text x={x0 + 4} y="8.3" className="st-ruler-label">{label}</text>}
      <rect x="1" y="11.6" width={w - 2} height="10.8" rx="1.2" className="st-ruler-body" />
      {ticks}
    </svg>
  );
}

// ---------- money ----------

const COIN_D: Record<number, number> = { 1: 15.6, 2: 18, 5: 19, 10: 16.4 };
const NOTE_CLASS: Record<number, string> = { 20: 'st-note-20', 50: 'st-note-50', 100: 'st-note-100', 200: 'st-note-200', 500: 'st-note-500' };

export function Money({ money, scale = 1 }: { money: number[]; scale?: number }) {
  return (
    <span className="st-money">
      {money.map((v, i) => (v >= 20 ? (
        <svg key={i} viewBox="0 0 40 21" style={{ width: mm(24 * scale), height: mm(12.6 * scale) }} className={`st-svg ${NOTE_CLASS[v] || ''}`} aria-label={`${v} kronor`}>
          <rect x="0.6" y="0.6" width="38.8" height="19.8" rx="2" className="st-note" />
          <rect x="3" y="3" width="34" height="15" rx="1.2" className="st-note-inner" />
          <circle cx="11" cy="10.5" r="4.6" className="st-note-face" />
          <text x="31" y="14.2" textAnchor="middle" className="st-note-val">{v}</text>
        </svg>
      ) : (
        <svg key={i} viewBox="-10 -10 20 20" style={{ width: mm((COIN_D[v] || 16) * 0.72 * scale), height: mm((COIN_D[v] || 16) * 0.72 * scale) }} className={`st-svg ${v >= 5 ? 'st-coin-gold' : 'st-coin-silver'}`} aria-label={`${v} ${v === 1 ? 'krona' : 'kronor'}`}>
          <circle r="9.4" className="st-coin" />
          <circle r="7.6" className="st-coin-ring" />
          <text y={v >= 10 ? 2.6 : 3.1} textAnchor="middle" className="st-coin-val" style={{ fontSize: v >= 10 ? 7.2 : 8.6 }}>{v}</text>
          <text y="6.6" textAnchor="middle" className="st-coin-kr">kr</text>
        </svg>
      )))}
    </span>
  );
}

// ---------- figures with sides ----------

function polygonFor(item: ShapeItem): { pts: [number, number][]; } {
  const { shape } = item;
  if (shape === 'rect' || shape === 'square') {
    const w = item.w || 4, h = item.h || 3;
    return { pts: [[0, 0], [w, 0], [w, h], [0, h]] };
  }
  if (shape === 'triangle') {
    const [a, b, c] = item.sides as number[];
    // a along the bottom; the apex from the law of cosines
    const x = (a * a + c * c - b * b) / (2 * a);
    const y = Math.sqrt(Math.max(0.01, c * c - x * x));
    return { pts: [[0, y], [a, y], [x, 0]] };
  }
  if (shape === 'lshape') {
    const w = item.w || 6, h = item.h || 5;
    const [top, notch, across] = item.sides as number[];
    const w2 = across ?? w - (top ?? 0), h2 = notch ?? 2;
    return { pts: [[0, 0], [w - w2, 0], [w - w2, h2], [w, h2], [w, h], [0, h]] };
  }
  const n = shape === 'pentagon' ? 5 : 6;
  return { pts: Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (n === 6 ? Math.PI / 6 : 0); return [Math.cos(a) * 3, Math.sin(a) * 3] as [number, number]; }) };
}

export function ShapeFigure({ item, width = 50, height = 36, answers = false }: { item: ShapeItem; width?: number; height?: number; answers?: boolean }) {
  const { pts } = polygonFor(item);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // room for the labels: beside a side they need more than above or below it
  const px = 25, py = 11;
  const k = Math.min((width * 2 - px * 2) / (maxX - minX || 1), (height * 2 - py * 2) / (maxY - minY || 1));
  const P = pts.map(([x, y]) => [px + (x - minX) * k + ((width * 2 - px * 2) - (maxX - minX) * k) / 2, py + (y - minY) * k + ((height * 2 - py * 2) - (maxY - minY) * k) / 2] as [number, number]);
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
  // the side whose length the pupil must find (the "missing side" task): the right side of a rectangle
  const missing = item.ask && /^Omkretsen är/.test(item.ask) ? 1 : -1;
  const equal = item.shape === 'square' || item.shape === 'pentagon' || item.shape === 'hexagon';
  return (
    <svg viewBox={`0 0 ${width * 2} ${height * 2}`} style={{ width: mm(width), height: mm(height) }} className="st-svg" aria-hidden="true">
      <polygon points={P.map((p) => p.join(',')).join(' ')} className="st-figure" />
      {P.map((p, i) => {
        const q = P[(i + 1) % P.length];
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        let nx = mx - cx, ny = my - cy;
        // outward along the side's normal
        const dx = q[0] - p[0], dy = q[1] - p[1];
        const len = Math.hypot(dx, dy) || 1;
        let ox = dy / len, oy = -dx / len;
        if (ox * nx + oy * ny < 0) { ox = -ox; oy = -oy; }
        // the notch of an L opens to the right and upwards, whatever side of the middle it is on
        if (item.shape === 'lshape' && i === 1) { ox = 1; oy = 0; }
        if (item.shape === 'lshape' && i === 2) { ox = 0; oy = -1; }
        nx = ox; ny = oy;
        const v = item.sides[i];
        const text = v != null ? `${v} cm` : i === missing ? '?' : '';
        return (
          <g key={i}>
            {equal && <line x1={mx - nx * 2.6} y1={my - ny * 2.6} x2={mx + nx * 2.6} y2={my + ny * 2.6} className="st-ink" strokeWidth="1.1" />}
            {text && (Math.abs(nx) > 0.75
              // beside an upright side; the notch of an L has its depth written to the right of the whole figure, clear of the other labels
              ? <text x={(item.shape === 'lshape' && i === 1 ? Math.max(...P.map((c) => c[0])) : mx) + nx * 3.2} y={my + 3} textAnchor={nx > 0 ? 'start' : 'end'} className={i === missing ? 'st-side st-side-q' : 'st-side'}>{text}</text>
              : <text x={mx + nx * 3.4} y={my + ny * 3.4 + (ny > 0 ? 6.6 : -1.2)} textAnchor={Math.abs(nx) > 0.3 ? (nx > 0 ? 'start' : 'end') : 'middle'} className={i === missing ? 'st-side st-side-q' : 'st-side'}>{text}</text>)}
          </g>
        );
      })}
      {answers && <text x={cx} y={cy + 3} textAnchor="middle" className="st-side">{item.answer}</text>}
    </svg>
  );
}

// ---------- shapes for patterns ----------

export function Symbol({ s, size = 8 }: { s: string; size?: number }) {
  const cls = s === '●' ? 'st-sym-a' : s === '▲' ? 'st-sym-b' : s === '■' ? 'st-sym-c' : s === '◆' ? 'st-sym-a' : 'st-sym-b';
  const shape = s === '●' ? <circle cx="10" cy="10" r="7.5" />
    : s === '▲' ? <path d="M10 2.2 L18 17.4 H2 Z" />
      : s === '■' ? <rect x="3" y="3" width="14" height="14" rx="1" />
        : s === '◆' ? <path d="M10 1.8 L18.2 10 L10 18.2 L1.8 10 Z" />
          : <path d="M10 1.6 L12.4 7.3 L18.5 7.7 L13.8 11.6 L15.3 17.6 L10 14.3 L4.7 17.6 L6.2 11.6 L1.5 7.7 L7.6 7.3 Z" />;
  return <svg viewBox="0 0 20 20" style={{ width: mm(size), height: mm(size) }} className={`st-svg st-sym ${cls}`} aria-label={s}>{shape}</svg>;
}

// ---------- a number line with hops (worked examples) ----------

export function NumberLine({ from, hops, width = 70 }: { from: number; hops: number[]; width?: number }) {
  // hops may go backwards (minus): the line always runs from the smallest number to the biggest
  let at = from;
  const marks = [from];
  hops.forEach((h) => { at += h; marks.push(at); });
  const lo = Math.min(...marks), hi = Math.max(...marks);
  const W = width * 2, pad = 10;
  const x = (v: number) => pad + ((v - lo) / (hi - lo || 1)) * (W - pad * 2);
  return (
    <svg viewBox={`0 0 ${W} 40`} style={{ width: mm(width), height: mm(20) }} className="st-svg" aria-hidden="true">
      <line x1="2" y1="28" x2={W - 2} y2="28" className="st-ink" strokeWidth="1" />
      {(() => {
        let p = from;
        return hops.map((h, i) => {
          const a = x(p), b = x(p + h);
          p += h;
          return (
            <g key={i}>
              <path d={`M${a} 27 Q${(a + b) / 2} ${6} ${b} 27`} className="st-hop" />
              <text x={(a + b) / 2} y="12" textAnchor="middle" className="st-hop-label">{h < 0 ? `−${-h}` : `+${h}`}</text>
            </g>
          );
        });
      })()}
      {marks.map((v, i) => (
        <g key={i}>
          <line x1={x(v)} y1="24.5" x2={x(v)} y2="31.5" className="st-ink" strokeWidth="1" />
          <text x={x(v)} y="39" textAnchor="middle" className="st-nl-num">{v}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------- bar charts ----------

export function BarChart({ chart, width = 92, height = 66, empty = false }: { chart: Chart; width?: number; height?: number; empty?: boolean }) {
  const W = width * 2, H = height * 2;
  const left = 20, bottom = H - 20, top = 8, right = W - 4;
  const lines = Math.round(chart.max / chart.step);
  const y = (v: number) => bottom - (v / chart.max) * (bottom - top);
  const n = chart.bars.length;
  const slot = (right - left) / n;
  const bw = Math.min(slot * 0.56, 26);
  // every line gets its number when there is room for it (a small chart numbers every other line)
  const labelEvery = lines > 10 || (bottom - top) / lines < 9 ? 2 : 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: mm(width), height: mm(height) }} className="st-svg" aria-hidden="true">
      {Array.from({ length: lines + 1 }, (_, i) => (
        <g key={i}>
          <line x1={left} y1={y(i * chart.step)} x2={right} y2={y(i * chart.step)} className={i === 0 ? 'st-ink' : 'st-gridline'} strokeWidth={i === 0 ? 1.2 : 0.5} />
          {i % labelEvery === 0 && <text x={left - 4} y={y(i * chart.step) + 3} textAnchor="end" className="st-axis-num">{i * chart.step}</text>}
        </g>
      ))}
      <line x1={left} y1={top - 2} x2={left} y2={bottom} className="st-ink" strokeWidth="1.2" />
      {chart.bars.map((b, i) => {
        const cx = left + slot * (i + 0.5);
        return (
          <g key={b.label}>
            {!empty && <rect x={cx - bw / 2} y={y(b.value)} width={bw} height={bottom - y(b.value)} className={`st-bar st-bar-${i % 3}`} />}
            <text x={cx} y={bottom + 12} textAnchor="middle" className="st-bar-label">{b.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- faces for "Hur gick det?" ----------

export function Face({ mood, size = 9 }: { mood: 'glad' | 'okej' | 'svar'; size?: number }) {
  const mouth = mood === 'glad' ? 'M6.5 12.5 Q10 16 13.5 12.5' : mood === 'okej' ? 'M6.8 13.4 H13.2' : 'M6.8 14.6 Q10 11.6 13.2 14.6';
  return (
    <svg viewBox="0 0 20 20" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      <circle cx="10" cy="10" r="8.8" className="st-face" />
      <circle cx="7" cy="8" r="1.1" className="st-ink-fill" /><circle cx="13" cy="8" r="1.1" className="st-ink-fill" />
      <path d={mouth} className="st-face-line" />
    </svg>
  );
}

export function Scissors({ size = 5 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      <circle cx="6" cy="6" r="3" className="st-face-line" /><circle cx="6" cy="18" r="3" className="st-face-line" />
      <path d="M8.1 8.1 L20 20 M8.1 15.9 L20 4" className="st-face-line" />
    </svg>
  );
}

export function StarIcon({ filled, size = 4 }: { filled: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 20 20" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      <path d="M10 1.6 L12.4 7.3 L18.5 7.7 L13.8 11.6 L15.3 17.6 L10 14.3 L4.7 17.6 L6.2 11.6 L1.5 7.7 L7.6 7.3 Z" className={filled ? 'st-star-on' : 'st-star-off'} />
    </svg>
  );
}

export function Bulb({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" style={{ width: mm(size), height: mm(size) }} className="st-svg" aria-hidden="true">
      <circle cx="20" cy="20" r="18.5" className="st-bulb-bg" />
      <path d="M20 8.5 C13.5 8.5 10.5 13.4 10.5 17.6 C10.5 21.4 13 23.4 14.6 25.4 C15.4 26.4 15.6 27.4 15.6 28.4 H24.4 C24.4 27.4 24.6 26.4 25.4 25.4 C27 23.4 29.5 21.4 29.5 17.6 C29.5 13.4 26.5 8.5 20 8.5 Z" className="st-bulb" />
      <path d="M16.2 31.2 H23.8 M17.2 34 H22.8" className="st-face-line" />
      <path d="M17 18.5 L20 22 L23 18.5" className="st-face-line" />
    </svg>
  );
}
