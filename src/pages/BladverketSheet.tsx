import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Printer, RefreshCw } from 'lucide-react';
import { PublicNav } from '@/components/PublicNav';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { makeSheet, nearestGrade, sheetTemplate, THEMES } from '@/lib/bladverket';
import { cleanSeed, newSeed } from '@/lib/bladverket/rng';
import { SheetDefs } from '@/components/bladverket/pieces';
import { AnswerKey, WorkSheet, type Extra } from '@/components/bladverket/Sheet';
import { Chips, PaperPreview } from '@/components/bladverket/shared';
import { appLink, LEVEL_LABEL, readSettings, sheetQuery, useAppFor } from '@/components/bladverket/settings';
import { gradeSpan } from '../../server/content/bladverket.mjs';
import NotFound from './NotFound';

type Which = 'both' | 'sheet' | 'key';

/** /bladverket/<template>?ak=…&niva=…&tema=…&s=… – one worksheet and its key, ready to print. */
export default function BladverketSheet() {
  const { template = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const meta = sheetTemplate(template);
  const settings = readSettings(params);
  const seed = cleanSeed(params.get('s')) || 'a';
  const grade = meta ? (settings.grade && meta.grades.includes(settings.grade) ? settings.grade : nearestGrade(meta.grades, settings.grade ?? meta.grades[0])) : 1;
  const sheet = useMemo(() => (meta ? makeSheet({ template: meta.id, grade, level: settings.level, theme: settings.theme, seed }) : null),
    [meta, grade, settings.level, settings.theme, seed]);
  const app = appLink(useAppFor(meta?.id ?? null, grade));
  const [gray, setGray] = useState(false);
  const [printing, setPrinting] = useState<Which | null>(null);
  const [copied, setCopied] = useState(false);

  // print after the page has re-rendered with only the chosen pages
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = window.setTimeout(() => window.print(), 60);
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);

  if (!meta || !sheet) return <NotFound />;

  const query = sheetQuery({ grade, level: settings.level, theme: settings.theme, color: settings.color, extra: settings.extra, seed });
  const address = `skolappar.org/bladverket/${meta.id}?${query}`;
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v == null || v === '') next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const options = { color: settings.color, extra: settings.extra, app, address };
  const which = printing || 'both';
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/bladverket/${meta.id}?${query}`); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* the address is in the address bar too */ }
  };

  return (
    <div className="bv-print min-h-screen bg-muted/40 flex flex-col">
      <SEO title={`${meta.title} – arbetsblad för ${gradeSpan(meta)}`} description={`Ett arbetsblad i matematik: ${meta.title.toLocaleLowerCase('sv')} (${meta.subtitle}), ${gradeSpan(meta)}, tre nivåer, med facit. Gratis och utan inloggning.`} url={`/bladverket/${meta.id}`} />
      <div className="st-print-skip"><PublicNav variant="solid" /></div>
      <SheetDefs />

      <main className="flex-1 container mx-auto max-w-6xl px-4 py-6">
        <div className="st-print-skip mb-5 flex flex-col gap-4">
          <Link to={`/bladverket?ak=${grade}&mall=${meta.id}&niva=${settings.level}&tema=${settings.theme}${settings.color ? '&farg=1' : ''}`} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Bladverket
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-heading font-black">{meta.title} <span className="text-muted-foreground font-bold">åk {grade} · {LEVEL_LABEL(settings.level)}</span></h1>
              <p className="text-muted-foreground">{sheet.goal}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2 rounded-full" onClick={() => setPrinting('both')}><Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut blad och facit</Button>
              <Button variant="outline" className="rounded-full" onClick={() => setPrinting('sheet')}>Bara bladet</Button>
              <Button variant="outline" className="rounded-full" onClick={() => setPrinting('key')}>Bara facit</Button>
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
            <Chips label="Nivå" value={settings.level} onChange={(v) => update({ niva: String(v) })}
              options={[1, 2, 3].map((n) => ({ value: n as 1 | 2 | 3, label: LEVEL_LABEL(n), title: ['Med bilder och stöd', 'Med visst stöd', 'Abstrakt och tillämpat'][n - 1] }))} />
            <Chips label="Tema" value={settings.theme} onChange={(v) => update({ tema: v })} options={THEMES.map((t) => ({ value: t.id, label: t.name }))} compact />
            <Chips label="Utskrift" value={settings.color ? 'farg' : 'sv'} onChange={(v) => update({ farg: v === 'farg' ? '1' : null })}
              options={[{ value: 'sv', label: 'Svartvitt' }, { value: 'farg', label: 'Färg' }]} />
            <Chips label="Längst ner" value={settings.extra} onChange={(v) => update({ extra: v === 'kod' ? null : v })}
              options={[{ value: 'kod' as Extra, label: 'Hemlig kod' }, { value: 'lapp' as Extra, label: 'Exit-lapp' }, { value: 'inget' as Extra, label: 'Inget' }]} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={() => navigate(`/bladverket/${meta.id}?${sheetQuery({ grade, level: settings.level, theme: settings.theme, color: settings.color, extra: settings.extra, seed: newSeed() })}`, { replace: false })}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Nytt blad, samma inställningar
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={copy}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Länken är kopierad' : 'Kopiera länken'}
              </Button>
              <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} className="h-4 w-4 accent-primary" />
                Visa som på en svartvit skrivare
              </label>
            </div>
          </div>
        </div>

        <div className={`grid gap-6 lg:grid-cols-2 ${gray ? 'st-grayscale' : ''}`}>
          <div className={which === 'key' ? 'st-print-skip' : ''}>
            <p className="st-print-skip mb-2 text-sm font-bold text-muted-foreground">Elevens blad</p>
            <PaperPreview label="Elevens blad"><WorkSheet sheet={sheet} options={options} /></PaperPreview>
          </div>
          <div className={which === 'sheet' ? 'st-print-skip' : ''}>
            <p className="st-print-skip mb-2 text-sm font-bold text-muted-foreground">Facit – på egen sida</p>
            <PaperPreview label="Facit"><AnswerKey sheet={sheet} options={options} gradeLabel={`åk ${grade <= 3 ? '1–3' : '4–6'}`} /></PaperPreview>
          </div>
        </div>
        <p className="st-print-skip mt-6 text-center text-sm text-muted-foreground">
          Ingen inloggning, inget sparas. Allt på bladet finns i länken – <span className="font-mono text-xs">{address}</span>
        </p>
      </main>
    </div>
  );
}
