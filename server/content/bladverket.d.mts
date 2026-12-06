// Types for bladverket.mjs (the page in the browser imports it from TypeScript).
export interface SheetTemplateMeta {
  id: string;
  title: string;
  subtitle: string;
  grades: number[];
  lgr: Record<string, string[]>;
  words: string[];
  apps: string[];
}
export const SHEET_TEMPLATES: SheetTemplateMeta[];
export const BLADVERKET_TITLE: string;
export const BLADVERKET_SUBTITLE: string;
export const BLADVERKET_DESCRIPTION: string;
export const HAFTEN_TITLE: string;
export const HAFTEN_SUBTITLE: string;
export const HAFTEN_DESCRIPTION: string;
export const HAFTEN_AREAS: { area: string; grades: number[] }[];
export function stageOf(grade: number): '1-3' | '4-6';
export function sheetTemplate(id: string): SheetTemplateMeta | null;
export function gradeSpan(t: SheetTemplateMeta): string;
export const CURRICULUM: { version: string; name: string; subject: string; source: string; points: Record<string, string> };
export function curriculumPoint(id: string): { id: string; version: string; curriculum: string; text: string };
