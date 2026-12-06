// The curriculum as data, from Skolverket's open data (server/content/lgr22.json, built by
// scripts/lgr22.mjs): per subject the central content, the purpose with its long-term goals and the
// criteria, and the curriculum's own parts. Every point of the central content has an id by position:
// <subject>.<stage>.<area>.<point>, e.g. MA.1-3.1.2; an area is the id without the last part.
//
// Which curriculum this is, its regulation, version and how long it is valid are data too (the file
// and server/content/laroplan-2028.json): Lgr22 is replaced in 2028, so nothing below names it.
// Everything that hands out text hands out a reference with it (`ref`): where the words stand.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, 'content', 'lgr22.json');
const changeFile = join(here, 'content', 'laroplan-2028.json');

/** "Hem- och konsumentkunskap" -> hem-och-konsumentkunskap: a subject's part of an address. */
export const subjectSlug = (name) => String(name).toLocaleLowerCase('sv').replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** "4-6" -> [4, 5, 6] */
export const stageGrades = (stage) => { const [a, b] = String(stage).split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };
/** "4-6" -> "årskurs 4–6" */
export const stageLabel = (stage, word = 'årskurs') => `${word} ${String(stage).replace('-', '–')}`;

export const POINT_ID = '^[A-ZÅÄÖ]{2,4}\\.\\d-\\d\\.\\d{1,2}\\.\\d{1,2}$';
export const AREA_ID = '^[A-ZÅÄÖ]{2,4}\\.\\d-\\d\\.\\d{1,2}$';

export function loadCurriculum() {
  const { source, subjects, curriculum: head = {} } = JSON.parse(readFileSync(file, 'utf8'));
  const change = JSON.parse(readFileSync(changeFile, 'utf8'));
  const points = new Map();
  const areas = new Map();
  for (const s of subjects) {
    for (const st of s.stages) {
      st.areas.forEach((a, ai) => {
        const areaId = `${s.code}.${st.stage}.${ai + 1}`;
        areas.set(areaId, { id: areaId, subject: s.code, subject_name: s.name, stage: st.stage, area: a.name });
        a.points.forEach((text, pi) => {
          const id = `${areaId}.${pi + 1}`;
          points.set(id, { id, subject: s.code, subject_name: s.name, stage: st.stage, area_id: areaId, area: a.name, text });
        });
      });
    }
  }
  const all = [...points.values()];

  /** The subjects with their stages and areas (no points): what there is to ask for. */
  const overview = () => subjects.map((s) => ({
    subject: s.code, name: s.name,
    stages: s.stages.map((st) => ({ stage: st.stage, areas: st.areas.map((a, ai) => ({ id: `${s.code}.${st.stage}.${ai + 1}`, name: a.name, points: a.points.length })) })),
  }));

  // Lgr22 is written in general terms: a parent's or agent's word is often not in it ("klockan" is
  // "tid", "gånger" is "räknesätt"). These lead such words to the words the curriculum uses.
  const SYNONYMS = {
    klocka: ['tid'], klockan: ['tid'], klockor: ['tid'], timme: ['tid'], minut: ['tid'], kalender: ['tid'],
    plus: ['räknesätt'], minus: ['räknesätt'], addition: ['räknesätt'], subtraktion: ['räknesätt'],
    gånger: ['räknesätt'], multiplikation: ['räknesätt'], division: ['räknesätt'], tabell: ['räknesätt'], gångertabell: ['räknesätt'],
    tiokamrater: ['delas upp', 'naturliga tal'], talkamrater: ['delas upp', 'naturliga tal'], räkna: ['räknesätt', 'antal'],
    pengar: ['pengar', 'ekonomi'], mynt: ['pengar'], former: ['geometriska'], figurer: ['geometriska'], mäta: ['mätning'], längd: ['längd'],
    stavning: ['stavning'], stava: ['stavning'], läsa: ['läsa', 'läsning'], läsning: ['läsa'], rim: ['rim', 'ljud'], bokstäver: ['bokstäver', 'ljud'],
    glosor: ['ord'], ordförråd: ['ord'], engelska: ['engelska'], programmering: ['programmering'], karta: ['kartor'], kartor: ['kartor'],
    djur: ['djur'], kroppen: ['kroppen', 'människokroppen'], väder: ['väder'], musik: ['musik'], noter: ['noter', 'musik'],
  };
  const SUBJECT_ALIASES = { matte: 'MA', matematik: 'MA', svenska: 'SV', engelska: 'EN', no: null, so: null, bild: 'BL', musik: 'MU', teknik: 'TK',
    idrott: 'IDH', gympa: 'IDH', hemkunskap: 'HKK', sva: 'SVA', religion: 'RE', samhällskunskap: 'SH', biologi: 'BI', fysik: 'FY', kemi: 'KE', geografi: 'GE', historia: 'HI', slöjd: 'SL' };
  // a Swedish word without its usual endings, so "klockor" and "klockan" both find "klock…"
  const stem = (w) => (w.length > 5 ? w.replace(/(orna|arna|erna|ens|ans|en|an|et|or|ar|er|na|n)$/u, '') : w);
  const lower = (v) => String(v || '').trim().toLocaleLowerCase('sv');

  function subjectCode(subject) {
    const s = lower(subject);
    if (!s) return null;
    if (s in SUBJECT_ALIASES && SUBJECT_ALIASES[s]) return SUBJECT_ALIASES[s];
    const hit = subjects.find((x) => x.code.toLocaleLowerCase('sv') === s || x.name.toLocaleLowerCase('sv') === s || subjectSlug(x.name) === s);
    return hit ? hit.code : undefined;   // undefined: given but not known
  }

  /**
   * Points by subject (code, name or a common short name like "matte"), stage, area and words. A word
   * matches the point's text or area name, its stem, or the curriculum's word for it (SYNONYMS); with
   * several words the points that match most come first. Returns the points; `unknownSubject` when the
   * subject was not recognised.
   */
  function search({ subject, stage, area, q, limit = 60 } = {}) {
    const code = subjectCode(subject);
    if (code === undefined) return Object.assign([], { unknownSubject: true });
    const words = lower(q).split(/[\s,]+/).filter(Boolean);
    const alternatives = words.map((w) => [...new Set([w, stem(w), ...(SYNONYMS[w] || SYNONYMS[stem(w)] || [])])]);
    const scored = [];
    for (const p of all) {
      if ((code && p.subject !== code) || (stage && p.stage !== stage) || (area && p.area_id !== area)) continue;
      if (!alternatives.length) { scored.push([p, 0]); continue; }
      const hay = `${p.text} ${p.area}`.toLocaleLowerCase('sv');
      const score = alternatives.filter((alts) => alts.some((a) => hay.includes(a))).length;
      if (score) scored.push([p, score]);
    }
    return scored.sort((a, b) => b[1] - a[1]).map(([p]) => p).slice(0, limit);
  }


  // ---------- the whole curriculum: purpose, criteria, parts – each with where it stands ----------

  /** Which curriculum this is and until when – from data. `valid` and `replaced` come from laroplan-2028.json. */
  const meta = {
    id: head.id, short: head.short, name: head.name, version: head.version, modified: head.modified,
    regulation: head.regulation ? `SKOLFS ${head.regulation}` : '', valid_from: head.valid_from,
    valid: change.replaces === head.id ? change.valid : null,
    source: { publisher: source.publisher, name: source.name, fetched: source.fetched, documentation: source.documentation },
  };
  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const subjectOf = (subject) => byCode.get(subjectCode(subject)) || null;

  /** Where a piece of text stands: enough to cite it, and to see when it stops being true. */
  function ref(s, kind, where = {}) {
    const kinds = { content: 'centralt innehåll', purpose: 'syfte', criteria: 'kriterier', part: 'läroplanens inledande delar' };
    const label = s
      ? [`${meta.short}, kursplanen i ${s.name.toLocaleLowerCase('sv')}`, where.label || kinds[kind]].join(', ')
      : [meta.short, where.label].filter(Boolean).join(', ');
    return {
      curriculum: meta.id, curriculum_name: meta.short, kind,
      regulation: s ? `SKOLFS ${s.regulation}` : meta.regulation,
      version: s ? s.version : meta.version, modified: s ? s.modified : meta.modified,
      valid: meta.valid?.short || null,
      ...(s ? { subject: s.code, subject_name: s.name } : {}),
      ...(where.id ? { id: where.id } : {}), ...(where.stage ? { stage: where.stage } : {}),
      ...(where.year ? { year: where.year } : {}), ...(where.step ? { step: where.step } : {}),
      label,
    };
  }

  /** The stage a grade (1–9) belongs to in a subject ("1-3"; hem- och konsumentkunskap has "1-6"), or null. */
  function stageFor(subject, grade) {
    const s = subjectOf(subject);
    const g = Number(grade);
    return s?.stages.find((st) => stageGrades(st.stage).includes(g))?.stage || null;
  }

  /** The subjects: code, name, address part and stages. */
  const subjectList = () => subjects.map((s) => ({ code: s.code, name: s.name, slug: subjectSlug(s.name), stages: s.stages.map((st) => st.stage), criteria_years: [...new Set(s.criteria.map((c) => c.year))] }));

  /** A stage's central content: areas with their points, each point with id and text. */
  function content(subject, stage) {
    const s = subjectOf(subject);
    const st = s?.stages.find((x) => x.stage === stage);
    if (!st) return null;
    return {
      ref: ref(s, 'content', { stage, label: `centralt innehåll i ${stageLabel(stage)}` }),
      areas: st.areas.map((a, ai) => {
        const id = `${s.code}.${stage}.${ai + 1}`;
        return { id, name: a.name, points: a.points.map((text, pi) => ({ id: `${id}.${pi + 1}`, text })) };
      }),
    };
  }

  /** A subject's purpose: the running text, and the long-term goals ("förmågor") it ends in. */
  function purpose(subject) {
    const s = subjectOf(subject);
    if (!s) return null;
    const firstGoal = s.purpose.findIndex((b) => b.type === 'li');
    const intro = firstGoal > 0 && s.purpose[firstGoal - 1].type === 'p' ? firstGoal - 1 : firstGoal;
    return {
      ref: ref(s, 'purpose', { id: `${s.code}.syfte` }),
      description: s.description,
      text: s.purpose.slice(0, intro).filter((b) => b.type === 'p').map((b) => b.text),
      goals_intro: intro < firstGoal ? s.purpose[intro].text : '',
      goals: s.purpose.filter((b) => b.type === 'li').map((b) => b.text),
    };
  }

  /**
   * A subject's criteria, optionally for one year ("3", "6", "9") and step (E, C, A …). Each: {year, step?,
   * heading, text[] (paragraphs), emphasis[] (the words the curriculum sets in bold), ref}.
   */
  function criteria(subject, { year, step } = {}) {
    const s = subjectOf(subject);
    if (!s) return null;
    return s.criteria
      .filter((c) => (!year || c.year === String(year)) && (!step || c.step === String(step).toUpperCase()))
      .map((c) => ({ ...c, emphasis: c.emphasis || [], ref: ref(s, 'criteria', { id: `${s.code}.kriterier.${c.year}${c.step ? `.${c.step}` : ''}`, year: c.year, step: c.step, label: c.heading.charAt(0).toLocaleLowerCase('sv') + c.heading.slice(1) }) }));
  }

  /** The curriculum's own parts (värdegrund, övergripande mål, förskoleklass, fritidshem): all, or one by its number. */
  function parts(id) {
    const all = (head.sections || []).map((sec) => ({ id: sec.id, heading: sec.heading, blocks: sec.blocks, ref: ref(null, 'part', { id: `${meta.id}.del.${sec.id}`, label: `del ${sec.heading}` }) }));
    return id === undefined ? all : all.find((p) => p.id === String(id)) || null;
  }

  // Every piece of text that can be quoted, once: {text, kind, subject?, stage?, year?, ref}
  const sentences = (text) => text.match(/[^.!?]+(?:[.!?]+(?=\s+[A-ZÅÄÖ]|$)|$)/gu)?.map((x) => x.trim()).filter(Boolean) || [text];
  let quotable;
  function allQuotes() {
    if (quotable) return quotable;
    quotable = [];
    for (const s of subjects) {
      for (const st of s.stages) {
        const c = content(s.code, st.stage);
        for (const a of c.areas) for (const p of a.points) quotable.push({ text: p.text, context: a.name, kind: 'content', subject: s.code, stage: st.stage, ref: { ...c.ref, id: p.id, label: `${c.ref.label}: ${a.name}` } });
      }
      const pu = purpose(s.code);
      [...pu.text, ...pu.goals.map((g) => `${pu.goals_intro} ${g}`.trim())].forEach((text, i) => quotable.push({ text, context: 'Syfte', kind: 'purpose', subject: s.code, ref: { ...pu.ref, id: `${s.code}.syfte.${i + 1}` }, ...(i >= pu.text.length ? { quote: pu.goals[i - pu.text.length] } : {}) }));
      for (const c of criteria(s.code)) {
        const stage = s.stages.find((st) => stageGrades(st.stage).includes(Number(c.year)))?.stage;
        c.text.forEach((para, pi) => sentences(para).forEach((text) => quotable.push({ text, context: c.heading, kind: 'criteria', subject: s.code, stage, year: c.year, ...(c.step ? { step: c.step } : {}), ref: { ...c.ref, id: `${c.ref.id}.${pi + 1}` } })));
      }
    }
    for (const part of parts()) {
      let under = part.heading;
      part.blocks.forEach((b, i) => {
        if (b.type.startsWith('h')) { under = b.text; return; }
        quotable.push({ text: b.text, context: under, kind: 'part', part: part.id, ref: { ...part.ref, id: `${part.ref.id}.${i + 1}` } });
      });
    }
    return quotable;
  }

  /**
   * Full-text search across central content, purpose and criteria (and the curriculum's own parts when asked
   * for with kinds: ['part']): exact quotes with where they stand. Everyday words are led to the curriculum's
   * (klockan -> tid) as in search(). {q, subject, stage, grade, kinds, limit} -> [{quote, context, kind, ref}].
   * `quote` is always an exact piece of the stored text.
   */
  function quotes({ q, subject, stage, grade, kinds = ['content', 'purpose', 'criteria'], limit = 20 } = {}) {
    const code = subjectCode(subject);
    if (code === undefined) return Object.assign([], { unknownSubject: true });
    const words = lower(q).split(/[^\p{L}\p{N}%]+/u).filter((w) => w.length > 1);
    if (!words.length) return [];
    const alternatives = words.map((w) => [...new Set([w, stem(w), ...(SYNONYMS[w] || SYNONYMS[stem(w)] || [])])]);
    const order = { content: 0, criteria: 1, purpose: 2, part: 3 };
    const scored = [];
    for (const item of allQuotes()) {
      if (!kinds.includes(item.kind) || (code && item.subject !== code)) continue;
      const st = item.subject ? (stage || (grade !== undefined && grade !== '' ? stageFor(item.subject, grade) : null)) : null;
      if (st && item.stage && item.stage !== st) continue;
      const hay = `${item.text} ${item.context}`.toLocaleLowerCase('sv');
      const score = alternatives.filter((alts) => alts.some((a) => hay.includes(a))).length;
      if (score) scored.push([item, score]);
    }
    return scored.sort((a, b) => b[1] - a[1] || order[a[0].kind] - order[b[0].kind]).slice(0, limit)
      .map(([item]) => ({ quote: item.quote || item.text, context: item.context, kind: item.kind, ref: item.ref }));
  }

  /** Is this text, word for word, in the stored curriculum? (What a page or an answer may show as a quote.) */
  let stored;
  function isQuote(text) {
    stored ||= [...subjects.flatMap((s) => [...s.description, ...s.purpose.map((b) => b.text), ...s.criteria.flatMap((c) => [c.heading, ...c.text]),
      ...s.stages.flatMap((st) => st.areas.flatMap((a) => [a.name, ...a.points]))]), ...(head.sections || []).flatMap((sec) => [sec.heading, ...sec.blocks.map((b) => b.text)])];
    const t = String(text);
    return stored.some((x) => x.includes(t));
  }

  return {
    source,
    meta,
    change,
    subjects: subjectList,
    subject: (subject) => { const s = subjectOf(subject); return s ? subjectList().find((x) => x.code === s.code) : null; },
    stageFor,
    content,
    purpose,
    criteria,
    parts,
    quotes,
    isQuote,
    overview,
    search,
    /** A word without its usual ending (klockan → klock). */
    stem: (word) => stem(lower(word)),
    /** The curriculum's own words for an everyday word (klockan → tid); empty when there are none. */
    synonyms: (word) => { const w = lower(word); return SYNONYMS[w] || SYNONYMS[stem(w)] || []; },
    subjectCode,
    point: (id) => points.get(id) || null,
    area: (id) => areas.get(id) || null,
    /** {known, unknown} for a list of point ids. */
    sort(ids = []) {
      const unique = [...new Set(ids)];
      return { known: unique.filter((id) => points.has(id)), unknown: unique.filter((id) => !points.has(id)) };
    },
  };
}
