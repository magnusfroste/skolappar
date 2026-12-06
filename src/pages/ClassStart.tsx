import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Plus, Search, ShieldCheck, Users, X, QrCode, BarChart3 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import { AppThumbnail } from "@/components/AppThumbnail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApps, type App } from "@/hooks/useApps";
import { ApiError } from "@/lib/api";
import { savedLessons, saveLesson, showCode, startLesson, teacherPath } from "@/lib/klass";

const MAX_APPS = 12;

/** /klass – a teacher picks apps and starts a lesson. No account, no e-mail. */
export default function ClassStart() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<App[]>([]);
  const wanted = params.get("app");
  const preset = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: apps = [], isLoading } = useApps({ search: search.trim() || undefined, sort: "recommended", klass: true });
  const { data: all = [] } = useApps({ sort: "recommended", klass: true });
  const mine = useMemo(() => savedLessons(), []);

  // an app's page links here with ?app=<id>: it is picked from the start
  const pickedIds = new Set(picked.map((a) => a.id));
  useEffect(() => {
    if (preset.current || !wanted || !all.length) return;
    preset.current = true;
    const a = all.find((x) => x.id === wanted);
    if (a) setPicked((p) => (p.length ? p : [a]));
  }, [wanted, all]);

  const toggle = (a: App) => {
    setError(null);
    setPicked((p) => (p.some((x) => x.id === a.id) ? p.filter((x) => x.id !== a.id) : p.length >= MAX_APPS ? p : [...p, a]));
  };

  const start = async () => {
    if (!picked.length) return;
    setBusy(true);
    setError(null);
    try {
      const lesson = await startLesson(picked.map((a) => a.id));
      saveLesson({ code: lesson.code, key: lesson.key, ends_at: lesson.ends_at, titles: lesson.apps.map((a) => a.title) });
      navigate(teacherPath(lesson.code, lesson.key));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? "Många lektioner har startats härifrån den senaste timmen. Vänta en stund och försök igen." : "Det gick inte att starta lektionen. Försök igen.");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-hero flex flex-col">
      <SEO
        title="Klassläget"
        description="Starta en lektion med Skolappars appar och se hur klassen gör – live, utan inloggning och utan att något om eleverna sparas."
        url="/klass"
      />
      <PublicNav variant="solid" />

      <main className="flex-1 container mx-auto max-w-5xl px-4 py-8 md:py-12">
        <header className="text-center max-w-2xl mx-auto">
          <h1 className="text-4xl md:text-5xl font-heading font-black leading-tight">Klassläget</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Ge klassen en app och se hur det går – live. Utan inloggning, utan konton.
          </p>
        </header>

        <ol className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            [Plus, "Välj appar", "En eller flera, för det ni arbetar med."],
            [QrCode, "Visa koden", "Eleverna skannar QR-koden eller skriver koden på skolappar.org/k."],
            [BarChart3, "Följ klassen", "Omgångar, resultat och ledtrådar för hela klassen, medan de spelar."],
          ].map(([Icon, title, text], i) => {
            const I = Icon as typeof Plus;
            return (
              <li key={i} className="rounded-2xl bg-card/80 p-4 shadow-playful">
                <div className="flex items-center gap-2 font-heading font-bold">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary"><I className="h-4 w-4" /></span>
                  {i + 1}. {title as string}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{text as string}</p>
              </li>
            );
          })}
        </ol>

        <p className="mt-6 flex items-start gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm">
          <ShieldCheck className="mt-0.5 h-5 w-5 flex-none text-primary" />
          <span>
            <strong>Eleverna loggar inte in och lämnar inga uppgifter.</strong> Du ser bara hur klassen gör tillsammans – inte vem som gjort vad.
            Lektionen gäller i 12 timmar och siffrorna raderas ett dygn efter att den är slut. <Link to="/integritet#klasslaget" className="underline underline-offset-4">Så fungerar det</Link>
          </span>
        </p>

        {mine.length > 0 && (
          <section className="mt-8" aria-labelledby="mina">
            <h2 id="mina" className="font-heading text-xl font-bold">Dina pågående lektioner</h2>
            <p className="text-sm text-muted-foreground">Sparade bara i den här webbläsaren.</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {mine.map((l) => (
                <li key={l.code}>
                  <Link to={teacherPath(l.code, l.key)} className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 shadow-playful hover:bg-muted">
                    <span className="font-mono font-bold tracking-wider">{showCode(l.code)}</span>
                    <span className="max-w-[16rem] truncate text-sm text-muted-foreground">{l.titles.join(", ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-10 grid gap-6 lg:grid-cols-[1fr_20rem]" aria-labelledby="valj">
          <div>
            <h2 id="valj" className="font-heading text-2xl font-bold">Välj appar</h2>
            <p className="mt-1 text-sm text-muted-foreground">Här finns apparna som berättar om sina omgångar, så att du ser klassens resultat.</p>
            <div className="relative mt-3">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Sök: klockan, plus, engelska …"
                className="h-12 pl-10 text-base"
                aria-label="Sök bland apparna"
              />
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {isLoading && <li className="text-muted-foreground">Hämtar appar …</li>}
              {!isLoading && apps.length === 0 && <li className="text-muted-foreground">Ingen app matchar sökningen.</li>}
              {apps.slice(0, 40).map((a) => {
                const on = pickedIds.has(a.id);
                const subject = a.categories.find((c) => c.type === "subject")?.name;
                const age = a.categories.find((c) => c.type === "age")?.name;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => toggle(a)}
                      aria-pressed={on}
                      className={`flex w-full items-center gap-3 rounded-2xl border-2 p-2 pr-3 text-left transition-colors ${on ? "border-primary bg-primary/10" : "border-transparent bg-card/80 hover:bg-card"}`}
                    >
                      <AppThumbnail title={a.title} imageUrl={a.image_url} categories={a.categories} className="h-14 w-14 flex-none rounded-xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{a.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[subject, age].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-full ${on ? "bg-primary text-primary-foreground" : "border border-border"}`}>
                        {on ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4 text-muted-foreground" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <aside className="lg:sticky lg:top-24 self-start rounded-3xl bg-card p-5 shadow-playful">
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold"><Users className="h-5 w-5 text-primary" /> Lektionen</h2>
            {picked.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Välj minst en app.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {picked.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 rounded-xl bg-muted/60 py-1.5 pl-3 pr-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium">{a.title}</span>
                    <button type="button" onClick={() => toggle(a)} aria-label={`Ta bort ${a.title}`} className="rounded-full p-1.5 hover:bg-background">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {picked.length >= MAX_APPS && <p className="mt-2 text-xs text-muted-foreground">Högst {MAX_APPS} appar per lektion.</p>}
            <Button size="lg" className="mt-4 h-12 w-full rounded-full shadow-playful-lg" disabled={!picked.length || busy} onClick={start}>
              {busy ? "Startar …" : "Starta lektionen"}
            </Button>
            {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
            <p className="mt-3 text-xs text-muted-foreground">
              Ingen inloggning och ingen e-post. Du får en länk till lärarvyn – spara den om du vill komma tillbaka.
            </p>
          </aside>
        </section>

        <p className="mt-10 text-center text-sm text-muted-foreground">
          Bygger du appar? Med <Link to="/bygg#kodsnutten" className="underline underline-offset-4">kodsnutten</Link> får din app klassläget på köpet.
        </p>
      </main>

      <PublicFooter />
    </div>
  );
}
