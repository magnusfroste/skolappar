import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, Clock, Info, MousePointerClick, Sparkles, Star } from "lucide-react";
import { api } from "@/lib/api";
import { SEO } from "@/components/SEO";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import { AppThumbnail } from "@/components/AppThumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import { appPath } from '@/lib/appPath';

/**
 * "Skolappar i siffror" (/siffror): anonymous figures – the model comes from the server
 * (server/siffror.mjs), which hides small numbers and rounds the rest down. The site links here only
 * once an admin turns it on (setting stats_public); until then the page works for anyone with the address.
 */

interface Num { key: string; label: string; value: number | null }
interface Week { week: string; label: string; opens: number | null; rounds: number | null; minutes: number | null }
interface TopApp { id: string; slug?: string | null; title: string; image_url: string | null }
interface Top { slug: string; name: string; apps: TopApp[] }
interface Cover { key: string; label: string; value: number; of?: number }
interface Model {
  title: string; description: string; path: string; open: boolean; period: string;
  numbers: Num[]; weeks: Week[]; top: Top[]; top_min: number; coverage: Cover[]; method: string[];
}

const fmt = (n: number | null) => (n == null ? "under 10" : n.toLocaleString("sv-SE"));
const ICONS: Record<string, typeof Star> = { rounds: Star, minutes: Clock, opens: MousePointerClick, apps: Sparkles };

function Bars({ weeks }: { weeks: Week[] }) {
  // the bar shows what is played; opens where no app reports rounds yet
  const key: "rounds" | "opens" = weeks.some((w) => (w.rounds ?? 0) > 0) ? "rounds" : "opens";
  const max = Math.max(1, ...weeks.map((w) => w[key] ?? 0));
  if (weeks.every((w) => w[key] == null)) return <p className="text-sm text-muted-foreground">Inte nog att visa än – staplarna kommer när en vecka har minst tio.</p>;
  return (
    <figure>
      <div className="flex h-40 items-end gap-2" role="img" aria-label={`${key === "rounds" ? "Spelade omgångar" : "Öppnade appar"} per vecka`}>
        {weeks.map((w) => {
          const v = w[key];
          return (
            <div key={w.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs tabular-nums text-muted-foreground">{v == null ? "" : fmt(v)}</span>
              <div className="w-full rounded-t-md bg-primary/80" style={{ height: `${v == null ? 2 : Math.max(2, (v / max) * 100)}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        {weeks.map((w) => <span key={w.week} className="flex-1 text-center text-[11px] leading-tight text-muted-foreground">{w.label}</span>)}
      </div>
      <figcaption className="mt-2 text-sm text-muted-foreground">{key === "rounds" ? "Spelade omgångar" : "Gånger en app öppnades"} per vecka.</figcaption>
    </figure>
  );
}

export default function Siffror() {
  const { data, isLoading } = useQuery({ queryKey: ["siffror"], queryFn: () => api.get<Model>("/api/siffror") });

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {data && <SEO title={data.title} description={data.description} url={data.path} />}
      <PublicNav variant="solid" />
      <main className="container mx-auto w-full max-w-4xl flex-1 px-4 py-8 md:py-12">
        {isLoading || !data ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <div className="space-y-12">
            <header className="space-y-3">
              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{data.title}</h1>
              <p className="max-w-2xl text-lg text-muted-foreground">{data.description}</p>
            </header>

            <section aria-labelledby="veckan" className="space-y-4">
              <h2 id="veckan" className="text-xl font-semibold">{data.period[0].toUpperCase() + data.period.slice(1)}</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {data.numbers.map((n) => {
                  const Icon = ICONS[n.key] ?? Star;
                  return (
                    <div key={n.key} className="rounded-xl border bg-card p-4">
                      <Icon className="mb-2 h-5 w-5 text-primary" aria-hidden />
                      <div className="text-2xl font-bold tabular-nums md:text-3xl">{fmt(n.value)}</div>
                      <div className="text-sm text-muted-foreground">{n.label}</div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="veckor" className="space-y-4">
              <h2 id="veckor" className="text-xl font-semibold">Vecka för vecka</h2>
              <Bars weeks={data.weeks} />
            </section>

            {data.top.length > 0 && (
              <section aria-labelledby="mest" className="space-y-4">
                <h2 id="mest" className="text-xl font-semibold">Mest spelat {data.period}</h2>
                <div className="grid gap-6 md:grid-cols-3">
                  {data.top.map((age) => (
                    <div key={age.slug} className="space-y-3">
                      <h3 className="font-medium text-muted-foreground">{age.name}</h3>
                      <ol className="space-y-2">
                        {age.apps.map((a) => (
                          <li key={a.id}>
                            <Link to={appPath(a)} className="flex items-center gap-3 rounded-lg p-1 hover:bg-muted">
                              <AppThumbnail title={a.title} imageUrl={a.image_url ?? undefined} className="h-12 w-16 shrink-0 rounded-md" />
                              <span className="font-medium">{a.title}</span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.coverage.length > 0 && (
              <section aria-labelledby="laroplanen" className="space-y-4">
                <h2 id="laroplanen" className="text-xl font-semibold">Läroplanen</h2>
                <ul className="grid gap-3 md:grid-cols-3">
                  {data.coverage.map((c) => (
                    <li key={c.key} className="rounded-xl border bg-card p-4">
                      <BookOpenText className="mb-2 h-5 w-5 text-primary" aria-hidden />
                      <div className="text-2xl font-bold tabular-nums">{c.value.toLocaleString("sv-SE")}{c.of ? <span className="text-base font-normal text-muted-foreground"> av {c.of.toLocaleString("sv-SE")}</span> : null}</div>
                      <div className="text-sm text-muted-foreground">{c.label}</div>
                    </li>
                  ))}
                </ul>
                <p className="text-sm"><Link to="/stigen/tackning" className="underline underline-offset-4">Se hela täckningen i Stigen</Link></p>
              </section>
            )}

            <section aria-labelledby="sa-raknar-vi" className="space-y-2 rounded-xl bg-muted/50 p-5">
              <h2 id="sa-raknar-vi" className="flex items-center gap-2 font-semibold"><Info className="h-4 w-4" aria-hidden /> Så räknar vi</h2>
              {data.method.map((t) => <p key={t} className="text-sm text-muted-foreground">{t}</p>)}
            </section>
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
