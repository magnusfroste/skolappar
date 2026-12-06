// One sheet of Stigen as pieces of a page. The file's body (prose and :::blocks, in the order written) becomes
// a list of parts for the pupil's page and a list for the answer page. A part is a piece of HTML that must
// stay together on a page ({ kind: 'html', block, html }) or a place where Bladverket's generator draws tasks
// in the browser ({ kind: 'generator', … }). The page in the browser lays the parts out on A4 pages; nothing
// here knows about millimetres left on a page.
//
// What goes where is the format's rule (README): every `svar`, `visar` and `larare` is on the answer page only.
// The class names starting with st- are Bladverket's (src/components/bladverket/sheet.css); sg- are Stigen's.
import { escapeHtml as esc } from './http.mjs';
import { markdownToHtml } from './markdown.mjs';
import { parseTasks, parseFields, GENERATOR_TEMPLATES } from './stigen-format.mjs';
import { sanitizeSvg } from './stigen-svg.mjs';

export const KNOWN_BLOCKS = ['fakta', 'exempel', 'begrepp', 'figur', 'uppgifter', 'vemharratt', 'diskutera', 'laboration', 'generator', 'larare', 'nasta'];

/** Run `fn` over the text between the tags of a piece of HTML. */
const mapText = (html, fn) => html.split(/(<[^>]+>)/).map((x, i) => (i % 2 ? x : fn(x))).join('');
// 3/4 as a stacked fraction (maths sheets): digits/digits that are not part of a longer number or a date
const stack = (text) => text.replace(/(^|[^\d/,.\wåäöÅÄÖ])(\d{1,3})\/(\d{1,3})(?![\d/]|[,.]\d)/g, '$1<span class="st-frac"><span>$2</span><span>$3</span></span>');
// ___ a word to write in; __ (two) the letters missing in a word ("__ärna"), a shorter blank
const BLANK = /_{2,}/;
const blanks = (text) => text.replace(/_{3,}/g, '<span class="sg-blank"></span>').replace(/_{2}/g, '<span class="sg-blank sg-blank-short"></span>')
  .replace(/\u0001/g, '<span class="sg-blank"></span>').replace(/\u0002/g, '<span class="sg-blank sg-blank-short"></span>');

/** Text on one line: **bold**, *italic*, ___ a blank to write in; fractions stacked when `math`. */
export function inline(text, { math = false } = {}) {
  let s = esc(String(text ?? '').trim());
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return mapText(s, (t) => { const b = blanks(t); return math ? stack(b) : b; });
}

/**
 * A line of a sheet is a line: the authors never wrap a paragraph by hand, so a single line break inside a paragraph
 * or a quote is a turn of a dialogue, a line of a poem, a step of an example – kept (marked here, a <br> after the
 * converter, which would join the lines). Lists, tables and headings are left to the converter.
 */
function keepLines(md) {
  const lines = md.split('\n');
  const kind = (l) => (!l.trim() || /^(#{1,6}\s|```|\s*([-*+]|\d+[.)])\s|\s*\|)/.test(l) ? null
    : /^>\s?/.test(l) ? (/^>\s?(\s*$|#{1,6}\s|\s*([-*+]|\d+[.)])\s|\s*\|)/.test(l) ? null : 'quote') : /^\s{2,}/.test(l) ? null : 'para');
  // nothing inside a fenced code block is touched: its lines are kept by the block itself
  let fence = false;
  const inCode = lines.map((l) => { const f = /^\s*```/.test(l); const was = fence; if (f) fence = !fence; return was || f; });
  return lines.map((l, i) => (!inCode[i] && !inCode[i + 1] && kind(l) && kind(l) === kind(lines[i + 1] ?? '') ? `${l.replace(/\s+$/, '')}\u0003` : l)).join('\n');
}

/** Markdown of a sheet (prose, a fact box, an example): the site's converter, plus tick boxes, blanks and fractions. */
function markdown(md, { math = false } = {}) {
  // blanks first, or the converter takes "__a b __" for bold
  const src = keepLines(String(md || '').replace(/^(\s*[-*+]\s+)\[ \]\s*/gm, '$1☐ ').replace(/_{3,}/g, '\u0001').replace(/_{2}/g, '\u0002'));
  // a quote of the sheet's own is marked as such: a bare <blockquote> on the site holds the curriculum's words
  const html = markdownToHtml(src, { headingOffset: 0 }).replace(/<blockquote>/g, '<blockquote class="sg-quote">').replace(/\u0003 ?/g, '<br>')
    // a table of many columns is set smaller (counted on its head row)
    .replace(/<table><thead><tr>(.*?)<\/tr>/g, (m, row) => { const n = (row.match(/<th>/g) || []).length; return n > 7 ? `<div class="${n > 12 ? 'sg-table-wide sg-table-xwide' : 'sg-table-wide'}">${m}` : m; })
    .replace(/(<div class="sg-table-wide[^"]*"><table>[\s\S]*?<\/table>)/g, '$1</div>');
  return mapText(html, (t) => { const b = blanks(t).replace(/☐ ?/g, '<span class="sg-check"></span>'); return math ? stack(b) : b; });
}

const tag = (text, soft = false) => `<span class="st-stage-tag${soft ? ' st-tag-soft' : ''}">${esc(text)}</span>`;
// lines to write on: `n` of them, and a few spare ones that only show when the page has room left for the part
const SPARE_LINES = 4;
// a task this short (characters of its text; fewer in the large type of the youngest) can stand beside another one
const PAIR_MAX = 36;
const PAIR_MAX_YOUNG = 28;
const PAIR_MAX_OPTIONS = 26;
const lines = (n) => `<div class="sg-lines" data-n="${n}" style="--n:${n}"><div class="sg-lines-in">${'<span></span>'.repeat(n + SPARE_LINES)}</div></div>`;
const answerLine = (w = 34) => `<div class="st-word-answer">Svar: <span class="st-answer"><span class="st-line" style="width:${w}mm"></span></span></div>`;
const example = (svar) => { const m = /^\(exempel\)\s*/i.exec(svar); return m ? `<em>Till exempel:</em> ${svar.slice(m[0].length)}` : svar; };

/** Where the pupil answers a task: choices, lines, a frame to draw in, a short line – or nothing when the text has blanks. */
function answerArea(t, { young }) {
  if (t.val) {
    const options = t.val.split('|').map((o) => o.trim()).filter(Boolean);
    return `<ul class="sg-val">${options.map((o) => `<li><span class="sg-ring"></span><span>${inline(o)}</span></li>`).join('')}</ul>`;
  }
  if (BLANK.test(t.text)) return '';
  const draws = /\b(rita|måla|skissa|teckna|färglägg|draw)\b/i.test(t.text);
  if (t.rader !== undefined) {
    const n = Math.max(0, Math.min(12, Number.parseInt(t.rader, 10) || 0));
    if (n === 0) return draws ? '<div class="sg-draw"></div>' : '';
    return (draws ? '<div class="sg-draw sg-draw-small"></div>' : '') + lines(n);
  }
  if (draws) return '<div class="sg-draw"></div>';
  const svar = String(t.svar || '').replace(/^\(exempel\)\s*/i, '');
  if (t.kontroll !== undefined || svar.length <= 18) return answerLine(young ? 44 : 38);
  return lines(svar.length <= 70 ? 1 : 2);
}

/**
 * Lines of a task written as a list under it ("   - Vad du behöver."): the format's reader folds them into the
 * task's text; on paper they stay a list. { [n]: { text, items } } for the tasks that have such lines.
 */
function taskBullets(lines) {
  const out = {};
  let cur = null;
  for (const line of lines) {
    const head = /^\s*(\d+)\.\s+(.*)$/.exec(line);
    if (head && !/^\s{3,}/.test(line)) { cur = { n: Number(head[1]), text: head[2], items: [], done: false }; out[cur.n] = cur; continue; }
    if (!cur) continue;
    if (/^\s+(svar|kontroll|val|rader):/.test(line)) { cur.done = true; continue; }
    const item = /^\s+[-*•]\s+(.*)$/.exec(line);
    if (item && !cur.done) cur.items.push(item[1].trim());
    else if (line.trim() && !cur.done) { if (cur.items.length) cur.items[cur.items.length - 1] += ` ${line.trim()}`; else cur.text += ` ${line.trim()}`; }
  }
  for (const n of Object.keys(out)) if (!out[n].items.length) delete out[n];
  return out;
}

/**
 * A task's parts named in its text – "Skriv sj eller sk: a) __u b) __ina c) __ö" – as { head, items, pairs }, when
 * the letters run a), b), c) … from a (or A), B) …); otherwise null. A list numbered 1), 2) … after the last part
 * ("Para ihop: a) … d) … 1) … 4) …") is the other column of a matching task: `pairs`.
 */
function subParts(text) {
  const marks = [...String(text).matchAll(/(^|\s)\(?([a-hA-H])\)\s/g)];
  const run = [];
  const lower = (c) => c === c.toLowerCase();
  for (const m of marks) if (m[2].toLowerCase().charCodeAt(0) - 97 === run.length && (!run.length || lower(m[2]) === lower(run[0][2]))) run.push(m);
  if (run.length < 2) return null;
  const at = (m) => m.index + m[1].length;
  const items = run.map((m, i) => text.slice(at(m) + m[0].length - m[1].length, i + 1 < run.length ? at(run[i + 1]) : undefined).trim());
  let pairs = null;
  const last = items.at(-1);
  const nums = [...last.matchAll(/(^|\s)([1-9])\)\s/g)];
  const numRun = [];
  for (const m of nums) if (Number(m[2]) === numRun.length + 1) numRun.push(m);
  if (numRun.length >= 2) {
    const nAt = (m) => m.index + m[1].length;
    const lead = last.slice(0, nAt(numRun[0])).trim();
    pairs = { head: '', items: numRun.map((m, i) => last.slice(nAt(m) + m[0].length - m[1].length, i + 1 < numRun.length ? nAt(numRun[i + 1]) : undefined).trim().replace(/[,;]$/, '')) };
    // "d) religionsfrihet. Fysik: 1) …": what stands between the last part and the numbers heads the second column
    const split = /^(.*?[.:!?])\s+(.+)$/.exec(lead);
    items[items.length - 1] = (split ? split[1] : lead).replace(/[,;]$/, '');
    if (split) pairs.head = split[2];
  }
  return { head: text.slice(0, at(run[0])).trim(), items: items.map((x) => x.replace(/[,;]$/, '')), upper: run[0][2] !== run[0][2].toLowerCase(), pairs };
}

/** The text of a task; its parts a), b) … side by side when they are short, one under the other when they are sentences. */
function taskText(text, { math, write = false }) {
  const sub = subParts(text);
  if (!sub) return `<p>${inline(text, { math })}</p>`;
  const name = (i) => (sub.upper ? String.fromCharCode(65 + i) : String.fromCharCode(97 + i));
  const longest = Math.max(...sub.items.map((x) => x.replace(/_+/g, '___').length));
  const long = longest > 34 || (!write && sub.items.join(' ').length > 90 && longest > 22);
  // short parts stand in columns as wide as the longest needs (about 2 mm a letter, more with a line to write on)
  const col = Math.min(85, Math.round(longest * 2.1 + 8 + (write ? 16 : 0)));
  const cls = long ? ' sg-subs-lines' : (write || sub.items.length >= 4 ? ' sg-subs-grid' : '');
  const list = (items, names, extra, lines) => `<ul class="sg-subs${extra}"${extra.includes('grid') ? ` style="--sg-col:${col}mm"` : ''}>${items.map((x, i) => `<li><b>${names(i)})</b> <span>${inline(x, { math })}</span>${lines && !BLANK.test(x) ? '<span class="sg-sub-line"></span>' : ''}</li>`).join('')}</ul>`;
  if (sub.pairs) {
    // matching: a short line after each lettered part for the number that belongs to it
    return `${sub.head ? `<p>${inline(sub.head, { math })}</p>` : ''}<div class="sg-match"><div>${list(sub.items, name, ' sg-subs-lines', write)}</div><div>${sub.pairs.head ? `<p class="sg-match-head">${inline(sub.pairs.head, { math })}</p>` : ''}${list(sub.pairs.items, (i) => String(i + 1), ' sg-subs-lines', false)}</div></div>`;
  }
  return `${sub.head ? `<p>${inline(sub.head, { math })}</p>` : ''}${list(sub.items, name, cls, write)}`;
}

/** `key: value` fields as an object of lists (a key may come back). */
const fieldMap = (rows) => rows.reduce((o, f) => { (o[f.key] ||= []).push(f.value); return o; }, {});
const sentenceCase = (s) => s.charAt(0).toLocaleUpperCase('sv') + s.slice(1);
const LAB_NAMES = { material: 'Du behöver', gor: 'Gör så här', skriv: 'Protokoll', sakerhet: 'Tänk på säkerheten', hypotes: 'Vad tror du?', fraga: 'Frågan', tid: 'Tid', plats: 'Plats', resultat: 'Resultat', slutsats: 'Slutsats' };
// "1. a 2. b 3. c" -> [a, b, c]; a text without numbers stays one step
const steps = (text) => { const parts = String(text).split(/(?:^|\s)\d{1,2}[.)]\s+/).map((x) => x.trim()).filter(Boolean); return parts.length ? parts : [String(text).trim()]; };
// "a, b (c, d), e" -> [a, b (c, d), e]
const commaList = (text) => String(text).split(/,(?![^(]*\))/).map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
const questions = (text) => String(text).match(/[^?]+\?|[^?]+$/g)?.map((x) => x.trim()).filter(Boolean) || [];

/**
 * A parsed sheet (parseSheet's `parts`) as { parts, facit, figures, unknown, removed, generators, tasks }.
 * ctx: { id, subject (code), young, sheetTitle(id) -> { title, type, written } | null }.
 */
export function renderSheet(sheet, ctx) {
  const math = ctx.subject === 'MA';
  const young = Boolean(ctx.young);
  const parts = []; const facit = [];
  const figures = []; const unknown = []; const removed = []; const generators = [];
  let taskCount = 0; let fig = 0;
  const push = (block, html, extra = {}) => parts.push({ kind: 'html', block, html, ...extra });
  const key = (block, html, extra = {}) => facit.push({ kind: 'html', block, html, ...extra });

  // a drawing: the figure's number is taken by the caller (a :::figur) or here (a picture written outside one)
  const draw = (source, title, own = false) => {
    if (own) fig += 1;
    const caption = title ? `<figcaption>${inline(title)}</figcaption>` : '';
    const safe = sanitizeSvg(source, { prefix: `${ctx.id}-f${fig}`, label: title });
    for (const r of safe.removed) removed.push({ figure: fig, what: r });
    if (!safe.svg) {
      figures.push({ n: fig, caption: title, error: safe.error, ...(own ? { outside: true } : {}) });
      return { html: `<figure class="sg-figur sg-rita"><div class="sg-rita-box"><p class="sg-screen"><b>Bilden kan inte visas</b> (${esc(safe.error || 'okänt fel')}).</p></div>${caption}</figure>`, extra: {} };
    }
    figures.push({ n: fig, caption: title, ...(own ? { outside: true } : {}) });
    const [, , w, h] = safe.viewBox.split(' ').map(Number);
    // drawn at the size it was written for – a viewBox unit is a CSS pixel (a fifth more for the youngest) – but
    // never taller than about a quarter of the page
    const width = Math.round(Math.min(w * (young ? 1.2 : 1), (FIGURE_MAX_HEIGHT * w) / h));
    return { html: `<figure class="sg-figur"><div class="sg-svg" style="width:min(100%, ${width}px); aspect-ratio:${w} / ${h}">${safe.svg}</div>${caption}</figure>`, extra: { figure: { width, ratio: Math.round((w / h) * 100) / 100 } } };
  };
  // a picture written outside :::figur (in the text or in a task) is drawn all the same, never shown as markup
  const SVG = /<svg\b[\s\S]*?<\/svg>/gi;

  for (const part of sheet.parts) {
    if (part.kind === 'prose') {
      if (SVG.test(part.text)) {
        SVG.lastIndex = 0;
        let at = 0;
        for (const m of part.text.matchAll(SVG)) {
          for (const c of part.text.slice(at, m.index).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)) push('prose', `<div class="sg-prose">${markdown(c, { math })}</div>`);
          const drawn = draw(m[0], '', true);
          push('figur', drawn.html, drawn.extra);
          at = m.index + m[0].length;
        }
        for (const c of part.text.slice(at).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)) push('prose', `<div class="sg-prose">${markdown(c, { math })}</div>`);
        continue;
      }
      // one part per paragraph, list or table; a heading stays with what follows it
      const chunks = part.text.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean);
      for (let i = 0; i < chunks.length; i++) {
        let chunk = chunks[i];
        while (/^#{1,6}\s/.test(chunk.split('\n').at(-1)) && i + 1 < chunks.length) chunk += `\n\n${chunks[++i]}`;
        push('prose', `<div class="sg-prose">${markdown(chunk, { math })}</div>`);
      }
      continue;
    }
    const body = part.lines.join('\n').trim();
    const title = part.title;
    switch (part.name) {
      case 'fakta':
        push('fakta', `<aside class="sg-box sg-fakta"><h3>${inline(title || 'Fakta')}</h3><div class="sg-md">${markdown(body, { math })}</div></aside>`);
        break;
      case 'exempel':
        push('exempel', `<section class="st-howto sg-exempel"><h2>${inline(title || 'Exempel')}</h2><div class="sg-md">${markdown(body, { math })}</div></section>`);
        break;
      case 'begrepp': {
        const rows = part.lines.map((l) => /^\s*([^:]+):\s*(.+)$/.exec(l)).filter(Boolean);
        push('begrepp', `<section class="sg-begrepp"><h3>${tag(title || 'Begrepp', true)}</h3><dl>${rows.map((r) => `<div><dt>${inline(r[1])}</dt><dd>${inline(r[2], { math })}</dd></div>`).join('')}</dl></section>`);
        break;
      }
      case 'figur': {
        fig += 1;
        const caption = title ? `<figcaption>${inline(title)}</figcaption>` : '';
        const rita = /^rita:\s*([\s\S]+)$/.exec(body);
        if (rita) {
          figures.push({ n: fig, caption: title, rita: rita[1].replace(/\s+/g, ' ').trim() });
          push('figur', `<figure class="sg-figur sg-rita"><div class="sg-rita-box"><p class="sg-screen"><b>Bilden är inte ritad än.</b> Den ska visa: ${esc(rita[1].replace(/\s+/g, ' ').trim())}</p></div>${caption}</figure>`);
          break;
        }
        const drawn = draw(body, title);
        push('figur', drawn.html, drawn.extra);
        break;
      }
      case 'uppgifter': {
        const tasks = parseTasks(part.lines);
        const bullets = taskBullets(part.lines);
        const head = `<h3 class="sg-tasks-head">${tag(title || 'Uppgifter')}</h3>`;
        // two short tasks share a row, the way a workbook sets them: half the paper for twice the tasks
        const made = tasks.map((t) => {
          const pics = [];
          const own = String(bullets[t.n]?.text ?? t.text).replace(SVG, (svg) => { pics.push(draw(svg, '', true).html); return ' '; }).replace(/\s{2,}/g, ' ').trim();   // the task's text without its list or its pictures
          const sub = Boolean(subParts(own));
          let area = answerArea(t, { young });
          // parts with one short answer each: a line after every part instead of one "Svar:" for them all
          const keyParts = subParts(String(t.svar || ''));
          const each = sub && !t.rader && (area.startsWith('<div class="st-word-answer"') || (keyParts && keyParts.items.every((x) => x.length <= 18)));
          if (each) area = '';
          const short = !sub && !bullets[t.n] && area.startsWith('<div class="st-word-answer"');
          const options = t.val ? t.val.replace(/\s*\|\s*/g, ' ') : '';
          const half = !sub && !bullets[t.n] && String(t.text).length <= (young ? PAIR_MAX_YOUNG : PAIR_MAX) && (short || (Boolean(t.val) && options.length <= PAIR_MAX_OPTIONS));
          const row = (inPair) => `<div class="sg-task${short ? ' sg-task-short' : ''}"><span class="st-num">${t.n}</span><div class="sg-task-body">${taskText(own, { math, write: each })}${pics.join('')}${bullets[t.n] ? `<ul class="sg-task-list">${bullets[t.n].items.map((x) => `<li>${inline(x, { math })}</li>`).join('')}</ul>` : ''}${inPair && short ? '<span class="sg-fill"></span>' : area}</div></div>`;
          return { area, half, row };
        });
        for (let i = 0; i < made.length; i++) {
          const m = made[i];
          const first = i === 0;
          if (m.half && made[i + 1]?.half) {
            taskCount += 2;
            push('uppgifter', `${first ? head : ''}<div class="sg-pair">${m.row(true)}${made[i + 1].row(true)}</div>`, { follow: !first });
            i += 1;
            continue;
          }
          taskCount += 1;
          push('uppgifter', `${first ? head : ''}${m.row(false)}`, { grow: /sg-lines|sg-draw/.test(m.area), follow: !first });
        }
        key('uppgifter', `<section class="sg-key"><h3>${tag(title || 'Uppgifter')}</h3><ol class="sg-key-list">${tasks.map((t) => `<li><span class="st-num">${t.n}</span><span>${t.svar ? example(inline(t.svar, { math })) : '<em>svar saknas</em>'}</span></li>`).join('')}</ol></section>`);
        break;
      }
      case 'vemharratt': {
        taskCount += 1;
        const f = parseFields(part.lines);
        const claims = f.filter((x) => /^[a-d]$/.test(x.key)).map((x) => { const m = /^([^:]{1,24}):\s*(.+)$/.exec(x.value); return { key: x.key, who: m ? m[1].trim() : x.key.toUpperCase(), says: m ? m[2] : x.value }; });
        const got = fieldMap(f);
        push('vemharratt', `<section class="st-who sg-who"><h3>${tag('Vem har rätt?')}<span class="st-who-ask">${inline(title || 'Förklara hur du tänker.')}</span></h3>` +
          `<div class="st-who-body">${claims.map((c) => `<div class="st-claim"><span class="st-claim-who">${esc(c.who)}</span><p class="st-claim-says">${inline(c.says, { math })}</p></div>`).join('')}</div>` +
          `<div class="st-explain"><span>Jag tycker att</span><span class="st-line" style="width:26mm"></span><span>har rätt, för att</span><span class="st-line st-grow"></span></div>${lines(1)}</section>`, { grow: true });
        const right = claims.find((c) => c.key === String(got.svar?.[0] || '').trim().toLowerCase());
        key('vemharratt', `<section class="sg-key sg-key-who"><h3>${tag('Vem har rätt?')}</h3><div class="st-key-row"><span class="st-key-label">Svar</span><span><b>${right ? esc(right.who) : inline(got.svar?.[0] || '–')}</b>${right ? `: ${inline(right.says, { math })}` : ''}</span></div>` +
          (got.visar?.length ? `<p class="st-typical"><b>Det visar felet.</b> ${inline(got.visar.join(' '), { math })}</p>` : '') + '</section>');
        break;
      }
      case 'diskutera': {
        const items = part.lines.map((l) => l.replace(/^\s*[-*+]\s+/, '').trim()).filter(Boolean);
        push('diskutera', `<section class="sg-box sg-diskutera"><h3>${tag('Diskutera', true)}${title ? `<span>${inline(title)}</span>` : ''}</h3><ul>${items.map((x) => `<li>${inline(x, { math })}</li>`).join('')}</ul></section>`);
        break;
      }
      case 'laboration': {
        const f = parseFields(part.lines);
        const got = fieldMap(f);
        const other = f.filter((x) => !['material', 'gor', 'skriv'].includes(x.key));
        push('laboration', `<section class="sg-lab"><h3>${tag('Laboration')}<span>${inline(title)}</span></h3>` +
          other.map((x) => `<p class="sg-lab-note"><b>${esc(LAB_NAMES[x.key] || sentenceCase(x.key))}:</b> ${inline(x.value, { math })}</p>`).join('') +
          `<div class="sg-lab-grid">${got.material ? `<div class="sg-lab-material"><h4>${LAB_NAMES.material}</h4><ul>${commaList(got.material.join(', ')).map((x) => `<li><span class="sg-check"></span><span>${inline(x)}</span></li>`).join('')}</ul></div>` : ''}` +
          `${got.gor ? `<div class="sg-lab-steps"><h4>${LAB_NAMES.gor}</h4><ol>${steps(got.gor.join(' ')).map((x) => `<li>${inline(x, { math })}</li>`).join('')}</ol></div>` : ''}</div></section>`);
        const asks = questions((got.skriv || []).join(' '));
        if (asks.length) {
          push('laboration', `<section class="sg-protocol"><h4>${LAB_NAMES.skriv}</h4>${asks.map((q) => `<div class="sg-protocol-row"><p>${inline(q, { math })}</p>${lines(asks.length > 3 ? 1 : 2)}</div>`).join('')}</section>`, { grow: true });
        }
        break;
      }
      case 'generator': {
        taskCount += 1;
        const got = fieldMap(parseFields(part.lines));
        const mall = String(got.mall?.[0] || '').trim();
        const g = { kind: 'generator', block: 'generator', n: generators.length + 1, mall, template: GENERATOR_TEMPLATES[mall] || null,
          niva: Math.max(1, Math.min(3, Number.parseInt(got.niva?.[0], 10) || 1)), ak: Number.parseInt(got.ak?.[0], 10) || null, title, grow: true };
        generators.push(g);
        parts.push(g);
        facit.push({ ...g, grow: false });
        break;
      }
      case 'larare':
        key('larare', `<section class="st-facit-block st-teacher sg-key-teacher"><h3>${inline(title || 'Till läraren')}</h3><div class="sg-md">${markdown(body, { math })}</div></section>`);
        break;
      case 'nasta': {
        const rows = part.lines.map((l) => /^\s*(.+?):\s*([A-ZÅÄÖ]{2,4}-[F\d]-\d{2}-\d{2})\s*$/.exec(l) || (l.trim() ? [l, l.trim(), ''] : null)).filter(Boolean);
        const row = (r, link) => {
          const to = r[2] ? ctx.sheetTitle?.(r[2]) : null;
          const label = r[2] ? `${esc(r[2])}${to ? ` · ${esc(to.title)}` : ''}` : '';
          return `<li><span class="sg-check"></span><b>${inline(r[1])}</b>${r[2] ? `<span class="sg-arrow" aria-hidden="true">→</span>${link && to?.written ? `<a href="/stigen/blad/${esc(r[2])}">${label}</a>` : `<span>${label}</span>`}` : ''}</li>`;
        };
        push('nasta', `<section class="sg-box sg-nasta"><h3>${tag(title || 'Vad gör jag sen?', true)}</h3><ul>${rows.map((r) => row(r, true)).join('')}</ul></section>`);
        key('nasta', `<section class="sg-key sg-nasta"><h3>${tag('Nästa blad', true)}</h3><ul>${rows.map((r) => row(r, false)).join('')}</ul></section>`);
        break;
      }
      default:
        // a block the format does not know: shown as written, so nothing a writer wrote disappears
        unknown.push(part.name);
        push(part.name, `<section class="sg-box"><h3>${inline(title || part.name)}</h3><div class="sg-md">${markdown(body, { math })}</div></section>`);
    }
  }
  return { parts: keepWithTasks(beside(parts)), facit, figures, unknown, removed, generators, tasks: taskCount };
}

const FIGURE_MAX_HEIGHT = 280;   // px: 74 mm
const BESIDE_MAX_WIDTH = 420;    // px: a figure this narrow (and not a wide strip) leaves room for text next to it
const BESIDE_MAX_RATIO = 1.8;

/**
 * A narrow figure shares its lines with the text it belongs to, as in a book: the fact box and the word list
 * that follow it, or else the paragraphs just before it. The figure stands to the right. One part, so it
 * stays on one page.
 */
function beside(parts) {
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!(p.kind === 'html' && p.block === 'figur' && p.figure && p.figure.width <= BESIDE_MAX_WIDTH && p.figure.ratio <= BESIDE_MAX_RATIO)) { out.push(p); continue; }
    let text = [];
    let j = i + 1;
    while (j < parts.length && text.length < 3 && parts[j].kind === 'html' && ['fakta', 'begrepp'].includes(parts[j].block)) text.push(parts[j++]);
    if (text.length) i = j - 1;
    else {
      // the paragraphs before it (not a task, not a box, and not more than two)
      while (out.length && text.length < 2 && out.at(-1).kind === 'html' && out.at(-1).block === 'prose' && !out.at(-1).figure) text.unshift(out.pop());
    }
    if (!text.length) { out.push(p); continue; }
    out.push({ kind: 'html', block: 'figur', figure: p.figure, with: text.map((t) => t.block),
      html: `<div class="sg-beside" style="grid-template-columns:minmax(0, 1fr) min(46%, ${p.figure.width}px)"><div class="sg-beside-text">${text.map((t) => t.html).join('')}</div>${p.html}</div>` });
  }
  return out;
}

/**
 * A table or a figure right before tasks is what the tasks ask about ("Titta på tabellen", "bild A"): it is kept on
 * the page of the first of them (`keep`: the page may not break after it).
 */
function keepWithTasks(parts) {
  return parts.map((p, i) => {
    const next = parts[i + 1];
    const asked = next && (next.block === 'uppgifter' || next.kind === 'generator');
    const shown = p.kind === 'html' && (p.block === 'figur' || (p.block === 'prose' && /<table|<blockquote/.test(p.html)) || (p.block === 'prose' && /:<\/p><\/div>$/.test(p.html)));
    return asked && shown ? { ...p, keep: true } : p;
  });
}

/** The pupil's text of a sheet without markup (for search engines and descriptions). */
export const partsText = (parts) => parts.filter((p) => p.kind === 'html').map((p) => p.html.replace(/<p class="sg-screen">.*?<\/p>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, ' ')
  .replace(/<[^>]+>/g, ' ')).join(' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
