// A sheet's `:::figur` holds an inline <svg> written by an author (a person or an agent). Before it is put
// into a page it is read and written out again from an allowlist: only SVG drawing elements and their
// drawing attributes survive. Nothing that runs (script, event handlers, animation), nothing that loads
// (image, foreignObject, style sheets, any address but a #reference inside the same figure) and nothing
// that is not SVG. The output is built from the parsed pieces, never copied, so what is not understood
// is not passed on. Ids are given a prefix so two figures on one page cannot point at each other's parts.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
  }
  return ENTITIES[e.toLowerCase()] ?? m;
});

// Elements that draw, group or define something to draw with. Everything else is dropped with its content.
const ELEMENTS = ['svg', 'g', 'defs', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan',
  'marker', 'pattern', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop', 'symbol', 'use', 'title', 'desc'];
const ELEMENT = new Map(ELEMENTS.map((e) => [e.toLowerCase(), e]));

// Attributes that place, shape or paint. No address-bearing attribute except href on <use> (checked below).
const ATTRIBUTES = [
  'id', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'd', 'points', 'dx', 'dy', 'rotate',
  'transform', 'viewBox', 'preserveAspectRatio', 'pathLength', 'textLength', 'lengthAdjust',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-miterlimit', 'stroke-opacity', 'opacity', 'clip-rule', 'clip-path', 'mask', 'paint-order',
  'vector-effect', 'visibility', 'display', 'color',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'alignment-baseline',
  'baseline-shift', 'letter-spacing', 'word-spacing', 'text-decoration',
  'marker-start', 'marker-mid', 'marker-end', 'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient',
  'patternUnits', 'patternContentUnits', 'patternTransform', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'fx', 'fy',
  'offset', 'stop-color', 'stop-opacity', 'clipPathUnits', 'maskUnits', 'maskContentUnits',
];
const ATTRIBUTE = new Map(ATTRIBUTES.map((a) => [a.toLowerCase(), a]));
// What a style="" may set: the painting properties above (never a shorthand that could carry an address).
const STYLE = new Set(ATTRIBUTES.filter((a) => a.includes('-') || ['fill', 'stroke', 'opacity', 'visibility', 'display', 'color', 'mask'].includes(a)));

const REFERENCE = /^url\(\s*(['"]?)#([A-Za-z_][\w:.-]*)\1\s*\)(\s+[#\w.%(), -]+)?$/;
// a value that is not a reference into the figure must not look like an address or a CSS function that loads
const UNSAFE = /url\s*\(|expression\s*\(|@import|javascript:|vbscript:|data:|https?:|ftp:|file:|\/\/|\\|\/\*|<|>/i;

/** A painting value, or null when it must be dropped. `ref` renames an id. */
function value(v, ref) {
  const s = decode(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (s.length > 100_000) return null;
  const m = REFERENCE.exec(s);
  if (m) return `url(#${ref(m[2])})${m[3] || ''}`;
  return UNSAFE.test(s) ? null : s;
}

/** Split markup into tags, text and the things that are neither (comments, CDATA, declarations). */
function* tokens(src) {
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { yield { type: 'text', text: src.slice(i) }; return; }
    if (lt > i) yield { type: 'text', text: src.slice(i, lt) };
    if (!/[A-Za-z/!?]/.test(src[lt + 1] || '')) { yield { type: 'text', text: '&lt;' }; i = lt + 1; continue; }   // "3 < 4" in a text
    if (src.startsWith('<!--', lt)) { const end = src.indexOf('-->', lt + 4); i = end < 0 ? src.length : end + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const end = src.indexOf(']]>', lt + 9); yield { type: 'text', text: esc(src.slice(lt + 9, end < 0 ? src.length : end)) }; i = end < 0 ? src.length : end + 3; continue; }
    if (src[lt + 1] === '!' || src[lt + 1] === '?') { const end = src.indexOf('>', lt); i = end < 0 ? src.length : end + 1; continue; }
    // a tag: its end is the first > outside a quoted attribute value
    let j = lt + 1; let quote = '';
    while (j < src.length && (quote || src[j] !== '>')) {
      if (quote) { if (src[j] === quote) quote = ''; } else if (src[j] === '"' || src[j] === "'") quote = src[j];
      j += 1;
    }
    const inner = src.slice(lt + 1, j);
    i = j + 1;
    const close = /^\/\s*([A-Za-z][\w:.-]*)\s*$/.exec(inner);
    if (close) { yield { type: 'close', name: close[1] }; continue; }
    const open = /^([A-Za-z][\w:.-]*)([\s\S]*)$/.exec(inner);
    if (!open) { yield { type: 'text', text: esc(`<${inner}>`) }; continue; }   // "a < b" in a text: kept as text
    const attrs = [];
    const re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let rest = open[2]; const self = /\/\s*$/.test(rest);
    if (self) rest = rest.replace(/\/\s*$/, '');
    for (let a = re.exec(rest); a; a = re.exec(rest)) attrs.push([a[1], a[2] ?? a[3] ?? a[4] ?? '']);
    yield { type: 'open', name: open[1], attrs, self };
  }
}

/**
 * The figure as safe markup: { svg, removed, viewBox } – or { svg: '', error } when there is no <svg> to show.
 * `removed` names what was taken out (for the coverage page and the tests). `prefix` goes before every id.
 */
export function sanitizeSvg(source, { prefix = 'fig', label = '' } = {}) {
  const src = String(source || '');
  if (src.length > 400_000) return { svg: '', removed: [], error: 'the figure is too large' };
  const removed = new Set();
  const ref = (id) => `${prefix}-${id.replace(/[^\w.-]/g, '_')}`;
  const out = [];
  const stack = [];           // canonical names of the open elements we kept
  let skip = 0;               // depth inside an element we dropped
  let skipName = '';
  let nodes = 0;
  let viewBox = '';
  let done = false;

  for (const t of tokens(src)) {
    if (done) break;
    if (t.type === 'text') {
      if (!skip && stack.length && ['text', 'tspan', 'title', 'desc'].includes(stack.at(-1))) out.push(esc(decode(t.text)));
      continue;
    }
    const name = ELEMENT.get(t.name.toLowerCase());
    if (t.type === 'close') {
      if (skip) { if (t.name.toLowerCase() === skipName && --skip === 0) skipName = ''; continue; }
      if (!name || !stack.includes(name)) continue;
      while (stack.length) { const top = stack.pop(); out.push(`</${top}>`); if (top === name) break; }
      if (!stack.length) done = true;
      continue;
    }
    if (skip) { if (!t.self && t.name.toLowerCase() === skipName) skip += 1; continue; }
    if (!stack.length && name !== 'svg') { if (!t.self) { skip = 1; skipName = t.name.toLowerCase(); } continue; }  // before the root
    if (!name || (name === 'svg' && stack.length)) {
      removed.add(`<${t.name.toLowerCase()}>`);
      if (!t.self) { skip = 1; skipName = t.name.toLowerCase(); }
      continue;
    }
    if (++nodes > 6000) return { svg: '', removed: [...removed], error: 'the figure has too many parts' };
    const attrs = [];
    const seen = new Set();
    for (const [rawName, rawValue] of t.attrs) {
      const low = rawName.toLowerCase();
      if (low === 'xmlns' || low.startsWith('xmlns:')) continue;                       // written by us
      if (low === 'href' || low === 'xlink:href') {
        const target = /^#([A-Za-z_][\w:.-]*)$/.exec(decode(rawValue).trim());
        if (name === 'use' && target && !seen.has('href')) { seen.add('href'); attrs.push(['href', `#${ref(target[1])}`]); }
        else removed.add(`${low} (${name})`);
        continue;
      }
      if (low === 'style') {
        const kept = [];
        for (const decl of decode(rawValue).split(';')) {
          const at = decl.indexOf(':');
          if (at < 0) continue;
          const prop = decl.slice(0, at).trim().toLowerCase();
          const v = STYLE.has(prop) ? value(decl.slice(at + 1), ref) : null;
          if (v === null || !v) removed.add(`style: ${prop}`); else kept.push(`${prop}: ${v}`);
        }
        if (kept.length) attrs.push(['style', kept.join('; ')]);
        continue;
      }
      const attr = ATTRIBUTE.get(low);
      if (!attr || seen.has(attr)) { if (!attr) removed.add(low.startsWith('on') ? `${low} (event)` : low); continue; }
      seen.add(attr);
      if (attr === 'id') { const id = decode(rawValue).trim(); if (/^[A-Za-z_][\w:.-]*$/.test(id)) attrs.push(['id', ref(id)]); continue; }
      const v = value(rawValue, ref);
      if (v === null) { removed.add(`${attr} (value)`); continue; }
      // path data that is not path data ("undefined") would only make the browser complain: the part draws nothing
      if (attr === 'd' && !/^\s*[Mm][\d\s,.eE+\-MmLlHhVvCcSsQqTtAaZz]*$/.test(v)) { removed.add('d (not path data)'); continue; }
      if (attr === 'points' && !/^[\d\s,.eE+-]*$/.test(v)) { removed.add('points (not numbers)'); continue; }
      attrs.push([attr, v]);
    }
    if (name === 'svg') {
      // the root: our own namespace and role; the page's CSS decides its size on the paper
      let box = attrs.find(([a]) => a === 'viewBox')?.[1] || '';
      const num = (a) => parseFloat(attrs.find(([x]) => x === a)?.[1] || '');
      if (!/^\s*-?[\d.]+[\s,]+-?[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+\s*$/.test(box)) box = num('width') > 0 && num('height') > 0 ? `0 0 ${num('width')} ${num('height')}` : '';
      if (!box) return { svg: '', removed: [...removed], error: 'the figure has no viewBox' };
      viewBox = box.trim().split(/[\s,]+/).join(' ');
      const keep = attrs.filter(([a]) => !['viewBox', 'width', 'height', 'x', 'y', 'id'].includes(a));
      out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${esc(viewBox)}" role="img"${label ? ` aria-label="${esc(label)}"` : ''}${keep.map(([a, v]) => ` ${a}="${esc(v)}"`).join('')}>`);
    } else {
      out.push(`<${name}${attrs.map(([a, v]) => ` ${a}="${esc(v)}"`).join('')}>`);
    }
    if (t.self) { out.push(`</${name}>`); if (name === 'svg') done = true; } else stack.push(name);
  }
  while (stack.length) out.push(`</${stack.pop()}>`);
  if (!viewBox) return { svg: '', removed: [...removed], error: 'no <svg> found' };
  return { svg: out.join(''), removed: [...removed], viewBox };
}
