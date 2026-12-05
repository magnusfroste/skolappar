import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Maximize2, ShieldCheck, Square, X, Activity, Lightbulb } from "lucide-react";
import { format } from "date-fns";
import { sv } from "date-fns/locale";
import { Helmet } from "react-helmet";
import { PublicNav } from "@/components/PublicNav";
import { AppThumbnail } from "@/components/AppThumbnail";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { endLesson, forgetLesson, getLessonView, lessonCode, pupilPath, showCode, type LessonAppCounts } from "@/lib/klass";

const POLL_MS = 4000;

/** The teacher's key: from #nyckel=… (or an old ?nyckel=…, moved into the fragment at once). */
function useTeacherKey(): string {
  const [key] = useState(() => {
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("nyckel");
    const search = new URLSearchParams(window.location.search);
    const fromQuery = search.get("nyckel");
    if (fromQuery) {
      search.delete("nyckel");
      const rest = search.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}#nyckel=${encodeURIComponent(fromQuery)}`);
    }
    return fromHash || fromQuery || "";
  });
  return key;
}

/** /klass/<code>#nyckel=<key> – the class's sums, live; never a pupil. */
export default function ClassTeacher() {
  const { code: raw } = useParams();
  const code = lessonCode(raw) || "";
  const key = useTeacherKey();
  const queryClient = useQueryClient();
  const [projector, setProjector] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ending, setEnding] = useState(false);

  const { data, error, isLoading } = useQuery({
    queryKey: ["lesson-view", code],
    queryFn: () => getLessonView(code, key),
    enabled: Boolean(code && key),
    retry: false,
    refetchInterval: (q) => (q.state.data && !q.state.data.active ? false : POLL_MS),
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!projector) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setProjector(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projector]);

  const joinUrl = `${window.location.origin}${pupilPath(code)}`;
  const joinShown = `${window.location.host}/k`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the address bar has it too */ }
  };

  const end = async () => {
    if (!window.confirm("Avsluta lektionen? Eleverna kan inte skicka fler resultat till den.")) return;
    setEnding(true);
    try {
      const view = await endLesson(code, key);
      queryClient.setQueryData(["lesson-view", code], view);
      forgetLesson(code);
    } finally {
      setEnding(false);
    }
  };

  const status = error instanceof ApiError ? error.status : null;
  if (!code || !key || status === 403 || status === 404) {
    return (
      <Shell>
        <div className="mx-auto max-w-xl rounded-3xl bg-card p-8 text-center shadow-playful">
          <h1 className="font-heading text-2xl font-bold">
            {status === 404 || !code ? "Lektionen finns inte" : "Den här sidan är lärarens"}
          </h1>
          <p className="mt-3 text-muted-foreground">
            {status === 404 || !code
              ? "Den kan ha avslutats för mer än ett dygn sedan – då är siffrorna raderade."
              : "Lärarvyn öppnas med länken du fick när du startade lektionen."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {code && status !== 404 && <Button asChild variant="outline" className="rounded-full"><Link to={pupilPath(code)}>Elevernas sida</Link></Button>}
            <Button asChild className="rounded-full"><Link to="/klass">Starta en lektion</Link></Button>
          </div>
        </div>
      </Shell>
    );
  }

  const ends = data ? new Date(data.ends_at) : null;
  const deleted = ends ? new Date(ends.getTime() + 24 * 3600_000) : null;
  const when = (d: Date) => format(d, "d MMM 'kl.' HH:mm", { locale: sv });

  return (
    <Shell>
      <div className={`grid gap-6 ${data && !data.active ? "" : "lg:grid-cols-[22rem_1fr]"}`}>
        {/* What the class needs to join – big enough for the board; gone when the lesson is over */}
        {!(data && !data.active) && <aside className="self-start rounded-3xl bg-card p-6 text-center shadow-playful lg:sticky lg:top-24">
          <p className="text-sm font-medium text-muted-foreground">Gå till <strong className="text-foreground">{joinShown}</strong> och skriv</p>
          <p className="mt-1 font-mono text-5xl font-black tracking-widest" aria-label={`Koden är ${code.split("").join(" ")}`}>{showCode(code)}</p>
          <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3">
            <QRCodeSVG value={joinUrl} size={200} level="M" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">eller skanna koden med plattan</p>
          <div className="mt-4 grid gap-2">
            <Button className="h-11 gap-2 rounded-full" onClick={() => setProjector(true)}>
              <Maximize2 className="h-4 w-4" /> Visa på projektorn
            </Button>
            <Button variant="outline" className="h-11 gap-2 rounded-full" onClick={copyLink}>
              <Copy className="h-4 w-4" /> {copied ? "Kopierad!" : "Kopiera lärarlänken"}
            </Button>
          </div>
        </aside>}

        <section aria-labelledby="klassen">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 id="klassen" className="font-heading text-3xl font-black">{data && !data.active ? "Lektionen är slut" : "Klassen just nu"}</h1>
              {data && (
                <p className="text-sm text-muted-foreground">
                  {data.active ? <>Pågår till {when(ends!)} · uppdateras var fjärde sekund</> : <>Avslutad · siffrorna raderas {when(deleted!)}</>}
                </p>
              )}
            </div>
            {data?.active && (
              <Button variant="outline" className="gap-2 rounded-full" onClick={end} disabled={ending}>
                <Square className="h-4 w-4" /> Avsluta lektionen
              </Button>
            )}
          </div>

          <p className="mt-4 flex items-start gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm">
            <ShieldCheck className="mt-0.5 h-5 w-5 flex-none text-primary" />
            <span>Eleverna loggar inte in och lämnar inga uppgifter. Du ser bara hur klassen gör tillsammans – inte vem som gjort vad.</span>
          </p>

          {isLoading && <p className="mt-6 text-muted-foreground">Hämtar lektionen …</p>}
          {error && status !== 403 && status !== 404 && <p className="mt-6 text-destructive">Kunde inte hämta siffrorna just nu. Försöker igen …</p>}

          <ul className="mt-6 grid gap-4 xl:grid-cols-2">
            {data?.apps.map((a) => <AppCounts key={a.id} app={a} live={data.active} />)}
          </ul>
        </section>
      </div>

      {projector && (
        <div role="dialog" aria-modal="true" aria-label="Koden till lektionen" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-[3vh] bg-white p-6 text-center text-neutral-900">
          <button type="button" onClick={() => setProjector(false)} className="absolute right-4 top-4 rounded-full p-3 hover:bg-neutral-100" aria-label="Stäng">
            <X className="h-8 w-8" />
          </button>
          <p className="text-[4vh] font-semibold">Gå till <strong>{joinShown}</strong> och skriv</p>
          <p className="font-mono text-[16vh] font-black leading-none tracking-widest">{showCode(code)}</p>
          <QRCodeSVG value={joinUrl} size={512} level="M" style={{ width: "min(48vh, 80vw)", height: "min(48vh, 80vw)" }} />
          <p className="text-[2.6vh] text-neutral-500">Ingen inloggning. Inget om dig sparas.</p>
        </div>
      )}
    </Shell>
  );
}

function AppCounts({ app, live }: { app: LessonAppCounts; live: boolean }) {
  const finished = app.rounds_started ? Math.round((app.rounds_done / app.rounds_started) * 100) : null;
  return (
    <li className="rounded-3xl bg-card p-5 shadow-playful">
      <div className="flex items-center gap-3">
        <AppThumbnail title={app.title} imageUrl={app.image_url || undefined} categories={app.categories} className="h-12 w-12 flex-none rounded-xl" />
        <h2 className="min-w-0 flex-1 truncate font-heading text-xl font-bold">{app.title}</h2>
        {live && <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${app.events_last_minute ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" : "bg-muted text-muted-foreground"}`}
          title="Händelser från appen den senaste minuten (inte antal elever)"
        >
          <Activity className="h-4 w-4" /> {app.events_last_minute} senaste minuten
        </span>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Öppnad" value={app.opened} />
        <Stat label="Omgångar påbörjade" value={app.rounds_started} />
        <Stat label="Omgångar klara" value={app.rounds_done} sub={finished !== null ? `${finished} %` : undefined} />
        <Stat label="Medelresultat" value={app.average_result !== null ? `${app.average_result}\u00a0%` : "–"} sub={app.average_result === null && app.rounds_done > 0 ? "från 3 klara" : undefined} />
      </dl>
      <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
        <Lightbulb className="h-4 w-4" /> {app.hints} {app.hints === 1 ? "ledtråd" : "ledtrådar"} använda
      </p>
      {!app.reports_rounds && (
        <p className="mt-2 text-xs text-muted-foreground">Den här appen berättar inte om sina omgångar ännu – du ser hur många gånger den öppnats.</p>
      )}
    </li>
  );
}

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-muted/60 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-nowrap font-heading text-2xl font-black tabular-nums 2xl:text-3xl">{value}</dd>
      {sub && <dd className="text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-hero">
      {/* one class's page: never indexed, and no canonical that would name another page */}
      <Helmet>
        <title>Klassläget | Skolappar</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <PublicNav variant="solid" />
      <main className="container mx-auto px-4 py-8">{children}</main>
    </div>
  );
}
