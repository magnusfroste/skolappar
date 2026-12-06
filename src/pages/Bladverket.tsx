import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, RefreshCw, Search, Printer, ShieldCheck } from 'lucide-react';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { makeSheet, parseQuery, templatesFor, THEMES, variantOf, sheetTemplate, nearestGrade } from '@/lib/bladverket';
import { newSeed, rngFrom } from '@/lib/bladverket/rng';
import { bookletDef } from '@/lib/bladverket/booklets';
import { SheetDefs } from '@/components/bladverket/pieces';
import { WorkSheet, type Extra } from '@/components/bladverket/Sheet';
import { Chips, PaperPreview } from '@/components/bladverket/shared';
import { LEVEL_LABEL, readSettings, sheetQuery } from '@/components/bladverket/settings';
import { BLADVERKET_DESCRIPTION, BLADVERKET_SUBTITLE, BLADVERKET_TITLE } from '../../server/content/bladverket.mjs';

const EXAMPLES = ['åk 3 gånger nivå 2', 'åk 2 klockan', 'åk 5 procent rymden', 'åk 1 plus och minus', 'häfte bråk åk 4'];

/** Three sheets for the settings: three layouts of one topic, or three topics for the grade. */
function threeSheets(batch: string, grade: number, template: string | null) {
  const rng = rngFrom(`three:${batch}:${grade}:${template || ''}`);
  const topics: string[] = template ? [template, template, template] : rng.shuffle(templatesFor(grade).map((t) => t.id as string)).slice(0, 3);
  const used = new Set<number>();
  return topics.map((t) => {
    // a seed whose layout is not shown yet, so the three really differ
    let seed = newSeed(rng.next);
    for (let i = 0; template && i < 40 && used.has(variantOf(t, seed)); i++) seed = newSeed(rng.next);
    used.add(variantOf(t, seed));
    const meta = sheetTemplate(t)!;
    return { template: t, seed, grade: meta.grades.includes(grade) ? grade : nearestGrade(meta.grades, grade) };
  });
}

/** /bladverket – Bladverket: type what the class needs, get three worksheets to choose from. */
export default function Bladverket() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const settings = readSettings(params);
  const grade = settings.grade ?? 3;
  const batch = params.get('b') || 'start';
  const [text, setText] = useState(params.get('q') || '');
  const [note, setNote] = useState<string | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v == null || v === '') next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };

  const search = (e?: FormEvent, value = text) => {
    e?.preventDefault();
    const q = parseQuery(value);
    // "häfte bråk åk 4": a whole work area is a booklet, on its own page (which reads the same line)
    if (q.booklet) {
      const to = new URLSearchParams({ q: value.trim() });
      const g = q.grade ? Math.min(6, q.grade) : grade;
      to.set('ak', String(g));
      if (q.template) to.set('omrade', q.template);
      if (q.length) to.set('blad', String(q.length));
      if (q.theme || settings.theme !== 'enkel') to.set('tema', q.theme || settings.theme);
      if (q.color ?? settings.color) to.set('farg', '1');
      navigate(`/bladverket/haften?${to}`);
      return;
    }
    const patch: Record<string, string | null> = { q: value.trim() || null };
    if (q.grade) patch.ak = String(Math.min(6, q.grade));
    if (q.level) patch.niva = String(q.level);
    if (q.theme) patch.tema = q.theme;
    if (q.color != null) patch.farg = q.color ? '1' : null;
    patch.mall = q.template;
    const g = q.grade ? Math.min(6, q.grade) : grade;
    const meta = q.template ? sheetTemplate(q.template) : null;
    const notes: string[] = [];
    if (q.grade && q.grade > 6) notes.push('Bladverket har blad för åk 1–6 – här är åk 6.');
    if (meta && !meta.grades.includes(g)) notes.push(`${meta.title} brukar komma i åk ${meta.grades[0]}–${meta.grades[meta.grades.length - 1]}. Bladen är gjorda för åk ${nearestGrade(meta.grades, g)}.`);
    if (!q.template && q.unknown.length) notes.push(`Hittade inget område för ”${q.unknown.join(' ')}”. Här är tre blandade blad – välj ett område nedan.`);
    setNote(notes.join(' ') || null);
    update(patch);
  };

  const cards = useMemo(() => threeSheets(batch, grade, settings.template), [batch, grade, settings.template]);
  const sheets = useMemo(() => cards.map((c) => ({ ...c, sheet: makeSheet({ template: c.template, grade: c.grade, level: settings.level, theme: settings.theme, seed: c.seed }) })),
    [cards, settings.level, settings.theme]);
  const options = { color: settings.color, extra: settings.extra, app: null };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SEO title={`${BLADVERKET_TITLE} – ${BLADVERKET_SUBTITLE}`} description={BLADVERKET_DESCRIPTION} url="/bladverket" />
      <PublicNav variant="solid" />
      <SheetDefs />

      <main className="flex-1">
        <section className="bg-gradient-hero border-b border-border/60">
          <div className="container mx-auto max-w-5xl px-4 py-8 md:py-12">
            <p className="text-sm font-bold uppercase tracking-wider text-secondary">För lärare · åk 1–6 · matematik</p>
            <h1 className="mt-1 text-4xl md:text-5xl font-heading font-black text-balance">
              {BLADVERKET_TITLE} <span className="block text-2xl md:text-3xl font-bold text-muted-foreground">{BLADVERKET_SUBTITLE}</span>
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
              Skriv vad klassen ska träna och välj bland tre färdiga blad. Varje blad har en genomräknad förklaring, en uppgift om ett vanligt tankefel, en utmaning – och ett facit på egen sida.
            </p>

            <form onSubmit={search} className="mt-6 flex flex-col gap-2 sm:flex-row" role="search">
              <label htmlFor="bv-q" className="sr-only">Vad ska klassen träna?</label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input id="bv-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Till exempel: åk 3 gånger nivå 2"
                  className="h-14 rounded-full border-2 pl-12 text-lg shadow-playful" autoComplete="off" enterKeyHint="search" />
              </div>
              <Button type="submit" size="lg" className="h-14 rounded-full px-8 text-base shadow-playful-lg">Gör blad</Button>
            </form>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Prova:</span>
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => { setText(ex); search(undefined, ex); }} className="rounded-full bg-card/80 px-3 py-1 font-medium text-foreground ring-1 ring-border hover:ring-primary/50">{ex}</button>
              ))}
            </div>
            {note && <p className="mt-3 rounded-xl bg-accent/20 px-4 py-2 text-sm font-medium" role="status">{note}</p>}
            <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-card/80 px-3 py-1.5 text-sm text-muted-foreground ring-1 ring-border">
              <ShieldCheck className="h-4 w-4 text-secondary" aria-hidden="true" /> Gratis. Ingen inloggning – inget sparas.
            </p>
          </div>
        </section>

        <section className="container mx-auto max-w-6xl px-4 pt-6" aria-label="Häften">
          <Link to={`/bladverket/haften?ak=${bookletDef(settings.template || '', grade)?.grade ?? grade}${bookletDef(settings.template || '', grade) ? `&omrade=${settings.template}` : ''}${settings.theme !== 'enkel' ? `&tema=${settings.theme}` : ''}${settings.color ? '&farg=1' : ''}`}
            className="group flex flex-col gap-3 rounded-3xl border-2 border-primary/30 bg-primary/5 p-4 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring sm:flex-row sm:items-center md:p-5">
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-primary text-primary-foreground"><BookOpen className="h-6 w-6" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-heading font-black">Häften: ett helt arbetsområde på en gång</span>
              <span className="block text-muted-foreground">Till exempel bråk i åk 4 under tre veckor: introduktion, övning i stigande nivå, diagnos, repetition eller utmaning – planerat som ett kapitel och utskrivet som ett häfte.</span>
            </span>
            <span className="inline-flex flex-none items-center gap-1.5 font-bold text-primary">Gör ett häfte <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
          </Link>
        </section>

        <section className="container mx-auto max-w-6xl px-4 py-6" aria-label="Inställningar">
          <div className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 md:p-5">
            <Chips label="Årskurs" value={grade} onChange={(v) => update({ ak: String(v) })}
              options={[1, 2, 3, 4, 5, 6].map((g) => ({ value: g, label: `Åk ${g}` }))} />
            <Chips label="Område" value={settings.template} onChange={(v) => update({ mall: v })}
              options={[{ value: null, label: 'Blanda tre' }, ...templatesFor(grade).map((t) => ({ value: t.id as string | null, label: t.title }))]} compact />
            <Chips label="Nivå" value={settings.level} onChange={(v) => update({ niva: String(v) })}
              options={[1, 2, 3].map((n) => ({ value: n as 1 | 2 | 3, label: <span aria-label={`Nivå ${n}`}>{LEVEL_LABEL(n)}</span>, title: ['Med bilder och stöd', 'Med visst stöd', 'Abstrakt och tillämpat'][n - 1] }))} />
            <Chips label="Tema" value={settings.theme} onChange={(v) => update({ tema: v })}
              options={THEMES.map((t) => ({ value: t.id, label: t.name }))} compact />
            <Chips label="Utskrift" value={settings.color ? 'farg' : 'sv'} onChange={(v) => update({ farg: v === 'farg' ? '1' : null })}
              options={[{ value: 'sv', label: 'Svartvitt' }, { value: 'farg', label: 'Färg' }]} />
            <Chips label="Längst ner" value={settings.extra} onChange={(v) => update({ extra: v === 'kod' ? null : v })}
              options={[{ value: 'kod' as Extra, label: 'Hemlig kod' }, { value: 'lapp' as Extra, label: 'Exit-lapp' }, { value: 'inget' as Extra, label: 'Inget' }]} />
          </div>
        </section>

        <section className="container mx-auto max-w-6xl px-4 pb-12" aria-labelledby="bv-three">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="bv-three" className="text-2xl font-heading font-black">Tre blad att välja på</h2>
              <p className="text-muted-foreground">Åk {grade} · {LEVEL_LABEL(settings.level)} · {THEMES.find((t) => t.id === settings.theme)?.name} · {settings.color ? 'färg' : 'svartvitt'}</p>
            </div>
            <Button variant="outline" className="rounded-full gap-2" onClick={() => update({ b: newSeed() })}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Ge mig tre nya
            </Button>
          </div>
          <ol className="grid gap-6 md:grid-cols-3">
            {sheets.map(({ sheet, seed, grade: g }, i) => {
              const href = `/bladverket/${sheet.template}?${sheetQuery({ grade: g, level: settings.level, theme: settings.theme, color: settings.color, extra: settings.extra, seed })}`;
              return (
                <li key={`${sheet.template}-${seed}`} className="flex min-w-0 flex-col gap-3">
                  <Link to={href} className="group block rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring" aria-label={`Blad ${i + 1}: ${sheet.title}, öppna`}>
                    <PaperPreview className="rounded-md transition-transform group-hover:-translate-y-1" label={`Förhandsvisning av ${sheet.title}`}>
                      <WorkSheet sheet={sheet} options={options} />
                    </PaperPreview>
                  </Link>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-heading font-bold leading-tight">{sheet.title}</p>
                      <p className="truncate text-sm text-muted-foreground">{sheet.goal}</p>
                    </div>
                    <Button asChild size="sm" className="flex-none gap-1.5 rounded-full">
                      <Link to={href}><Printer className="h-4 w-4" aria-hidden="true" /> Välj</Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-10 grid gap-4 md:grid-cols-3 text-sm">
            {[
              ['Svaren är räknade av kod', 'Alla tal och svar görs av mallar med kod – inte av en AI som kan räkna fel. Facit stämmer.'],
              ['Rakt ur läroplanen', 'Varje mall bygger på det centrala innehållet i matematik. Facit visar vilken punkt bladet tränar.'],
              ['Samma blad igen', 'Bladets adress bär allt som behövs. Dela länken med en kollega – hen får exakt samma blad och facit.'],
            ].map(([h, t]) => (
              <div key={h} className="rounded-2xl border border-border bg-card p-4">
                <h3 className="font-heading font-bold">{h}</h3>
                <p className="mt-1 text-muted-foreground">{t}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Fler ämnen, teori och hela arbetsområden?{' '}
            <Link to="/stigen" className="font-semibold text-primary underline underline-offset-4">Stigen – studieplan från förskoleklass till åk 9 med blad att skriva ut</Link>
          </p>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
