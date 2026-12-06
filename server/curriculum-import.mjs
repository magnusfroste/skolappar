// From Skolverket's open Syllabus API to the shape we store (server/content/lgr22.json). One parser for
// the import (scripts/lgr22.mjs) and for the check that asks whether Skolverket changed something
// (server/curriculum-check.mjs) – so "the same" means the same after the same reading.
//
// Nothing here knows which curriculum it reads: the code of the curriculum and the list of syllabuses
// are arguments. Lgr22 is replaced in 2028; the next one is another call, not another parser.
import { createHash } from 'node:crypto';

export const SYLLABUS_API = 'https://api.skolverket.se/syllabus/v1';

/** What we import today. Mother tongues, sign language, Sami, dance, Jewish studies and modern languages are left out. */
export const LGR22 = {
  curriculum: 'LGR22',
  subjects: ['GRGRBIL01', 'GRGRBIO01', 'GRGRENG01', 'GRGRFYS01', 'GRGRGEO01', 'GRGRHIS01', 'GRGRHKK01', 'GRGRIDR01', 'GRGRKEM01',
    'GRGRMAT01', 'GRGRMUS01', 'GRGRREL01', 'GRGRSAM01', 'GRGRSLJ01', 'GRGRSVE01', 'GRGRSVA01', 'GRGRTEK01'],
};

// The central content's points have been read with this since the first import; their text and order
// are what apps link to (ids by position), so it stays exactly as it was.
const clean = (html) => html.replace(/<[^>]+>/g, ' ').replace(/­/g, '').replace(/&amp;/g, '&').replace(/&nbsp;| /g, ' ')
  .replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

const ENTITIES = { amp: '&', nbsp: ' ', ndash: '–', mdash: '—', quot: '"', rdquo: '”', ldquo: '“', shy: '', lt: '<', gt: '>', eacute: 'é', aring: 'å', auml: 'ä', ouml: 'ö', Aring: 'Å', Auml: 'Ä', Ouml: 'Ö' };
/** Running text: tags and soft hyphens gone, entities read, one space between words, none before a full stop or comma. */
const text = (html) => html.replace(/<\/?(?:strong|em|b|i)>/g, '').replace(/<[^>]+>/g, ' ').replace(/­/g, '').replace(/ /g, ' ')
  .replace(/&([a-zA-Z]+);/g, (m, name) => (name in ENTITIES ? ENTITIES[name] : ' '))
  .replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();

/**
 * HTML -> blocks in reading order: {type: 'h2'…'h5' | 'p' | 'li', text, level? (2 for a list inside a list),
 * emphasis? (what the source marks with <strong>)}. Anything else than headings, paragraphs and lists stops the import.
 */
export function blocks(html) {
  const out = [];
  let current = null;
  let depth = 0;
  const flush = () => {
    if (!current) return;
    const t = text(current.html);
    if (t) {
      // "<strong>i</strong> <strong>huvudsak</strong>" is one phrase in bold
      const emphasis = [...current.html.replace(/<\/strong>(\s*)<strong>/g, '$1').matchAll(/<strong>(.*?)<\/strong>/gs)].map((m) => text(m[1])).filter(Boolean);
      out.push({ type: current.type, ...(current.type === 'li' && depth > 1 ? { level: depth } : {}), text: t, ...(emphasis.length ? { emphasis } : {}) });
    }
    current = null;
  };
  for (const part of String(html).split(/(<\/?(?:h[1-6]|p|ul|ol|li)(?:\s[^>]*)?>)/i)) {
    const tag = /^<(\/?)(h[1-6]|p|ul|ol|li)(?:\s[^>]*)?>$/i.exec(part);
    if (!tag) {
      if (current) current.html += part;
      else if (text(part)) out.push({ type: 'p', text: text(part) });   // loose text between blocks
      continue;
    }
    const [, closing, nameRaw] = tag;
    const name = nameRaw.toLowerCase();
    if (name === 'ul' || name === 'ol') { flush(); depth += closing ? -1 : 1; continue; }
    flush();
    if (!closing) current = { type: name, html: '' };
  }
  flush();
  const odd = /<(?!\/?(?:h[1-6]|p|ul|ol|li|strong|em|br|i|b)\b)[a-z][^>]*>/i.exec(String(html));
  if (odd) throw new Error(`markup the reader does not know: ${odd[0]}`);
  return out;
}

const regulation = (o) => [o.skolfsGrund, o.skolfsAndring && o.skolfsAndring !== o.skolfsGrund ? o.skolfsAndring : null].filter(Boolean).join(', ändrad ');

/** One syllabus (the `subject` of GET /subjects/<code>) as we store it. */
export function parseSubject(s) {
  const stages = [];
  for (const cc of s.centralContents) {
    if (/<li>(?:(?!<\/li>).)*<ul/s.test(cc.text)) throw new Error(`${s.code} ${cc.year}: nested list – the parser needs a look`);
    const areas = [];
    for (const part of cc.text.split(/(?=<h4>)/).slice(1)) {
      const name = clean(/<h4>(.*?)<\/h4>/s.exec(part)[1]);
      const points = [...part.matchAll(/<li>(.*?)<\/li>/gs)].map((m) => clean(m[1])).filter(Boolean);
      if (!points.length) throw new Error(`${s.code} ${cc.year} ${name}: no points`);
      areas.push({ name, points });
    }
    if (!areas.length) throw new Error(`${s.code} ${cc.year}: no areas`);
    stages.push({ stage: cc.year, areas });
  }
  // criteria: {year, step (E…A; none where there are no grades), heading, blocks}
  const criteria = (s.knowledgeRequirements || []).map((k) => {
    const all = blocks(k.text);
    const headings = all.filter((b) => b.type !== 'p');
    const body = all.filter((b) => b.type === 'p');
    if (!headings.length || !body.length || headings.some((b) => b.type !== 'h3')) throw new Error(`${s.code} criteria ${k.year}${k.gradeStep || ''}: not a heading and paragraphs`);
    const emphasis = body.flatMap((b) => b.emphasis || []);
    return {
      year: String(k.year), ...(k.gradeStep ? { step: k.gradeStep } : {}), heading: headings[headings.length - 1].text,
      text: body.map((b) => b.text), ...(emphasis.length ? { emphasis } : {}),
    };
  });
  const purpose = blocks(s.purpose).map(({ type, text: t }) => ({ type, text: t }));
  if (!purpose.some((b) => b.type === 'li')) throw new Error(`${s.code}: a purpose without its list of long-term goals`);
  return {
    code: s.designation, name: s.name, syllabus: s.code, version: s.version, modified: s.modifiedDate, regulation: regulation(s), stages,
    valid_from: s.startDate, grade_scale: s.gradeScale,
    description: blocks(s.description).map((b) => b.text),
    purpose, criteria,
  };
}

/** The curriculum's own parts (the `curriculum` of GET /curriculums/<code>): värdegrund, övergripande mål, förskoleklass, fritidshem. */
export function parseCurriculum(c) {
  return {
    id: c.code,
    // "LGR22" is how the API writes it; people write Lgr22
    short: c.code.charAt(0) + c.code.slice(1).toLowerCase(),
    name: c.name, version: c.version, modified: c.modifiedDate, regulation: regulation(c), valid_from: c.startDate,
    sections: [...c.sections].sort((a, b) => a.sortOrder - b.sortOrder).map((sec, i) => ({
      id: String(i + 1), kind: sec.type, heading: text(sec.heading),
      blocks: blocks(sec.content).map(({ emphasis: _e, ...b }) => b),
    })),
  };
}

/** Fetch and read everything: {source, curriculum, subjects}. */
export async function importCurriculum({ fetchImpl = fetch, api = SYLLABUS_API, plan = LGR22, onSubject } = {}) {
  const get = async (path) => {
    const res = await fetchImpl(`${api}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  };
  const subjects = [];
  let source;
  for (const code of plan.subjects) {
    const data = await get(`/subjects/${code}`);
    source ||= { name: data.apiName, publisher: data.apiPublisher, documentation: data.apiDocumentation, fetched: data.dateParam };
    const subject = parseSubject(data.subject);
    subjects.push(subject);
    onSubject?.(subject);
  }
  const curriculum = parseCurriculum((await get(`/curriculums/${plan.curriculum}`)).curriculum);
  return { source, curriculum, subjects };
}

/** A short fingerprint of a piece of stored text (any JSON value). */
export const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
