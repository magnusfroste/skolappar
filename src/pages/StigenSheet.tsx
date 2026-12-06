import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, FileText, MessageSquareWarning, Printer, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SheetDefs } from '@/components/bladverket/pieces';
import { Chips } from '@/components/bladverket/shared';
import { newSeed } from '@/lib/bladverket/rng';
import { KeyPages, SheetPages, seedFor, typeIcon } from '@/components/stigen/Paper';
import { Crumbs, STIGEN, StatusBadge, useInnerLinks, usePrint } from '@/components/stigen/ui';
import type { PlannedModel, SheetPageModel } from '@/components/stigen/types';
import NotFound from './NotFound';

type Which = 'blad' | 'facit';
const which = (v: string | null): Which | null => (v === 'blad' || v === 'facit' ? v : null);

/** A sheet that is in the plan but has no file yet: said plainly, never drawn as if it existed. */
function Planned({ m }: { m: PlannedModel }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SEO title={m.title} description={m.lead} url={m.path} />
      <PublicNav variant="solid" />
      <main className="container mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: m.subject.namn, path: m.subject.path }, { name: m.unit.titel, path: m.unit.path }, { name: m.sheet.titel }]} />
        <h1 className="text-3xl font-heading font-black text-balance md:text-4xl">{m.h1}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">{m.sheet.typ_namn} · {m.sheet.id} <StatusBadge status={m.sheet.status} name={m.sheet.status_namn} /></p>
        <p className="mt-6 rounded-2xl border-2 border-dashed border-border bg-card p-5 text-lg leading-relaxed">{m.lead}</p>
        <Button asChild className="mt-6 rounded-full"><Link to={m.unit.path}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" /> Till arbetsområdet {m.unit.titel}</Link></Button>
      </main>
      <PublicFooter />
    </div>
  );
}

/** /stigen/blad/<id> – one sheet as it is printed: the pupil's page(s) and, on pages of their own, the answers. */
export default function StigenSheet() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, isLoading, error } = useQuery({ queryKey: ['stigen', 'blad', id], queryFn: () => api.get<SheetPageModel | PlannedModel>(`/api/stigen/blad/${encodeURIComponent(id)}`) });
  const [ready, setReady] = useState<Record<string, number>>({});
  const only = which(params.get('del'));
  const { printing, print } = usePrint<Which | 'allt'>(Boolean(ready.blad && ready.facit), which(params.get('skrivut')));
  const inner = useInnerLinks();

  if (error) return <NotFound />;
  if (data?.redirect) return <Navigate to={data.redirect} replace />;
  if (isLoading || !data) {
    return (
      <div className="flex min-h-screen flex-col bg-muted/40">
        <PublicNav variant="solid" />
        <main className="container mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-8"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-[70vh] w-full" /></main>
      </div>
    );
  }
  if (data.kind === 'planned') return <Planned m={data} />;

  const s = data.sheet;
  const color = params.get('farg') === '1';
  const seed = seedFor(s, params.get('s'));
  const opts = { color, seed: params.get('s') };
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v == null || v === '') next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const show = printing && printing !== 'allt' ? printing : only;
  const Icon = typeIcon(s.typ);
  const pages = (n: number | undefined) => (n ? `${n} ${n === 1 ? 'sida' : 'sidor'}` : '');

  return (
    <div className="bv-print flex min-h-screen flex-col bg-muted/40">
      <SEO title={data.title} description={data.description} url={data.path} />
      <div className="st-print-skip"><PublicNav variant="solid" /></div>
      <SheetDefs />

      <main className="container mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <div className="st-print-skip mb-5">
          <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: s.subject.namn, path: s.subject.path }, { name: s.grade.namn, path: s.grade.path }, { name: s.unit.titel, path: s.unit.path }, { name: s.titel }]} />
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-muted-foreground">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                {s.typ_namn} · blad {s.number.index} av {s.number.of} i arbetsområdet
                <StatusBadge status={s.status} name={s.status_namn} />
              </p>
              <h1 className="mt-1 text-3xl font-heading font-black text-balance md:text-4xl">{s.titel}</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-full" onClick={() => print('blad')}><Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut bladet</Button>
              <Button variant="outline" className="rounded-full" onClick={() => print('facit')}>Skriv ut facit</Button>
            </div>
          </div>
          {s.draft && (
            <p data-draft className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-[0.95rem] leading-relaxed text-amber-950 ring-1 ring-amber-300">
              <MessageSquareWarning className="mt-0.5 h-5 w-5 flex-none text-amber-600" aria-hidden="true" />
              <span><b>{s.draft}.</b> Läs bladet med den blicken, och <a href={data.report.href} className="font-semibold underline underline-offset-4">säg till om något är fel</a>.</span>
            </p>
          )}
          <div className="mt-4 flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
            <ul className="space-y-1.5">
              {s.mal.map((g) => (
                <li key={g.id} className="flex items-start gap-2.5 font-semibold"><span className="mt-1 h-4 w-4 flex-none rounded border-2 border-primary/70" aria-hidden="true" />{g.text}</li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-3">
              <Chips label="Utskrift" value={color ? 'farg' : 'sv'} onChange={(v) => update({ farg: v === 'farg' ? '1' : null })}
                options={[{ value: 'sv', label: 'Svartvitt' }, { value: 'farg', label: 'Färg' }]} />
              {s.generators > 0 && (
                <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={() => update({ s: newSeed() })} title="Uppgifterna med bokstäver görs av kod. Facit följer med.">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Nya tal i övningen
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="sg-cols grid gap-6 lg:grid-cols-2" onClick={inner}>
          <div className={`sg-col ${show === 'facit' ? 'st-print-skip' : ''}`}>
            <p className="st-print-skip mb-2 text-sm font-bold text-muted-foreground">Elevens blad{ready.blad ? ` – ${pages(ready.blad)}` : ''}</p>
            <SheetPages sheet={s} opts={opts} onPages={(n) => setReady((r) => (r.blad === n ? r : { ...r, blad: n }))} />
          </div>
          <div className={`sg-col ${show === 'blad' ? 'st-print-skip' : ''}`}>
            <p className="st-print-skip mb-2 text-sm font-bold text-muted-foreground">Facit och lärarstöd – skrivs ut för sig{ready.facit ? ` – ${pages(ready.facit)}` : ''}</p>
            <KeyPages sheet={s} opts={opts} onPages={(n) => setReady((r) => (r.facit === n ? r : { ...r, facit: n }))} />
          </div>
        </div>

        <div className="st-print-skip mt-8 space-y-6">
          <nav aria-label="Bladet före och efter" className="grid gap-3 sm:grid-cols-2">
            {data.prev ? (
              <Link to={data.prev.path} className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:border-primary/50">
                <ArrowLeft className="h-5 w-5 flex-none text-primary" aria-hidden="true" />
                <span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">Bladet före{data.prev.same_unit ? '' : ' (förra arbetsområdet)'}</span><span className="block truncate font-semibold group-hover:underline">{data.prev.titel}</span></span>
              </Link>
            ) : <span className="hidden sm:block" />}
            {data.next && (
              <Link to={data.next.path} className="group flex min-w-0 items-center justify-end gap-3 rounded-2xl border border-border bg-card p-4 text-right hover:border-primary/50">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">Nästa blad{data.next.same_unit ? '' : ' (nästa arbetsområde)'}</span>
                  <span className="block truncate font-semibold group-hover:underline">{data.next.titel}</span>
                  {(data.next.planned_between || 0) > 0 && <span className="block text-xs text-muted-foreground">{data.next.planned_between} planerade blad däremellan är inte skrivna än</span>}
                </span>
                <ArrowRight className="h-5 w-5 flex-none text-primary" aria-hidden="true" />
              </Link>
            )}
          </nav>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 font-heading text-lg font-bold"><MessageSquareWarning className="h-5 w-5 text-primary" aria-hidden="true" /> {data.report.label}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Ett sakfel, ett fel i facit, en otydlig uppgift? {data.report.text} Bladet rättas och får ett nytt versionsnummer.</p>
              <Button asChild variant="outline" size="sm" className="mt-3 rounded-full"><a href={data.report.href}>Skriv ett mejl om {s.id}</a></Button>
            </section>
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 font-heading text-lg font-bold"><FileText className="h-5 w-5 text-primary" aria-hidden="true" /> Om bladet</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Id</dt><dd className="font-mono">{s.id}</dd>
                <dt className="text-muted-foreground">Version</dt><dd>{s.version}{s.andrat ? `, ändrad ${s.andrat}` : ''}</dd>
                <dt className="text-muted-foreground">Status</dt><dd>{s.status_namn}</dd>
                <dt className="text-muted-foreground">Arbetsområde</dt><dd><Link to={s.unit.path} className="font-semibold text-primary underline-offset-4 hover:underline">{s.unit.titel}</Link> ({s.unit.id})</dd>
                <dt className="text-muted-foreground">Källfil</dt><dd className="break-all font-mono text-xs leading-5">{s.file}</dd>
              </dl>
            </section>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {data.paper} Ingen inloggning.
            {s.generators > 0 && <> Samma tal igen: <span className="font-mono text-xs">skolappar.org/stigen/blad/{s.id}?s={seed}</span></>}
          </p>
        </div>
      </main>
      <div className="st-print-skip"><PublicFooter /></div>
    </div>
  );
}
