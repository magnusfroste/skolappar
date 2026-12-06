// The model of one worksheet. Templates make it from (template, grade, level, theme, seed); the page draws it.
// Every number and every answer in it is computed here, by code.

export type Level = 1 | 2 | 3;

/** One task the pupil answers. `n` is its number on the sheet (set when the sheet is assembled). */
export interface Item {
  n?: number;
  /** the answer as printed in the key ("85", "halv 4", "3/4", "25 %") */
  answer: string;
  /** false when the answer is drawn or coloured (draw the hands, shade the parts): no code letter */
  codable?: boolean;
  /** more for the teacher's key ("= 1/2", "3:25") */
  note?: string;
}

export interface GridItem extends Item {
  /** the task; "□" marks where the pupil writes */
  prompt: string;
  /** level 1 leans on pictures: dots in ten-frames for plus and minus, groups of dots for times and division */
  pic?: { kind: 'tens'; a: number; b: number; op: '+' | '-' } | { kind: 'groups'; groups: number; per: number } | { kind: 'dots'; n: number };
}
export interface ClockItem extends Item { h: number; m: number; mode: 'read' | 'draw'; label?: string }
export interface FractionItem extends Item { shape: 'circle' | 'rect' | 'bar'; parts: number; shaded: number; mode: 'read' | 'shade'; label?: string; /** where the shaded parts start (a booklet turns the figure, so the same fraction is a new picture) */ from?: number; /** answered as a decimal (0,3) instead of a fraction */ as?: 'decimal' }
export interface HundredItem extends Item { shaded: number; mode: 'read' | 'shade'; label?: string; ask?: string }
export interface RulerItem extends Item { mm: number; /** where it starts on the ruler, in mm (0 = at the zero) */ start?: number }
export interface ShapeItem extends Item {
  shape: 'rect' | 'square' | 'triangle' | 'lshape' | 'pentagon' | 'hexagon';
  /** side labels in cm, in drawing order; null where the pupil finds the side */
  sides: (number | null)[];
  /** for a rectangle/square: width and height in cm (drawing proportions) */
  w?: number; h?: number;
  ask?: string;
}
export interface SequenceItem extends Item { seq: (number | string | null)[] }
export interface CoinItem extends Item { money: number[]; ask?: string }
export interface WordItem extends Item { text: string; unit?: string }
export interface CompareItem extends Item { a: string; b: string }
export interface ChartQuestion extends Item { q: string; unit?: string }
/** a task answered by drawing: a line from a dot, a figure on centimetre squares, hands on a clock */
export interface DrawItem extends Item { text: string; area: 'line' | 'grid' }

/** Öva (practise the method) comes first, then Pröva (use it somewhere new). */
export type Stage = 'ova' | 'prova';

export type Block = BlockBody & { stage?: Stage };
type BlockBody =
  | { kind: 'grid'; title: string; cols: number; items: GridItem[] }
  | { kind: 'clocks'; title: string; items: ClockItem[] }
  | { kind: 'fractions'; title: string; items: FractionItem[] }
  | { kind: 'hundreds'; title: string; items: HundredItem[] }
  | { kind: 'rulers'; title: string; items: RulerItem[] }
  | { kind: 'shapes'; title: string; items: ShapeItem[] }
  | { kind: 'sequences'; title: string; items: SequenceItem[] }
  | { kind: 'coins'; title: string; items: CoinItem[] }
  | { kind: 'words'; title: string; items: WordItem[] }
  | { kind: 'compare'; title: string; cols: number; items: CompareItem[] }
  | { kind: 'chart'; title: string; chart: Chart; items: ChartQuestion[] }
  | { kind: 'draw'; title: string; items: DrawItem[] }
  | { kind: 'drawchart'; title: string; chart: Chart; items: Item[] };

export interface Chart { caption: string; bars: { label: string; value: number }[]; step: number; max: number }

/** A small picture in the "Så här gör du" box, drawn with the same pieces as the tasks (answer shown). */
export type Visual =
  | { kind: 'clock'; h: number; m: number }
  | { kind: 'fraction'; shape: 'circle' | 'rect' | 'bar'; parts: number; shaded: number }
  | { kind: 'hundred'; shaded: number }
  | { kind: 'ruler'; mm: number; start?: number }
  | { kind: 'coins'; money: number[] }
  | { kind: 'shape'; item: ShapeItem }
  | { kind: 'sequence'; seq: (number | string)[] }
  | { kind: 'chart'; chart: Chart }
  | { kind: 'numberline'; from: number; hops: number[] };

export interface Howto {
  /** the worked example's task, e.g. "47 + 8 = ?" */
  example: string;
  /** the steps, short; the last one gives the answer */
  steps: string[];
  visual?: Visual;
}

export interface MysteryCode {
  word: string;
  /** the task numbers whose answers give the letters, in order */
  numbers: number[];
  /** the key: an answer and its letter (decoys included), sorted */
  key: { answer: string; letter: string }[];
}

/** "Vem har rätt?": two pupils, one with a typical mistake for the topic. */
export interface Misconception {
  /** what the two say (the order is shuffled by the template) */
  claims: { who: string; says: string }[];
  /** the question under it: "Vem har rätt? Förklara hur du tänker." */
  ask: string;
  /** the right answer for the key */
  answer: string;
  /** for the teacher: what the wrong answer shows ("Svarar eleven … har hen troligen …") */
  wrong: string;
  visual?: Visual;
}

/** A point of the curriculum with its version (the curriculum is replaced – nothing hard-codes it). */
export interface CurriculumPoint { id: string; version: string; curriculum: string; text: string }

export interface Sheet {
  template: string;
  title: string;
  subtitle: string;
  grade: number;
  level: Level;
  theme: string;
  seed: string;
  variant: number;
  /** the one learning goal, in the pupil's words: "Jag kan …" */
  goal: string;
  howto: Howto;
  hint: string;
  blocks: Block[];
  challenge: { text: string; answer: string; unit?: string; /** a task without one answer (a booklet's "write a task of your own"): a line to write on, no "Svar:" */ open?: boolean };
  misconception: Misconception;
  /** "Minns du?": two tasks from an earlier topic */
  recall: { from: string; items: { q: string; answer: string }[] };
  /** "Till läraren": a question to talk about with the class */
  talk: string;
  exit: { q: string; answer: string }[];
  mystery: MysteryCode | null;
  lgr: CurriculumPoint[];
}

/**
 * What narrows a template to one step of a planned sequence (a booklet): which tables, which denominators,
 * which minutes on the clock. A sheet made without a focus is the template's ordinary sheet for its level.
 */
export interface Focus {
  /** the layout (otherwise the seed picks one) */
  variant?: number;
  /** the goal and the hint in the pupil's words, when the focus makes them narrower than the level's */
  goal?: string;
  hint?: string;
  /** plus-minus: 0 friends of ten, 1 within 20, 2 two digits and one, 3 two and two, 4 three digits. bråk: 1–3 */
  difficulty?: number;
  /** plus-minus: only plus or only minus */
  ops?: ('+' | '-')[];
  /** gångertabellen: these tables */
  tables?: number[];
  /** gångertabellen: 'add' writes every task as the addition it stands for (5 + 5 + 5 = □) – for the repetition */
  form?: 'add';
  /** klockan: these minutes past the hour (the last one is the new one, shown in the worked example) */
  minutes?: number[];
  /** bråk: these denominators */
  parts?: number[];
  /** decimaltal: 'add' | 'sub' | 'mul' | 'div'; procent: 'of' | 'convert' */
  kinds?: string[];
  /** procent: these percentages in "… % av …" */
  percents?: number[];
  /** false: practise with numbers only where the level would lead with pictures (decimaltal, procent) */
  pictures?: boolean;
  /** bråk: the step is about fractions that are equally large ({1/2} = {2/4}) */
  equal?: boolean;
}

/** What a template gets to make its sheet. */
export interface TemplateInput {
  grade: number;
  level: Level;
  variant: number;
  theme: import('./themes.ts').Theme;
  rng: import('./rng.ts').Rng;
  focus?: Focus;
}

/** What a template gives back (the rest is filled in by the assembler). */
export interface TemplateOutput {
  subtitle?: string;
  /** "Jag kan …" */
  goal: string;
  misconception: Misconception;
  talk: string;
  howto: Howto;
  hint: string;
  blocks: Block[];
  challenge: { text: string; answer: string; unit?: string };
  exit: { q: string; answer: string }[];
  /** two short tasks for a later sheet's "Minns du?" when the exit questions are too long for that box */
  recall?: { q: string; answer: string }[];
}

export interface TemplateDef {
  id: string;
  /** how many different layouts the template has; the seed picks one */
  variants: number;
  make(input: TemplateInput): TemplateOutput;
}
