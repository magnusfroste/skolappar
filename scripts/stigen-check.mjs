// Checks Stigen (server/content/stigen/): the plans and the sheets. See its README.md.
//   node scripts/stigen-check.mjs            everything
//   node scripts/stigen-check.mjs MA SV      some subjects
//   --summary                                only the coverage table
// Exit code 1 when there are errors. Used by the tests too (import { checkStigen }).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'content');
const TYPES = ['teori', 'las', 'ovning', 'skriv', 'laboration', 'diagnos', 'repetition', 'utmaning', 'sammanfattning', 'projekt'];
const STATUSES = ['planerad', 'utkast', 'granskad', 'utprovad'];
const BLOCKS = ['fakta', 'exempel', 'begrepp', 'figur', 'uppgifter', 'vemharratt', 'diskutera', 'laboration', 'generator', 'larare', 'nasta'];
const TEMPLATES = ['plusminus', 'ganger', 'division', 'klockan', 'pengar', 'brak', 'decimaltal', 'procent', 'mata', 'omkrets', 'monster', 'stapeldiagram'];
const GRADES = ['F', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const stageOf = (ak) => (ak === 'F' ? null : Number(ak) <= 3 ? '1-3' : Number(ak) <= 6 ? '4-6' : '7-9');
const wordLimit = (ak) => (ak === 'F' || ak === '1' ? 90 : Number(ak) <= 3 ? 140 : Number(ak) <= 6 ? 280 : 420);

/** The curriculum's point ids per subject and stage: { MA: { '1-3': Set(ids) } }. HKK has 1-6 and 7-9. */
function curriculumPoints() {
  const data = JSON.parse(readFileSync(join(ROOT, 'lgr22.json'), 'utf8'));
  const out = {};
  for (const s of data.subjects) {
    out[s.code] = {};
    for (const st of s.stages) {
      const ids = new Set();
      st.areas.forEach((a, ai) => a.points.forEach((_, pi) => ids.add(`${s.code}.${st.stage}.${ai + 1}.${pi + 1}`)));
      out[s.code][st.stage] = ids;
    }
  }
  return out;
}

/** Front matter and body of a sheet file. */
export function parseSheet(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n?/g, '\n'));
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    try { v = JSON.parse(v); } catch { /* plain text */ }
    meta[kv[1]] = v;
  }
  const blocks = []; const prose = [];
  let open = null;
  for (const line of m[2].split('\n')) {
    const start = /^:::([a-z]+)(?:\s+(.*))?$/.exec(line);
    if (!open && start) { open = { name: start[1], title: (start[2] || '').trim(), lines: [] }; continue; }
    if (open && line.trim() === ':::') { blocks.push(open); open = null; continue; }
    (open ? open.lines : prose).push(line);
  }
  return { meta, blocks, prose: prose.join('\n'), unclosed: open ? open.name : null };
}

/** The tasks of an `uppgifter` block: [{ text, svar, kontroll, val, rader }]. */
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

const words = (text) => (text.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/[#*_>|`-]/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length;

export function checkStigen(only = []) {
  const errors = []; const warnings = [];
  const dir = join(ROOT, 'stigen');
  const subjects = JSON.parse(readFileSync(join(dir, 'amnen.json'), 'utf8')).amnen;
  const points = curriculumPoints();
  const coverage = [];
  const seen = new Set();
  for (const subj of subjects) {
    if (only.length && !only.includes(subj.kod)) continue;
    // a subject's plan is plan/<KOD>.json, or several parts plan/<KOD>.<part>.json (e.g. MA.F-3.json, MA.4-6.json)
    const planFiles = readdirSync(join(dir, 'plan')).filter((f) => f === `${subj.kod}.json` || (f.startsWith(`${subj.kod}.`) && f.endsWith('.json'))).sort();
    if (!planFiles.length) { warnings.push(`${subj.kod}: no plan yet`); continue; }
    const plan = { amne: subj.kod, ide: '', arskurser: [] };
    let broken = false;
    for (const f of planFiles) {
      try {
        const part = JSON.parse(readFileSync(join(dir, 'plan', f), 'utf8'));
        if (part.amne !== subj.kod) errors.push(`${f}: "amne" should be ${subj.kod}`);
        if (!part.ide) warnings.push(`${f}: no "ide"`);
        plan.ide ||= part.ide;
        plan.arskurser.push(...(part.arskurser || []));
      } catch (e) { errors.push(`${f}: not JSON – ${e.message}`); broken = true; }
    }
    if (broken) continue;
    const years = plan.arskurser.map((y) => String(y.ak));
    for (const y of new Set(years)) if (years.filter((x) => x === y).length > 1) errors.push(`${subj.kod}: åk ${y} is in more than one plan file`);
    const err = (where, msg) => errors.push(`${where}: ${msg}`);
    const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
    const coveredPoints = {}; // stage -> Set
    const planned = new Map(); // sheet id -> { unit, entry, ak }
    for (const year of plan.arskurser || []) {
      const ak = String(year.ak);
      if (!GRADES.includes(ak)) { err(subj.kod, `unknown ak "${ak}"`); continue; }
      if (!subj.ak.includes(ak)) err(subj.kod, `ak ${ak} is not among the subject's grades in amnen.json`);
      const stage = subj.kod === 'HKK' && ak !== 'F' ? (Number(ak) <= 6 ? '1-6' : '7-9') : stageOf(ak);
      const row = { amne: subj.kod, ak, enheter: 0, veckor: 0, planerad: 0, utkast: 0, granskad: 0, utprovad: 0, rita: 0, malUtanBlad: 0 };
      if (!Array.isArray(year.milstolpar) || !year.milstolpar.length) warn(`${subj.kod} åk ${ak}`, 'no milstolpar');
      for (const unit of year.enheter || []) {
        const uid = unit.id;
        if (!new RegExp(`^${subj.kod}-${ak}-\\d{2}$`).test(uid || '')) { err(subj.kod, `unit id "${uid}" should be ${subj.kod}-${ak}-NN`); continue; }
        if (seen.has(uid)) err(uid, 'unit id used twice'); seen.add(uid);
        row.enheter++; row.veckor += Number(unit.veckor) || 0;
        if (!unit.titel) err(uid, 'no titel');
        if (ak === 'F') { if (unit.del !== 'forskoleklassen') warn(uid, 'a unit in F should have "del": "forskoleklassen"'); }
        else if (!Array.isArray(unit.laroplan) || !unit.laroplan.length) err(uid, 'no laroplan points');
        for (const p of unit.laroplan || []) {
          const own = points[p.split('.')[0]];
          if (!own) { err(uid, `laroplan "${p}": unknown subject`); continue; }
          const pStage = p.split('.')[1];
          if (!own[pStage]?.has(p)) err(uid, `laroplan "${p}" is not a point in lgr22.json`);
          else if (p.startsWith(`${subj.kod}.`)) {
            if (pStage !== stage) err(uid, `laroplan "${p}" belongs to stage ${pStage}, the unit is in åk ${ak}`);
            (coveredPoints[pStage] ||= new Set()).add(p);
          }
        }
        const goals = new Map();
        for (const g of unit.mal || []) {
          if (!new RegExp(`^${uid}\\.\\d+$`).test(g.id || '')) err(uid, `goal id "${g.id}" should be ${uid}.N`);
          if (!/^Jag (kan|vet|förstår|har)/.test(g.text || '')) warn(g.id || uid, 'a goal should start "Jag kan …" (or vet/förstår/har)');
          goals.set(g.id, new Set());
        }
        if (goals.size < 1) err(uid, 'no mal');
        const types = new Set();
        for (const b of unit.blad || []) {
          if (!new RegExp(`^${uid}-\\d{2}$`).test(b.id || '')) { err(uid, `sheet id "${b.id}" should be ${uid}-NN`); continue; }
          if (seen.has(b.id)) err(b.id, 'sheet id used twice'); seen.add(b.id);
          if (!TYPES.includes(b.typ)) err(b.id, `unknown typ "${b.typ}"`);
          if (!STATUSES.includes(b.status)) err(b.id, `unknown status "${b.status}"`);
          else row[b.status]++;
          if (!b.titel) err(b.id, 'no titel');
          for (const g of b.mal || []) { if (!goals.has(g)) err(b.id, `mal "${g}" is not a goal of the unit`); else goals.get(g).add(b.typ); }
          types.add(b.typ);
          planned.set(b.id, { unit, entry: b, ak });
        }
        for (const t of ['diagnos', 'sammanfattning']) if (!types.has(t)) warn(uid, `no ${t} sheet`);
        for (const [gid, ts] of goals) if (![...ts].some((t) => ['teori', 'las', 'ovning', 'skriv', 'laboration', 'projekt'].includes(t))) { row.malUtanBlad++; warn(gid, 'no sheet teaches or practises this goal'); }
      }
      if (row.enheter && (row.veckor < 20 || row.veckor > 40) && subj.heltid !== false) warn(`${subj.kod} åk ${ak}`, `the units add up to ${row.veckor} weeks`);
      coverage.push(row);
    }
    // every point of a stage is covered once the stage's grades are all planned
    for (const [stage, ids] of Object.entries(points[subj.kod] || {})) {
      const missing = [...ids].filter((p) => !coveredPoints[stage]?.has(p));
      if (missing.length) warn(`${subj.kod} ${stage}`, `${missing.length} of ${ids.size} curriculum points have no unit: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}`);
    }
    // the sheet files
    const bladDir = join(dir, 'blad', subj.kod);
    const files = new Map();
    if (existsSync(bladDir)) {
      for (const ak of readdirSync(bladDir)) for (const unit of readdirSync(join(bladDir, ak))) {
        if (!statSync(join(bladDir, ak, unit)).isDirectory()) continue;
        for (const f of readdirSync(join(bladDir, ak, unit))) if (f.endsWith('.md')) files.set(f.slice(0, -3), join(bladDir, ak, unit, f));
      }
    }
    for (const [id, file] of files) {
      const p = planned.get(id);
      if (!p) { err(id, 'a file without an entry in the plan'); continue; }
      if (p.entry.status === 'planerad') err(id, 'has a file but the plan says "planerad"');
      if (!file.endsWith(join(subj.kod, p.ak, p.unit.id, `${id}.md`))) err(id, `the file should be blad/${subj.kod}/${p.ak}/${p.unit.id}/${id}.md`);
      const sheet = parseSheet(readFileSync(file, 'utf8'));
      if (!sheet) { err(id, 'no front matter'); continue; }
      const { meta } = sheet;
      if (sheet.unclosed) err(id, `block :::${sheet.unclosed} is not closed`);
      if (meta.id !== id) err(id, `front matter id is "${meta.id}"`);
      for (const k of ['titel', 'typ', 'status']) if (meta[k] !== p.entry[k]) err(id, `${k} "${meta[k]}" differs from the plan's "${p.entry[k]}"`);
      if (!Number.isInteger(meta.version) || meta.version < 1) err(id, 'version should be a whole number from 1');
      if (!['utkast', 'granskad', 'utprovad'].includes(meta.status)) err(id, `status "${meta.status}"`);
      const pages = meta.sidor === undefined ? 1 : meta.sidor;
      if (![1, 2].includes(pages)) err(id, 'sidor should be 1 or 2');
      for (const b of sheet.blocks) if (!BLOCKS.includes(b.name)) err(id, `unknown block :::${b.name}`);
      const subjRow = coverage.find((r) => r.amne === subj.kod && r.ak === p.ak);
      const text = [sheet.prose, ...sheet.blocks.filter((b) => ['fakta', 'exempel', 'begrepp'].includes(b.name)).map((b) => b.lines.join('\n'))].join('\n');
      const n = words(text);
      if (['teori', 'las'].includes(meta.typ) && n > wordLimit(p.ak) * pages * 1.1) err(id, `${n} words; at most ${wordLimit(p.ak) * pages} for åk ${p.ak}${pages === 2 ? ' on two pages' : ''}`);
      if (n < 5 && !sheet.blocks.length) err(id, 'empty sheet');
      if (['teori', 'las'].includes(meta.typ) && !['MA'].includes(subj.kod) && !['källor angivna', 'ej gjord', 'behövs inte'].includes(meta.faktakoll)) err(id, 'faktakoll should be "källor angivna", "ej gjord" or "behövs inte"');
      if (meta.faktakoll === 'källor angivna' && !(Array.isArray(meta.kallor) && meta.kallor.length)) err(id, 'faktakoll says sources are given, but kallor is empty');
      let tasks = 0;
      for (const b of sheet.blocks) {
        if (b.name === 'uppgifter') {
          for (const t of parseTasks(b.lines)) {
            tasks++;
            if (t.svar === undefined || t.svar === '') err(id, `task ${t.n} in "${b.title}" has no svar`);
            if (t.kontroll !== undefined) {
              const want = evaluate(t.kontroll); const got = answerValue(t.svar);
              if (Number.isNaN(want)) err(id, `task ${t.n}: kontroll "${t.kontroll}" cannot be calculated`);
              else if (Number.isNaN(got) || Math.abs(want - got) > 0.005 * Math.max(1, Math.abs(want))) err(id, `task ${t.n}: svar "${t.svar}" but kontroll gives ${Math.round(want * 1000) / 1000}`);
            } else if (subj.kod === 'MA' && /^-?\d/.test(t.svar || '') && !t.val) err(id, `task ${t.n}: a number answer in maths needs kontroll`);
          }
        }
        if (b.name === 'vemharratt') { tasks++; if (!b.lines.some((l) => /^svar:/.test(l.trim()))) err(id, 'vemharratt has no svar'); }
        if (b.name === 'generator') {
          tasks++;
          const mall = /^mall:\s*(\S+)/m.exec(b.lines.join('\n'))?.[1];
          if (!TEMPLATES.includes(mall)) err(id, `generator mall "${mall}" is not a Bladverket template`);
        }
        if (b.name === 'figur') {
          const body = b.lines.join('\n').trim();
          if (/^rita:/.test(body)) { if (subjRow) subjRow.rita++; } else if (!/^<svg[\s\S]*<\/svg>$/.test(body)) err(id, 'figur should hold an <svg> or one line "rita: …"');
          else if (/(href|src)\s*=\s*["']https?:/.test(body)) err(id, 'figur refers to something outside the file');
        }
        if (b.name === 'nasta' && meta.typ !== 'diagnos') err(id, ':::nasta belongs in a diagnos');
        if (b.name === 'nasta') for (const l of b.lines) { const ref = /:\s*([A-Z]+-[F\d]-\d{2}-\d{2})\s*$/.exec(l)?.[1]; if (ref && !planned.has(ref)) err(id, `nasta points to "${ref}", which is not in the plan`); }
      }
      if (['ovning', 'diagnos', 'repetition', 'utmaning'].includes(meta.typ) && !tasks) err(id, `a ${meta.typ} sheet without tasks`);
      if (meta.typ === 'diagnos' && !sheet.blocks.some((b) => b.name === 'nasta')) warn(id, 'a diagnos without :::nasta');
    }
    for (const [id, p] of planned) if (p.entry.status !== 'planerad' && !files.has(id)) err(id, `the plan says "${p.entry.status}" but there is no file`);
  }
  return { errors, warnings, coverage };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const { errors, warnings, coverage } = checkStigen(args.filter((a) => !a.startsWith('--')));
  if (!args.includes('--summary')) {
    for (const w of warnings) console.log(`warning  ${w}`);
    for (const e of errors) console.log(`ERROR    ${e}`);
  }
  console.log('\namne ak  enheter veckor  planerad utkast granskad utprovad  rita  mål utan blad');
  const sum = { planerad: 0, utkast: 0, granskad: 0, utprovad: 0 };
  for (const r of coverage) {
    console.log(`${r.amne.padEnd(4)} ${r.ak.padEnd(3)} ${String(r.enheter).padStart(7)} ${String(r.veckor).padStart(6)}  ${String(r.planerad).padStart(8)} ${String(r.utkast).padStart(6)} ${String(r.granskad).padStart(8)} ${String(r.utprovad).padStart(8)}  ${String(r.rita).padStart(4)}  ${String(r.malUtanBlad).padStart(13)}`);
    for (const k of Object.keys(sum)) sum[k] += r[k];
  }
  console.log(`\n${sum.planerad + sum.utkast + sum.granskad + sum.utprovad} sheets in the plans: ${sum.planerad} planned, ${sum.utkast} written (utkast), ${sum.granskad} reviewed, ${sum.utprovad} tried in class.`);
  console.log(`${errors.length} errors, ${warnings.length} warnings.`);
  process.exit(errors.length ? 1 : 0);
}
