// What the server puts into index.html for each address, so search engines, AI crawlers and
// link previews see the page without running JavaScript: its own title, description, canonical
// address, image and structured data, and its text (heading, article, list of apps) inside #root.
// React replaces the text when it starts. An address that is no page answers 404.
import { escapeHtml } from './http.mjs';
import { markdownToHtml, markdownText } from './markdown.mjs';
import { guideMarkdown, GUIDE_TITLE } from './guide.mjs';
import { landing } from './landing.mjs';
import { TERMS } from './mailings.mjs';
import { lessonCode, classModeOpen } from './klass.mjs';
import { SHEET_TEMPLATES, BLADVERKET_TITLE, BLADVERKET_SUBTITLE, BLADVERKET_DESCRIPTION, HAFTEN_TITLE, HAFTEN_SUBTITLE, HAFTEN_DESCRIPTION, HAFTEN_AREAS, CURRICULUM, curriculumPoint, gradeSpan, sheetTemplate } from './content/bladverket.mjs';

import { laroplanHtml, LAROPLAN_BASE } from './laroplan.mjs';
import { stigenHtml, STIGEN_BASE } from './stigen.mjs';
import { siffrorHtml, SIFFROR_PATH } from './siffror.mjs';

import { readFileSync } from 'node:fs';

// "För skolor" (/for-skolor): one Markdown file that the React page imports too, so the page and its
// prerendered text always say the same. Front matter: title, description, updated.
const forSchoolsText = readFileSync(new URL('./content/for-skolor.md', import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const forSchoolsHead = /^---\n([\s\S]*?)\n---\n/.exec(forSchoolsText);
const forSchoolsField = (key) => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(forSchoolsHead?.[1] || '')?.[1].trim() || '';
export const FOR_SCHOOLS = {
  title: forSchoolsField('title'), description: forSchoolsField('description'), updated: forSchoolsField('updated'),
  markdown: forSchoolsHead ? forSchoolsText.slice(forSchoolsHead[0].length).trim() : forSchoolsText,
};

const CATEGORY_SLUGS = { platforms: 'plattformar', tips: 'tips', learn: 'lara', inspiration: 'inspiration' };
const CATEGORY_TITLES = {
  platforms: 'Verktyg för att bygga med AI', tips: 'Tips & tricks', learn: 'Lär dig bygga med AI', inspiration: 'Inspiration',
};
const SLUG_CATEGORIES = Object.fromEntries(Object.entries(CATEGORY_SLUGS).map(([k, v]) => [v, k]));

/** The address of an article, with the Swedish category slug the site uses. */
export const resourcePath = (r) => `/resurser/${CATEGORY_SLUGS[r.category] || r.category}/${r.slug}`;

const SITE = 'Skolappar';
const fullTitle = (t) => (t ? `${t} | ${SITE}` : `${SITE} – pedagogiska appar av föräldrar för barn`);
const abs = (siteUrl, u) => (!u ? '' : u.startsWith('/') ? siteUrl + u : u);
const esc = escapeHtml;

function appList(apps, siteUrl, limit = 60) {
  return `<ul>${apps.slice(0, limit).map((a) => `<li><a href="${esc(`/app/${a.slug || a.id}`)}">${esc(a.title)}</a> – ${esc(a.description || '')}</li>`).join('')}</ul>`;
}

const STATIC = {
  '/apps': { title: 'Alla appar', description: 'Pedagogiska appar för barn, byggda av föräldrar – sortera på ämne, årskurs och Lgr22. Gratis, utan inloggning och utan reklam.' },
  '/tipsa': { title: 'Tipsa om en app', description: 'Har ni byggt en pedagogisk app? Tipsa Skolappar på en minut – en länk räcker.' },
  '/ideer': { title: 'Idéer till appar', description: 'Idéer till pedagogiska appar från föräldrar, lärare och barn – rösta fram nästa app eller bygg den själv.' },
  '/resurser': { title: 'Resurser', description: 'Guider för att bygga pedagogiska appar med AI: kom igång, tips, verktyg och inspiration.' },
  '/startmall': { title: 'Startmallen', description: 'En färdig liten skolapp där det svåra redan är löst: touch, återkoppling, ljud, uppläsning och belöning. Fri att använda.' },
  '/testa-din-app': { title: 'Testa din app', description: 'Kontrollera din app mot Skolappars byggguide innan du skickar in den.' },
  '/villkor': { title: 'Villkor', description: 'Villkoren för dig som skickar in en app till Skolappar: vad du lovar om appen, granskningen, mejlen vi skickar och dina uppgifter.' },
  '/rapportera': { title: 'Rapportera en app', description: 'Har du hittat en app med olämpligt innehåll, fel ämne eller ålder, eller som inte fungerar? Berätta för oss.' },
  '/klass': { title: 'Klassläget', description: 'Starta en lektion med Skolappars appar och se hur klassen gör – live, utan inloggning och utan att något om eleverna sparas.' },
  '/integritet': { title: 'Integritet', description: 'Hur Skolappar hanterar uppgifter: inga konton, inga cookies för spårning, ingen reklam.' },
};
const NOINDEX = /^\/(admin|min-sida|auth|reset-password|profil|ideer\/ny)(\/|$)/;

/**
 * The page at this path: {status, title, description, canonical, image, jsonLd[], body, noindex}.
 * status 404 when nothing lives there (the browser still gets the app, which shows "finns inte").
 */
export function pageFor(path, { store, siteUrl, laroplan, stigen, siffror }) {
  const p = path.replace(/\/+$/, '') || '/';
  const canonical = (x) => siteUrl + (x === '/' ? '/' : x);

  if (p === '/') {
    const apps = store.listPublicApps({ sort: 'recommended' });
    return {
      status: 200, canonical: canonical('/'), title: fullTitle(),
      description: 'Bygg appar med barnen – dela och inspireras. Med en AI-agent som hjälpreda. Gratis pedagogiska appar efter svensk läroplan, utan inloggning och utan reklam.',
      body: `<h1>Bygg appar med barnen – dela och inspireras</h1><p>Barnet har idén, ni bygger den med en AI-agent som hjälpreda. Sen hamnar den här, gratis för alla barn att spela. Efter svensk läroplan.</p>` +
        `<h2>Appar</h2>${appList(apps, siteUrl, 30)}<p><a href="/apps">Alla appar</a> · <a href="/bygg">Så bygger du</a> · <a href="/resurser">Resurser</a></p>` +
        `<p>För lärare: ${classModeOpen(store) ? '<a href="/klass">Klassläget</a> · ' : ''}<a href="/bladverket">Bladverket – arbetsblad med facit</a> · <a href="${STIGEN_BASE}">Stigen – studieplan F–9 med blad att skriva ut</a></p>`,
    };
  }

  const app = /^\/app\/([^/]+)$/.exec(p);
  if (app) {
    const a = store.getApp(app[1]);
    if (!a) return { status: 404, noindex: true };
    // the readable address is the one address: /app/<id> (and any other spelling) answers with a redirect
    if (a.slug && app[1] !== a.slug) return { status: 301, location: `/app/${a.slug}` };
    const subject = a.categories.find((c) => c.type === 'subject');
    const age = a.categories.find((c) => c.type === 'age');
    const desc = (a.description || a.long_description || '').slice(0, 300);
    const lgr = (a.curriculum || []).map((c) => `<li>${esc(`${c.subject_name} ${c.stage}: ${c.area}`)} – ${esc(c.text)}</li>`).join('');
    return {
      status: 200, canonical: canonical(`/app/${a.slug || a.id}`), title: fullTitle(a.title), description: desc,
      image: abs(siteUrl, a.image_url),
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'LearningResource', name: a.title, description: desc,
        url: canonical(`/app/${a.slug || a.id}`), inLanguage: 'sv-SE', isAccessibleForFree: true,
        learningResourceType: a.categories.find((c) => c.type === 'app_type')?.name,
        ...(subject ? { about: subject.name } : {}),
        ...(age ? { educationalLevel: age.name } : {}),
        ...(a.image_url ? { image: abs(siteUrl, a.image_url) } : {}),
        ...(a.creator_name ? { author: { '@type': 'Person', name: a.creator_name } } : {}),
        ...(a.source_url ? { isBasedOn: a.source_url } : {}),
        ...(a.curriculum?.length ? { educationalAlignment: a.curriculum.map((c) => ({
          '@type': 'AlignmentObject', alignmentType: 'teaches', educationalFramework: 'Lgr22', targetName: `${c.subject_name} ${c.stage}: ${c.area}`, targetDescription: c.text,
        })) } : {}),
      }],
      body: `<h1>${esc(a.title)}</h1><p>${esc(a.description || '')}</p>` +
        (a.long_description ? markdownToHtml(a.long_description, { headingOffset: 1 }) : '') +
        `<p>${[subject && `Ämne: ${esc(subject.name)}`, age && `Årskurs: ${esc(age.name)}`, a.creator_name && `Av ${esc(a.creator_name)}`].filter(Boolean).join(' · ')}</p>` +
        (a.source_url ? `<p>Öppen källkod: <a href="${esc(a.source_url)}" rel="noopener" target="_blank">Se källkoden</a></p>` : '') +
        (lgr ? `<h2>Lgr22</h2><ul>${lgr}</ul>` : '') + `<p><a href="${esc(a.url)}" rel="noopener">Spela ${esc(a.title)}</a></p>`,
    };
  }

  const land = /^\/appar\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(p);
  if (land) {
    const l = landing(store, land[1], land[2] || null);
    if (!l) return { status: 404, noindex: true };
    return {
      status: 200, canonical: canonical(l.path), title: fullTitle(l.title), description: l.description,
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: l.title, description: l.description, url: canonical(l.path),
        inLanguage: 'sv-SE',
        mainEntity: { '@type': 'ItemList', itemListElement: l.apps.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: canonical(`/app/${a.slug || a.id}`), name: a.title })) },
      }],
      body: `<h1>${esc(l.title)}</h1><p>${esc(l.intro)}</p>${appList(l.apps, siteUrl)}` +
        (l.curriculum.length ? `<h2>Det här tränar apparna i Lgr22</h2><ul>${l.curriculum.map((c) => `<li>${esc(c.name)}</li>`).join('')}</ul>` : '') +
        `<p>${[...l.related, ...l.other_subjects].map((r) => `<a href="${esc(r.path)}">${esc(r.title)}</a>`).join(' · ')}</p>`,
    };
  }

  const article = /^\/resurser\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(p);
  if (article) {
    const r = store.getResourceBySlug(article[2]);
    if (!r) {
      // a hidden or renamed article: where it went (setting resource_redirects, {slug: path})
      const moved = store.getSetting('resource_redirects')?.[article[2]];
      return typeof moved === 'string' && moved.startsWith('/')
        ? { status: 301, location: moved }
        : { status: 404, noindex: true };
    }
    if (resourcePath(r) !== p) return { status: 301, location: resourcePath(r) };   // /resurser/learn/x -> /resurser/lara/x
    const desc = r.excerpt || markdownText(r.content, 200);
    return {
      status: 200, canonical: canonical(resourcePath(r)), title: fullTitle(r.title), description: desc,
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'Article', headline: r.title, description: desc, inLanguage: 'sv-SE',
        datePublished: r.created_at, dateModified: r.updated_at, url: canonical(resourcePath(r)),
        author: { '@type': 'Organization', name: SITE }, publisher: { '@type': 'Organization', name: SITE },
      }],
      body: `<article><h1>${esc(r.title)}</h1>${markdownToHtml(String(r.content || '').replace(/^#\s+.*\n/, ''), { headingOffset: 1 })}</article>`,
    };
  }

  const category = /^\/resurser\/([a-z0-9-]+)$/.exec(p);
  if (category) {
    const cat = SLUG_CATEGORIES[category[1]] || (CATEGORY_SLUGS[category[1]] ? category[1] : null);
    if (!cat) return { status: 404, noindex: true };
    const list = store.listResources({ category: cat, withContent: false });
    return {
      status: 200, canonical: canonical(`/resurser/${CATEGORY_SLUGS[cat]}`), title: fullTitle(CATEGORY_TITLES[cat]),
      description: `${CATEGORY_TITLES[cat]} – ${list.length} guider om att bygga pedagogiska appar med AI.`,
      body: `<h1>${esc(CATEGORY_TITLES[cat])}</h1><ul>${list.map((r) => `<li><a href="${esc(resourcePath(r))}">${esc(r.title)}</a>${r.excerpt ? ` – ${esc(r.excerpt)}` : ''}</li>`).join('')}</ul>`,
    };
  }

  if (p === '/bygg') {
    const md = guideMarkdown();
    return {
      status: 200, canonical: canonical('/bygg'), title: fullTitle(GUIDE_TITLE),
      description: 'Guiden för dig som bygger en pedagogisk app, själv eller med en AI-agent: iPad och touch, tryggt för barn, pedagogik, läroplanen och en checklista.',
      body: markdownToHtml(md),
    };
  }

  if (p === '/resurser') {
    const list = store.listResources({ withContent: false });
    return {
      status: 200, canonical: canonical('/resurser'), title: fullTitle(STATIC['/resurser'].title), description: STATIC['/resurser'].description,
      body: `<h1>Resurser</h1><ul>${list.map((r) => `<li><a href="${esc(resourcePath(r))}">${esc(r.title)}</a>${r.excerpt ? ` – ${esc(r.excerpt)}` : ''}</li>`).join('')}</ul>`,
    };
  }

  if (p === '/apps') {
    const apps = store.listPublicApps({ sort: 'recommended' });
    return { status: 200, canonical: canonical('/apps'), title: fullTitle(STATIC['/apps'].title), description: STATIC['/apps'].description,
      body: `<h1>Alla appar</h1>${appList(apps, siteUrl, 200)}` };
  }

  if (p === '/villkor') {
    return { status: 200, canonical: canonical(p), title: fullTitle(STATIC[p].title), description: STATIC[p].description,
      body: `<article><p>Senast uppdaterade ${esc(TERMS.version)}</p>${markdownToHtml(TERMS.markdown)}</article>` };
  }

  // class mode: a lesson's pages are for one class only – never in a search engine
  if (p === '/k') return { status: 200, noindex: true, title: fullTitle('Gå med i lektionen'), description: 'Skriv koden som läraren visar.' };
  const lesson = /^\/(k|klass)\/([^/]+)$/.exec(p);
  if (lesson) {
    const l = lessonCode(lesson[2]) && store.getLesson(lesson[2]);
    if (!l) return { status: 404, noindex: true };
    return { status: 200, noindex: true, title: fullTitle(lesson[1] === 'k' ? 'Lektionens appar' : 'Klassläget'),
      description: 'En lektion i Skolappars klassläge.' };
  }
  if (siffror && p === SIFFROR_PATH) {
    // before the figures are opened in /admin the page works but is kept out of search engines
    const m = siffror.page();
    return { status: 200, ...(m.open ? { canonical: canonical(p) } : { noindex: true }), title: fullTitle(m.title), description: m.description, body: siffrorHtml(m) };
  }
  if (p === '/klass') {
    // before class mode is opened in /admin the page works but is kept out of search engines
    const open = classModeOpen(store);
    return { status: 200, ...(open ? { canonical: canonical(p) } : { noindex: true }), title: fullTitle(STATIC[p].title), description: STATIC[p].description,
      body: `<h1>Klassläget</h1><p>${esc(STATIC[p].description)}</p><p>Eleverna loggar inte in och lämnar inga uppgifter. Du ser bara hur klassen gör tillsammans – inte vem som gjort vad.</p>` };
  }
  // Bladverket: worksheets made in the browser from templates (src/lib/bladverket); the server gives each
  // template its own page text. /stenciler was the working name.
  const stencil = /^\/stenciler(\/.*)?$/.exec(p);
  if (stencil) return { status: 301, location: `/bladverket${stencil[1] || ''}` };
  if (p === '/bladverket') {
    return { status: 200, canonical: canonical(p), title: fullTitle(`${BLADVERKET_TITLE} – ${BLADVERKET_SUBTITLE}`), description: BLADVERKET_DESCRIPTION,
      body: `<h1>${esc(BLADVERKET_TITLE)} – ${esc(BLADVERKET_SUBTITLE)}</h1><p>${esc(BLADVERKET_DESCRIPTION)}</p>` +
        `<ul>${SHEET_TEMPLATES.map((t) => `<li><a href="/bladverket/${t.id}">${esc(t.title)}</a> – ${esc(t.subtitle)}, ${esc(gradeSpan(t))}</li>`).join('')}</ul>` +
        `<p><a href="/bladverket/haften">${esc(HAFTEN_TITLE)}</a> – ${esc(HAFTEN_SUBTITLE)}</p>` +
        `<p><a href="${STIGEN_BASE}">Stigen – studieplan från förskoleklass till åk 9 med blad att skriva ut</a></p>` };
  }
  // Häften: a whole work area as a planned booklet (the address carries the settings; the page is one)
  if (p === '/bladverket/haften') {
    return { status: 200, canonical: canonical(p), title: fullTitle(`${HAFTEN_TITLE} – ${HAFTEN_SUBTITLE}`), description: HAFTEN_DESCRIPTION,
      body: `<h1>${esc(HAFTEN_TITLE)} – ${esc(HAFTEN_SUBTITLE)}</h1><p>${esc(HAFTEN_DESCRIPTION)}</p>` +
        `<ul>${HAFTEN_AREAS.map((a) => `<li>${esc(sheetTemplate(a.area).title)}: ${a.grades.map((g) => `<a href="/bladverket/haften?omrade=${a.area}&amp;ak=${g}">häfte för åk ${g}</a>`).join(', ')}</li>`).join('')}</ul>` +
        `<p><a href="/bladverket">${esc(BLADVERKET_TITLE)}</a></p>` };
  }
  const sheet = /^\/bladverket\/([a-z-]+)$/.exec(p);
  if (sheet) {
    const t = sheetTemplate(sheet[1]);
    if (!t) return { status: 404, noindex: true };
    const points = Object.values(t.lgr).flat().map(curriculumPoint);
    return { status: 200, canonical: canonical(p), title: fullTitle(`${t.title} – arbetsblad för ${gradeSpan(t)}`),
      description: `Ett arbetsblad i matematik: ${t.title.toLocaleLowerCase('sv')} (${t.subtitle}), ${gradeSpan(t)}, tre nivåer, med facit. Gratis och utan inloggning.`,
      body: `<h1>${esc(t.title)} – ${esc(t.subtitle)}</h1><p>Arbetsblad för ${esc(gradeSpan(t))} i tre nivåer, med facit på egen sida. Alla tal och svar är gjorda av kod.</p>` +
        `<h2>Centralt innehåll (${esc(CURRICULUM.name)})</h2><ul>${points.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul><p><a href="/bladverket">${esc(BLADVERKET_TITLE)}</a></p>` };
  }
  // "Vad ska man kunna?": the curriculum per subject and grade (server/laroplan.mjs)
  if (laroplan && (p === LAROPLAN_BASE || p.startsWith(`${LAROPLAN_BASE}/`))) {
    const m = laroplan.page(p);
    if (!m) return { status: 404, noindex: true };
    if (m.status === 301) return { status: 301, location: m.location };
    const crumbs = [['Vad ska man kunna?', LAROPLAN_BASE], ...(m.subject ? [[m.subject.name, m.subject.path]] : []), ...(m.kind === 'grade' ? [[`Åk ${m.grade}`, m.path]] : []), ...(m.kind === 'change' ? [['2028', m.path]] : [])];
    return {
      status: 200, canonical: canonical(m.path), title: fullTitle(m.title), description: m.description,
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: canonical(path) })) }],
      body: laroplanHtml(m),
    };
  }
  // Stigen: the study plan F–9 and its sheets (server/stigen.mjs). A planned sheet has no page yet: 404.
  if (stigen && (p === STIGEN_BASE || p.startsWith(`${STIGEN_BASE}/`))) {
    const m = stigen.page(p);
    if (!m) return { status: 404, noindex: true };
    if (m.status === 301) return { status: 301, location: m.location };
    const subject = m.subject || m.sheet?.subject;
    const grade = m.kind === 'grade' ? { namn: m.ak_namn, path: m.path } : m.grade || m.sheet?.grade;
    const unit = m.kind === 'unit' ? { titel: m.unit.titel, path: m.path } : m.sheet?.unit;
    const crumbs = [['Stigen', STIGEN_BASE], ...(subject ? [[subject.namn, subject.path]] : []), ...(grade ? [[grade.namn, grade.path]] : []),
      ...(unit ? [[unit.titel, unit.path]] : []), ...(m.kind === 'sheet' ? [[m.sheet.titel, m.path]] : []), ...(m.kind === 'coverage' ? [[m.h1, m.path]] : [])];
    const s = m.sheet;
    return {
      status: m.status, title: fullTitle(m.title), description: m.description, body: stigenHtml(m),
      ...(m.noindex ? { noindex: true } : { canonical: canonical(m.path) }),
      jsonLd: m.noindex ? [] : [
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: canonical(path) })) },
        ...(m.kind === 'sheet' ? [{
          '@context': 'https://schema.org', '@type': 'LearningResource', name: s.titel, description: m.description, url: canonical(m.path), inLanguage: 'sv-SE',
          isAccessibleForFree: true, learningResourceType: s.typ_namn, about: s.subject.namn, educationalLevel: s.ak_namn, version: String(s.version),
          ...(s.status === 'utkast' ? {} : { creativeWorkStatus: s.status_namn }), teaches: s.mal.map((g) => g.text), isPartOf: { '@type': 'Course', name: s.unit.titel, url: canonical(s.unit.path) },
          educationalAlignment: s.laroplan.filter((x) => x.text).map((x) => ({ '@type': 'AlignmentObject', alignmentType: 'teaches', educationalFramework: x.label, targetName: x.area, targetDescription: x.text })),
        }] : []),
      ],
    };
  }
  if (p === '/for-skolor') {
    return { status: 200, canonical: canonical(p), title: fullTitle(FOR_SCHOOLS.title), description: FOR_SCHOOLS.description,
      body: `<article>${markdownToHtml(FOR_SCHOOLS.markdown)}</article>` };
  }

  if (STATIC[p]) {
    return { status: 200, canonical: canonical(p), title: fullTitle(STATIC[p].title), description: STATIC[p].description,
      body: `<h1>${esc(STATIC[p].title)}</h1><p>${esc(STATIC[p].description)}</p>`, ...(p === '/rapportera' ? { noindex: true } : {}) };
  }

  const idea = /^\/ideer\/([^/]+)$/.exec(p);
  if (idea && idea[1] !== 'ny') {
    const i = store.getIdea(idea[1]);
    if (!i) return { status: 404, noindex: true };
    return { status: 200, canonical: canonical(`/ideer/${i.id}`), title: fullTitle(i.title), description: String(i.description || '').slice(0, 300),
      body: `<h1>${esc(i.title)}</h1><p>${esc(i.description || '')}</p>` };
  }

  if (NOINDEX.test(p)) return { status: 200, noindex: true };
  return { status: 404, noindex: true };
}

/** Put the page into index.html. */
export function applyPage(html, page) {
  let out = html;
  const setMeta = (attr, name, value) => {
    const re = new RegExp(`<meta\\s+${attr}="${name}"\\s+content="[^"]*"\\s*/?>`, 'i');
    const tag = `<meta ${attr}="${name}" content="${esc(value)}" />`;
    out = re.test(out) ? out.replace(re, tag) : out.replace('</head>', `  ${tag}\n</head>`);
  };
  if (page.title) {
    out = out.replace(/<title>[^<]*<\/title>/i, `<title>${esc(page.title)}</title>`);
    setMeta('property', 'og:title', page.title);
    setMeta('name', 'twitter:title', page.title);
  }
  if (page.description) {
    setMeta('name', 'description', page.description);
    setMeta('property', 'og:description', page.description);
    setMeta('name', 'twitter:description', page.description);
  }
  if (page.canonical) {
    const link = `<link rel="canonical" href="${esc(page.canonical)}" />`;
    out = /<link\s+rel="canonical"/i.test(out)
      ? out.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, link)
      : out.replace('</head>', `  ${link}\n</head>`);
    setMeta('property', 'og:url', page.canonical);
  } else {
    out = out.replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, '');
  }
  if (page.image) {
    setMeta('property', 'og:image', page.image);
    setMeta('name', 'twitter:image', page.image);
  }
  if (page.noindex) setMeta('name', 'robots', 'noindex, follow');
  if (page.jsonLd?.length) {
    const scripts = page.jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n');
    out = out.replace('</head>', `${scripts}\n</head>`);
  }
  if (page.body) {
    // after the loading screen (it fills the first view as before); React replaces both when it starts
    const ssr = `<main class="ssr">${page.body}</main>`;
    const loading = out.indexOf('class="app-loading"');
    const end = loading >= 0 ? out.indexOf('</div>', loading) : -1;
    out = end >= 0 ? out.slice(0, end + 6) + ssr + out.slice(end + 6) : out.replace('<div id="root">', `<div id="root">${ssr}`);
  }
  return out;
}
