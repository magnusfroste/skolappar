// Bladverket: every answer on a sheet is checked here by a second calculation of its own – from what the
// pupil sees (the prompt, the clock's hands, the coins, the shaded parts), never from the template's code.
import { test, describe, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeSheet, parseQuery, taskKey, SHEET_TEMPLATES, THEMES, CURRICULUM, variantOf } from '../../src/lib/bladverket/index.ts';
import { BOOKLETS, LENGTHS, bookletAreas, makeBooklet, teacherPages } from '../../src/lib/bladverket/booklets.ts';
import { curriculumPoint, stageOf, HAFTEN_AREAS } from '../content/bladverket.mjs';
import { mathRuns } from '../../src/lib/bladverket/text.ts';
import { loadCurriculum } from '../curriculum.mjs';
import { startServer } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SEEDS = Array.from({ length: 40 }, (_, i) => `t${i}`);
const LEVELS = [1, 2, 3];

/** Every sheet the tests look at: each template × its grades × level × some seeds (themes taking turns). */
function* sheets(seeds = SEEDS) {
  let k = 0;
  for (const t of SHEET_TEMPLATES) for (const grade of t.grades) for (const level of LEVELS) for (const seed of seeds) {
    const theme = THEMES[k++ % THEMES.length].id;
    yield makeSheet({ template: t.id, grade, level, theme, seed });
  }
}

// ---------- reading what the pupil reads ----------

const clean = (s) => String(s).replace(/[   ]/g, '').replace(/−/g, '-');
/** A Swedish number ("1 250", "0,75", "−3") or NaN. */
const num = (s) => { const t = clean(s).replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const near = (a, b) => Math.abs(a - b) < 1e-9;

/** A small calculator: numbers, {a/b}, + − · /, "x % av y", "{a/b} av y", brackets of precedence. */
function calc(expr) {
  const toks = expr.replace(/−/g, '-').match(/\{\d+\/\d+\}|\d[\d   ]*(?:,\d+)?|%|av|[-+·/()]/g) || [];
  let i = 0;
  const atom = () => {
    const t = toks[i++];
    if (t == null) throw new Error(`cannot read ${expr}`);
    const f = /^\{(\d+)\/(\d+)\}$/.exec(t);
    let v = f ? Number(f[1]) / Number(f[2]) : num(t);
    if (Number.isNaN(v)) throw new Error(`cannot read ${t} in ${expr}`);
    if (toks[i] === '%') { i++; v /= 100; }
    if (toks[i] === 'av') { i++; v *= atom(); }
    return v;
  };
  const product = () => { let v = atom(); while (toks[i] === '·' || toks[i] === '/') v = toks[i++] === '·' ? v * atom() : v / atom(); return v; };
  let v = product();
  while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + product() : v - product();
  if (i !== toks.length) throw new Error(`left over in ${expr}`);
  return v;
}

const MIN = { klockan: 0 };
const WORD_MIN = { fem: 5, tio: 10, tjugo: 20, kvart: 15 };
/** Swedish clock words to minutes after 12 (mod 12 h): "fem i halv 4" -> 3:25. */
function clockWords(s) {
  const t = s.toLocaleLowerCase('sv').replace(/^klockan\s+(?=\D)/, '').trim();
  let m;
  const h = (x) => (Number(x) % 12) * 60;
  if ((m = /^klockan (\d+)$/.exec(t)) || (m = /^(\d+)$/.exec(t))) return h(m[1]);
  if ((m = /^halv (\d+)$/.exec(t))) return (h(m[1]) - 30 + 720) % 720;
  if ((m = /^(fem|tio|tjugo|kvart) (i|över) halv (\d+)$/.exec(t))) return (h(m[3]) - 30 + (m[2] === 'över' ? 1 : -1) * WORD_MIN[m[1]] + 720) % 720;
  if ((m = /^(fem|tio|tjugo|kvart) (i|över) (\d+)$/.exec(t))) return (h(m[3]) + (m[2] === 'över' ? 1 : -1) * WORD_MIN[m[1]] + 720) % 720;
  throw new Error(`cannot read the time "${s}"`);
}
const digital = (s) => { const m = /^(\d{1,2}):(\d\d)$/.exec(s); if (!m) throw new Error(`not a time: ${s}`); return ((Number(m[1]) % 12) * 60 + Number(m[2])) % 720; };
const DURATION = { 'en timme': 60, 'två timmar': 120, 'tre timmar': 180, 'en halvtimme': 30, 'en kvart': 15, 'tre kvart': 45, 'en och en halv timme': 90, 'två och en halv timme': 150 };
const durationOf = (s) => {
  if (s in DURATION) return DURATION[s];
  const m = /^(\d+) timm(?:e|ar) och (\d+) minuter$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const min = /^(\d+) minuter$/.exec(s);
  if (min) return Number(min[1]);
  throw new Error(`cannot read the duration "${s}"`);
};

const MM = { mm: 1, cm: 10, m: 1000 };
const length = (s) => { const m = /^(.+?) (mm|cm|m)$/.exec(s.trim()); if (!m) throw new Error(`not a length: ${s}`); return num(m[1]) * MM[m[2]]; };
const kr = (s) => { const m = /^(.+?) kr$/.exec(s.trim()); if (!m) throw new Error(`not kronor: ${s}`); return num(m[1]); };
const cmp = (a, b) => (near(a, b) ? '=' : a < b ? '<' : '>');

/** A prompt with □ and the key's answer: does the filled-in sentence hold? */
function checkGrid(prompt, answer) {
  // a number sequence with holes: "10, 12, □, 16"
  if (!prompt.includes(' = ') && prompt.includes(', ')) {
    const parts = answer.split(' och ').map(num);
    let k = 0;
    return assert.ok(followsARule(prompt.split(', ').map((x) => (x === '□' ? parts[k++] : num(x)))), `${prompt} with ${answer}`);
  }
  const boxes = (prompt.match(/□/g) || []).length;
  // "33 / 4 = □ rest □" – a quotient and what is left
  if (/rest □$/.test(prompt)) {
    const [, a, b] = /^(\S+) \/ (\S+) =/.exec(prompt);
    const [, q, r] = /^(\d+) rest (\d+)$/.exec(answer);
    assert.equal(Number(q) * num(b) + Number(r), num(a), prompt);
    assert.ok(Number(r) < num(b), `${prompt}: the rest is smaller than the divisor`);
    return;
  }
  // "4 · □ = 32   så   32 / 4 = □" – both statements hold with the same answer
  if (/ så /.test(prompt)) { for (const part of prompt.split(/\s+så\s+/)) checkGrid(part, answer); return; }
  assert.equal(boxes, 1, `one box in ${prompt}`);
  // a length to another unit
  let m = /^(\S+) (mm|cm|m) = □ (mm|cm|m)$/.exec(prompt);
  if (m) { assert.ok(near(length(`${m[1]} ${m[2]}`), length(answer)), `${prompt} ${answer}`); assert.ok(answer.endsWith(` ${m[3]}`)); return; }
  // a time in words to a digital clock
  m = /^(.+) = □$/.exec(prompt);
  if (m && /^(klockan|halv|fem|tio|tjugo|kvart)/i.test(m[1])) { assert.equal(digital(answer), clockWords(m[1]), prompt); return; }
  // "40 % = □ (decimaltal)", "0,62 = □ %", "{1/4} = □ %"
  if ((m = /^(.+)\s% = □ \(decimaltal\)$/.exec(prompt))) { assert.ok(near(num(m[1]) / 100, num(answer)), prompt); return; }
  if ((m = /^(.+) = □\s%$/.exec(prompt))) { assert.ok(near(calc(m[1]) * 100, num(answer.replace(/\s%$/, ''))), `${prompt} ${answer}`); return; }
  // kronor on both sides
  if (/ kr/.test(prompt)) { checkGrid(prompt.replace(/ kr/g, ''), String(kr(answer))); return; }
  const [left, right] = prompt.replace('□', answer).split(' = ');
  assert.ok(near(calc(left), calc(right)), `${prompt} with ${answer}: ${calc(left)} ≠ ${calc(right)}`);
}

/** A number sequence with its holes filled: one rule all the way (a step, a factor, a growing step, two steps in turn). */
function followsARule(seq) {
  const d = seq.slice(1).map((x, i) => x - seq[i]);
  const same = (xs) => xs.every((x) => near(x, xs[0]));
  if (same(d)) return true;
  if (seq.every((x) => x !== 0) && same(seq.slice(1).map((x, i) => x / seq[i]))) return true;
  if (same(d.slice(1).map((x, i) => x - d[i]))) return true;
  return same(d.filter((_, i) => i % 2 === 0)) && same(d.filter((_, i) => i % 2 === 1));
}

function perimeter(it) {
  if (it.shape === 'rect' || it.shape === 'square' || it.shape === 'lshape') return 2 * (it.w + it.h);
  if (it.shape === 'triangle') return it.sides.reduce((a, b) => a + b, 0);
  return it.sides.length * it.sides[0]; // every side the same
}

/** The word problems: the numbers in the text give the answer, family by family. */
function checkWords(text, answer, sheet, block) {
  let m;
  const bars = sheet.blocks.find((b) => b.kind === 'chart')?.chart.bars || [];
  const bar = (label) => bars.find((b) => b.label.toLocaleLowerCase('sv') === label.toLocaleLowerCase('sv'));
  const n = (x) => num(x);
  if ((m = /har (\d+) .*?får (\d+) till\. .*nu\?$/.exec(text))) return assert.equal(n(answer), n(m[1]) + n(m[2]), text);
  if ((m = /har (\d+) .*?ger bort (\d+)\. .*kvar\?$/.exec(text))) return assert.equal(n(answer), n(m[1]) - n(m[2]), text);
  if ((m = /^Det finns (\d+) .*?I varje .*? finns (\d+) /.exec(text))) return assert.equal(n(answer), n(m[1]) * n(m[2]), text);
  if ((m = /^(\d+) .*? ska delas lika i (\d+) .*?\?( Hur många blir över\?)?$/.exec(text))) {
    const q = Math.floor(n(m[1]) / n(m[2])), r = n(m[1]) % n(m[2]);
    return assert.equal(answer, m[3] ? `${q} i varje, ${r} över` : String(q), text);
  }
  if ((m = /från klockan (.+?) och stannar i (.+?)\. /.exec(text))) return assert.equal(clockWords(answer), (clockWords(m[1]) + durationOf(m[2])) % 720, text);
  if ((m = /köper .*? för (\d+) kr och .*? för (\d+) kr\. Hur mycket kostar det tillsammans\?$/.exec(text))) return assert.equal(kr(answer), n(m[1]) + n(m[2]), text);
  if ((m = /kostar (\d+) kr\. Du betalar med (\d+) kr\. Hur mycket får du tillbaka\?$/.exec(text))) return assert.equal(kr(answer), n(m[2]) - n(m[1]), text);
  if ((m = /har (\d+) .*?\. \{(\d+)\/(\d+)\} av dem är .*?\. Hur många är det\?$/.exec(text))) return assert.equal(n(answer), (n(m[1]) / n(m[3])) * n(m[2]), text);
  if ((m = /springer ([\d,]+) km .*? och ([\d,]+) km .*sammanlagt\?$/.exec(text))) return assert.ok(near(length(answer.replace(' km', ' m')), (n(m[1]) + n(m[2])) * 1000), text);
  if ((m = /har ([\d,]+) liter saft och häller upp ([\d,]+) liter\. Hur mycket är kvar\?$/.exec(text))) return assert.ok(near(n(answer.replace(' liter', '')), n(m[1]) - n(m[2])), text);
  if ((m = /kostar (\d+) kr\. Den blir (\d+)\s% billigare\. Hur många kronor billigare\?$/.exec(text))) return assert.ok(near(kr(answer), (n(m[1]) * n(m[2])) / 100), text);
  if ((m = /^(\d+) av (\d+) elever har varit .*\. Hur många procent är det\?$/.exec(text))) return assert.ok(near(num(answer.replace(/\s%$/, '')), (n(m[1]) / n(m[2])) * 100), text);
  if ((m = /kostar (\d+) kr\. Det är (\d+)\s% rabatt\. Vad kostar .* nu\?$/.exec(text))) return assert.ok(near(kr(answer), n(m[1]) * (1 - n(m[2]) / 100)), text);
  if ((m = /är (\d+) m lång och (\d+) m bred\. Hur långt är det runt( hela)?\?( Hur stor är arean\?)?$/.exec(text))) {
    const p = 2 * (n(m[1]) + n(m[2]));
    return assert.equal(answer, m[4] ? `${p} m, ${n(m[1]) * n(m[2])} m²` : `${p} m`, text);
  }
  if ((m = /^([\d\s,−-]+), … Vilken är regeln\? Vilket blir nästa tal\?$/.exec(text))) {
    const xs = m[1].split(', ').map(n);
    const d = xs[1] - xs[0];
    assert.ok(followsARule(xs) && xs.every((x, i) => i === 0 || x - xs[i - 1] === d), text);
    return assert.equal(answer, `${d > 0 ? '+' : '−'}${Math.abs(d)}, ${xs[xs.length - 1] + d}`.replace(/(\d)(\d{3})$/, '$1 $2'), text);
  }
  if ((m = /^Vilken penna är längst/.exec(text))) {
    const rulers = sheet.blocks.find((b) => b.kind === 'rulers').items;
    const byLength = [...rulers].sort((a, b) => b.mm - a.mm);
    const [, nr, diff] = /^nr (\d+), (.+)$/.exec(answer);
    assert.equal(Number(nr), byLength[0].n, text);
    return assert.equal(length(diff), byLength[0].mm - byLength[byLength.length - 1].mm, text);
  }
  if ((m = /^Hur mycket högre är stapeln (.+) än stapeln (.+)\?$/.exec(text))) return assert.equal(n(answer), bar(m[1]).value - bar(m[2]).value, text);
  if ((m = /^Hur mycket är (.+) och (.+) tillsammans\?$/.exec(text))) return assert.equal(n(answer), bar(m[1]).value + bar(m[2]).value, text);
  if ((m = /^Hur mycket ska stapeln (.+) växa för att bli lika hög som (.+)\?$/.exec(text))) return assert.equal(n(answer), bar(m[2]).value - bar(m[1]).value, text);
  if (/^Vilken stapel är dubbelt så hög som en annan\?$/.test(text)) return assert.ok(bars.some((b) => b.value * 2 === bar(answer).value), text);
  if (block?.items.find((i) => i.text === text)?.codable === false) return; // a question without one answer ("Skriv en egen fråga")
  assert.fail(`no second calculation for: ${text} (${sheet.template})`);
}

function checkChartQuestion(q, answer, chart) {
  const bars = chart.bars;
  let m;
  if ((m = /^Hur många .*? visar stapeln (.+)\?$/.exec(q))) return assert.equal(num(answer), bars.find((b) => b.label === m[1]).value, q);
  const values = bars.map((b) => b.value);
  if (/högst\?$/.test(q)) return assert.equal(bars.find((b) => b.label === answer).value, Math.max(...values), q);
  if (/lägst\?$/.test(q)) return assert.equal(bars.find((b) => b.label === answer).value, Math.min(...values), q);
  return checkWords(q, answer, { blocks: [{ kind: 'chart', chart }], template: 'diagram' });
}

function checkItem(block, it, sheet) {
  switch (block.kind) {
    case 'grid': return checkGrid(it.prompt, it.answer);
    case 'compare': return assert.equal(it.answer, cmp(calc(it.a), calc(it.b)), `${it.a} ${it.answer} ${it.b}`);
    case 'clocks': {
      const t = (it.h % 12) * 60 + it.m;
      assert.ok(it.m % 5 === 0 && it.h >= 1 && it.h <= 12, 'a time on the clock face');
      assert.equal(clockWords(it.answer), t, `${it.h}:${it.m} is "${it.answer}"`);
      if (it.label) assert.equal(clockWords(it.label), t, `${it.h}:${it.m} is "${it.label}"`);
      return;
    }
    case 'fractions': {
      const v = it.shaded / it.parts;
      assert.ok(it.shaded > 0 && it.shaded < it.parts || it.shaded === it.parts, 'a part of the whole');
      return it.as === 'decimal' ? assert.ok(near(num(it.answer), v), it.answer) : assert.equal(it.answer, `{${it.shaded}/${it.parts}}`);
    }
    case 'hundreds': return assert.equal(num(it.answer.replace(/\s%$/, '')), it.shaded, it.answer);
    case 'rulers':
      assert.ok(it.start + it.mm <= 140, 'the pencil ends on the 14 cm ruler');
      return assert.equal(length(it.answer), it.mm, `${it.mm} mm is ${it.answer}`);
    case 'shapes': {
      const ask = /^Omkretsen är (\d+) cm$/.exec(it.ask || '');
      if (ask) return assert.equal(length(it.answer), (Number(ask[1]) / 2 - it.w) * 10, it.ask);
      return assert.equal(length(it.answer), perimeter(it) * 10, JSON.stringify(it));
    }
    case 'sequences': {
      const holes = it.seq.map((x, i) => (x == null ? i : -1)).filter((i) => i >= 0);
      if (typeof it.seq.find((x) => x != null) === 'string') {
        // shapes: the pattern's repeat, found from what is shown
        const shown = it.seq.slice(0, holes[0]);
        const p = [1, 2, 3, 4, 5, 6].find((k) => shown.every((x, i) => i < k || x === shown[i - k]));
        return assert.equal(it.answer, shown[holes[0] - p], it.seq.join(''));
      }
      const parts = it.answer.split(' och ').map(num);
      assert.equal(parts.length, holes.length);
      const filled = it.seq.map((x, i) => (x == null ? parts[holes.indexOf(i)] : x));
      return assert.ok(followsARule(filled), `${it.seq.join(', ')} with ${it.answer}`);
    }
    case 'coins': return assert.equal(kr(it.answer), it.money.reduce((a, b) => a + b, 0), it.money.join('+'));
    case 'words': return checkWords(it.text, it.answer, sheet, block);
    case 'draw': {
      if (it.area === 'line') return assert.equal(length(it.answer), length(/(\S+ (?:mm|cm)) lång/.exec(it.text)[1]), it.text);
      const per = Number(/omkretsen (\d+) cm/.exec(it.text)[1]);
      for (const [, a, b] of it.answer.matchAll(/(\d+) cm och (\d+) cm/g)) assert.equal(2 * (Number(a) + Number(b)), per, it.text);
      return;
    }
    case 'chart': return checkChartQuestion(it.q, it.answer, block.chart);
    case 'drawchart': return assert.equal(it.answer, block.chart.bars.map((b) => `${b.label} ${b.value}`).join(', '));
    default: assert.fail(`unknown block ${block.kind}`);
  }
}

// ---------- the tests ----------

describe('Bladverket sheets', () => {
  test('every answer agrees with a second calculation (all templates, grades and levels, 40 seeds each)', () => {
    let checked = 0;
    for (const sheet of sheets()) {
      for (const b of sheet.blocks) for (const it of b.items) { checkItem(b, it, sheet); checked++; }
      // the boxes beside the tasks: recall and exit questions are grid prompts or word problems
      for (const it of [...sheet.recall.items, ...sheet.exit]) {
        if (it.q.includes('□')) checkGrid(it.q, it.answer);
      }
    }
    assert.ok(checked > 20000, `checked ${checked} answers`);
  });

  test('the challenge, the exit slip and the misconception have answers that hold', () => {
    for (const sheet of sheets(SEEDS.slice(0, 10))) {
      const { challenge, misconception } = sheet;
      assert.ok(challenge.text && challenge.answer, sheet.template);
      let m;
      if ((m = /^Filmen börjar (.+?) och är (.+?) lång\./.exec(challenge.text))) assert.equal(clockWords(challenge.answer), (clockWords(m[1]) + durationOf(m[2])) % 720, challenge.text);
      if ((m = /^En kvadrat har omkretsen (\d+) cm\. Hur lång är en sida\?$/.exec(challenge.text))) assert.equal(length(challenge.answer), (Number(m[1]) / 4) * 10);
      if ((m = /^En rektangel har omkretsen (\d+) cm\. Ena sidan är (\d+) cm\. Hur lång är den andra\?$/.exec(challenge.text))) assert.equal(length(challenge.answer), (Number(m[1]) / 2 - Number(m[2])) * 10);
      if ((m = /^En mask är (\d+) cm lång\. En annan mask är (dubbelt|tre gånger) så lång\./.exec(challenge.text))) assert.equal(length(challenge.answer), Number(m[1]) * (m[2] === 'dubbelt' ? 3 : 4) * 10);
      if ((m = /^Du har bara femkronor och tvåkronor\. Hur kan du betala exakt (\d+) kr\?/.exec(challenge.text))) {
        for (const w of challenge.answer.split(' · ')) {
          const [, f, t] = /^(\d+) femkron[ao]r? och (\d+) tvåkron[ao]r?$/.exec(w);
          assert.equal(5 * Number(f) + 2 * Number(t), Number(m[1]), w);
        }
      }
      if ((m = /^Jag tänker på två tal\. Lägger jag ihop dem blir det (\d+)\. Skillnaden mellan dem är (\d+)\./.exec(challenge.text))) {
        const [, a, b] = /^(\d+) och (\d+)$/.exec(challenge.answer).map(Number);
        assert.deepEqual([a + b, a - b], [Number(m[1]), Number(m[2])]);
      }
      if ((m = /Delar jag det med (\d+) blir det (\d+) rest (\d+)\./.exec(challenge.text))) assert.equal(Number(challenge.answer), Number(m[1]) * Number(m[2]) + Number(m[3]));
      if ((m = /^Hitta så många sätt du kan: □ · □ = (\d+)$/.exec(challenge.text))) {
        for (const w of challenge.answer.split(', ')) { const [a, b] = w.split(' · ').map(Number); assert.equal(a * b, Number(m[1]), w); }
      }
      if ((m = /^Fortsätt mönstret: (.+), … Vilket är det 8:e talet\?$/.exec(challenge.text))) {
        const xs = m[1].split(', ').map(Number);
        while (xs.length < 8) xs.push(xs[xs.length - 1] + (xs[xs.length - 1] - xs[xs.length - 2]) + 1);
        assert.equal(Number(challenge.answer), xs[7], challenge.text);
      }
      // the misconception: two people, one of them right, and the key says which and why the other is wrong
      assert.equal(misconception.claims.length, 2, sheet.template);
      assert.ok(misconception.claims.some((c) => misconception.answer.startsWith(c.who)), misconception.answer);
      assert.match(misconception.wrong, /^Svarar eleven .+ har hen troligen /, sheet.template);
      assert.ok(sheet.talk.length > 20 && sheet.talk.includes('?'), `a question for the teacher: ${sheet.talk}`);
    }
  });

  test('the same seed gives the same sheet; other seeds give other sheets', () => {
    for (const t of SHEET_TEMPLATES) for (const level of LEVELS) {
      const req = { template: t.id, grade: t.grades[0], level, theme: 'rymd', seed: 'abc123' };
      assert.deepEqual(makeSheet(req), makeSheet({ ...req }));
      const others = new Set(SEEDS.slice(0, 8).map((seed) => JSON.stringify(makeSheet({ ...req, seed }).blocks)));
      assert.ok(others.size >= 6, `${t.id} level ${level}: ${others.size} different sheets of 8`);
    }
  });

  test('the three layouts of a template are all reachable from seeds', () => {
    for (const t of SHEET_TEMPLATES) {
      const seen = new Set(SEEDS.map((s) => variantOf(t.id, s)));
      assert.equal(seen.size, 3, t.id);
    }
  });

  test('no task twice on a sheet, and the written answers are all different', () => {
    for (const sheet of sheets(SEEDS.slice(0, 20))) {
      const items = sheet.blocks.flatMap((b) => b.items.map((it) => ({ b, it })));
      const shown = items.map(({ b, it }) => `${b.kind}:${JSON.stringify({ ...it, n: undefined, answer: undefined, note: undefined })}`);
      const dup = shown.find((s, i) => shown.indexOf(s) !== i);
      assert.equal(dup, undefined, `${sheet.template} ${sheet.grade}/${sheet.level}/${sheet.seed}: ${dup}`);
      const written = items.filter(({ it }) => it.codable !== false).map(({ it }) => it.answer);
      assert.equal(new Set(written).size, written.length, `${sheet.template}: ${written.join(' | ')}`);
      assert.deepEqual(items.map(({ it }) => it.n), items.map((_, i) => i + 1), 'numbered in order');
      // Öva comes before Pröva
      const stages = sheet.blocks.map((b) => b.stage);
      assert.equal(stages[0], 'ova');
      assert.deepEqual(stages, [...stages].sort((a, b) => (a === b ? 0 : a === 'ova' ? -1 : 1)));
      assert.ok(stages.includes('prova'), `${sheet.template}: a Pröva part`);
    }
  });

  test('every sheet has its two exit questions and two tasks to remember', () => {
    for (const sheet of sheets(SEEDS.slice(0, 20))) {
      const where = `${sheet.template} ${sheet.grade}/${sheet.level}/${sheet.seed}`;
      assert.equal(sheet.exit.length, 2, `exit slip of ${where}`);
      assert.equal(sheet.recall.items.length, 2, `"Minns du?" of ${where} (${sheet.recall.from})`);
      for (const it of [...sheet.exit, ...sheet.recall.items]) assert.ok(it.q && it.answer, where);
      // a sequence to remember is short: it has to fit a narrow box on one line
      for (const it of sheet.recall.items) if (/^[\d\s,□−]+$/.test(it.q)) assert.ok(it.q.split(', ').length <= 5, it.q);
    }
  });

  test('a calculation or a number sequence is one unit that the page never breaks', () => {
    const units = (text) => mathRuns(text).filter((r) => r.math).map((r) => r.text);
    assert.deepEqual(units('Hitta så många sätt du kan: □ · □ = 30'), ['□ · □ = 30']);
    assert.deepEqual(units('115, 120, □, 130, 135'), ['115, 120, □, 130, 135']);
    assert.deepEqual(units('Gör först en hel tia: 47 + 3 = 50'), ['47 + 3 = 50']);
    assert.deepEqual(units('33 / 4 = □ rest □'), ['33 / 4 = □ rest □']);
    assert.deepEqual(units('{1/4} av 12 = □'), ['{1/4} av 12 = □']);
    assert.deepEqual(units('Fortsätt mönstret: 3, 4, 6, 9, 13, … Vilket är det 8:e talet?'), ['3, 4, 6, 9, 13, …']);
    assert.deepEqual(units('Omkretsen är 12 cm, för 3 · 4 = 12.'), ['3 · 4 = 12.']);
    assert.deepEqual(units('Noah har 12 kulor. {1/4} av dem är blå. Hur många är det?'), []);
    assert.deepEqual(units('En penna är 12 cm och en annan 7 cm.'), []);
    // nothing is lost or reordered, whatever the text
    for (const sheet of sheets(SEEDS.slice(0, 5))) {
      const texts = [sheet.challenge.text, sheet.hint, ...sheet.howto.steps, ...sheet.exit.map((e) => e.q), ...sheet.recall.items.map((e) => e.q), ...sheet.misconception.claims.map((c) => c.says)];
      for (const t of texts) assert.equal(mathRuns(t).map((r) => r.text).join(' '), t.split(/ +/).join(' '));
      // the grid tasks are calculations from end to end, apart from a word between two of them
      for (const b of sheet.blocks.filter((x) => x.kind === 'grid')) for (const it of b.items) assert.ok(mathRuns(it.prompt).some((r) => r.math), it.prompt);
    }
  });

  test('a sheet shrinks one step at most, and a ruler never', () => {
    const css = readFileSync(join(root, 'src/components/bladverket/sheet.css'), 'utf8');
    const steps = [...css.matchAll(/\.st-(young|older)\[data-fit="(\d)"\][^{]*\{\s*zoom:\s*([\d.]+)/g)];
    assert.deepEqual(steps.map((m) => `${m[1]} ${m[2]}`), ['young 1', 'older 1'], 'one step for åk 1–3 and one for åk 4–6');
    assert.equal((css.match(/data-fit=/g) || []).length, 2, 'no other step');
    const size = (cls) => Number(new RegExp(`\\.st-sheet${cls} \\{[^}]*font-size: ([\\d.]+)pt`).exec(css)[1]);
    const zoom = (cls) => Number(steps.find((m) => m[0].includes(cls))[3]);
    assert.ok(16 * zoom('.st-young') >= 15 && size('.st-young') === 16, 'åk 1–3 never below 15 pt');
    assert.ok(12.5 * zoom('.st-older') >= 12 && size('') === 12.5, 'åk 4–6 never below 12 pt');
    for (const m of steps) assert.match(m[0], /:not\(\.st-block-rulers, \.st-block-draw\)/, 'rulers and centimetre squares keep their size');
    assert.doesNotMatch(readFileSync(join(root, 'src/components/bladverket/Sheet.tsx'), 'utf8'), /dataset\.fit = (?!'0'|'1')/);
  });

  test('the secret code can always be solved: the answers lead to the word', () => {
    let codes = 0;
    for (const sheet of sheets(SEEDS.slice(0, 20))) {
      const code = sheet.mystery;
      if (!code) continue;
      codes++;
      const byN = new Map(sheet.blocks.flatMap((b) => b.items).map((it) => [it.n, it]));
      const keyAnswers = code.key.map((k) => k.answer);
      assert.equal(new Set(keyAnswers).size, keyAnswers.length, 'each answer once in the table');
      assert.equal(code.numbers.length, [...code.word].length);
      const spelled = code.numbers.map((n) => {
        const it = byN.get(n);
        assert.ok(it && it.codable !== false, `task ${n} has a written answer`);
        const row = code.key.find((k) => k.answer === it.answer);
        assert.ok(row, `the answer to ${n} (${it.answer}) is in the table`);
        return row.letter;
      }).join('');
      assert.equal(spelled, code.word, `${sheet.template}/${sheet.seed}`);
      assert.ok(code.key.length > code.numbers.length, 'there are wrong answers in the table too');
      // the wrong answers are possible answers too: a time is on the clock face, a fraction a proper one
      for (const k of keyAnswers) {
        if (/^(klockan|halv|fem|tio|tjugo|kvart)\b/.test(k)) assert.ok(clockWords(k) >= 0, k);
        if (/^\d{1,2}:\d\d$/.test(k)) assert.ok(Number(k.split(':')[0]) <= 12, k);
        const f = /^\{(\d+)\/(\d+)\}$/.exec(k);
        if (f) assert.ok(Number(f[1]) < Number(f[2]) && Number(f[2]) <= 20, k);
      }
      assert.ok(THEMES.find((t) => t.id === sheet.theme).words.includes(code.word), 'the word belongs to the theme');
    }
    assert.ok(codes > 1500, `${codes} sheets had a code`);
  });

  test('the levels differ: pictures first, then support, then abstract and applied', () => {
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    // how hard a sheet is, measured on what is on it
    const numbers = (s) => s.blocks.flatMap((b) => b.items).flatMap((it) => JSON.stringify(it).match(/\d+/g) || []).map(Number);
    const measure = {
      'plus-minus': (s) => Math.max(...numbers(s)),
      gangertabellen: (s) => Math.max(...s.blocks.flatMap((b) => b.items).map((it) => num(it.answer)).filter((x) => !Number.isNaN(x))),
      division: (s) => Math.max(...numbers(s)),
      klockan: (s) => avg(s.blocks.flatMap((b) => b.items).filter((it) => it.h != null).map((it) => (it.m % 30 === 0 ? 0 : it.m % 15 === 0 ? 1 : 2))),
      pengar: (s) => Math.max(...numbers(s)),
      brak: (s) => avg(s.blocks.flatMap((b) => b.items).flatMap((it) => JSON.stringify(it).match(/\/(\d+)\}/g) || ['/0']).map((x) => Number(x.slice(1, -1)) || Number(x.slice(1)))),
      decimaltal: (s) => avg(s.blocks.flatMap((b) => b.items).flatMap((it) => JSON.stringify(it).match(/\d+,(\d+)/g) || []).map((x) => x.split(',')[1].length)),
      procent: (s) => {
        // pictures to read at the start, then numbers that are not round, then no pictures to start from
        const read = s.blocks.filter((b) => b.kind === 'hundreds').flatMap((b) => b.items).filter((it) => it.mode === 'read');
        return read.length ? avg(read.map((it) => (it.shaded % 10 ? 1 : 0) + (it.shaded % 5 ? 1 : 0))) : 3;
      },
      mata: (s) => avg(s.blocks.filter((b) => b.kind === 'rulers').flatMap((b) => b.items).map((it) => (it.start ? 2 : 0) + (it.mm % 10 ? 1 : 0))),
      omkrets: (s) => avg(s.blocks.filter((b) => b.kind === 'shapes').flatMap((b) => b.items).map((it) => it.sides.filter((x) => x == null).length + (it.shape === 'lshape' ? 2 : 0))),
      monster: (s) => avg(s.blocks.filter((b) => b.kind === 'sequences').flatMap((b) => b.items).map((it) => it.seq.filter((x) => x == null).length + (typeof it.seq[0] === 'string' ? new Set(it.seq).size - 2 : 0))),
      diagram: (s) => s.blocks.find((b) => b.kind === 'chart').chart.max / s.blocks.find((b) => b.kind === 'chart').chart.step + s.blocks.find((b) => b.kind === 'chart').chart.step,
    };
    for (const t of SHEET_TEMPLATES) {
      const score = (level) => avg(t.grades.flatMap((grade) => SEEDS.map((seed) => measure[t.id](makeSheet({ template: t.id, grade, level, theme: 'enkel', seed })))));
      const [a, b, c] = LEVELS.map(score);
      assert.ok(a <= b && b <= c && a < c, `${t.id}: ${a.toFixed(2)} ≤ ${b.toFixed(2)} ≤ ${c.toFixed(2)}`);
      // the goal in the pupil's words changes with the level or the grade, and is always "Jag kan …"
      for (const level of LEVELS) assert.match(makeSheet({ template: t.id, grade: t.grades[0], level, theme: 'enkel', seed: 'g' }).goal, /^Jag kan .+\.$/);
    }
    // level 1 leans on pictures: plus and minus, times and division draw their tasks
    for (const id of ['plus-minus', 'gangertabellen', 'division']) {
      const pics = (level) => SEEDS.slice(0, 10).filter((seed) => makeSheet({ template: id, grade: 2, level, theme: 'enkel', seed }).blocks.some((b) => b.items.some((it) => it.pic))).length;
      assert.ok(pics(1) >= 8, `${id}: level 1 has pictures`);
      assert.equal(pics(3), 0, `${id}: level 3 has none`);
    }
  });

  test('each sheet names the curriculum point it trains, with an id and a version – from data', () => {
    const lgr = loadCurriculum();
    const all = new Map(lgr.all ? lgr.all().map((p) => [p.id, p]) : []);
    const text = (id) => all.get(id)?.text ?? lgr.point?.(id)?.text;
    assert.equal(typeof CURRICULUM.version, 'string');
    assert.ok(CURRICULUM.version && CURRICULUM.name);
    for (const [id, p] of Object.entries(CURRICULUM.points)) {
      assert.equal(p, text(id), `${id} is the text of the curriculum`);
      assert.match(id, /^MA\.\d-\d\.\d+\.\d+$/);
    }
    for (const t of SHEET_TEMPLATES) for (const grade of t.grades) {
      const sheet = makeSheet({ template: t.id, grade, level: 1, theme: 'enkel', seed: 'c' });
      assert.ok(sheet.lgr.length >= 1, t.id);
      for (const p of sheet.lgr) {
        assert.ok(p.id.startsWith(`MA.${stageOf(grade)}.`), `${t.id} åk ${grade}: ${p.id} is for the stage`);
        assert.equal(p.version, CURRICULUM.version);
        assert.equal(p.curriculum, CURRICULUM.name);
        assert.equal(p.text, text(p.id));
        assert.deepEqual(curriculumPoint(p.id), p);
      }
    }
    // the curriculum's name is shown from the data, never written into the sheet's code
    for (const dir of ['src/components/bladverket', 'src/pages']) {
      for (const f of readdirSync(join(root, dir)).filter((f) => /^(Bladverket|Booklet|Sheet|pieces|shared|settings|ThemeArt)/.test(f))) {
        assert.doesNotMatch(readFileSync(join(root, dir, f), 'utf8'), /Lgr\s?22/i, `${dir}/${f}`);
      }
    }
  });
});

// ---------- booklets ----------

const BOOKLET_SEEDS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
/** Every booklet the tests look at: each area and grade × each length × some seeds (themes taking turns). */
function* booklets(seeds = BOOKLET_SEEDS) {
  let k = 0;
  for (const b of BOOKLETS) for (const length of LENGTHS) for (const seed of seeds) {
    yield makeBooklet({ area: b.area, grade: b.grade, length, theme: THEMES[k++ % THEMES.length].id, seed });
  }
}
const sheetsOf = (bk) => [...bk.sheets, bk.repetition, bk.challenge];

/**
 * What a pupil in "Vem har rätt?" says, worked out again: true, false, or null for a claim in words that this
 * test cannot read. `ask` is the question above the two (a clock's time that both answer).
 */
function claimHolds(text, ask) {
  let m;
  if ((m = /^(.*□.*?)\. I rutan ska det stå (.+)\.$/.exec(text))) { try { checkGrid(m[1], m[2]); return true; } catch { return false; } }
  if ((m = /^(\{\d+\/\d+\}) av (\d+) är (\d+)\.$/.exec(text))) return near(calc(`${m[1]} av ${m[2]}`), num(m[3]));
  if ((m = /^(\d+)\s% av (\d+) är (\d+)[.,]/.exec(text))) return near((num(m[1]) / 100) * num(m[2]), num(m[3]));
  if ((m = /^(\d+) kr med (\d+)\s% rabatt blir (\d+) kr\.$/.exec(text))) return near(num(m[1]) * (1 - num(m[2]) / 100), num(m[3]));
  if ((m = /^(\d+) av (\d+) elever är (\d+)\s%\.$/.exec(text))) return near((num(m[1]) / num(m[2])) * 100, num(m[3]));
  if ((m = /^(Halv \d+) skrivs (\d+:\d\d)\.$/.exec(text))) return clockWords(m[1]) === digital(m[2]);
  if ((m = /^Klockan är (.+)\. Vad är den en halvtimme senare\?$/.exec(ask))) return clockWords(text.replace(/\.$/, '')) === (clockWords(m[1]) + 30) % 720;
  if ((m = /^(\{\d+\/\d+\}) och (\{\d+\/\d+\}) är lika stora\.$/.exec(text))) return near(calc(m[1]), calc(m[2]));
  if ((m = /^(\{\d+\/\d+\}) är större än (\{\d+\/\d+\})[,.]/.exec(text))) return calc(m[1]) > calc(m[2]) + 1e-9;
  if ((m = /^(\{\d+\/\d+\}) är färgat: (\d+) (?:av (\d+) delar|färgade och (\d+) vita)\.$/.exec(text))) return m[3] ? near(calc(m[1]), num(m[2]) / num(m[3])) : near(calc(m[1]), num(m[2]) / (num(m[2]) + num(m[4])));
  if ((m = /^([^=□]+) = ([^=□]+)$/.exec(text))) {
    try { const pct = (x) => (/\s%$/.test(x) ? num(x.replace(/\s%$/, '')) / 100 : calc(x)); return near(pct(m[1]), pct(m[2])); } catch { return null; }
  }
  return null;
}

describe('Bladverket booklets', () => {
  test('the six areas are there, each for two grades or more, in three lengths', () => {
    const areas = bookletAreas();
    for (const [area, grades] of [['plus-minus', [1, 2]], ['gangertabellen', [2, 3]], ['klockan', [1, 2, 3]], ['brak', [3, 4]], ['decimaltal', [4, 5]], ['procent', [5, 6]]]) {
      assert.deepEqual(areas.find((a) => a.area === area)?.grades, grades, area);
    }
    assert.deepEqual(LENGTHS, [4, 6, 8]);
    // what the server says there is (the prerendered page, the sitemap) is what the planner has
    assert.deepEqual(HAFTEN_AREAS, areas.map(({ area, grades }) => ({ area, grades })));
  });

  test('every answer in every booklet agrees with the second calculation: the sheets and the diagnosis', () => {
    let checked = 0;
    for (const bk of booklets()) {
      for (const { sheet } of sheetsOf(bk)) {
        for (const b of sheet.blocks) for (const it of b.items) { checkItem(b, it, sheet); checked++; }
        for (const it of [...sheet.recall.items, ...sheet.exit]) {
          let m;
          if (it.q.includes('□')) { checkGrid(it.q, it.answer); checked++; }
          else if ((m = /^En timme (efter|före) (.+)\?$/.exec(it.q))) { assert.equal(clockWords(it.answer), (clockWords(m[2]) + (m[1] === 'efter' ? 60 : 660)) % 720, it.q); checked++; }
        }
      }
      for (const g of bk.diagnosis.groups) for (const it of g.block.items) { checkItem(g.block, it, g.source); checked++; }
    }
    assert.ok(checked > 20000, `checked ${checked} answers`);
  });

  test('the diagnosis covers every goal, in the order of the sheets, and says where to go next', () => {
    for (const bk of booklets()) {
      const id = `${bk.area} åk ${bk.grade}, ${bk.length} blad, ${bk.seed}`;
      const { groups, total, pass } = bk.diagnosis;
      assert.deepEqual(groups.map((g) => g.goal), bk.goals.map((g) => g.text), id);
      assert.deepEqual(groups.map((g) => g.sheetNo), bk.sheets.map((s) => s.no), id);
      for (const g of groups) {
        assert.ok(g.block.items.length >= 1, `${id}: a task for "${g.goal}"`);
        // the tasks are of the kind the goal's sheet practised
        const own = bk.sheets[g.sheetNo - 1];
        assert.ok(own.sheet.blocks.some((b) => b.kind === g.block.kind), `${id}: ${g.block.kind} is on sheet ${g.sheetNo}`);
      }
      // numbered 1…n through the page; one page holds them
      assert.deepEqual(groups.flatMap((g) => g.block.items.map((it) => it.n)), Array.from({ length: total }, (_, i) => i + 1), id);
      assert.ok(total >= bk.length && total <= 24, `${id}: ${total} tasks`);
      assert.ok(pass > total / 2 && pass < total, `${id}: ${pass} of ${total} leads on`);
      assert.deepEqual([bk.repetition.no, bk.challenge.no], [bk.length + 1, bk.length + 2], id);
    }
  });

  test('a booklet is the same for the same seed, and another for another seed', () => {
    for (const b of BOOKLETS) for (const length of LENGTHS) {
      const req = { area: b.area, grade: b.grade, length, theme: 'hav', seed: 'abc123' };
      assert.deepEqual(makeBooklet(req), makeBooklet({ ...req }));
      const tasks = (bk) => JSON.stringify([sheetsOf(bk).map((s) => s.sheet.blocks), bk.diagnosis.groups.map((g) => g.block)]);
      assert.notEqual(tasks(makeBooklet(req)), tasks(makeBooklet({ ...req, seed: 'abc124' })), `${b.area} åk ${b.grade}`);
      // the plan itself – which steps, in which order – is the data's, whatever the seed
      assert.deepEqual(makeBooklet({ ...req, seed: 'x' }).goals, makeBooklet(req).goals);
    }
  });

  test('no task twice in a booklet: not on two sheets, not on a sheet and in the diagnosis', () => {
    for (const bk of booklets()) {
      const seen = new Map();
      const add = (block, it, where) => {
        const key = taskKey(block, it);
        assert.ok(!seen.has(key), `${bk.area} åk ${bk.grade}, ${bk.length} blad, ${bk.seed}: ${key} is on ${seen.get(key)} and on ${where}`);
        seen.set(key, where);
      };
      for (const s of sheetsOf(bk)) for (const b of s.sheet.blocks) for (const it of b.items) add(b, it, `blad ${s.no}`);
      for (const g of bk.diagnosis.groups) for (const it of g.block.items) add(g.block, it, 'the diagnosis');
      // a secret word the pupil has already found would give the next code away
      const words = sheetsOf(bk).map((s) => s.sheet.mystery?.word).filter(Boolean);
      assert.equal(new Set(words).size, words.length, `${bk.area} åk ${bk.grade}, ${bk.length} blad, ${bk.seed}: ${words.join(' ')}`);
    }
  });

  test('the progression is deliberate: an introduction, steps of the area, and "Minns du?" looks back', () => {
    for (const bk of booklets(BOOKLET_SEEDS.slice(0, 2))) {
      const id = `${bk.area} åk ${bk.grade}, ${bk.length} blad`;
      assert.equal(bk.sheets.length, bk.length, id);
      assert.equal(bk.sheets[0].role, 'intro');
      assert.equal(bk.pages, bk.length + 5, 'cover, sheets, diagnosis, repetition, challenge, summary');
      assert.equal(teacherPages(bk), bk.length === 8 ? 4 : 3, id);
      assert.equal(new Set(bk.goals.map((g) => g.text)).size, bk.length, `${id}: every sheet has a goal of its own`);
      // the level never falls by more than one step on the way, and the booklet ends at least as high as it starts
      const levels = bk.sheets.map((s) => s.sheet.level);
      levels.forEach((lv, i) => assert.ok(i === 0 || lv >= levels[i - 1] - 1 || bk.sheets[i].sheet.template !== bk.sheets[i - 1].sheet.template, `${id}: levels ${levels.join(' ')}`)); // (a step into the next area starts at its first level)
      assert.ok(levels[levels.length - 1] >= levels[0], `${id}: levels ${levels.join(' ')}`);
      assert.ok(bk.repetition.sheet.level <= Math.max(...levels) && bk.challenge.sheet.level >= levels[0], id);
      bk.sheets.forEach((s, i) => {
        assert.match(s.sheet.goal, /^Jag (kan|vet) /, id);
        assert.equal(s.sheet.goal, s.step.goal);
        // the first sheet remembers what the area builds on; every later one an earlier sheet of the booklet
        const back = /^Från blad (\d+)$/.exec(s.sheet.recall.from);
        if (i === 0) assert.ok(!back && s.sheet.recall.from, `${id}: ${s.sheet.recall.from}`);
        else assert.ok(back && Number(back[1]) < s.no && Number(back[1]) >= Math.max(1, s.no - 3), `${id} sheet ${s.no}: ${s.sheet.recall.from}`);
        assert.equal(s.sheet.recall.items.length, 2, id);
        assert.equal(s.sheet.exit.length, 2, id);
        // "Utmaningen": the template's problem on every third sheet, between them a task of the pupil's own
        assert.equal(!!s.sheet.challenge.open, i % 3 !== 0, `${id} sheet ${s.no}`);
        assert.ok(s.sheet.challenge.text && s.sheet.challenge.answer);
      });
      for (const s of [bk.repetition, bk.challenge]) assert.match(s.sheet.recall.from, /^Från blad \d+$/, id);
      // the teacher's page: the curriculum from data, and what to watch for
      assert.ok(bk.lgr.length >= 1 && bk.watch.length >= 3, id);
      for (const p of bk.lgr) { assert.deepEqual(curriculumPoint(p.id), p); assert.equal(p.version, CURRICULUM.version); }
      assert.equal(bk.curriculum, CURRICULUM.name);
    }
  });

  test('"Vem har rätt?" in a booklet: the right pupil is right, the other one wrong – worked out again', () => {
    let read = 0, kinds = 0, sheetsSeen = 0;
    for (const bk of booklets()) {
      const texts = new Set();
      for (const { sheet } of sheetsOf(bk)) {
        const { misconception: mc } = sheet;
        assert.equal(mc.claims.length, 2);
        assert.match(mc.wrong, /^Svarar eleven .+ har hen troligen /, sheet.template);
        const right = mc.claims.find((c) => mc.answer.startsWith(c.who));
        assert.ok(right, mc.answer);
        const wrong = mc.claims.find((c) => c !== right);
        const r = claimHolds(right.says, mc.ask), w = claimHolds(wrong.says, mc.ask);
        if (r !== null) { assert.equal(r, true, `${sheet.template}: "${right.says}" is the right one`); read++; }
        if (w !== null) { assert.equal(w, false, `${sheet.template}: "${wrong.says}" is the mistake`); read++; }
        assert.ok(sheet.talk.length > 20 && sheet.talk.includes('?'), sheet.talk);
        texts.add(mc.wrong.replace(/[\d{}/,]+/g, '#'));
        sheetsSeen++;
      }
      // a booklet meets several mistakes of its area, not the same one on every sheet
      assert.ok(texts.size >= 2, `${bk.area} åk ${bk.grade}, ${bk.length} blad: ${texts.size} different mistakes`);
      kinds += texts.size;
    }
    assert.ok(read > sheetsSeen, `${read} claims worked out again on ${sheetsSeen} sheets`);
    assert.ok(kinds / (BOOKLETS.length * LENGTHS.length * BOOKLET_SEEDS.length) >= 3, 'three different mistakes in a booklet on average');
  });

  test('a sheet outside a booklet is what it was: a focus changes nothing unless it is given', () => {
    for (const t of SHEET_TEMPLATES) {
      const req = { template: t.id, grade: t.grades[0], level: 2, theme: 'enkel', seed: 'same' };
      assert.deepEqual(makeSheet({ ...req, focus: undefined, recall: null, avoid: undefined }), makeSheet(req));
    }
    // unknown values fall back instead of failing: the nearest grade with a booklet, six sheets
    assert.equal(makeBooklet({ area: 'brak', grade: 6, length: 5, theme: 'finns-inte', seed: '' }).grade, 4);
    assert.equal(makeBooklet({ area: 'brak', grade: 6, length: 5, theme: 'finns-inte', seed: '' }).length, 6);
    assert.equal(makeBooklet({ area: 'omkrets', grade: 4, length: 6, theme: 'enkel', seed: 'a' }), null);
  });
});

describe('Bladverket search line', () => {
  const cases = [
    ['åk 3 matte procent nivå 1', { grade: 3, template: 'procent', level: 1 }],
    ['åk 3 gånger nivå 2', { grade: 3, template: 'gangertabellen', level: 2 }],
    ['Åk 2 klockan i färg', { grade: 2, template: 'klockan', color: true }],
    ['åk 5 procent rymden', { grade: 5, template: 'procent', theme: 'rymd' }],
    ['årskurs 1 plus och minus', { grade: 1, template: 'plus-minus' }],
    ['åk 4 bråk svår', { grade: 4, template: 'brak', level: 3 }],
    ['trean multiplikation svartvit', { grade: 3, template: 'gangertabellen', color: false }],
    ['division ★★', { template: 'division', level: 2 }],
    ['åk 6 omkrets fotboll', { grade: 6, template: 'omkrets', theme: 'fotboll' }],
    ['mäta längd linjal', { template: 'mata' }],
    ['stapeldiagram godisbutiken', { template: 'diagram', theme: 'godis' }],
    ['decimaltal 2 stjärnor', { template: 'decimaltal', level: 2 }],
    // a booklet: the word, or a length in sheets or weeks
    ['häfte bråk åk 4', { booklet: true, template: 'brak', grade: 4, length: null }],
    ['Bråk åk 4, tre veckor', { booklet: true, template: 'brak', grade: 4, length: 6 }],
    ['häfte klockan åk 2 8 blad i färg', { booklet: true, template: 'klockan', grade: 2, length: 8, color: true }],
    ['arbetsområde procent åk 6 fyra veckor', { booklet: true, template: 'procent', grade: 6, length: 8 }],
    ['åk 3 gånger nivå 2', { booklet: false, length: null }],
  ];
  for (const [text, want] of cases) {
    test(text, () => {
      const q = parseQuery(text);
      for (const [k, v] of Object.entries(want)) assert.equal(q[k], v, `${text}: ${k}`);
    });
  }
  test('words it does not know are kept to say so', () => {
    const q = parseQuery('åk 3 dinosaurier');
    assert.equal(q.grade, 3);
    assert.equal(q.template, null);
    assert.deepEqual(q.unknown, ['dinosaurier']);
    assert.deepEqual(parseQuery(''), { grade: null, level: null, template: null, theme: null, color: null, booklet: false, length: null, unknown: [] });
  });
});

describe('Bladverket pages', () => {
  let s;
  before(async () => { s = await startServer(); });
  after(async () => { await s.stop(); });
  const get = (path) => fetch(s.base + path, { redirect: 'manual' });

  test('/bladverket is prerendered and lists every template', async () => {
    const res = await get('/bladverket');
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<title>Bladverket/);
    assert.match(html, /<link rel="canonical" href="https:\/\/skolappar\.test\/bladverket"/);
    for (const t of SHEET_TEMPLATES) assert.match(html, new RegExp(`href="/bladverket/${t.id}"`));
  });

  test('a template page shows its central content; an unknown one is 404', async () => {
    const res = await get('/bladverket/procent');
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Procent/);
    const point = curriculumPoint(SHEET_TEMPLATES.find((t) => t.id === 'procent').lgr['4-6'][0]);
    assert.ok(html.includes(point.text.slice(0, 40).replace(/&/g, '&amp;')), 'the curriculum text');
    assert.equal((await get('/bladverket/finns-inte')).status, 404);
  });

  test('/stenciler, the working name, moves to /bladverket', async () => {
    const res = await get('/stenciler');
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), '/bladverket');
    const sub = await get('/stenciler/klockan');
    assert.equal(sub.status, 301);
    assert.equal(sub.headers.get('location'), '/bladverket/klockan');
  });

  test('/bladverket/haften is a page of its own: prerendered, its own canonical, linked from /bladverket', async () => {
    const res = await get('/bladverket/haften');
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<title>[^<]*Häften/);
    assert.match(html, /<link rel="canonical" href="https:\/\/skolappar\.test\/bladverket\/haften"/);
    for (const b of BOOKLETS) assert.ok(html.includes(`omrade=${b.area}&amp;ak=${b.grade}`) || html.includes(`omrade=${b.area}&ak=${b.grade}`), `${b.area} åk ${b.grade}`);
    assert.match(await (await get('/bladverket')).text(), /href="\/bladverket\/haften"/);
    // a booklet's address with its settings is the same page (the settings are read in the browser)
    assert.equal((await get('/bladverket/haften?omrade=brak&ak=4&blad=6&s=abc')).status, 200);
    assert.match(await (await get('/sitemap-pages.xml')).text(), /<loc>https:\/\/skolappar\.test\/bladverket\/haften<\/loc>/);
    assert.match(await (await get('/llms.txt')).text(), /bladverket\/haften/);
  });

  test('the sitemap and llms.txt know Bladverket', async () => {
    const map = await (await get('/sitemap-pages.xml')).text();
    assert.match(map, /<loc>https:\/\/skolappar\.test\/bladverket<\/loc>/);
    for (const t of SHEET_TEMPLATES) assert.match(map, new RegExp(`<loc>https://skolappar\\.test/bladverket/${t.id}</loc>`));
    assert.match(await (await get('/llms.txt')).text(), /bladverket/);
  });
});
