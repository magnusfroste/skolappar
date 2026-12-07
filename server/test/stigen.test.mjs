// Stigen: the checker passes, the site reads the files the way the checker does, every written sheet becomes
// a page (pupil's parts, answer parts, safe figures), and the pages, the API and the MCP tools answer.
// How a sheet lies on its A4 pages can only be measured in a browser: scripts/stigen-sweep.mjs does that
// (server/test/stigen-sweep.test.mjs runs it when STIGEN_SWEEP=1).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, api } from './helpers.mjs';
import { checkStigen } from '../../scripts/stigen-check.mjs';
import { loadCurriculum } from '../curriculum.mjs';
import { loadStigen, stigenHtml, GRADES, STIGEN_BASE } from '../stigen.mjs';
import { parseSheet, parseTasks, GENERATOR_TEMPLATES } from '../stigen-format.mjs';
import { renderSheet, inline } from '../stigen-render.mjs';
import { sanitizeSvg } from '../stigen-svg.mjs';
import { sheetTemplate } from '../content/bladverket.mjs';
import { makeSheet } from '../../src/lib/bladverket/index.ts';

const curriculum = loadCurriculum();
const quiet = { warn() {}, info() {} };
const stigen = loadStigen({ curriculum, log: quiet });
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const quotesIn = (html) => [...html.matchAll(/<blockquote>(.*?)<\/blockquote>/gs)].map((m) => decode(m[1]));

/** Every tag that is opened is closed, in order (what a browser would otherwise repair in its own way). */
function balanced(html) {
  const open = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
    if (['br', 'hr', 'img', 'input'].includes(m[2]) || m[3].endsWith('/')) continue;
    if (!m[1]) open.push(m[2]);
    else if (open.pop() !== m[2]) return false;
  }
  return open.length === 0;
}

describe('Stigen: the files', () => {
  test('the checker finds no errors', () => {
    const { errors } = checkStigen();
    assert.deepEqual(errors, []);
  });

  test('the site counts what the checker counts: planned, written, reviewed, tried, figures to draw, goals without a sheet', () => {
    const { coverage } = checkStigen();
    const rows = stigen.coverageRows();
    assert.equal(rows.length, coverage.length);
    for (const c of coverage) {
      const r = rows.find((x) => x.amne === c.amne && x.ak === c.ak);
      assert.ok(r, `${c.amne} ${c.ak}`);
      assert.deepEqual(
        { enheter: r.enheter, veckor: r.veckor, planerad: r.planerad, utkast: r.utkast, granskad: r.granskad, utprovad: r.utprovad, rita: r.rita, malUtanBlad: r.mal_utan_blad },
        { enheter: c.enheter, veckor: c.veckor, planerad: c.planerad, utkast: c.utkast, granskad: c.granskad, utprovad: c.utprovad, rita: c.rita, malUtanBlad: c.malUtanBlad }, `${c.amne} ${c.ak}`);
      assert.equal(r.totalt, r.planerad + r.skrivna);
    }
    assert.deepEqual(stigen.problems(), []);
  });

  test('the example unit and its sheets are there, in the plan\'s order', () => {
    const u = stigen.unit('BI-5-02');
    assert.ok(u && u.mal.length >= 2 && u.blad.length >= 2);
    assert.ok(u.mal.every((g) => /^Jag /.test(g.text)));
    assert.ok(u.blad.find((b) => b.id === 'BI-5-02-01').written);
    for (const p of u.laroplan) assert.ok(curriculum.isQuote(p.text), p.id);
    const first = stigen.sheet('BI-5-02-01');
    assert.equal(first.status, 'utkast');
    assert.equal(first.draft, undefined, 'a written sheet carries no draft label');
    assert.equal(first.file, 'server/content/stigen/blad/BI/5/BI-5-02/BI-5-02-01.md');
    assert.equal(stigen.neighbours('BI-5-02-01').next.id, 'BI-5-02-02');
    assert.equal(stigen.neighbours('BI-5-02-02').prev.id, 'BI-5-02-01');
    assert.ok(stigen.unitsForPoint(u.laroplan[0].id).some((x) => x.id === 'BI-5-02'));
    assert.ok(stigen.unitsForArea(u.laroplan[0].area_id).some((x) => x.id === 'BI-5-02'));
  });
});

describe('Stigen: a plan and its sheets from files (a small tree of its own)', () => {
  let dir; let st;
  const sheet = (meta, body) => `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n')}\n---\n\n${body}\n`;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'stigen-test-'));
    mkdirSync(join(dir, 'plan'));
    writeFileSync(join(dir, 'amnen.json'), JSON.stringify({ amnen: [
      { kod: 'MA', namn: 'Matematik', ak: GRADES },
      { kod: 'BI', namn: 'Biologi', ak: ['F', '1', '2', '3', '4', '5', '6', '7', '8', '9'], heltid: false },
      { kod: 'SV', namn: 'Svenska', ak: GRADES },
    ] }));
    const unit = (id, extra, blad) => ({ id, titel: `Enhet ${id}`, termin: 'ht', veckor: 3, laroplan: [], forkunskaper: [], mal: [{ id: `${id}.1`, text: 'Jag kan ett.' }, { id: `${id}.2`, text: 'Jag kan två.' }], missuppfattningar: ['Fel tanke.'], blad, ...extra });
    const b = (id, typ, status, mal) => ({ id, typ, titel: `Blad ${id}`, mal, status });
    // the parts of a plan may come in any order: 4-6 is written before F-3
    writeFileSync(join(dir, 'plan', 'MA.4-6.json'), JSON.stringify({ amne: 'MA', namn: 'Matematik', laroplan: 'LGR22', ide: 'Från antal till algebra.', arskurser: [
      { ak: '4', oversikt: 'Bråk och decimaltal.', milstolpar: ['Efter åk 4 kan eleven jämföra bråk.'], enheter: [
        unit('MA-4-01', { laroplan: ['MA.4-6.1.1', 'MA.4-6.1.5'], forkunskaper: ['MA-F-01'] }, [
          b('MA-4-01-01', 'teori', 'utkast', ['MA-4-01.1']), b('MA-4-01-02', 'ovning', 'granskad', ['MA-4-01.1']),
          b('MA-4-01-03', 'ovning', 'planerad', ['MA-4-01.2']), b('MA-4-01-04', 'diagnos', 'utprovad', ['MA-4-01.1', 'MA-4-01.2']),
        ]),
        unit('MA-4-02', { laroplan: ['MA.4-6.1.2'], termin: 'vt' }, [b('MA-4-02-01', 'teori', 'utkast', ['MA-4-02.1']), b('MA-4-02-02', 'teori', 'utkast', ['MA-4-02.2'])]),
      ] },
    ] }));
    writeFileSync(join(dir, 'plan', 'MA.F-3.json'), JSON.stringify({ amne: 'MA', namn: 'Matematik', laroplan: 'LGR22', ide: 'Från antal till algebra.', arskurser: [
      { ak: 'F', oversikt: 'Antal och former.', milstolpar: ['Räknar till 10.'], enheter: [unit('MA-F-01', { del: 'forskoleklassen' }, [b('MA-F-01-01', 'ovning', 'utkast', ['MA-F-01.1'])])] },
      { ak: '3', oversikt: 'Gånger och delat.', milstolpar: ['Kan tabellerna 2, 5 och 10.'], enheter: [unit('MA-3-01', { laroplan: ['MA.1-3.1.6'] }, [b('MA-3-01-01', 'teori', 'planerad', ['MA-3-01.1'])])] },
    ] }));
    writeFileSync(join(dir, 'plan', 'BI.json'), '{ not json');
    const put = (id, text) => { const [a, k, u] = id.split('-'); const d = join(dir, 'blad', a, k, `${a}-${k}-${u}`); mkdirSync(d, { recursive: true }); writeFileSync(join(d, `${id}.md`), text); };
    put('MA-4-01-01', sheet({ id: 'MA-4-01-01', titel: 'Vad är ett bråk?', typ: 'teori', mal: ['MA-4-01.1'], laroplan: ['MA.4-6.1.1'], version: 3, andrat: '2026-12-01', status: 'utkast', sidor: 2, kallor: ['Källa: https://example.org/x'], faktakoll: 'ej gjord' }, [
      '## Delar av en hel', 'Ett bråk är **delar** av en hel. Skriv 3/4 så här.', '', '- [ ] Jag har läst', '- [ ] Jag har ritat',
      ':::fakta Visste du?', 'Ordet bråk betyder bruten.', ':::',
      'Mellan blocken står mer text.',
      ':::exempel Så här gör du', '1. Räkna delarna.', '2. Skriv täljaren.', ':::',
      ':::begrepp', 'täljare: talet över strecket', 'nämnare: talet under strecket', ':::',
      ':::figur En pizza i fyra delar', '<svg viewBox="0 0 100 100" onload="alert(1)"><script>alert(2)</script><circle cx="50" cy="50" r="40" fill="none" stroke="#111"/><image href="https://evil.example/x.png"/><path d="M50 10v80M10 50h80" stroke="#111" marker-end="url(#m)"/><defs><marker id="m"><path d="M0 0l4 2-4 2z"/></marker></defs></svg>', ':::',
      ':::figur Tallinjen', 'rita: en tallinje från 0 till 1 med fjärdedelar', ':::',
      ':::uppgifter Har du förstått?', '1. Hur många fjärdedelar är en hel?', '   svar: 4', '   kontroll: 4*1',
      '2. Vilket är störst?', '   val: 1/2 | 1/3 | 1/4', '   svar: 1/2',
      '3. Fyll i: en halv är ___ fjärdedelar.', '   svar: två',
      '4. Förklara med egna ord vad en nämnare är. Skriv så att en', '   kompis förstår.', '   rader: 3', '   svar: (exempel) Nämnaren säger hur många delar det hela är delat i.',
      '5. Rita en kaka delad i tre delar.', '   rader: 0', '   svar: en cirkel med tre lika stora delar', ':::',
      ':::vemharratt', 'a: Nora: 1/4 är större än 1/3.', 'b: Liam: 1/3 är större.', 'svar: b', 'visar: Jämför nämnarna som hela tal.', ':::',
      ':::diskutera', '- När delar man något i vardagen?', ':::',
      ':::laboration Vik ett papper', 'material: ett A4-papper, en penna (blyerts, mjuk), en sax', 'gor: 1. Vik pappret på mitten. 2. Vik en gång till. 3. Räkna delarna.', 'skriv: Hur många delar blev det? Vad händer om du viker en gång till?', ':::',
      ':::generator', 'mall: brak', 'niva: 2', 'ak: 4', ':::',
      ':::larare', 'Fråga klassen var de har sett bråk.', ':::',
      ':::okantblock En rubrik', 'Text som ingen mall känner.', ':::',
    ].join('\n')));
    put('MA-4-01-02', sheet({ id: 'MA-4-01-02', titel: 'Öva bråk', typ: 'ovning', mal: ['MA-4-01.1'], version: 1, status: 'granskad' }, ':::generator\nmall: stapeldiagram\nniva: 1\nak: 4\n:::'));
    put('MA-4-01-04', sheet({ id: 'MA-4-01-04', titel: 'Diagnos', typ: 'diagnos', mal: ['MA-4-01.1', 'MA-4-01.2'], version: 1, status: 'utprovad' },
      ':::uppgifter Diagnos\n1. 1/2 + 1/2\n   svar: 1\n   kontroll: 1/2+1/2\n:::\n\n:::nasta\n0–1 rätt: MA-4-01-02\n2 rätt: MA-4-01-03\n:::'));
    put('MA-4-02-02', sheet({ id: 'MA-4-02-02', titel: 'Decimaler', typ: 'teori', mal: ['MA-4-02.2'], version: 1, status: 'utkast', faktakoll: 'behövs inte' }, 'En text.\n\n:::fakta\nInte stängt'));
    put('MA-F-01-01', sheet({ id: 'MA-F-01-01', titel: 'Räkna till fem', typ: 'ovning', mal: ['MA-F-01.1'], version: 1, status: 'utkast' }, ':::uppgifter Öva\n1. Hur många prickar?\n   svar: 5\n   kontroll: 5\n:::'));
    put('MA-4-01-09', sheet({ id: 'MA-4-01-09', titel: 'Utanför planen', typ: 'ovning', version: 1, status: 'utkast' }, 'x'));
    st = loadStigen({ curriculum, dir, siteUrl: 'https://skolappar.test', log: quiet });
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('subjects, a timeline in school order from plan parts, and what is wrong with the files', () => {
    assert.deepEqual(st.subjects().map((s) => [s.kod, s.planned]), [['MA', true], ['BI', false], ['SV', false]]);
    assert.deepEqual(st.timeline('MA').map((y) => y.ak), ['F', '3', '4']);
    assert.deepEqual(st.timeline('matematik')[2].units.map((u) => u.id), ['MA-4-01', 'MA-4-02']);
    assert.equal(st.timeline('franska'), null);
    const where = st.problems().map((p) => p.where);
    assert.ok(where.includes('plan/BI.json'), 'a plan that is not JSON is named, and the rest still loads');
    assert.ok(where.includes('MA-4-01-09'), 'a file that is not in the plan');
    assert.ok(where.includes('MA-4-02-01'), 'the plan says written, but there is no file');
    assert.ok(st.problems().some((p) => p.where === 'MA-4-02-02' && /inte stängt/.test(p.text)));
  });

  test('a sheet is written when its file exists; status comes from the file', () => {
    assert.deepEqual(st.unit('MA-4-01').blad.map((b) => [b.id, b.status, b.written]), [
      ['MA-4-01-01', 'utkast', true], ['MA-4-01-02', 'granskad', true], ['MA-4-01-03', 'planerad', false], ['MA-4-01-04', 'utprovad', true]]);
    assert.equal(st.unit('MA-4-02').blad[0].status, 'planerad', 'no file: planned, whatever the plan says');
    assert.equal(st.sheet('MA-4-01-03'), null);
    assert.deepEqual(st.sheetIds(), ['MA-F-01-01', 'MA-4-01-01', 'MA-4-01-02', 'MA-4-01-04', 'MA-4-02-02']);
    const m = st.sheet('MA-4-01-01');
    assert.deepEqual([m.version, m.andrat, m.sidor, m.titel, m.band, m.young], [3, '2026-12-01', 2, 'Vad är ett bråk?', '4-6', false]);
    assert.deepEqual(m.mal, [{ id: 'MA-4-01.1', text: 'Jag kan ett.' }]);
    assert.deepEqual(m.number, { index: 1, of: 4, written: 1, written_of: 3 });
    assert.equal(st.sheet('MA-F-01-01').band, 'f-1');
  });

  test('next and previous follow the plan across units and grades, over what is not written', () => {
    assert.equal(st.neighbours('MA-F-01-01').prev, null);
    assert.deepEqual([st.neighbours('MA-F-01-01').next.id, st.neighbours('MA-F-01-01').next.planned_between, st.neighbours('MA-F-01-01').next.same_unit], ['MA-4-01-01', 1, false]);
    assert.deepEqual([st.neighbours('MA-4-01-02').next.id, st.neighbours('MA-4-01-02').next.planned_between], ['MA-4-01-04', 1]);
    assert.equal(st.neighbours('MA-4-01-04').next.id, 'MA-4-02-02');
    assert.equal(st.neighbours('MA-4-02-02').next, null);
    assert.equal(st.neighbours('MA-4-01-04').prev.id, 'MA-4-01-02');
  });

  test('units per curriculum point and per area', () => {
    assert.deepEqual(st.unitsForPoint('MA.4-6.1.2').map((u) => u.id), ['MA-4-02']);
    assert.deepEqual(st.unitsForArea('MA.4-6.1').map((u) => u.id), ['MA-4-01', 'MA-4-02']);
    assert.deepEqual(st.unitsForArea('MA.7-9.1'), []);
  });

  test('coverage: honest numbers per subject and grade, and the lists of what is left', () => {
    const c = st.page('/stigen/tackning');
    const row = c.rows.find((r) => r.ak === '4');
    assert.deepEqual([row.enheter, row.veckor, row.totalt, row.skrivna, row.granskade, row.utprovade, row.planerad, row.utkast], [2, 6, 6, 4, 2, 1, 2, 2]);
    assert.equal(row.rita, 1);
    assert.deepEqual([row.mal, row.mal_utan_blad, row.mal_utan_skrivet_blad], [4, 0, 2]);
    assert.deepEqual(c.totals.totalt, 8);
    assert.deepEqual(c.subjects_without_plan.map((s) => s.kod), ['BI', 'SV']);
    assert.deepEqual(c.grades_without_plan[0].ak, ['1', '2', '5', '6', '7', '8', '9']);
    assert.deepEqual(c.goals_without_sheet.map((g) => [g.id, g.planned]), [['MA-F-01.2', false], ['MA-3-01.1', true], ['MA-3-01.2', false], ['MA-4-01.2', true], ['MA-4-02.1', true]]);
    const stage = c.points.find((p) => p.stage === '4-6');
    assert.equal(stage.covered, 3);
    assert.equal(stage.total, stage.covered + stage.missing.length);
    assert.ok(stage.missing.every((p) => curriculum.isQuote(p.text)));
    assert.deepEqual(c.figures.map((f) => [f.blad, f.caption, f.rita]), [['MA-4-01-01', 'Tallinjen', 'en tallinje från 0 till 1 med fjärdedelar']]);
    assert.deepEqual(c.unchecked.map((b) => b.id), ['MA-4-01-01']);
    assert.ok(c.problems.length >= 4);
  });

  test('a sheet becomes parts of a page: every block, in the order written, answers only on the answer page', () => {
    const m = st.sheet('MA-4-01-01');
    const blocks = m.parts.map((p) => p.block);
    assert.deepEqual(blocks, ['prose', 'prose', 'fakta', 'prose', 'exempel', 'begrepp', 'figur', 'figur', 'uppgifter', 'uppgifter', 'uppgifter', 'uppgifter',
      'vemharratt', 'diskutera', 'laboration', 'laboration', 'generator', 'okantblock']);
    const html = m.parts.filter((p) => p.kind === 'html').map((p) => p.html);
    for (const h of html) assert.ok(balanced(h), h.slice(0, 80));
    const all = html.join('\n');
    // the heading stays with its paragraph; bold, stacked fractions (maths) and tick boxes
    assert.match(html[0], /<h2>Delar av en hel<\/h2>\s*<p>Ett bråk är <strong>delar<\/strong> av en hel\. Skriv <span class="st-frac"><span>3<\/span><span>4<\/span><\/span> så här\.<\/p>/);
    assert.match(html[1], /<li><span class="sg-check"><\/span>Jag har läst<\/li>/);
    assert.match(all, /<aside class="sg-box sg-fakta"><h3>Visste du\?<\/h3>/);
    assert.match(all, /<section class="st-howto sg-exempel"><h2>Så här gör du<\/h2><div class="sg-md"><ol><li>Räkna delarna\.<\/li>/);
    assert.match(all, /<dt>täljare<\/dt><dd>talet över strecket<\/dd>/);
    // tasks: two short ones side by side (a line to answer on, choices), a blank in the text, lines, a frame to draw in
    assert.match(html[8], /^<h3 class="sg-tasks-head">.*<div class="sg-pair"><div class="sg-task sg-task-short"><span class="st-num">1<\/span><div class="sg-task-body"><p>Hur många fjärdedelar är en hel\?<\/p><span class="sg-fill"><\/span>/);
    assert.equal((html[8].match(/sg-ring/g) || []).length, 3);
    assert.equal(m.parts[9].follow, true, 'the next task of a block follows close');
    assert.match(html[9], /en halv är <span class="sg-blank"><\/span> fjärdedelar\.<\/p><\/div>/);
    assert.match(html[10], /Skriv så att en kompis förstår\.<\/p><div class="sg-lines" data-n="3" style="--n:3">/);
    assert.match(html[11], /<div class="sg-draw"><\/div>/);
    assert.match(all, /<span class="st-claim-who">Nora<\/span><p class="st-claim-says">/);
    assert.match(all, /Jag tycker att/);
    assert.match(all, /<li><span class="sg-check"><\/span><span>en penna \(blyerts, mjuk\)<\/span><\/li>/);
    assert.match(all, /<ol><li>Vik pappret på mitten\.<\/li><li>Vik en gång till\.<\/li><li>Räkna delarna\.<\/li><\/ol>/);
    assert.equal((all.match(/sg-protocol-row/g) || []).length, 2);
    // a figure still to draw: a frame, its caption, and a note for the screen only
    assert.match(all, /<figure class="sg-figur sg-rita"><div class="sg-rita-box"><p class="sg-screen"><b>Bilden är inte ritad än\.<\/b> Den ska visa: en tallinje från 0 till 1 med fjärdedelar<\/p><\/div><figcaption>Tallinjen<\/figcaption>/);
    // the generator is a place for Bladverket's tasks, by the name its template has there
    assert.deepEqual(m.parts.find((p) => p.kind === 'generator'), { kind: 'generator', block: 'generator', n: 1, mall: 'brak', template: 'brak', niva: 2, ak: 4, title: '', grow: true });
    assert.equal(st.sheet('MA-4-01-02').parts[0].template, 'diagram');
    assert.deepEqual(m.unknown, ['okantblock']);
    // no answer, no teacher's note and no "what the mistake shows" on the pupil's page
    assert.doesNotMatch(all, /Nämnaren säger|Fråga klassen|Jämför nämnarna|sg-key|st-teacher|st-typical/);
    const key = m.facit.filter((p) => p.kind === 'html').map((p) => p.html).join('\n');
    for (const p of m.facit.filter((x) => x.kind === 'html')) assert.ok(balanced(p.html));
    assert.deepEqual(m.facit.map((p) => p.block), ['uppgifter', 'vemharratt', 'generator', 'larare']);
    assert.equal((key.match(/<li><span class="st-num">/g) || []).length, 5);
    assert.match(key, /<em>Till exempel:<\/em> Nämnaren säger hur många delar/);
    assert.match(key, /<b>Liam<\/b>: <span class="st-frac">/);
    assert.match(key, /<b>Det visar felet\.<\/b> Jämför nämnarna som hela tal\./);
    assert.match(key, /Fråga klassen var de har sett bråk\./);
    // the curriculum line of the answer page: the stored words, with the version from data
    assert.deepEqual(m.laroplan.map((l) => l.id), ['MA.4-6.1.1']);
    assert.ok(curriculum.isQuote(m.laroplan[0].text) && /centralt innehåll i årskurs 4–6/.test(m.laroplan[0].label) && m.laroplan[0].version > 0 && /SKOLFS/.test(m.laroplan[0].regulation));
    assert.deepEqual(m.kallor, ['Källa: https://example.org/x']);
    assert.equal(m.faktakoll, 'ej gjord');
    // förskoleklassen has no syllabus: the line names the curriculum's part instead
    assert.match(st.sheet('MA-F-01-01').laroplan[0].label, /Förskoleklassen/);
    // a diagnosis says which sheet comes next: a link when it is written, its id and title either way
    const diag = st.sheet('MA-4-01-04').parts.at(-1).html;
    assert.match(diag, /<b>0–1 rätt<\/b><span class="sg-arrow" aria-hidden="true">→<\/span><a href="\/stigen\/blad\/MA-4-01-02">MA-4-01-02 · Öva bråk<\/a>/);
    assert.match(diag, /<b>2 rätt<\/b><span class="sg-arrow" aria-hidden="true">→<\/span><span>MA-4-01-03 · Blad MA-4-01-03<\/span>/);
  });

  test('a figure is rebuilt from an allowlist: nothing that runs, nothing from outside', () => {
    const figure = st.sheet('MA-4-01-01').parts.find((p) => p.block === 'figur').html;
    assert.doesNotMatch(figure, /script|onload|alert|image|evil|https?:\/\/(?!www\.w3\.org)/);
    assert.match(figure, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100" role="img" aria-label="En pizza i fyra delar">/);
    assert.match(figure, /marker-end="url\(#MA-4-01-01-f1-m\)"/);
    assert.match(figure, /<marker id="MA-4-01-01-f1-m">/);
    assert.match(figure, /aspect-ratio:100 \/ 100/);
  });

  test('the pages of the path: overview, subject, grade, unit, booklet, sheet – and what is only planned', () => {
    const o = st.page('/stigen');
    assert.deepEqual(o.grades.map((g) => g.ak), GRADES);
    const ma = o.subjects[0];
    assert.equal(ma.cells.length, 10);
    assert.deepEqual([ma.cells[4].enheter, ma.cells[4].totalt, ma.cells[4].skrivna, ma.cells[4].path], [2, 6, 4, '/stigen/matematik/ak-4']);
    assert.equal(ma.cells[1].path, null, 'a grade of the subject without a plan yet');
    assert.equal(o.subjects[1].planned, false);
    assert.match(o.free, /Fritt att använda och fritt att dela.*Lärande för en bättre framtid/);
    assert.match(o.paper, /ingenting sparas om någon elev/i);

    const g = st.page('/stigen/matematik/ak-4');
    assert.deepEqual(g.units.map((u) => [u.id, u.weeks.from, u.weeks.to, u.termin_namn]), [['MA-4-01', 1, 3, 'höst'], ['MA-4-02', 4, 6, 'vår']]);
    assert.deepEqual(g.units[0].forkunskaper, [{ id: 'MA-F-01', titel: 'Enhet MA-F-01', ak_namn: 'Förskoleklass', path: '/stigen/enhet/MA-F-01' }]);
    assert.ok(g.units[0].laroplan.every((p) => curriculum.isQuote(p.text)));
    assert.match(g.which, /Läroplanen anger innehållet för årskurs 4–6 som helhet.*vårt val/);
    assert.equal(g.criteria, null);
    assert.deepEqual([g.prev.path, g.next], ['/stigen/matematik/ak-3', null]);
    // åk 3, 6 and 9: the curriculum's own criteria under the milestones, quoted
    const g3 = st.page('/stigen/matematik/ak-3');
    assert.match(g3.criteria.heading, /godtagbara kunskaper i slutet av årskurs 3/);
    assert.ok(g3.criteria.text.length && g3.criteria.text.every((t) => curriculum.isQuote(t)));
    assert.match(g3.criteria.explanation, /våra egna ord.*läroplanens text är den som gäller/);
    assert.match(g3.criteria.more.path, /^\/vad-ska-man-kunna\/[a-z-]+\/ak-3#bedoms$/);
    assert.ok(g3.criteria.more.label);
    assert.match(st.page('/stigen/matematik/ak-f').which, /ingen kursplan/);
    for (const q of quotesIn(stigenHtml(g3))) assert.ok(curriculum.isQuote(q), q);

    const u = st.page('/stigen/enhet/MA-4-01');
    assert.deepEqual([u.written, u.pages, u.number.index, u.number.of], [3, 4, 1, 2]);
    assert.deepEqual([u.prev.id, u.next.id], ['MA-3-01', 'MA-4-02']);
    const html = stigenHtml(u);
    assert.match(html, /<li><a href="\/stigen\/blad\/MA-4-01-01">Vad är ett bråk\?<\/a> – teori \(MA-4-01-01\)<\/li>/, 'no draft label');
    assert.match(html, /<li>Blad MA-4-01-03 – övning, planerat \(MA-4-01-03\)<\/li>/, 'a planned sheet is named, never linked');

    const b = st.page('/stigen/enhet/MA-4-01/hafte');
    assert.equal(b.kind, 'booklet');
    assert.equal(b.noindex, true);
    assert.deepEqual(b.sheets.map((s) => [s.id, s.sidor]), [['MA-4-01-01', 2], ['MA-4-01-02', 1], ['MA-4-01-04', 1]], 'every written sheet, in teaching order');
    assert.ok(b.sheets.every((s) => s.parts.length && s.facit.length));

    const p = st.page('/stigen/blad/MA-4-01-03');
    assert.deepEqual([p.kind, p.status, p.noindex], ['planned', 404, true]);
    const s = st.page('/stigen/blad/MA-4-01-01');
    assert.match(s.report.href, /^mailto:info@skolappar\.org\?subject=Fel%20p%C3%A5%20bladet%20MA-4-01-01%20\(version%203\)&body=/);
    assert.match(decodeURIComponent(s.report.href), /https:\/\/skolappar\.test\/stigen\/blad\/MA-4-01-01/);

    assert.deepEqual(st.page('/stigen/blad/ma-4-01-01'), { status: 301, location: '/stigen/blad/MA-4-01-01' });
    assert.deepEqual(st.page('/stigen/MA/ak-4'), { status: 301, location: '/stigen/matematik/ak-4' });
    assert.deepEqual(st.page('/stigen/matte'), { status: 301, location: '/stigen/matematik' });
    assert.deepEqual(st.page('/stigen/matematik/4'), { status: 301, location: '/stigen/matematik/ak-4' });
    for (const none of ['/stigen/franska', '/stigen/matematik/ak-5', '/stigen/enhet/MA-9-99', '/stigen/blad/MA-9-99-01', '/stigen/blad/MA-4-01-09', '/stigen/enhet/MA-4-01/annat', '/stigen/matematik/ak-4/x']) assert.equal(st.page(none), null, none);
    assert.equal(st.page('/stigen/biologi').noindex, true, 'a subject without a plan has a page, but not for search engines');
    assert.deepEqual(st.paths(), ['/stigen', '/stigen/tackning', '/stigen/matematik', '/stigen/matematik/ak-f', '/stigen/enhet/MA-F-01', '/stigen/blad/MA-F-01-01', '/stigen/matematik/ak-3', '/stigen/enhet/MA-3-01',
      '/stigen/matematik/ak-4', '/stigen/enhet/MA-4-01', '/stigen/blad/MA-4-01-01', '/stigen/blad/MA-4-01-02', '/stigen/blad/MA-4-01-04', '/stigen/enhet/MA-4-02', '/stigen/blad/MA-4-02-02']);
  });

  test('for agents: the plan and a sheet\'s source', () => {
    assert.deepEqual(st.plan().subjects.map((s) => [s.kod, s.planerat, s.blad?.skrivna]), [['MA', true, 5], ['BI', false, undefined], ['SV', false, undefined]]);
    assert.deepEqual(st.plan({ subject: 'matte', grade: '4' }).arskurser.map((y) => y.enheter.map((u) => u.id)), [['MA-4-01', 'MA-4-02']]);
    assert.equal(st.plan({ unit: 'ma-4-02' }).unit.id, 'MA-4-02');
    assert.equal(st.plan({ subject: 'franska' }), null);
    const b = st.blad('ma-4-01-01');
    assert.match(b.source, /^---\nid: MA-4-01-01\n/);
    assert.deepEqual([b.file, b.written, b.status, b.url], ['server/content/stigen/blad/MA/4/MA-4-01/MA-4-01-01.md', true, 'utkast', 'https://skolappar.test/stigen/blad/MA-4-01-01']);
    assert.deepEqual(b.order, { index: 1, of: 4, before: null, after: 'MA-4-01-02' });
    assert.deepEqual(b.open, { rita: [{ figure: 'Tallinjen', rita: 'en tallinje från 0 till 1 med fjärdedelar' }], faktakoll: 'ej gjord', unknown_blocks: ['okantblock'] });
    const planned = st.blad('MA-4-01-03');
    assert.deepEqual([planned.written, planned.status, planned.file, planned.source, planned.url], [false, 'planerad', 'server/content/stigen/blad/MA/4/MA-4-01/MA-4-01-03.md', undefined, undefined]);
    assert.deepEqual(planned.mal, [{ id: 'MA-4-01.2', text: 'Jag kan två.' }]);
    assert.equal(st.blad('MA-9-99-99'), null);
  });
});

describe('Stigen: figures', () => {
  const clean = (svg, opts) => sanitizeSvg(svg, opts);
  test('drawing elements and attributes survive, with ids of their own', () => {
    const r = clean('<svg viewBox="0 0 10 10" fill="none" stroke="#111"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><clipPath id="c"><rect width="5" height="5"/></clipPath></defs>' +
      '<g transform="translate(1 1)" clip-path="url(#c)"><rect width="4" height="4" fill="url(#g)" style="stroke-dasharray: 2 1; fill-opacity: .5"/><text x="1" y="9" font-size="12" text-anchor="middle">a &lt; b &amp; c<tspan dy="2">2</tspan></text></g><use href="#c"/></svg>', { prefix: 'p', label: 'En "bild"' });
    assert.deepEqual(r.removed, []);
    assert.equal(r.viewBox, '0 0 10 10');
    assert.equal(r.svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" role="img" aria-label="En &quot;bild&quot;" fill="none" stroke="#111"><defs><linearGradient id="p-g"><stop offset="0" stop-color="#fff"></stop></linearGradient>' +
      '<clipPath id="p-c"><rect width="5" height="5"></rect></clipPath></defs><g transform="translate(1 1)" clip-path="url(#p-c)"><rect width="4" height="4" fill="url(#p-g)" style="stroke-dasharray: 2 1; fill-opacity: .5"></rect>' +
      '<text x="1" y="9" font-size="12" text-anchor="middle">a &lt; b &amp; c<tspan dy="2">2</tspan></text></g><use href="#p-c"></use></svg>');
  });

  test('path data that is not path data is dropped, so the browser has nothing to complain about', () => {
    const r = sanitizeSvg('<svg viewBox="0 0 10 10"><path d="undefined"/><path d="M0 0l5 5z"/><polygon points="1,2 x"/></svg>', { prefix: 't' });
    assert.match(r.svg, /<path><\/path><path d="M0 0l5 5z"><\/path><polygon><\/polygon>/);
    assert.deepEqual(r.removed.sort(), ['d (not path data)', 'points (not numbers)']);
  });

  test('scripts, handlers, animation, foreign content and every outside address are taken out', () => {
    const hostile = [
      '<svg viewBox="0 0 1 1" onload="alert(1)"><circle r="1"/></svg>',
      '<svg viewBox="0 0 1 1"><script>alert(1)</script><circle r="1"/></svg>',
      '<svg viewBox="0 0 1 1"><script href="https://evil.example/x.js"/><circle r="1"/></svg>',
      '<svg viewBox="0 0 1 1"><a href="javascript:alert(1)"><circle r="1"/></a></svg>',
      '<svg viewBox="0 0 1 1"><image href="https://evil.example/x.png"/><image xlink:href="data:image/svg+xml;base64,AAAA"/></svg>',
      '<svg viewBox="0 0 1 1"><foreignObject><iframe src="https://evil.example"></iframe></foreignObject></svg>',
      '<svg viewBox="0 0 1 1"><style>@import url(https://evil.example/x.css); circle { fill: url(https://evil.example) }</style><circle r="1"/></svg>',
      '<svg viewBox="0 0 1 1"><circle r="1" fill="url(https://evil.example/a.svg#x)" style="fill: url(//evil.example); background-image: url(x)"/></svg>',
      '<svg viewBox="0 0 1 1"><use href="https://evil.example/a.svg#x"/><use xlink:href="//evil.example/a.svg#x"/></svg>',
      '<svg viewBox="0 0 1 1"><circle r="1"><animate attributeName="r" values="1;2"/><set attributeName="onclick" to="alert(1)"/></circle></svg>',
      '<svg viewBox="0 0 1 1"><circle r="1" onclick="alert(1)" ONMOUSEOVER="alert(2)" onfocus=alert(3)></circle></svg>',
      '<svg viewBox="0 0 1 1"><text>x</text><svg onload="alert(1)"><circle r="1"/></svg></svg>',
      '<svg viewBox="0 0 1 1"><circle r="1" fill="&#106;avascript:alert(1)" stroke="expression(alert(1))"/></svg>',
      '<svg viewBox="0 0 1 1"><!-- <script>alert(1)</script> --><![CDATA[<script>alert(1)</script>]]><circle r="1"/></svg>',
      '<svg viewBox="0 0 1 1"><text x="0" y="1">a</text><embed src="https://evil.example"/><object data="x"/><iframe src="x"></iframe><video src="x"/></svg>',
      '<svg viewBox="0 0 1 1"><circle r="1" fill="red"></circle></svg><script>alert(1)</script><img src=x onerror=alert(1)>',
    ];
    for (const h of hostile) {
      const r = clean(h);
      assert.ok(r.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" role="img">') && r.svg.endsWith('</svg>'), h);
      assert.doesNotMatch(r.svg.replace('xmlns="http://www.w3.org/2000/svg"', ''), /script|alert|evil|javascript|https?:|\/\/|data:|\son\w+=|<a\b|image|foreign|iframe|style>|animate|<set|embed|object|import|expression/i, h);
      assert.ok(balanced(r.svg), h);
    }
    // what was taken out is named, so the coverage page and a reviewer can see it
    assert.deepEqual(clean(hostile[0]).removed, ['onload (event)']);
    assert.deepEqual(clean(hostile[1]).removed, ['<script>']);
    assert.deepEqual(clean(hostile[7]).removed, ['fill (value)', 'style: fill', 'style: background-image']);
    assert.deepEqual(clean(hostile[8]).removed, ['href (use)', 'xlink:href (use)']);
    // text that looks like markup is text
    assert.match(clean('<svg viewBox="0 0 1 1"><text>3 < 4 och <b>fet</b> & "citat"</text></svg>').svg, /<text>3 &lt; 4 och  &amp; &quot;citat&quot;<\/text>/);
  });

  test('no <svg>, no viewBox: no figure', () => {
    assert.equal(clean('<p>hej</p>').svg, '');
    assert.equal(clean('<svg><circle r="1"/></svg>').error, 'the figure has no viewBox');
    assert.equal(clean('<svg width="40" height="20"><circle r="1"/></svg>').viewBox, '0 0 40 20');
    assert.equal(clean('<svg viewBox="0 0 1 1"><circle r="1">').svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" role="img"><circle r="1"></circle></svg>', 'an unclosed figure is closed');
  });
});

describe('Stigen: tasks the way the authors write them', () => {
  const tasks = (lines, subject = 'SV') => renderSheet({ parts: [{ kind: 'block', name: 'uppgifter', title: '', lines }] }, { id: 'X', subject }).parts.map((p) => p.html).join('\n');

  test('two underscores are the letters missing in a word, three a word; neither becomes bold', () => {
    assert.equal(inline('a) __u b) ett ___ ord'), 'a) <span class="sg-blank sg-blank-short"></span>u b) ett <span class="sg-blank"></span> ord');
    const html = tasks(['1. Skriv sj eller sk: a) __u b) __ina c) __ö', '   svar: a) sj b) sj c) sj']);
    assert.doesNotMatch(html, /<strong>|__|sg-lines|st-word-answer/, 'the blanks are where the pupil writes');
  });

  test('parts a), b) … stand in columns with a line each, sentences one under the other', () => {
    const grid = tasks(['1. Stat (S) eller kommun (K)? a) grundskolan b) polisen c) sophämtningen d) försvaret', '   svar: a) K b) S c) K d) S']);
    assert.match(grid, /<p>Stat \(S\) eller kommun \(K\)\?<\/p><ul class="sg-subs sg-subs-grid" style="--sg-col:\d+mm"><li><b>a\)<\/b> <span>grundskolan<\/span><span class="sg-sub-line"><\/span><\/li>/);
    assert.equal((grid.match(/sg-sub-line/g) || []).length, 4);
    assert.doesNotMatch(grid, /st-word-answer/, 'no single "Svar:" for four answers');
    const lines = tasks(['1. Sant eller falskt? a) Grundlagar är lättare att ändra än andra lagar. b) Alla får läsa myndigheters handlingar.', '   svar: a) falskt b) sant']);
    assert.match(lines, /class="sg-subs sg-subs-lines"/);
    const open = tasks(['1. Förklara: a) varför det regnar b) varför det snöar', '   rader: 3', '   svar: (exempel) x']);
    assert.match(open, /sg-lines" data-n="3"/, 'lines asked for stay');
    assert.equal(tasks(['1. Vad är (a) ett ord?', '   svar: x']).includes('sg-subs'), false, 'one letter is not a list');
  });

  test('a picture written outside :::figur is drawn, never shown as markup; code keeps its lines', () => {
    const svg = '<svg viewBox="0 0 100 40" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="98" height="38"/><script>x</script></svg>';
    const inTask = tasks(['1. Läs rutnätet.', `   ${svg}`, '   svar: x']);
    assert.match(inTask, /<p>Läs rutnätet\.<\/p>.*<figure class="sg-figur"><div class="sg-svg"[^>]*><svg [^>]*viewBox="0 0 100 40"/s);
    assert.doesNotMatch(inTask, /&lt;svg|<script/);
    const r = renderSheet({ parts: [{ kind: 'prose', text: `Ett takt:\n\n${svg}\n\nSå läser du den.\n\n\`\`\`\nn = 1\nwhile n < 3:\n    n = n + 1\n\`\`\`\n\nKör \`print(n)\`.` }] }, { id: 'X', subject: 'MA' });
    const html = r.parts.map((p) => p.html).join('\n');
    assert.ok(r.parts.some((p) => p.block === 'figur' && /<svg /.test(p.html)));
    assert.deepEqual(r.figures.map((f) => f.outside), [true]);
    assert.doesNotMatch(html, /&lt;svg|<script/);
    assert.match(html, /<pre><code>n = 1\nwhile n &lt; 3:\n {4}n = n \+ 1/, 'no line marks inside code');
    assert.equal(inline('Vad ger `23 % 5`?'), 'Vad ger <code>23 % 5</code>?');
  });

  test('a matching task: the lettered column with lines, the numbered column beside it', () => {
    const html = tasks(['1. Para ihop: a) talmannen b) JO. 1) leder riksdagen 2) tar emot klagomål', '   svar: a1, b2']);
    assert.match(html, /<div class="sg-match"><div><ul class="sg-subs sg-subs-lines"><li><b>a\)<\/b> <span>talmannen<\/span><span class="sg-sub-line"><\/span><\/li><li><b>b\)<\/b> <span>JO\.<\/span>/);
    assert.match(html, /<li><b>2\)<\/b> <span>tar emot klagomål<\/span><\/li><\/ul><\/div><\/div>/);
    const headed = tasks(['1. Para ihop. Regler: A) Bälte. B) Fart. Fysik: 1) tröghet, 2) friktion', '   svar: A1 B2']);
    assert.match(headed, /<b>A\)<\/b>.*<p class="sg-match-head">Fysik:<\/p>.*<b>1\)<\/b> <span>tröghet<\/span>/);
  });

  test('a line is a line: dialogue in a quote, steps of an example, a poem; lists and tables stay lists and tables', () => {
    const r = renderSheet({ parts: [
      { kind: 'prose', text: '> – Hej!\n> – Hej då!\n\nEn rad\nen rad till\n\n- a\n- b' },
      { kind: 'block', name: 'exempel', title: '', lines: ['F = m · a', '= 1 200 · 2 = 2 400 N'] },
    ] }, { id: 'X', subject: 'FY' });
    const html = r.parts.map((p) => p.html).join('\n');
    assert.match(html, /<blockquote class="sg-quote"><p>– Hej!<br>– Hej då!<\/p><\/blockquote>/);
    assert.match(html, /<p>En rad<br>en rad till<\/p>/);
    assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
    assert.match(html, /<p>F = m · a<br>= 1 200 · 2 = 2 400 N<\/p>/);
  });

  test('a list under a task stays a list; a table before the tasks keeps to their page', () => {
    const r = renderSheet({ parts: [
      { kind: 'prose', text: '| Djur | Ben |\n|---|---|\n| myra | 6 |' },
      { kind: 'block', name: 'uppgifter', title: '', lines: ['1. Skriv reglerna med tre delar:', '   - Vad du behöver.', '   - Så spelar ni:', '     minst fem steg.', '   rader: 4', '   svar: x'] },
    ] }, { id: 'X', subject: 'SV' });
    assert.equal(r.parts[0].keep, true);
    assert.match(r.parts[1].html, /<p>Skriv reglerna med tre delar:<\/p><ul class="sg-task-list"><li>Vad du behöver\.<\/li><li>Så spelar ni: minst fem steg\.<\/li><\/ul><div class="sg-lines" data-n="4"/);
  });

  test('two short tasks share a row; a quote of the sheet is not the curriculum\'s', () => {
    const html = tasks(['1. 3 + 4', '   svar: 7', '   kontroll: 3+4', '2. 5 + 2', '   svar: 7', '   kontroll: 5+2', '3. Förklara hur du tänkte när du räknade.', '   svar: (exempel) x'], 'MA');
    assert.equal((html.match(/class="sg-pair"/g) || []).length, 1);
    const quote = renderSheet({ parts: [{ kind: 'prose', text: '> En rad ur en dikt.' }] }, { id: 'X', subject: 'SV' }).parts[0].html;
    assert.match(quote, /<blockquote class="sg-quote">/);
  });
});

describe('Stigen: every written sheet', () => {
  const ids = stigen.sheetIds();
  test('renders: pupil\'s parts and answer parts, known blocks only, safe figures, every answer on the answer page', () => {
    assert.ok(ids.length >= 3);
    for (const id of ids) {
      const m = stigen.sheet(id);
      assert.ok(m.parts.length, `${id}: has content`);
      assert.deepEqual(m.unknown, [], `${id}: only blocks of the format`);
      assert.ok(m.mal.length, `${id}: names goals of its unit`);
      assert.ok([1, 2].includes(m.sidor), id);
      const pupil = m.parts.filter((p) => p.kind === 'html');
      const key = m.facit.filter((p) => p.kind === 'html');
      for (const p of [...pupil, ...key]) {
        assert.ok(balanced(p.html), `${id}: ${p.block} is well-formed`);
        assert.doesNotMatch(p.html, /<script|javascript:|\son[a-z]+\s*=|<iframe|<object|<embed|<link|<meta|<style/i, `${id}: ${p.block}`);
        for (const [, src] of p.html.matchAll(/(?:href|src)="([^"]*)"/g)) assert.ok(src.startsWith('/stigen/') || (p.block === 'figur' ? src.startsWith(`#${id}-f`) : /^(https?:|mailto:|#|\/)/.test(src)), `${id}: ${src}`);
      }
      const pupilHtml = pupil.map((p) => p.html).join('\n');
      assert.doesNotMatch(pupilHtml, /sg-key|st-teacher|st-typical/, `${id}: no answers on the pupil's page`);
      // the source again: each block is where it belongs
      const parsed = parseSheet(stigen.blad(id).source);
      const tasks = parsed.blocks.filter((b) => b.name === 'uppgifter').flatMap((b) => parseTasks(b.lines));
      const keyHtml = key.map((p) => p.html).join('\n');
      assert.equal((pupilHtml.match(/class="sg-task[ "]/g) || []).length, tasks.length, `${id}: every task is on the page`);
      assert.equal((keyHtml.match(/<li><span class="st-num">/g) || []).length, tasks.length, `${id}: every task has its answer on the answer page`);
      assert.doesNotMatch(keyHtml, /svar saknas/, id);
      for (const t of tasks) {
        const svar = inline(t.svar.replace(/^\(exempel\)\s*/i, ''), { math: id.startsWith('MA-') });
        assert.ok(keyHtml.includes(svar), `${id}: the answer to task ${t.n}`);
      }
      const count = (name) => parsed.blocks.filter((b) => b.name === name).length;
      assert.equal(key.filter((p) => p.block === 'larare').length, count('larare'), `${id}: the teacher's notes`);
      assert.equal(key.filter((p) => p.block === 'vemharratt').length, count('vemharratt'), id);
      assert.equal(m.figures.filter((f) => !f.outside).length, count('figur'), id);   // a picture outside :::figur is drawn too, marked `outside`
      assert.ok(m.figures.every((f) => !f.error), `${id}: every figure can be shown`);
      for (const g of m.parts.filter((p) => p.kind === 'generator')) {
        assert.ok(sheetTemplate(g.template), `${id}: generator ${g.mall} is a Bladverket template`);
        const made = makeSheet({ template: g.template, grade: g.ak || Number(m.ak) || 1, level: g.niva, theme: 'enkel', seed: 'stigen' });
        assert.ok(made.blocks.some((b) => b.stage === 'ova' && b.items.length), `${id}: the generator makes tasks`);
        assert.deepEqual(makeSheet({ template: g.template, grade: g.ak || 1, level: g.niva, theme: 'enkel', seed: 'stigen' }).blocks, makeSheet({ template: g.template, grade: g.ak || 1, level: g.niva, theme: 'enkel', seed: 'stigen' }).blocks, 'the same seed gives the same tasks, so the key matches');
      }
      const page = stigen.page(`/stigen/blad/${id}`);
      assert.equal(page.status, 200, id);
      assert.ok(stigenHtml(page).includes(`<h1>`), id);
    }
  });

  test('every name the README gives a generator is a template Bladverket has', () => {
    for (const [name, id] of Object.entries(GENERATOR_TEMPLATES)) assert.ok(sheetTemplate(id), name);
    const readme = readFileSync(new URL('../content/stigen/README.md', import.meta.url), 'utf8');
    const named = /\(`plusminus`[^)]*\)/.exec(readme)[0].match(/`([a-z]+)`/g).map((x) => x.slice(1, -1));
    assert.deepEqual(named.sort(), Object.keys(GENERATOR_TEMPLATES).sort());
  });

  test('every page of the path: the curriculum\'s words are exact, units and booklets list what exists', () => {
    let quotes = 0;
    for (const path of stigen.paths()) {
      const m = stigen.page(path);
      assert.equal(m.status, 200, path);
      assert.ok(m.title && m.h1 && m.description, path);
      const html = stigenHtml(m);
      for (const q of quotesIn(html)) { assert.ok(curriculum.isQuote(q), `${path}: "${q.slice(0, 80)}"`); quotes += 1; }
    }
    assert.ok(quotes > 0);
    for (const id of stigen.unitIds()) {
      const b = stigen.page(`/stigen/enhet/${id}/hafte`);
      const u = stigen.unit(id);
      assert.deepEqual(b.sheets.map((s) => s.id), u.blad.filter((x) => x.written).map((x) => x.id), id);
      for (const p of u.blad.filter((x) => !x.written)) assert.equal(stigen.page(`/stigen/blad/${p.id}`).status, 404, p.id);
    }
  });
});

describe('Stigen: on the server', () => {
  let s; let pub; let n = 0;
  const call = async (name, args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent };
  };
  before(async () => { s = await startServer(); pub = api(s.base); });
  after(() => s.stop());

  test('the pages are prerendered with their own title, description and canonical address, and are in the sitemap', async () => {
    const sitemap = (await pub('GET', '/sitemap-stigen.xml')).text;
    const paths = stigen.paths();
    // every page when there are few; a spread of them when the path has grown
    const step = Math.max(1, Math.floor(paths.length / 60));
    for (const [i, path] of paths.entries()) {
      assert.ok(sitemap.includes(`<loc>https://skolappar.test${path}</loc>`), path);
      if (i % step) continue;
      const r = await pub('GET', path);
      assert.equal(r.status, 200, path);
      assert.ok(r.text.includes(`<link rel="canonical" href="https://skolappar.test${path}" />`), path);
      assert.match(r.text, /<title>[^<]+ \| Skolappar<\/title>/);
      assert.match(r.text, /<main class="ssr"><h1>/);
      assert.equal(r.headers.get('set-cookie'), null);
    }
    const sheet = (await pub('GET', '/stigen/blad/BI-5-02-01')).text;
    assert.match(sheet, /<title>Fotosyntesen – teori i biologi, åk 5 \| Skolappar<\/title>/);
    assert.match(sheet, /"@type":"LearningResource"/);
    assert.doesNotMatch(sheet, /Utkast|inte granskat/);
    assert.match(sheet, /<h2>Växten gör sin egen mat<\/h2>/);
    assert.doesNotMatch(sheet.slice(sheet.indexOf('<main class="ssr">')), /solljus, vatten och koldioxid<\/span>|Till läraren|Bilden är inte ritad/, 'the pupil\'s text only');
    assert.match((await pub('GET', '/stigen')).text, /<h2><a href="\/stigen\/biologi">Biologi<\/a><\/h2>/);
    const grade = (await pub('GET', '/stigen/biologi/ak-5')).text;
    assert.match(grade, /<h3><a href="\/stigen\/enhet\/BI-5-02">Fotosyntes och näringskedjor<\/a><\/h3>/);
    assert.match(grade, /<blockquote>[^<]+<\/blockquote>/);
    assert.match((await pub('GET', '/stigen/tackning')).text, /<table><thead><tr><th>Ämne<\/th>/);
  });

  test('a booklet is no search result, a planned sheet is no page, old spellings move', async () => {
    const booklet = await pub('GET', '/stigen/enhet/BI-5-02/hafte');
    assert.equal(booklet.status, 200);
    assert.match(booklet.text, /<meta name="robots" content="noindex, follow" \/>/);
    assert.doesNotMatch(booklet.text, /rel="canonical"/);
    assert.doesNotMatch((await pub('GET', '/sitemap-stigen.xml')).text, /\/stigen\/[^<]*\/hafte/); // Bladverket's /bladverket/haften is a page of its own
    const planned = stigen.sheetIds({ written: false }).find((id) => !stigen.sheet(id));
    if (planned) {
      const r = await pub('GET', `/stigen/blad/${planned}`);
      assert.equal(r.status, 404);
      assert.match(r.text, /står i planen men är inte skrivet än/);
      assert.ok(!(await pub('GET', '/sitemap-stigen.xml')).text.includes(`/stigen/blad/${planned}<`));
      assert.equal((await pub('GET', `/api/stigen/blad/${planned}`)).json.kind, 'planned');
    }
    for (const [from, to] of [['/stigen/blad/bi-5-02-01', '/stigen/blad/BI-5-02-01'], ['/stigen/BI/ak-5', '/stigen/biologi/ak-5'], ['/stigen/matte', '/stigen/matematik']]) {
      const r = await fetch(s.base + from, { redirect: 'manual' });
      assert.deepEqual([r.status, r.headers.get('location')], [301, to]);
    }
    for (const path of ['/stigen/franska', '/stigen/blad/XX-1-01-01', '/stigen/enhet/BI-5-02/annat']) assert.equal((await pub('GET', path)).status, 404, path);
  });

  test('GET /api/stigen/…: the same models, and the units of a curriculum point', async () => {
    assert.equal((await pub('GET', '/api/stigen')).json.subjects.length, 17);
    assert.equal((await pub('GET', '/api/stigen/tackning')).json.kind, 'coverage');
    assert.equal((await pub('GET', '/api/stigen/amne/biologi')).json.kind, 'subject');
    assert.equal((await pub('GET', '/api/stigen/amne/biologi/ak-5')).json.units.some((u) => u.id === 'BI-5-02'), true);
    assert.equal((await pub('GET', '/api/stigen/amne/BI/ak-5')).json.redirect, '/stigen/biologi/ak-5');
    assert.equal((await pub('GET', '/api/stigen/amne/franska')).status, 404);
    const unit = (await pub('GET', '/api/stigen/enhet/BI-5-02')).json;
    assert.deepEqual([unit.kind, unit.unit.id, unit.sheets], ['unit', 'BI-5-02', undefined]);
    const booklet = (await pub('GET', '/api/stigen/enhet/BI-5-02/hafte')).json;
    assert.ok(booklet.sheets.length >= 2 && booklet.sheets[0].id === 'BI-5-02-01' && booklet.sheets[0].parts.length);
    const sheet = (await pub('GET', '/api/stigen/blad/MA-4-03-02')).json;
    assert.equal(sheet.sheet.parts.find((p) => p.kind === 'generator').template, 'brak');
    assert.equal(sheet.sheet.source, undefined);
    assert.equal((await pub('GET', '/api/stigen/blad/XX-1-01-01')).status, 404);
    const point = stigen.unit('BI-5-02').laroplan[0];
    assert.ok((await pub('GET', `/api/stigen/laroplan/${point.id}`)).json.units.some((u) => u.id === 'BI-5-02'));
    assert.ok((await pub('GET', `/api/stigen/laroplan/${point.area_id}`)).json.units.some((u) => u.id === 'BI-5-02'));
    assert.equal((await pub('GET', '/api/stigen/laroplan/XX.1-3.1')).status, 404);
  });

  test('"Vad ska man kunna?" leads from an area of the curriculum to the units that take it up', async () => {
    const point = stigen.unit('BI-5-02').laroplan[0];
    const m = (await pub('GET', '/api/laroplan/biologi/ak-5')).json;
    assert.ok(m.content.areas.find((a) => a.id === point.area_id).units.some((u) => u.id === 'BI-5-02' && u.path === '/stigen/enhet/BI-5-02'));
    assert.match((await pub('GET', '/vad-ska-man-kunna/biologi/ak-5')).text, /Arbetsområden i Stigen: [^<]*<a href="\/stigen\/enhet\/[A-Z]+-\d-\d\d">/);
  });

  test('agents: get_stigen gives the plan, get_blad a sheet\'s source and what is left on it', async () => {
    const tools = (await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/list' })).json.result.tools;
    for (const name of ['get_stigen', 'get_blad']) assert.equal(tools.find((t) => t.name === name).annotations.readOnlyHint, true, name);
    const all = await call('get_stigen', {});
    assert.equal(all.ok, true, all.text);
    assert.equal(all.data.subjects.length, 17);
    assert.equal(all.data.pages, 'https://skolappar.test/stigen');
    const bi = await call('get_stigen', { subject: 'biologi', grade: 5 });
    assert.equal(bi.ok, true, bi.text);
    const unit = bi.data.arskurser[0].enheter.find((u) => u.id === 'BI-5-02');
    assert.ok(unit.mal.length >= 2 && unit.blad.some((b) => b.id === 'BI-5-02-01' && b.status === 'utkast') && unit.laroplan[0].text);
    assert.equal((await call('get_stigen', { unit: 'BI-5-02' })).data.unit.id, 'BI-5-02');
    assert.match((await call('get_stigen', { subject: 'franska' })).text, /Okänt ämne "franska"/);
    assert.match((await call('get_stigen', { grade: 5 })).text, /grade kräver subject/);
    assert.match((await call('get_stigen', { unit: 'BI-9-99' })).text, /Ingen enhet med id BI-9-99/);
    const blad = await call('get_blad', { id: 'BI-5-02-01' });
    assert.equal(blad.ok, true, blad.text);
    assert.match(blad.data.source, /^---\nid: BI-5-02-01\n[\s\S]*:::uppgifter Har du förstått\?/);
    assert.deepEqual([blad.data.file, blad.data.url, blad.data.meta.version], ['server/content/stigen/blad/BI/5/BI-5-02/BI-5-02-01.md', 'https://skolappar.test/stigen/blad/BI-5-02-01', 1]);
    assert.match((await call('get_blad', { id: 'BI-9-99-01' })).text, /Inget blad med id BI-9-99-01/);
    assert.doesNotMatch(JSON.stringify([all.data, bi.data, blad.data]), /@(?!type)[a-z]/i, 'no e-mail address');
    assert.match((await pub('GET', '/llms.txt')).text, /\/stigen .*get_stigen and get_blad/);
  });
});
