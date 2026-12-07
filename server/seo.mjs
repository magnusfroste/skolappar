// /llms.txt and /sitemap.xml. The meta tags and text of each page: prerender.mjs.
import { resourcePath } from './prerender.mjs';
import { landingPages, landingPath } from './landing.mjs';
import { SHEET_TEMPLATES } from './content/bladverket.mjs';
import { classModeOpen } from './klass.mjs';
import { statsOpen, SIFFROR_PATH } from './siffror.mjs';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lastmod = (iso) => (iso ? day(iso) : null);
const day = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));

export function buildLlmsTxt(store, siteUrl) {
  const s = store.allSettings();
  const str = (key, fallback) => (typeof s[key] === 'string' && s[key] ? s[key] : fallback);
  const siteName = str('site_name', 'Skolappar');
  const siteDesc = str('site_description', 'En community där engagerade föräldrar delar sina hemmagjorda skolappar.');
  const siteLang = str('site_language', 'sv');
  const orgName = str('organization_name', 'Skolappar');
  const intro = str('llms_txt_intro', '');
  const extra = str('llms_txt_extra', '');
  const faqs = Array.isArray(s.faq_items) ? s.faq_items.filter((f) => f && f.question) : [];

  const apps = store.listPublicApps({ sort: 'popular' }).slice(0, 50);
  const resources = store.listResources({ withContent: false });

  let out = `# ${siteName}\n\n> ${siteDesc}\n\n`;
  if (intro) out += `${intro}\n\n`;
  out += `- Language: ${siteLang}\n- Organization: ${orgName}\n- Website: ${siteUrl}\n- Sitemap: ${siteUrl}/sitemap.xml\n\n`;
  if (faqs.length) {
    out += '## Frequently Asked Questions\n\n';
    for (const f of faqs) out += `### ${f.question}\n${f.answer ?? ''}\n\n`;
  }
  if (apps.length) {
    out += `## Educational Apps (${apps.length} listed)\n\n`;
    for (const a of apps) out += `- [${a.title}](${siteUrl}/app/${a.slug || a.id}): ${a.description}\n`;
    out += '\n';
  }
  const subjects = landingPages(store);
  if (subjects.length) {
    out += '## Apps by subject and grade\n\n';
    for (const l of subjects) out += `- ${siteUrl}${landingPath(l.subject, l.age)} (${l.count} apps)\n`;
    out += '\n';
  }
  if (resources.length) {
    out += '## Resources & Guides\n\n';
    for (const r of resources) out += `- [${r.title}](${siteUrl}${resourcePath(r)})${r.excerpt ? `: ${r.excerpt}` : ''}\n`;
    out += '\n';
  }
  out += '## For AI agents\n\n' +
    `Building an educational web app for children? Read the build guide first: ${siteUrl}/guide.md ` +
    `(for people: ${siteUrl}/bygg). It says what an app must do to work for the children and to be listed.\n\n` +
    `A starter template with the hard parts solved: ${siteUrl}/starter/ (files: get_starter over MCP). ` +
    `Agent skills (SKILL.md): ${siteUrl}/skills\n\n` +
    `Teachers: printable maths worksheets for grades 1–6 with answer keys, made by code from the curriculum: ${siteUrl}/bladverket – and whole work areas as planned booklets with a diagnosis: ${siteUrl}/bladverket/haften\n\n` +
    `Teachers: Stigen, a study plan from förskoleklass to grade 9 per subject (units, goals, milestones) with printable sheets – theory, exercises, labs, diagnoses, answers: ${siteUrl}/stigen ` +
    '(agents: get_stigen and get_blad over MCP; a sheet marked Utkast has not been reviewed by a teacher yet)\n\n' +
    `Parents and teachers: what the Swedish curriculum says per subject and grade, quoted with its source: ${siteUrl}/vad-ska-man-kunna ` +
    '(agents: get_curriculum and quote_curriculum over MCP)\n\n' +
    `Submit the finished app over MCP at ${siteUrl}/mcp (streamable HTTP, no key): ` +
    'get_guide, list_categories, submit_app (needs the parent\'s first name and e-mail address), then app_status and app_stats.\n\n';
  if (extra) out += `${extra}\n\n`;
  out += `---\nGenerated: ${day()}\n`;
  return out;
}

// Paths only: Google reads <loc> and a true <lastmod>; changefreq and priority it ignores
const STATIC_PAGES = [
  '/',
  '/apps',
  '/ideer',
  '/resurser',
  '/bygg',
  '/tipsa',
  '/startmall',
  '/testa-din-app',
  '/klass',
  SIFFROR_PATH,
  '/bladverket',
  '/bladverket/haften',
  ...SHEET_TEMPLATES.map((t) => `/bladverket/${t.id}`),
  '/for-skolor',
  '/villkor',
  '/integritet',
];

// /sitemap.xml is an index of four parts, so Search Console can say per part what is indexed
export const SITEMAP_PARTS = ['pages', 'apps', 'laroplan', 'stigen'];

const urlEntry = (siteUrl, path, lastmod) =>
  `  <url><loc>${xml(siteUrl + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
const urlset = (urls) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;

/** One part's addresses as { path, lastmod } (lastmod only where a date is known); null for a part that does not exist. */
export function sitemapPaths(part, store, laroplan = null, stigen = null) {
  const bare = (path) => ({ path, lastmod: null });
  if (part === 'pages') {
    return [
      ...STATIC_PAGES.filter((path) => (path !== '/klass' || classModeOpen(store)) && (path !== SIFFROR_PATH || statsOpen(store))).map(bare),
      ...store.listResources({ withContent: false }).map((r) => ({ path: resourcePath(r), lastmod: lastmod(r.updated_at) })),
      ...landingPages(store).map((l) => bare(landingPath(l.subject, l.age))),
    ];
  }
  if (part === 'apps') return store.listPublicApps({ sort: 'newest' }).map((a) => ({ path: `/app/${a.slug || a.id}`, lastmod: lastmod(a.updated_at) }));
  // "Vad ska man kunna?": the overview, each subject and each subject × grade
  if (part === 'laroplan') return (laroplan?.paths() || []).map(bare);
  // Stigen: the path, each subject and grade with a plan, each unit and each written sheet
  if (part === 'stigen') return (stigen?.paths() || []).map(bare);
  return null;
}

/** The index without a part, one part's urlset with one; null for a part that does not exist. */
export function buildSitemap(store, siteUrl, laroplan = null, stigen = null, part = null) {
  if (part) {
    const paths = sitemapPaths(part, store, laroplan, stigen);
    return paths && urlset(paths.map((p) => urlEntry(siteUrl, p.path, p.lastmod)));
  }
  const newestApp = store.listPublicApps({ sort: 'newest' }).reduce((m, a) => (a.updated_at && a.updated_at > m ? a.updated_at : m), '');
  const parts = SITEMAP_PARTS.map((p) =>
    `  <sitemap><loc>${xml(`${siteUrl}/sitemap-${p}.xml`)}</loc>${p === 'apps' && newestApp ? `<lastmod>${day(newestApp)}</lastmod>` : ''}</sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${parts.join('\n')}\n</sitemapindex>\n`;
}
