// The search line: "åk 3 matte procent nivå 1" -> grade 3, template procent, level 1;
// "häfte bråk åk 4" -> a booklet (a whole work area), "… 8 blad" or "… tre veckor" its length.
import { SHEET_TEMPLATES } from '../../../server/content/bladverket.mjs';
import { THEMES } from './themes.ts';

export interface Query {
  grade: number | null;
  level: 1 | 2 | 3 | null;
  template: string | null;
  theme: string | null;
  color: boolean | null;
  /** a booklet is asked for ("häfte", "arbetsområde", "tre veckor") – and how many sheets, when it says */
  booklet: boolean;
  length: 4 | 6 | 8 | null;
  /** words that matched nothing (shown as "Hittade inget för …") */
  unknown: string[];
}

const GRADE_WORDS: Record<string, number> = { ettan: 1, tvåan: 2, trean: 3, fyran: 4, femman: 5, sexan: 6, ettor: 1, tvåor: 2, treor: 3, fyror: 4, femmor: 5, sexor: 6 };
const LEVEL_WORDS: Record<string, 1 | 2 | 3> = { lätt: 1, lätta: 1, enkel: 1, grund: 1, medel: 2, mellan: 2, svår: 3, svåra: 3, svårt: 3, utmanande: 3, utmaning: 3 };
const THEME_WORDS: Record<string, string> = {
  rymd: 'rymd', rymden: 'rymd', planeter: 'rymd', raket: 'rymd', skog: 'skog', skogen: 'skog', kotten: 'skog', hav: 'hav', havet: 'hav',
  fisk: 'hav', fiskar: 'hav', fotboll: 'fotboll', fotbollen: 'fotboll', godis: 'godis', godisbutik: 'godis', godisbutiken: 'godis', enkelt: 'enkel', tema: '',
};
const IGNORE = new Set(['matte', 'matematik', 'ma', 'åk', 'ak', 'årskurs', 'klass', 'nivå', 'niva', 'stencil', 'stenciler', 'stencilen', 'blad', 'arbetsblad', 'för', 'med', 'och', 'i', 'på', 'om', 'en', 'ett', 'till', 'stjärna', 'stjärnor', 'uppgifter', 'övningar', 'träna']);

const lower = (s: string) => s.toLocaleLowerCase('sv');

export function parseQuery(text: string): Query {
  const q: Query = { grade: null, level: null, template: null, theme: null, color: null, booklet: false, length: null, unknown: [] };
  let s = ` ${lower(text || '')} `.replace(/[,.;!?]/g, ' ');

  const take = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    const m = re.exec(s);
    if (m) { fn(m); s = s.replace(m[0], ' '); }
  };
  take(/(?:åk|ak|årskurs|klass|år)\s*([1-9])\b/, (m) => { q.grade = Number(m[1]); });
  // a booklet: the word itself, a number of sheets or a number of weeks (two sheets a week)
  const WEEKS: Record<string, 4 | 6 | 8> = { 1: 4, 2: 4, 3: 6, 4: 8, en: 4, två: 4, tre: 6, fyra: 8, ett: 4, par: 4 };
  take(/\s([1-4]|en|ett|två|tre|fyra|par)\s+veckor?(?=\s)/, (m) => { q.booklet = true; q.length = WEEKS[m[1]]; });
  take(/\s(4|6|8|fyra|sex|åtta)\s+blad(?=\s)/, (m) => { q.length = ({ 4: 4, 6: 6, 8: 8, fyra: 4, sex: 6, åtta: 8 } as Record<string, 4 | 6 | 8>)[m[1]]; q.booklet = true; });
  take(/\s(?:häften?|häftet|arbetshäften?|arbetsområden?|arbetsområdet|kapitel|kapitlet|planering)(?=\s)/, () => { q.booklet = true; });
  take(/(?:nivå|niva|level)\s*([1-3])\b/, (m) => { q.level = Number(m[1]) as 1 | 2 | 3; });
  take(/\b([1-3])\s*stjärn\w*/, (m) => { q.level = Number(m[1]) as 1 | 2 | 3; });
  take(/★{1,3}/, (m) => { q.level = m[0].length as 1 | 2 | 3; });
  take(/svart-?vit\w*|s\/v|gråskala/, () => { q.color = false; });
  take(/\bi färg\b|\bfärg(?:utskrift)?\b/, () => { q.color = true; });

  const scores = new Map<string, number>();
  const tokens = s.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (q.grade == null && GRADE_WORDS[tok]) { q.grade = GRADE_WORDS[tok]; continue; }
    if (q.grade == null && /^[1-6]$/.test(tok)) { q.grade = Number(tok); continue; }
    if (q.level == null && LEVEL_WORDS[tok]) { q.level = LEVEL_WORDS[tok]; continue; }
    if (tok in THEME_WORDS) { if (THEME_WORDS[tok]) q.theme = THEME_WORDS[tok]; continue; }
    if (IGNORE.has(tok)) continue;
    let hit = false;
    for (const t of SHEET_TEMPLATES) {
      const words = [t.id, lower(t.title), ...t.words.map(lower)];
      let score = 0;
      for (const w of words) {
        if (w === tok) score = Math.max(score, 3);
        else if (tok.length >= 4 && (w.startsWith(tok) || tok.startsWith(w)) && w.length >= 4) score = Math.max(score, 2);
        else if (tok.length >= 5 && w.length >= 5 && (tok.includes(w) || w.includes(tok))) score = Math.max(score, 1);
      }
      if (score) { hit = true; scores.set(t.id, (scores.get(t.id) || 0) + score); }
    }
    const theme = THEMES.find((th) => lower(th.name) === tok);
    if (theme) { q.theme = theme.id; continue; }
    if (!hit) q.unknown.push(tok);
  }
  // multi-word names ("delat med", "genom tian")
  for (const t of SHEET_TEMPLATES) for (const w of t.words) if (w.includes(' ') && s.includes(` ${w} `)) scores.set(t.id, (scores.get(t.id) || 0) + 3);
  if (scores.size) q.template = [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0];
  if (q.grade != null && (q.grade < 1 || q.grade > 9)) q.grade = null;
  return q;
}
