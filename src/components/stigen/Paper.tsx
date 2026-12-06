// A sheet of Stigen on A4 pages. The server sends the sheet as parts that must stay together (HTML it has
// built and made safe, server/stigen-render.mjs); here they are measured at true size and laid out on as
// many pages as they need, never more than the sheet says it has without saying so (data-over, which the
// sweep in scripts/stigen-sweep.mjs fails on). The page itself – header, name line, lines to write on, the
// print rules – is Bladverket's; a :::generator block is drawn by Bladverket's own task blocks.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { makeSheet } from '@/lib/bladverket';
import type { Block, Item, Sheet as MadeSheet } from '@/lib/bladverket/types';
import { cleanSeed } from '@/lib/bladverket/rng';
import { BlockView } from '@/components/bladverket/Sheet';
import { BarChart, ClockFace, Face, FractionShape, HundredGrid, Rich } from '@/components/bladverket/pieces';
import { cn } from '@/lib/utils';
import { typeIcon } from './icons';
import type { GeneratorPart, Part, SheetModel } from './types';
import './stigen.css';

export { typeIcon };

// ---------- a page on screen: true size, scaled to the width it is given ----------

/** One A4 page (210 × 297 mm) scaled down to its column; on paper it is the page itself. */
export function PageFrame({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setScale(el.clientWidth / 793.7 || 0.5);   // 210 mm at 96 dpi
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={cn('st-paper-wrap w-full', className)} style={{ height: `${1122.5 * scale}px` }}>
      <div className="st-scale" style={{ transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}

// ---------- laying parts out on pages ----------

/** Something that stays together on a page. `tight` puts it right under the one before (rows of a list), `follow` a little closer (the next task of a block), `keep` on the page of the one after it (a table the tasks ask about). */
export interface Unit { key: string; block: string; html?: string; node?: ReactNode; grow?: boolean; tight?: boolean; follow?: boolean; keep?: boolean; growBy?: number }

interface Layout { fit: number; pages: number[][]; grown: Record<number, number>; over: boolean; tall: boolean; grids: number[] }
const FITS = [0, 1, 2, 3];
const MAX_GROW_MM = 30;   // lines and frames may get this much more room; `growBy` is the share of its own height a part may grow

/**
 * Bladverket sets a block's tasks in as many columns as its template says, which is right on Bladverket's own
 * sheet. Here the type can be larger and the tasks wider (a division with a remainder has two boxes), so a grid
 * that sticks out of the paper gets fewer columns. Returns the columns of every grid, in document order.
 */
function fitGrids(root: HTMLElement): number[] {
  return [...root.querySelectorAll<HTMLElement>('.st-grid')].map((g) => {
    const asked = Number(g.dataset.cols || /repeat\((\d+)/.exec(g.style.gridTemplateColumns)?.[1] || 0);
    if (!asked) return 0;
    g.dataset.cols = String(asked);
    let n = asked;
    const set = () => { g.style.gridTemplateColumns = `repeat(${n}, 1fr)`; };
    const over = () => { const edge = g.getBoundingClientRect().right + 0.5; return [...g.children].some((c) => c.getBoundingClientRect().right > edge); };
    set();
    while (n > 1 && over()) { n -= 1; set(); }
    return n;
  });
}

// the hidden copy must not own the ids a figure's parts point at (url(#…)): the copy on the page does
const withoutIds = (html: string) => html.replace(/ id="/g, ' data-id="');

function UnitView({ unit, minHeight, measuring, first }: { unit: Unit; minHeight?: number; measuring?: boolean; first?: boolean }) {
  const style: CSSProperties | undefined = minHeight ? { minHeight } : undefined;
  const common = { className: 'sg-part', 'data-block': unit.block, 'data-grow': unit.grow ? '' : undefined, 'data-tight': unit.tight && !first ? '' : undefined, 'data-follow': unit.follow && !first ? '' : undefined, style };
  return unit.html != null ? <div {...common} dangerouslySetInnerHTML={{ __html: measuring ? withoutIds(unit.html) : unit.html }} /> : <div {...common}>{unit.node}</div>;
}

/**
 * Pages of one paper. `head(page)` and `foot(page, total)` are drawn on every page; `max` is how many pages
 * the content may take (more is shown, and flagged). The units are measured in a hidden copy at true size:
 * layout sizes do not depend on the preview's scaling, so the print gets the same pages.
 */
export function Paged({ units, max, sheetClass, attrs, head, foot, onPages, label, id }: {
  units: Unit[]; max?: number; sheetClass?: string; attrs?: Record<string, string>;
  head: (page: number) => ReactNode; foot: (page: number, total: number) => ReactNode;
  onPages?: (pages: number) => void; label: string; id?: string;
}) {
  const measure = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [fonts, setFonts] = useState(0);
  const signature = `${units.map((u) => u.key).join('|')}#${max ?? ''}`;

  // the pages are made when the fonts are there (measured in a fallback font they would be made twice, and anything
  // counting pages in between would count wrong), and again if a font arrives later
  useEffect(() => {
    let live = true;
    const done = () => { if (live) setFonts((n) => n + 1); };
    const set = document.fonts;
    if (!set?.ready) { done(); return () => { live = false; }; }
    set.ready.then(done, done);
    set.addEventListener?.('loadingdone', done);
    return () => { live = false; set.removeEventListener?.('loadingdone', done); };
  }, []);

  useLayoutEffect(() => {
    const root = measure.current;
    if (!fonts || !root || !root.offsetWidth) return;   // fonts on their way, or not laid out (print, a hidden tab): keep what we have
    const sheets = root.querySelectorAll<HTMLElement>(':scope > .st-sheet');
    const [first, next, flow] = [sheets[0], sheets[1], sheets[2]];
    const parts = () => [...flow.querySelectorAll<HTMLElement>(':scope > .sg-body > .sg-part')];
    const mm = first.offsetHeight / 297;
    let best: Layout | null = null;
    let natural: Layout | null = null;
    for (const fit of FITS) {
      for (const s of sheets) s.dataset.fit = String(fit);
      const grids = fitGrids(flow);
      const cap = [first, next].map((s) => s.querySelector<HTMLElement>(':scope > .sg-body')!.clientHeight);
      const els = parts();
      const top = els.map((e) => e.offsetTop);
      const height = els.map((e) => e.offsetHeight);
      const pages: number[][] = [];
      let cur: number[] = [];
      let over = false;
      const used = (list: number[]) => (list.length ? top[list[list.length - 1]] + height[list[list.length - 1]] - top[list[0]] : 0);
      for (let i = 0; i < els.length; i++) {
        const room = cap[pages.length ? 1 : 0];
        if (cur.length && top[i] + height[i] - top[cur[0]] > room + 0.5) {
          // what must stay with this part goes to the new page with it (never the whole page)
          const carry: number[] = [];
          while (cur.length > 1 && units[cur[cur.length - 1]]?.keep) carry.unshift(cur.pop()!);
          if (carry.length && top[i] + height[i] - top[carry[0]] > cap[1] + 0.5) cur.push(...carry.splice(0));   // together they would not fit either
          pages.push(cur); cur = carry;
        }
        cur.push(i);
        if (cur.length === 1 && height[i] > cap[pages.length ? 1 : 0] + 0.5) over = true;   // one part taller than a page
      }
      if (cur.length || !pages.length) pages.push(cur);
      // room left on a page goes to what is written or drawn in (lines, frames, generated tasks), within reason
      const grown: Record<number, number> = {};
      pages.forEach((list, p) => {
        const growers = list.filter((i) => units[i]?.grow);
        const spare = cap[p ? 1 : 0] - used(list);
        if (!growers.length || spare < 2 * mm) return;
        const each = Math.min((spare - mm) / growers.length, MAX_GROW_MM * mm);
        for (const i of growers) grown[i] = Math.floor(height[i] + Math.min(each, height[i] * (units[i].growBy ?? 1)));
      });
      best = { fit, pages, grown, grids, tall: over, over: over || (max != null && pages.length > max) };
      if (!natural || pages.length < natural.pages.length) natural = best;
      if (!best.over) break;
      if (max == null && fit === 0) break;      // no limit: natural size, as many pages as it takes
    }
    // smaller type did not bring it down to its pages: the fewest pages it can take, in the largest type that gives them
    if (best?.over) best = natural;
    for (const s of sheets) s.dataset.fit = String(best?.fit ?? 0);
    fitGrids(flow);
    if (best) setLayout((old) => (JSON.stringify(old) === JSON.stringify(best) ? old : best));
  // the units' content is in the signature; the measuring runs again when the fonts have arrived
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, fonts]);

  // the pages get the columns that were measured (React leaves a style alone that it did not change itself)
  const shown = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!layout) return;
    shown.current?.querySelectorAll<HTMLElement>('.st-grid').forEach((g, i) => { if (layout.grids[i]) g.style.gridTemplateColumns = `repeat(${layout.grids[i]}, 1fr)`; });
  });

  const total = layout?.pages.length || 0;
  useEffect(() => { if (total) onPages?.(total); }, [total]); // eslint-disable-line react-hooks/exhaustive-deps

  const sheetProps = { className: cn('st-sheet sg-sheet', sheetClass), lang: 'sv', ...attrs };
  return (
    <div className="sg-paper" id={id} data-pages={total || undefined} data-max={max} data-fit={layout?.fit} data-over={layout?.over ? '1' : undefined} data-tall={layout?.tall ? '1' : undefined}>
      <div className="sg-measure" ref={measure} aria-hidden="true">
        <article {...sheetProps}>{head(0)}<div className="sg-body" />{foot(0, 1)}</article>
        <article {...sheetProps}>{head(1)}<div className="sg-body" />{foot(1, 2)}</article>
        <article {...sheetProps} className={cn(sheetProps.className, 'sg-flow')}><div className="sg-body">{units.map((u) => <UnitView key={u.key} unit={u} measuring />)}</div></article>
      </div>
      <div className="sg-pages" ref={shown}>
        {layout?.pages.map((list, p) => (
          <PageFrame key={p}>
            <article {...sheetProps} data-fit={layout.fit} data-page={p + 1} aria-label={`${label}, sida ${p + 1} av ${total}`}>
              {head(p)}
              <div className="sg-body">{list.map((i, at) => units[i] && <UnitView key={units[i].key} unit={units[i]} minHeight={layout.grown[i]} first={at === 0} />)}</div>
              {foot(p, total)}
            </article>
          </PageFrame>
        ))}
      </div>
    </div>
  );
}

// ---------- Bladverket's generated tasks ----------

/** The seed of a sheet's generated tasks: the one in the address, or one that is the same every time for this version of the sheet. */
export function seedFor(sheet: { id: string; version: number }, fromAddress?: string | null): string {
  return cleanSeed(fromAddress) || cleanSeed(`${sheet.id}v${sheet.version}`);
}

const letter = (i: number) => (i < 26 ? String.fromCharCode(97 + i) : `${String.fromCharCode(97 + Math.floor(i / 26) - 1)}${String.fromCharCode(97 + (i % 26))}`);

interface Generated { part: GeneratorPart; blocks: Block[]; made: MadeSheet | null }

/**
 * The task blocks of each :::generator on a sheet. A sheet with tasks of its own gets the practice blocks
 * (Öva); a sheet without gets the template's Pröva blocks too. Their tasks are lettered (a, b, c …) so they
 * never share a number with the sheet's own tasks.
 */
function generate(sheet: SheetModel, seed: string): Generated[] {
  const ownTasks = sheet.parts.some((p) => p.block === 'uppgifter');
  let n = 0;
  return sheet.parts.filter((p): p is GeneratorPart => p.kind === 'generator').map((part) => {
    if (!part.template) return { part, blocks: [], made: null };
    const made = makeSheet({ template: part.template, grade: part.ak || Number(sheet.ak) || 1, level: part.niva, theme: 'enkel', seed: `${seed}${part.n > 1 ? part.n : ''}` });
    const shown = made.blocks.filter((b) => !ownTasks || b.stage !== 'prova');
    const blocks = (shown.length ? shown : made.blocks.slice(0, 1)).map((b) => ({
      ...b, items: (b.items as Item[]).map((it) => ({ ...it, n: letter(n++) as unknown as number })),
    }) as Block);
    return { part, blocks, made };
  });
}

const STAGE = { ova: 'Öva', prova: 'Pröva' } as const;

function GeneratorKey({ g }: { g: Generated }) {
  if (!g.made) return <p className="sg-gen-missing">Uppgifterna i blocket ”{g.part.mall}” kan inte skapas: mallen finns inte i Bladverket.</p>;
  return (
    <>
      {g.blocks.map((b, i) => (
        <section key={i} className="sg-key sg-gen-key">
          <h3><span className="st-stage-tag">{STAGE[b.stage || 'ova']}</span>{b.title}</h3>
          {b.kind === 'clocks' && b.items.some((x) => x.mode === 'draw') ? (
            <div className="st-facit-figs">{b.items.map((it) => <span key={String(it.n)}><span className="sg-letter">{it.n}</span><ClockFace h={it.h} m={it.m} size={16} numbers={false} /><small>{it.answer}{it.note ? ` (${it.note})` : ''}</small></span>)}</div>
          ) : b.kind === 'fractions' && b.items.some((x) => x.mode === 'shade') ? (
            <div className="st-facit-figs">{b.items.map((it) => <span key={String(it.n)}><span className="sg-letter">{it.n}</span><FractionShape shape={it.shape} parts={it.parts} shaded={it.shaded} size={13} /><small><Rich text={it.answer} /></small></span>)}</div>
          ) : b.kind === 'hundreds' && b.items.some((x) => x.mode === 'shade') ? (
            <div className="st-facit-figs">{b.items.map((it) => <span key={String(it.n)}><span className="sg-letter">{it.n}</span><HundredGrid shaded={it.shaded} size={14} /><small>{it.answer}</small></span>)}</div>
          ) : b.kind === 'drawchart' ? (
            <div className="st-facit-figs"><span><span className="sg-letter">{b.items[0]?.n}</span><BarChart chart={b.chart} width={60} height={36} /></span></div>
          ) : (
            <ol>
              {(b.items as Item[]).map((it) => (
                <li key={String(it.n)}><span className="sg-letter">{it.n}</span><span><b><Rich text={it.answer} /></b>{it.note && <span className="st-note"> · <Rich text={it.note} /></span>}</span></li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </>
  );
}

// ---------- one sheet: the pupil's pages and the answer pages ----------

export interface PaperOptions {
  /** colour instead of black and white */
  color?: boolean;
  /** the seed in the address (for generated tasks) */
  seed?: string | null;
  /** in a booklet: the number of the first page, and how to write the address in the footer */
  firstPage?: number;
  bookletPages?: number;
}

const address = (sheet: SheetModel, seed: string) => `skolappar.org/stigen/blad/${sheet.id}${sheet.generators ? `?s=${seed}` : ''}`;

function Foot({ sheet, page, total, opts, seed, kind }: { sheet: SheetModel; page: number; total: number; opts: PaperOptions; seed: string; kind: 'blad' | 'facit' }) {
  const inBooklet = opts.firstPage != null;
  return (
    <footer className="sg-foot">
      <span>
        {sheet.id} · version {sheet.version}{sheet.andrat ? ` · ändrat ${sheet.andrat}` : ''}
        {sheet.draft && <> · <span className="sg-foot-draft">{sheet.draft}</span></>}
      </span>
      <span>
        {kind === 'facit' ? 'Facit · ' : ''}
        {inBooklet ? `Sida ${opts.firstPage! + page}${opts.bookletPages ? ` av ${opts.bookletPages}` : ''}` : `Sida ${page + 1} av ${total}`} · {address(sheet, seed)}
      </span>
    </footer>
  );
}

function useGenerated(sheet: SheetModel, opts: PaperOptions) {
  const seed = seedFor(sheet, opts.seed);
  const generated = useMemo(() => generate(sheet, seed), [sheet, seed]);
  return { seed, generated };
}

const attrsOf = (sheet: SheetModel, opts: PaperOptions) => ({ 'data-band': sheet.band, 'data-ink': opts.color ? 'color' : 'bw', 'data-sheet': sheet.id });

/** The pupil's pages of a sheet. */
export function SheetPages({ sheet, opts = {}, onPages }: { sheet: SheetModel; opts?: PaperOptions; onPages?: (pages: number) => void }) {
  const { seed, generated } = useGenerated(sheet, opts);
  const units = useMemo(() => {
    const out: Unit[] = [];
    sheet.parts.forEach((p: Part, i) => {
      if (p.kind === 'html') { out.push({ key: `${sheet.id}:${i}:${p.html.length}`, block: p.block, html: p.html, grow: p.grow, follow: p.follow, keep: p.keep }); return; }
      const g = generated.find((x) => x.part.n === p.n);
      if (!g || !g.made) { out.push({ key: `${sheet.id}:${i}:none`, block: 'generator', node: <p className="sg-gen-missing">Uppgifterna i blocket ”{p.mall}” kan inte skapas: mallen finns inte i Bladverket.</p> }); return; }
      g.blocks.forEach((b, j) => out.push({
        key: `${sheet.id}:${i}:${j}:${seed}`, block: 'generator', grow: true, growBy: 0.3,
        node: (
          <div className={`sg-gen st-block st-block-${b.kind}`}>
            <h3>{(j === 0 || b.stage !== g.blocks[j - 1].stage) && <span className="st-stage-tag">{STAGE[b.stage || 'ova']}</span>}{(j === 0 && p.title) || b.title}</h3>
            <BlockView block={b} young={sheet.young} />
          </div>
        ),
      }));
    });
    return out;
  }, [sheet, generated, seed]);
  const Icon = typeIcon(sheet.typ);
  const head = (page: number) => (page === 0 ? (
    <>
      <header className="st-head">
        <div className="st-head-text">
          <div className="st-kicker"><span>{sheet.subject.namn}</span><span>{sheet.ak_namn}</span><span>{sheet.typ_namn}</span></div>
          <h1 className={cn('st-title', sheet.titel.length > 30 && 'sg-title-long')}>{sheet.titel}</h1>
          <div className="sg-goals">{sheet.mal.map((g) => <div key={g.id} className="st-goal"><span className="st-goal-box" aria-hidden="true" /><span>{g.text}</span></div>)}</div>
        </div>
        <div className="sg-head-side">
          <span className="sg-type-icon"><Icon aria-hidden="true" strokeWidth={2.2} /></span>
          <span>Blad <b>{sheet.number.index}</b> av {sheet.number.of}</span>
        </div>
      </header>
      <div className="st-name">
        <span>Namn</span><span className="st-line st-grow" /><span>Datum</span><span className="st-line" style={{ width: '26mm' }} />
        <span className="st-rate">
          <span className="st-rate-q">Hur gick det?</span>
          <span className="st-rate-faces" aria-label="Lätt, okej eller svårt"><Face mood="glad" size={7} /><Face mood="okej" size={7} /><Face mood="svar" size={7} /></span>
        </span>
      </div>
    </>
  ) : (
    <div className="sg-next-head"><b>{sheet.subject.namn} · {sheet.ak_namn}</b><span>{sheet.titel}, fortsättning</span><span className="st-grow" /><span>Namn</span><span className="st-line" style={{ width: '50mm' }} /></div>
  ));
  return (
    <Paged units={units} max={sheet.sidor} attrs={attrsOf(sheet, opts)} sheetClass={sheet.young ? 'st-young' : 'st-older'} label={`${sheet.titel}, elevens blad`} id={`blad-${sheet.id}`}
      head={head} foot={(page, total) => <Foot sheet={sheet} page={page} total={total} opts={opts} seed={seed} kind="blad" />} onPages={onPages} />
  );
}

/** The answer pages of a sheet: every answer, what a wrong answer shows, the teacher's notes, the curriculum line and the sources. */
export function KeyPages({ sheet, opts = {}, onPages }: { sheet: SheetModel; opts?: PaperOptions; onPages?: (pages: number) => void }) {
  const { seed, generated } = useGenerated(sheet, opts);
  const units = useMemo(() => {
    const out: Unit[] = [];
    sheet.facit.forEach((p: Part, i) => {
      if (p.kind === 'html') { out.push({ key: `${sheet.id}:k${i}:${p.html.length}`, block: p.block, html: p.html }); return; }
      const g = generated.find((x) => x.part.n === p.n);
      if (g) out.push({ key: `${sheet.id}:k${i}:${seed}`, block: 'generator', node: <GeneratorKey g={g} /> });
    });
    out.push({
      key: `${sheet.id}:source`, block: 'kalla',
      node: (
        <div className="sg-source">
          {sheet.laroplan.map((l) => (
            <div key={l.id}>
              <p><b>{l.label}</b> ({l.regulation}, version {l.version}):</p>
              <blockquote>{l.text}</blockquote>
            </div>
          ))}
          {sheet.kallor.length > 0 && <div><p><b>Källor</b></p><ul>{sheet.kallor.map((k) => <li key={k}>{k}</li>)}</ul></div>}
          {sheet.faktakoll && <p><b>Faktakoll:</b> {sheet.faktakoll}</p>}
          {sheet.generators > 0 && <p>Uppgifterna med bokstäver (a, b, c …) och deras svar är gjorda av kod, inte av en AI. Samma uppgifter igen: {address(sheet, seed)}</p>}
        </div>
      ),
    });
    return out;
  }, [sheet, generated, seed]);
  const head = (page: number) => (page === 0 ? (
    <header className="st-facit-head">
      <div>
        <div className="st-kicker"><span>Facit och lärarstöd</span><span>{sheet.subject.namn}</span><span>{sheet.ak_namn}</span><span>{sheet.typ_namn}</span></div>
        <h1 className="st-title">{sheet.titel}</h1>
        {sheet.mal.map((g) => <p key={g.id} className="st-goal-plain">{g.text}</p>)}
      </div>
      <div className="sg-head-side"><span>Blad <b>{sheet.number.index}</b> av {sheet.number.of}</span><span>{sheet.unit.id}</span></div>
    </header>
  ) : (
    <div className="sg-next-head"><b>Facit · {sheet.subject.namn} · {sheet.ak_namn}</b><span>{sheet.titel}, fortsättning</span></div>
  ));
  return (
    <Paged units={units} attrs={attrsOf(sheet, opts)} sheetClass="sg-facit st-older" label={`${sheet.titel}, facit`} id={`facit-${sheet.id}`}
      head={head} foot={(page, total) => <Foot sheet={sheet} page={page} total={total} opts={opts} seed={seed} kind="facit" />} onPages={onPages} />
  );
}
