// A booklet's own pages on A4: the cover with the goals, the diagnosis, "Det här har jag lärt mig", the
// teacher's page and the answer key of the whole booklet. The worksheets between them are WorkSheet (Sheet.tsx).
import { Fragment, type ReactNode } from 'react';
import { Kotten } from '@/components/Kotten';
import { CURRICULUM, sheetTemplate } from '@/lib/bladverket';
import { bookletPages, KEY_PER_PAGE, ROLE_NAME, type Booklet, type BookletSheet, type DiagnosisGroup } from '@/lib/bladverket/booklets';
import type { Block, GridItem, Item } from '@/lib/bladverket/types';
import { AnswerLine, BlockView, Num, Stars, themeStyle } from './Sheet';
import { Face, Rich, StarIcon } from './pieces';
import { ThemeArt } from './ThemeArt';
import './sheet.css';

export interface BookletOptions { color: boolean; address?: string }

const areaTitle = (b: Booklet) => sheetTemplate(b.area)?.title || b.title;

function Page({ b, options, className, page, children }: { b: Booklet; options: BookletOptions; className: string; page?: number; children: ReactNode }) {
  return (
    <article className={`st-sheet bk-page ${className} ${b.grade <= 3 ? 'st-young' : 'st-older'}`} data-ink={options.color ? 'color' : 'bw'} style={themeStyle(b.theme)} lang="sv">
      {children}
      <p className="st-brand">skolappar.org/bladverket</p>
      {page != null && page > 1 && <p className="st-pageno">{page}</p>}
    </article>
  );
}

const Check = () => <span className="st-goal-box" aria-hidden="true" />;

// ---------- the cover ----------

export function BookletCover({ booklet: b, options }: { booklet: Booklet; options: BookletOptions }) {
  const young = b.grade <= 3;
  return (
    <Page b={b} options={options} className="bk-cover" page={1}>
      <header className="bk-cover-head">
        <div className="st-kicker"><span>Matematik</span><span>Åk {b.grade}</span><span>Mitt häfte</span></div>
        <ThemeArt theme={b.theme} className="bk-cover-art" />
        <h1 className="bk-cover-title">{b.title}</h1>
        <p className="bk-cover-about">{b.about}</p>
      </header>
      <div className="bk-name">
        <span>Namn</span><span className="st-line st-grow" /><span>Klass</span><span className="st-line" style={{ width: '30mm' }} />
      </div>

      <section className="bk-box bk-goals">
        <h2><span className="st-stage-tag">Det här ska jag kunna</span><span className="bk-box-note">Kryssa i rutan när du kan.</span></h2>
        <ol>
          {b.goals.map((g) => (
            <li key={g.sheetNo}><Check /><span className="bk-goal-text">{g.text}</span><span className="bk-goal-sheet">Blad {g.sheetNo}</span></li>
          ))}
        </ol>
      </section>

      <section className="bk-box bk-how">
        <div className="bk-how-steps">
          <h2><span className="st-stage-tag st-tag-soft">Så här jobbar du</span></h2>
          <ol>
            <li><span className="st-num">1</span><span>Gör bladen i ordning. Börja varje blad med rutan <b>Så här gör du</b>.</span></li>
            <li><span className="st-num">2</span><span>Gör <b>diagnosen</b> när bladen är klara. Den visar vad du kan.</span></li>
            <li><span className="st-num">3</span><span>Diagnosen visar vägen: <b>repetition</b> eller <b>utmaning</b>.</span></li>
            <li><span className="st-num">4</span><span>Sist: titta tillbaka på målen. Vad har du lärt dig?</span></li>
          </ol>
        </div>
        {young && <Kotten mood="hej" attribute={false} className="bk-kotten" title="Kotten" />}
      </section>
    </Page>
  );
}

// ---------- the diagnosis ----------

/** How many tasks of a group go on one row of its half of the page. */
function columnsFor(block: Block, young: boolean): number {
  if (block.kind === 'compare') return 2;
  if (block.kind !== 'grid') return 1;
  const longest = Math.max(...block.items.map((it) => (it as GridItem).prompt.replace(/\{(\d+)\/(\d+)\}/g, '$1').length));
  return longest <= (young ? 9 : 10) ? 2 : 1;
}

const withCols = (g: DiagnosisGroup, young: boolean): Block => (g.block.kind === 'grid' || g.block.kind === 'compare' ? { ...g.block, cols: columnsFor(g.block, young) } : g.block);

export function BookletDiagnosis({ booklet: b, options }: { booklet: Booklet; options: BookletOptions }) {
  const young = b.grade <= 3;
  const pages = bookletPages(b);
  const { groups, total, pass } = b.diagnosis;
  return (
    <Page b={b} options={options} className="bk-diag" page={pages.diagnosis}>
      <header className="st-head">
        <div className="st-head-text">
          <div className="st-kicker"><span className="st-kicker-mark">Diagnos</span><span>Matematik</span><span>Åk {b.grade}</span></div>
          <h1 className="st-title">{areaTitle(b)} – vad kan jag nu?</h1>
          <div className="st-goal">Arbeta själv. Visa vad du kan!</div>
        </div>
        <ThemeArt theme={b.theme} className="st-head-art" />
      </header>
      <div className="st-name">
        <span>Namn</span><span className="st-line st-grow" /><span>Datum</span><span className="st-line" style={{ width: '26mm' }} />
      </div>

      <section className={`bk-diag-grid bk-diag-${groups.length}`}>
        {groups.map((g, i) => (
          <div key={i} className={`bk-diag-item st-block st-block-${g.block.kind}`}>
            <h3><span className="st-stage-tag st-tag-soft">Mål {i + 1}</span><span className="bk-diag-goal">{g.goal}</span></h3>
            <BlockView block={withCols(g, young)} young={young} small />
            {/* squared paper for the working-out, when the cell has room left */}
            {(g.block.kind === 'grid' || g.block.kind === 'words') && <div className="bk-diag-work" aria-hidden="true"><span /></div>}
          </div>
        ))}
      </section>

      <section className="bk-box bk-next">
        <h2><span className="st-stage-tag">Efter diagnosen</span><span className="bk-box-note">Rätta tillsammans med din lärare.</span></h2>
        <div className="bk-next-body">
          <p className="bk-next-count">Antal rätt: <AnswerLine w={14} /> av {total}</p>
          <p><b>{pass}–{total} rätt:</b> gå till blad {b.challenge.no}, <b>Utmaning</b>.</p>
          <p><b>0–{pass - 1} rätt:</b> gå till blad {b.repetition.no}, <b>Repetition</b>.</p>
        </div>
        <p className="bk-next-tip">Blev det fel vid ett mål? Mål 1 hör till blad 1, mål 2 till blad 2 och så vidare. Titta på rutan <b>Så här gör du</b> på det bladet igen.</p>
      </section>
    </Page>
  );
}

// ---------- the last page ----------

export function BookletSummary({ booklet: b, options }: { booklet: Booklet; options: BookletOptions }) {
  const pages = bookletPages(b);
  return (
    <Page b={b} options={options} className="bk-summary" page={pages.summary}>
      <header className="st-head">
        <div className="st-head-text">
          <div className="st-kicker"><span className="st-kicker-mark">Sammanfattning</span><span>Matematik</span><span>Åk {b.grade}</span></div>
          <h1 className="st-title">Det här har jag lärt mig</h1>
          <div className="st-goal">{b.title}</div>
        </div>
        <ThemeArt theme={b.theme} className="st-head-art" />
      </header>
      <div className="st-name">
        <span>Namn</span><span className="st-line st-grow" /><span>Datum</span><span className="st-line" style={{ width: '26mm' }} />
      </div>

      <section className="bk-box bk-goals bk-rate">
        <h2><span className="st-stage-tag">Hur går det nu?</span><span className="bk-box-note">Ringa in ett ansikte för varje mål.</span></h2>
        <div className="bk-rate-key" aria-hidden="true"><span>Det kan jag</span><span>Nästan</span><span>Jag vill öva mer</span></div>
        <ol>
          {b.goals.map((g) => (
            <li key={g.sheetNo}>
              <Check /><span className="bk-goal-text">{g.text}</span>
              <span className="bk-faces" aria-label="Det kan jag, nästan eller jag vill öva mer"><Face mood="glad" size={7.5} /><Face mood="okej" size={7.5} /><Face mood="svar" size={7.5} /></span>
            </li>
          ))}
        </ol>
      </section>

      <section className="bk-reflect">
        <div><p>Det här är jag mest nöjd med:</p><span className="st-line" /><span className="st-line" /></div>
        <div><p>Det här vill jag öva mer på:</p><span className="st-line" /><span className="st-line" /></div>
      </section>

      <section className="bk-done">
        <StarIcon filled size={9} />
        <p><b>Bra jobbat!</b> Visa häftet för en vuxen och berätta om ett mål som du har nått.</p>
      </section>
    </Page>
  );
}

// ---------- for the teacher ----------

export function BookletTeacher({ booklet: b, options }: { booklet: Booklet; options: BookletOptions }) {
  const pages = bookletPages(b);
  const { total, pass } = b.diagnosis;
  const rows: { page: number; what: string; name: string; goal: string; level?: number }[] = [
    { page: pages.cover, what: 'Framsida', name: 'Det här ska jag kunna', goal: 'Målen som en checklista att kryssa i.' },
    ...b.sheets.map((s, i) => ({ page: pages.sheet(i), what: `Blad ${s.no}`, name: `${ROLE_NAME[s.role]}: ${s.step.name}`, goal: s.step.goal, level: s.sheet.level })),
    { page: pages.diagnosis, what: 'Diagnos', name: `${total} uppgifter`, goal: 'Nya uppgifter till varje mål, i samma ordning som bladen.' },
    { page: pages.repetition, what: `Blad ${b.repetition.no}`, name: 'Repetition', goal: b.repetition.step.goal, level: b.repetition.sheet.level },
    { page: pages.challenge, what: `Blad ${b.challenge.no}`, name: 'Utmaning', goal: b.challenge.step.goal, level: b.challenge.sheet.level },
    { page: pages.summary, what: 'Sista sidan', name: 'Det här har jag lärt mig', goal: 'Målen igen, med självskattning och två rader att skriva på.' },
  ];
  return (
    <article className="st-sheet st-facit st-older bk-page bk-teacher" data-ink={options.color ? 'color' : 'bw'} style={themeStyle(b.theme)} lang="sv">
      <header className="st-facit-head">
        <div>
          <div className="st-kicker"><span>Till läraren</span><span>Åk {b.grade}</span><span>{b.length} blad, diagnos, repetition och utmaning</span></div>
          <h1 className="st-title">{b.title}</h1>
          <p className="st-goal-plain">{b.about}</p>
        </div>
        <ThemeArt theme={b.theme} className="st-facit-art" />
      </header>

      <section className="bk-t-section">
        <h3><span className="st-stage-tag">Planen</span>En sak i taget – och det förra kommer tillbaka i rutan Minns du?</h3>
        <table className="bk-plan">
          <thead><tr><th>Sida</th><th>Vad</th><th>Innehåll</th><th>Mål för eleven</th><th>Nivå</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.page}><td>{r.page}</td><td><b>{r.what}</b></td><td>{r.name}</td><td>{r.goal}</td><td>{r.level ? <Stars level={r.level} /> : ''}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="bk-t-cols">
        <section className="bk-t-section">
          <h3><span className="st-stage-tag">Efter diagnosen</span></h3>
          <p>Diagnosen har {total} uppgifter. <b>{pass} rätt eller fler:</b> blad {b.challenge.no}, utmaning. <b>Färre:</b> blad {b.repetition.no}, repetition, som går tillbaka till grunden med mer stöd. Blev det fel vid ett enda mål räcker det ofta att eleven gör om bladet som hör till målet – med nya tal från samma länk.</p>
        </section>
        <section className="bk-t-section">
          <h3><span className="st-stage-tag">Att hålla utkik efter</span></h3>
          <ul className="bk-watch">{b.watch.map((w, i) => <li key={i}><Rich text={w} /></li>)}</ul>
        </section>
      </div>

      <section className="bk-t-section bk-lgr">
        <h3><span className="st-stage-tag st-tag-soft">Ur läroplanen</span>{b.curriculum}, {CURRICULUM.subject.toLocaleLowerCase('sv')} åk {b.grade <= 3 ? '1–3' : '4–6'}, centralt innehåll</h3>
        <ul>{b.lgr.map((p) => <li key={p.id}><b>{p.id}</b> <span>{p.text}</span></li>)}</ul>
      </section>

      <footer className="st-facit-foot">
        <p className="st-small">
          Läroplan: {b.lgr[0]?.curriculum} (version {b.lgr[0]?.version}), {CURRICULUM.source}. Alla tal och svar är gjorda av kod, inte av en AI.
          Samma häfte igen: {options.address}
        </p>
      </footer>
    </article>
  );
}

/** A block's answers on one line each: "1 85 · 2 43 …". */
function Answers({ block }: { block: Block }) {
  const verb = (it: Item) => (it.codable === false && (block.kind === 'fractions' || block.kind === 'hundreds') ? 'färga ' : it.codable === false && block.kind === 'clocks' ? 'rita ' : '');
  return (
    <span className="bk-answers">
      {(block.items as Item[]).map((it) => (
        <span key={it.n} className="bk-answer"><Num n={it.n} /><span>{verb(it)}<b><Rich text={it.answer} /></b>{it.note && block.kind === 'clocks' && <span className="st-note"> ({it.note})</span>}</span></span>
      ))}
    </span>
  );
}

function SheetKey({ s, page, talkFrom }: { s: BookletSheet; page: number; /** an earlier sheet had the same "Prata om" */ talkFrom?: number }) {
  const { sheet } = s;
  return (
    <section className="bk-key">
      <h3><span className="st-stage-tag">Blad {s.no}</span><span className="bk-key-name">{ROLE_NAME[s.role] === s.step.name ? s.step.name : `${ROLE_NAME[s.role]}: ${s.step.name}`}</span><Stars level={sheet.level} /><span className="bk-key-page">sida {page}</span></h3>
      <div className="bk-key-cols">
        <div className="bk-key-left">
          {sheet.blocks.map((bl, i) => <Answers key={i} block={bl} />)}
          <p className="bk-key-line"><b>Utmaningen:</b> <Rich text={sheet.challenge.answer} />{sheet.mystery && <> · <b>Hemlig kod:</b> {sheet.mystery.word}</>}</p>
          <p className="bk-key-line"><b>Minns du?</b> {sheet.recall.items.map((it, i) => <Fragment key={i}>{i > 0 && ' · '}{String.fromCharCode(97 + i)} <Rich text={it.answer} /></Fragment>)}</p>
        </div>
        <div className="bk-key-right">
          <p><b>Vem har rätt?</b> <Rich text={sheet.misconception.answer} />. <Rich text={sheet.misconception.wrong} /></p>
          <p><b>Prata om:</b> {talkFrom ? <>samma fråga som på blad {talkFrom}.</> : <Rich text={sheet.talk} />}</p>
        </div>
      </div>
    </section>
  );
}

/** The answer key of the whole booklet: every sheet's answers and teacher lines, a few sheets on each page. */
export function BookletKeyPages({ booklet: b, options, wrap }: { booklet: Booklet; options: BookletOptions; /** puts each page in the caller's frame (a preview) */ wrap?: (page: ReactNode, index: number) => ReactNode }) {
  const pages = bookletPages(b);
  type Entry = { kind: 'sheet'; s: BookletSheet; page: number } | { kind: 'diagnosis' };
  const entries: Entry[] = [
    ...b.sheets.map((s, i) => ({ kind: 'sheet' as const, s, page: pages.sheet(i) })),
    { kind: 'diagnosis' },
    { kind: 'sheet', s: b.repetition, page: pages.repetition },
    { kind: 'sheet', s: b.challenge, page: pages.challenge },
  ];
  // a "Prata om" that an earlier sheet had is named, not written again
  const talkFirst = new Map<string, number>();
  for (const e of entries) if (e.kind === 'sheet' && !talkFirst.has(e.s.sheet.talk)) talkFirst.set(e.s.sheet.talk, e.s.no);
  const talkFrom = (s: BookletSheet) => { const no = talkFirst.get(s.sheet.talk); return no !== s.no ? no : undefined; };
  const chunks: Entry[][] = [];
  // as few pages as the limit allows, and those evenly filled (seven sheets are 4 + 3, not 6 + 1)
  const per = Math.ceil(entries.length / Math.ceil(entries.length / KEY_PER_PAGE));
  for (let i = 0; i < entries.length; i += per) chunks.push(entries.slice(i, i + per));
  return (
    <>
      {chunks.map((chunk, c) => {
        const page = (
        <article key={c} className="st-sheet st-facit st-older bk-page bk-keys" data-ink={options.color ? 'color' : 'bw'} style={themeStyle(b.theme)} lang="sv">
          <header className="bk-keys-head">
            <div className="st-kicker"><span>Facit</span><span>Åk {b.grade}</span><span>{b.title}</span></div>
            <span className="bk-keys-page">Facit {c + 1} av {chunks.length}</span>
          </header>
          {chunk.map((e) => e.kind === 'sheet' ? <SheetKey key={e.s.no} s={e.s} page={e.page} talkFrom={talkFrom(e.s)} /> : (
            <section key="diagnosis" className="bk-key bk-key-diag">
              <h3><span className="st-stage-tag">Diagnos</span><span className="bk-key-name">{b.diagnosis.total} uppgifter · {b.diagnosis.pass} rätt eller fler: blad {b.challenge.no}, annars blad {b.repetition.no}</span><span className="bk-key-page">sida {pages.diagnosis}</span></h3>
              <div className="bk-key-diag-rows">
                {b.diagnosis.groups.map((g, i) => <p key={i}><span className="bk-key-goal">Mål {i + 1} · blad {g.sheetNo}</span><Answers block={g.block} /></p>)}
              </div>
            </section>
          ))}
          <p className="st-brand">skolappar.org/bladverket</p>
        </article>
        );
        return wrap ? wrap(page, c) : page;
      })}
    </>
  );
}
