// Helpers shared by the templates: Swedish number formatting and "make N tasks with different answers".
import type { Rng } from '../rng.ts';
import type { Noun } from '../themes.ts';
import { NAMES } from '../themes.ts';

/** 1234.5 -> "1 234,5" (Swedish: a decimal comma, a thin space between thousands). */
export function sv(x: number, decimals?: number): string {
  const fixed = decimals == null ? String(round(x, 6)) : x.toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const sign = int.startsWith('-') ? '−' : '';
  const digits = int.replace('-', '');
  const grouped = digits.length > 4 ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : digits;
  return sign + grouped + (frac ? ',' + frac : '');
}

export const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** "2 kottar", "1 kotte" */
export const count = (k: number, noun: Noun) => `${sv(k)} ${k === 1 ? noun.sg : noun.pl}`;

/**
 * Make `k` tasks whose keys (normally the answer) are all different and not in `taken`.
 * Gives up after many tries and returns what it has (the tests check that this never happens).
 */
export function distinct<T>(rng: Rng, k: number, make: () => T, key: (t: T) => string, taken: Set<string> = new Set()): T[] {
  const out: T[] = [];
  for (let tries = 0; out.length < k && tries < 4000; tries++) {
    const t = make();
    const id = key(t);
    if (!id || taken.has(id)) continue;   // an empty key: the maker gave up on this one
    if (avoided && avoided.has(itemKey(t as object))) continue; // a booklet has this task on an earlier sheet
    taken.add(id);
    out.push(t);
  }
  return out;
}

// A booklet makes its sheets one after the other, and no sheet repeats a task of an earlier one: while a
// sheet is made, the tasks to stay away from are here (set by `avoiding`, never left set).
let avoided: ReadonlySet<string> | null = null;
export function avoiding<T>(tasks: ReadonlySet<string> | null | undefined, fn: () => T): T {
  const before = avoided;
  avoided = tasks && tasks.size ? tasks : null;
  try { return fn(); } finally { avoided = before; }
}

/** What a task is, whatever its number and its answer ("47 + 8 = □", a clock at 3:30 to read, {3/4} of a circle to shade). */
export function itemKey(it: object): string {
  const x = it as Record<string, unknown>;
  if (typeof x.prompt === 'string') return `grid:${x.prompt}`;
  if (typeof x.h === 'number' && typeof x.m === 'number') return `clock:${x.mode}:${x.h}:${x.m}`;
  if (typeof x.parts === 'number') return `fraction:${x.mode}:${x.shape}:${x.shaded}/${x.parts}:${x.from || 0}:${x.as || ''}`;
  if (typeof x.shaded === 'number') return `hundred:${x.mode}:${x.shaded}`;
  if (typeof x.a === 'string' && typeof x.b === 'string') return `compare:${x.a}|${x.b}`;
  if (typeof x.text === 'string') return `words:${x.text}`;
  return `other:${JSON.stringify({ ...x, n: undefined, answer: undefined, note: undefined, codable: undefined })}`;
}

/** Different names for a story. */
export function names(rng: Rng, k: number): string[] {
  return rng.shuffle(NAMES).slice(0, k);
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The greatest common divisor. */
export const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** The level's value from a list of three. */
export const byLevel = <T,>(level: number, values: [T, T, T]): T => values[level - 1];

/** Two pupils for "Vem har rätt?": one says the typical mistake, one the right answer (in random order). */
export function duel(rng: Rng, wrong: string, right: string) {
  const [wrongWho, rightWho] = names(rng, 2);
  const claims = rng.chance(0.5)
    ? [{ who: wrongWho, says: wrong }, { who: rightWho, says: right }]
    : [{ who: rightWho, says: right }, { who: wrongWho, says: wrong }];
  return { claims, wrongWho, rightWho };
}

export const ASK = 'Vem har rätt? Förklara hur du tänker.';

/** A whole "Vem har rätt?": the mistake, the right answer, the key's line and what the mistake shows. */
export function mistake(rng: Rng, wrong: string, right: string, answer: string, why: string, visual?: import('../types.ts').Visual, ask = ASK): import('../types.ts').Misconception {
  const du = duel(rng, wrong, right);
  return { claims: du.claims, ask, answer: `${du.rightWho}: ${answer}`, wrong: why, visual };
}
