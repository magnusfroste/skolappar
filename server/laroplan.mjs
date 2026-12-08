// "Vad ska man kunna?" (/vad-ska-man-kunna…): what the curriculum says per subject and grade, for parents,
// pupils and teachers. One model per page, built here from the stored curriculum (server/curriculum.mjs);
// the server renders it as HTML for search engines (html() below) and the page in the browser gets the
// same model from GET /api/laroplan. Three layers that never mix:
//   quote        – the curriculum's own words, exactly as stored, with where they stand (a test checks it)
//   explanation  – ours, marked as ours: a word explained (server/content/laroplan-ordlista.json), how to read a box
//   to do        – apps in the catalogue linked to the same points, and a Bladverket sheet where there is one
// The curriculum gives content per stage, never per grade: a grade page shows its stage and says so. Nothing
// here names the curriculum or its last term – that is data (curriculum.meta, curriculum.change).
import { readFileSync } from 'node:fs';
import { escapeHtml as esc } from './http.mjs';
import { stageGrades, stageLabel, subjectSlug } from './curriculum.mjs';
import { SHEET_TEMPLATES } from './content/bladverket.mjs';

export const LAROPLAN_BASE = '/vad-ska-man-kunna';
export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const glossary = JSON.parse(readFileSync(new URL('./content/laroplan-ordlista.json', import.meta.url), 'utf8')).terms;

// What people call a subject when they search ("matte"), where it differs from the syllabus' name.
const CASUAL = { MA: 'matte', IDH: 'idrott och hälsa', HKK: 'hem- och konsumentkunskap', SVA: 'svenska som andraspråk' };
// Old or everyday addresses that lead to the subject's page.
const ALIASES = { matte: 'matematik', idrott: 'idrott-och-halsa', hemkunskap: 'hem-och-konsumentkunskap', sva: 'svenska-som-andrasprak', so: null, no: null };

const TALK = [
  'Vilka delar av det här arbetar klassen med den här terminen?',
  'Vad har gått bra för mitt barn, och vad behöver mitt barn öva mer på?',
  'Hur märker du att mitt barn har förstått – vad tittar du efter?',
  'Vad kan vi göra hemma som hjälper, och hur mycket är lagom?',
  'Behöver mitt barn något stöd i skolan just nu, och hur ser det i så fall ut?',
  'Vad kommer klassen att arbeta med härnäst?',
];

const lc = (s) => s.toLocaleLowerCase('sv');
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} och ${items[items.length - 1]}`);

export function createLaroplan({ curriculum, store, stigen = null }) {
  const meta = curriculum.meta;
  const change = curriculum.change;
  const subjects = curriculum.subjects().map((s) => ({ ...s, casual: CASUAL[s.code] || lc(s.name) }));
  const bySlug = new Map(subjects.map((s) => [s.slug, s]));
  const gradePath = (s, g) => `${LAROPLAN_BASE}/${s.slug}/ak-${g}`;
  const subjectPath = (s) => `${LAROPLAN_BASE}/${s.slug}`;

  /** Every address there is (for the sitemap and the tests). */
  const paths = () => [LAROPLAN_BASE, `${LAROPLAN_BASE}/2028`, ...subjects.flatMap((s) => [subjectPath(s), ...GRADES.map((g) => gradePath(s, g))])];

  const about = (s) => {
    const r = s ? curriculum.purpose(s.code).ref : null;
    return {
      short: meta.short, name: meta.name, regulation: r ? r.regulation : meta.regulation, version: r ? r.version : meta.version,
      modified: r ? r.modified : meta.modified, valid: meta.valid?.text || '', valid_short: meta.valid?.short || '',
      publisher: meta.source.publisher, fetched: meta.source.fetched, url: change.current_source?.url || meta.source.documentation,
    };
  };
  // the box about what replaces this curriculum – on every page, from data, with the day the facts were read
  const changeBox = () => (change.replaces === meta.id ? {
    title: 'Hösten 2028 ändras det här', points: change.summary, checked: change.checked,
    path: `${LAROPLAN_BASE}/2028`, source: change.sources.tioarig,
  } : null);

  const listed = () => store.listPublicApps({ sort: 'recommended' });
  const appsFor = (apps, areaId) => {
    const hits = apps.filter((a) => (a.curriculum || []).some((p) => p.area_id === areaId));
    return { count: hits.length, more: `/apps?lgr=${encodeURIComponent(areaId)}`, apps: hits.slice(0, 4).map((a) => ({ id: a.id, slug: a.slug, title: a.title, description: a.description || '', image_url: a.image_url || null, categories: (a.categories || []).map((c) => ({ type: c.type, slug: c.slug, name: c.name, color: c.color })) })) };
  };
  const sheetsFor = (area, stage, grade) => SHEET_TEMPLATES
    .filter((t) => t.grades.includes(grade) && (t.lgr[stage] || []).some((id) => id.startsWith(`${area.id}.`)))
    .map((t) => ({ id: t.id, title: t.title, subtitle: t.subtitle, path: `/bladverket/${t.id}?ak=${grade}` }));

  /** Our word explanations for an area's points: each term once per page, beside the first point that has it. */
  function explain(s, areas) {
    const used = new Set();
    for (const a of areas) {
      for (const p of a.points) {
        const hay = `${lc(p.text)} `;
        const found = glossary.filter((g) => (!g.subjects || g.subjects.includes(s.code)) && !used.has(g.term) && g.match.some((m) => hay.includes(m)));
        for (const g of found) used.add(g.term);
        if (found.length) p.explain = found.map((g) => ({ term: g.term, text: g.text }));
      }
    }
  }

  /** What is assessed for a grade: the criteria at the end of its stage (and åk 1 where a subject has them). */
  function assessed(s, grade, stage) {
    const end = stageGrades(stage).at(-1);
    const years = s.criteria_years.map(Number).filter((y) => y >= grade && y <= end);
    const stageWord = stageLabel(stage, 'åk');
    if (!years.length) {
      const next = s.criteria_years.map(Number).find((y) => y > end);
      return {
        heading: `Vad bedöms i ${stageWord}?`, blocks: [],
        none: `I ${lc(s.name)} har läroplanen inga kriterier för slutet av årskurs ${end}. Första gången kunskaperna bedöms mot läroplanens kriterier är i slutet av årskurs ${next}.`,
        next: { grade: next, path: `${gradePath(s, next)}#bedoms`, label: `Det här bedöms i slutet av åk ${next}` },
      };
    }
    const blocks = years.map((year) => {
      const all = curriculum.criteria(s.code, { year });
      const steps = all.filter((c) => c.step);
      if (!steps.length) {
        return {
          year, kind: 'single', heading: all[0].heading, ref: all[0].ref, text: all[0].text,
          explanation: `Här finns bara en nivå: texten beskriver vad som räknas som godtagbara kunskaper när årskurs ${year} är slut. I årskurs 1–3 sätts inga betyg.`,
        };
      }
      const levels = ['E', 'C', 'A'].map((step) => steps.find((c) => c.step === step)).filter(Boolean)
        .map((c) => ({ step: c.step, heading: c.heading, text: c.text, emphasis: c.emphasis, ref: c.ref }));
      const between = ['D', 'B'].map((step) => steps.find((c) => c.step === step)).filter(Boolean).map((c) => ({ step: c.step, text: c.text.join(' '), ref: c.ref }));
      // the first place where the words in bold differ between the levels
      const n = Math.min(...levels.map((l) => l.emphasis.length));
      let at = 0;
      while (at < n - 1 && new Set(levels.map((l) => l.emphasis[at])).size < levels.length) at += 1;
      const words = n > 0 && new Set(levels.map((l) => l.emphasis[at])).size === levels.length ? levels.map((l) => `”${l.emphasis[at]}” för ${l.step}`) : [];
      return {
        year, kind: 'levels', heading: `Betygskriterier i slutet av årskurs ${year}`, ref: { ...levels[0].ref, id: `${s.code}.kriterier.${year}`, step: undefined, label: `${meta.short}, kursplanen i ${lc(s.name)}, betygskriterier i slutet av årskurs ${year}` },
        levels, between,
        explanation: `Texterna för ${list(levels.map((l) => l.step))} är uppbyggda på samma sätt. Det som skiljer nivåerna åt är orden i fetstil${words.length ? ` – till exempel ${list(words)}` : ''}.` +
          (grade < year ? ` Kriterierna beskriver vad som bedöms när årskurs ${year} är slut, inte vad som krävs i årskurs ${grade}.` : ''),
      };
    });
    return { heading: `Det här bedöms i slutet av åk ${years.at(-1)}`, blocks };
  }

  function gradePage(s, grade) {
    const stage = curriculum.stageFor(s.code, grade);
    if (!stage) return null;
    const c = curriculum.content(s.code, stage);
    const apps = listed();
    // Stigen's units that take up the area, anywhere in the stage (which grade a unit sits in is Stigen's choice)
    const areas = c.areas.map((a) => ({ ...a, points: a.points.map((p) => ({ ...p })), ...appsFor(apps, a.id), sheets: sheetsFor(a, stage, grade), units: stigen?.unitsForArea(a.id) || [] }));
    explain(s, areas);
    const span = stageLabel(stage, 'åk');
    const a = assessed(s, grade, stage);
    const others = stageGrades(stage).filter((g) => g !== grade);
    return {
      kind: 'grade', status: 200, path: gradePath(s, grade),
      title: `Vad ska man kunna i ${s.casual} i åk ${grade}?`,
      description: `Det här säger läroplanen (${meta.short}) om ${lc(s.name)} i årskurs ${grade}: det centrala innehållet för ${span} och vad som bedöms – ordagrant, med källa, förklarat och med något att öva med.`,
      h1: `Vad ska man kunna i ${s.casual} i åk ${grade}?`,
      lead: `Läroplanen anger vad undervisningen i ${lc(s.name)} ska ta upp i ${stageLabel(stage)}${a.blocks.length ? ` och vad som bedöms i slutet av årskurs ${a.blocks.at(-1).year}` : ''}. Här står det ordagrant, med källa – och vad ni kan öva med.`,
      subject: { code: s.code, name: s.name, slug: s.slug, casual: s.casual, path: subjectPath(s) },
      grade, stage: { id: stage, label: span, grades: stageGrades(stage) },
      about: about(s),
      content: { heading: `Det här säger läroplanen för ${span}`, ref: c.ref, areas },
      assessed: a,
      which: {
        heading: 'I vilken årskurs?',
        text: [
          `Läroplanen säger inte vad som hör till just årskurs ${grade}. Den anger vad undervisningen ska ta upp någon gång under ${stageLabel(stage)} – ordningen och takten bestämmer läraren och skolan.`,
          `Därför visar den här sidan samma innehåll som sidorna för åk ${list(others.map(String))}. Fråga läraren hur er skola har lagt upp det.`,
        ],
      },
      talk: {
        heading: 'Inför utvecklingssamtalet',
        intro: `Frågor att ta med till läraren om ${lc(s.name)}. De passar alla barn – skriv ut dem och anteckna svaren.`,
        questions: TALK,
      },
      change: changeBox(),
      nav: {
        grades: GRADES.map((g) => ({ grade: g, path: gradePath(s, g), current: g === grade })),
        subjects: subjects.map((x) => ({ name: x.name, path: gradePath(x, grade), current: x.code === s.code })),
      },
    };
  }

  function subjectPage(s) {
    const p = curriculum.purpose(s.code);
    const graded = [...new Set(curriculum.criteria(s.code).filter((c) => c.step).map((c) => c.year))];
    return {
      kind: 'subject', status: 200, path: subjectPath(s),
      title: `Vad ska man kunna i ${s.casual}? Årskurs 1–9`,
      description: `${s.name} från årskurs 1 till 9 enligt läroplanen (${meta.short}): syftet med ämnet och hur innehållet växer från stadium till stadium – ordagrant, med källa.`,
      h1: `Vad ska man kunna i ${s.casual}?`,
      lead: `Så här beskriver läroplanen ${lc(s.name)} från årskurs 1 till 9: varför ämnet finns, och vad undervisningen ska ta upp i varje stadium.`,
      subject: { code: s.code, name: s.name, slug: s.slug, casual: s.casual, path: subjectPath(s) },
      about: about(s),
      purpose: { heading: `Varför läser man ${lc(s.name)}?`, ref: p.ref, description: p.description, text: p.text, goals_intro: p.goals_intro, goals: p.goals,
        explanation: 'De här punkterna kallas ofta förmågor. De gäller hela grundskolan och är samma i alla årskurser.' },
      progression: {
        heading: 'Så växer ämnet från stadium till stadium',
        explanation: 'Läroplanen anger innehållet per stadium, inte per årskurs. Läs en rad i taget för att se hur samma område byggs på.',
        stages: s.stages.map((stage) => {
          const c = curriculum.content(s.code, stage);
          return { id: stage, label: stageLabel(stage, 'Åk'), ref: c.ref, grades: stageGrades(stage).map((g) => ({ grade: g, path: gradePath(s, g) })), areas: c.areas };
        }),
      },
      assessed: {
        heading: 'När bedöms kunskaperna?',
        text: `Läroplanen har kriterier för slutet av årskurs ${list(s.criteria_years)}. Betygskriterier (E–A) finns för årskurs ${list(graded)}.`,
        links: s.criteria_years.map((y) => ({ label: `Det här bedöms i slutet av åk ${y}`, path: `${gradePath(s, Number(y))}#bedoms` })),
      },
      change: changeBox(),
      nav: { grades: GRADES.map((g) => ({ grade: g, path: gradePath(s, g), current: false })), subjects: subjects.map((x) => ({ name: x.name, path: subjectPath(x), current: x.code === s.code })) },
    };
  }

  function overviewPage() {
    return {
      kind: 'overview', status: 200, path: LAROPLAN_BASE,
      title: 'Vad ska man kunna? Läroplanen per ämne och årskurs',
      description: `Vad ska man kunna i matte i åk 3, i svenska i åk 6 eller i engelska i åk 9? Läroplanen (${meta.short}) för ${subjects.length} ämnen i årskurs 1–9: ordagrant, med källa, förklarat – och med appar och arbetsblad att öva med.`,
      h1: 'Vad ska man kunna?',
      lead: 'Välj ämne och årskurs. Du får se vad läroplanen säger – ordagrant och med källa – vad som bedöms, och något att öva med.',
      about: about(null),
      layers: [
        { title: 'Det här säger läroplanen', text: 'Det centrala innehållet, citerat ord för ord från Skolverket.' },
        { title: 'Det här bedöms', text: 'Kriterierna i slutet av årskurs 3, 6 och 9 – E, C och A bredvid varandra.' },
        { title: 'Något att göra', text: 'Appar ur katalogen som tränar samma sak, och arbetsblad att skriva ut.' },
      ],
      honest: 'Läroplanen anger innehåll per stadium (åk 1–3, 4–6 och 7–9), inte per årskurs. Vad som görs i vilken årskurs bestämmer läraren och skolan – det står på varje sida.',
      subjects: subjects.map((s) => ({ code: s.code, name: s.name, path: subjectPath(s), grades: GRADES.map((g) => ({ grade: g, path: gradePath(s, g) })) })),
      change: changeBox(),
    };
  }

  function changePage() {
    if (change.replaces !== meta.id) return null;
    const src = (key) => change.sources[key];
    return {
      kind: 'change', status: 200, path: `${LAROPLAN_BASE}/2028`,
      title: 'Nya läroplaner och tioårig grundskola 2028 – vad gäller?',
      description: 'Hösten 2028 blir grundskolan tioårig, årskurserna får ett nummer högre, nya läroplaner börjar gälla och betygen blir 1–10. Det här är bestämt, det här är förslag – med källor hos Skolverket.',
      h1: 'Hösten 2028: tioårig grundskola och nya läroplaner',
      lead: 'Det här är vad som är känt, och vad som ännu inte är bestämt. Allt kommer från Skolverkets sidor – länkarna står vid varje stycke.',
      checked: change.checked,
      about: about(null),
      summary: change.summary,
      facts: change.facts.map((f) => ({ ...f, source: src(f.source) })),
      grades: { ...change.grades, source: src(change.grades.source) },
      proposal: { ...change.proposal, source: src(change.proposal.source), remiss: src('remiss') },
      sources: Object.values(change.sources),
      now: { text: meta.valid?.text || '', path: LAROPLAN_BASE, label: `Se vad dagens läroplan (${meta.short}) säger` },
    };
  }

  /** The page at this path: a model, {status: 301, location} or null. */
  function page(path) {
    const p = String(path).replace(/\/+$/, '');
    if (p === LAROPLAN_BASE) return overviewPage();
    if (!p.startsWith(`${LAROPLAN_BASE}/`)) return null;
    const [slug, grade, ...rest] = p.slice(LAROPLAN_BASE.length + 1).split('/');
    if (rest.length) return null;
    if (slug === '2028' && !grade) return changePage();
    const alias = ALIASES[slug] || (bySlug.has(subjectSlug(slug)) && subjectSlug(slug) !== slug ? subjectSlug(slug) : null);
    if (alias) return { status: 301, location: `${LAROPLAN_BASE}/${alias}${grade ? `/${grade}` : ''}` };
    const s = bySlug.get(slug);
    if (!s) return null;
    if (grade === undefined) return subjectPage(s);
    const m = /^ak-([1-9])$/.exec(grade);
    if (!m) {
      const loose = /^(?:ak|åk|arskurs)?-?([1-9])$/.exec(grade);   // /matematik/3, /matematik/ak3
      return loose ? { status: 301, location: gradePath(s, Number(loose[1])) } : null;
    }
    return gradePage(s, Number(m[1]));
  }

  return { paths, page, subjects: () => subjects };
}

// ---------- the same model as HTML, for search engines and link previews ----------

const quote = (text) => `<blockquote>${esc(text)}</blockquote>`;
const cite = (ref) => `<p><cite>${esc(ref.label)} (${esc(ref.regulation)})</cite></p>`;
const link = (path, text) => `<a href="${esc(path)}">${esc(text)}</a>`;
const aboutLine = (a) => `<p>Källa: ${esc(a.publisher)}, ${esc(a.name)} (${esc(a.short)}), ${esc(a.regulation)}. ${esc(a.valid)} ${link(a.url, `Läroplanen hos ${a.publisher}`)}</p>`;
const changeHtml = (c) => (c ? `<aside><h2>${esc(c.title)}</h2><ul>${c.points.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` +
  `<p>Uppgifterna är kontrollerade ${esc(c.checked)}. ${link(c.path, 'Läs mer om 2028')} · ${link(c.source.url, `${c.source.publisher}: ${c.source.title}`)}</p></aside>` : '');

/** The text of a page model for #root (headings, quotes in <blockquote>, links). */
export function laroplanHtml(m) {
  let out = `<h1>${esc(m.h1)}</h1><p>${esc(m.lead)}</p>`;
  if (m.kind === 'grade') {
    out += `<nav><p>${m.nav.grades.map((g) => (g.current ? `<strong>Åk ${g.grade}</strong>` : link(g.path, `Åk ${g.grade}`))).join(' · ')} · ${link(m.subject.path, `${m.subject.name} åk 1–9`)}</p></nav>`;
    out += `<h2>${esc(m.content.heading)}</h2>${cite(m.content.ref)}`;
    for (const a of m.content.areas) {
      out += `<h3>${esc(a.name)}</h3>${a.points.map((p) => quote(p.text) + (p.explain || []).map((e) => `<p>Det betyder: ${esc(e.text)}</p>`).join('')).join('')}`;
      if (a.apps.length) out += `<p>Öva med en app: ${a.apps.map((x) => link(`/app/${x.slug || x.id}`, x.title)).join(' · ')}</p>`;
      if (a.units?.length) out += `<p>Arbetsområden i Stigen: ${a.units.map((x) => link(x.path, `${x.titel} (${lc(x.ak_namn)})`)).join(' · ')}</p>`;
      if (a.sheets.length) out += `<p>Skriv ut ett blad: ${a.sheets.map((x) => link(x.path, `${x.title} (${x.subtitle})`)).join(' · ')}</p>`;
    }
    out += `<h2 id="bedoms">${esc(m.assessed.heading)}</h2>`;
    if (m.assessed.none) out += `<p>${esc(m.assessed.none)} ${link(m.assessed.next.path, m.assessed.next.label)}</p>`;
    for (const b of m.assessed.blocks) {
      out += `<h3>${esc(b.heading)}</h3>${cite(b.ref)}<p>${esc(b.explanation)}</p>`;
      if (b.kind === 'single') out += b.text.map(quote).join('');
      else {
        out += b.levels.map((l) => `<h4>Betyget ${esc(l.step)}</h4>${l.text.map(quote).join('')}`).join('');
        out += b.between.map((x) => `<h4>Betyget ${esc(x.step)}</h4>${quote(x.text)}`).join('');
      }
    }
    out += `<h2>${esc(m.which.heading)}</h2>${m.which.text.map((t) => `<p>${esc(t)}</p>`).join('')}`;
    out += `<h2>${esc(m.talk.heading)}</h2><p>${esc(m.talk.intro)}</p><ol>${m.talk.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>`;
    out += changeHtml(m.change) + aboutLine(m.about);
    out += `<p>Fler ämnen i åk ${m.grade}: ${m.nav.subjects.filter((s) => !s.current).map((s) => link(s.path, s.name)).join(' · ')}</p>`;
  } else if (m.kind === 'subject') {
    out += `<h2>${esc(m.purpose.heading)}</h2>${cite(m.purpose.ref)}${m.purpose.description.map(quote).join('')}`;
    out += `${quote(m.purpose.goals_intro)}<ul>${m.purpose.goals.map((g) => `<li>${quote(g)}</li>`).join('')}</ul><p>${esc(m.purpose.explanation)}</p>`;
    out += `<h2>${esc(m.progression.heading)}</h2><p>${esc(m.progression.explanation)}</p>`;
    for (const st of m.progression.stages) {
      out += `<h3>${esc(st.label)}</h3><p>${st.grades.map((g) => link(g.path, `Åk ${g.grade}`)).join(' · ')}</p>`;
      out += st.areas.map((a) => `<h4>${esc(a.name)}</h4>${a.points.map((p) => quote(p.text)).join('')}`).join('');
    }
    out += `<h2>${esc(m.assessed.heading)}</h2><p>${esc(m.assessed.text)}</p><p>${m.assessed.links.map((l) => link(l.path, l.label)).join(' · ')}</p>`;
    out += changeHtml(m.change) + aboutLine(m.about);
    out += `<p>Fler ämnen: ${m.nav.subjects.filter((s) => !s.current).map((s) => link(s.path, s.name)).join(' · ')}</p>`;
  } else if (m.kind === 'overview') {
    out += `<ul>${m.layers.map((l) => `<li><strong>${esc(l.title)}.</strong> ${esc(l.text)}</li>`).join('')}</ul><p>${esc(m.honest)}</p>`;
    out += m.subjects.map((s) => `<h2>${link(s.path, s.name)}</h2><p>${s.grades.map((g) => link(g.path, `Åk ${g.grade}`)).join(' · ')}</p>`).join('');
    out += changeHtml(m.change) + aboutLine(m.about);
  } else if (m.kind === 'change') {
    out += `<ul>${m.summary.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p>Uppgifterna är kontrollerade ${esc(m.checked)}.</p>`;
    for (const f of m.facts) {
      out += `<h2>${esc(f.title)}</h2>${f.text.map((t) => `<p>${esc(t)}</p>`).join('')}`;
      if (f.levels) out += `<ul>${f.levels.map((l) => `<li>${esc(l.grades)}: ${esc(l.name)}</li>`).join('')}</ul>`;
      out += `<p>Källa: ${link(f.source.url, `${f.source.publisher}: ${f.source.title}`)}</p>`;
    }
    out += `<h2>${esc(m.grades.title)}</h2><p>${esc(m.grades.intro)}</p><table><thead><tr>${m.grades.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` +
      `<tbody>${m.grades.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p>${esc(m.grades.note)}</p>`;
    out += `<h2>${esc(m.proposal.label)}</h2>${m.proposal.text.map((t) => `<p>${esc(t)}</p>`).join('')}<p>${link(m.proposal.remiss.url, `${m.proposal.remiss.publisher}: ${m.proposal.remiss.title}`)}</p>`;
    out += `<h2>Vad gäller nu?</h2><p>${esc(m.now.text)} ${link(m.now.path, m.now.label)}</p>`;
  }
  return out;
}
