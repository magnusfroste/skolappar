// Stigen's file format, read: the front matter and blocks of a sheet, the tasks of an `uppgifter` block and
// the arithmetic behind `kontroll`. One module for the checker (scripts/stigen-check.mjs) and the site
// (server/stigen.mjs), so what the checker accepts is what the site shows. The format itself is described
// in server/content/stigen/README.md – this file reads it, it does not decide it.

/**
 * Front matter and body of a sheet file: { meta, blocks, prose, parts, unclosed }.
 * `blocks` and `prose` are what the checker counts; `parts` is the same body in the order it was written
 * ({ kind: 'prose', text } and { kind: 'block', name, title, lines }), which is what a page needs.
 */
export function parseSheet(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n?/g, '\n'));
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    // only what can be JSON is tried as JSON (a thrown error per plain title costs more than all the rest of a sheet)
    if (/^[[{"\d-]|^(true|false|null)$/.test(v)) { try { v = JSON.parse(v); } catch { /* plain text */ } }
    meta[kv[1]] = v;
  }
  const blocks = []; const prose = []; const parts = [];
  let open = null; let run = null;
  for (const line of m[2].split('\n')) {
    const start = /^:::([a-z]+)(?:\s+(.*))?$/.exec(line);
    if (!open && start) { open = { name: start[1], title: (start[2] || '').trim(), lines: [] }; run = null; continue; }
    if (open && line.trim() === ':::') { blocks.push(open); parts.push({ kind: 'block', ...open }); open = null; continue; }
    if (open) { open.lines.push(line); continue; }
    prose.push(line);
    if (!run) { run = { kind: 'prose', lines: [] }; parts.push(run); }
    run.lines.push(line);
  }
  if (open) parts.push({ kind: 'block', ...open });
  const ordered = parts.map((p) => (p.kind === 'prose' ? { kind: 'prose', text: p.lines.join('\n').trim() } : p)).filter((p) => p.kind !== 'prose' || p.text);
  return { meta, blocks, prose: prose.join('\n'), parts: ordered, unclosed: open ? open.name : null };
}

/** The tasks of an `uppgifter` block: [{ n, text, svar, kontroll, val, rader }]. */
export function parseTasks(lines) {
  const tasks = [];
  for (const line of lines) {
    const head = /^\s*(\d+)\.\s+(.*)$/.exec(line);
    const prop = /^\s+(svar|kontroll|val|rader):\s*(.*)$/.exec(line);
    if (head && !/^\s{3,}/.test(line)) tasks.push({ n: Number(head[1]), text: head[2] });
    else if (prop && tasks.length) tasks.at(-1)[prop[1]] = prop[2].trim();
    else if (tasks.length && line.trim()) tasks.at(-1).text += ` ${line.trim()}`;
  }
  return tasks;
}

/** The value of an arithmetic expression (digits, + - * / ^ ( ), sqrt), or NaN. */
export function evaluate(expr) {
  const e = String(expr).replace(/,/g, '.').replace(/·|×/g, '*').replace(/÷|:/g, '/').replace(/−|–/g, '-').replace(/\^/g, '**').replace(/sqrt/g, 'Math.sqrt');
  if (!/^[\d\s+\-*/().]*(?:Math\.sqrt[\d\s+\-*/().]*)*$/.test(e) || !e.trim()) return NaN;
  try { return Number(Function(`"use strict"; return (${e});`)()); } catch { return NaN; }
}

/** The number an answer states: "12 cm" → 12, "3/4" → 0.75, "2,5" → 2.5, "1 1/2" → 1.5; NaN when it has none. */
export function answerValue(svar) {
  const s = String(svar).replace(/−|–/g, '-').replace(/\s+/g, ' ').trim();
  const mixed = /^(-?\d+) (\d+)\/(\d+)\b/.exec(s);
  if (mixed) return Number(mixed[1]) + Math.sign(Number(mixed[1]) || 1) * Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(-?\d+)\/(\d+)\b/.exec(s);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const num = /^(-?\d[\d ]*(?:[.,]\d+)?)/.exec(s);
  return num ? Number(num[1].replace(/ /g, '').replace(',', '.')) : NaN;
}

/** `key: value` lines of a block (vemharratt, laboration, generator); a line without a key continues the one before. */
export function parseFields(lines) {
  const fields = [];
  for (const line of lines) {
    const kv = /^\s*([a-zåäö_]+):\s*(.*)$/.exec(line);
    if (kv) fields.push({ key: kv[1], value: kv[2].trim() });
    else if (fields.length && line.trim()) fields.at(-1).value += ` ${line.trim()}`;
  }
  return fields;
}

// The names the README gives Bladverket's templates, and the template each one is (server/content/bladverket.mjs).
export const GENERATOR_TEMPLATES = {
  plusminus: 'plus-minus', ganger: 'gangertabellen', division: 'division', klockan: 'klockan', pengar: 'pengar', brak: 'brak',
  decimaltal: 'decimaltal', procent: 'procent', mata: 'mata', omkrets: 'omkrets', monster: 'monster', stapeldiagram: 'diagram',
};
