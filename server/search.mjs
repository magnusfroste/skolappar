// Search the catalogue the way a parent, a teacher or a pupil asks: in the title, the descriptions, the
// categories and the points of Lgr22 the app trains. A word matches the start of a word there, also
// without its usual ending (klockor → klock…), and å/ä/ö may be typed as a/o. Every word must match;
// the whole word in the title weighs most. A school year ("åk 8", "årskurs 8", "8an", "högstadiet")
// is not a word to look for but the age the apps are for. A pupil's everyday word leads to the word
// the apps use ("fake news" → källkritik, "grammatik" → ordklasser …). Only when nothing is found are
// the curriculum's own words tried (klockan → tid) – as whole words, since they are short and general.

export const fold = (v) => String(v || '').toLocaleLowerCase('sv').normalize('NFD').replace(/[̀-ͯ]/g, '');
const tokens = (v) => fold(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// A small child types one letter, or spells as it sounds ("perlmasken"): the search must still find
// the app. One or two letters look only at the names – the start of the name first, then a word in
// it, never "på" or "och" – and a longer word may be one letter off (two in a long word).
const SMALL_WORDS = new Set(['och', 'pa', 'i', 'med', 'om', 'for', 'av', 'en', 'ett', 'till', 'som', 'det', 'den', 'att']);

// Skolappar's ages (category slugs) for a school year: 0 is förskoleklass, "3-6" is really 4–6.
const AGE_OF_YEAR = (n) => (n <= 2 ? ['fk-2'] : n === 3 ? ['fk-2', '3-6'] : n <= 6 ? ['3-6'] : ['7-9']);
const STAGES = { lagstadiet: ['fk-2'], lagstadie: ['fk-2'], mellanstadiet: ['3-6'], mellanstadie: ['3-6'],
  hogstadiet: ['7-9'], hogstadie: ['7-9'], forskoleklass: ['fk-2'], forskoleklassen: ['fk-2'], forskola: ['fs'], forskolan: ['fs'], larare: ['larare'], lararapp: ['larare'], lararappar: ['larare'] };

// Phrases first, as one word: "fake news" is not a search for "fake" and "news".
const PHRASES = [[/\bfake\s+news\b/g, 'kallkritik'], [/\bfalska\s+nyheter\b/g, 'kallkritik'],
  [/\bww\s*2\b/g, 'varldskriget'], [/\bww\s*1\b/g, 'varldskriget'], [/\bpq\s*formeln\b/g, 'andragradsekvation']];

// A pupil's word -> words the apps use. Keys and values are folded (å → a); a value matches the start of
// a word, in the name (weighs more) or the texts.
const WORDS = {
  fakenews: ['kallkritik'], desinformation: ['kallkritik', 'kalla'], propaganda: ['kallkritik', 'propaganda'], nyheter: ['nyhet', 'kallkritik'],
  grammatik: ['ordklass', 'satsdel', 'tempus', 'grammar', 'ordfoljd'], grammar: ['grammatik', 'tempus', 'ordklass'],
  verb: ['verb', 'tempus'], tenses: ['tempus'], tense: ['tempus'],
  optik: ['ljus', 'lins', 'spegel'], linser: ['ljus', 'lins'], lins: ['ljus'],
  elektricitet: ['elektri', 'ohm', 'spanning', 'stromkrets', 'resistans'], strom: ['elektri', 'ohm', 'stromkrets'], kretsar: ['stromkrets', 'elektri'],
  ekonomi: ['hushall', 'pengar', 'budget', 'ekonomi'], privatekonomi: ['hushall', 'budget', 'ekonomi'], budget: ['hushall', 'ekonomi', 'pengar'],
  pengar: ['pengar', 'ekonomi', 'hushall'],
  algebra: ['ekvation', 'algebra', 'variabel', 'obekant'], ekvationer: ['ekvation'],
  linjar: ['linjar', 'rat linje', 'graf', 'funktion'], linjara: ['linjar', 'rat linje', 'graf', 'funktion'], funktioner: ['funktion', 'graf'],
  geometri: ['area', 'volym', 'geometri', 'omkrets', 'vinkel'],
  universum: ['rymd', 'solsystem', 'planet', 'universum', 'galax'], rymden: ['rymd', 'universum', 'planet', 'solsystem'], planeter: ['planet', 'solsystem'],
  klimatforandringar: ['klimat', 'vaxthus'], vaxthuseffekten: ['vaxthus', 'klimat'],
  retorik: ['argument', 'retorik'], debatt: ['argument', 'debatt'], argumentera: ['argument'],
  novell: ['novell', 'berattelse', 'skonlitteratur'], dikt: ['dikt', 'poesi', 'lyrik'], poesi: ['poesi', 'dikt', 'lyrik'],
  rattigheter: ['rattighet', 'barnkonvention'], barnkonventionen: ['barnkonvention', 'rattighet'],
  evolution: ['evolution', 'naturligt urval'], darwin: ['evolution', 'naturligt urval'],
  forintelsen: ['forintelsen', 'varldskrig'], nazism: ['nazism', 'varldskrig', 'forintelsen'], hitler: ['varldskrig', 'nazism'],
  programmera: ['programmering', 'algoritm', 'kod'], kod: ['programmering', 'kod'], koda: ['programmering', 'kod'],
  kemi: ['kemi', 'atom', 'molekyl', 'grundamne'], fysik: ['fysik', 'kraft', 'energi'], biologi: ['biologi', 'kropp', 'cell', 'arv'],
};

const SUBJECTS = { so: 'samhalle', no: 'stem' };   // Skolappar's subject slugs
// A school subject by name: the apps that train its points of Lgr22 come first.
const SUBJECT_CODES = { matematik: 'MA', matte: 'MA', historia: 'HI', samhallskunskap: 'SH', samhallskunskapen: 'SH', geografi: 'GE',
  religion: 'RE', religionskunskap: 'RE', fysik: 'FY', kemi: 'KE', biologi: 'BI', svenska: 'SV', engelska: 'EN', teknik: 'TK',
  musik: 'MU', bild: 'BL', idrott: 'IDH', hemkunskap: 'HKK', hemkonsumentkunskap: 'HKK', slojd: 'SL' };

/** A query with its school year, stage or "8an" taken out: `{ words, ages }` (ages: category slugs or null). */
export function readGrade(q) {
  let s = ` ${fold(q)} `;
  const ages = new Set();
  const years = (a, b = a) => { for (let n = Math.min(a, b); n <= Math.max(a, b); n++) for (const x of AGE_OF_YEAR(n)) ages.add(x); };
  // åk 8, årskurs 7-9, år 8, klass 8, åk8, fk, f-klass
  s = s.replace(/(?<=\s)(?:ak|arskurs|ar|klass|grade|year)\s*([0-9])(?:\s*[-–]\s*([0-9]))?(?=\s)/g, (_, a, b) => { years(+a, b ? +b : +a); return ' '; });
  // 8an, 9:an, 7or (a class), 8e
  s = s.replace(/(?<=\s)([0-9])\s*:?\s*(?:an|or|e)(?=\s)/g, (_, a) => { years(+a); return ' '; });
  s = s.replace(/(?<=\s)(?:fk|f-klass|fklass)(?=\s)/g, () => { ages.add('fk-2'); return ' '; });
  s = s.split(/\s+/).filter((w) => { const st = STAGES[w]; if (st) st.forEach((x) => ages.add(x)); return !st; }).join(' ');
  return { rest: s.trim(), ages: ages.size ? [...ages] : null };
}

function nearly(a, b) {                       // within one edit (two for long words): swap, add, drop or change a letter
  const max = a.length >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j); let prev2 = null;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev2 = prev; prev = cur;
  }
  return prev[b.length] <= max;
}

// a word inside a word of the name, as the last part of a compound: schack → luffarschack, never
// evolution → revolution (what is in front must be a word of its own, three letters or more)
const inCompound = (w, t) => { const i = t.indexOf(w); return i >= 3 || (i > 0 && t.lastIndexOf(w) >= 3); };

export function createSearch(curriculum) {
  const stemOf = (w) => fold(curriculum?.stem?.(w) ?? w);
  const pupils = (w) => (WORDS[w] || WORDS[stemOf(w)] || []);

  function searchWords(apps, q) {
    let text = ` ${q} `;
    for (const [re, to] of PHRASES) text = text.replace(re, ` ${to} `);
    const words = tokens(text).slice(0, 8);
    if (!words.length) return [];   // only signs ("%"): nothing to look for
    const docs = apps.map((a, i) => {
      const title = tokens(a.title);
      return { a, i, title, name: title.join(' '), named: title.filter((t) => !SMALL_WORDS.has(t)),
        text: tokens([a.description, a.long_description, ...(a.categories || []).map((c) => c.name),
          ...(a.curriculum || []).map((p) => `${p.text} ${p.area || ''} ${p.subject_name || ''}`)].join(' ')) };
    });
    const rank = (match) => {
      const scored = [];
      for (const d of docs) {
        let score = 0;
        for (const [k, w] of words.entries()) {
          const s = match(w, d, k);
          if (!s) { score = 0; break; }
          score += s;
        }
        if (score) scored.push([d, score]);
      }
      return scored.sort((x, y) => y[1] - x[1] || x[0].i - y[0].i).map(([d]) => d.a);
    };
    // one or two letters: only the names – but "so" and "no" are the school's names of subjects
    if (words.length === 1 && words[0].length <= 2) {
      const w = words[0];
      const subj = SUBJECTS[w];
      return rank((_, d) => (subj && (d.a.categories || []).some((c) => c.type === 'subject' && c.slug === subj) ? 4
        : d.name.startsWith(w) ? 3 : d.named.some((t) => t.startsWith(w)) ? 1 : 0));
    }
    const own = (w) => [...new Set([w, stemOf(w)])];   // the word and its stem
    // a phrase among the alternatives ("rat linje") matches two words in a row
    const has = (list, alt) => { const p = alt.split(' '); return list.some((t, i) => p.every((x, j) => (list[i + j] || '').startsWith(x))); };
    const ofSubject = (d, slug) => (d.a.categories || []).some((c) => c.type === 'subject' && c.slug === slug);
    const found = rank((w, d, k) => {
      if (SUBJECTS[w]) return ofSubject(d, SUBJECTS[w]) ? 3 : 0;
      const code = SUBJECT_CODES[w];
      if (code && !d.title.includes(w) && (d.a.curriculum || []).some((p) => p.subject === code)) return 4.5;
      if (k === 0 && d.name.startsWith(w)) return 6;                            // the name starts with it
      if (d.title.includes(w)) return 5;
      const alts = own(w);
      if (d.named.some((t) => alts.some((x) => t.startsWith(x)))) return 4;
      if (w.length >= 4 && d.title.some((t) => inCompound(w, t))) return 3;
      if (d.text.some((t) => alts.some((x) => t.startsWith(x)))) return 1;
      const theirs = pupils(w);
      return theirs.some((x) => has(d.title, x)) ? 2 : theirs.some((x) => has(d.text, x)) ? 1 : 0;
    });
    if (found.length) return found;
    // spelt as it sounds: a word in the name one letter off (perlmasken → pärlmasken)
    // anywhere in a word of the name, a letter more or less: shack → schack, luffarschack
    const close = (w, t) => { if (nearly(w, t)) return true; for (let i = 0; i < t.length; i++) for (const n of [w.length - 1, w.length, w.length + 1]) if (i + n <= t.length && nearly(w, t.slice(i, i + n))) return true; return false; };
    const near = rank((w, d) => (w.length >= 4 && d.title.some((t) => close(w, t)) ? 2 : 0));
    if (near.length) return near;
    const theirs = (w) => (curriculum?.synonyms?.(w) || []).flatMap((x) => tokens(x));
    return rank((w, d) => {
      const alts = theirs(w);
      if (!alts.length) return d.title.concat(d.text).some((t) => t.startsWith(w)) ? 1 : 0;
      return d.title.some((t) => alts.includes(t)) ? 2 : d.text.some((t) => alts.includes(t)) ? 1 : 0;
    });
  }

  /** The apps that answer `q`, best first. A school year in `q` keeps the apps for that age. */
  return function searchApps(apps, q) {
    const { rest, ages } = readGrade(q);
    if (!ages) return searchWords(apps, q);
    const forAge = (a) => (a.categories || []).some((c) => c.type === 'age' && ages.includes(c.slug));
    const theirs = apps.filter(forAge);
    if (!rest) return theirs;                                   // "åk 8": every app for that age
    const hits = searchWords(theirs, rest);
    if (hits.length) return hits;
    // nothing for that age: the apps for other ages are better than nothing, said by the order
    return searchWords(apps, rest);
  };
}
