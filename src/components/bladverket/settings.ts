// The settings of /bladverket and /bladverket/<template> in the address, and the app a sheet's QR code leads to.
import { useApps, type App } from '@/hooks/useApps';
import { sheetTemplate, THEMES } from '@/lib/bladverket';
import { stageOf } from '../../../server/content/bladverket.mjs';
import { cleanSeed } from '@/lib/bladverket/rng';
import type { Level } from '@/lib/bladverket/types';
import type { Extra } from './Sheet';
import { appPath } from '@/lib/appPath';

export interface Settings { grade: number | null; template: string | null; level: Level; theme: string; color: boolean; extra: Extra }

/** Read the settings from an address's query (ak, mall, niva, tema, farg, extra). */
export function readSettings(q: URLSearchParams): Settings {
  const grade = Number(q.get('ak'));
  const level = Number(q.get('niva'));
  const theme = q.get('tema');
  const extra = q.get('extra');
  return {
    grade: grade >= 1 && grade <= 6 ? grade : null,
    template: sheetTemplate(q.get('mall') || '') ? q.get('mall') : null,
    level: (level >= 1 && level <= 3 ? level : 1) as Level,
    theme: THEMES.some((t) => t.id === theme) ? (theme as string) : 'enkel',
    color: q.get('farg') === '1',
    extra: extra === 'lapp' || extra === 'inget' ? extra : 'kod',
  };
}

/** The query for one sheet: /bladverket/<template>?ak=3&niva=1&tema=rymd&s=… */
export function sheetQuery(s: { grade: number; level: number; theme: string; color: boolean; extra: Extra; seed: string }): string {
  const q = new URLSearchParams({ ak: String(s.grade), niva: String(s.level), tema: s.theme });
  if (s.color) q.set('farg', '1');
  if (s.extra !== 'kod') q.set('extra', s.extra);
  q.set('s', cleanSeed(s.seed));
  return q.toString();
}

export const LEVEL_LABEL = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/**
 * The listed app that fits the sheet best, for the "Fortsätt i appen" QR code: a word from the template
 * in the app's title first, then an app that trains the same curriculum point at this stage. None: no QR.
 */
export function useAppFor(template: string | null, grade: number | null): App | null {
  const { data: apps = [] } = useApps({ sort: 'recommended' });
  const meta = template ? sheetTemplate(template) : null;
  if (!meta || !grade || !apps.length) return null;
  const lower = (s: string) => s.toLocaleLowerCase('sv');
  const stage = stageOf(grade);
  const listed = apps as (App & { curriculum?: { id: string }[] })[];
  // an app that names its curriculum must name this stage (no åk 7–9 app on an åk 3 sheet)
  const fitsStage = (a: (typeof listed)[number]) => !a.curriculum?.length || a.curriculum.some((p) => p.id.startsWith(`MA.${stage}.`));
  for (const w of meta.apps as string[]) {
    const hit = listed.find((a) => lower(a.title).includes(lower(w)) && fitsStage(a));
    if (hit) return hit;
  }
  const points = new Set<string>(meta.lgr[stage] || []);
  return listed.find((a) => (a.curriculum || []).some((p) => points.has(p.id))) || null;
}

export const appLink = (app: App | null) => (app ? { title: app.title.split(' – ')[0], url: `${window.location.origin}${appPath(app)}` } : null);

/** The query for one booklet: /bladverket/haften?omrade=brak&ak=4&blad=6&tema=rymd&s=… */
export function bookletQuery(b: { area: string; grade: number; length: number; theme: string; color: boolean; seed: string }): string {
  const q = new URLSearchParams({ omrade: b.area, ak: String(b.grade), blad: String(b.length), tema: b.theme });
  if (b.color) q.set('farg', '1');
  q.set('s', cleanSeed(b.seed));
  return q.toString();
}
