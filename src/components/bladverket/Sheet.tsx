// One worksheet on A4 (210 × 297 mm) and its answer key. Drawn at true size; the page scales the preview.
// Order on the sheet: goal → "Så här gör du" with a hint → Öva → Pröva → "Vem har rätt?" →
// "Minns du?" and Utmaningen → the secret code or the exit slip → "Hur gick det?".
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Kotten } from '@/components/Kotten';
import { CURRICULUM } from '@/lib/bladverket';
import { themeById } from '@/lib/bladverket/themes';
import type { Block, GridItem, Item, Sheet, Visual } from '@/lib/bladverket/types';
import {
  BarChart, Bulb, ClockFace, Face, FracBoxes, FractionShape, HundredGrid, Money, NumberLine, Rich, Ruler, Scissors,
  ShapeFigure, StarIcon, Symbol,
} from './pieces';
import { ThemeArt } from './ThemeArt';
import './sheet.css';

export type Extra = 'kod' | 'lapp' | 'inget';
export interface SheetOptions { color: boolean; extra: Extra; app?: { title: string; url: string } | null; address?: string }

const STAGE_NAME = { ova: 'Öva', prova: 'Pröva' } as const;

/** The CSS variables of a theme (black and white overrides them in sheet.css). */
export function themeStyle(themeId: string): React.CSSProperties {
  const t = themeById(themeId);
  return { '--main': t.colors.main, '--soft': t.colors.soft, '--mid': t.colors.mid, '--accent': t.colors.accent } as React.CSSProperties;
}

export const Num = ({ n }: { n?: number }) => <span className="st-num">{n}</span>;
/** A figure's number, with its label above the figure; a bare number sits in the figure's corner. */
const FigTop = ({ n, label, small }: { n?: number; label?: ReactNode; small?: boolean }) => (
  <div className={label ? 'st-fig-top' : 'st-fig-top st-fig-top-bare'}><Num n={n} />{label && <span className={small ? 'st-fig-label st-fig-small' : 'st-fig-label'}>{label}</span>}</div>
);
export const Stars = ({ level }: { level: number }) => (
  <span className="st-stars" aria-label={`${level} av 3 stjärnor`}>{[1, 2, 3].map((i) => <StarIcon key={i} filled={i <= level} size={4.2} />)}</span>
);
export const AnswerLine = ({ unit, w = 26 }: { unit?: string; w?: number }) => (
  <span className="st-answer"><span className="st-line" style={{ width: `${w}mm` }} />{unit && <span className="st-unit">{unit}</span>}</span>
);

/** What the pupil writes in one box: "6 rest 2" is two boxes, and a unit printed after the box is not written. */
function written(it: Item): string[] {
  const prompt = (it as GridItem).prompt || '';
  const parts = it.answer.replace(/\{|\}/g, '').split(' rest ');
  return /□[ \u00a0](?:kr|cm|mm|m|%)/.test(prompt) ? parts.map((p) => p.replace(/[ \u00a0](?:kr|cm|mm|m|%)$/, '')) : parts;
}

/** The longest answer in a block decides the size of its boxes, so they line up and do not hint. */
function boxWidth(items: Item[], young: boolean): number {
  const longest = Math.max(...items.flatMap(written).map((w) => w.length));
  const per = young ? 3.6 : 2.7;
  return Math.max(young ? 13 : 11, Math.min(34, 5 + longest * per));
}

// ---------- small pictures for level 1 tasks ----------

function TensPic({ a, b, op }: { a: number; b: number; op: '+' | '-' }) {
  // plus: a full dots and b open dots; minus: a dots (the pupil crosses out b)
  const total = op === '+' ? a + b : a;
  const frames = Math.ceil(total / 10);
  const cell = 7.6;
  return (
    <svg viewBox={`0 0 ${frames * 5 * cell + (frames - 1) * 3 + 1} ${2 * cell + 1}`} style={{ height: '8mm' }} className="st-svg st-pic" aria-hidden="true">
      {Array.from({ length: frames }, (_, f) => (
        <g key={f} transform={`translate(${f * (5 * cell + 3) + 0.5} 0.5)`}>
          {Array.from({ length: 10 }, (_, i) => {
            const k = f * 10 + i;
            const x = (i % 5) * cell, y = Math.floor(i / 5) * cell;
            return (
              <g key={i}>
                <rect x={x} y={y} width={cell} height={cell} className="st-frame-cell" />
                {k < a && <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.32} className="st-dot-a" />}
                {op === '+' && k >= a && k < a + b && <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.32} className="st-dot-b" />}
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

function GroupsPic({ groups, per }: { groups: number; per: number }) {
  const cols = per <= 3 ? per : Math.ceil(per / 2);
  const rows = Math.ceil(per / cols);
  const s = 5, pad = 3;
  const gw = cols * s + pad * 2, gh = rows * s + pad * 2;
  return (
    <svg viewBox={`0 0 ${groups * (gw + 2)} ${gh + 1}`} style={{ height: '8mm' }} className="st-svg st-pic" aria-hidden="true">
      {Array.from({ length: groups }, (_, g) => (
        <g key={g} transform={`translate(${g * (gw + 2) + 0.5} 0.5)`}>
          <rect width={gw} height={gh} rx={gh / 2.4} className="st-group" />
          {Array.from({ length: per }, (_, i) => <circle key={i} cx={pad + (i % cols) * s + s / 2} cy={pad + Math.floor(i / cols) * s + s / 2} r={1.7} className="st-dot-a" />)}
        </g>
      ))}
    </svg>
  );
}

function DotsPic({ n }: { n: number }) {
  const per = 10, s = 5;
  const rows = Math.ceil(n / per);
  return (
    <svg viewBox={`0 0 ${per * s + 2} ${rows * s + 1}`} style={{ height: `${rows * 3.6}mm` }} className="st-svg st-pic" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <circle key={i} cx={1 + (i % per) * s + s / 2 + (i % per >= 5 ? 1 : 0)} cy={0.5 + Math.floor(i / per) * s + s / 2} r={1.8} className="st-dot-a" />)}
    </svg>
  );
}

const Pic = ({ pic }: { pic: NonNullable<GridItem['pic']> }) =>
  pic.kind === 'tens' ? <TensPic {...pic} /> : pic.kind === 'groups' ? <GroupsPic {...pic} /> : <DotsPic n={pic.n} />;

// ---------- the blocks ----------

/** The tasks of one block. `small` draws the figures a size down (the diagnosis of a booklet has two columns). */
export function BlockView({ block, young, answers = false, small = false }: { block: Block; young: boolean; answers?: boolean; small?: boolean }) {
  const items = block.items as Item[];
  const box = boxWidth(items, young);
  switch (block.kind) {
    case 'grid':
      return (
        <div className="st-grid" style={{ gridTemplateColumns: `repeat(${block.cols}, 1fr)` }}>
          {block.items.map((it) => (
            <div key={it.n} className="st-cell-item">
              <Num n={it.n} />
              <div className="st-cell-body">
                {it.pic && <Pic pic={it.pic} />}
                <span className="st-expr"><Rich text={it.prompt} box={box} answer={answers ? it.answer : undefined} /></span>
              </div>
            </div>
          ))}
        </div>
      );
    case 'compare':
      return (
        <div className="st-grid" style={{ gridTemplateColumns: `repeat(${block.cols}, 1fr)` }}>
          {block.items.map((it) => (
            <div key={it.n} className="st-cell-item">
              <Num n={it.n} />
              <span className="st-expr"><Rich text={it.a} /> <span className="st-circle">{answers ? it.answer : ''}</span> <Rich text={it.b} /></span>
            </div>
          ))}
        </div>
      );
    case 'clocks':
      return (
        <div className="st-row3">
          {block.items.map((it) => (
            <figure key={it.n} className="st-fig">
              <FigTop n={it.n} label={it.mode === 'draw' ? it.label : undefined} />
              <ClockFace h={it.h} m={it.m} hands={it.mode === 'read' || answers} size={small ? 21 : 25} />
              {it.mode === 'read' && <figcaption>{answers ? <b>{it.answer}</b> : <AnswerLine w={small ? 26 : 30} />}</figcaption>}
            </figure>
          ))}
        </div>
      );
    case 'fractions':
      // the answer is written beside the figure, not under it: four figures and their boxes on one low row
      return (
        <div className="st-row4">
          {block.items.map((it) => (
            <figure key={it.n} className={it.mode === 'read' ? 'st-fig st-fig-side' : 'st-fig'}>
              <FigTop n={it.n} label={it.label ? <Rich text={it.label} /> : undefined} />
              <FractionShape shape={it.shape} parts={it.parts} shaded={it.mode === 'read' || answers ? it.shaded : 0} from={it.mode === 'read' ? it.from : 0} size={small ? 17 : young ? 21 : 20} />
              {it.mode === 'read' && <figcaption>{answers ? <b><Rich text={it.answer} /></b> : it.as === 'decimal' ? <AnswerLine w={12} /> : <FracBoxes />}</figcaption>}
            </figure>
          ))}
        </div>
      );
    case 'hundreds':
      return (
        <div className="st-row3">
          {block.items.map((it) => (
            <figure key={it.n} className="st-fig">
              <FigTop n={it.n} label={it.label || undefined} />
              <HundredGrid shaded={it.mode === 'read' || answers ? it.shaded : 0} size={small ? 27 : young ? 34 : 32} />
              {it.mode === 'read' && <figcaption>{answers ? <b>{it.answer}</b> : <AnswerLine w={16} unit="%" />}</figcaption>}
            </figure>
          ))}
        </div>
      );
    case 'rulers':
      return (
        <div className="st-stack">
          {block.items.map((it) => (
            <div key={it.n} className="st-ruler-row">
              <Num n={it.n} />
              <Ruler mm={it.mm} start={it.start} cm={14} />
              <span className="st-ruler-ans">{answers ? <b>{it.answer}</b> : <AnswerLine w={11} unit={it.answer.endsWith('mm') ? 'mm' : 'cm'} />}</span>
            </div>
          ))}
        </div>
      );
    case 'shapes':
      return (
        <div className="st-row3">
          {block.items.map((it) => (
            <figure key={it.n} className="st-fig">
              <FigTop n={it.n} label={it.ask || undefined} small />
              <ShapeFigure item={it} width={54} height={young ? 25 : 27} />
              <figcaption>{answers ? <b>{it.answer}</b> : <>{/^Omkretsen är/.test(it.ask || '') && <span className="st-side-ask">? = </span>}<AnswerLine w={18} unit="cm" /></>}</figcaption>
            </figure>
          ))}
        </div>
      );
    case 'sequences':
      return (
        <div className="st-stack">
          {block.items.map((it) => (
            <div key={it.n} className="st-seq-row">
              <Num n={it.n} />
              <div className="st-seq">
                {it.seq.map((x, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span className="st-seq-arrow" aria-hidden="true" />}
                    <span className={x == null ? 'st-seq-box st-seq-empty' : 'st-seq-box'}>
                      {x == null ? (answers ? <b className="st-ans">{fillFor(it, i)}</b> : '') : typeof x === 'string' ? <Symbol s={x} size={young ? 7 : 6} /> : x}
                    </span>
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    case 'coins':
      return (
        <div className="st-row2">
          {block.items.map((it) => (
            <div key={it.n} className="st-coins-item">
              <Num n={it.n} />
              <Money money={it.money} scale={young ? 0.7 : 0.66} />
              <span className="st-coins-ans">{answers ? <b>{it.answer}</b> : <AnswerLine w={14} unit="kr" />}</span>
            </div>
          ))}
        </div>
      );
    case 'words':
      return (
        <div className="st-stack">
          {block.items.map((it) => (
            <div key={it.n} className="st-word">
              <Num n={it.n} />
              <div className="st-word-body">
                <p>
                  <Rich text={it.text} />
                  {it.codable !== false && <>{' '}<span className="st-word-answer">Svar: {answers ? <b><Rich text={it.answer} /></b> : <AnswerLine w={34} unit={it.unit} />}</span></>}
                </p>
                {it.codable === false && <div className="st-word-answer"><span className="st-lines"><span /></span></div>}
              </div>
            </div>
          ))}
        </div>
      );
    case 'draw':
      return (
        <div className="st-stack">
          {block.items.map((it) => (
            <div key={it.n} className="st-word">
              <Num n={it.n} />
              <div className="st-word-body">
                <p>{it.text}</p>
                {it.area === 'line' ? <div className="st-draw-line"><span className="st-draw-dot" />{answers && <span className="st-draw-ans" style={{ width: it.answer.endsWith('mm') ? `${parseFloat(it.answer)}mm` : `${parseFloat(it.answer.replace(',', '.')) * 10}mm` }} />}</div>
                  : <div className="st-draw-grid">{answers && <span className="st-draw-key">{it.answer}</span>}</div>}
              </div>
            </div>
          ))}
        </div>
      );
    case 'chart':
      return (
        <div className="st-chart-block">
          <figure className="st-chart">
            <figcaption>{block.chart.caption}</figcaption>
            <BarChart chart={block.chart} width={young ? 76 : 84} height={young ? 38 : 41} />
          </figure>
          <ol className="st-chart-qs">
            {block.items.map((it) => (
              <li key={it.n}><Num n={it.n} /><span className="st-q">{it.q}{' '}{answers ? <b>{it.answer}</b> : <AnswerLine w={14} />}</span></li>
            ))}
          </ol>
        </div>
      );
    case 'drawchart':
      return (
        <div className="st-chart-block">
          <table className="st-table">
            <thead><tr><th>{block.chart.caption === 'Rita ett eget diagram' ? 'Sort' : ''}</th><th>Antal</th></tr></thead>
            <tbody>{block.chart.bars.map((b) => <tr key={b.label}><td>{b.label}</td><td>{b.value}</td></tr>)}</tbody>
          </table>
          <figure className="st-chart st-chart-draw"><FigTop n={block.items[0]?.n} /><BarChart chart={block.chart} width={100} height={young ? 37 : 40} empty={!answers} /></figure>
        </div>
      );
  }
}

function fillFor(it: { seq: (number | string | null)[]; answer: string }, index: number): string {
  const holes = it.seq.map((x, i) => (x == null ? i : -1)).filter((i) => i >= 0);
  const parts = it.answer.split(' och ');
  return parts[holes.indexOf(index)] ?? it.answer;
}

function VisualView({ v, young, k = 1 }: { v: Visual; young: boolean; k?: number }) {
  switch (v.kind) {
    case 'clock': return <ClockFace h={v.h} m={v.m} size={24 * k} />;
    case 'fraction': return <FractionShape shape={v.shape} parts={v.parts} shaded={v.shaded} size={(v.shape === 'bar' ? 30 : 22) * k} />;
    case 'hundred': return <HundredGrid shaded={v.shaded} size={24 * k} />;
    case 'ruler': return <div className="st-visual-ruler" style={{ zoom: k < 1 ? 0.52 : 0.4 }}><Ruler mm={v.mm} start={v.start} cm={v.start ? 12 : 10} /></div>;
    case 'coins': return <Money money={v.money} scale={0.62 * k} />;
    case 'shape': return <ShapeFigure item={v.item} width={36 * k} height={22 * k} />;
    case 'sequence': return <span className="st-seq st-seq-small">{v.seq.map((x, i) => <Fragment key={i}>{i > 0 && <span className="st-seq-arrow" />}<span className="st-seq-box">{x}</span></Fragment>)}</span>;
    case 'chart': return <BarChart chart={v.chart} width={36 * k} height={24 * k} />;
    case 'numberline': return <NumberLine from={v.from} hops={v.hops} width={young ? 60 : 56} />;
  }
}

// ---------- the sheet ----------

/**
 * The last guard against a sheet that does not fit its A4 page: when the tasks need more room than is
 * left, they are drawn one step smaller (data-fit="1" in sheet.css) – never more: the templates are cut
 * to fit, and scripts/bladverket-sweep.mjs checks it. Measured after every render and once the fonts are
 * in; layout sizes are not affected by the preview's scaling, so print gets the same.
 */
function useFitToPage() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const tasks = el.querySelector<HTMLElement>('.st-tasks');
      if (!tasks) return;
      el.dataset.fit = '0';
      if (tasks.scrollHeight > tasks.clientHeight + 1) el.dataset.fit = '1';
    };
    fit();
    let live = true;
    document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; };
  });
  return ref;
}

/** `mark`: the sheet's place in a booklet – "Blad 3" in the header and the page number at the foot. */
export function WorkSheet({ sheet, options, mark }: { sheet: Sheet; options: SheetOptions; mark?: { label: string; page: number } }) {
  const young = sheet.grade <= 3;
  const extra: Extra = options.extra === 'kod' && !sheet.mystery ? 'lapp' : options.extra;
  const stages = (['ova', 'prova'] as const).map((st) => ({ st, blocks: sheet.blocks.filter((b) => b.stage === st) })).filter((x) => x.blocks.length);
  const ref = useFitToPage();
  return (
    <article ref={ref} className={`st-sheet ${young ? 'st-young' : 'st-older'}`} data-ink={options.color ? 'color' : 'bw'} style={themeStyle(sheet.theme)} lang="sv">
      <header className="st-head">
        <div className="st-head-text">
          <div className="st-kicker">{mark && <span className="st-kicker-mark">{mark.label}</span>}<span>Matematik</span><span>Åk {sheet.grade}</span><Stars level={sheet.level} /></div>
          <h1 className="st-title">{sheet.title}</h1>
          <div className="st-goal"><span className="st-goal-box" aria-hidden="true" />{sheet.goal}</div>
        </div>
        <ThemeArt theme={sheet.theme} className="st-head-art" />
      </header>
      <div className="st-name">
        <span>Namn</span><span className="st-line st-grow" /><span>Datum</span><span className="st-line" style={{ width: '26mm' }} />
        <span className="st-rate">
          <span className="st-rate-q">Hur gick det?</span>
          <span className="st-rate-faces" aria-label="Lätt, okej eller svårt"><Face mood="glad" size={7} /><Face mood="okej" size={7} /><Face mood="svar" size={7} /></span>
        </span>
      </div>

      <section className="st-intro">
        <div className="st-howto">
          <h2>Så här gör du</h2>
          <div className="st-howto-body">
            {sheet.howto.visual && <div className="st-howto-visual"><VisualView v={sheet.howto.visual} young={young} /></div>}
            <div className="st-howto-text">
              <p className="st-howto-ex"><Rich text={sheet.howto.example} /></p>
              <ol>{sheet.howto.steps.map((s, i) => <li key={i}><Rich text={s} /></li>)}</ol>
            </div>
          </div>
        </div>
        <aside className="st-hint">
          <p className="st-bubble"><Rich text={sheet.hint} /></p>
          {young ? <Kotten mood="hej" attribute={false} className="st-kotten" title="Kotten" /> : <Bulb size={13} />}
        </aside>
      </section>

      <section className="st-tasks">
        {stages.map(({ st, blocks }) => (
          <div key={st} className={`st-stage st-stage-${st}`}>
            {blocks.map((b, i) => (
              <div key={i} className={`st-block st-block-${b.kind}`}>
                <h3>{i === 0 && <span className="st-stage-tag">{STAGE_NAME[st]}</span>}{b.title}</h3>
                <BlockView block={b} young={young} />
              </div>
            ))}
          </div>
        ))}
      </section>

      <section className="st-who">
        <h3><span className="st-stage-tag">Vem har rätt?</span><span className="st-who-ask">{sheet.misconception.ask}</span></h3>
        <div className="st-who-body">
          {sheet.misconception.visual && <div className="st-who-visual"><VisualView v={sheet.misconception.visual} young={young} k={0.78} /></div>}
          {sheet.misconception.claims.map((c) => (
            <div key={c.who} className="st-claim"><span className="st-claim-who">{c.who}</span><p className="st-claim-says"><Rich text={c.says} /></p></div>
          ))}
        </div>
        <div className="st-explain"><span>Jag tycker att</span><span className="st-line" style={{ width: '24mm' }} /><span>har rätt, för att</span><span className="st-line st-grow" /></div>
      </section>

      <section className={options.app ? 'st-pair st-pair-qr' : 'st-pair'}>
        <div className="st-recall">
          <h3><span className="st-stage-tag st-tag-soft">Minns du?</span><span className="st-from">{sheet.recall.from}</span></h3>
          {sheet.recall.items.map((it, i) => <p key={i}><span className="st-dash">{String.fromCharCode(97 + i)}</span><span><Rich text={it.q} box={11} />{!it.q.includes('□') && <> <AnswerLine w={16} /></>}</span></p>)}
        </div>
        <div className="st-challenge">
          <h3><StarIcon filled size={5} /> Utmaningen <span className="st-from">för dig som vill</span></h3>
          <p><Rich text={sheet.challenge.text} /></p>
          <div className="st-word-answer">{sheet.challenge.open ? <AnswerLine w={options.app ? 40 : 62} /> : <>Svar: <AnswerLine w={34} /></>}</div>
        </div>
        {options.app && (
          <div className="st-qr">
            <QRCodeSVG value={options.app.url} size={128} level="M" marginSize={0} className="st-qr-code" />
            <span className="st-qr-text"><b>Fortsätt i appen</b><span>{options.app.title}</span></span>
          </div>
        )}
      </section>

      {extra === 'kod' && sheet.mystery && (
        <section className="st-code">
          <h3><span className="st-stage-tag">Hemlig kod</span><span className="st-from">Leta upp ditt svar på uppgiften. Skriv bokstaven i rutan med samma nummer.</span></h3>
          <div className="st-code-body">
            <div className="st-code-word" style={{ width: `${Math.min(100, sheet.mystery.numbers.length * 11.9 - 1.4)}mm` }}>
              {sheet.mystery.numbers.map((n) => <span key={n} className="st-code-slot"><span className="st-code-n">{n}</span><span className="st-code-box" /></span>)}
            </div>
            <div className="st-code-key">
              {sheet.mystery.key.map((k) => <span key={k.answer} className="st-key"><span className="st-key-a"><Rich text={k.answer} /></span><span className="st-key-l">{k.letter}</span></span>)}
            </div>
          </div>
        </section>
      )}

      <p className="st-brand">skolappar.org/bladverket</p>
      {mark && <p className="st-pageno">{mark.page}</p>}

      {extra === 'lapp' && (
        <section className="st-exit">
          <div className="st-cut"><Scissors /><span>Klipp här</span></div>
          <div className="st-exit-body">
            <div className="st-exit-head"><b>Exit-lapp</b><span>Lämna till din lärare</span><span className="st-exit-name">Namn <span className="st-line" style={{ width: '34mm' }} /></span></div>
            <div className="st-exit-qs">
              {sheet.exit.map((e, i) => <p key={i}><span className="st-dash">{i + 1}</span><span><Rich text={e.q} box={14} />{!e.q.includes('□') && <> <AnswerLine w={18} /></>}</span></p>)}
            </div>
          </div>
        </section>
      )}
    </article>
  );
}

// ---------- the answer key ----------

export function AnswerKey({ sheet, options, gradeLabel }: { sheet: Sheet; options: SheetOptions; gradeLabel: string }) {
  const young = sheet.grade <= 3;
  const extra: Extra = options.extra === 'kod' && !sheet.mystery ? 'lapp' : options.extra;
  const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => <div className="st-key-row"><span className="st-key-label">{label}</span><span>{children}</span></div>;
  return (
    <article className="st-sheet st-facit st-older" data-ink={options.color ? 'color' : 'bw'} style={themeStyle(sheet.theme)} lang="sv">
      <header className="st-facit-head">
        <div>
          <div className="st-kicker"><span>Facit</span><span>Åk {sheet.grade}</span><Stars level={sheet.level} /><span>{themeById(sheet.theme).name}</span></div>
          <h1 className="st-title">{sheet.title}</h1>
          <p className="st-goal-plain">{sheet.goal}</p>
        </div>
        <ThemeArt theme={sheet.theme} className="st-facit-art" />
      </header>

      <div className="st-facit-cols">
        <section>
          {sheet.blocks.map((b, i) => (
            <div key={i} className="st-facit-block">
              <h3><span className="st-stage-tag">{STAGE_NAME[b.stage || 'ova']}</span>{b.title}</h3>
              {b.kind === 'clocks' && b.items.some((x) => x.mode === 'draw') ? (
                <div className="st-facit-figs">{b.items.map((it) => <span key={it.n}><Num n={it.n} /><ClockFace h={it.h} m={it.m} size={16} numbers={false} /><small>{it.answer} ({it.note})</small></span>)}</div>
              ) : b.kind === 'fractions' && b.items.some((x) => x.mode === 'shade') ? (
                <div className="st-facit-figs">{b.items.map((it) => <span key={it.n}><Num n={it.n} /><FractionShape shape={it.shape} parts={it.parts} shaded={it.shaded} size={13} /><small><Rich text={it.answer} /></small></span>)}</div>
              ) : b.kind === 'hundreds' && b.items.some((x) => x.mode === 'shade') ? (
                <div className="st-facit-figs">{b.items.map((it) => <span key={it.n}><Num n={it.n} /><HundredGrid shaded={it.shaded} size={14} /><small>{it.answer}</small></span>)}</div>
              ) : b.kind === 'drawchart' ? (
                <div className="st-facit-figs"><span><Num n={b.items[0]?.n} /><BarChart chart={b.chart} width={60} height={36} /></span></div>
              ) : (
                <ol className="st-facit-list">
                  {(b.items as Item[]).map((it) => (
                    <li key={it.n}><Num n={it.n} /><span><b><Rich text={it.answer} /></b>{it.note && <span className="st-note"> · <Rich text={it.note} /></span>}</span></li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
        <section>
          <div className="st-facit-block st-facit-who">
            <h3><span className="st-stage-tag">Vem har rätt?</span></h3>
            <Row label="Svar"><b><Rich text={sheet.misconception.answer} /></b></Row>
            <p className="st-typical"><b>Typiskt fel.</b> <Rich text={sheet.misconception.wrong} /></p>
          </div>
          <div className="st-facit-block">
            <h3><span className="st-stage-tag st-tag-soft">Minns du?</span>{sheet.recall.from}</h3>
            {sheet.recall.items.map((it, i) => <Row key={i} label={String.fromCharCode(97 + i)}><b><Rich text={it.answer} /></b></Row>)}
          </div>
          <div className="st-facit-block">
            <h3><StarIcon filled size={4.5} /> Utmaningen</h3>
            <p><b><Rich text={sheet.challenge.answer} /></b></p>
          </div>
          {extra === 'kod' && sheet.mystery && (
            <div className="st-facit-block">
              <h3><span className="st-stage-tag">Hemlig kod</span></h3>
              <p className="st-facit-word">{[...sheet.mystery.word].map((l, i) => <span key={i}>{l}</span>)}</p>
              <p className="st-small">Uppgift {sheet.mystery.numbers[0]}–{sheet.mystery.numbers[sheet.mystery.numbers.length - 1]}. Blir ordet fel visar bokstaven vilken uppgift som behöver en titt till.</p>
            </div>
          )}
          {extra === 'lapp' && (
            <div className="st-facit-block">
              <h3><span className="st-stage-tag">Exit-lapp</span></h3>
              {sheet.exit.map((e, i) => <Row key={i} label={i + 1}><Rich text={e.q} /> <b><Rich text={e.answer} /></b></Row>)}
            </div>
          )}
          <div className="st-facit-block st-teacher">
            <h3>Till läraren</h3>
            <p><Rich text={sheet.talk} /></p>
          </div>
        </section>
      </div>

      <footer className="st-facit-foot">
        {sheet.lgr.map((p) => (
          <p key={p.id}><b>{p.curriculum}, {CURRICULUM.subject.toLocaleLowerCase('sv')} {gradeLabel}, centralt innehåll:</b> {p.text}</p>
        ))}
        <p className="st-small">
          Alla tal och svar är gjorda av kod, inte av en AI. {sheet.blocks.some((b) => b.kind === 'rulers' || b.kind === 'draw') ? 'Skriv ut i 100 % – då är linjalens centimeter en riktig centimeter. ' : ''}
          Samma blad igen: {options.address}
        </p>
      </footer>
    </article>
  );
}
