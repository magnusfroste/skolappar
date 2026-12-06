// Where a line of text may break. A calculation ("47 + 8 = □", "□ · □ = 30", "6 rest 2") and a number
// sequence ("3, 6, □, 12, …") are one unit: the page never breaks a line inside one.

export interface Run { text: string; math: boolean }

const VALUE = /^(?:\(?−?\d[\d\u2009,:]*\)?(?:\u00a0(?:%|kr|cm|mm|km|m))?|□(?:\u00a0%)?|\{\d+\/\d+\})[,.;!?]*$/;
const OPERATOR = /^[+−·/=<>]$/;
const UNIT = /^(?:%|kr|cm|mm|km|m²|m)[,.;!?]*$/;
const GLUE = /^(?:rest|av|…,?|\?)$/;
const ENDS = /[.!?]$/;

/** The text as runs of words; `math` marks a calculation or a sequence that stays on one line. */
export function mathRuns(text: string): Run[] {
  const words = text.split(/ +/);
  const out: Run[] = [];
  const plain: string[] = [];
  const flush = () => { if (plain.length) out.push({ text: plain.join(' '), math: false }); plain.length = 0; };
  for (let i = 0; i < words.length;) {
    if (!VALUE.test(words[i])) { plain.push(words[i++]); continue; }
    // as far as the calculation goes: values, signs, units – to the end of the sentence at most
    let j = i;
    while (j < words.length && (VALUE.test(words[j]) || OPERATOR.test(words[j]) || UNIT.test(words[j]) || GLUE.test(words[j]))) {
      j++;
      if (ENDS.test(words[j - 1]) && words[j - 1] !== '?') break;
    }
    while (j > i && (words[j - 1] === 'av' || words[j - 1] === 'rest')) j--; // a word that leads nowhere is no part of it
    const run = words.slice(i, j);
    const signs = run.filter((w) => OPERATOR.test(w) || w === 'rest' || w === 'av' || w.startsWith('□')).length;
    const listed = run.filter((w) => /,$/.test(w)).length;
    if (run.length >= 3 && (signs > 0 || listed >= 2)) { flush(); out.push({ text: run.join(' '), math: true }); i = j; }
    else plain.push(words[i++]);
  }
  flush();
  return out;
}
