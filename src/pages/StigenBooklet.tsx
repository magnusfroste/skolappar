import { useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SheetDefs } from '@/components/bladverket/pieces';
import { Chips } from '@/components/bladverket/shared';
import { cleanSeed } from '@/lib/bladverket/rng';
import { KeyPages, Paged, SheetPages, type Unit } from '@/components/stigen/Paper';
import { Crumbs, STIGEN, useInnerLinks, usePrint } from '@/components/stigen/ui';
import type { UnitPageModel } from '@/components/stigen/types';
import NotFound from './NotFound';

type Which = 'hafte' | 'facit';
const which = (v: string | null): Which | null => (v === 'hafte' || v === 'facit' ? v : null);

/** The front of the pupil's booklet: the goals to tick off and what is in it, with page numbers. */
function Cover({ m, starts, total, color, onPages }: { m: UnitPageModel; starts: Record<string, number>; total: number; color: boolean; onPages: (n: number) => void }) {
  const u = m.unit;
  const written = (m.sheets || []);
  const planned = u.blad.filter((b) => !b.written).length;
  const units = useMemo<Unit[]>(() => {
    const out: Unit[] = [{
      key: `goals:${u.mal.length}`, block: 'mal',
      node: (
        <section className="sg-cover-goals">
          <h2>Mina mål</h2>
          <ul>{u.mal.map((g) => <li key={g.id}><span className="sg-check" aria-hidden="true" /><span>{g.text}</span></li>)}</ul>
          <p>Kryssa i rutan när du kan det. Det är du och din lärare som ser det – ingenting sparas någon annanstans.</p>
        </section>
      ),
    }];
    written.forEach((s, i) => out.push({
      key: `row:${s.id}:${starts[s.id] || 0}`, block: 'innehall', tight: i > 0,
      node: (
        <>
          {i === 0 && <h2>I häftet</h2>}
          <ol className="sg-cover-list"><li><span className="sg-cover-type">{s.typ_namn}</span><span>{s.titel}</span><span className="sg-cover-page">{starts[s.id] ? `s. ${starts[s.id]}` : ''}</span></li></ol>
        </>
      ),
    }));
    if (planned > 0) {
      out.push({
        key: `planned:${planned}`, block: 'planerat', tight: written.length > 0,
        node: <ol className="sg-cover-list"><li><span className="sg-cover-type" /><span className="sg-cover-planned">{planned} blad till står i planen men är inte skrivna än.</span></li></ol>,
      });
    }
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, JSON.stringify(starts)]);
  return (
    <Paged units={units} label={`${u.titel}, häftets framsida`} id="hafte-framsida" sheetClass="sg-cover st-older" onPages={onPages}
      attrs={{ 'data-band': '4-6', 'data-ink': color ? 'color' : 'bw' }}
      head={(page) => (page === 0 ? (
        <>
          <div className="st-kicker"><span>{m.subject.namn}</span><span>{m.grade.namn}</span><span>Arbetsområde {m.number.index} av {m.number.of}</span></div>
          <h1 className="sg-cover-title">{u.titel}</h1>
          <div className="sg-cover-names"><span>Namn</span><span className="st-line st-grow" /><span>Klass</span><span className="st-line" style={{ width: '30mm' }} /></div>
        </>
      ) : <div className="sg-next-head"><b>{m.subject.namn} · {m.grade.namn}</b><span>{u.titel}, innehåll</span></div>)}
      foot={(page) => <footer className="sg-foot"><span>{u.id} · häfte med {written.length} blad</span><span>Sida {page + 1}{total ? ` av ${total}` : ''} · skolappar.org/stigen/enhet/{u.id}</span></footer>} />
  );
}

/** The front of the teacher's part: what pupils often get wrong, what the unit builds on, the curriculum's words. */
function TeacherCover({ m, color, total, onPages }: { m: UnitPageModel; color: boolean; total: number; onPages: (n: number) => void }) {
  const u = m.unit;
  const units = useMemo<Unit[]>(() => {
    const out: Unit[] = [];
    out.push({ key: 'goals', block: 'mal', node: <section className="sg-key"><h3>Målen i arbetsområdet</h3><ul className="sg-teacher-list">{u.mal.map((g) => <li key={g.id}><b>{g.id.split('.').pop()}.</b> {g.text}</li>)}</ul></section> });
    if (u.missuppfattningar.length) out.push({ key: 'wrong', block: 'missuppfattningar', node: <section className="st-facit-block st-teacher"><h3>Vanliga missuppfattningar</h3><ul className="sg-teacher-list sg-teacher-dots">{u.missuppfattningar.map((x) => <li key={x}>{x}</li>)}</ul></section> });
    if (u.forkunskaper.length) out.push({ key: 'before', block: 'forkunskaper', node: <section className="sg-key"><h3>Bygger på</h3><ul className="sg-teacher-list sg-teacher-dots">{u.forkunskaper.map((p) => <li key={p.id}>{p.titel ? `${p.titel} (${p.id}, ${p.ak_namn.toLocaleLowerCase('sv')})` : p.id}</li>)}</ul></section> });
    out.push({
      key: 'sheets', block: 'blad',
      node: (
        <section className="sg-key">
          <h3>Bladen i undervisningsordning</h3>
          <ol className="sg-cover-list">
            {u.blad.map((b, i) => <li key={b.id}><span className="sg-cover-type">{i + 1}. {b.typ_namn}</span><span className={b.written ? '' : 'sg-cover-planned'}>{b.titel}</span><span className="sg-cover-page">{b.written ? b.status_namn : 'Planerat'}</span></li>)}
          </ol>
        </section>
      ),
    });
    if (u.laroplan.length) {
      out.push({
        key: 'curriculum', block: 'laroplan',
        node: (
          <div className="sg-source">
            {u.ref && <p><b>{u.ref.label}</b> ({u.ref.regulation}, version {u.ref.version}):</p>}
            {u.laroplan.map((p) => <blockquote key={p.id}>{p.text}</blockquote>)}
            <p>{m.which}</p>
          </div>
        ),
      });
    }
    return out;
  }, [m, u]);
  return (
    <Paged units={units} label={`${u.titel}, lärarens del`} id="hafte-larare" sheetClass="sg-facit st-older" onPages={onPages}
      attrs={{ 'data-band': '4-6', 'data-ink': color ? 'color' : 'bw' }}
      head={(page) => (page === 0 ? (
        <header className="st-facit-head">
          <div>
            <div className="st-kicker"><span>Facit och lärarstöd</span><span>{m.subject.namn}</span><span>{m.grade.namn}</span></div>
            <h1 className="st-title">{u.titel}</h1>
            <p className="st-goal-plain">{u.termin_namn ? `${u.termin_namn}terminen · ` : ''}ungefär {u.veckor} veckor · {m.written} av {u.blad.length} blad skrivna</p>
          </div>
        </header>
      ) : <div className="sg-next-head"><b>Facit · {m.subject.namn} · {m.grade.namn}</b><span>{u.titel}, fortsättning</span></div>)}
      foot={(page) => <footer className="sg-foot"><span>{u.id} · lärarens del</span><span>Sida {page + 1}{total ? ` av ${total}` : ''} · skolappar.org/stigen/enhet/{u.id}</span></footer>} />
  );
}

/** /stigen/enhet/<id>/hafte – the whole unit as a booklet: a cover with the goals, every written sheet in order; the answers print separately. */
export default function StigenBooklet() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, isLoading, error } = useQuery({ queryKey: ['stigen', 'hafte', id], queryFn: () => api.get<UnitPageModel>(`/api/stigen/enhet/${encodeURIComponent(id)}/hafte`) });
  const [count, setCount] = useState<Record<string, number>>({});
  const set = (key: string) => (n: number) => setCount((c) => (c[key] === n ? c : { ...c, [key]: n }));
  const sheets = useMemo(() => data?.sheets || [], [data]);
  const laidOut = Boolean(data) && Boolean(count.cover && count.teacher) && sheets.every((s) => count[`b:${s.id}`] && count[`f:${s.id}`]);
  const only = which(params.get('del'));
  const { printing, print } = usePrint<Which>(laidOut, which(params.get('skrivut')));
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

  const u = data.unit;
  const color = params.get('farg') === '1';
  const given = cleanSeed(params.get('s'));
  const seedOf = (i: number) => (given ? cleanSeed(`${given}${i + 1}`) : null);
  // page numbers run through the booklet: the cover first, then the sheets; the teacher's part counts for itself
  const starts: Record<string, number> = {};
  const keyStarts: Record<string, number> = {};
  let at = (count.cover || 1) + 1;
  let keyAt = (count.teacher || 1) + 1;
  for (const s of sheets) {
    starts[s.id] = at; at += count[`b:${s.id}`] || s.sidor;
    keyStarts[s.id] = keyAt; keyAt += count[`f:${s.id}`] || 1;
  }
  const total = laidOut ? at - 1 : 0;
  const keyTotal = laidOut ? keyAt - 1 : 0;
  const show = printing ?? only;
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v == null || v === '') next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };

  return (
    <div className="bv-print flex min-h-screen flex-col bg-muted/40">
      <SEO title={data.title} description={data.description} url={data.path} />
      <div className="st-print-skip"><PublicNav variant="solid" /></div>
      <SheetDefs />

      <main className="container mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <div className="st-print-skip mb-5">
          <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: data.subject.namn, path: data.subject.path }, { name: data.grade.namn, path: data.grade.path }, { name: u.titel, path: u.path }, { name: 'Häfte' }]} />
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-muted-foreground">Häfte · {data.subject.namn} · {data.grade.namn}</p>
              <h1 className="mt-1 text-3xl font-heading font-black text-balance md:text-4xl">{u.titel}</h1>
              <p className="mt-1 text-muted-foreground">
                {sheets.length ? `Framsida med målen och ${sheets.length} ${sheets.length === 1 ? 'skrivet blad' : 'skrivna blad'} i ordning` : 'Inga blad är skrivna än – häftet är bara framsidan med målen'}
                {total ? `, ${total} sidor` : ''}.{u.blad.length > sheets.length ? ` ${u.blad.length - sheets.length} planerade blad är inte skrivna än och är inte med.` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-full" onClick={() => print('hafte')} disabled={!laidOut}><Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut hela enheten</Button>
              <Button variant="outline" className="rounded-full" onClick={() => print('facit')} disabled={!laidOut}>Skriv ut facit och lärarstöd</Button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card p-4">
            <Chips label="Utskrift" value={color ? 'farg' : 'sv'} onChange={(v) => update({ farg: v === 'farg' ? '1' : null })}
              options={[{ value: 'sv', label: 'Svartvitt' }, { value: 'farg', label: 'Färg' }]} />
            <Link to={u.path} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Arbetsområdet</Link>
          </div>
          {sheets.some((s) => s.draft) && (
            <p data-draft className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950 ring-1 ring-amber-300">
              <b>{sheets.filter((s) => s.draft).length} av {sheets.length} blad är utkast</b> – inte granskade av en lärare än. Det står längst ner på varje sådant blad.
            </p>
          )}
        </div>

        <div className="sg-cols grid gap-6 lg:grid-cols-2" onClick={inner} data-booklet={u.id} data-ready={laidOut ? '1' : undefined} data-pages={total || undefined} data-key-pages={keyTotal || undefined}>
          <div className={`sg-col space-y-5 ${show === 'facit' ? 'st-print-skip' : ''}`}>
            <p className="st-print-skip -mb-3 text-sm font-bold text-muted-foreground">Elevens häfte{total ? ` – ${total} sidor` : ''}</p>
            <Cover m={data} starts={starts} total={total} color={color} onPages={set('cover')} />
            {sheets.map((s, i) => <SheetPages key={s.id} sheet={s} opts={{ color, seed: seedOf(i), firstPage: starts[s.id], bookletPages: total }} onPages={set(`b:${s.id}`)} />)}
          </div>
          <div className={`sg-col space-y-5 ${show === 'hafte' ? 'st-print-skip' : ''}`}>
            <p className="st-print-skip -mb-3 text-sm font-bold text-muted-foreground">Facit och lärarstöd – skrivs ut för sig{keyTotal ? ` – ${keyTotal} sidor` : ''}</p>
            <TeacherCover m={data} color={color} total={keyTotal} onPages={set('teacher')} />
            {sheets.map((s, i) => <KeyPages key={s.id} sheet={s} opts={{ color, seed: seedOf(i), firstPage: keyStarts[s.id], bookletPages: keyTotal }} onPages={set(`f:${s.id}`)} />)}
          </div>
        </div>
        <p className="st-print-skip mt-8 text-center text-sm text-muted-foreground">{data.paper}</p>
      </main>
      <div className="st-print-skip"><PublicFooter /></div>
    </div>
  );
}
