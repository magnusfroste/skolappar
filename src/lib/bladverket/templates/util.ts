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
    taken.add(id);
    out.push(t);
  }
  return out;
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
