import { Link } from 'react-router-dom';
import { CodeXml, ExternalLink, FileText, Eye, Server, BookOpen, AlertTriangle } from 'lucide-react';
import { appPath } from '@/lib/appPath';
import { hostOf, isListed, onShipholm } from '@/lib/host';
import type { CurriculumPoint } from '@/hooks/useApps';

export interface ReviewedApp {
  id: string;
  slug?: string | null;
  url: string;
  status: string;
  source_url?: string | null;
  origin_url?: string | null;
  curriculum?: CurriculumPoint[];
}

const linkClass = 'text-primary hover:underline inline-flex items-center gap-1';

/**
 * What a reviewer looks at besides the app itself: its page in the catalogue (the live page when it is
 * listed, a preview before), its source code, where it runs, and the points of Lgr22 it is linked to.
 * The page is what search engines and teachers see, so it is checked after the app.
 */
export function AppReviewLinks({ app, compact = false }: { app: ReviewedApp; compact?: boolean }) {
  const listed = isListed(app.status);
  const shipholm = onShipholm(app.url, app.origin_url);
  const host = hostOf(app.origin_url || app.url);
  const points = app.curriculum ?? [];

  return (
    <div className={compact ? 'mt-1 space-y-1 text-xs' : 'mt-2 space-y-1.5 text-xs'}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {listed ? (
          <a href={appPath(app)} target="_blank" rel="noopener" className={linkClass}>
            <FileText className="h-3 w-3" /> Appsida
          </a>
        ) : (
          <Link to={`/admin/app/${app.id}/sida`} className={linkClass} title="Så ser sidan ut när appen är godkänd">
            <Eye className="h-3 w-3" /> Förhandsvisa appsidan
          </Link>
        )}
        {app.source_url ? (
          <a href={app.source_url} target="_blank" rel="noopener noreferrer" className={linkClass}>
            <CodeXml className="h-3 w-3" /> Källkod
          </a>
        ) : (
          <span className="text-muted-foreground inline-flex items-center gap-1">
            <CodeXml className="h-3 w-3" /> Ingen källkod
          </span>
        )}
        <a href={app.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <ExternalLink className="h-3 w-3" /> Besök
        </a>
        <span
          className={`inline-flex items-center gap-1 ${shipholm ? 'text-emerald-700' : 'text-muted-foreground'}`}
          title={host || undefined}
        >
          <Server className="h-3 w-3" /> {shipholm ? 'På Shipholm' : host ? `På ${host}` : 'Okänd värd'}
        </span>
      </div>
      {points.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
          <BookOpen className="h-3 w-3" />
          <span>Lgr22:</span>
          {points.map((p) => (
            // the code, as the app shows it in "För dig som är vuxen"; the area and the words on hover
            <span key={p.id} title={`${p.subject_name} ${p.stage}: ${p.area} – ${p.text}`} className="rounded border px-1 py-0 font-mono text-[10px] text-foreground">
              {p.id}
            </span>
          ))}
        </div>
      ) : (
        <div className="inline-flex items-center gap-1 text-amber-700">
          <AlertTriangle className="h-3 w-3" /> Ingen koppling till Lgr22 i katalogen
        </div>
      )}
    </div>
  );
}
