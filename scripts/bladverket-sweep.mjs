// Bladverket on paper: draws every template × grade × level × several seeds in a real browser and fails
// when a sheet does not hold its A4 page. Layout cannot be measured in the unit tests, so this is the check
// to run after a change to a template, to Sheet.tsx or to sheet.css:
//
//   npm run dev -- --port 8080 &          (or any address that serves the site)
//   BASE=http://127.0.0.1:8080 node scripts/bladverket-sweep.mjs
//
// It needs Playwright (not a dependency of the site): `npm i --no-save playwright`, or point
// PLAYWRIGHT at a node_modules folder that has it. SEEDS=6 (how many seeds), ONLY=mata,omkrets (or haften: the booklets),
// EXTRAS=kod,lapp, QR=0 (without the "Fortsätt i appen" corner, which makes "Minns du?" narrower),
// NEED=1 (a table of how many millimetres each template, level and layout lacks before shrinking).
//
// A sheet fails when
//  - its tasks need more than one step of shrinking (data-fit > 1) or still do not fit,
//  - anything is drawn outside the page or outside its own box,
//  - a calculation or a number sequence (.st-nw, .st-expr) is broken over two lines or sticks out.
// The booklets (/bladverket/haften) are drawn too: their sheets, the cover, the diagnosis (every goal's tasks
// inside its cell), the last page, the teacher's page and the key.
import { createRequire } from 'node:module';
import { SHEET_TEMPLATES } from '../server/content/bladverket.mjs';
import { BOOKLETS } from '../src/lib/bladverket/booklets.ts';
import { variantOf } from '../src/lib/bladverket/index.ts';

const require = createRequire(process.env.PLAYWRIGHT ? `${process.env.PLAYWRIGHT.replace(/\/$/, '')}/` : import.meta.url);
const { chromium } = require('playwright');

const base = process.env.BASE || 'http://127.0.0.1:8080';
const seeds = Array.from({ length: Number(process.env.SEEDS || 6) }, (_, i) => `sw${i + 1}`);
const extras = (process.env.EXTRAS || 'kod,lapp').split(',');
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const withQr = process.env.QR !== '0';
const baseline = !!process.env.BASELINE; // count broken calculations as they would be without the no-wrap rule
const THEME_IDS = ['enkel', 'rymd', 'skog', 'hav', 'fotboll', 'godis'];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// a listed app for every template, so the QR corner is drawn (the narrow case for "Minns du?")
await page.route('**/api/**', (route) => {
  const url = route.request().url();
  if (withQr && /\/api\/apps\?/.test(url)) {
    return route.fulfill({ json: SHEET_TEMPLATES.map((t, i) => ({ id: `app${i}`, title: `${t.apps[0]} – en app`, description: '', url: 'https://example.org', status: 'approved', categories: [] })) });
  }
  return route.fulfill({ json: [] });
});

/** What is wrong with the sheets on the page (one entry per .st-sheet). */
const measure = (opts) => [...document.querySelectorAll('.st-sheet')].map((s) => {
  const box = s.getBoundingClientRect();
  const k = box.width / 793.7; // the preview's scale
  const mm = (px) => Math.round((px / k / 3.7795) * 10) / 10;
  const problems = [];
  const fit = Number(s.dataset.fit || 0);
  const tasks = s.querySelector('.st-tasks');
  if (tasks && tasks.scrollHeight > tasks.clientHeight + 1) problems.push(`tasks ${mm((tasks.scrollHeight - tasks.clientHeight) * k)} mm too tall`);
  if (fit > 1) problems.push(`shrunk ${fit} steps`);
  for (const e of s.querySelectorAll('*')) {
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if (b.bottom > box.bottom + 1 || b.right > box.right + 1 || b.left < box.left - 1) { problems.push(`outside the page: ${e.className || e.tagName}`); break; }
  }
  // a calculation or a sequence: on one line, inside the box it belongs to
  const HOLDERS = '.st-recall, .st-challenge, .st-claim-says, .st-howto-text, .st-bubble, .st-exit-qs, .st-word-body, .st-cell-item, .st-facit-block, .bk-box, .bk-diag-item, .bk-page';
  for (const e of s.querySelectorAll('.st-nw, .st-expr, .st-seq')) {
    const lines = new Set([...e.getClientRects()].map((r) => Math.round(r.top)));
    const text = e.textContent.replace(/\s+/g, ' ').slice(0, 40) || e.className;
    if (opts.baseline ? lines.size > 1 : e.getClientRects().length > 1 && lines.size > 1) problems.push(`broken: ${text}`);
    const holder = e.closest(HOLDERS);
    if (!opts.baseline && holder && e.getBoundingClientRect().right > holder.getBoundingClientRect().right - parseFloat(getComputedStyle(holder).paddingRight) * k + 1) problems.push(`sticks out of ${holder.className.split(' ')[0]}: ${text}`);
  }
  // boxes that hold text keep it inside
  for (const e of s.querySelectorAll('.st-grid > *, .st-row2 > *, .st-row3 > *, .st-row4 > *, .st-claim-says, .st-key, .st-recall p, .st-exit-qs p, .st-code-body, .st-howto-body, .bk-box')) {
    if (e.scrollWidth > e.clientWidth + 2) problems.push(`too wide: ${e.className.split(' ')[0]}`);
  }
  // a booklet's diagnosis: every goal's tasks inside its cell
  for (const e of s.querySelectorAll('.bk-diag-item')) {
    const cell = e.getBoundingClientRect();
    if ([...e.querySelectorAll('*')].some((c) => c.getBoundingClientRect().bottom > cell.bottom + 1)) problems.push('diagnosis: tasks below their cell');
  }
  // how much the tasks lack at full size (the shrink is put back afterwards)
  let lacks = 0;
  if (opts.need && tasks) { s.dataset.fit = '0'; lacks = mm((tasks.scrollHeight - tasks.clientHeight) * k); s.dataset.fit = String(fit); }
  const size = parseFloat(getComputedStyle(s).fontSize) * 0.75 * Math.min(1, ...[...s.querySelectorAll('.st-block')].map((b) => Number(getComputedStyle(b).zoom || 1)));
  return { fit, problems, lacks, pt: Math.round(size * 10) / 10, kind: s.className.includes('st-facit') ? 'key' : 'sheet' };
});

const go = async (url) => {
  await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, url);
  await page.waitForSelector('.st-sheet', { timeout: 15000 });
  await page.waitForTimeout(70);
};

await page.goto(`${base}/bladverket/klockan?ak=2&s=a`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
if (baseline) await page.addStyleTag({ content: '.st-nw { white-space: normal !important; }' });

let checked = 0, bad = 0;
const fits = {}, minPt = { young: 99, older: 99 }, broken = [], lacking = {};
const report = (url, results) => {
  const problems = results.flatMap((r) => r.problems);
  for (const r of results.filter((x) => x.kind === 'sheet')) {
    fits[r.fit] = (fits[r.fit] || 0) + 1;
    const group = /ak=[1-3]\b/.test(url) ? 'young' : 'older';
    minPt[group] = Math.min(minPt[group], r.pt);
  }
  if (problems.length) { bad++; broken.push(`${url}\n    ${[...new Set(problems)].join('\n    ')}`); }
};

for (const t of SHEET_TEMPLATES) {
  if (only && !only.includes(t.id)) continue;
  for (const g of t.grades) for (const lv of [1, 2, 3]) for (const ex of extras) for (const s of seeds) {
    const url = `/bladverket/${t.id}?ak=${g}&niva=${lv}&tema=${THEME_IDS[checked % THEME_IDS.length]}${ex === 'kod' ? '' : `&extra=${ex}`}&s=${s}`;
    await go(url);
    const results = await page.evaluate(measure, { baseline, need: !!process.env.NEED });
    report(url, results);
    const key = `${t.id} ${g <= 3 ? 'åk 1–3' : 'åk 4–6'} level ${lv} layout ${variantOf(t.id, s)} ${ex}`;
    if (results[0].lacks > (lacking[key]?.[0] ?? -999)) lacking[key] = [results[0].lacks, url];
    checked++;
  }
}

// the booklets: every area and grade, each length, two seeds (ONLY=haften: nothing else, and every seed)
let booklets = 0;
if ((!only || only.includes('haften')) && !baseline && process.env.BOOKLETS !== '0') {
  for (const b of BOOKLETS) for (const len of [4, 6, 8]) for (const s of only ? seeds : seeds.slice(0, 2)) {
    const url = `/bladverket/haften?omrade=${b.area}&ak=${b.grade}&blad=${len}&tema=${THEME_IDS[booklets % THEME_IDS.length]}&s=${s}`;
    await go(url);
    report(url, await page.evaluate(measure, { baseline }));
    booklets++;
  }
}

await browser.close();
const total = Object.values(fits).reduce((a, b) => a + b, 0);
console.log(`${checked} sheets and ${booklets} booklets drawn (${total} pages measured); ${bad} with problems; page errors: ${errors.length ? errors.slice(0, 3).join(' | ') : 'none'}`);
console.log(`shrink steps: ${Object.entries(fits).map(([f, n]) => `${f}: ${n} (${((n / total) * 100).toFixed(1)} %)`).join(', ')}`);
console.log(`smallest task text: åk 1–3 ${minPt.young} pt, åk 4–6 ${minPt.older} pt`);
if (process.env.NEED) console.log(Object.entries(lacking).filter(([, v]) => v[0] > 0).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => `  lacks ${v[0]} mm: ${k}  ${v[1]}`).join('\n'));
if (broken.length) console.log(broken.slice(0, Number(process.env.SHOW || 40)).join('\n'));
process.exit(bad || errors.length ? 1 : 0);
