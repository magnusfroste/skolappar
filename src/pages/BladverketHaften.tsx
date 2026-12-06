import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Check, Copy, Printer, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseQuery, THEMES } from '@/lib/bladverket';
import { bookletAreas, bookletDef, bookletPages, cleanLength, LENGTHS, makeBooklet, ROLE_NAME, teacherPages, type Length } from '@/lib/bladverket/booklets';
import { cleanSeed, newSeed } from '@/lib/bladverket/rng';
import { SheetDefs } from '@/components/bladverket/pieces';
import { WorkSheet } from '@/components/bladverket/Sheet';
import { BookletCover, BookletDiagnosis, BookletKeyPages, BookletSummary, BookletTeacher } from '@/components/bladverket/Booklet';
import { Chips, PaperPreview } from '@/components/bladverket/shared';
import { bookletQuery, LEVEL_LABEL } from '@/components/bladverket/settings';
import { HAFTEN_DESCRIPTION, HAFTEN_SUBTITLE, HAFTEN_TITLE } from '../../server/content/bladverket.mjs';

const EXAMPLES = ['häfte bråk åk 4', 'klockan åk 2, tre veckor', 'gånger åk 3 8 blad', 'procent åk 6 i färg'];
const WEEKS: Record<Length, string> = { 4: 'ungefär två veckor', 6: 'ungefär tre veckor', 8: 'ungefär fyra veckor' };
const AREAS = bookletAreas();

type Part = 'booklet' | 'key';

/** /bladverket/haften?omrade=…&ak=…&blad=…&tema=…&s=… – a whole work area as a planned booklet, printed in one go. */
export default function BladverketHaften() {
  const [params, setParams] = useSearchParams();
  const askedGrade = Number(params.get('ak'));
  const wanted = askedGrade >= 1 && askedGrade <= 6 ? askedGrade : 4;
  const askedArea = params.get('omrade') || '';
  // the area as asked, when it has a booklet at all; otherwise the first area of the grade
  const area = AREAS.some((a) => a.area === askedArea) ? askedArea : (AREAS.find((a) => a.grades.includes(wanted)) || AREAS[0]).area;
  const def = bookletDef(area, wanted)!;
  const grade = def.grade;
  const length = cleanLength(Number(params.get('blad')));
  const themeParam = params.get('tema');
  const theme = THEMES.some((t) => t.id === themeParam) ? (themeParam as string) : 'enkel';
  const color = params.get('farg') === '1';
  const seed = cleanSeed(params.get('s')) || 'a';

  const [text, setText] = useState(params.get('q') || '');
  const [note, setNote] = useState<string | null>(null);
  const [gray, setGray] = useState(false);
  const [printing, setPrinting] = useState<Part | null>(null);
  const [copied, setCopied] = useState(false);

  const booklet = useMemo(() => makeBooklet({ area, grade, length, theme, seed })!, [area, grade, length, theme, seed]);
  const pages = bookletPages(booklet);

  // print after the page has re-rendered with only the chosen part
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v == null || v === '') next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const pickGrade = (g: number) => {
    // an area that has no booklet for the new grade gives way to the grade's first area
    const keeps = AREAS.find((a) => a.area === area)?.grades.includes(g);
    update({ ak: String(g), omrade: keeps ? area : (AREAS.find((a) => a.grades.includes(g)) || AREAS[0]).area });
    setNote(null);
  };

  const search = (e?: FormEvent, value = text) => {
    e?.preventDefault();
    const q = parseQuery(value);
    const patch: Record<string, string | null> = { q: value.trim() || null };
    const notes: string[] = [];
    const g = q.grade ? Math.min(6, q.grade) : wanted;
    const has = (id: string, year: number) => !!AREAS.find((a) => a.area === id)?.grades.includes(year);
    const hit = q.template ? AREAS.find((a) => a.area === q.template) : null;
    let nextArea = area, nextGrade = g;
    if (hit) {
      nextArea = hit.area;
      if (!has(hit.area, g)) {
        nextGrade = bookletDef(hit.area, g)!.grade;
        notes.push(`Häftet om ${hit.title.toLocaleLowerCase('sv')} finns för åk ${hit.grades.join(' och ')}. Här är åk ${nextGrade}.`);
      }
    } else {
      if (q.template) notes.push(`Det finns inget häfte om det området än. Häften finns för: ${AREAS.map((a) => a.title.toLocaleLowerCase('sv')).join(', ')}.`);
      else if (q.unknown.length) notes.push(`Hittade inget område för ”${q.unknown.join(' ')}”. Välj ett område nedan.`);
      if (!has(area, g)) nextArea = (AREAS.find((a) => a.grades.includes(g)) || AREAS[0]).area;
    }
    if (q.grade && q.grade > 6) notes.push('Häften finns för åk 1–6 – här är åk 6.');
    patch.ak = String(nextGrade);
    patch.omrade = nextArea;
    if (q.length) patch.blad = String(q.length);
    if (q.theme) patch.tema = q.theme;
    if (q.color != null) patch.farg = q.color ? '1' : null;
    setNote(notes.join(' ') || null);
    update(patch);
  };

  const query = bookletQuery({ area, grade, length, theme, color, seed });
  const address = `skolappar.org/bladverket/haften?${query}`;
  const options = { color, address };
  const sheetOptions = (hasCode: boolean) => ({ color, extra: hasCode ? ('kod' as const) : ('inget' as const), app: null });
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/bladverket/haften?${query}`); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* the address is in the address bar too */ }
  };

  const areasHere = AREAS.filter((a) => a.grades.includes(grade));
  const plan = [
    ...booklet.sheets.map((s, i) => ({ page: pages.sheet(i), tag: `Blad ${s.no}`, name: `${ROLE_NAME[s.role]}: ${s.step.name}`, goal: s.step.goal, level: s.sheet.level as number | null })),
    { page: pages.diagnosis, tag: 'Diagnos', name: `${booklet.diagnosis.total} nya uppgifter, till varje mål`, goal: `${booklet.diagnosis.pass} rätt eller fler leder till utmaningen, annars till repetitionen.`, level: null },
    { page: pages.repetition, tag: `Blad ${booklet.repetition.no}`, name: 'Repetition – mer stöd', goal: booklet.repetition.step.goal, level: booklet.repetition.sheet.level },
    { page: pages.challenge, tag: `Blad ${booklet.challenge.no}`, name: 'Utmaning – ett steg till', goal: booklet.challenge.step.goal, level: booklet.challenge.sheet.level },
    { page: pages.summary, tag: 'Sist', name: 'Det här har jag lärt mig', goal: 'Målen igen, med självskattning och två rader att skriva på.', level: null },
  ];
  const slot = (label: string, node: React.ReactNode) => (
    <div className="bk-slot min-w-0" key={label}>
      <p className="st-print-skip mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
      <PaperPreview label={label}>{node}</PaperPreview>
    </div>
  );

  return (
    <div className="bv-print min-h-screen bg-muted/40 flex flex-col">
      <SEO title={`${HAFTEN_TITLE} – ${HAFTEN_SUBTITLE}`} description={HAFTEN_DESCRIPTION} url="/bladverket/haften" />
      <div className="st-print-skip"><PublicNav variant="solid" /></div>
      <SheetDefs />

      <main className="flex-1 container mx-auto max-w-6xl px-4 py-6">
        <div className="st-print-skip mb-6 flex flex-col gap-5">
          <Link to="/bladverket" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Bladverket
          </Link>
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-secondary">För lärare · åk 1–6 · matematik</p>
            <h1 className="mt-1 text-4xl md:text-5xl font-heading font-black text-balance">
              {HAFTEN_TITLE} <span className="block text-2xl md:text-3xl font-bold text-muted-foreground">{HAFTEN_SUBTITLE}</span>
            </h1>
            <p className="mt-3 max-w-3xl text-lg text-muted-foreground">
              Ett häfte är planerat som ett kapitel i en lärobok: en introduktion, övning där en sak ändras i taget, en diagnos – och sedan repetition eller utmaning, beroende på hur diagnosen gick. Allt skrivs ut på en gång.
            </p>
          </div>

          <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row" role="search">
            <label htmlFor="bk-q" className="sr-only">Vilket arbetsområde?</label>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input id="bk-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Till exempel: häfte bråk åk 4"
                className="h-14 rounded-full border-2 bg-card pl-12 text-lg shadow-playful" autoComplete="off" enterKeyHint="search" />
            </div>
            <Button type="submit" size="lg" className="h-14 rounded-full px-8 text-base shadow-playful-lg">Gör häfte</Button>
          </form>
          <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Prova:</span>
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" onClick={() => { setText(ex); search(undefined, ex); }} className="rounded-full bg-card px-3 py-1 font-medium text-foreground ring-1 ring-border hover:ring-primary/50">{ex}</button>
            ))}
          </div>
          {note && <p className="rounded-xl bg-accent/20 px-4 py-2 text-sm font-medium" role="status">{note}</p>}

          <div className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 md:p-5">
            <Chips label="Årskurs" value={grade} onChange={pickGrade} options={[1, 2, 3, 4, 5, 6].map((g) => ({ value: g, label: `Åk ${g}` }))} />
            <Chips label="Område" value={area} onChange={(v) => { update({ omrade: v }); setNote(null); }} options={areasHere.map((a) => ({ value: a.area, label: a.title }))} />
            <Chips label="Längd" value={length} onChange={(v) => update({ blad: String(v) })}
              options={LENGTHS.map((n) => ({ value: n, label: `${n} blad`, title: `${n} blad, diagnos, repetition och utmaning – ${WEEKS[n]}` }))} />
            <Chips label="Tema" value={theme} onChange={(v) => update({ tema: v })} options={THEMES.map((t) => ({ value: t.id, label: t.name }))} compact />
            <Chips label="Utskrift" value={color ? 'farg' : 'sv'} onChange={(v) => update({ farg: v === 'farg' ? '1' : null })}
              options={[{ value: 'sv', label: 'Svartvitt' }, { value: 'farg', label: 'Färg' }]} />
          </div>

          <section aria-labelledby="bk-plan" className="rounded-3xl border border-border bg-card p-4 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-secondary"><BookOpen className="h-4 w-4" aria-hidden="true" /> Planen · åk {grade}</p>
                <h2 id="bk-plan" className="mt-1 text-2xl md:text-3xl font-heading font-black text-balance">{booklet.title}</h2>
                <p className="mt-1 text-muted-foreground">{booklet.about} {length} blad, diagnos, repetition och utmaning – {WEEKS[length]}.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button className="gap-2 rounded-full" onClick={() => setPrinting('booklet')}><Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut häftet ({booklet.pages} sidor)</Button>
                <Button variant="outline" className="rounded-full" onClick={() => setPrinting('key')}>Facit och lärarsida ({teacherPages(booklet)} sidor)</Button>
              </div>
            </div>

            <ol className="mt-5 divide-y divide-border">
              {plan.map((row) => (
                <li key={row.page} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="flex w-full flex-none items-baseline gap-2 sm:w-64">
                    <span className="w-16 flex-none text-xs font-black uppercase tracking-wide text-primary">{row.tag}</span>
                    <span className="min-w-0 font-heading font-bold leading-tight">{row.name}</span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-muted-foreground sm:text-base">{row.goal}</span>
                  <span className="flex flex-none items-baseline gap-3 text-xs text-muted-foreground">
                    {row.level && <span aria-label={`Nivå ${row.level} av 3`} className="text-sm tracking-tight text-foreground/70">{LEVEL_LABEL(row.level)}</span>}
                    <span className="w-12 text-right">sida {row.page}</span>
                  </span>
                </li>
              ))}
            </ol>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={() => update({ s: newSeed() })}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Nya tal, samma plan
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={copy}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Länken är kopierad' : 'Kopiera länken'}
              </Button>
              <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} className="h-4 w-4 accent-primary" />
                Visa som på en svartvit skrivare
              </label>
            </div>
            <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 flex-none text-secondary" aria-hidden="true" /> Ingen inloggning, inget sparas. Hela häftet finns i länken – samma länk ger samma häfte.
            </p>
          </section>
        </div>

        <div className={`bk-root bk-pages flex flex-col gap-10 ${gray ? 'st-grayscale' : ''}`}>
          <section data-part="booklet" className={printing === 'key' ? 'st-print-skip' : ''} aria-labelledby="bk-pupil">
            <h2 id="bk-pupil" className="st-print-skip mb-3 text-xl font-heading font-black">Elevens häfte <span className="font-bold text-muted-foreground">· {booklet.pages} sidor</span></h2>
            <div className="bk-group grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {slot('Sida 1 · Framsida', <BookletCover booklet={booklet} options={options} />)}
              {booklet.sheets.map((s, i) => slot(`Sida ${pages.sheet(i)} · Blad ${s.no}`, <WorkSheet sheet={s.sheet} options={sheetOptions(!!s.sheet.mystery)} mark={{ label: `Blad ${s.no}`, page: pages.sheet(i) }} />))}
              {slot(`Sida ${pages.diagnosis} · Diagnos`, <BookletDiagnosis booklet={booklet} options={options} />)}
              {slot(`Sida ${pages.repetition} · Blad ${booklet.repetition.no} · Repetition`, <WorkSheet sheet={booklet.repetition.sheet} options={sheetOptions(!!booklet.repetition.sheet.mystery)} mark={{ label: `Blad ${booklet.repetition.no} · Repetition`, page: pages.repetition }} />)}
              {slot(`Sida ${pages.challenge} · Blad ${booklet.challenge.no} · Utmaning`, <WorkSheet sheet={booklet.challenge.sheet} options={sheetOptions(!!booklet.challenge.sheet.mystery)} mark={{ label: `Blad ${booklet.challenge.no} · Utmaning`, page: pages.challenge }} />)}
              {slot(`Sida ${pages.summary} · Det här har jag lärt mig`, <BookletSummary booklet={booklet} options={options} />)}
            </div>
          </section>

          <section data-part="key" className={printing === 'booklet' ? 'st-print-skip' : ''} aria-labelledby="bk-teacher">
            <h2 id="bk-teacher" className="st-print-skip mb-3 text-xl font-heading font-black">Till läraren och facit <span className="font-bold text-muted-foreground">· skrivs ut för sig</span></h2>
            <div className="bk-group grid gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {slot('Till läraren', <BookletTeacher booklet={booklet} options={options} />)}
              <KeySlots booklet={booklet} options={options} />
            </div>
          </section>
        </div>
      </main>

      <div className="st-print-skip"><PublicFooter /></div>
    </div>
  );
}

/** The key's pages, each in its own preview. */
function KeySlots({ booklet, options }: { booklet: NonNullable<ReturnType<typeof makeBooklet>>; options: { color: boolean; address?: string } }) {
  return <BookletKeyPages booklet={booklet} options={options} wrap={(page, i) => (
    <div className="bk-slot min-w-0" key={i}>
      <p className="st-print-skip mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">Facit {i + 1}</p>
      <PaperPreview label={`Facit ${i + 1}`}>{page}</PaperPreview>
    </div>
  )} />;
}
