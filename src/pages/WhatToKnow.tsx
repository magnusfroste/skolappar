import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpenText, CalendarClock, ClipboardCheck, ExternalLink, HelpCircle, Lightbulb, Printer, Quote, Route } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { SEO } from "@/components/SEO";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import { AppThumbnail, type ThumbnailCategory } from "@/components/AppThumbnail";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import NotFound from "./NotFound";
import { appPath } from '@/lib/appPath';

/**
 * "Vad ska man kunna?" (/vad-ska-man-kunna…): what the curriculum says per subject and grade. The model comes
 * from the server (server/laroplan.mjs, the same one it renders for search engines). Three things look
 * different on purpose and never mix: the curriculum's own words (a quote, with its source), our explanation
 * (a tinted box that says it is ours) and something to do (apps, a worksheet).
 */

interface Ref { label: string; regulation: string; version: number; modified: string }
interface About { short: string; name: string; regulation: string; version: number; modified: string; valid: string; valid_short: string; publisher: string; fetched: string; url: string }
interface Source { publisher: string; title: string; url: string; updated?: string }
interface ChangeBox { title: string; points: string[]; checked: string; path: string; source: Source }
interface Point { id: string; text: string; explain?: { term: string; text: string }[] }
interface Area {
  id: string; name: string; points: Point[]; count?: number; more?: string;
  apps?: { id: string; slug?: string | null; title: string; description: string; image_url: string | null; categories?: ThumbnailCategory[] }[];
  sheets?: { id: string; title: string; subtitle: string; path: string }[];
  /** Stigen's units that take up a point of this area (server/stigen.mjs) */
  units?: { id: string; titel: string; ak_namn: string; path: string }[];
}
interface Level { step: string; heading: string; text: string[]; emphasis: string[] }
interface Block {
  year: number; kind: "single" | "levels"; heading: string; ref: Ref; explanation: string;
  text?: string[]; levels?: Level[]; between?: { step: string; text: string }[];
}
interface GradeLink { grade: number; path: string; current?: boolean }
interface Subject { code: string; name: string; slug: string; casual: string; path: string }
interface Base { path: string; title: string; description: string; h1: string; lead: string; about: About; redirect?: string }
interface GradeModel extends Base {
  kind: "grade"; subject: Subject; grade: number; stage: { id: string; label: string; grades: number[] };
  content: { heading: string; ref: Ref; areas: Area[] };
  assessed: { heading: string; blocks: Block[]; none?: string; next?: { grade: number; path: string; label: string } };
  which: { heading: string; text: string[] };
  talk: { heading: string; intro: string; questions: string[] };
  change: ChangeBox | null;
  nav: { grades: GradeLink[]; subjects: { name: string; path: string; current: boolean }[] };
}
interface SubjectModel extends Base {
  kind: "subject"; subject: Subject;
  purpose: { heading: string; ref: Ref; description: string[]; text: string[]; goals_intro: string; goals: string[]; explanation: string };
  progression: { heading: string; explanation: string; stages: { id: string; label: string; ref: Ref; grades: GradeLink[]; areas: Area[] }[] };
  assessed: { heading: string; text: string; links: { label: string; path: string }[] };
  change: ChangeBox | null;
  nav: { grades: GradeLink[]; subjects: { name: string; path: string; current: boolean }[] };
}
interface OverviewModel extends Base {
  kind: "overview"; layers: { title: string; text: string }[]; honest: string;
  subjects: { code: string; name: string; path: string; grades: GradeLink[] }[]; change: ChangeBox | null;
}
interface ChangeModel extends Base {
  kind: "change"; checked: string; summary: string[];
  facts: { id: string; title: string; status: string; text: string[]; levels?: { grades: string; name: string }[]; source: Source }[];
  grades: { title: string; intro: string; columns: string[]; rows: string[][]; note: string; source: Source };
  proposal: { label: string; text: string[]; source: Source; remiss: Source };
  sources: Source[]; now: { text: string; path: string; label: string };
}
type Model = GradeModel | SubjectModel | OverviewModel | ChangeModel;

const BASE = "/vad-ska-man-kunna";
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("sv-SE", { day: "numeric", month: "long", year: "numeric" });

// ---------- the three kinds of text ----------

/** The curriculum's own words. */
function Quoted({ children, className }: { children: ReactNode; className?: string }) {
  return <blockquote data-quote className={cn("border-l-4 border-primary/60 pl-4 text-[1.02rem] leading-relaxed text-foreground", className)}>{children}</blockquote>;
}

/** Ours: an explanation. Says so. */
function Explanation({ label = "Vår förklaring", children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div data-explanation className={cn("flex gap-2.5 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-950 ring-1 ring-amber-200 print:bg-transparent", className)}>
      <Lightbulb className="mt-0.5 h-4 w-4 flex-none text-amber-600" aria-hidden="true" />
      <p><span className="font-semibold">{label}: </span>{children}</p>
    </div>
  );
}

function SourceLine({ refTo }: { refTo: Ref }) {
  return (
    <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
      <Quote className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
      <cite className="not-italic">{refTo.label} ({refTo.regulation})</cite>
    </p>
  );
}

/** A paragraph of criteria with the words the curriculum itself sets in bold. `rest` is consumed in order. */
function withBold(text: string, rest: string[]) {
  const out: ReactNode[] = [];
  let at = 0;
  while (rest.length) {
    const word = rest[0];
    let i = text.indexOf(word, at);
    // a whole word, not a piece of one ("väl" inside "välja")
    while (i >= 0 && (/[\p{L}]/u.test(text[i - 1] || "") || /[\p{L}]/u.test(text[i + word.length] || ""))) i = text.indexOf(word, i + 1);
    if (i < 0) break;
    out.push(text.slice(at, i), <strong key={i} className="font-bold text-foreground underline decoration-primary/50 decoration-2 underline-offset-4">{word}</strong>);
    at = i + word.length;
    rest.shift();
  }
  out.push(text.slice(at));
  return out;
}

function LevelText({ level }: { level: Level }) {
  const rest = [...level.emphasis];
  return (
    <Quoted className="space-y-3 text-[0.95rem]">
      {level.text.map((t, i) => <p key={i}>{withBold(t, rest)}</p>)}
    </Quoted>
  );
}

function Change({ box }: { box: ChangeBox | null }) {
  if (!box) return null;
  return (
    <aside aria-labelledby="om-2028" className="rounded-2xl border-2 border-sky-200 bg-sky-50 p-5 text-sky-950 print:hidden md:p-6">
      <h2 id="om-2028" className="flex items-center gap-2 text-lg font-heading font-bold">
        <CalendarClock className="h-5 w-5 flex-none text-sky-700" aria-hidden="true" /> {box.title}
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed">
        {box.points.map((t) => <li key={t}>{t}</li>)}
      </ul>
      <p className="mt-3 text-sm">
        <Link to={box.path} className="font-semibold underline underline-offset-4">Vilken årskurs börjar mitt barn i 2028?</Link>
        <span className="text-sky-900/80"> · Kontrollerat {day(box.checked)} mot{" "}
          <a href={box.source.url} target="_blank" rel="noopener" className="underline underline-offset-4">{box.source.publisher}: {box.source.title}</a>
        </span>
      </p>
    </aside>
  );
}

function AboutLine({ about }: { about: About }) {
  return (
    <p className="text-sm leading-relaxed text-muted-foreground">
      Källa: {about.publisher}, {about.name} ({about.short}), {about.regulation}. Texten är hämtad {day(about.fetched)} från {about.publisher}s öppna data
      (version {about.version}, ändrad {day(about.modified)}) och är citerad ord för ord. {about.valid}{" "}
      <a href={about.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground">
        Läroplanen hos {about.publisher} <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </p>
  );
}

function Crumbs({ items }: { items: { name: string; path?: string }[] }) {
  return (
    <nav aria-label="Du är här" className="mb-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground print:hidden">
      {items.map((c, i) => (
        <span key={c.name} className="inline-flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true">›</span>}
          {c.path ? <Link to={c.path} className="underline-offset-4 hover:text-foreground hover:underline">{c.name}</Link> : <span className="text-foreground">{c.name}</span>}
        </span>
      ))}
    </nav>
  );
}

function GradePills({ grades, label }: { grades: GradeLink[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {grades.map((g) => (
        <Link key={g.grade} to={g.path} aria-current={g.current ? "page" : undefined}
          className={cn("inline-flex h-10 min-w-[3.25rem] items-center justify-center rounded-full border px-3 text-sm font-semibold transition-colors",
            g.current ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted")}>
          Åk {g.grade}
        </Link>
      ))}
    </nav>
  );
}

function Picker({ subjects, label }: { subjects: { name: string; path: string; current: boolean }[]; label: string }) {
  const navigate = useNavigate();
  return (
    <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
      <span>{label}</span>
      <select className="h-10 max-w-[15rem] rounded-full border border-border bg-card px-3 text-sm font-semibold text-foreground"
        value={subjects.find((s) => s.current)?.path} onChange={(e) => navigate(e.target.value)}>
        {subjects.map((s) => <option key={s.path} value={s.path}>{s.name}</option>)}
      </select>
    </label>
  );
}

const SectionTitle = ({ id, n, icon, children }: { id: string; n?: number; icon: ReactNode; children: ReactNode }) => (
  <h2 id={id} className="flex scroll-mt-24 items-start gap-3 text-2xl font-heading font-black text-foreground md:text-[1.7rem]">
    <span className="mt-0.5 inline-flex h-9 w-9 flex-none items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true">{n ?? icon}</span>
    <span className="text-balance">{children}</span>
  </h2>
);

// ---------- a grade ----------

function AreaCard({ area }: { area: Area }) {
  const hasToDo = (area.apps?.length || 0) > 0 || (area.sheets?.length || 0) > 0 || (area.units?.length || 0) > 0;
  return (
    <section aria-labelledby={`omrade-${area.id}`} className="rounded-2xl border border-border bg-card p-4 shadow-sm print:break-inside-avoid print:shadow-none md:p-6">
      <h3 id={`omrade-${area.id}`} className="text-lg font-heading font-bold text-foreground md:text-xl">{area.name}</h3>
      <ul className="mt-4 space-y-4">
        {area.points.map((p) => (
          <li key={p.id} className="space-y-2">
            <Quoted>{p.text}</Quoted>
            {p.explain?.map((e) => <Explanation key={e.term} label="Det betyder" className="ml-5">{e.text}</Explanation>)}
          </li>
        ))}
      </ul>
      {hasToDo && (
        <div data-todo className="mt-5 rounded-xl bg-emerald-50 p-3.5 ring-1 ring-emerald-200 print:hidden md:p-4">
          <p className="text-sm font-semibold text-emerald-950">Öva på det här</p>
          {area.apps && area.apps.length > 0 && (
            <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {area.apps.map((a) => (
                <li key={a.id}>
                  <Link to={appPath(a)} className="group block">
                    <div className="aspect-[4/3] overflow-hidden rounded-lg"><AppThumbnail title={a.title} imageUrl={a.image_url || undefined} categories={a.categories} /></div>
                    <span className="mt-1 block truncate text-sm font-medium text-emerald-950 group-hover:underline">{a.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {area.units && area.units.length > 0 && (
            <div data-stigen className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm text-emerald-950">Arbetsområden i Stigen:</span>
              {area.units.map((u) => (
                <Link key={u.id} to={u.path} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100">
                  <Route className="h-4 w-4 flex-none" aria-hidden="true" /> {u.titel} <span className="font-normal text-emerald-900/80">· {u.ak_namn.toLocaleLowerCase("sv")}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {area.sheets?.map((s) => (
              <Link key={s.id} to={s.path} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100">
                <Printer className="h-4 w-4 flex-none" aria-hidden="true" /> Skriv ut ett blad: {s.title}
              </Link>
            ))}
            {(area.count || 0) > (area.apps?.length || 0) && area.more && (
              <Link to={area.more} className="inline-flex min-h-10 items-center gap-1 rounded-full px-2 text-sm font-semibold text-emerald-900 underline underline-offset-4">
                Alla {area.count} appar <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Levels({ block }: { block: Block }) {
  const levels = block.levels || [];
  const [shown, setShown] = useState(levels[0]?.step);
  return (
    <div>
      {/* a phone shows one level at a time; from a tablet they stand side by side */}
      <div role="tablist" aria-label="Betygssteg" className="mb-3 inline-flex rounded-full border border-border bg-card p-1 md:hidden print:hidden">
        {levels.map((l) => (
          <button key={l.step} type="button" role="tab" aria-selected={shown === l.step} onClick={() => setShown(l.step)}
            className={cn("h-10 min-w-[4.5rem] rounded-full px-4 text-sm font-bold", shown === l.step ? "bg-primary text-primary-foreground" : "text-foreground")}>
            Betyget {l.step}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {levels.map((l) => (
          <div key={l.step} role="tabpanel" className={cn("rounded-2xl border border-border bg-card p-4 shadow-sm print:block print:break-inside-avoid print:shadow-none", shown === l.step ? "block" : "hidden md:block")}>
            <h4 className="mb-3 flex items-center gap-2 text-base font-heading font-bold">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-black text-primary-foreground">{l.step}</span> Betyget {l.step}
            </h4>
            <LevelText level={l} />
          </div>
        ))}
      </div>
      {block.between && block.between.length > 0 && (
        <div className="mt-4 rounded-2xl border border-border bg-card p-4">
          <p className="mb-2 text-sm font-semibold text-foreground">Betygen {block.between.map((b) => b.step).join(" och ")} har ingen egen beskrivning:</p>
          <ul className="space-y-2">
            {block.between.map((b) => <li key={b.step} className="flex gap-3"><span className="w-5 flex-none font-bold">{b.step}</span><Quoted className="text-[0.95rem]">{b.text}</Quoted></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function GradePage({ m }: { m: GradeModel }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printing]);
  const rest = printing ? "print:hidden" : "";
  return (
    <>
      <div className={rest}>
        <Crumbs items={[{ name: "Vad ska man kunna?", path: BASE }, { name: m.subject.name, path: m.subject.path }, { name: `Åk ${m.grade}` }]} />
        <h1 className="text-3xl font-heading font-black text-foreground text-balance md:text-5xl">{m.h1}</h1>
        <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>
        <div className="mt-5 flex flex-col gap-3 print:hidden">
          <GradePills grades={m.nav.grades} label={`${m.subject.name} i andra årskurser`} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Picker subjects={m.nav.subjects} label={`Annat ämne i åk ${m.grade}:`} />
            <Link to={m.subject.path} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">{m.subject.name} från åk 1 till 9</Link>
          </div>
        </div>

        {/* how to read the page: three kinds of text that never mix */}
        <ul aria-label="Så läser du sidan" className="mt-6 grid gap-2 rounded-2xl border border-border bg-card p-3 text-sm sm:grid-cols-3 print:hidden">
          <li className="flex items-center gap-2.5"><span className="h-8 w-1 flex-none rounded bg-primary/60" aria-hidden="true" /><span><b>Streck i kanten</b> = läroplanens egna ord</span></li>
          <li className="flex items-center gap-2.5"><Lightbulb className="h-5 w-5 flex-none text-amber-600" aria-hidden="true" /><span><b>Gul ruta</b> = vår förklaring</span></li>
          <li className="flex items-center gap-2.5"><span className="h-5 w-5 flex-none rounded bg-emerald-200 ring-1 ring-emerald-300" aria-hidden="true" /><span><b>Grön ruta</b> = något att öva med</span></li>
        </ul>
        {m.about.valid_short && (
          <p className="mt-3 text-sm text-muted-foreground print:hidden">
            <CalendarClock className="mr-1 inline h-4 w-4 align-[-3px]" aria-hidden="true" />
            {m.about.short} {m.about.valid_short}. <a href="#om-2028" className="font-medium text-foreground underline underline-offset-4">Vad händer sedan?</a>
          </p>
        )}

        <section className="mt-10" aria-labelledby="innehall">
          <SectionTitle id="innehall" n={1} icon={<BookOpenText className="h-5 w-5" />}>{m.content.heading}</SectionTitle>
          <SourceLine refTo={m.content.ref} />
          <Explanation className="mt-3 max-w-3xl">Det här ska undervisningen ta upp under {m.stage.label.replace("åk", "årskurs")}. Det är en lista över innehåll, inte över vad varje barn måste kunna.</Explanation>
          <div className="mt-5 space-y-5">
            {m.content.areas.map((a) => <AreaCard key={a.id} area={a} />)}
          </div>
        </section>

        <section className="mt-12" aria-labelledby="bedoms">
          <SectionTitle id="bedoms" n={2} icon={<ClipboardCheck className="h-5 w-5" />}>{m.assessed.heading}</SectionTitle>
          {m.assessed.none && m.assessed.next && (
            <Explanation className="mt-3 max-w-3xl">
              {m.assessed.none}{" "}
              <Link to={m.assessed.next.path} className="font-semibold underline underline-offset-4">{m.assessed.next.label}</Link>
            </Explanation>
          )}
          {m.assessed.blocks.map((b) => (
            <div key={b.year} className="mt-5">
              {(m.assessed.blocks.length > 1 || b.kind === "single") && <h3 className="text-lg font-heading font-bold text-foreground">{b.heading}</h3>}
              <SourceLine refTo={b.ref} />
              <Explanation className="my-3 max-w-3xl">{b.explanation}</Explanation>
              {b.kind === "single"
                ? <div className="rounded-2xl border border-border bg-card p-4 shadow-sm print:shadow-none md:p-6"><Quoted className="space-y-3">{b.text?.map((t, i) => <p key={i}>{t}</p>)}</Quoted></div>
                : <Levels block={b} />}
            </div>
          ))}
        </section>

        <section className="mt-12" aria-labelledby="vilken-arskurs">
          <SectionTitle id="vilken-arskurs" n={3} icon={<HelpCircle className="h-5 w-5" />}>{m.which.heading}</SectionTitle>
          <div className="mt-3 max-w-3xl space-y-2 rounded-2xl bg-amber-50 p-4 text-[1.02rem] leading-relaxed text-amber-950 ring-1 ring-amber-200 md:p-5">
            {m.which.text.map((t) => <p key={t}>{t}</p>)}
          </div>
        </section>
      </div>

      <section className="mt-12 rounded-2xl border-2 border-dashed border-border bg-card p-5 print:mt-0 print:border-0 print:p-0 md:p-7" aria-labelledby="samtal">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="samtal" className="text-2xl font-heading font-black text-foreground">{m.talk.heading}</h2>
          <Button variant="outline" size="sm" className="gap-2 rounded-full print:hidden" onClick={() => setPrinting(true)}>
            <Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut frågorna
          </Button>
        </div>
        <p className="mt-1 hidden text-sm print:block">{m.subject.name}, årskurs {m.grade}</p>
        <p className="mt-2 max-w-3xl text-muted-foreground print:text-black">{m.talk.intro}</p>
        <ol className="mt-4 list-decimal space-y-3 pl-6 text-[1.05rem] leading-relaxed marker:font-bold print:space-y-12">
          {m.talk.questions.map((q) => <li key={q}>{q}</li>)}
        </ol>
      </section>

      <div className={cn("mt-12 space-y-6", rest)}>
        <Change box={m.change} />
        <AboutLine about={m.about} />
        <nav aria-label={`Fler ämnen i åk ${m.grade}`} className="text-sm leading-loose text-muted-foreground print:hidden">
          Fler ämnen i åk {m.grade}:{" "}
          {m.nav.subjects.filter((s) => !s.current).map((s, i) => (
            <span key={s.path}>{i > 0 && " · "}<Link to={s.path} className="underline underline-offset-4 hover:text-foreground">{s.name}</Link></span>
          ))}
        </nav>
      </div>
    </>
  );
}

// ---------- a subject from åk 1 to 9 ----------

function SubjectPage({ m }: { m: SubjectModel }) {
  const stages = m.progression.stages;
  const names = stages[0].areas.map((a) => a.name);
  const aligned = stages.every((st) => st.areas.length === names.length && st.areas.every((a, i) => a.name === names[i]));
  const points = (a: Area) => <ul className="space-y-2.5">{a.points.map((p) => <li key={p.id}><Quoted className="text-[0.95rem]">{p.text}</Quoted></li>)}</ul>;
  return (
    <>
      <Crumbs items={[{ name: "Vad ska man kunna?", path: BASE }, { name: m.subject.name }]} />
      <h1 className="text-3xl font-heading font-black text-foreground text-balance md:text-5xl">{m.h1}</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>
      <div className="mt-5 flex flex-col gap-3">
        <GradePills grades={m.nav.grades} label="Välj årskurs" />
        <Picker subjects={m.nav.subjects} label="Annat ämne:" />
      </div>

      <section className="mt-10" aria-labelledby="syfte">
        <SectionTitle id="syfte" icon={<BookOpenText className="h-5 w-5" />}>{m.purpose.heading}</SectionTitle>
        <SourceLine refTo={m.purpose.ref} />
        <div className="mt-4 max-w-3xl space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm md:p-6">
          <Quoted className="space-y-3">{m.purpose.description.map((t) => <p key={t}>{t}</p>)}</Quoted>
          <Quoted>
            <p>{m.purpose.goals_intro}</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">{m.purpose.goals.map((g) => <li key={g}>{g}</li>)}</ul>
          </Quoted>
          <Explanation>{m.purpose.explanation}</Explanation>
        </div>
      </section>

      <section className="mt-12" aria-labelledby="progression">
        <SectionTitle id="progression" icon={<ArrowRight className="h-5 w-5" />}>{m.progression.heading}</SectionTitle>
        <Explanation className="mt-3 max-w-3xl">{m.progression.explanation}</Explanation>
        {aligned ? (
          <div className="mt-5 space-y-5">
            <div className="sticky top-16 z-10 hidden grid-cols-3 gap-4 rounded-xl bg-background/95 py-2 backdrop-blur lg:grid">
              {stages.map((st) => <p key={st.id} className="px-4 text-sm font-bold uppercase tracking-wide text-primary">{st.label}</p>)}
            </div>
            {names.map((name, i) => (
              <section key={name} className="rounded-2xl border border-border bg-card p-4 shadow-sm md:p-6">
                <h3 className="text-lg font-heading font-bold md:text-xl">{name}</h3>
                <div className="mt-4 grid gap-5 lg:grid-cols-3 lg:gap-4">
                  {stages.map((st) => (
                    <div key={st.id}>
                      <p className="mb-2 text-sm font-bold uppercase tracking-wide text-primary lg:hidden">{st.label}</p>
                      {points(st.areas[i])}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={cn("mt-5 grid gap-5 lg:gap-4", stages.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3")}>
            {stages.map((st) => (
              <section key={st.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm md:p-5">
                <h3 className="text-sm font-bold uppercase tracking-wide text-primary">{st.label}</h3>
                {st.areas.map((a) => (
                  <div key={a.id} className="mt-4">
                    <h4 className="mb-2 font-heading font-bold">{a.name}</h4>
                    {points(a)}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-1">{stages.map((st) => <SourceLine key={st.id} refTo={st.ref} />)}</div>
      </section>

      <section className="mt-12" aria-labelledby="nar-bedoms">
        <SectionTitle id="nar-bedoms" icon={<ClipboardCheck className="h-5 w-5" />}>{m.assessed.heading}</SectionTitle>
        <p className="mt-3 max-w-3xl leading-relaxed text-muted-foreground">{m.assessed.text}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {m.assessed.links.map((l) => (
            <Link key={l.path} to={l.path} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold hover:bg-muted">
              {l.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>

      <div className="mt-12 space-y-6">
        <Change box={m.change} />
        <AboutLine about={m.about} />
      </div>
    </>
  );
}

// ---------- the overview ----------

function OverviewPage({ m }: { m: OverviewModel }) {
  const navigate = useNavigate();
  const [subject, setSubject] = useState(m.subjects.find((s) => s.code === "MA")?.code || m.subjects[0].code);
  const [grade, setGrade] = useState(3);
  const go = () => { const s = m.subjects.find((x) => x.code === subject); const g = s?.grades.find((x) => x.grade === grade); if (g) navigate(g.path); };
  return (
    <>
      <h1 className="text-4xl font-heading font-black text-foreground md:text-6xl">{m.h1}</h1>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>

      <form className="mt-6 flex flex-col gap-3 rounded-2xl border-2 border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-end md:p-5" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">Ämne
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className="h-12 rounded-xl border border-border bg-card px-3 text-base font-medium">
            {m.subjects.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold sm:w-40">Årskurs
          <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} className="h-12 rounded-xl border border-border bg-card px-3 text-base font-medium">
            {m.subjects[0].grades.map((g) => <option key={g.grade} value={g.grade}>Åk {g.grade}</option>)}
          </select>
        </label>
        <Button type="submit" size="lg" className="h-12 rounded-full px-7">Visa <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
      </form>

      <ol className="mt-8 grid gap-3 md:grid-cols-3">
        {m.layers.map((l, i) => (
          <li key={l.title} className="rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-2 font-heading font-bold"><span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-sm text-primary">{i + 1}</span>{l.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{l.text}</p>
          </li>
        ))}
      </ol>
      <Explanation label="Bra att veta" className="mt-4 max-w-3xl">{m.honest}</Explanation>

      <section className="mt-10" aria-labelledby="alla-amnen">
        <h2 id="alla-amnen" className="text-2xl font-heading font-black">Alla ämnen och årskurser</h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {m.subjects.map((s) => (
            <li key={s.code} className="rounded-2xl border border-border bg-card p-4">
              <Link to={s.path} className="font-heading text-lg font-bold underline-offset-4 hover:underline">{s.name}</Link>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {s.grades.map((g) => (
                  <Link key={g.grade} to={g.path} aria-label={`${s.name} åk ${g.grade}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-sm font-semibold hover:border-primary hover:bg-primary hover:text-primary-foreground">{g.grade}</Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12 space-y-6">
        <Change box={m.change} />
        <AboutLine about={m.about} />
      </div>
    </>
  );
}

// ---------- 2028 ----------

function ChangePage({ m }: { m: ChangeModel }) {
  const src = (s: Source) => (
    <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
      Källa: {s.publisher}, {s.title} <ExternalLink className="h-3 w-3" aria-hidden="true" />
    </a>
  );
  return (
    <>
      <Crumbs items={[{ name: "Vad ska man kunna?", path: BASE }, { name: "2028" }]} />
      <h1 className="text-3xl font-heading font-black text-foreground text-balance md:text-5xl">{m.h1}</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">{m.lead}</p>
      <div className="mt-6 max-w-3xl rounded-2xl border-2 border-sky-200 bg-sky-50 p-5 text-sky-950">
        <p className="font-heading font-bold">Kort</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">{m.summary.map((t) => <li key={t}>{t}</li>)}</ul>
        <p className="mt-3 text-sm text-sky-900/80">Uppgifterna är kontrollerade {day(m.checked)}.</p>
      </div>

      <section className="mt-10 max-w-3xl" aria-labelledby="tabell">
        <h2 id="tabell" className="text-2xl font-heading font-black">{m.grades.title}</h2>
        <p className="mt-2 leading-relaxed text-muted-foreground">{m.grades.intro}</p>
        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
          <table className="w-full text-left text-[0.98rem]">
            <thead className="bg-muted text-sm">
              <tr>{m.grades.columns.map((c) => <th key={c} scope="col" className="px-3 py-3 font-bold md:px-5">{c}</th>)}</tr>
            </thead>
            <tbody>
              {m.grades.rows.map((r) => (
                <tr key={r[0]} className="border-t border-border">
                  <th scope="row" className="px-3 py-3 font-medium md:px-5">{r[0]}</th>
                  <td className="px-3 py-3 font-bold text-primary md:px-5"><ArrowRight className="mr-1.5 inline h-4 w-4 align-[-2px]" aria-hidden="true" />{r[1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 leading-relaxed text-muted-foreground">{m.grades.note}</p>
        <p className="mt-1">{src(m.grades.source)}</p>
      </section>

      <div className="mt-10 max-w-3xl space-y-5">
        {m.facts.map((f) => (
          <section key={f.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <p className="mb-1.5 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-900">{f.status}</p>
            <h2 className="text-xl font-heading font-bold">{f.title}</h2>
            <div className="mt-2 space-y-2 leading-relaxed text-foreground">{f.text.map((t) => <p key={t}>{t}</p>)}</div>
            {f.levels && (
              <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
                {f.levels.map((l) => <li key={l.grades} className="flex items-center gap-2"><span className="inline-flex h-8 min-w-[3.25rem] items-center justify-center rounded-full bg-primary/10 px-2 font-bold text-primary">{l.grades}</span>{l.name}</li>)}
              </ul>
            )}
            <p className="mt-3">{src(f.source)}</p>
          </section>
        ))}

        <section className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-5 text-amber-950">
          <p className="mb-1.5 inline-block rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide">{m.proposal.label}</p>
          <h2 className="text-xl font-heading font-bold">Vad kommer att stå i de nya kursplanerna?</h2>
          <div className="mt-2 space-y-2 leading-relaxed">{m.proposal.text.map((t) => <p key={t}>{t}</p>)}</div>
          <p className="mt-3 text-sm">
            <a href={m.proposal.remiss.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 underline underline-offset-4">Läs förslagen hos {m.proposal.remiss.publisher} <ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-xl font-heading font-bold">Vad gäller nu?</h2>
          <p className="mt-2 leading-relaxed">{m.now.text}</p>
          <Button asChild className="mt-4 rounded-full"><Link to={m.now.path}>{m.now.label} <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" /></Link></Button>
        </section>
      </div>
    </>
  );
}

export default function WhatToKnow() {
  const { pathname, hash } = useLocation();
  const path = pathname.replace(/\/+$/, "");
  const sub = path.slice(BASE.length);
  const { data, isLoading, error } = useQuery({ queryKey: ["laroplan", sub], queryFn: () => api.get<Model>(`/api/laroplan${sub}`) });

  // a link to a part of the page (…#bedoms) lands there once the page is filled
  useEffect(() => {
    if (!data || !hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [data, hash]);

  if (error) return <NotFound />;
  if (data?.redirect) return <Navigate to={data.redirect} replace />;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {data && <SEO title={data.title} description={data.description} url={data.path} />}
      <div className="print:hidden"><PublicNav variant="solid" /></div>
      <main className={cn("container mx-auto w-full flex-1 px-4 py-8 md:py-12 print:max-w-none print:p-0", data?.kind === "subject" ? "max-w-6xl" : "max-w-4xl")}>
        {isLoading || !data ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="h-5 w-full max-w-2xl" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : data.kind === "grade" ? <GradePage m={data} />
          : data.kind === "subject" ? <SubjectPage m={data} />
            : data.kind === "overview" ? <OverviewPage m={data} />
              : <ChangePage m={data} />}
      </main>
      <div className="print:hidden"><PublicFooter /></div>
    </div>
  );
}
