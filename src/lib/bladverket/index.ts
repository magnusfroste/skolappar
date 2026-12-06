// Bladverket: makes a worksheet from (template, grade, level, theme, seed) – the same input always
// gives the same sheet, and every number and answer on it is computed by code.
import { SHEET_TEMPLATES, CURRICULUM, curriculumPoint, stageOf, sheetTemplate } from '../../../server/content/bladverket.mjs';
import { rngFrom } from './rng.ts';
import { themeById, THEMES } from './themes.ts';
import type { Block, Focus, Item, Level, MysteryCode, Sheet, TemplateDef } from './types.ts';
import { brak, decimaltal, procent } from './templates/parts.ts';
import { diagram, klockan, mata, omkrets, pengar } from './templates/measure.ts';
import { division, gangertabellen, monster, plusMinus } from './templates/arithmetic.ts';
import { avoiding, itemKey } from './templates/util.ts';

export { SHEET_TEMPLATES, CURRICULUM, sheetTemplate, THEMES, themeById };
export type { Sheet, Block, Item, Level, Focus };

const DEFS: Record<string, TemplateDef> = Object.fromEntries(
  [plusMinus, gangertabellen, division, klockan, pengar, brak, decimaltal, procent, mata, omkrets, monster, diagram].map((d) => [d.id, d]),
);

/** Where a sheet's "Minns du?" comes from when a booklet plans it: an earlier step of the same sequence. */
export interface RecallFrom { template: string; grade: number; level: Level; focus?: Focus; from: string }
export interface SheetRequest {
  template: string; grade: number; level: Level; theme: string; seed: string;
  focus?: Focus; recall?: RecallFrom | null;
  /** tasks (taskKey) the sheet must not use: the ones on the earlier sheets of a booklet */
  avoid?: ReadonlySet<string>;
  /** secret words the earlier sheets of a booklet used: a word the pupil has seen would give the code away */
  avoidWords?: ReadonlySet<string>;
}

/** Short words for a booklet's secret code when the theme's own words of that length are used up. */
const MORE_WORDS = ['KUL', 'HEJ', 'SOL', 'MYS', 'BUS', 'BÅT', 'TÅG', 'HUS', 'BÄR', 'KEX', 'SKO', 'TOPP', 'GLAD', 'SKOJ', 'BÄST', 'KATT', 'HURRA', 'JIPPI', 'BRAVO'];

/** Which of the template's layouts a seed gives (so three seeds can give three different sheets). */
export function variantOf(template: string, seed: string): number {
  const def = DEFS[template];
  return def ? Math.floor(rngFrom(`${seed}:variant`).next() * def.variants) : 0;
}

/** Every item of a block, in order. */
export function blockItems(b: Block): Item[] {
  return b.items as Item[];
}

/** The answers' letters spell a word: the first tasks with a written answer, one letter each. */
function mysteryCode(blocks: Block[], words: string[], rng: ReturnType<typeof rngFrom>, avoidWords?: ReadonlySet<string>): MysteryCode | null {
  const codable = blocks.flatMap(blockItems).filter((i) => i.codable !== false);
  const fitting = (list: string[]) => {
    const fits = list.filter((w) => [...w].length <= codable.length && [...w].length >= 3);
    const longest = Math.max(...fits.map((w) => [...w].length));
    return fits.filter((w) => [...w].length >= Math.min(longest, Math.max(3, codable.length - 4)));
  };
  // in a booklet a word comes once: the theme's unused words first, then a few short ones of any theme
  const fresh = (list: string[]) => list.filter((w) => !avoidWords?.has(w));
  const choice = !avoidWords?.size ? fitting(words)
    : [fitting(fresh(words)), fitting(fresh(MORE_WORDS)), fitting(words)].find((list) => list.length) || [];
  if (!choice.length) return null;
  const word = rng.pick(choice);
  const letters = [...word];
  const used = codable.slice(0, letters.length);
  const answers = used.map((i) => i.answer);
  if (new Set(answers).size !== answers.length) return null; // never: the templates make different answers
  const key = new Map<string, string>();
  used.forEach((item, i) => key.set(item.answer, letters[i]));

  // decoys: near misses (one number changed), so a guess does not spell anything
  const ALPHA = 'ABDEFGHIJKLMNOPRSTUVY';
  const nearMisses = (a: string): string[] => {
    // a fraction: another proper fraction, same denominator first (3/4 -> 2/4, never 3/14)
    const f = /^\{(\d+)\/(\d+)\}$/.exec(a);
    if (f) {
      const [t, d] = [Number(f[1]), Number(f[2])];
      return [[t + 1, d], [t - 1, d], [t, d + 1], [t + 1, d + 1], [t, d * 2]].filter(([x, y]) => x > 0 && x < y).map(([x, y]) => `{${x}/${y}}`);
    }
    // a digital time: another hour (9:15 -> 10:15)
    const tm = /^(\d+):(\d\d)$/.exec(a);
    if (tm) return [1, -1, 2].map((k) => { const h = Number(tm[1]) + k; return `${h < 1 ? h + 12 : h > 12 ? h - 12 : h}:${tm[2]}`; });
    // a time in words: another hour on the clock face (halv 12 -> halv 1, never halv 13)
    const tw = /^((?:klockan|halv|fem|tio|tjugo|kvart)\b.*?)(\d+)$/.exec(a);
    if (tw) return [1, -1].map((k) => `${tw[1]}${((Number(tw[2]) + k + 11) % 12) + 1}`);
    const m = /(\d+)(?!.*\d)/.exec(a);
    if (!m) return [];
    const x = Number(m[1]);
    return [1, -1, 2, -2, 10, 3, -3, 5]
      .filter((k) => x + k > 0)
      .map((k) => a.slice(0, m.index) + String(x + k) + a.slice(m.index + m[1].length));
  };
  const decoys: string[] = [];
  for (const a of rng.shuffle(answers)) {
    if (decoys.length >= 3) break;
    const free = nearMisses(a).filter((d) => !key.has(d) && !decoys.includes(d));
    if (free.length) decoys.push(rng.pick(free.slice(0, 3)));
  }
  for (const d of decoys) key.set(d, rng.pick([...ALPHA]));
  const num = (s: string) => {
    const m = /^[^\d]*(\d+(?:,\d+)?)/.exec(s);
    return m ? Number(m[1].replace(',', '.')) : NaN;
  };
  const sorted = [...key.entries()].sort(([a], [b]) => {
    const x = num(a), y = num(b);
    if (!Number.isNaN(x) && !Number.isNaN(y) && x !== y) return x - y;
    return a.localeCompare(b, 'sv');
  });
  return { word, numbers: used.map((i) => i.n as number), key: sorted.map(([answer, letter]) => ({ answer, letter })) };
}

/** The template's part of a sheet: its tasks and texts, before the numbering, the code and "Minns du?". */
function draft(req: SheetRequest) {
  const meta = sheetTemplate(req.template) || SHEET_TEMPLATES[0];
  const def = DEFS[meta.id];
  const grade = meta.grades.includes(req.grade) ? req.grade : nearestGrade(meta.grades, req.grade);
  const level = ([1, 2, 3].includes(req.level) ? req.level : 1) as Level;
  const theme = themeById(req.theme);
  const seed = req.seed || 'a';
  const focus = req.focus;
  const variant = focus?.variant != null ? focus.variant % def.variants : variantOf(meta.id, seed);
  const rng = rngFrom(`${meta.id}:${grade}:${level}:${theme.id}:${seed}${focus ? `:${JSON.stringify(focus)}` : ''}`);
  const out = avoiding(req.avoid, () => def.make({ grade, level, variant, theme, rng, focus }));
  // Öva first, then Pröva (a template may leave the stage out: the first block practises)
  out.blocks.forEach((b, i) => { b.stage = b.stage || (i === 0 ? 'ova' : 'prova'); });
  out.blocks.sort((a, b) => (a.stage === b.stage ? 0 : a.stage === 'ova' ? -1 : 1));
  return { meta, grade, level, theme, seed, focus, variant, out };
}

/** Only the tasks of the sheet a request gives (a booklet looks at many seeds to find one that repeats nothing). */
export function draftBlocks(req: SheetRequest): Block[] {
  return draft(req).out.blocks;
}

/** What a task is, whatever its number and its answer: two sheets of a booklet never share one. */
export const taskKey = (_block: Block, it: Item): string => itemKey(it);

/** Make the sheet. Unknown values fall back to the template's first grade, level 1 and the plain theme. */
export function makeSheet(req: SheetRequest): Sheet {
  const { meta, grade, level, theme, seed, focus, variant, out } = draft(req);
  let n = 0;
  for (const b of out.blocks) for (const item of blockItems(b)) item.n = ++n;

  const mystery = mysteryCode(out.blocks, theme.words, rngFrom(`${seed}:code:${theme.id}`), req.avoidWords);
  return {
    template: meta.id, title: meta.title, subtitle: out.subtitle || meta.subtitle,
    grade, level, theme: theme.id, seed, variant,
    goal: focus?.goal || out.goal, howto: out.howto, hint: focus?.hint || out.hint, blocks: out.blocks,
    challenge: out.challenge, misconception: out.misconception, talk: out.talk,
    recall: (req.recall && recallFrom(req.recall, theme, seed)) || recallFor(meta.id, grade, level, theme, seed),
    exit: out.exit.slice(0, 2), mystery,
    lgr: (meta.lgr[stageOf(grade)] || Object.values(meta.lgr)[0] || []).map(curriculumPoint),
  };
}

// "Minns du?": two short tasks from another topic the class has met before (same grade or earlier),
// made by that topic's own template at an easier level. Diagram questions need their chart, so not those;
// a topic whose tasks are long sentences is passed over, so the box stays a quick look back.
const RECALL_MAX = 34;
function recallFor(current: string, grade: number, level: Level, theme: ReturnType<typeof themeById>, seed: string): Sheet['recall'] {
  const rng = rngFrom(`${seed}:recall:${current}:${grade}`);
  const usable = (t: (typeof SHEET_TEMPLATES)[number]) => t.id !== current && t.id !== 'diagram';
  const earlier = SHEET_TEMPLATES.filter((t) => usable(t) && t.grades[0] <= grade);
  const pool = rng.shuffle(earlier.length ? earlier : SHEET_TEMPLATES.filter(usable));
  let first: Sheet['recall'] | null = null;
  for (const meta of pool) {
    const g = meta.grades.includes(grade) ? grade : meta.grades.filter((x) => x <= grade).pop() || meta.grades[0];
    const lv = (Math.max(1, level - 1)) as Level;
    const out = DEFS[meta.id].make({ grade: g, level: lv, variant: 0, theme, rng: rngFrom(`${seed}:recall-make:${meta.id}`) });
    const recall = { from: meta.title, items: out.exit.slice(0, 2) };
    if (recall.items.every((it) => it.q.length <= RECALL_MAX)) return recall;
    first ??= recall;
  }
  return first!;
}

/** "Minns du?" from an earlier step of a booklet: that step's own short tasks (null when they are too long for the box). */
function recallFrom(src: RecallFrom, theme: ReturnType<typeof themeById>, seed: string): Sheet['recall'] | null {
  const def = DEFS[src.template];
  if (!def) return null;
  const out = def.make({ grade: src.grade, level: src.level, variant: 0, theme, rng: rngFrom(`${seed}:recall-from:${src.template}:${JSON.stringify(src.focus || {})}`), focus: src.focus });
  const items = (out.recall || out.exit).slice(0, 2);
  return items.length === 2 && items.every((it) => it.q.length <= RECALL_MAX) ? { from: src.from, items } : null;
}

export function nearestGrade(grades: number[], grade: number): number {
  if (!grade) return grades[0];
  return grades.reduce((best, g) => (Math.abs(g - grade) < Math.abs(best - grade) ? g : best), grades[0]);
}

/** The templates offered for a grade (all of them without a grade). */
export function templatesFor(grade?: number | null) {
  return grade ? SHEET_TEMPLATES.filter((t) => t.grades.includes(grade)) : SHEET_TEMPLATES;
}

export { parseQuery } from './query.ts';
