// Small pieces shared by Stigen's pages: where you are, a sheet's status, the three kinds of text
// (the curriculum's words, ours, something to do) and printing one part of a page.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lightbulb, Quote } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Ref, Status } from './types';

export const STIGEN = '/stigen';

export function Crumbs({ items }: { items: { name: string; path?: string }[] }) {
  return (
    <nav aria-label="Du är här" className="mb-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
      {items.map((c, i) => (
        <span key={`${c.name}${i}`} className="inline-flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true">›</span>}
          {c.path ? <Link to={c.path} className="underline-offset-4 hover:text-foreground hover:underline">{c.name}</Link> : <span className="text-foreground">{c.name}</span>}
        </span>
      ))}
    </nav>
  );
}

const STATUS_STYLE: Record<Status, string> = {
  planerad: 'border-dashed border-muted-foreground/50 bg-transparent text-muted-foreground',
  utkast: 'border-amber-300 bg-amber-50 text-amber-950',
  granskad: 'border-sky-300 bg-sky-50 text-sky-950',
  utprovad: 'border-emerald-300 bg-emerald-50 text-emerald-950',
};
export function StatusBadge({ status, name, className }: { status: Status; name: string; className?: string }) {
  // a written sheet is shown as it is: no "Utkast" label – only planned, reviewed or tried in a class
  if (status === 'utkast') return null;
  return <span data-status={status} className={cn('inline-flex h-6 flex-none items-center whitespace-nowrap rounded-full border px-2.5 text-xs font-bold', STATUS_STYLE[status], className)}>{name}</span>;
}

/** The curriculum's own words. */
export function Quoted({ children, className }: { children: ReactNode; className?: string }) {
  return <blockquote data-quote className={cn('border-l-4 border-primary/60 pl-4 leading-relaxed text-foreground', className)}>{children}</blockquote>;
}
export function SourceLine({ refTo }: { refTo: Ref | null }) {
  if (!refTo) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
      <Quote className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
      <cite className="not-italic">{refTo.label} ({refTo.regulation})</cite>
    </p>
  );
}
/** Ours: an explanation or a choice we made. Says so. */
export function Ours({ label = 'Vår förklaring', children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div data-explanation className={cn('flex gap-2.5 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-950 ring-1 ring-amber-200', className)}>
      <Lightbulb className="mt-0.5 h-4 w-4 flex-none text-amber-600" aria-hidden="true" />
      <p><span className="font-semibold">{label}: </span>{children}</p>
    </div>
  );
}

/** A thin bar: how much of something is done. */
export function Bar({ done, of, className, label }: { done: number; of: number; className?: string; label?: string }) {
  const pct = of ? Math.round((done / of) * 100) : 0;
  return (
    <span role="img" aria-label={label ?? `${done} av ${of}`} className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${done && pct < 4 ? 4 : pct}%` }} />
    </span>
  );
}

/**
 * Printing one part of a page: `printing` says which part is on paper right now (everything else gets
 * st-print-skip), `print(part)` opens the print dialog for it once the page has re-rendered.
 */
export function usePrint<T extends string>(ready = true, auto: T | null = null) {
  const [printing, setPrinting] = useState<T | null>(null);
  const [asked, setAsked] = useState<T | null>(auto);
  // a link that says "print" (…?skrivut=blad) prints once the pages are laid out
  useEffect(() => {
    if (!asked || !ready) return;
    setPrinting(asked);
    setAsked(null);
  }, [asked, ready]);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  return { printing, print: (part: T) => setPrinting(part) };
}

/** Links inside a sheet's own HTML (to the next sheet) go through the router instead of loading the site again. */
export function useInnerLinks() {
  const navigate = useNavigate();
  return (e: MouseEvent<HTMLElement>) => {
    const a = (e.target as HTMLElement).closest?.('a[href^="/"]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(a.getAttribute('href') || '/');
  };
}
