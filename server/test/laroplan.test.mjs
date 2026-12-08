import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { startServer, api } from './helpers.mjs';
import { loadCurriculum, stageGrades } from '../curriculum.mjs';
import { blocks, parseSubject, parseCurriculum, LGR22 } from '../curriculum-import.mjs';
import { checkCurriculum, maybeCheckCurriculum } from '../curriculum-check.mjs';
import { createLaroplan, laroplanHtml, GRADES, LAROPLAN_BASE } from '../laroplan.mjs';

const stored = JSON.parse(readFileSync(new URL('../content/lgr22.json', import.meta.url), 'utf8'));
const curriculum = loadCurriculum();
const noApps = { listPublicApps: () => [] };
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const quotesIn = (html) => [...html.matchAll(/<blockquote>(.*?)<\/blockquote>/gs)].map((m) => decode(m[1]));

describe('the curriculum as data', () => {
  test('the import keeps every point of the central content where it was: apps link to them by id', () => {
    const before = JSON.parse(readFileSync(new URL('./lgr22-points.json', import.meta.url), 'utf8'));
    const now = {};
    let n = 0;
    for (const s of stored.subjects) {
      for (const st of s.stages) {
        const lines = [];
        st.areas.forEach((a, ai) => a.points.forEach((text, pi) => { lines.push(`${s.code}.${st.stage}.${ai + 1}.${pi + 1} ${text}`); n += 1; }));
        now[`${s.code}.${st.stage}`] = createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 12);
      }
    }
    assert.deepEqual(now, before.stages);
    assert.equal(n, before.points);
    assert.equal(curriculum.point('MA.1-3.1.2').text, 'Positionssystemet och hur det används för att beskriva naturliga tal.');
  });

  test('purpose, long-term goals and criteria are there for all 17 subjects', () => {
    assert.equal(curriculum.subjects().length, 17);
    for (const s of curriculum.subjects()) {
      const p = curriculum.purpose(s.code);
      assert.ok(p.text.length >= 2 && p.goals.length >= 3 && /förutsättningar att utveckla$/.test(p.goals_intro), `${s.code}: purpose with its goals`);
      assert.ok(p.description.length >= 1, `${s.code}: description`);
      for (const year of ['6', '9']) {
        const steps = curriculum.criteria(s.code, { year });
        assert.deepEqual(steps.map((c) => c.step), ['E', 'D', 'C', 'B', 'A'], `${s.code} åk ${year}`);
        for (const step of ['E', 'C', 'A']) {
          const c = steps.find((x) => x.step === step);
          assert.ok(c.text.join(' ').length > 200 && c.emphasis.length > 0, `${s.code} ${year}${step}: text and the words in bold`);
          for (const word of c.emphasis) assert.ok(c.text.some((t) => t.includes(word)), `${s.code} ${year}${step}: "${word}" stands in the text`);
        }
        assert.match(steps.find((x) => x.step === 'D').text[0], /mellan C och E/);
        assert.match(steps.find((x) => x.step === 'B').text[0], /mellan A och C/);
      }
    }
    // åk 3 where the curriculum has them; svenska also for reading at the end of åk 1
    assert.deepEqual(curriculum.subjects().filter((s) => s.criteria_years.includes('3')).map((s) => s.code), ['BI', 'FY', 'GE', 'HI', 'KE', 'MA', 'RE', 'SH', 'SV', 'SVA']);
    assert.deepEqual(curriculum.subject('svenska').criteria_years, ['1', '3', '6', '9']);
    assert.match(curriculum.criteria('MA', { year: 3 })[0].heading, /godtagbara kunskaper i slutet av årskurs 3/);
  });

  test('the curriculum\'s own parts: värdegrund, övergripande mål, förskoleklassen and fritidshemmet', () => {
    assert.deepEqual(curriculum.parts().map((p) => p.heading), ['1 Skolans värdegrund och uppdrag', '2 Övergripande mål och riktlinjer', '3 Förskoleklassen', '4 Fritidshemmet']);
    assert.ok(curriculum.parts(1).blocks.some((b) => b.text.startsWith('Skolväsendet vilar på demokratins grund.')));
    assert.ok(curriculum.parts(2).blocks.some((b) => b.type === 'li' && b.level === 2), 'the lists inside lists of part 2 are kept');
  });

  test('every piece carries which curriculum, regulation, version, date and validity – all from data', () => {
    assert.equal(curriculum.meta.id, 'LGR22');
    assert.match(curriculum.meta.regulation, /^SKOLFS 2010:37, ändrad \d{4}:\d+$/);
    assert.equal(curriculum.meta.valid.short, curriculum.change.valid.short);
    const refs = [curriculum.content('MA', '1-3').ref, curriculum.purpose('MA').ref, curriculum.criteria('MA', { year: 6, step: 'C' })[0].ref, curriculum.parts(1).ref];
    for (const r of refs) {
      assert.equal(r.curriculum, 'LGR22');
      assert.match(r.regulation, /^SKOLFS 2010:37/);
      assert.ok(Number.isInteger(r.version) && /^\d{4}-\d\d-\d\d$/.test(r.modified));
      assert.equal(r.valid, 'gäller till och med vårterminen 2028');
      assert.ok(r.label.startsWith('Lgr22'));
    }
    // the code never names the curriculum or its last term: those live in the data files
    for (const file of ['curriculum.mjs', 'laroplan.mjs', 'curriculum-check.mjs']) {
      const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      assert.doesNotMatch(code, /vårterminen|Lgr22[^.]/, file);
    }
  });

  test('lookup by subject and grade, and a search that answers with exact quotes and where they stand', () => {
    assert.equal(curriculum.stageFor('matte', 5), '4-6');
    assert.equal(curriculum.stageFor('HKK', 2), '1-6');
    assert.equal(curriculum.content('svenska', '1-3').areas[0].points[0].id, 'SV.1-3.1.1');
    const hits = curriculum.quotes({ q: 'bråk', subject: 'matte', grade: 3 });
    assert.ok(hits.length >= 3);
    assert.deepEqual([...new Set(hits.map((h) => h.kind))].sort(), ['content', 'criteria']);
    for (const h of hits) {
      assert.ok(curriculum.isQuote(h.quote), h.quote);
      assert.ok(h.ref.label && h.ref.regulation && h.ref.version && h.ref.id);
      if (h.kind === 'content') assert.equal(h.ref.stage, '1-3');
    }
    assert.equal(hits[0].ref.id, 'MA.1-3.1.4');
    assert.ok(curriculum.quotes({ q: 'klockan', subject: 'MA', grade: 2 }).some((h) => /tid/.test(h.quote)), 'everyday words are led to the curriculum\'s');
    assert.ok(curriculum.quotes({ q: 'resonemang', subject: 'MA', kinds: ['purpose'] }).every((h) => h.kind === 'purpose' && curriculum.isQuote(h.quote)));
    assert.ok(curriculum.quotes({ q: 'lek', kinds: ['part'] }).every((h) => h.kind === 'part'));
    assert.equal(curriculum.quotes({ q: 'bråk', subject: 'nonsens' }).unknownSubject, true);
    assert.equal(curriculum.isQuote('Eleven ska kunna gångertabellen i åk 3'), false);
  });

  test('the reader of Skolverket\'s HTML: headings, paragraphs, lists in lists, the words in bold – and it stops at markup it does not know', () => {
    assert.deepEqual(blocks('<h3>A&ndash;B</h3><p>Ett <strong>gott</strong> re­sul­tat .</p><ul><li>en<ul><li>två</li></ul></li></ul>'), [
      { type: 'h3', text: 'A–B' }, { type: 'p', text: 'Ett gott resultat.', emphasis: ['gott'] }, { type: 'li', text: 'en' }, { type: 'li', level: 2, text: 'två' },
    ]);
    assert.throws(() => blocks('<table><tr><td>x</td></tr></table>'), /does not know/);
  });
});

// A faked Syllabus API that answers with what we have stored – or with something changed.
function fakeApi(change = {}) {
  const html = (bl) => bl.map((b) => (b.type === 'li' ? `<ul><li>${b.text}</li></ul>` : `<${b.type}>${b.text}</${b.type}>`)).join('');
  // the words in bold, put back where they first stand (a one-letter word may land elsewhere: see baseline())
  const bold = (c) => {
    const words = [...(c.emphasis || [])];
    return c.text.map((t) => {
      let out = ''; let at = 0;
      while (words.length && t.indexOf(words[0], at) >= 0) {
        const i = t.indexOf(words[0], at);
        out += `${t.slice(at, i)}<strong>${words[0]}</strong>`;
        at = i + words.shift().length;
      }
      return out + t.slice(at);
    });
  };
  const subject = (s) => ({
    code: s.syllabus, designation: s.code, name: s.name, version: s.version, modifiedDate: s.modified, startDate: s.valid_from, gradeScale: s.grade_scale,
    skolfsGrund: s.regulation.split(', ändrad ')[0], skolfsAndring: s.regulation.split(', ändrad ')[1],
    description: s.description.map((t) => `<p>${t}</p>`).join(''), purpose: html(s.purpose),
    centralContents: s.stages.map((st) => ({ year: st.stage, text: `<h3>I årskurs ${st.stage}</h3>${st.areas.map((a) => `<h4>${a.name}</h4><ul>${a.points.map((p) => `<li>${p.replace(/&/g, '&amp;')}</li>`).join('')}</ul>`).join('')}` })),
    knowledgeRequirements: s.criteria.map((c) => ({ year: c.year, ...(c.step ? { gradeStep: c.step } : {}),
      text: `<h3>${c.heading}</h3>${bold(c).map((t) => `<p>${t}</p>`).join('')}` })),
  });
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const path = new URL(url).pathname.replace('/syllabus/v1', '');
    if (change.down) return { ok: false, status: 503, json: async () => ({}) };
    if (path.startsWith('/curriculums/')) {
      const c = stored.curriculum;
      return { ok: true, status: 200, json: async () => ({ curriculum: { code: c.id, name: c.name, version: c.version, modifiedDate: c.modified, startDate: c.valid_from,
        skolfsGrund: c.regulation.split(', ändrad ')[0], skolfsAndring: c.regulation.split(', ändrad ')[1],
        sections: c.sections.map((sec, i) => ({ sortOrder: i, type: sec.kind, heading: `<h2>${sec.heading}</h2>`, content: sec.blocks.map((b) => `<${b.type}>${b.text}</${b.type}>`).join('') })) } }) };
    }
    const s = structuredClone(stored.subjects.find((x) => path === `/subjects/${x.syllabus}`));
    change.subject?.(s);
    return { ok: true, status: 200, json: async () => ({ apiName: 'Syllabus API', apiPublisher: 'Skolverket', dateParam: '2027-01-01', subject: subject(s) }) };
  };
  return { fetchImpl, calls };
}
// What we "have stored" in these tests: the unchanged fake read by the import's own reader.
async function baseline() {
  const { fetchImpl } = fakeApi();
  const read = async (path) => (await fetchImpl(`https://x/syllabus/v1${path}`)).json();
  const subjects = [];
  for (const code of LGR22.subjects) subjects.push(parseSubject((await read(`/subjects/${code}`)).subject));
  return { ...stored, subjects, curriculum: parseCurriculum((await read('/curriculums/LGR22')).curriculum) };
}

describe('the check: did Skolverket change the curriculum?', () => {
  test('the faked API with what we have: the subjects read back the same, nothing differs', async () => {
    const { fetchImpl, calls } = fakeApi();
    const have = await baseline();
    // the fake gives back what is in lgr22.json: points and criteria word for word
    for (const s of stored.subjects) {
      const back = have.subjects.find((x) => x.code === s.code);
      assert.deepEqual(back.stages, s.stages, s.code);
      assert.deepEqual(back.criteria.map((c) => [c.year, c.step, c.heading, c.text]), s.criteria.map((c) => [c.year, c.step, c.heading, c.text]), s.code);
      assert.deepEqual([back.version, back.modified, back.regulation, back.purpose], [s.version, s.modified, s.regulation, s.purpose], s.code);
    }
    const r = await checkCurriculum({ fetchImpl, stored: have });
    assert.deepEqual(r.differences, []);
    assert.equal(r.ok, true);
    assert.equal(calls.filter((u) => u.includes('/subjects/')).length, LGR22.subjects.length);
  });

  test('a new version with a reworded point is reported – and nothing is changed', async () => {
    const before = readFileSync(new URL('../content/lgr22.json', import.meta.url), 'utf8');
    const { fetchImpl } = fakeApi({ subject: (s) => { if (s.code === 'MA') { s.version += 1; s.modified = '2027-01-15'; s.stages[0].areas[0].points[1] = 'Positionssystemet.'; s.criteria[0].text[0] += ' Nytt.'; } } });
    const r = await checkCurriculum({ fetchImpl, stored: await baseline(), now: () => new Date('2027-02-01T05:00:00Z') });
    assert.equal(r.ok, false);
    assert.equal(r.changed, true);
    assert.deepEqual(r.differences, [{ what: 'MA', name: 'Matematik', kinds: ['version', 'ändringsdatum', 'centralt innehåll', 'kriterier'],
      stored: { version: stored.subjects.find((s) => s.code === 'MA').version, modified: '2024-02-09' }, remote: { version: stored.subjects.find((s) => s.code === 'MA').version + 1, modified: '2027-01-15' } }]);
    assert.match(r.hint, /scripts\/lgr22\.mjs/);
    assert.equal(readFileSync(new URL('../content/lgr22.json', import.meta.url), 'utf8'), before);
  });

  test('once a day, kept as a setting; an API that is down does not hide a difference found before', async () => {
    const settings = new Map();
    const store = { getSetting: (k) => settings.get(k) ?? null, setSetting: (k, v) => settings.set(k, v) };
    const log = { warn: (m) => log.lines.push(m), lines: [] };
    const changed = fakeApi({ subject: (s) => { if (s.code === 'SV') s.version += 1; } });
    const have = await baseline();
    const first = await maybeCheckCurriculum({ store, log, stored: have, fetchImpl: changed.fetchImpl, now: () => new Date('2027-02-01T05:00:00Z') });
    assert.ok(first.differences.some((d) => d.what === 'SV' && d.kinds.includes('version')));
    assert.equal(log.lines[0], 'curriculum: changed at Skolverket – SV (version)');
    assert.equal(await maybeCheckCurriculum({ store, log, stored: have, fetchImpl: changed.fetchImpl, now: () => new Date('2027-02-01T09:00:00Z') }), null, 'not again the same day');
    const down = await maybeCheckCurriculum({ store, log, stored: have, fetchImpl: fakeApi({ down: true }).fetchImpl, now: () => new Date('2027-02-02T06:00:00Z') });
    assert.equal(down.changed, true);
    assert.equal(down.errors.length, LGR22.subjects.length + 1);
    assert.equal(settings.get('curriculum_check').differences_from, '2027-02-01T05:00:00.000Z');
  });
});

describe('the pages "Vad ska man kunna?"', () => {
  const laroplan = createLaroplan({ curriculum, store: noApps });

  test('a page for every subject and grade, each subject, the overview and 2028', () => {
    const paths = laroplan.paths();
    assert.equal(paths.length, 2 + 17 + 17 * 9);
    assert.equal(new Set(paths).size, paths.length);
    for (const path of paths) {
      const m = laroplan.page(path);
      assert.equal(m?.status, 200, path);
      assert.equal(m.path, path);
      assert.ok(m.title.length > 15 && m.title.length <= 70 && m.description.length > 80, `${path}: a title and a description`);
      assert.ok(laroplanHtml(m).startsWith('<h1>'));
    }
    assert.equal(laroplan.page(`${LAROPLAN_BASE}/matematik/ak-3`).title, 'Vad ska man kunna i matte i åk 3?');
    assert.equal(laroplan.page(`${LAROPLAN_BASE}/svenska/ak-6`).h1, 'Vad ska man kunna i svenska i åk 6?');
    assert.deepEqual(laroplan.page(`${LAROPLAN_BASE}/matte/ak-3`), { status: 301, location: `${LAROPLAN_BASE}/matematik/ak-3` });
    assert.deepEqual(laroplan.page(`${LAROPLAN_BASE}/matematik/3`), { status: 301, location: `${LAROPLAN_BASE}/matematik/ak-3` });
    for (const bad of ['matematik/ak-10', 'matematik/ak-0', 'franska', 'matematik/ak-3/x', '2028/ak-3']) assert.equal(laroplan.page(`${LAROPLAN_BASE}/${bad}`), null, bad);
  });

  test('every quote on every page stands word for word in the stored curriculum', () => {
    let n = 0;
    for (const path of laroplan.paths()) {
      const m = laroplan.page(path);
      for (const q of quotesIn(laroplanHtml(m))) { assert.ok(curriculum.isQuote(q), `${path}: "${q.slice(0, 80)}"`); n += 1; }
      // and in the model the browser gets
      for (const a of m.content?.areas || []) for (const p of a.points) assert.equal(p.text, curriculum.point(p.id).text);
      for (const b of m.assessed?.blocks || []) {
        for (const t of b.text || []) assert.ok(curriculum.isQuote(t));
        for (const l of b.levels || []) { for (const t of l.text) assert.ok(curriculum.isQuote(t)); for (const w of l.emphasis) assert.ok(l.text.some((t) => t.includes(w))); }
        for (const x of b.between || []) assert.ok(curriculum.isQuote(x.text));
      }
    }
    assert.ok(n > 4000, `${n} quotes checked`);
  });

  test('a grade page: the stage\'s content, what is assessed, and that the curriculum does not say which grade', () => {
    const m = laroplan.page(`${LAROPLAN_BASE}/matematik/ak-3`);
    assert.equal(m.content.heading, 'Det här säger läroplanen för åk 1–3');
    assert.deepEqual(m.content.areas.map((a) => a.name), ['Taluppfattning och tals användning', 'Algebra', 'Geometri', 'Sannolikhet och statistik', 'Samband och förändring', 'Problemlösning']);
    assert.equal(m.assessed.heading, 'Det här bedöms i slutet av åk 3');
    assert.equal(m.assessed.blocks[0].kind, 'single');
    assert.match(m.which.text.join(' '), /säger inte vad som hör till just årskurs 3.*Fråga läraren/);
    assert.equal(m.talk.questions.length, 6);
    assert.equal(m.about.valid, curriculum.change.valid.text);
    // åk 4: E, C and A side by side, the words that differ, and the honest note that the criteria are for the end of åk 6
    const four = laroplan.page(`${LAROPLAN_BASE}/matematik/ak-4`);
    const b = four.assessed.blocks[0];
    assert.equal(four.assessed.heading, 'Det här bedöms i slutet av åk 6');
    assert.deepEqual(b.levels.map((l) => l.step), ['E', 'C', 'A']);
    assert.deepEqual(b.between.map((x) => x.step), ['D', 'B']);
    assert.match(b.explanation, /”grundläggande” för E, ”goda” för C och ”mycket goda” för A.*inte vad som krävs i årskurs 4/);
    assert.doesNotMatch(laroplan.page(`${LAROPLAN_BASE}/matematik/ak-6`).assessed.blocks[0].explanation, /inte vad som krävs/);
    // svenska åk 1 has two: reading at the end of åk 1, and åk 3
    assert.deepEqual(laroplan.page(`${LAROPLAN_BASE}/svenska/ak-1`).assessed.blocks.map((x) => x.year), [1, 3]);
    assert.deepEqual(laroplan.page(`${LAROPLAN_BASE}/svenska/ak-2`).assessed.blocks.map((x) => x.year), [3]);
    // bild has no criteria at åk 3: the page says so and points to åk 6 instead of inventing something
    const bild = laroplan.page(`${LAROPLAN_BASE}/bild/ak-2`);
    assert.deepEqual(bild.assessed.blocks, []);
    assert.match(bild.assessed.none, /inga kriterier för slutet av årskurs 3.*i slutet av årskurs 6/);
    assert.equal(bild.assessed.next.path, `${LAROPLAN_BASE}/bild/ak-6#bedoms`);
    // hem- och konsumentkunskap has one stage for åk 1–6
    assert.equal(laroplan.page(`${LAROPLAN_BASE}/hem-och-konsumentkunskap/ak-2`).stage.label, 'åk 1–6');
    // the three grades of a stage show the same content – no per-grade list is made up
    for (const s of laroplan.subjects()) for (const stage of s.stages) {
      const pages = stageGrades(stage).map((g) => laroplan.page(`${LAROPLAN_BASE}/${s.slug}/ak-${g}`));
      for (const p of pages) assert.deepEqual(p.content.areas.map((a) => a.points.map((x) => x.id)), pages[0].content.areas.map((a) => a.points.map((x) => x.id)));
    }
    assert.equal(GRADES.length, 9);
  });

  test('word explanations are ours, each once per page, and only where the word stands in the quote', () => {
    const m = laroplan.page(`${LAROPLAN_BASE}/matematik/ak-2`);
    const explained = m.content.areas.flatMap((a) => a.points.flatMap((p) => (p.explain || []).map((e) => [p.text, e])));
    assert.ok(explained.length >= 5);
    assert.equal(new Set(explained.map(([, e]) => e.term)).size, explained.length);
    for (const [text, e] of explained) assert.ok(!curriculum.isQuote(e.text) && text.length > 0);
    assert.match(laroplanHtml(m), /<p>Det betyder: Naturliga tal är talen 0, 1, 2, 3 och så vidare\.<\/p>/);
  });

  test('2028: the facts with their sources and the day they were read; the grades move up one', () => {
    const m = laroplan.page(`${LAROPLAN_BASE}/2028`);
    assert.match(m.checked, /^\d{4}-\d\d-\d\d$/);
    for (const f of m.facts) assert.match(f.source.url, /^https:\/\/www\.skolverket\.se\//);
    assert.deepEqual(m.grades.rows.find((r) => r[0] === 'Årskurs 3'), ['Årskurs 3', 'årskurs 5']);
    assert.deepEqual(m.grades.rows.find((r) => r[0] === 'Förskoleklass'), ['Förskoleklass', 'årskurs 2']);
    assert.equal(m.grades.rows.length, 11);
    assert.match(m.proposal.label, /inte beslutat/);
    const box = laroplan.page(`${LAROPLAN_BASE}/musik/ak-8`).change;
    assert.equal(box.checked, m.checked);
    assert.equal(box.path, `${LAROPLAN_BASE}/2028`);
    assert.match(box.points.join(' '), /det som i dag heter åk 3 heter då åk 4/);
  });
});

describe('the pages on the server', () => {
  let s; let pub; let admin; let n = 0;
  const call = async (who, name, args) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent };
  };
  before(async () => { s = await startServer({ adminKey: 'k-laroplan' }); pub = api(s.base); admin = api(s.base, { key: 'k-laroplan' }); });
  after(() => s.stop());

  test('prerendered with their own title, description and canonical address, and in the sitemap', async () => {
    const page = await fetch(`${s.base}/vad-ska-man-kunna/matematik/ak-3`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /<title>Vad ska man kunna i matte i åk 3\? \| Skolappar<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/skolappar\.test\/vad-ska-man-kunna\/matematik\/ak-3" \/>/);
    assert.match(html, /<blockquote>Positionssystemet och hur det används för att beskriva naturliga tal\.<\/blockquote>/);
    assert.match(html, /Skriv ut ett blad: <a href="\/bladverket\/[a-z-]+\?ak=3">/);
    assert.match(html, /gäller till och med vårterminen 2028/);
    const sitemap = await (await fetch(`${s.base}/sitemap-laroplan.xml`)).text();
    const laroplan = createLaroplan({ curriculum, store: noApps });
    for (const path of laroplan.paths()) assert.ok(sitemap.includes(`<loc>https://skolappar.test${path}</loc>`), path);
    assert.equal((await fetch(`${s.base}/vad-ska-man-kunna/franska`)).status, 404);
    const moved = await fetch(`${s.base}/vad-ska-man-kunna/matte/ak-3`, { redirect: 'manual' });
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('location'), '/vad-ska-man-kunna/matematik/ak-3');
    for (const path of ['/vad-ska-man-kunna', '/vad-ska-man-kunna/2028', '/vad-ska-man-kunna/engelska']) assert.equal((await fetch(s.base + path)).status, 200, path);
  });

  test('the same model for the browser; an area shows the listed apps linked to its points', async () => {
    const made = await call(admin, 'create_app', { title: 'Bråkbitarna', description: 'Dela pizzor i lika delar.', url: 'https://brakbitarna.skolappar.test/', curriculum_ids: ['MA.1-3.1.4'] });
    assert.equal(made.ok, true, made.text);
    const m = (await pub('GET', '/api/laroplan/matematik/ak-2')).json;
    assert.equal(m.kind, 'grade');
    const area = m.content.areas.find((a) => a.id === 'MA.1-3.1');
    assert.deepEqual(area.apps.map((a) => a.title), ['Bråkbitarna']);
    assert.equal(area.more, '/apps?lgr=MA.1-3.1');
    assert.ok(area.sheets.some((x) => x.path === '/bladverket/plus-minus?ak=2'));
    assert.deepEqual(m.content.areas.find((a) => a.id === 'MA.1-3.2').apps, []);
    assert.doesNotMatch(JSON.stringify(m), /submitter_email|@/);
    assert.equal((await pub('GET', '/api/laroplan')).json.subjects.length, 17);
    assert.equal((await pub('GET', '/api/laroplan/2028')).json.kind, 'change');
    assert.equal((await pub('GET', '/api/laroplan/matematik/ak-12')).status, 404);
    assert.equal((await pub('GET', '/api/laroplan/matte/ak-2')).json.redirect, '/vad-ska-man-kunna/matematik/ak-2');
    const q = (await pub('GET', '/api/curriculum/quotes?q=br%C3%A5k&subject=matte&grade=3')).json;
    assert.equal(q.curriculum.id, 'LGR22');
    assert.ok(q.quotes.length >= 3 && q.quotes.every((x) => curriculum.isQuote(x.quote)));
  });

  test('agents: get_curriculum with purpose and criteria, quote_curriculum with exact quotes', async () => {
    const r = await call(pub, 'get_curriculum', { subject: 'matte', grade: 5, include: ['purpose', 'criteria'] });
    assert.equal(r.ok, true, r.text);
    assert.equal(r.data.purpose.goals.length, 5);
    assert.deepEqual(r.data.criteria.map((c) => c.step), ['E', 'D', 'C', 'B', 'A']);
    assert.equal(r.data.criteria[0].year, '6');
    assert.equal(r.data.criteria[0].ref.valid, 'gäller till och med vårterminen 2028');
    assert.ok(r.data.points.length > 20 && r.data.points.every((p) => p.stage === '4-6'));
    assert.equal(r.data.curriculum.id, 'LGR22');
    assert.equal((await call(pub, 'get_curriculum', { subject: 'bild', include: ['criteria'] })).data.criteria.length, 10);
    assert.match((await call(pub, 'get_curriculum', { include: ['purpose'] })).text, /include kräver subject/);
    // as before: without include the answer is the points only
    assert.deepEqual(Object.keys((await call(pub, 'get_curriculum', { subject: 'MA', stage: '1-3' })).data), ['source', 'points']);
    const q = await call(pub, 'quote_curriculum', { query: 'klockan', subject: 'matte', grade: 2 });
    assert.equal(q.ok, true, q.text);
    assert.ok(q.data.quotes.length && q.data.quotes.every((x) => curriculum.isQuote(x.quote) && x.ref.label && x.ref.regulation));
    assert.ok((await call(pub, 'quote_curriculum', { query: 'värdegrund demokrati', parts: true })).data.quotes.every((x) => x.kind === 'part'));
    assert.match((await call(pub, 'quote_curriculum', { query: 'zzzz' })).data.hint, /Pröva ett bredare ord/);
  });

  test('an admin sees the last check in platform_stats; the open part has no check tool', async () => {
    s.app.store?.setSetting?.('curriculum_check', { checked_at: '2027-02-01T05:00:00.000Z', ok: false, changed: true, differences: [{ what: 'MA', kinds: ['version'] }], errors: [] });
    const stats = await call(admin, 'platform_stats', {});
    assert.ok('curriculum_check' in stats.data);
    assert.equal((await call(pub, 'check_curriculum', {})).ok, false);
  });
});
