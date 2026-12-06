// The models of Stigen's pages, as the server sends them (server/stigen.mjs is the one source).

export interface HtmlPart { kind: 'html'; block: string; html: string; grow?: boolean; follow?: boolean; keep?: boolean; figure?: { width: number; ratio: number }; with?: string[] }
export interface GeneratorPart { kind: 'generator'; block: 'generator'; n: number; mall: string; template: string | null; niva: 1 | 2 | 3; ak: number | null; title: string; grow?: boolean }
export type Part = HtmlPart | GeneratorPart;

export interface SubjectRef { kod: string; namn: string; slug: string; path: string }
export interface Goal { id: string; text: string }
export interface Ref { label: string; regulation: string; version: number; modified: string; short?: string }
export interface Point { id: string; text: string; area?: string; area_id?: string; stage?: string; subject?: string; subject_name?: string }
export interface Counts { totalt: number; skrivna: number; granskade: number; utprovade?: number; utkast?: number }
export type Status = 'planerad' | 'utkast' | 'granskad' | 'utprovad';

export interface SheetLine {
  id: string; typ: string; typ_namn: string; titel: string; status: Status; status_namn: string; written: boolean;
  mal: string[]; path?: string; sidor?: number; version?: number; kallor?: number;
}
export interface UnitLine {
  id: string; titel: string; ak: string; ak_namn: string; termin: string; termin_namn: string; veckor: number; path: string; blad: Counts;
}
export interface UnitModel extends Omit<UnitLine, 'blad'> {
  blad: SheetLine[]; counts: Record<Status, number>; mal: Goal[]; missuppfattningar: string[]; del: string | null;
  laroplan: Point[]; ref: Ref | null; forkunskaper: { id: string; titel: string; ak_namn: string; path: string | null }[]; subject: SubjectRef;
  weeks?: { from: number; to: number } | null;
}

export interface SheetModel {
  id: string; titel: string; typ: string; typ_namn: string; status: Status; status_namn: string; draft: string;
  version: number; andrat: string; sidor: number; subject: SubjectRef; ak: string; ak_namn: string; young: boolean;
  band: 'f-1' | '2-3' | '4-6' | '7-9'; unit: { id: string; titel: string; path: string }; grade: { ak: string; namn: string; path: string };
  number: { index: number; of: number; written: number; written_of: number }; mal: Goal[];
  laroplan: { id: string; text: string; area?: string; label: string; regulation: string; version: number }[];
  kallor: string[]; faktakoll: string; parts: Part[]; facit: Part[]; generators: number;
  figures: { n: number; caption: string; rita?: string; error?: string }[]; unknown: string[]; path: string; file: string;
}

interface Base { status: number; path: string; title: string; description: string; h1: string; lead: string; noindex?: boolean; redirect?: string }
interface Nav { grades: { ak: string; namn: string; path: string | null; current: boolean }[]; subjects: { namn: string; path: string; current: boolean }[] }
interface Neighbour { id: string; titel: string; path: string; typ_namn?: string; planned_between?: number; same_unit?: boolean }

export interface OverviewModel extends Base {
  kind: 'overview'; aim: string; kotten: string; feedback: { text: string; label: string; href: string }; draft: string; paper: string;
  grades: { ak: string; namn: string; long: string }[];
  totals: { totalt: number; skrivna: number; granskade: number; enheter: number };
  subjects: (SubjectRef & { planned: boolean; cells: ({ ak: string; path: string | null; enheter: number; veckor: number; totalt: number; skrivna: number; granskade: number } | null)[] })[];
  coverage: { path: string; label: string };
}
export interface YearModel { ak: string; namn: string; path: string; oversikt: string; milstolpar: string[]; enheter: number; veckor: number; blad: Counts; units: UnitLine[] }
export interface SubjectModel extends Base {
  kind: 'subject'; subject: SubjectRef; ide: string; curriculum: string; planned: boolean; years: YearModel[];
  missing: { ak: string; namn: string }[]; totals: { totalt: number; skrivna: number; enheter: number }; laroplan_path: string | null; nav: Nav;
}
export interface GradeModel extends Base {
  kind: 'grade'; subject: SubjectRef; ak: string; ak_namn: string; curriculum: string;
  stage: { id: string; label: string; ref: Ref | null } | null; which: string; milstolpar: string[];
  criteria: { heading?: string; text?: string[]; ref?: Ref; explanation?: string; none?: string; year: string; more: { path: string; label: string } | null } | null;
  veckor: number; blad: Counts; units: UnitModel[]; laroplan_path: string | null;
  prev: { path: string; namn: string } | null; next: { path: string; namn: string } | null; nav: Nav;
}
export interface UnitPageModel extends Base {
  kind: 'unit' | 'booklet'; unit: UnitModel; subject: SubjectRef; grade: { ak: string; namn: string; path: string };
  number: { index: number; of: number }; curriculum: string; which: string; paper: string; written: number; pages: number;
  booklet_path: string; prev: { id: string; titel: string; path: string } | null; next: { id: string; titel: string; path: string } | null;
  sheets?: SheetModel[];
}
export interface SheetPageModel extends Base {
  kind: 'sheet'; sheet: SheetModel; prev: Neighbour | null; next: Neighbour | null;
  report: { label: string; href: string; text: string }; paper: string;
}
export interface PlannedModel extends Base {
  kind: 'planned'; sheet: SheetLine; unit: { id: string; titel: string; path: string }; subject: SubjectRef;
}
export interface CoverageRow {
  amne: string; amne_namn: string; ak: string; ak_namn: string; path: string; enheter: number; veckor: number;
  planerad: number; utkast: number; granskad: number; utprovad: number; totalt: number; skrivna: number; granskade: number; utprovade: number;
  mal: number; mal_utan_blad: number; mal_utan_skrivet_blad: number; rita: number;
}
export interface CoverageModel extends Base {
  kind: 'coverage'; legend: { status: Status; namn: string; text: string }[]; curriculum: string;
  totals: Omit<CoverageRow, 'amne' | 'amne_namn' | 'ak' | 'ak_namn' | 'path' | 'veckor'>; rows: CoverageRow[];
  subjects_without_plan: SubjectRef[]; grades_without_plan: (SubjectRef & { ak: string[] })[];
  goals_without_sheet: { id: string; text: string; unit: UnitLine; amne: string; planned: boolean }[];
  points: { amne: string; amne_namn: string; stage: string; stage_namn: string; total: number; covered: number; missing: Point[]; ref: Ref | null }[];
  figures: { blad: string; titel: string; path: string; caption: string; rita?: string; error?: string }[];
  unchecked: SheetLine[]; problems: { where: string; text: string }[]; checker: string;
}
export type StigenModel = OverviewModel | SubjectModel | GradeModel | UnitPageModel | SheetPageModel | PlannedModel | CoverageModel;
