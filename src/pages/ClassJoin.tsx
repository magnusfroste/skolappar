import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Helmet } from "react-helmet";
import { ArrowRight, Play } from "lucide-react";
import { AppThumbnail } from "@/components/AppThumbnail";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { getLesson, lessonCode, playUrl, pupilPath, showCode } from "@/lib/klass";
import kottenMark from "@/assets/kotten-mark.svg";

/** /k and /k/<code> – the pupils' page: big buttons to the lesson's apps. Nothing about the pupil is saved. */
export default function ClassJoin() {
  const { code: raw } = useParams();
  const code = raw ? lessonCode(raw) : null;
  const { data, error, isLoading } = useQuery({
    queryKey: ["lesson", code],
    queryFn: () => getLesson(code!),
    enabled: Boolean(code),
    retry: false,
  });
  const missing = Boolean(raw) && (!code || (error instanceof ApiError && error.status === 404));

  return (
    <div className="min-h-screen bg-gradient-hero flex flex-col">
      <Helmet>
        <title>{code ? "Lektionens appar" : "Gå med i lektionen"} | Skolappar</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <header className="container mx-auto flex items-center gap-2 px-4 py-4">
        <img src={kottenMark} alt="" className="h-9 w-9" />
        <span className="font-heading text-xl font-bold">Skolappar</span>
        {data && <span className="ml-auto rounded-full bg-card px-3 py-1 font-mono text-sm font-bold tracking-wider shadow-playful">{showCode(data.code)}</span>}
      </header>

      <main className="container mx-auto flex-1 max-w-3xl px-4 pb-10">
        {!raw || missing ? (
          <CodeForm missing={missing} />
        ) : isLoading ? (
          <p className="mt-16 text-center text-lg text-muted-foreground">Hämtar lektionen …</p>
        ) : error || !data ? (
          <p className="mt-16 text-center text-lg">Det gick inte att hämta lektionen. Prova igen om en stund.</p>
        ) : !data.active ? (
          <div className="mt-12 rounded-3xl bg-card p-8 text-center shadow-playful">
            <h1 className="font-heading text-3xl font-black">Lektionen är slut</h1>
            <p className="mt-3 text-lg text-muted-foreground">Fråga din lärare om en ny kod.</p>
          </div>
        ) : (
          <>
            <h1 className="mt-4 text-center font-heading text-3xl font-black md:text-4xl">
              {data.apps.length === 1 ? "Tryck för att börja!" : "Välj en app!"}
            </h1>
            <ul className={`mt-6 grid gap-4 ${data.apps.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {data.apps.map((a) => (
                <li key={a.id}>
                  <a
                    href={playUrl(a.url, data.code)}
                    className="flex min-h-[6rem] items-center gap-4 rounded-3xl bg-card p-4 shadow-playful-lg transition-transform active:scale-[0.98] hover:bg-card/90"
                  >
                    <AppThumbnail title={a.title} imageUrl={a.image_url || undefined} categories={a.categories} className="h-20 w-20 flex-none rounded-2xl" />
                    <span className="min-w-0 flex-1 font-heading text-2xl font-bold leading-tight">{a.title}</span>
                    <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Play className="h-7 w-7 fill-current" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="mt-10 text-center text-sm text-muted-foreground">
          Du behöver inte logga in. Inget om dig sparas – läraren ser bara hur hela klassen gör.
        </p>
      </main>
    </div>
  );
}

function CodeForm({ missing }: { missing: boolean }) {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = lessonCode(value);
    if (!c) { setWrong(true); return; }
    navigate(pupilPath(c));
  };
  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-md rounded-3xl bg-card p-6 text-center shadow-playful md:p-8">
      <h1 className="font-heading text-3xl font-black">Skriv koden</h1>
      <p className="mt-2 text-muted-foreground">Koden som läraren visar på tavlan.</p>
      {missing && <p role="alert" className="mt-3 font-medium text-destructive">Den koden hittade vi inte. Titta en gång till!</p>}
      <label htmlFor="kod" className="sr-only">Koden</label>
      <input
        id="kod"
        value={value}
        onChange={(e) => { setValue(e.target.value.toUpperCase()); setWrong(false); }}
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={8}
        placeholder="ABC 234"
        className="mt-5 h-20 w-full rounded-2xl border-2 border-input bg-background text-center font-mono text-4xl font-black tracking-[0.3em] placeholder:text-muted-foreground/40 focus:border-primary focus:outline-none"
      />
      {wrong && <p role="alert" className="mt-2 text-sm text-destructive">Koden har sex tecken.</p>}
      <Button type="submit" size="lg" className="mt-5 h-14 w-full gap-2 rounded-full text-lg shadow-playful-lg">
        Gå med <ArrowRight className="h-5 w-5" />
      </Button>
    </form>
  );
}
