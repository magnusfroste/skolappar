// Stigen (/stigen…): the study plan from förskoleklass to åk 9 and its sheets, read from the files under
// server/content/stigen/ at start (the format: its README.md; the checker: scripts/stigen-check.mjs).
// Nothing is a database and nothing is stored about anyone: a plan is JSON, a sheet is a Markdown file, and
// this module answers questions about them – a subject's timeline, a unit, a sheet as parts of a page, the
// sheet before and after it, the units of a curriculum point, how far the work has come. One model per page:
// the server renders it as text for search engines (stigenHtml) and the page in the browser gets the same
// model from GET /api/stigen/….
//
// What is counted is what is in the files: a sheet is "written" when its file exists, whatever the plan says.
// The curriculum's words come from server/curriculum.mjs, exact, with where they stand; which grade a unit
// sits in is our choice (the curriculum gives content per stage) and every page that shows a grade says so.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml as esc } from './http.mjs';
import { subjectSlug, stageLabel } from './curriculum.mjs';
import { parseSheet } from './stigen-format.mjs';
import { renderSheet, partsText, KNOWN_BLOCKS } from './stigen-render.mjs';

export const STIGEN_BASE = '/stigen';
export const STIGEN_TITLE = 'Stigen';
export const STIGEN_SUBTITLE = 'studieplan och arbetsblad från förskoleklass till åk 9';
export const GRADES = ['F', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const TYPES = {
  teori: 'Teori', las: 'Lästext', ovning: 'Övning', skriv: 'Skrivuppgift', laboration: 'Laboration', diagnos: 'Diagnos',
  repetition: 'Repetition', utmaning: 'Utmaning', sammanfattning: 'Sammanfattning', projekt: 'Projekt',
};
export const STATUSES = { planerad: 'Planerat', utkast: 'Utkast', granskad: 'Granskat', utprovad: 'Utprovat i klass' };
export const DRAFT_NOTE = 'Utkast – inte granskat av en lärare än';
const WRITTEN = ['utkast', 'granskad', 'utprovad'];
const TEACHING = ['teori', 'las', 'ovning', 'skriv', 'laboration', 'projekt'];
const TERMS = { ht: 'höst', vt: 'vår' };

const defaultDir = join(dirname(fileURLToPath(import.meta.url)), 'content', 'stigen');
const gradeLabel = (ak) => (ak === 'F' ? 'Förskoleklass' : `Åk ${ak}`);
const gradeSlug = (ak) => `ak-${String(ak).toLowerCase()}`;
const lc = (s) => String(s).toLocaleLowerCase('sv');
const UNIT_ID = /^[A-ZÅÄÖ]{2,4}-[F\d]-\d{2}$/;
const SHEET_ID = /^[A-ZÅÄÖ]{2,4}-[F\d]-\d{2}-\d{2}$/;
const zero = () => ({ planerad: 0, utkast: 0, granskad: 0, utprovad: 0 });
/** {planerad, utkast, granskad, utprovad} -> what the pages show: all, written, reviewed, tried. */
const tally = (c) => ({ totalt: c.planerad + c.utkast + c.granskad + c.utprovad, skrivna: c.utkast + c.granskad + c.utprovad, granskade: c.granskad + c.utprovad, utprovade: c.utprovad, utkast: c.utkast });

/** How many figures of a parsed sheet are still to draw (`rita:`), read from the file without rendering it. */
const ritaOf = (parsed) => parsed.parts.filter((p) => p.kind === 'block' && p.name === 'figur' && /^rita:\s*\S/.test(p.lines.join('\n').trim())).length;

export function loadStigen({ curriculum, dir = defaultDir, siteUrl = 'https://www.skolappar.org', log = console } = {}) {
  const problems = [];   // what the files themselves show to be wrong (the checker says more)
  const problem = (where, text) => problems.push({ where, text });
  const read = (file) => readFileSync(file, 'utf8');

  // ---------- the plans ----------
  let listed = [];
  try { listed = JSON.parse(read(join(dir, 'amnen.json'))).amnen || []; } catch (e) { problem('amnen.json', `kan inte läsas: ${e.message}`); }
  const planFiles = existsSync(join(dir, 'plan')) ? readdirSync(join(dir, 'plan')).filter((f) => f.endsWith('.json')).sort() : [];
  const subjects = [];
  const units = new Map();
  const sheets = new Map();
  const byPoint = new Map();   // curriculum point id -> units

  for (const subj of listed) {
    const s = { kod: subj.kod, namn: subj.namn, slug: subjectSlug(subj.namn), ak: (subj.ak || []).map(String), heltid: subj.heltid !== false, ide: '', laroplan: '', years: new Map(), planned: false };
    s.path = `${STIGEN_BASE}/${s.slug}`;
    subjects.push(s);
    for (const f of planFiles.filter((x) => x === `${s.kod}.json` || x.startsWith(`${s.kod}.`))) {
      let part;
      try { part = JSON.parse(read(join(dir, 'plan', f))); } catch (e) { problem(`plan/${f}`, `är inte giltig JSON: ${e.message}`); continue; }
      s.planned = true;
      s.ide ||= String(part.ide || '');
      s.laroplan ||= String(part.laroplan || '');
      for (const year of part.arskurser || []) {
        const ak = String(year.ak);
        if (!GRADES.includes(ak)) { problem(`plan/${f}`, `okänd årskurs "${ak}"`); continue; }
        if (s.years.has(ak)) { problem(`plan/${f}`, `åk ${ak} finns i mer än en planfil`); continue; }
        const y = { ak, oversikt: String(year.oversikt || ''), milstolpar: (year.milstolpar || []).map(String), units: [] };
        s.years.set(ak, y);
        for (const u of year.enheter || []) {
          if (!UNIT_ID.test(u.id || '') || units.has(u.id)) { problem(`plan/${f}`, `enhetens id "${u.id}" är fel eller används två gånger`); continue; }
          const unit = {
            id: u.id, amne: s.kod, ak, titel: String(u.titel || u.id), termin: String(u.termin || ''), veckor: Number(u.veckor) || 0,
            laroplan: (u.laroplan || []).map(String), del: u.del || null, forkunskaper: (u.forkunskaper || []).map(String),
            mal: (u.mal || []).map((g) => ({ id: String(g.id), text: String(g.text || '') })),
            missuppfattningar: (u.missuppfattningar || []).map(String), blad: [], path: `${STIGEN_BASE}/enhet/${u.id}`,
          };
          for (const b of u.blad || []) {
            if (!SHEET_ID.test(b.id || '') || sheets.has(b.id)) { problem(u.id, `bladets id "${b.id}" är fel eller används två gånger`); continue; }
            const sheet = { id: b.id, unit: unit.id, amne: s.kod, ak, typ: String(b.typ || ''), titel: String(b.titel || b.id), mal: (b.mal || []).map(String),
              planStatus: String(b.status || 'planerad'), status: 'planerad', written: false, path: `${STIGEN_BASE}/blad/${b.id}`,
              file: `blad/${s.kod}/${ak}/${unit.id}/${b.id}.md`, parsed: null, source: null, meta: {} };
            unit.blad.push(sheet);
            sheets.set(sheet.id, sheet);
          }
          y.units.push(unit);
          units.set(unit.id, unit);
          for (const p of unit.laroplan) { if (!byPoint.has(p)) byPoint.set(p, []); byPoint.get(p).push(unit); }
        }
      }
    }
    // the grades in school order, whatever order the files had them in
    s.years = new Map(GRADES.filter((g) => s.years.has(g)).map((g) => [g, s.years.get(g)]));
  }
  // ... and so are the units and the sheets, so every list below comes out in the order they are taught
  const inOrder = subjects.flatMap((s) => [...s.years.values()].flatMap((y) => y.units));
  units.clear(); sheets.clear();
  for (const u of inOrder) { units.set(u.id, u); for (const b of u.blad) sheets.set(b.id, b); }
  const bySlug = new Map(subjects.map((s) => [s.slug, s]));
  const byCode = new Map(subjects.map((s) => [s.kod, s]));

  // ---------- the sheet files ----------
  const bladDir = join(dir, 'blad');
  const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
  if (isDir(bladDir)) {
    for (const kod of readdirSync(bladDir)) for (const ak of isDir(join(bladDir, kod)) ? readdirSync(join(bladDir, kod)) : []) {
      for (const unit of isDir(join(bladDir, kod, ak)) ? readdirSync(join(bladDir, kod, ak)) : []) {
        if (!isDir(join(bladDir, kod, ak, unit))) continue;
        for (const f of readdirSync(join(bladDir, kod, ak, unit))) {
          if (!f.endsWith('.md')) continue;
          const id = f.slice(0, -3);
          const sheet = sheets.get(id);
          if (!sheet) { problem(id, 'filen finns, men bladet står inte i planen'); continue; }
          if (sheet.file !== `blad/${kod}/${ak}/${unit}/${f}`) problem(id, `filen ligger i blad/${kod}/${ak}/${unit}/, planen säger ${sheet.file}`);
          let parsed = null; let source = '';
          try { source = read(join(bladDir, kod, ak, unit, f)); parsed = parseSheet(source); } catch (e) { problem(id, `kan inte läsas: ${e.message}`); }
          if (!parsed) { problem(id, 'filen saknar huvud (--- … ---)'); continue; }
          if (parsed.unclosed) problem(id, `blocket :::${parsed.unclosed} är inte stängt`);
          sheet.written = true;
          sheet.file = `blad/${kod}/${ak}/${unit}/${f}`;
          // Only what the lists need stays in memory; the text is read again when a sheet is shown (10 000 sheets
          // parsed and kept would need more memory than the app has).
          sheet.abs = join(bladDir, kod, ak, unit, f);
          sheet.rita = ritaOf(parsed);
          sheet.meta = parsed.meta;
          sheet.status = WRITTEN.includes(parsed.meta.status) ? parsed.meta.status : 'utkast';
          if (parsed.meta.titel) sheet.titel = String(parsed.meta.titel);
          if (TYPES[parsed.meta.typ]) sheet.typ = parsed.meta.typ;
          if (Array.isArray(parsed.meta.mal) && parsed.meta.mal.length) sheet.mal = parsed.meta.mal.map(String);
        }
      }
    }
  }
  for (const sheet of sheets.values()) if (!sheet.written && sheet.planStatus !== 'planerad') problem(sheet.id, `planen säger "${sheet.planStatus}" men filen finns inte`);

  // the order of the path: every sheet of a subject, grade by grade, unit by unit
  for (const s of subjects) {
    let n = 0;
    s.sheets = [...s.years.values()].flatMap((y) => y.units.flatMap((u) => u.blad));
    for (const sheet of s.sheets) sheet.order = n++;
  }

  // ---------- small views ----------
  const subjectView = (s) => ({ kod: s.kod, namn: s.namn, slug: s.slug, path: s.path });
  const gradePath = (s, ak) => `${s.path}/${gradeSlug(ak)}`;
  const count = (list) => list.reduce((c, b) => { c[b.status] += 1; return c; }, zero());
  const sheetLine = (b) => ({ id: b.id, typ: b.typ, typ_namn: TYPES[b.typ] || b.typ, titel: b.titel, status: b.status, status_namn: STATUSES[b.status], written: b.written, mal: b.mal, ...(b.written ? { path: b.path, sidor: b.meta.sidor === 2 ? 2 : 1, version: b.meta.version || 1 } : {}) });
  const stageOf = (kod, ak) => (ak === 'F' ? null : curriculum?.stageFor(kod, Number(ak)) || null);
  const refOf = (kod, stage) => { const r = curriculum?.content(kod, stage)?.ref; return r ? { label: r.label, regulation: r.regulation, version: r.version, modified: r.modified, short: r.curriculum_name } : null; };
  /** A unit's curriculum points with the curriculum's own words. */
  const pointsOf = (u) => u.laroplan.map((id) => { const p = curriculum?.point(id); return p ? { id, text: p.text, area: p.area, area_id: p.area_id, stage: p.stage, subject: p.subject, subject_name: p.subject_name } : { id, text: '', unknown: true }; });
  const unitLine = (u) => ({ id: u.id, titel: u.titel, ak: u.ak, ak_namn: gradeLabel(u.ak), termin: u.termin, termin_namn: TERMS[u.termin] || u.termin, veckor: u.veckor, path: u.path, blad: tally(count(u.blad)) });
  const curriculumName = () => curriculum?.meta?.short || '';
  const whichLine = (s, ak) => {
    const stage = stageOf(s.kod, ak);
    return stage
      ? `Läroplanen anger innehållet för ${stageLabel(stage)} som helhet – inte för en viss årskurs. Att de här enheterna ligger i ${lc(gradeLabel(ak))} är vårt val, så som varje läromedel väljer en ordning. Läraren bestämmer.`
      : 'Förskoleklassen har ingen kursplan per ämne. Enheterna här är vårt förslag på vad året kan innehålla, utifrån läroplanens del om förskoleklassen.';
  };

  // ---------- lookups ----------

  /** The sheet before and after this one in the path's order, among the written ones (and how many planned lie between). */
  function neighbours(id) {
    const sheet = sheets.get(id);
    if (!sheet) return { prev: null, next: null };
    const list = byCode.get(sheet.amne).sheets;
    const step = (dir) => {
      let skipped = 0;
      for (let i = sheet.order + dir; i >= 0 && i < list.length; i += dir) {
        if (list[i].written) return { id: list[i].id, titel: list[i].titel, typ: list[i].typ, typ_namn: TYPES[list[i].typ] || list[i].typ, path: list[i].path, unit: list[i].unit, same_unit: list[i].unit === sheet.unit, planned_between: skipped };
        skipped += 1;
      }
      return null;
    };
    return { prev: step(-1), next: step(1) };
  }

  /** The units that take up a curriculum point, or any point of an area ("MA.4-6.1"), in the path's order. */
  const unitsForPoint = (pointId) => (byPoint.get(pointId) || []).map(unitLine);
  function unitsForArea(areaId) {
    const seen = new Set(); const out = [];
    for (const [p, list] of byPoint) if (p.startsWith(`${areaId}.`)) for (const u of list) if (!seen.has(u.id)) { seen.add(u.id); out.push(u); }
    return out.sort((a, b) => GRADES.indexOf(a.ak) - GRADES.indexOf(b.ak) || a.id.localeCompare(b.id)).map(unitLine);
  }

  // figures still to draw, read from the file without rendering the sheet (the same test renderSheet makes)
  const ritaCount = (b) => (b.written ? b.rita : 0);

  /** A written sheet's file, read again (the files do not change while the server runs). */
  const sourceOf = (sheet) => read(sheet.abs);
  /** A written sheet as parts of a page. The last RENDER_KEEP are kept; the rest are made again when asked for. */
  const RENDER_KEEP = 100;
  const rendered = new Map();
  function renderFresh(sheet) {
    return renderSheet(parseSheet(sourceOf(sheet)), {
      id: sheet.id, subject: sheet.amne, young: ['F', '1', '2', '3'].includes(sheet.ak),
      sheetTitle: (id) => { const t = sheets.get(id); return t ? { title: t.titel, type: t.typ, written: t.written } : null; },
    });
  }
  function render(sheet) {
    let r = rendered.get(sheet.id);
    if (r) { rendered.delete(sheet.id); rendered.set(sheet.id, r); return r; }
    r = renderFresh(sheet);
    rendered.set(sheet.id, r);
    if (rendered.size > RENDER_KEEP) rendered.delete(rendered.keys().next().value);
    return r;
  }
  /** The figures still to draw or broken, per sheet – all the coverage page needs from a rendered sheet. */
  const figuresOf = new Map();
  const figureLines = (b) => {
    if (!figuresOf.has(b.id)) figuresOf.set(b.id, renderFresh(b).figures.filter((f) => f.rita || f.error).map((f) => ({ blad: b.id, titel: b.titel, path: b.path, caption: f.caption || '', rita: f.rita || '', error: f.error || '' })));
    return figuresOf.get(b.id);
  };

  // ---------- how far the work has come ----------

  /** One row per subject and grade that has a plan: the numbers of the checker's table, from the files. */
  function coverageRows() {
    const rows = [];
    for (const s of subjects) for (const y of s.years.values()) {
      const all = y.units.flatMap((u) => u.blad);
      const c = count(all);
      const goals = y.units.flatMap((u) => u.mal.map((g) => ({ g, u })));
      const taught = (g, u, onlyWritten) => u.blad.some((b) => TEACHING.includes(b.typ) && b.mal.includes(g.id) && (!onlyWritten || b.written));
      rows.push({
        amne: s.kod, amne_namn: s.namn, ak: y.ak, ak_namn: gradeLabel(y.ak), path: gradePath(s, y.ak), enheter: y.units.length, veckor: y.units.reduce((n, u) => n + u.veckor, 0),
        ...c, ...tally(c), mal: goals.length,
        mal_utan_blad: goals.filter(({ g, u }) => !taught(g, u, false)).length,
        mal_utan_skrivet_blad: goals.filter(({ g, u }) => !taught(g, u, true)).length,
        rita: all.reduce((n, b) => n + ritaCount(b), 0),
      });
    }
    return rows;
  }
  // the numbers do not change while the server runs: counted once, when first asked for
  let rowsOnce = null;
  const coverageRowsOnce = () => (rowsOnce ||= coverageRows());
  let coverageOnce = null;

  function coveragePage() {
    return (coverageOnce ||= coverageModel());
  }

  function coverageModel() {
    const rows = coverageRowsOnce();
    const sum = rows.reduce((a, r) => { for (const k of ['enheter', 'planerad', 'utkast', 'granskad', 'utprovad', 'totalt', 'skrivna', 'granskade', 'utprovade', 'mal', 'mal_utan_blad', 'mal_utan_skrivet_blad', 'rita']) a[k] = (a[k] || 0) + r[k]; return a; }, {});
    const written = [...sheets.values()].filter((b) => b.written);
    const goalsWithout = [];
    for (const u of units.values()) for (const g of u.mal) {
      const inPlan = u.blad.some((b) => TEACHING.includes(b.typ) && b.mal.includes(g.id));
      const inFiles = u.blad.some((b) => TEACHING.includes(b.typ) && b.mal.includes(g.id) && b.written);
      if (!inFiles) goalsWithout.push({ id: g.id, text: g.text, unit: unitLine(u), amne: u.amne, planned: inPlan });
    }
    const points = [];
    for (const s of subjects) {
      if (!s.planned) continue;
      for (const stage of curriculum?.subject(s.kod)?.stages || []) {
        const all = curriculum.content(s.kod, stage).areas.flatMap((a) => a.points.map((p) => ({ ...p, area: a.name })));
        const missing = all.filter((p) => !byPoint.has(p.id));
        points.push({ amne: s.kod, amne_namn: s.namn, stage, stage_namn: stageLabel(stage, 'åk'), total: all.length, covered: all.length - missing.length, missing: missing.map((p) => ({ id: p.id, text: p.text, area: p.area })), ref: refOf(s.kod, stage) });
      }
    }
    const figures = written.flatMap(figureLines);
    const unchecked = written.filter((b) => b.meta.faktakoll === 'ej gjord').map((b) => ({ ...sheetLine(b), kallor: Array.isArray(b.meta.kallor) ? b.meta.kallor.length : 0 }));
    return {
      kind: 'coverage', status: 200, path: `${STIGEN_BASE}/tackning`,
      title: 'Hur långt har vi kommit? Stigens täckning',
      description: `Stigen i siffror, rakt ur filerna: ${sum.totalt || 0} blad i planerna, ${sum.skrivna || 0} skrivna, ${sum.granskade || 0} granskade av en person och ${sum.utprovade || 0} utprovade i en klass – och vad som återstår.`,
      h1: 'Hur långt har vi kommit?',
      lead: 'Stigen ska räcka från förskoleklass till årskurs 9 i alla ämnen. Här står hur mycket som finns i dag – räknat rakt ur filerna, inget avrundat uppåt.',
      legend: [
        { status: 'planerad', namn: STATUSES.planerad, text: 'Bladet står i planen men är inte skrivet.' },
        { status: 'utkast', namn: STATUSES.utkast, text: 'Bladet är skrivet, av en AI eller en person, men ingen lärare har granskat det.' },
        { status: 'granskad', namn: STATUSES.granskad, text: 'En person har kontrollerat fakta och språk.' },
        { status: 'utprovad', namn: STATUSES.utprovad, text: 'Bladet har använts i en klass och justerats efter det.' },
      ],
      curriculum: curriculumName(),
      totals: sum,
      rows,
      subjects_without_plan: subjects.filter((s) => !s.planned).map(subjectView),
      grades_without_plan: subjects.filter((s) => s.planned).map((s) => ({ ...subjectView(s), ak: s.ak.filter((g) => !s.years.has(g)) })).filter((x) => x.ak.length),
      goals_without_sheet: goalsWithout,
      points,
      figures,
      unchecked,
      problems,
      checker: 'node scripts/stigen-check.mjs',
    };
  }

  // ---------- the pages ----------

  function overviewPage() {
    const rows = coverageRowsOnce();
    const total = rows.reduce((a, r) => ({ totalt: a.totalt + r.totalt, skrivna: a.skrivna + r.skrivna, granskade: a.granskade + r.granskade, enheter: a.enheter + r.enheter }), { totalt: 0, skrivna: 0, granskade: 0, enheter: 0 });
    return {
      kind: 'overview', status: 200, path: STIGEN_BASE,
      title: `${STIGEN_TITLE} – ${STIGEN_SUBTITLE}`,
      description: 'Stigen är en studieplan från förskoleklass till årskurs 9 för varje ämne – arbetsområden med mål och milstolpar – och arbetsblad att skriva ut: teori, övningar, laborationer och diagnoser med facit. Gratis, utan inloggning.',
      h1: 'Stigen',
      lead: 'En studieplan från förskoleklass till årskurs 9 i varje ämne: arbetsområden i ordning, med mål och milstolpar – och arbetsblad att skriva ut som leder till målen. Teori, övningar, laborationer och diagnoser, med facit på egen sida.',
      aim: total.totalt > 0 && total.skrivna === total.totalt
        ? 'Målet är att en elev ska kunna gå hela vägen från F till 9 med bladen – och nu finns blad för hela vägen.'
        : 'Målet är att en elev ska kunna gå hela vägen från F till 9 med bladen. Dit är det en bit kvar.',
      feedback: { text: 'Ser du något som kan bli bättre? Lämna gärna synpunkter, så rättar vi och blir bättre – tillsammans.', label: 'Skriv till oss', href: `mailto:info@skolappar.org?subject=${encodeURIComponent('Synpunkter på Stigen')}` },
      kotten: 'Från skärm till pärm! I apparna tränar du, med penna och papper visar du vad du kan. Det ena utesluter inte det andra.',
      draft: 'Blad märkta Utkast är skrivna men inte granskade av en lärare än. Läs dem med den blicken – och rapportera gärna fel.',
      paper: 'Ingen inloggning, och ingenting sparas om någon elev. Vad eleven kan bockar hen av på papperet: i rutan vid varje mål och i checklistan på häftets framsida.',
      grades: GRADES.map((g) => ({ ak: g, namn: g === 'F' ? 'F' : g, long: gradeLabel(g) })),
      totals: total,
      subjects: subjects.map((s) => ({
        ...subjectView(s), planned: s.planned,
        cells: GRADES.map((g) => {
          if (!s.ak.includes(g)) return null;
          const r = rows.find((x) => x.amne === s.kod && x.ak === g);
          return r ? { ak: g, path: r.path, enheter: r.enheter, veckor: r.veckor, totalt: r.totalt, skrivna: r.skrivna, granskade: r.granskade }
            : { ak: g, path: null, enheter: 0, veckor: 0, totalt: 0, skrivna: 0, granskade: 0 };
        }),
      })),
      coverage: { path: `${STIGEN_BASE}/tackning`, label: 'Hur långt har vi kommit?' },
    };
  }

  const yearSummary = (s, y) => {
    const c = tally(count(y.units.flatMap((u) => u.blad)));
    return { ak: y.ak, namn: gradeLabel(y.ak), path: gradePath(s, y.ak), oversikt: y.oversikt, milstolpar: y.milstolpar, enheter: y.units.length, veckor: y.units.reduce((n, u) => n + u.veckor, 0), blad: c, units: y.units.map(unitLine) };
  };
  const subjectNav = (s, ak) => ({
    grades: s.ak.map((g) => ({ ak: g, namn: g === 'F' ? 'F' : `Åk ${g}`, path: s.years.has(g) ? gradePath(s, g) : null, current: g === ak })),
    subjects: subjects.filter((x) => x.planned).map((x) => ({ namn: x.namn, path: ak && x.years.has(ak) ? gradePath(x, ak) : x.path, current: x.kod === s.kod })),
  });

  function subjectPage(s) {
    const years = [...s.years.values()].map((y) => yearSummary(s, y));
    const c = years.reduce((a, y) => ({ totalt: a.totalt + y.blad.totalt, skrivna: a.skrivna + y.blad.skrivna, enheter: a.enheter + y.enheter }), { totalt: 0, skrivna: 0, enheter: 0 });
    const first = s.ak[0] === 'F' ? 'förskoleklass' : `åk ${s.ak[0]}`;
    return {
      kind: 'subject', status: 200, path: s.path, ...(s.planned ? {} : { noindex: true }),
      title: `${s.namn} – Stigens studieplan från ${first} till åk 9`,
      description: `${s.namn} från ${first} till årskurs 9 som en tidslinje: ${c.enheter} arbetsområden med mål och milstolpar, och arbetsblad att skriva ut. ${c.skrivna} av ${c.totalt} blad är skrivna.`,
      h1: `${s.namn} på Stigen`,
      lead: s.planned ? `Hela ämnet från ${first} till årskurs 9, år för år: arbetsområden i ordning, målen för varje område och bladen som leder dit.` : `Det finns ingen plan för ${lc(s.namn)} än.`,
      subject: subjectView(s), ide: s.ide, curriculum: curriculumName(), planned: s.planned,
      years, missing: s.ak.filter((g) => !s.years.has(g)).map((g) => ({ ak: g, namn: gradeLabel(g) })),
      totals: c, laroplan_path: curriculum ? `/vad-ska-man-kunna/${s.slug}` : null,
      nav: subjectNav(s, null),
    };
  }

  /** The curriculum's criteria a year's milestones rest on (åk 3, 6 and 9): the passing level, quoted. */
  function criteriaFor(s, ak) {
    if (!curriculum || !['3', '6', '9'].includes(ak)) return null;
    const all = curriculum.criteria(s.kod, { year: ak }) || [];
    const c = all.find((x) => x.step === 'E') || all.find((x) => !x.step);
    const more = { path: `/vad-ska-man-kunna/${s.slug}/ak-${ak}#bedoms`, label: `Allt om ${lc(s.namn)} i årskurs ${ak} i Vad ska man kunna?` };
    if (!c) return { year: ak, none: `Läroplanen har inga kriterier i ${lc(s.namn)} för slutet av årskurs ${ak}. Milstolparna här är våra egna steg.`, more };
    return {
      year: ak, heading: c.heading, text: c.text, ref: { label: c.ref.label, regulation: c.ref.regulation, version: c.ref.version }, more,
      explanation: c.step ? `Det här är läroplanens text för betyget ${c.step} i slutet av årskurs ${ak}. Milstolparna ovan är våra egna ord för vägen dit – läroplanens text är den som gäller.`
        : `Det här är läroplanens text för godtagbara kunskaper i slutet av årskurs ${ak}. Milstolparna ovan är våra egna ord för vägen dit – läroplanens text är den som gäller.`,
    };
  }

  function unitDetail(u) {
    const s = byCode.get(u.amne);
    const stage = stageOf(u.amne, u.ak);
    const c = count(u.blad);
    return {
      ...unitLine(u), counts: c, mal: u.mal, missuppfattningar: u.missuppfattningar, del: u.del,
      laroplan: pointsOf(u), ref: stage ? refOf(u.amne, stage) : null,
      forkunskaper: u.forkunskaper.map((id) => { const p = units.get(id); return p ? { id, titel: p.titel, ak_namn: gradeLabel(p.ak), path: p.path } : { id, titel: '', path: null }; }),
      blad: u.blad.map(sheetLine),
      subject: subjectView(s),
    };
  }

  function gradePage(s, ak) {
    const y = s.years.get(ak);
    if (!y) return null;
    let week = 0;
    const list = y.units.map((u) => { const from = week + 1; week += u.veckor; return { ...unitDetail(u), weeks: u.veckor ? { from, to: week } : null }; });
    const c = tally(count(y.units.flatMap((u) => u.blad)));
    const stage = stageOf(s.kod, ak);
    const idx = [...s.years.keys()];
    const at = idx.indexOf(ak);
    const name = lc(gradeLabel(ak));
    return {
      kind: 'grade', status: 200, path: gradePath(s, ak),
      title: `${s.namn} ${ak === 'F' ? 'i förskoleklass' : `åk ${ak}`} – Stigens plan, mål och arbetsblad`,
      description: `${s.namn} i ${name}: ${y.units.length} arbetsområden i ordning över läsåret, med mål ("Jag kan …"), milstolpar och arbetsblad att skriva ut. ${c.skrivna} av ${c.totalt} blad är skrivna.`,
      h1: `${s.namn}, ${name}`,
      lead: y.oversikt,
      subject: subjectView(s), ak, ak_namn: gradeLabel(ak), curriculum: curriculumName(),
      stage: stage ? { id: stage, label: stageLabel(stage, 'åk'), ref: refOf(s.kod, stage) } : null,
      which: whichLine(s, ak),
      milstolpar: y.milstolpar, criteria: criteriaFor(s, ak),
      veckor: week, blad: c, units: list,
      laroplan_path: curriculum && ak !== 'F' ? `/vad-ska-man-kunna/${s.slug}/ak-${ak}` : null,
      prev: at > 0 ? { namn: gradeLabel(idx[at - 1]), path: gradePath(s, idx[at - 1]) } : null,
      next: at < idx.length - 1 ? { namn: gradeLabel(idx[at + 1]), path: gradePath(s, idx[at + 1]) } : null,
      nav: subjectNav(s, ak),
    };
  }

  function unitPage(u, { booklet = false } = {}) {
    const s = byCode.get(u.amne);
    const d = unitDetail(u);
    const y = s.years.get(u.ak);
    const at = y.units.indexOf(u);
    const all = [...s.years.values()].flatMap((x) => x.units);
    const pos = all.indexOf(u);
    const written = u.blad.filter((b) => b.written);
    const base = {
      kind: booklet ? 'booklet' : 'unit', status: 200, path: booklet ? `${u.path}/hafte` : u.path,
      title: `${u.titel} – ${lc(s.namn)} ${u.ak === 'F' ? 'förskoleklass' : `åk ${u.ak}`}${booklet ? ', häfte' : ''}`,
      description: `Arbetsområdet ${u.titel} i ${lc(s.namn)}, ${lc(gradeLabel(u.ak))}: ${u.mal.length} mål, ${u.blad.length} blad i undervisningsordning (${written.length} skrivna) – skriv ut ett blad eller hela enheten som häfte, med facit för sig.`,
      h1: u.titel,
      lead: `${s.namn} · ${gradeLabel(u.ak)}${u.termin ? ` · ${TERMS[u.termin] || u.termin}terminen` : ''}${u.veckor ? ` · ungefär ${u.veckor} veckor` : ''}`,
      unit: d, subject: subjectView(s), grade: { ak: u.ak, namn: gradeLabel(u.ak), path: gradePath(s, u.ak) },
      number: { index: at + 1, of: y.units.length }, curriculum: curriculumName(),
      which: whichLine(s, u.ak),
      paper: 'Målen bockas av på papperet – i häftets checklista och i rutan vid målet på varje blad. Ingenting om eleven sparas här.',
      written: written.length, pages: written.reduce((n, b) => n + (b.meta.sidor === 2 ? 2 : 1), 0),
      booklet_path: `${u.path}/hafte`,
      prev: pos > 0 ? { id: all[pos - 1].id, titel: all[pos - 1].titel, path: all[pos - 1].path } : null,
      next: pos < all.length - 1 ? { id: all[pos + 1].id, titel: all[pos + 1].titel, path: all[pos + 1].path } : null,
    };
    return booklet ? { ...base, noindex: true, sheets: written.map((b) => sheetModel(b)) } : base;
  }

  /** Where the words of the curriculum that a sheet names stand, for the answer page: text, version and source from data. */
  function curriculumLines(sheet) {
    const u = units.get(sheet.unit);
    const ids = Array.isArray(sheet.meta.laroplan) && sheet.meta.laroplan.length ? sheet.meta.laroplan.map(String) : u.laroplan;
    const lines = ids.map((id) => {
      const p = curriculum?.point(id);
      if (!p) return null;
      const r = curriculum.content(p.subject, p.stage)?.ref;
      return { id, text: p.text, area: p.area, label: r?.label || '', regulation: r?.regulation || '', version: r?.version ?? null, modified: r?.modified || '' };
    }).filter(Boolean);
    if (!lines.length && u.del === 'forskoleklassen') {
      const part = curriculum?.parts(3);
      if (part) return [{ id: part.ref.id, text: '', area: '', label: part.ref.label, regulation: part.ref.regulation, version: part.ref.version ?? null, modified: part.ref.modified || '' }];
    }
    return lines;
  }

  /** One written sheet: what its page, its print and its answer page need. */
  function sheetModel(sheet) {
    const s = byCode.get(sheet.amne);
    const u = units.get(sheet.unit);
    const r = render(sheet);
    const written = u.blad.filter((b) => b.written);
    const goals = sheet.mal.map((id) => u.mal.find((g) => g.id === id)).filter(Boolean);
    const sources = (Array.isArray(sheet.meta.kallor) ? sheet.meta.kallor : sheet.meta.kallor ? [sheet.meta.kallor] : []).map(String);
    return {
      id: sheet.id, titel: sheet.titel, typ: sheet.typ, typ_namn: TYPES[sheet.typ] || sheet.typ,
      status: sheet.status, status_namn: STATUSES[sheet.status], draft: sheet.status === 'utkast' ? DRAFT_NOTE : '',
      version: Number(sheet.meta.version) || 1, andrat: sheet.meta.andrat ? String(sheet.meta.andrat) : '', sidor: sheet.meta.sidor === 2 ? 2 : 1,
      subject: subjectView(s), ak: sheet.ak, ak_namn: gradeLabel(sheet.ak), young: ['F', '1', '2', '3'].includes(sheet.ak),
      band: ['F', '1'].includes(sheet.ak) ? 'f-1' : Number(sheet.ak) <= 3 ? '2-3' : Number(sheet.ak) <= 6 ? '4-6' : '7-9',
      unit: { id: u.id, titel: u.titel, path: u.path }, grade: { ak: sheet.ak, namn: gradeLabel(sheet.ak), path: gradePath(s, sheet.ak) },
      number: { index: u.blad.indexOf(sheet) + 1, of: u.blad.length, written: written.indexOf(sheet) + 1, written_of: written.length },
      mal: goals, laroplan: curriculumLines(sheet), kallor: sources, faktakoll: sheet.meta.faktakoll ? String(sheet.meta.faktakoll) : '',
      parts: r.parts, facit: r.facit, generators: r.generators.length, figures: r.figures, unknown: r.unknown,
      path: sheet.path, file: `server/content/stigen/${sheet.file}`,
    };
  }

  function sheetPage(sheet) {
    const u = units.get(sheet.unit);
    const s = byCode.get(sheet.amne);
    if (!sheet.written) {
      return { kind: 'planned', status: 404, noindex: true, path: sheet.path, title: `${sheet.titel} – planerat blad`, description: '',
        h1: sheet.titel, lead: 'Det här bladet står i planen men är inte skrivet än.', sheet: sheetLine(sheet), unit: { id: u.id, titel: u.titel, path: u.path }, subject: subjectView(s) };
    }
    const m = sheetModel(sheet);
    const subject = encodeURIComponent(`Fel på bladet ${sheet.id} (version ${m.version})`);
    const body = encodeURIComponent(`Blad: ${sheet.id} – ${sheet.titel} (version ${m.version})\n${siteUrl}${sheet.path}\n\nVad är fel?\n\n`);
    return {
      kind: 'sheet', status: 200, path: sheet.path,
      title: `${sheet.titel} – ${lc(m.typ_namn)} i ${lc(s.namn)}, ${sheet.ak === 'F' ? 'förskoleklass' : `åk ${sheet.ak}`}`,
      description: `${m.typ_namn} att skriva ut: ${sheet.titel} (${lc(s.namn)}, ${lc(gradeLabel(sheet.ak))}, arbetsområdet ${u.titel}).${m.mal.length ? ` Mål: ${m.mal.map((g) => g.text).join(' ')}` : ''} Med facit på egen sida. Gratis, utan inloggning.`.slice(0, 300),
      h1: sheet.titel, lead: `${m.typ_namn} · ${s.namn} · ${gradeLabel(sheet.ak)} · ${u.titel}`,
      sheet: m, ...neighbours(sheet.id),
      report: { label: 'Rapportera fel på bladet', href: `mailto:info@skolappar.org?subject=${subject}&body=${body}`, text: `Skriv till info@skolappar.org och nämn bladets id: ${sheet.id}.` },
      paper: 'Ingenting sparas om någon elev. Rutan vid målet och ansiktena högst upp fyller eleven i på papperet.',
    };
  }

  // ---------- addresses ----------

  /** Every address there is (for the sitemap and the tests); booklets and planned sheets are not among them. */
  function paths() {
    const out = [STIGEN_BASE, `${STIGEN_BASE}/tackning`];
    for (const s of subjects) {
      if (!s.planned) continue;
      out.push(s.path);
      for (const y of s.years.values()) {
        out.push(gradePath(s, y.ak));
        for (const u of y.units) { out.push(u.path); for (const b of u.blad) if (b.written) out.push(b.path); }
      }
    }
    return out;
  }

  /** The page at this path: a model, {status: 301, location} or null. */
  function page(path) {
    const p = String(path).replace(/\/+$/, '');
    if (p === STIGEN_BASE) return overviewPage();
    if (!p.startsWith(`${STIGEN_BASE}/`)) return null;
    const [a, b, c, ...rest] = p.slice(STIGEN_BASE.length + 1).split('/');
    if (rest.length) return null;
    if (a === 'tackning' && b === undefined) return coveragePage();
    if (a === 'enhet' && b) {
      if (c !== undefined && c !== 'hafte') return null;
      const u = units.get(b);
      if (!u) return units.has(b.toUpperCase()) ? { status: 301, location: `${STIGEN_BASE}/enhet/${b.toUpperCase()}${c ? '/hafte' : ''}` } : null;
      return unitPage(u, { booklet: c === 'hafte' });
    }
    if (a === 'blad' && b && c === undefined) {
      const sheet = sheets.get(b);
      if (!sheet) return sheets.has(b.toUpperCase()) ? { status: 301, location: `${STIGEN_BASE}/blad/${b.toUpperCase()}` } : null;
      return sheetPage(sheet);
    }
    if (a === 'enhet' || a === 'blad') return null;
    const s = bySlug.get(a);
    if (!s) {
      const other = byCode.get(a.toUpperCase()) || bySlug.get(subjectSlug(a)) || (curriculum?.subjectCode(a) ? byCode.get(curriculum.subjectCode(a)) : null);
      return other ? { status: 301, location: `${other.path}${b ? `/${b}` : ''}` } : null;
    }
    if (c !== undefined) return null;
    if (b === undefined) return subjectPage(s);
    const m = /^ak-([f1-9])$/.exec(b);
    if (!m) {
      const loose = /^(?:ak|åk|arskurs)?-?([fF1-9])$/.exec(b);
      return loose ? { status: 301, location: gradePath(s, loose[1].toUpperCase()) } : null;
    }
    return gradePage(s, m[1].toUpperCase());
  }

  // ---------- for agents (MCP) ----------

  /** The plan: every subject in short, or one subject (optionally one grade or one unit) in full. */
  function plan({ subject, grade, unit } = {}) {
    if (unit) {
      const u = units.get(String(unit).toUpperCase());
      return u ? { unit: unitDetail(u) } : null;
    }
    if (!subject) {
      return { subjects: subjects.map((s) => ({ kod: s.kod, namn: s.namn, arskurser: s.ak, planerat: s.planned, ...(s.planned ? { ide: s.ide, blad: tally(count(s.sheets)), enheter: [...s.years.values()].reduce((n, y) => n + y.units.length, 0) } : {}) })) };
    }
    const code = String(subject).toUpperCase();
    const s = byCode.get(code) || bySlug.get(subjectSlug(subject)) || (curriculum?.subjectCode(subject) ? byCode.get(curriculum.subjectCode(subject)) : null);
    if (!s) return null;
    const years = [...s.years.values()].filter((y) => !grade || y.ak === String(grade).toUpperCase());
    return {
      subject: { kod: s.kod, namn: s.namn, arskurser: s.ak, planerat: s.planned, ide: s.ide, laroplan: s.laroplan },
      arskurser: years.map((y) => ({ ak: y.ak, oversikt: y.oversikt, milstolpar: y.milstolpar, path: gradePath(s, y.ak), enheter: y.units.map(unitDetail) })),
    };
  }

  /** One sheet for an agent: where its file is, what the plan says, and the file itself when it is written. */
  function blad(id) {
    const sheet = sheets.get(String(id).toUpperCase());
    if (!sheet) return null;
    const u = units.get(sheet.unit);
    const r = sheet.written ? render(sheet) : null;
    return {
      id: sheet.id, titel: sheet.titel, typ: sheet.typ, status: sheet.status, written: sheet.written,
      file: `server/content/stigen/${sheet.file}`, ...(sheet.written ? { url: `${siteUrl}${sheet.path}` } : {}),
      unit: { id: u.id, titel: u.titel, amne: u.amne, ak: u.ak, laroplan: u.laroplan, mal: u.mal, missuppfattningar: u.missuppfattningar },
      mal: sheet.mal.map((g) => u.mal.find((x) => x.id === g)).filter(Boolean),
      order: { index: u.blad.indexOf(sheet) + 1, of: u.blad.length, before: u.blad[u.blad.indexOf(sheet) - 1]?.id || null, after: u.blad[u.blad.indexOf(sheet) + 1]?.id || null },
      ...(sheet.written ? {
        meta: sheet.meta, source: sourceOf(sheet),
        open: { rita: r.figures.filter((f) => f.rita).map((f) => ({ figure: f.caption, rita: f.rita })), faktakoll: sheet.meta.faktakoll || null, unknown_blocks: r.unknown.filter((b) => !KNOWN_BLOCKS.includes(b)) },
      } : {}),
    };
  }

  if (problems.length) log.warn?.(`stigen: ${problems.length} problem(s) in the files – run node scripts/stigen-check.mjs`);

  /**
   * Look through every written sheet for figures still to draw and count the coverage in the background, a slice at a time, so the first visitor of
   * /stigen/tackning does not wait for thousands of sheets (and the server never stops answering while it works).
   * The timers do not keep the process alive.
   */
  function warm({ slice = 15 } = {}) {
    const todo = [...sheets.values()].filter((b) => b.written && !figuresOf.has(b.id));
    let at = 0;
    const step = () => {
      for (const end = Math.min(at + slice, todo.length); at < end; at++) figureLines(todo[at]);
      if (at < todo.length) setTimeout(step, 0).unref?.();
      else coveragePage();
    };
    setTimeout(step, 0).unref?.();
  }

  return {
    subjects: () => subjects.map((s) => ({ ...subjectView(s), ak: s.ak, planned: s.planned })),
    timeline: (subject) => { const s = byCode.get(String(subject).toUpperCase()) || bySlug.get(subject); return s ? [...s.years.values()].map((y) => yearSummary(s, y)) : null; },
    unit: (id) => { const u = units.get(id); return u ? unitDetail(u) : null; },
    sheet: (id) => { const b = sheets.get(id); return b?.written ? sheetModel(b) : null; },
    sheetIds: ({ written = true } = {}) => [...sheets.values()].filter((b) => !written || b.written).map((b) => b.id),
    unitIds: () => [...units.keys()],
    neighbours, unitsForPoint, unitsForArea, coverageRows, problems: () => problems,
    plan, blad, paths, page, warm,
  };
}

// ---------- the same models as HTML, for search engines and link previews ----------

const link = (path, text) => (path ? `<a href="${esc(path)}">${esc(text)}</a>` : esc(text));
const quote = (text) => `<blockquote>${esc(text)}</blockquote>`;
const cite = (ref) => (ref ? `<p><cite>${esc(ref.label)} (${esc(ref.regulation)})</cite></p>` : '');
const sheetItem = (b) => `<li>${b.written ? link(b.path, b.titel) : esc(b.titel)} – ${esc(lc(b.typ_namn))}, ${esc(lc(b.status_namn))} (${esc(b.id)})</li>`;
const counts = (c) => `${c.skrivna} av ${c.totalt} blad skrivna${c.granskade ? `, ${c.granskade} granskade` : ''}`;

/** The text of a page model for #root. Words of the curriculum stand in <blockquote>, exact. */
export function stigenHtml(m) {
  let out = `<h1>${esc(m.h1)}</h1><p>${esc(m.lead)}</p>`;
  if (m.kind === 'overview') {
    out += `<p>${esc(m.kotten)}</p><p>${esc(m.aim)} ${link(m.coverage.path, m.coverage.label)}</p><p>${esc(m.feedback.text)} <a href="${esc(m.feedback.href)}">${esc(m.feedback.label)}</a></p><p>${esc(m.draft)}</p><p>${esc(m.paper)}</p>`;
    out += m.subjects.map((s) => `<h2>${link(s.planned ? s.path : null, s.namn)}</h2><p>${s.cells.filter(Boolean).map((c) => (c.path ? `${link(c.path, c.ak === 'F' ? 'Förskoleklass' : `Åk ${c.ak}`)} (${c.enheter} enheter, ${c.skrivna} av ${c.totalt} blad skrivna)` : `${c.ak === 'F' ? 'Förskoleklass' : `Åk ${c.ak}`} (ingen plan än)`)).join(' · ')}</p>`).join('');
  } else if (m.kind === 'subject') {
    if (m.ide) out += `<p>${esc(m.ide)}</p>`;
    for (const y of m.years) {
      out += `<h2>${link(y.path, y.namn)}</h2><p>${esc(y.oversikt)}</p><p>${y.enheter} arbetsområden, ${y.veckor} veckor, ${counts(y.blad)}.</p>`;
      if (y.milstolpar.length) out += `<ul>${y.milstolpar.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
      out += `<ol>${y.units.map((u) => `<li>${link(u.path, u.titel)}</li>`).join('')}</ol>`;
    }
    if (m.laroplan_path) out += `<p>${link(m.laroplan_path, `Vad säger läroplanen om ${lc(m.subject.namn)}?`)}</p>`;
    out += `<p>${link(STIGEN_BASE, 'Hela Stigen')}</p>`;
  } else if (m.kind === 'grade') {
    out += `<p>${esc(m.which)}</p>`;
    if (m.milstolpar.length) out += `<h2>Milstolpar</h2><ul>${m.milstolpar.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    if (m.criteria?.text) out += `<h3>${esc(m.criteria.heading)}</h3>${cite(m.criteria.ref)}${m.criteria.text.map(quote).join('')}<p>${esc(m.criteria.explanation)}</p>`;
    if (m.criteria?.none) out += `<p>${esc(m.criteria.none)}</p>`;
    out += '<h2>Arbetsområden i ordning</h2>';
    for (const u of m.units) {
      out += `<h3>${link(u.path, u.titel)}</h3><p>${[u.weeks ? `Vecka ${u.weeks.from}–${u.weeks.to}` : '', u.termin_namn ? `${u.termin_namn}terminen` : '', counts(u.blad)].filter(Boolean).map(esc).join(' · ')}</p>`;
      out += `<ul>${u.mal.map((g) => `<li>${esc(g.text)}</li>`).join('')}</ul>`;
      if (u.laroplan.some((p) => p.text)) out += cite(u.ref) + u.laroplan.filter((p) => p.text).map((p) => quote(p.text)).join('');
    }
    out += `<p>${[m.prev && link(m.prev.path, m.prev.namn), link(m.subject.path, `${m.subject.namn} F–9`), m.next && link(m.next.path, m.next.namn), m.laroplan_path && link(m.laroplan_path, 'Vad säger läroplanen?')].filter(Boolean).join(' · ')}</p>`;
  } else if (m.kind === 'unit' || m.kind === 'booklet') {
    const u = m.unit;
    out += `<p>${link(m.subject.path, m.subject.namn)} · ${link(m.grade.path, m.grade.namn)} · arbetsområde ${m.number.index} av ${m.number.of}</p>`;
    out += `<h2>Mål</h2><ul>${u.mal.map((g) => `<li>${esc(g.text)}</li>`).join('')}</ul><p>${esc(m.paper)}</p>`;
    if (u.forkunskaper.length) out += `<h2>Förkunskaper</h2><ul>${u.forkunskaper.map((p) => `<li>${link(p.path, p.titel || p.id)}</li>`).join('')}</ul>`;
    out += `<h2>Bladen i ordning</h2><ol>${u.blad.map(sheetItem).join('')}</ol>`;
    if (u.missuppfattningar.length) out += `<h2>Vanliga missuppfattningar</h2><ul>${u.missuppfattningar.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    if (u.laroplan.some((p) => p.text)) out += `<h2>Läroplanen</h2>${cite(u.ref)}${u.laroplan.filter((p) => p.text).map((p) => quote(p.text)).join('')}<p>${esc(m.which)}</p>`;
  } else if (m.kind === 'sheet') {
    const s = m.sheet;
    out += `<p>${link(s.subject.path, s.subject.namn)} · ${link(s.grade.path, s.grade.namn)} · ${link(s.unit.path, s.unit.titel)} · blad ${s.number.index} av ${s.number.of} · ${esc(s.id)}, version ${s.version}</p>`;
    if (s.draft) out += `<p><strong>${esc(s.draft)}.</strong></p>`;
    if (s.mal.length) out += `<ul>${s.mal.map((g) => `<li>${esc(g.text)}</li>`).join('')}</ul>`;
    out += `<article>${s.parts.filter((p) => p.kind === 'html').map((p) => p.html.replace(/<p class="sg-screen">.*?<\/p>/g, '')).join('')}</article>`;
    out += `<p>${[m.prev && link(m.prev.path, `Förra bladet: ${m.prev.titel}`), m.next && link(m.next.path, `Nästa blad: ${m.next.titel}`)].filter(Boolean).join(' · ')}</p>`;
  } else if (m.kind === 'planned') {
    out += `<p>${link(m.unit.path, m.unit.titel)}</p>`;
  } else if (m.kind === 'coverage') {
    const t = m.totals;
    out += `<p>${t.totalt || 0} blad i planerna: ${t.skrivna || 0} skrivna, ${t.granskade || 0} granskade, ${t.utprovade || 0} utprovade i klass.</p>`;
    out += `<table><thead><tr><th>Ämne</th><th>Årskurs</th><th>Enheter</th><th>Planerade</th><th>Skrivna</th><th>Granskade</th><th>Utprovade</th></tr></thead><tbody>${m.rows.map((r) => `<tr><td>${esc(r.amne_namn)}</td><td>${link(r.path, r.ak_namn)}</td><td>${r.enheter}</td><td>${r.totalt}</td><td>${r.skrivna}</td><td>${r.granskade}</td><td>${r.utprovade}</td></tr>`).join('')}</tbody></table>`;
    if (m.subjects_without_plan.length) out += `<p>Ämnen utan plan än: ${m.subjects_without_plan.map((s) => esc(s.namn)).join(', ')}.</p>`;
    out += `<p>${link(STIGEN_BASE, 'Hela Stigen')}</p>`;
  }
  return out;
}

export { partsText };
