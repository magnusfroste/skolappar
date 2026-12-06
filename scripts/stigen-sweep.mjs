// Stigen on paper: opens every written sheet and every unit's booklet in a real browser and fails when a
// sheet does not hold its pages. Layout cannot be measured in the unit tests (server/test/stigen.test.mjs
// checks what is on a sheet; this checks where it lands), so run it after a change to a sheet, to
// src/components/stigen/ or to Bladverket's sheet.css:
//
//   npm run build && node scripts/stigen-sweep.mjs          (starts the built site itself)
//   BASE=http://127.0.0.1:8080 node scripts/stigen-sweep.mjs (or against a site that is already running)
//
// It needs Playwright (not a dependency of the site): `npm i --no-save playwright`, or point PLAYWRIGHT at a
// node_modules folder that has it. ONLY=BI-5-02-01,MA-4-03,SV (sheet, unit or subject ids), SHOTS=/a/folder (screenshots
// of the pages at a phone and a laptop, and PDFs of the example sheets and booklets, to look at).
//
// A sheet fails when
//  - the page reports an error, or the sheet never gets laid out,
//  - one part is taller than a page (data-tall),
//  - anything is drawn outside its A4 page, or sticks out of its own part sideways,
//  - a generated block has no tasks, or its tasks and its key do not have the same letters.
// Every other page of the path (overview, subjects, grades, units, booklets, coverage) is opened at a phone's width
// and fails on an error or a page wider than the screen (with ONLY, only when PAGES=1).
// A sheet whose content needs more pages than its `sidor` is not a fault of the page: it prints on the pages it
// needs, at full size, and is listed (LONG lines; LONGER=/a/file.tsv writes the list) – the authors' work list.
// A booklet fails when its page numbers do not run 1…n without a gap, when the printed PDF does not have
// those n pages, or when the teacher's part does not print on its own.
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCurriculum } from '../server/curriculum.mjs';
import { loadStigen } from '../server/stigen.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const quiet = { info() {}, warn() {}, error() {} };

/** The browser, or null with the reason when Playwright (or a browser for it) is not there. */
async function openBrowser() {
  let chromium;
  try {
    const require = createRequire(process.env.PLAYWRIGHT ? `${process.env.PLAYWRIGHT.replace(/\/$/, '')}/` : import.meta.url);
    ({ chromium } = require('playwright'));
  } catch (e) { return { reason: `Playwright is not installed (${e.code || e.message})` }; }
  const tries = [{}, { channel: 'chrome' }, ...(existsSync('/usr/bin/google-chrome') ? [{ executablePath: '/usr/bin/google-chrome' }] : [])];
  let last;
  for (const t of tries) {
    try { return { browser: await chromium.launch(t) }; } catch (e) { last = e; }
  }
  return { reason: `no browser to launch (${String(last?.message || last).split('\n')[0]})` };
}

/** The built site on a port of its own (dist/ must exist), with an empty data folder. */
async function startSite() {
  if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('dist/ is missing: run `npm run build` first, or give BASE=');
  const { createApp } = await import('../server/app.mjs');
  const data = mkdtempSync(join(tmpdir(), 'stigen-sweep-'));
  const app = createApp({ port: 0, dataDir: data, distDir: join(root, 'dist'), siteUrl: 'https://skolappar.test', adminKey: 'sweep', agentKeyHashes: [], submitLimit: 5, checkLimit: 30, voteLimit: 100, allowPrivateFetch: true, env: {} }, { log: quiet });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${app.server.address().port}`, stop: async () => { await app.close(); rmSync(data, { recursive: true, force: true }); } };
}

/** What is wrong with the papers on the page (run in the browser). */
const measure = () => {
  const out = [];
  for (const paper of document.querySelectorAll('.sg-paper')) {
    const id = paper.id;
    const problems = [];
    const pages = [...paper.querySelectorAll('.sg-pages .st-sheet')];
    if (!paper.dataset.pages) problems.push('never laid out');
    if (paper.dataset.tall) problems.push('one part is taller than a page');
    pages.forEach((s, p) => {
      const box = s.getBoundingClientRect();
      const k = box.width / 793.7;   // the preview's scale
      const mm = (px) => Math.round((px / k / 3.7795) * 10) / 10;
      const body = s.querySelector(':scope > .sg-body');
      if (body && body.scrollHeight > body.clientHeight + 1) problems.push(`page ${p + 1}: ${mm((body.scrollHeight - body.clientHeight) * k)} mm too much`);
      if (s.scrollHeight > s.clientHeight + 1) problems.push(`page ${p + 1}: taller than A4`);
      for (const e of s.querySelectorAll('*')) {
        if (e.closest('.sg-lines-in')) continue;   // spare lines wait above their part, clipped by it
        const b = e.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        if (b.bottom > box.bottom + 1 || b.right > box.right + 1 || b.left < box.left - 1 || b.top < box.top - 1) { problems.push(`page ${p + 1}: outside the page: ${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ')[0]}`); break; }
      }
      for (const part of s.querySelectorAll('.sg-part')) {
        const pb = part.getBoundingClientRect();
        for (const e of part.querySelectorAll('*')) {
          if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;   // a drawing clips itself
          const b = e.getBoundingClientRect();
          if (b.width && (b.right > pb.right + 1.5 || b.left < pb.left - 1.5)) { problems.push(`page ${p + 1}: ${part.dataset.block} sticks out sideways (${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ')[0]})`); break; }
        }
      }
      if (!s.querySelector('.sg-foot')) problems.push(`page ${p + 1}: no footer`);
    });
    out.push({ id, pages: pages.length, max: Number(paper.dataset.max || 0), fit: Number(paper.dataset.fit || 0), problems,
      letters: [...paper.querySelectorAll('.sg-pages .sg-gen .st-num')].map((x) => x.textContent).join(''),
      keyLetters: [...paper.querySelectorAll('.sg-pages .sg-gen-key .sg-letter')].map((x) => x.textContent).join(''),
      gens: paper.querySelectorAll('.sg-pages .sg-gen').length, missing: paper.querySelectorAll('.sg-pages .sg-gen-missing').length,
      draft: pages.every((s) => /Utkast/.test(s.querySelector('.sg-foot')?.textContent || '')),
      numbers: pages.map((s) => /Sida (\d+)(?: av (\d+))?/.exec(s.querySelector('.sg-foot')?.textContent || '')).map((m) => (m ? [Number(m[1]), Number(m[2] || 0)] : null)) });
  }
  return out;
};

const pdfPages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

/** Sweep every written sheet and every booklet. Returns { skipped } or { sheets, booklets, failures, notes }. */
export async function sweep({ base: givenBase = process.env.BASE, only = process.env.ONLY ? process.env.ONLY.split(',') : null, shots = process.env.SHOTS || '', log = console.log } = {}) {
  const opened = await openBrowser();
  if (!opened.browser) return { skipped: opened.reason };
  const { browser } = opened;
  const site = givenBase ? { base: givenBase.replace(/\/$/, ''), stop: async () => {} } : await startSite();
  const stigen = loadStigen({ curriculum: loadCurriculum(), log: quiet });
  const wanted = (id) => !only || only.some((o) => id === o || id.startsWith(`${o}-`));
  const failures = []; const notes = [];
  const longer = new Map();   // sheets whose content needs more pages than their `sidor`: printed on more, listed
  const fail = (where, what) => { failures.push(`${where}: ${what}`); };
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    // nothing from outside but the web font: without it the sheets are measured in the fallback font (said below)
    await context.route((url) => !url.href.startsWith(site.base) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url.href), (r) => r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    const open = async (path, ready) => {
      errors.length = 0;
      await page.goto(site.base + path, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(ready, null, { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => document.fonts?.ready);
      // settled: the same pages twice in a row (a late font, or a booklet's page numbers, lays things out once more)
      const count = () => page.evaluate(() => [...document.querySelectorAll('.sg-paper')].map((p) => `${p.dataset.pages}:${p.dataset.fit}`).join() + (document.querySelector('[data-booklet]')?.dataset.pages || ''));
      let seen = await count();
      for (let i = 0; i < 20; i++) {
        await page.waitForTimeout(120);
        const now = await count();
        if (now === seen) break;
        seen = now;
      }
    };
    const check = (where, papers, { limit = true } = {}) => {
      for (const e of errors) fail(where, `error on the page: ${e}`);
      if (!papers.length) fail(where, 'no paper on the page');
      for (const p of papers) {
        for (const x of p.problems) fail(`${where} ${p.id}`, x);
        if (limit && p.max && p.pages > p.max) longer.set(p.id.replace(/^(blad|facit)-/, ''), { pages: p.pages, sidor: p.max });
        if (p.missing) fail(`${where} ${p.id}`, 'a generator block names a template Bladverket does not have');
        if (p.fit >= 2) notes.push(`${where} ${p.id}: drawn ${p.fit} steps smaller to fit`);
      }
    };

    // ---------- every written sheet ----------
    const ids = stigen.sheetIds().filter(wanted);
    let done = 0;
    for (const id of ids) {
      const model = stigen.sheet(id);
      await open(`/stigen/blad/${id}`, () => document.querySelectorAll('.sg-paper[data-pages]').length >= 2);
      const papers = await page.evaluate(measure);
      const where = `blad ${id}`;
      check(where, papers);
      const [pupil, key] = [papers.find((p) => p.id === `blad-${id}`), papers.find((p) => p.id === `facit-${id}`)];
      if (!pupil || !key) { fail(where, 'the sheet or its answer page is missing'); continue; }
      if (model.generators) {
        if (!pupil.gens || !pupil.letters) fail(where, 'the generator made no tasks');
        if (pupil.letters !== key.keyLetters) fail(where, `the generated tasks (${pupil.letters}) and their key (${key.keyLetters}) differ`);
      }
      if (model.status === 'utkast' && !(pupil.draft && key.draft)) fail(where, 'a draft without its mark in the footer');
      if (model.status === 'utkast' && !(await page.locator('[data-draft]').count())) fail(where, 'a draft without its mark on the screen');
      done += 1;
    }

    if (ids.length) notes.push((await page.evaluate(() => [...document.fonts].some((f) => /Nunito/.test(f.family) && f.status === 'loaded'))) ? 'measured in the site\'s own font' : 'the web font could not be fetched: measured in the fallback font');

    // the sheets to keep pictures of: with ONLY those; otherwise the first two of every subject, the first of every
    // type and the first with generated tasks
    const sample = [];
    if (shots) {
      const seen = new Set();
      for (const id of ids) {
        const m = stigen.sheet(id);
        const marks = [`type:${m.typ}`, ...(m.generators ? ['generator'] : []), `subject:${m.subject.id}:${[...seen].filter((x) => x.startsWith(`subject:${m.subject.id}:`)).length < 2 ? sample.filter((s) => stigen.sheet(s).subject.id === m.subject.id).length : 'x'}`];
        if (only || marks.some((x) => !x.endsWith(':x') && !seen.has(x))) { sample.push(id); marks.forEach((x) => seen.add(x)); }
        if (sample.length >= 40) break;
      }
    }
    const keep = (unitId) => sample.some((id) => id.startsWith(`${unitId}-`));

    // ---------- every unit's booklet ----------
    const unitIds = stigen.unitIds().filter((u) => !only || only.some((o) => o === u || o.startsWith(`${u}-`) || u.startsWith(`${o}-`)));
    let booklets = 0;
    for (const id of unitIds) {
      const written = stigen.unit(id).blad.filter((b) => b.written);
      const where = `häfte ${id}`;
      await open(`/stigen/enhet/${id}/hafte?del=hafte`, () => Boolean(document.querySelector('[data-booklet][data-ready]')));
      const state = await page.evaluate(() => { const b = document.querySelector('[data-booklet]'); return b ? { ready: b.dataset.ready, pages: Number(b.dataset.pages || 0), key: Number(b.dataset.keyPages || 0) } : null; });
      if (!state?.ready) { fail(where, 'the booklet never got laid out'); continue; }
      const papers = await page.evaluate(measure);
      check(where, papers);
      const cols = await page.evaluate(() => [...document.querySelectorAll('[data-booklet] > .sg-col')].map((c) => [...c.querySelectorAll('.sg-pages .st-sheet')].map((s) => ({ sheet: s.dataset.sheet || '', n: Number(/Sida (\d+)/.exec(s.querySelector('.sg-foot')?.textContent || '')?.[1] || 0), of: Number(/Sida \d+ av (\d+)/.exec(s.querySelector('.sg-foot')?.textContent || '')?.[1] || 0) }))));
      const [pupil, teacher] = cols;
      for (const [name, list, total] of [['the booklet', pupil, state.pages], ['the teacher\'s part', teacher, state.key]]) {
        if (list.length !== total) fail(where, `${name} has ${list.length} pages on the screen but says ${total}`);
        list.forEach((p, i) => { if (p.n !== i + 1 || p.of !== total) fail(where, `${name}: page ${i + 1} is numbered ${p.n} of ${p.of}`); });
      }
      const order = [...new Set(pupil.map((p) => p.sheet).filter(Boolean))];
      if (order.join() !== written.map((b) => b.id).join()) fail(where, `the booklet holds ${order.join(', ') || 'nothing'}; the written sheets are ${written.map((b) => b.id).join(', ') || 'none'}`);
      if (pupil[0]?.sheet) fail(where, 'the booklet does not start with its cover');
      // on paper: the pupil's booklet and the teacher's part are two prints
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      if (pdfPages(pdf) !== state.pages) fail(where, `the printed booklet has ${pdfPages(pdf)} pages, the screen shows ${state.pages}`);
      await open(`/stigen/enhet/${id}/hafte?del=facit`, () => Boolean(document.querySelector('[data-booklet][data-ready]')));
      const keyPdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      if (pdfPages(keyPdf) !== state.key) fail(where, `the printed teacher's part has ${pdfPages(keyPdf)} pages, the screen shows ${state.key}`);
      if (shots && keep(id)) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `hafte-${id}.pdf`), pdf); writeFileSync(join(shots, `hafte-${id}-facit.pdf`), keyPdf); }
      booklets += 1;
    }

    // ---------- every other page of the path, at a phone's width: no error, nothing wider than the screen ----------
    const pagesToSee = only && !process.env.PAGES ? [] : stigen.paths().filter((x) => !x.startsWith('/stigen/blad/'));
    if (pagesToSee.length) {
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await phone.route((url) => !url.href.startsWith(site.base), (r) => r.abort());
      let next = 0;
      await Promise.all([0, 1, 2, 3].map(async () => {
        const p = await phone.newPage();
        let at = '';
        p.on('pageerror', (e) => fail(`${at} at 390px`, `error on the page: ${e.message}`));
        while (next < pagesToSee.length) {
          at = pagesToSee[next++];
          await p.goto(site.base + at, { waitUntil: 'load' });
          await p.waitForTimeout(250);
          const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (wide > 1) fail(`${at} at 390px`, `the page is ${wide}px wider than the screen`);
        }
      }));
      await phone.close();
      notes.push(`${pagesToSee.length} pages of the path opened at 390px`);
    }

    // ---------- pictures to look at ----------
    if (shots) {
      mkdirSync(shots, { recursive: true });
      for (const id of sample) {
        for (const part of ['blad', 'facit']) {
          await open(`/stigen/blad/${id}?del=${part}`, () => document.querySelectorAll('.sg-paper[data-pages]').length >= 2);
          writeFileSync(join(shots, `blad-${id}${part === 'facit' ? '-facit' : ''}.pdf`), await page.pdf({ preferCSSPageSize: true, printBackground: true }));
        }
      }
      const first = sample[0];
      const unit = first ? stigen.sheet(first).unit : null;
      const grade = first ? stigen.sheet(first).grade.path : null;
      const subject = first ? stigen.sheet(first).subject.path : null;
      const views = [['stigen', '/stigen'], ['tackning', '/stigen/tackning'], ...(first ? [['amne', subject], ['arskurs', grade], ['enhet', unit.path], ['hafte', `${unit.path}/hafte`], ['blad', `/stigen/blad/${first}`]] : []),
        ...sample.slice(1).map((id) => [`blad-${id}`, `/stigen/blad/${id}`])];
      for (const [name, size] of [['mobil', { width: 390, height: 844 }], ['laptop', { width: 1366, height: 768 }]]) {
        const p = await context.newPage();
        await p.setViewportSize(size);
        const errs = [];
        p.on('pageerror', (e) => errs.push(e.message));
        for (const [view, path] of views) {
          await p.goto(site.base + path, { waitUntil: 'networkidle' }).catch(() => {});
          await p.waitForTimeout(300);
          const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (wide > 1) fail(`${path} at ${size.width}px`, `the page is ${wide}px wider than the screen`);
          await p.screenshot({ path: join(shots, `${view}-${name}.png`), fullPage: true });
        }
        for (const e of errs) fail(`at ${size.width}px`, `error on the page: ${e}`);
        await p.close();
      }
    }
    return { sheets: done, booklets, failures, notes, longer: [...longer].map(([id, x]) => ({ id, ...x })) };
  } finally {
    await browser.close();
    await site.stop();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await sweep();
  if (r.skipped) { console.error(`stigen-sweep: not run – ${r.skipped}`); process.exit(2); }
  for (const n of r.notes) console.log(`note  ${n}`);
  for (const f of r.failures) console.log(`FAIL  ${f}`);
  for (const l of r.longer) console.log(`LONG  ${l.id}: ${l.pages} pages, the sheet says ${l.sidor}`);
  if (process.env.LONGER) writeFileSync(process.env.LONGER, r.longer.map((l) => `${l.id}\t${l.pages}\t${l.sidor}`).join('\n') + '\n');
  console.log(`${r.sheets} sheets and ${r.booklets} booklets swept: ${r.failures.length ? `${r.failures.length} failures` : 'no layout faults'}; ${r.longer.length} sheets need more pages than their sidor`);
  process.exit(r.failures.length ? 1 : 0);
}
