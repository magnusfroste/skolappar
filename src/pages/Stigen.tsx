import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BookOpenText, CheckCircle2, CircleDashed, Flag, GraduationCap, Printer, Route as RouteIcon, TriangleAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { SEO } from '@/components/SEO';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { Button } from '@/components/ui/button';
import { Kotten } from '@/components/Kotten';
import { Skeleton } from '@/components/ui/skeleton';
import { typeIcon } from '@/components/stigen/icons';
import { Bar, Crumbs, Ours, Quoted, SourceLine, STIGEN, StatusBadge } from '@/components/stigen/ui';
import type {
  CoverageModel, Counts, GradeModel, OverviewModel, SheetLine, StigenModel, SubjectModel, UnitModel, UnitPageModel,
} from '@/components/stigen/types';
import NotFound from './NotFound';

/**
 * Stigen (/stigen…): the study plan from förskoleklass to year 9 – subjects, a subject's years, a year's
 * units on a timeline, a unit with its sheets, and how far the writing has come. The models come from the
 * server (server/stigen.mjs, the same ones it renders for search engines); the sheets themselves are drawn
 * by StigenSheet and StigenBooklet. Nothing here is stored about anyone: goals are ticked off on paper.
 */

const written = (c: Counts) => `${c.skrivna} av ${c.totalt} blad skrivna`;
const areas = (n: number) => `${n} ${n === 1 ? 'arbetsområde' : 'arbetsområden'}`;
const weeks = (n: number) => `${n} ${n === 1 ? 'vecka' : 'veckor'}`;
const Card = ({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) => (
  <section className={cn('rounded-2xl border border-border bg-card p-4 shadow-sm md:p-6', className)} {...rest}>{children}</section>
);

function Pills({ grades, label }: { grades: { ak: string; namn: string; path: string | null; current: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {grades.map((g) => (g.path ? (
        <Link key={g.ak} to={g.path} aria-current={g.current ? 'page' : undefined}
          className={cn('inline-flex h-10 min-w-[2.75rem] items-center justify-center rounded-full border px-3 text-sm font-semibold transition-colors',
            g.current ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted')}>
          {g.ak === 'F' ? 'F' : `Åk ${g.ak}`}
        </Link>
      ) : (
        <span key={g.ak} title="Ingen plan än" className="inline-flex h-10 min-w-[2.75rem] items-center justify-center rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground/70">
          {g.ak === 'F' ? 'F' : `Åk ${g.ak}`}
        </span>
      )))}
    </nav>
  );
}

function Picker({ subjects, label }: { subjects: { namn: string; path: string; current: boolean }[]; label: string }) {
  const navigate = useNavigate();
  return (
    <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
      <span>{label}</span>
      <select className="h-10 max-w-[15rem] rounded-full border border-border bg-card px-3 text-sm font-semibold text-foreground"
        value={subjects.find((s) => s.current)?.path ?? ''} onChange={(e) => navigate(e.target.value)}>
        {!subjects.some((s) => s.current) && <option value="" disabled>Välj ämne</option>}
        {subjects.map((s) => <option key={s.path} value={s.path}>{s.namn}</option>)}
      </select>
    </label>
  );
}

// ---------- /stigen ----------

function Overview({ m }: { m: OverviewModel }) {
  const planned = m.subjects.filter((s) => s.planned);
  return (
    <>
      <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-sm font-bold text-primary"><RouteIcon className="h-4 w-4" aria-hidden="true" /> Studieplan och arbetsblad, F–9</p>
      <h1 className="mt-3 text-4xl font-heading font-black text-foreground md:text-6xl">{m.h1}</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>
      <div className="mt-5 flex max-w-3xl items-center gap-3" data-kotten>
        <Kotten mood="gillar" className="h-16 w-16 flex-none md:h-20 md:w-20" title="Kotten" />
        <p className="relative rounded-2xl bg-primary/10 px-4 py-3 text-[1rem] font-semibold leading-relaxed text-foreground">{m.kotten}</p>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <p data-draft className="flex gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-[0.95rem] leading-relaxed text-amber-950 ring-1 ring-amber-300">
          <TriangleAlert className="mt-0.5 h-5 w-5 flex-none text-amber-600" aria-hidden="true" /><span>{m.draft}</span>
        </p>
        <p className="flex gap-2.5 rounded-xl bg-card px-4 py-3 text-[0.95rem] leading-relaxed ring-1 ring-border">
          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden="true" /><span>{m.paper}</span>
        </p>
      </div>
      <p className="mt-4 text-[0.95rem] leading-relaxed text-muted-foreground">
        {m.aim}{' '}
        {m.totals.totalt > 0 && m.totals.skrivna === m.totals.totalt
          ? <>Just nu: <b className="text-foreground">{m.totals.totalt}</b> blad i {areas(m.totals.enheter)}.{' '}</>
          : <>Just nu: <b className="text-foreground">{m.totals.skrivna}</b> av {m.totals.totalt} planerade blad är skrivna, i {areas(m.totals.enheter)}.{' '}</>}
        <Link to={m.coverage.path} className="font-semibold text-primary underline underline-offset-4">{m.coverage.label}</Link>
      </p>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground" data-feedback>
        {m.feedback.text}{' '}
        <a href={m.feedback.href} className="font-semibold text-primary underline underline-offset-4">{m.feedback.label}</a>
</p>

      {/* from a tablet: one row per subject, one column per year */}
      <div className="mt-8 hidden overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:block">
        <table className="w-full table-fixed border-collapse text-sm" data-matrix>
          <caption className="sr-only">Ämnen som rader, årskurser som kolumner. Varje ruta är ett års bok i ämnet.</caption>
          <thead>
            <tr className="bg-muted/60">
              <th scope="col" className="w-[9.5rem] px-3 py-2.5 text-left font-bold lg:w-44">Ämne</th>
              {m.grades.map((g) => <th key={g.ak} scope="col" className="px-1 py-2.5 text-center font-bold" title={g.long}>{g.ak === 'F' ? 'F' : <><span className="hidden lg:inline">Åk </span>{g.ak}</>}</th>)}
            </tr>
          </thead>
          <tbody>
            {m.subjects.map((s) => (
              <tr key={s.kod} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-left align-middle font-semibold leading-tight">
                  <Link to={s.path} className={cn('underline-offset-4 hover:underline', s.planned ? 'text-foreground' : 'text-muted-foreground')}>{s.namn}</Link>
                </th>
                {s.cells.map((c, i) => (
                  <td key={m.grades[i].ak} className="p-1 align-middle">
                    {!c ? <span className="block h-[3.25rem]" aria-label="Ämnet läses inte den här årskursen" />
                      : c.path ? (
                        <Link to={c.path} data-book className="group flex h-[3.25rem] flex-col justify-between rounded-lg border border-primary/30 bg-primary/5 px-1.5 py-1 text-center transition-colors hover:border-primary hover:bg-primary/10"
                          title={`${s.namn}, ${m.grades[i].long.toLocaleLowerCase('sv')}: ${areas(c.enheter)}, ${c.skrivna} av ${c.totalt} blad skrivna${c.granskade ? `, ${c.granskade} granskade` : ''}`}>
                          <span className="text-[0.7rem] font-bold leading-tight text-foreground">{c.enheter} omr.</span>
                          <span className="text-[0.68rem] leading-tight text-muted-foreground">{c.skrivna}/{c.totalt} blad</span>
                          <Bar done={c.skrivna} of={c.totalt} className="h-1" label={`${c.skrivna} av ${c.totalt} blad skrivna`} />
                        </Link>
                      ) : <span className="flex h-[3.25rem] items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground/60" title="Ingen plan än">–</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 hidden text-sm text-muted-foreground md:block">
        En ruta är ett års bok i ämnet: antal arbetsområden och hur många av bladen som är skrivna. Streckad ruta = ingen plan än. Tom plats = ämnet läses inte då.
      </p>

      {/* on a phone: one card per subject with its years */}
      <ul className="mt-8 space-y-3 md:hidden">
        {m.subjects.map((s) => (
          <li key={s.kod} className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
            <div className="flex items-baseline justify-between gap-2">
              <Link to={s.path} className="text-lg font-heading font-bold underline-offset-4 hover:underline">{s.namn}</Link>
              {!s.planned && <span className="text-xs text-muted-foreground">ingen plan än</span>}
            </div>
            {s.planned && (
              <ul className="mt-2.5 grid grid-cols-5 gap-1.5">
                {s.cells.map((c, i) => c && (
                  <li key={m.grades[i].ak}>
                    {c.path ? (
                      <Link to={c.path} data-book className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg border border-primary/30 bg-primary/5 px-1.5">
                        <span className="text-sm font-bold leading-none">{c.ak === 'F' ? 'F' : `Åk ${c.ak}`}</span>
                        <span className="text-[0.65rem] leading-none text-muted-foreground">{c.skrivna}/{c.totalt}</span>
                        <Bar done={c.skrivna} of={c.totalt} className="h-1" />
                      </Link>
                    ) : <span className="flex h-12 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground/60">{c.ak === 'F' ? 'F' : c.ak}</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground md:hidden">Siffrorna är skrivna blad av planerade. Streckad ruta = ingen plan än.</p>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <Card><h2 className="flex items-center gap-2 font-heading text-lg font-bold"><Flag className="h-5 w-5 text-primary" aria-hidden="true" /> Mål och milstolpar</h2><p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">Varje arbetsområde har några få mål i elevens ord – ”Jag kan …” – och varje år har milstolpar. Bladen säger vilket mål de övar.</p></Card>
        <Card><h2 className="flex items-center gap-2 font-heading text-lg font-bold"><Printer className="h-5 w-5 text-primary" aria-hidden="true" /> Blad att skriva ut</h2><p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">Teori, övning, laboration, diagnos. Ett blad i taget eller hela arbetsområdet som häfte, med facit och lärarstöd på egna sidor. Svartvitt, A4.</p></Card>
        <Card><h2 className="flex items-center gap-2 font-heading text-lg font-bold"><BookOpenText className="h-5 w-5 text-primary" aria-hidden="true" /> Läroplanen i botten</h2><p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">Varje arbetsområde pekar på det centrala innehåll det tar upp, citerat ord för ord. <Link to="/vad-ska-man-kunna" className="font-semibold text-primary underline underline-offset-4">Vad ska man kunna?</Link></p></Card>
      </div>
      {planned.length < m.subjects.length && (
        <p className="mt-6 text-sm text-muted-foreground">Ämnen utan plan än: {m.subjects.filter((s) => !s.planned).map((s) => s.namn).join(', ')}.</p>
      )}
    </>
  );
}

// ---------- /stigen/<ämne> ----------

function Subject({ m }: { m: SubjectModel }) {
  return (
    <>
      <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: m.subject.namn }]} />
      <h1 className="text-3xl font-heading font-black text-balance md:text-5xl">{m.h1}</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>
      <div className="mt-5 flex flex-col gap-3">
        <Pills grades={m.nav.grades} label={`${m.subject.namn} per årskurs`} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Picker subjects={m.nav.subjects} label="Annat ämne:" />
          {m.laroplan_path && <Link to={m.laroplan_path} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">Vad säger läroplanen om {m.subject.namn.toLocaleLowerCase('sv')}?</Link>}
        </div>
      </div>
      {!m.planned ? (
        <p className="mt-8 rounded-2xl border-2 border-dashed border-border bg-card p-6 text-lg leading-relaxed">Det finns ingen plan för {m.subject.namn.toLocaleLowerCase('sv')} än. <Link to={`${STIGEN}/tackning`} className="font-semibold text-primary underline underline-offset-4">Hur långt har vi kommit?</Link></p>
      ) : (
        <>
          {m.ide && <Ours label="Tanken med planen" className="mt-6 max-w-3xl">{m.ide}</Ours>}
          <p className="mt-4 text-sm text-muted-foreground">{areas(m.totals.enheter)} · {m.totals.skrivna} av {m.totals.totalt} blad skrivna</p>
          <ol className="relative mt-6 space-y-5 border-l-2 border-primary/25 pl-5 md:pl-8">
            {m.years.map((y) => (
              <li key={y.ak} className="relative">
                <span className="absolute -left-[1.9rem] top-5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-primary bg-background text-[0.65rem] font-black text-primary md:-left-[2.65rem]" aria-hidden="true">{y.ak}</span>
                <Card>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="text-2xl font-heading font-black"><Link to={y.path} className="underline-offset-4 hover:underline">{y.namn}</Link></h2>
                    <p className="text-sm text-muted-foreground">{areas(y.enheter)} · {weeks(y.veckor)} · {written(y.blad)}</p>
                  </div>
                  <Bar done={y.blad.skrivna} of={y.blad.totalt} className="mt-2" />
                  {y.oversikt && <p className="mt-3 leading-relaxed">{y.oversikt}</p>}
                  {y.milstolpar.length > 0 && (
                    <div className="mt-3">
                      <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-muted-foreground"><Flag className="h-4 w-4" aria-hidden="true" /> Milstolpar</h3>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[0.95rem] leading-relaxed">{y.milstolpar.map((t) => <li key={t}>{t}</li>)}</ul>
                    </div>
                  )}
                  <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                    {y.units.map((u, i) => (
                      <li key={u.id}>
                        <Link to={u.path} className="group flex h-full items-start gap-3 rounded-xl border border-border bg-background px-3 py-2.5 hover:border-primary/50">
                          <span className="mt-0.5 inline-flex h-6 w-6 flex-none items-center justify-center rounded-full bg-primary/10 text-xs font-black text-primary">{i + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold leading-snug group-hover:underline">{u.titel}</span>
                            <span className="block text-xs text-muted-foreground">{u.termin_namn ? `${u.termin_namn} · ` : ''}{u.veckor} v. · {u.blad.skrivna}/{u.blad.totalt} blad</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                  <Link to={y.path} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">Hela {y.namn.toLocaleLowerCase('sv')} med mål och blad <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                </Card>
              </li>
            ))}
          </ol>
          {m.missing.length > 0 && <p className="mt-6 text-sm text-muted-foreground">Ingen plan än för: {m.missing.map((g) => g.namn.toLocaleLowerCase('sv')).join(', ')}.</p>}
        </>
      )}
    </>
  );
}

// ---------- sheets of a unit ----------

function SheetRow({ b, n, goals }: { b: SheetLine; n: number; goals: UnitModel['mal'] }) {
  const Icon = typeIcon(b.typ);
  const trains = b.mal.map((id) => goals.findIndex((g) => g.id === id) + 1).filter((x) => x > 0);
  return (
    <li data-sheet={b.id} data-written={b.written ? '1' : '0'} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2.5', b.written ? 'border-border bg-card' : 'border-dashed border-border bg-transparent')}>
      <span className="w-5 flex-none text-right text-sm font-bold tabular-nums text-muted-foreground">{n}</span>
      <span className={cn('inline-flex h-9 w-9 flex-none items-center justify-center rounded-full', b.written ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')} title={b.typ_namn}><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1 basis-40">
        {b.written && b.path
          ? <Link to={b.path} className="block font-semibold leading-snug underline-offset-4 hover:underline">{b.titel}</Link>
          : <span className="block font-medium leading-snug text-muted-foreground">{b.titel}</span>}
        <span className="block text-xs text-muted-foreground">
          {b.typ_namn}{trains.length ? ` · mål ${trains.join(', ')}` : ''} · {b.id}
        </span>
      </span>
      <StatusBadge status={b.status} name={b.written ? b.status_namn : 'Planerat – inte skrivet'} />
      {b.written && b.path && (
        <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-3">
          <Link to={`${b.path}?skrivut=blad`} aria-label={`Skriv ut bladet ${b.titel}`}><Printer className="h-3.5 w-3.5" aria-hidden="true" /> Skriv ut bladet</Link>
        </Button>
      )}
    </li>
  );
}

function Goals({ goals, className }: { goals: UnitModel['mal']; className?: string }) {
  return (
    <ol className={cn('space-y-1.5', className)}>
      {goals.map((g, i) => (
        <li key={g.id} className="flex items-start gap-2.5 leading-snug">
          <span className="mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded border-2 border-primary/70 text-[0.65rem] font-black text-primary" aria-hidden="true">{i + 1}</span>
          <span className="font-medium">{g.text}</span>
        </li>
      ))}
    </ol>
  );
}

// ---------- /stigen/<ämne>/ak-<n> ----------

function Grade({ m }: { m: GradeModel }) {
  return (
    <>
      <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: m.subject.namn, path: m.subject.path }, { name: m.ak_namn }]} />
      <h1 className="text-3xl font-heading font-black text-balance md:text-5xl">{m.h1}</h1>
      {m.lead && <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>}
      <div className="mt-5 flex flex-col gap-3">
        <Pills grades={m.nav.grades} label={`${m.subject.namn} i andra årskurser`} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Picker subjects={m.nav.subjects} label="Annat ämne:" />
          {m.laroplan_path && <Link to={m.laroplan_path} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">Läroplanen för {m.subject.namn.toLocaleLowerCase('sv')} i {m.ak_namn.toLocaleLowerCase('sv')}</Link>}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{areas(m.units.length)} · {weeks(m.veckor)} · {written(m.blad)}{m.blad.granskade ? ` · ${m.blad.granskade} granskade` : ''}</p>
      <Bar done={m.blad.skrivna} of={m.blad.totalt} className="mt-2 max-w-md" />

      {(m.milstolpar.length > 0 || m.criteria) && (
        <Card className="mt-8" aria-labelledby="milstolpar">
          <h2 id="milstolpar" className="flex items-center gap-2 text-xl font-heading font-black"><Flag className="h-5 w-5 text-primary" aria-hidden="true" /> Milstolpar efter {m.ak_namn.toLocaleLowerCase('sv')}</h2>
          {m.milstolpar.length > 0 && <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed">{m.milstolpar.map((t) => <li key={t}>{t}</li>)}</ul>}
          {m.criteria && (
            <div className="mt-5 border-t border-border pt-4">
              {m.criteria.text ? (
                <>
                  <h3 className="font-heading text-lg font-bold">{m.criteria.heading}</h3>
                  {m.criteria.ref && <SourceLine refTo={m.criteria.ref} />}
                  <Quoted className="mt-3 space-y-2.5 text-[0.95rem]">{m.criteria.text.map((t) => <p key={t}>{t}</p>)}</Quoted>
                  {m.criteria.explanation && <Ours className="mt-3">{m.criteria.explanation}</Ours>}
                </>
              ) : m.criteria.none && <Ours>{m.criteria.none}</Ours>}
              {m.criteria.more && <Link to={m.criteria.more.path} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">{m.criteria.more.label} <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
            </div>
          )}
        </Card>
      )}
      <Ours label="Vårt val" className="mt-4 max-w-3xl">{m.which}</Ours>

      <h2 className="mt-10 text-2xl font-heading font-black">Året, arbetsområde för arbetsområde</h2>
      <ol className="relative mt-5 space-y-5 border-l-2 border-primary/25 pl-5 md:pl-8" data-timeline>
        {m.units.map((u, i) => (
          <li key={u.id} className="relative">
            <span className="absolute -left-[1.9rem] top-5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-primary bg-background text-xs font-black text-primary md:-left-[2.65rem]" aria-hidden="true">{i + 1}</span>
            <Card data-unit={u.id}>
              <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {u.weeks && <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">Vecka {u.weeks.from}{u.weeks.to > u.weeks.from ? `–${u.weeks.to}` : ''}</span>}
                {u.termin_namn && <span>{u.termin_namn}terminen</span>}
                <span>{u.veckor} {u.veckor === 1 ? 'vecka' : 'veckor'}</span>
              </p>
              <h3 className="mt-2 text-xl font-heading font-black md:text-2xl"><Link to={u.path} className="underline-offset-4 hover:underline">{u.titel}</Link></h3>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {(['utprovad', 'granskad', 'utkast', 'planerad'] as const).filter((s) => u.counts[s] > 0).map((s) => (
                  <StatusBadge key={s} status={s} name={`${u.counts[s]} ${{ utprovad: 'utprovade', granskad: 'granskade', utkast: 'utkast', planerad: 'planerade' }[s]}`} />
                ))}
              </div>
              <h4 className="mt-4 text-sm font-bold uppercase tracking-wide text-muted-foreground">Mål</h4>
              <Goals goals={u.mal} className="mt-1.5" />
              {u.laroplan.length > 0 && (
                <details className="mt-4 rounded-xl bg-muted/50 px-3.5 py-2.5">
                  <summary className="cursor-pointer text-sm font-semibold">Läroplanens centrala innehåll som området tar upp ({u.laroplan.length})</summary>
                  <div className="mt-2.5 space-y-2.5">
                    {u.laroplan.map((p) => <Quoted key={p.id} className="text-[0.95rem]">{p.text}</Quoted>)}
                    <SourceLine refTo={u.ref} />
                  </div>
                </details>
              )}
              {u.forkunskaper.length > 0 && (
                <p className="mt-3 text-sm text-muted-foreground">Bygger på: {u.forkunskaper.map((p, k) => (
                  <span key={p.id}>{k > 0 && ', '}{p.path ? <Link to={p.path} className="font-semibold text-primary underline-offset-4 hover:underline">{p.titel}</Link> : p.id}</span>
                ))}</p>
              )}
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Bladen i ordning">
                {u.blad.map((b) => {
                  const Icon = typeIcon(b.typ);
                  const inner = <><Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" /><span className="truncate">{b.titel}</span></>;
                  return (
                    <li key={b.id} className="max-w-full">
                      {b.written && b.path
                        ? <Link to={b.path} title={`${b.typ_namn} · ${b.status_namn}`} className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3 text-sm font-medium hover:border-primary/60">{inner}</Link>
                        : <span title={`${b.typ_namn} · planerat, inte skrivet`} className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground">{inner}</span>}
                    </li>
                  );
                })}
              </ul>
              <Link to={u.path} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">Arbetsområdet med alla blad <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </Card>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">Heldragen kant = bladet är skrivet. Streckad kant = planerat, inte skrivet än.</p>

      <nav aria-label="Årskursen före och efter" className="mt-8 flex flex-wrap justify-between gap-3">
        {m.prev ? <Button asChild variant="outline" className="rounded-full"><Link to={m.prev.path}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" /> {m.prev.namn}</Link></Button> : <span />}
        {m.next && <Button asChild variant="outline" className="rounded-full"><Link to={m.next.path}>{m.next.namn} <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" /></Link></Button>}
      </nav>
    </>
  );
}

// ---------- /stigen/enhet/<id> ----------

function UnitPage({ m }: { m: UnitPageModel }) {
  const u = m.unit;
  return (
    <>
      <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: m.subject.namn, path: m.subject.path }, { name: m.grade.namn, path: m.grade.path }, { name: u.titel }]} />
      <p className="text-sm font-bold text-muted-foreground">Arbetsområde {m.number.index} av {m.number.of} · {u.id}</p>
      <h1 className="mt-1 text-3xl font-heading font-black text-balance md:text-5xl">{m.h1}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{m.lead}</p>
      {m.written === 0 && <p className="mt-5 max-w-2xl rounded-2xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground" data-unwritten>Inga blad i arbetsområdet är skrivna än. Planen nedan visar vilka som ska komma – häftet går att skriva ut när de första bladen finns.</p>}
      {m.written > 0 && <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button asChild className="gap-2 rounded-full">
          <Link to={`${m.booklet_path}?skrivut=hafte`}><Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut hela enheten</Link>
        </Button>
        <Button asChild variant="outline" className="rounded-full"><Link to={`${m.booklet_path}?skrivut=facit`}>Skriv ut facit och lärarstöd</Link></Button>
        <Link to={m.booklet_path} className="px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline">Titta på häftet först</Link>
      </div>}
      {m.written > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          Häftet har en framsida med målen att bocka av och {m.written} {m.written === 1 ? 'skrivet blad' : 'skrivna blad'}.
          {u.blad.length > m.written ? ` ${u.blad.length - m.written} blad är planerade men inte skrivna, och är inte med.` : ''}
        </p>
      )}

      <div className="mt-8 grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <Card aria-labelledby="mal">
          <h2 id="mal" className="flex items-center gap-2 text-xl font-heading font-black"><Flag className="h-5 w-5 text-primary" aria-hidden="true" /> Målen</h2>
          <Goals goals={u.mal} className="mt-3 text-[1.02rem]" />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{m.paper}</p>
          {u.forkunskaper.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Bygger på</h3>
              <ul className="mt-1.5 space-y-1">
                {u.forkunskaper.map((p) => (
                  <li key={p.id}>{p.path ? <Link to={p.path} className="font-semibold text-primary underline-offset-4 hover:underline">{p.titel}</Link> : <span className="text-muted-foreground">{p.id}</span>}{p.ak_namn ? <span className="text-sm text-muted-foreground"> · {p.ak_namn.toLocaleLowerCase('sv')}</span> : null}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        {u.missuppfattningar.length > 0 && (
          <Card className="border-amber-200 bg-amber-50/60" aria-labelledby="fel">
            <h2 id="fel" className="flex items-center gap-2 text-xl font-heading font-black text-amber-950"><GraduationCap className="h-5 w-5 text-amber-700" aria-hidden="true" /> Till läraren: vanliga missuppfattningar</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed text-amber-950">{u.missuppfattningar.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="mt-3 text-sm text-amber-900/80">Bladens ”Vem har rätt?” och diagnoser är byggda för att få fram dem.</p>
          </Card>
        )}
      </div>

      <section className="mt-10" aria-labelledby="blad">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="blad" className="text-2xl font-heading font-black">Bladen i undervisningsordning</h2>
          <p className="text-sm text-muted-foreground">{m.written} av {u.blad.length} skrivna</p>
        </div>
        <ol className="mt-4 space-y-2">{u.blad.map((b, i) => <SheetRow key={b.id} b={b} n={i + 1} goals={u.mal} />)}</ol>
      </section>

      {u.laroplan.length > 0 && (
        <section className="mt-10 max-w-3xl" aria-labelledby="laroplan">
          <h2 id="laroplan" className="flex items-center gap-2 text-2xl font-heading font-black"><BookOpenText className="h-6 w-6 text-primary" aria-hidden="true" /> Det här säger läroplanen</h2>
          <SourceLine refTo={u.ref} />
          <div className="mt-3 space-y-3">{u.laroplan.map((p) => <Quoted key={p.id}>{p.text}</Quoted>)}</div>
          <Ours label="Vårt val" className="mt-4">{m.which}</Ours>
        </section>
      )}

      <nav aria-label="Arbetsområdet före och efter" className="mt-10 grid gap-3 sm:grid-cols-2">
        {m.prev ? (
          <Link to={m.prev.path} className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:border-primary/50">
            <ArrowLeft className="h-5 w-5 flex-none text-primary" aria-hidden="true" />
            <span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">Före</span><span className="block truncate font-semibold group-hover:underline">{m.prev.titel}</span></span>
          </Link>
        ) : <span className="hidden sm:block" />}
        {m.next && (
          <Link to={m.next.path} className="group flex min-w-0 items-center justify-end gap-3 rounded-2xl border border-border bg-card p-4 text-right hover:border-primary/50">
            <span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">Sedan</span><span className="block truncate font-semibold group-hover:underline">{m.next.titel}</span></span>
            <ArrowRight className="h-5 w-5 flex-none text-primary" aria-hidden="true" />
          </Link>
        )}
      </nav>
    </>
  );
}

// ---------- /stigen/tackning ----------

function Tile({ n, label, hint }: { n: number; label: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-3xl font-heading font-black tabular-nums">{n.toLocaleString('sv-SE')}</p>
      <p className="font-semibold">{label}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Coverage({ m }: { m: CoverageModel }) {
  const t = m.totals;
  const th = 'px-2.5 py-2.5 text-right font-bold first:text-left [&:nth-child(2)]:text-left';
  const td = 'px-2.5 py-2 text-right tabular-nums';
  return (
    <>
      <Crumbs items={[{ name: 'Stigen', path: STIGEN }, { name: 'Hur långt har vi kommit?' }]} />
      <h1 className="text-3xl font-heading font-black text-balance md:text-5xl">{m.h1}</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4" data-totals>
        <Tile n={t.totalt} label="blad i planerna" hint={areas(t.enheter)} />
        <Tile n={t.skrivna} label="skrivna" hint={`${t.planerad} återstår att skriva`} />
        <Tile n={t.granskade} label="granskade av en lärare" hint={`${t.utkast} är utkast`} />
        <Tile n={t.utprovade} label="utprovade i en klass" />
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {m.legend.map((l) => <li key={l.status} className="flex items-center gap-2"><StatusBadge status={l.status} name={l.namn} /><span className="text-muted-foreground">{l.text}</span></li>)}
      </ul>

      <section className="mt-10" aria-labelledby="tabell">
        <h2 id="tabell" className="text-2xl font-heading font-black">Per ämne och årskurs</h2>
        {m.rows.length === 0 ? <p className="mt-3 text-muted-foreground">Ingen plan är skriven än.</p> : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[44rem] border-collapse text-sm" data-coverage>
              <thead className="bg-muted/60">
                <tr>
                  <th scope="col" className={th}>Ämne</th><th scope="col" className={th}>Årskurs</th><th scope="col" className={th}>Områden</th>
                  <th scope="col" className={th}>Planerade blad</th><th scope="col" className={th}>Skrivna</th><th scope="col" className={th}>Granskade</th><th scope="col" className={th}>Utprovade</th>
                  <th scope="col" className={th} title="Mål som inget skrivet blad övar än">Mål utan skrivet blad</th><th scope="col" className={th} title="Figurer som bara är beskrivna">Bilder att rita</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r) => (
                  <tr key={`${r.amne}${r.ak}`} className="border-t border-border">
                    <th scope="row" className="px-2.5 py-2 text-left font-semibold">{r.amne_namn}</th>
                    <td className="px-2.5 py-2 text-left"><Link to={r.path} className="font-semibold text-primary underline-offset-4 hover:underline">{r.ak_namn}</Link></td>
                    <td className={td}>{r.enheter}</td>
                    <td className={td}>{r.totalt}</td>
                    <td className={td}><span className="inline-flex items-center justify-end gap-2">{r.skrivna}<Bar done={r.skrivna} of={r.totalt} className="w-14" /></span></td>
                    <td className={td}>{r.granskade}</td>
                    <td className={td}>{r.utprovade}</td>
                    <td className={td}>{r.mal_utan_skrivet_blad} <span className="text-muted-foreground">av {r.mal}</span></td>
                    <td className={td}>{r.rita}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/40 font-bold">
                  <th scope="row" colSpan={2} className="px-2.5 py-2 text-left">Alla</th>
                  <td className={td}>{t.enheter}</td><td className={td}>{t.totalt}</td><td className={td}>{t.skrivna}</td><td className={td}>{t.granskade}</td><td className={td}>{t.utprovade}</td>
                  <td className={td}>{t.mal_utan_skrivet_blad} <span className="font-normal text-muted-foreground">av {t.mal}</span></td><td className={td}>{t.rita}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-2 text-sm text-muted-foreground">Siffrorna räknas ur filerna varje gång servern startar – ingen skriver in dem för hand.</p>
      </section>

      <div className="mt-10 grid gap-5 lg:grid-cols-2">
        <Card aria-labelledby="utan-plan">
          <h2 id="utan-plan" className="flex items-center gap-2 text-xl font-heading font-black"><CircleDashed className="h-5 w-5 text-primary" aria-hidden="true" /> Det som inte har en plan än</h2>
          <h3 className="mt-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">Ämnen utan plan ({m.subjects_without_plan.length})</h3>
          <p className="mt-1 leading-relaxed">{m.subjects_without_plan.length ? m.subjects_without_plan.map((s) => s.namn).join(', ') : 'Alla ämnen har en plan.'}</p>
          <h3 className="mt-4 text-sm font-bold uppercase tracking-wide text-muted-foreground">Årskurser som saknas i ämnen med plan</h3>
          {m.grades_without_plan.length ? (
            <ul className="mt-1 space-y-1">{m.grades_without_plan.map((s) => <li key={s.kod}><Link to={s.path} className="font-semibold text-primary underline-offset-4 hover:underline">{s.namn}</Link>: {s.ak.map((a) => (a === 'F' ? 'F' : `åk ${a}`)).join(', ')}</li>)}</ul>
          ) : <p className="mt-1">Inga.</p>}
        </Card>

        <Card aria-labelledby="mal-utan">
          <h2 id="mal-utan" className="flex items-center gap-2 text-xl font-heading font-black"><Flag className="h-5 w-5 text-primary" aria-hidden="true" /> Mål utan skrivet blad ({m.goals_without_sheet.length})</h2>
          {m.goals_without_sheet.length ? (
            <ul className="mt-3 max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
              {m.goals_without_sheet.map((g) => (
                <li key={g.id} className="leading-snug">
                  <span className="font-medium">{g.text}</span>
                  <span className="block text-sm text-muted-foreground"><Link to={g.unit.path} className="font-semibold text-primary underline-offset-4 hover:underline">{g.unit.titel}</Link> · {g.unit.ak_namn.toLocaleLowerCase('sv')} · {g.planned ? 'ett blad är planerat' : 'inget blad i planen'}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3">Alla mål har minst ett skrivet blad.</p>}
        </Card>
      </div>

      <section className="mt-10" aria-labelledby="punkter">
        <h2 id="punkter" className="flex items-center gap-2 text-2xl font-heading font-black"><BookOpenText className="h-6 w-6 text-primary" aria-hidden="true" /> Läroplanens punkter utan arbetsområde</h2>
        <p className="mt-2 max-w-3xl text-muted-foreground">Centralt innehåll i {m.curriculum} som inget arbetsområde pekar på än, för de ämnen som har en plan.</p>
        {m.points.length === 0 ? <p className="mt-3">Inget ämne har en plan än.</p> : (
          <ul className="mt-4 space-y-2">
            {m.points.map((p) => (
              <li key={`${p.amne}${p.stage}`}>
                <details className="rounded-2xl border border-border bg-card px-4 py-3">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-semibold">{p.amne_namn}, {p.stage_namn}</span>
                    <span className="text-sm text-muted-foreground">{p.covered} av {p.total} punkter har ett arbetsområde</span>
                    <Bar done={p.covered} of={p.total} className="w-24" />
                  </summary>
                  {p.missing.length ? (
                    <div className="mt-3 space-y-2.5">
                      <SourceLine refTo={p.ref} />
                      {p.missing.map((x) => <Quoted key={x.id} className="text-[0.95rem]">{x.text}</Quoted>)}
                    </div>
                  ) : <p className="mt-3 text-sm">Alla punkter har ett arbetsområde.</p>}
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-10 grid gap-5 lg:grid-cols-2">
        <Card aria-labelledby="rita">
          <h2 id="rita" className="text-xl font-heading font-black">Bilder som återstår att rita ({m.figures.length})</h2>
          {m.figures.length ? (
            <ul className="mt-3 max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
              {m.figures.map((f, i) => (
                <li key={`${f.blad}${i}`} className="leading-snug">
                  <Link to={f.path} className="font-semibold text-primary underline-offset-4 hover:underline">{f.titel}</Link> <span className="text-sm text-muted-foreground">({f.blad}){f.caption ? ` · ${f.caption}` : ''}</span>
                  <span className="block text-sm text-muted-foreground">{f.rita ? `Ska visa: ${f.rita}` : `Kan inte visas: ${f.error}`}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3">Alla figurer i de skrivna bladen är ritade.</p>}
        </Card>
        <Card aria-labelledby="faktakoll">
          <h2 id="faktakoll" className="text-xl font-heading font-black">Blad där faktakollen inte är gjord ({m.unchecked.length})</h2>
          {m.unchecked.length ? (
            <ul className="mt-3 max-h-[26rem] space-y-1.5 overflow-y-auto pr-1">
              {m.unchecked.map((b) => <li key={b.id}>{b.path ? <Link to={b.path} className="font-semibold text-primary underline-offset-4 hover:underline">{b.titel}</Link> : b.titel} <span className="text-sm text-muted-foreground">({b.id}, {b.typ_namn.toLocaleLowerCase('sv')})</span></li>)}
            </ul>
          ) : <p className="mt-3">Inget skrivet blad väntar på faktakoll.</p>}
        </Card>
      </div>

      {m.problems.length > 0 && (
        <Card className="mt-5 border-red-200 bg-red-50/60" aria-labelledby="fel-i-filer">
          <h2 id="fel-i-filer" className="flex items-center gap-2 text-xl font-heading font-black text-red-950"><TriangleAlert className="h-5 w-5 text-red-700" aria-hidden="true" /> Fel i filerna ({m.problems.length})</h2>
          <ul className="mt-3 space-y-1 text-sm text-red-950">{m.problems.map((p, i) => <li key={i}><span className="font-mono">{p.where}</span>: {p.text}</li>)}</ul>
        </Card>
      )}
      <p className="mt-6 text-sm text-muted-foreground">Formatets regler kontrolleras av <span className="font-mono text-xs">{m.checker}</span>, som körs med testerna.</p>
    </>
  );
}

// ---------- the page ----------

const apiPath = (path: string) => {
  const rest = path.slice(STIGEN.length).split('/').filter(Boolean);
  if (!rest.length) return '/api/stigen';
  if (rest[0] === 'tackning' && rest.length === 1) return '/api/stigen/tackning';
  if (rest[0] === 'enhet' && rest.length === 2) return `/api/stigen/enhet/${encodeURIComponent(rest[1])}`;
  if (rest.length <= 2) return `/api/stigen/amne/${rest.map(encodeURIComponent).join('/')}`;
  return null;
};

export default function Stigen() {
  const { pathname, hash } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  const from = apiPath(path);
  const { data, isLoading, error } = useQuery({ queryKey: ['stigen', from], queryFn: () => api.get<StigenModel>(from || ''), enabled: Boolean(from) });

  useEffect(() => {
    if (!data || !hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [data, hash]);

  if (error || !from) return <NotFound />;
  if (data?.redirect) return <Navigate to={data.redirect} replace />;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {data && <SEO title={data.title} description={data.description} url={data.path} />}
      <PublicNav variant="solid" />
      <main className={cn('container mx-auto w-full flex-1 px-4 py-8 md:py-12', data?.kind === 'overview' || data?.kind === 'coverage' ? 'max-w-6xl' : 'max-w-4xl')}>
        {isLoading || !data ? (
          <div className="space-y-4"><Skeleton className="h-12 w-3/4" /><Skeleton className="h-5 w-full max-w-2xl" /><Skeleton className="h-64 w-full" /></div>
        ) : data.kind === 'overview' ? <Overview m={data} />
          : data.kind === 'subject' ? <Subject m={data} />
            : data.kind === 'grade' ? <Grade m={data} />
              : data.kind === 'unit' ? <UnitPage m={data} />
                : data.kind === 'coverage' ? <Coverage m={data} />
                  : <NotFoundInline />}
      </main>
      <PublicFooter />
    </div>
  );
}

const NotFoundInline = () => <p className="text-lg">Sidan finns inte. <Link to={STIGEN} className="font-semibold text-primary underline underline-offset-4">Till Stigen</Link></p>;
