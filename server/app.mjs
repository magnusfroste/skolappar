// The HTTP application: routes for the public API, admin API, MCP, images,
// SEO files and the single-page frontend.
import { createShipholm } from './shipholm.mjs';
import { createJourney } from './journey.mjs';
import { loadCurriculum } from './curriculum.mjs';
import { loadContent } from './content.mjs';
import { createSafeFetch } from './safefetch.mjs';
import { createChecker } from './check.mjs';
import { createRechecker, RECHECK_EVERY } from './recheck.mjs';
import { guide, guideMarkdown } from './guide.mjs';
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { resolve as resolvePath, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, accessSync, constants as fsConstants } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDatabase, schemaVersion } from './db.mjs';
import { createStore, APP_STATUSES, IDEA_STATUSES, REPORT_REASON_IDS } from './store.mjs';
import { createImageStore, MAX_IMAGE_BYTES, sniffImage } from './images.mjs';
import { createImporter, ImportError } from './importer.mjs';
import { createMcpHandler } from './mcp.mjs';
import { createMailer } from './mailer.mjs';
import { createRateLimiter } from './ratelimit.mjs';
import { createStatic } from './static.mjs';
import { buildLlmsTxt, buildSitemap } from './seo.mjs';
import { pageFor, applyPage } from './prerender.mjs';
import { TERMS, MAILINGS, PLACEHOLDERS } from './mailings.mjs';
import { markdownToHtml } from './markdown.mjs';
import { landing } from './landing.mjs';
import { createLaroplan } from './laroplan.mjs';
import { createIndexNow } from './indexnow.mjs';
import { loadStigen } from './stigen.mjs';
import { createSiffror } from './siffror.mjs';
import { maybeCheckCurriculum } from './curriculum-check.mjs';
import { validate, ValidationError, isUuid, SOURCE_URL } from './validate.mjs';
import { HttpError, MB, readBody, readJson, sendJson, sendText, sendError, clientIp, escapeHtml } from './http.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HOUR = 60 * 60 * 1000;

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 8080,
    dataDir: resolvePath(env.DATA_DIR || join(here, '..', 'data')),
    distDir: resolvePath(env.STATIC_DIR || join(here, '..', 'dist')),
    siteUrl: (env.SITE_URL || 'https://www.skolappar.org').replace(/\/+$/, ''),
    adminKey: env.ADMIN_KEY || '',
    agentKeyHashes: parseKeyHashes(env.AGENT_KEY_HASHES),
    // partners such as Shipholm Studio: "name:sha256hex" pairs, comma separated (X-Partner-Key)
    partnerKeys: parsePartnerKeys(env.PARTNER_KEYS),
    submitLimit: Number(env.SUBMIT_RATE_LIMIT) || 5,
    checkLimit: Number(env.CHECK_RATE_LIMIT) || 30,
    // only for local development and tests: lets check_app and image downloads reach private addresses
    allowPrivateFetch: env.ALLOW_PRIVATE_FETCH === 'true',
    voteLimit: Number(env.VOTE_RATE_LIMIT) || 120,
    env,
  };
}

function digest(s) {
  return createHash('sha256').update(String(s)).digest();
}

/** Constant-time comparison of a presented key with the configured one. */
function keyMatches(presented, expected) {
  return timingSafeEqual(digest(presented), digest(expected));
}

/** Partners from "name:sha256hex" pairs, comma or space separated. The name labels their submissions. */
export function parsePartnerKeys(value) {
  return String(value || '').split(/[\s,]+/).map((p) => /^([a-z0-9][a-z0-9-]{1,39}):([0-9a-fA-F]{64})$/.exec(p))
    .filter(Boolean).map((m) => ({ name: m[1], hash: m[2].toLowerCase() }));
}

/** SHA-256 hashes (hex) of agent keys, from a comma or space separated list. */
export function parseKeyHashes(value) {
  return String(value || '').toLowerCase().split(/[\s,]+/).filter((h) => /^[0-9a-f]{64}$/.test(h));
}

/**
 * Returns a writable data directory: DATA_DIR if it can be written, otherwise a
 * temporary one (e.g. a preview without a /data disk). Data in the fallback is
 * lost on restart, so it is logged loudly.
 */
export function usableDataDir(dataDir, log = console) {
  try {
    mkdirSync(dataDir, { recursive: true });
    accessSync(dataDir, fsConstants.W_OK);
    return dataDir;
  } catch (err) {
    const fallback = join(tmpdir(), 'skolappar-data');
    mkdirSync(fallback, { recursive: true });
    log.warn(`DATA_DIR ${dataDir} is not writable (${err.code || err.message}); using ${fallback} – data will NOT survive a restart`);
    return fallback;
  }
}

export function createApp(config, { fetchImpl = globalThis.fetch, fetchOutside, log = console } = {}) {
  // addresses given by visitors and agents (images, check_app) are fetched with a guard against private networks
  fetchOutside ||= createSafeFetch({ allowPrivate: Boolean(config.allowPrivateFetch) });
  const checkApp = createChecker({ fetchPage: fetchOutside });
  const content = loadContent();
  config.dataDir = usableDataDir(config.dataDir, log);
  const db = openDatabase(config.dataDir);
  const mailer = createMailer(config.env || {}, { fetchImpl, log });
  const curriculum = loadCurriculum();
  const shipholm = createShipholm(config.env || {}, { fetchImpl, log });
  const store = createStore(db, { mailer, curriculum, shipholm, siteUrl: config.siteUrl, log });
  const images = createImageStore(config.dataDir, db);
  const importer = createImporter({ store, images, fetchImpl: fetchOutside, log });
  const journey = createJourney({ shipholm, store, mailer, siteUrl: config.siteUrl, fetchImpl, log });
  // Stigen: the study plan and its sheets, read from the files under server/content/stigen/ (nothing is stored)
  const stigen = loadStigen({ curriculum, siteUrl: config.siteUrl, log });
  stigen.warm();
  const laroplan = createLaroplan({ curriculum, store, stigen });
  const indexNow = createIndexNow({ store, siteUrl: config.siteUrl, laroplan, fetchImpl, log });
  // Siffror: anonymous public figures, linked from the site only once turned on in /admin (server/siffror.mjs)
  const siffror = createSiffror({ store, stigen, curriculum });
  const checkCurriculumNow = () => maybeCheckCurriculum({ store, log, force: true });
  const mcp = createMcpHandler({ checkCurriculumNow, indexNow, store, images: { ...images, download: (u) => images.download(u, { fetchImpl: fetchOutside }) }, checkApp, journey, content, curriculum, stigen, siteUrl: config.siteUrl, log });
  const statics = createStatic(config.distDir);
  const submitLimiter = createRateLimiter({ limit: config.submitLimit, windowMs: HOUR });
  const checkLimiter = createRateLimiter({ limit: config.checkLimit || 30, windowMs: HOUR });
  const uploadLimiter = createRateLimiter({ limit: 20, windowMs: HOUR });
  const recoverLimiter = createRateLimiter({ limit: 5, windowMs: HOUR });
  // per partner instead of per IP: a partner's server sends for many parents from one address
  const partnerSubmitLimiter = createRateLimiter({ limit: 100, windowMs: HOUR });
  const partnerCheckLimiter = createRateLimiter({ limit: 500, windowMs: HOUR });
  const partnerUploadLimiter = createRateLimiter({ limit: 200, windowMs: HOUR });
  const ideaLimiter = createRateLimiter({ limit: config.submitLimit, windowMs: HOUR });
  const reportLimiter = createRateLimiter({ limit: Number(config.env?.REPORT_RATE_LIMIT) || 10, windowMs: HOUR });
  const voteLimiter = createRateLimiter({ limit: config.voteLimit, windowMs: HOUR });
  const searchMissLimiter = createRateLimiter({ limit: 30, windowMs: HOUR });
  // the snippet sends at most every 30 s and when the page is left; more than this from one address is not a child playing
  const eventLimiter = createRateLimiter({ limit: Number(config.env?.EVENT_RATE_LIMIT) || 60, windowMs: 60_000 });
  // class mode: a whole class can sit behind one school address and the snippet sends every 5 s in a
  // lesson, so events with a lesson code count per address and lesson, with room for a class
  const lessonEventLimiter = createRateLimiter({ limit: Number(config.env?.LESSON_EVENT_RATE_LIMIT) || 600, windowMs: 60_000 });
  const lessonLimiter = createRateLimiter({ limit: Number(config.env?.LESSON_RATE_LIMIT) || 20, windowMs: HOUR });
  // codes and keys that open nothing: guessing them is slowed down (a whole class with the right code is never counted)
  const lessonMissLimiter = createRateLimiter({ limit: Number(config.env?.LESSON_MISS_LIMIT) || 30, windowMs: 10 * 60_000 });

  // ---------- helpers ----------

  // who an approval through /api/admin (the /admin page) is recorded as
  const ADMIN_API = 'admin-nyckeln (admin-API)';

  function requireAdmin(req) {
    if (!config.adminKey) throw new HttpError(503, 'ADMIN_KEY not set');
    const m = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
    if (!m || !keyMatches(m[1], config.adminKey)) throw new HttpError(401, 'Unauthorized');
  }

  /**
   * /mcp also accepts an agent key (Authorization: Bearer or X-Api-Key) whose
   * SHA-256 is listed in AGENT_KEY_HASHES. Agent keys open nothing but /mcp.
   */
  /**
   * Who is calling /mcp. No key at all: 'public' – the open tools. A key: it must be the admin key
   * or an agent key (SHA-256 listed in AGENT_KEY_HASHES; opens nothing but /mcp), as
   * Authorization: Bearer or X-Api-Key – a wrong key is refused, so a mistyped one is noticed.
   */
  function mcpRole(req) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
    const key = m ? m[1] : String(req.headers['x-api-key'] || '').trim();
    if (!key) {
      if (req.headers.authorization) throw new HttpError(401, 'Unauthorized');
      return 'public';
    }
    if (config.adminKey && keyMatches(key, config.adminKey)) return 'admin';
    const presented = digest(key);
    let ok = false;
    for (const h of config.agentKeyHashes || []) if (timingSafeEqual(presented, Buffer.from(h, 'hex'))) ok = true;
    if (!ok) throw new HttpError(401, 'Unauthorized');
    return 'admin';
  }

  /** Which key called, for the record of who approved an app: the admin key, or an agent key by the start of its hash. */
  function keyName(req) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
    const key = m ? m[1] : String(req.headers['x-api-key'] || '').trim();
    if (!key) return null;
    if (config.adminKey && keyMatches(key, config.adminKey)) return 'admin-nyckeln';
    return `agentnyckel ${digest(key).toString('hex').slice(0, 8)}`;
  }

  /**
   * A partner (X-Partner-Key), or null. A partner key opens no admin tool: it only lifts the per-IP
   * limits to per-partner ones and lets submissions carry the partner's name and vouch for an address.
   * A key that matches no partner is refused, so a typo never falls back to the anonymous limits silently.
   */
  function partnerOf(req) {
    const key = String(req.headers['x-partner-key'] || '').trim();
    if (!key) return null;
    const presented = digest(key);
    const found = (config.partnerKeys || parsePartnerKeys(config.env?.PARTNER_KEYS)).find((p) => timingSafeEqual(presented, Buffer.from(p.hash, 'hex')));
    if (!found) throw new HttpError(401, 'Unknown partner key');
    return found.name;
  }

  function limit(limiter, req) {
    const r = limiter.hit(clientIp(req));
    if (!r.ok) throw new HttpError(429, 'Too many requests', { retry_after: r.retryAfter });
  }

  function voterId(req) {
    const v = String(req.headers['x-voter-id'] || '');
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(v)) throw new HttpError(400, 'Missing or invalid X-Voter-Id header');
    return v;
  }

  function check(schema, body) {
    try {
      return validate(schema, body);
    } catch (err) {
      if (err instanceof ValidationError) throw new HttpError(400, err.message);
      throw err;
    }
  }

  const needId = (id) => {
    if (!isUuid(id) && !/^[A-Za-z0-9-]{1,100}$/.test(id)) throw new HttpError(404, 'Not found');
    return id;
  };
  const found = (v, what = 'Not found') => {
    if (v === null || v === undefined || v === false) throw new HttpError(404, what);
    return v;
  };
  const csv = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : undefined);

  // ---------- schemas ----------

  const uuidList = { type: 'array', items: { type: 'string', format: 'uuid' }, maxItems: 30 };
  const SUBMISSION = {
    type: 'object',
    properties: {
      url: { type: 'string', format: 'uri', maxLength: 2048 },
      email: { type: 'string', format: 'email', maxLength: 254 },
      title: { type: 'string', maxLength: 120 },
      description: { type: 'string', maxLength: 500 },
      source_url: { ...SOURCE_URL, type: ['string', 'null'] },   // optional: a link to the app's source code
      note: { type: 'string', maxLength: 2000 },
      accept_terms: { type: 'boolean' },   // the box "I have read and accept the terms" (/villkor)
      website: { type: 'string', maxLength: 500 }, // honeypot: humans leave it empty
    },
    required: ['url', 'email'],
  };
  const IDEA = {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 2, maxLength: 120 },
      description: { type: 'string', minLength: 5, maxLength: 5000 },
      target_age: { type: 'string', maxLength: 60 },
      target_subject: { type: 'string', maxLength: 60 },
      email: { type: 'string', format: 'email', maxLength: 254 },
      website: { type: 'string', maxLength: 500 },
    },
    required: ['title', 'description'],
  };
  const APP_PATCH = {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 120 },
      description: { type: 'string', maxLength: 500 },
      long_description: { type: ['string', 'null'], maxLength: 10000 },
      url: { type: 'string', format: 'uri', maxLength: 2048 },
      image_url: { type: ['string', 'null'], maxLength: 2048 },
      source_url: { ...SOURCE_URL, type: ['string', 'null'] },   // null removes the link
      creator_name: { type: ['string', 'null'], maxLength: 120 },
      submitter_email: { type: ['string', 'null'], maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' },
      status: { type: 'string', enum: APP_STATUSES },
      is_featured: { type: 'boolean' },
      delist_reason: { type: ['string', 'null'], maxLength: 500 },
      category_ids: uuidList,
    },
  };
  const CATEGORY = {
    type: 'object',
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 60 },
      slug: { type: 'string', pattern: '^[a-z0-9-]+$', maxLength: 60 },
      type: { type: 'string', minLength: 1, maxLength: 40 },
      description: { type: ['string', 'null'], maxLength: 300 },
      icon: { type: ['string', 'null'], maxLength: 60 },
      color: { type: ['string', 'null'], maxLength: 40 },
      sort_order: { type: 'integer', minimum: 0, maximum: 9999 },
    },
  };
  const RESOURCE = {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 160 },
      slug: { type: 'string', pattern: '^[a-z0-9-]+$', maxLength: 160 },
      excerpt: { type: ['string', 'null'], maxLength: 400 },
      content: { type: 'string', maxLength: 100000 },
      category: { type: 'string', minLength: 1, maxLength: 60 },
      icon: { type: ['string', 'null'], maxLength: 60 },
      sort_order: { type: 'integer', minimum: 0, maximum: 9999 },
      is_published: { type: 'boolean' },
    },
  };
  const IDEA_PATCH = {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 2, maxLength: 120 },
      description: { type: 'string', maxLength: 5000 },
      target_age: { type: ['string', 'null'], maxLength: 60 },
      target_subject: { type: ['string', 'null'], maxLength: 60 },
      status: { type: 'string', enum: IDEA_STATUSES },
      claimer_name: { type: ['string', 'null'], maxLength: 120 },
      built_app_id: { type: ['string', 'null'], maxLength: 100 },
    },
  };

  function checkImageUrl(v) {
    if (v && !v.startsWith('/images/') && !/^https?:\/\//i.test(v)) throw new HttpError(400, 'image_url must be an http(s) URL or /images/…');
  }

  // ---------- routes ----------

  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
    routes.push({ method, re, keys, handler });
  };

  // Public API
  route('GET', '/api/categories', () => store.listCategories());
  route('GET', '/api/apps', ({ query }) => store.listPublicApps({
    search: query.get('search')?.trim() || undefined,
    subjects: csv(query.get('subjects')),
    ages: csv(query.get('ages')),
    types: csv(query.get('types')),
    curriculumArea: query.get('lgr')?.trim() || undefined,
    // ?klass=1: only apps a teacher can pick in class mode
    classOnly: query.get('klass') === '1',
    sort: query.get('sort') || 'newest',
  }));
  route('GET', '/api/apps/top', () => store.topApps(5));
  route('GET', '/api/apps/recent', () => store.recentApps(6));
  route('GET', '/api/apps/:id', ({ params }) => found(store.getApp(needId(params.id)), 'App not found'));
  route('GET', '/api/apps/:id/related', ({ params }) => store.relatedApps(store.appIdOf(needId(params.id))));
  // a search on the site that found no app: the words are counted (what the catalogue lacks), nothing else
  route('POST', '/api/search-miss', async ({ req }) => {
    const body = check({ type: 'object', properties: { q: { type: 'string', maxLength: 80 } }, required: ['q'] }, await readJson(req));
    limit(searchMissLimiter, req);
    const found = store.listPublicApps({ search: body.q }).length;
    return { counted: found === 0 && store.recordSearchMiss(body.q) };
  });
  route('POST', '/api/apps/:id/click', ({ params }) => ({ counted: store.trackClick(needId(params.id)) }));
  route('POST', '/api/apps/:id/upvote', ({ req, params }) => {
    const voter = voterId(req);
    limit(voteLimiter, req);
    return found(store.toggleUpvote('app', needId(params.id), voter), 'App not found');
  });
  route('GET', '/api/upvotes', ({ req }) => store.myUpvotes(voterId(req)));
  route('GET', '/api/stats', () => store.publicStats());
  route('GET', '/api/guide', () => guide());
  route('GET', '/api/landing/:subject', ({ params }) => found(landing(store, params.subject), 'Page not found'));
  route('GET', '/api/landing/:subject/:age', ({ params }) => found(landing(store, params.subject, params.age), 'Page not found'));
  // Lgr22: without a filter the subjects and their areas; with one, the points
  route('GET', '/api/curriculum', ({ query }) => {
    const filter = { subject: query.get('subject') || undefined, stage: query.get('stage') || undefined, area: query.get('area') || undefined, q: query.get('q') || undefined };
    return Object.values(filter).some(Boolean) ? { source: curriculum.source, points: curriculum.search(filter) } : { source: curriculum.source, subjects: curriculum.overview() };
  });
  route('GET', '/api/curriculum/used', () => store.curriculumUsed());
  // "Vad ska man kunna?": the model of a page (server/laroplan.mjs) – the same one the server renders as text
  const laroplanPage = (path) => {
    const page = laroplan.page(path);
    if (page?.status === 301) return { redirect: page.location };
    return found(page, 'Page not found');
  };
  route('GET', '/api/laroplan', () => laroplanPage('/vad-ska-man-kunna'));
  route('GET', '/api/laroplan/:subject', ({ params }) => laroplanPage(`/vad-ska-man-kunna/${params.subject}`));
  route('GET', '/api/laroplan/:subject/:grade', ({ params }) => laroplanPage(`/vad-ska-man-kunna/${params.subject}/${params.grade}`));
  // Stigen: the model of a page (server/stigen.mjs) – the same one the server renders as text. A planned sheet
  // answers with what the plan says about it (kind 'planned'); the page's own address answers 404.
  const stigenPage = (path) => {
    const page = stigen.page(path);
    if (page?.status === 301) return { redirect: page.location };
    return found(page, 'Page not found');
  };
  const part = (v) => String(v).replace(/\//g, '');
  route('GET', '/api/siffror', () => siffror.page());
  route('GET', '/api/stigen', () => stigenPage('/stigen'));
  route('GET', '/api/stigen/tackning', () => stigenPage('/stigen/tackning'));
  route('GET', '/api/stigen/amne/:subject', ({ params }) => stigenPage(`/stigen/${part(params.subject)}`));
  route('GET', '/api/stigen/amne/:subject/:grade', ({ params }) => stigenPage(`/stigen/${part(params.subject)}/${part(params.grade)}`));
  route('GET', '/api/stigen/enhet/:id', ({ params }) => stigenPage(`/stigen/enhet/${part(params.id)}`));
  route('GET', '/api/stigen/enhet/:id/hafte', ({ params }) => stigenPage(`/stigen/enhet/${part(params.id)}/hafte`));
  route('GET', '/api/stigen/blad/:id', ({ params }) => stigenPage(`/stigen/blad/${part(params.id)}`));
  // the units that take up a point of the curriculum (MA.4-6.1.2) or any point of an area (MA.4-6.1)
  route('GET', '/api/stigen/laroplan/:id', ({ params }) => {
    const id = params.id;
    if (!curriculum.point(id) && !curriculum.area(id)) throw new HttpError(404, 'Unknown curriculum point or area');
    return { id, units: curriculum.point(id) ? stigen.unitsForPoint(id) : stigen.unitsForArea(id) };
  });
  // exact quotes from the curriculum with where they stand (what a chat or an agent may cite)
  route('GET', '/api/curriculum/quotes', ({ query }) => {
    const quotes = curriculum.quotes({ q: query.get('q') || '', subject: query.get('subject') || undefined, stage: query.get('stage') || undefined,
      grade: query.get('grade') || undefined, limit: Math.min(Math.max(Number(query.get('limit')) || 20, 1), 50) });
    if (quotes.unknownSubject) throw new HttpError(400, 'Unknown subject');
    return { curriculum: curriculum.meta, quotes };
  });
  route('GET', '/api/resources', ({ query }) => store.listResources({ category: query.get('category') || undefined }));
  route('GET', '/api/resources/:slug', ({ params }) => found(store.getResourceBySlug(params.slug), 'Resource not found'));
  // the address pages name as theirs (canonical, og:url) is where the site runs – never a setting that
  // was left behind: site_url still said skolappar.com after the move, and every page named two (2026-11-27)
  route('GET', '/api/settings', () => ({ ...store.allSettings(), site_url: config.siteUrl }));
  route('GET', '/api/terms', () => ({ version: TERMS.version, markdown: TERMS.markdown, html: markdownToHtml(TERMS.markdown, { headingOffset: 0 }) }));
  route('GET', '/api/ideas', ({ query }) => store.listIdeas({
    status: query.get('status') || undefined,
    target_age: query.get('target_age') || undefined,
    target_subject: query.get('target_subject') || undefined,
    search: query.get('search')?.trim() || undefined,
    sortBy: query.get('sort') || undefined,
  }));
  route('GET', '/api/ideas/top', ({ query }) => store.topIdeas(Math.min(Math.max(Number(query.get('limit')) || 3, 1), 20)));
  route('GET', '/api/ideas/:id', ({ params }) => found(store.getIdea(needId(params.id)), 'Idea not found'));
  route('POST', '/api/ideas/:id/upvote', ({ req, params }) => {
    const voter = voterId(req);
    limit(voteLimiter, req);
    return found(store.toggleUpvote('idea', needId(params.id), voter), 'Idea not found');
  });
  route('POST', '/api/ideas', async ({ req, res }) => {
    const body = check(IDEA, await readJson(req));
    limit(ideaLimiter, req);
    if (body.website) return { status: 201, body: { ok: true } }; // honeypot: pretend success
    const idea = store.createIdea(body);
    log.info?.(`idea created ${idea.id}`);
    return { status: 201, body: { ok: true, id: idea.id } };
  });
  // The snippet (kotten.js) reports from inside a listed app. The app is known by the page's address
  // (Origin, else Referer); nothing about the visitor is kept – the IP address is only the rate limit's key in memory.
  route('POST', '/api/events', async ({ req, res }) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    let body = null;
    try { body = JSON.parse((await readBody(req, 8 * 1024)).toString('utf8')); } catch { /* ignored below */ }
    let host = '';
    try { host = new URL(String(req.headers.origin || req.headers.referer || '')).hostname; } catch { /* none */ }
    // in a lesson (class mode) the snippet adds the lesson's code, which a teacher made – it names a lesson, never a child
    const ok = body && Array.isArray(body.events);
    const lesson = ok ? store.activeLessonCode(body.klass) : null;
    const allowed = ok && (lesson ? lessonEventLimiter.hit(`${clientIp(req)} ${lesson}`).ok : eventLimiter.hit(clientIp(req)).ok);
    const appId = allowed ? store.appAtHost(host) : null;
    if (appId) {
      store.recordEvents(appId, body.events, body.seconds);
      if (lesson) store.recordLessonEvents(lesson, appId, body.events);
    }
    res.writeHead(204);
    res.end();
  });
  // Class mode. A teacher starts a lesson without an account; the key is shown once and sent back in
  // X-Lesson-Key (never in an address the server sees, so it is in no log).
  const lessonKey = (req) => String(req.headers['x-lesson-key'] || '');
  const lessonOr = (v, req) => {
    if (v === null || v === false) {
      limit(lessonMissLimiter, req);
      throw new HttpError(v === null ? 404 : 403, v === null ? 'Lesson not found' : 'Wrong lesson key');
    }
    return v;
  };
  route('POST', '/api/lessons', async ({ req }) => {
    const body = check({ type: 'object', properties: { app_ids: { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1, maxItems: 12 } }, required: ['app_ids'] }, await readJson(req));
    limit(lessonLimiter, req);
    const out = store.createLesson(body.app_ids);
    if (out.error) throw new HttpError(400, out.error);
    log.info?.('lesson started');
    return { status: 201, body: out };
  });
  route('GET', '/api/lessons/:code', ({ req, params }) => lessonOr(store.getLesson(params.code), req));
  route('GET', '/api/lessons/:code/view', ({ req, params }) => lessonOr(store.lessonView(params.code, lessonKey(req)), req));
  route('POST', '/api/lessons/:code/end', ({ req, params }) => lessonOr(store.endLesson(params.code, lessonKey(req)), req));
  // anyone can report a listed app; the owner gets a mail (setting report_email), admin and Hermes handle it
  route('POST', '/api/reports', async ({ req }) => {
    const body = check({
      type: 'object',
      properties: {
        app_id: { type: 'string', format: 'uuid' },
        reason: { type: 'string', enum: REPORT_REASON_IDS },
        message: { type: 'string', maxLength: 2000 },
        email: { type: 'string', format: 'email', maxLength: 254 },
        website: { type: 'string', maxLength: 500 },   // honeypot
      },
      required: ['app_id', 'reason'],
    }, await readJson(req));
    limit(reportLimiter, req);
    if (body.website) return { status: 201, body: { ok: true } };
    if (body.reason === 'other' && !String(body.message || '').trim()) throw new HttpError(400, 'Describe the problem when the reason is "other"');
    const out = store.createReport({ appId: body.app_id, reason: body.reason, message: body.message?.trim(), email: body.email, reporterKey: clientIp(req) });
    if (!out) throw new HttpError(404, 'App not found');
    if (!out.duplicate) {
      log.info?.(`report ${out.id} for ${body.app_id}: ${body.reason}`);
      store.notifyReport(out.id).catch(() => {});
    }
    return { status: 201, body: { ok: true } };
  });
  route('POST', '/api/submissions', async ({ req }) => {
    const body = check(SUBMISSION, await readJson(req));
    limit(submitLimiter, req);
    if (body.website) return { status: 201, body: { ok: true } };
    if (body.accept_terms !== true) throw new HttpError(400, 'The terms must be accepted', { terms: '/villkor', terms_version: TERMS.version });
    const listed = store.listedAt(body.url);
    if (listed) throw new HttpError(409, 'This app is already listed', { app_id: listed });
    const { id } = store.createSubmission({ ...body, termsVersion: TERMS.version });
    log.info?.(`submission created ${id}`);
    store.sendConfirmation(id).catch(() => {});
    return { status: 201, body: { ok: true } };
  });

  // Admin API (Authorization: Bearer $ADMIN_KEY)
  // A creator's agent uploads the card image as a file, with the key submit_app gave it:
  //   curl -X PUT --data-binary @card.png -H "X-App-Key: sapp_…" https://www.skolappar.org/api/apps/<id>/image
  route('PUT', '/api/apps/:id/image', async ({ req, params }) => {
    const partner = partnerOf(req);
    if (partner) {
      const r = partnerUploadLimiter.hit(partner);
      if (!r.ok) throw new HttpError(429, 'Too many requests', { retry_after: r.retryAfter });
    } else limit(uploadLimiter, req);
    const id = needId(params.id);
    const key = String(req.headers['x-app-key'] || '').trim();
    if (!key || !store.appKeyMatches(id, key)) throw new HttpError(401, 'Unknown app or wrong X-App-Key');
    const buf = await readBody(req, MAX_IMAGE_BYTES);
    if (!sniffImage(buf)) throw new HttpError(415, 'Not a supported image (png, jpg, gif, webp, avif, svg)');
    const out = store.setOwnImage(id, key, images.save(buf).url);
    if (out.error) throw new HttpError(409, 'A listed app is not changed with its key: withdraw it and submit again');
    return out;
  });

  const admin = (method, pattern, handler) => route(method, pattern, (ctx) => {
    requireAdmin(ctx.req);
    return handler(ctx);
  });
  admin('GET', '/api/admin/check', () => ({ ok: true }));
  admin('GET', '/api/admin/stats', () => store.platformStats());
  admin('GET', '/api/admin/analytics', ({ query }) => {
    const days = Number(query.get('days') || 7);
    if (![7, 30, 90].includes(days)) throw new HttpError(400, 'days must be 7, 30 or 90');
    return store.appAnalytics(days);
  });
  admin('GET', '/api/admin/apps', ({ query }) => store.listAdminApps({
    status: APP_STATUSES.includes(query.get('status')) ? query.get('status') : undefined,
    search: query.get('search') || undefined,
  }));
  admin('POST', '/api/admin/apps', async ({ req }) => {
    const body = check({ ...APP_PATCH, required: ['title', 'url'] }, await readJson(req));
    checkImageUrl(body.image_url);
    const { category_ids, ...fields } = body;
    const created = store.createApp(fields, category_ids, ADMIN_API);
    // listed at once: an app on Shipholm gets its skolappar address now, as at an approval
    const address = await store.syncAddress(created.app.id);
    return { status: 201, body: address?.changed || address?.note ? { ...created, app: store.getApp(created.app.id, { admin: true }), address } : created };
  });
  admin('GET', '/api/admin/apps/:id', ({ params }) => found(store.getApp(needId(params.id), { admin: true }), 'App not found'));
  admin('PATCH', '/api/admin/apps/:id', async ({ req, params }) => {
    const body = check(APP_PATCH, await readJson(req));
    checkImageUrl(body.image_url);
    const { category_ids, ...fields } = body;
    const out = found(store.updateApp(needId(params.id), fields, category_ids, ADMIN_API), 'App not found');
    // listed or no longer listed: an app on Shipholm gets, or gives back, its skolappar address
    const address = fields.status ? await store.syncAddress(params.id) : null;
    return address?.changed || address?.note ? { ...out, app: store.getApp(params.id, { admin: true }), address } : out;
  });
  admin('POST', '/api/admin/apps/:id/resend-mail', async ({ req, params }) => {
    const body = check({ type: 'object', properties: { kind: { type: 'string', enum: ['confirm', 'published'] } }, required: ['kind'], additionalProperties: false }, await readJson(req));
    const out = found(await store.resendMail(needId(params.id), body.kind), 'App not found');
    if (out.error) throw new HttpError(409, `Cannot send this mail: ${out.error}`, { reason: out.error });
    return out;
  });
  admin('DELETE', '/api/admin/apps/:id', async ({ params }) => {
    await store.releaseAddress(needId(params.id));
    return { deleted: found(store.deleteApp(params.id), 'App not found') && params.id };
  });
  admin('POST', '/api/admin/apps/:id/image', async ({ req, params }) => {
    const body = check({ type: 'object', properties: { url: { type: 'string', format: 'uri', maxLength: 2048 } }, required: ['url'] }, await readJson(req));
    found(store.getApp(needId(params.id), { admin: true }), 'App not found');
    let saved;
    try {
      saved = await images.download(body.url, { fetchImpl: fetchOutside });
    } catch (err) {
      throw new HttpError(422, `Could not fetch image: ${err.message}`);
    }
    return store.updateApp(params.id, { image_url: saved.url });
  });
  // changes the makers proposed to listed apps: the same review as list_changes / review_change over MCP
  admin('GET', '/api/admin/changes', () => store.listChanges());

  // mails to makers: the five templates, what has gone out, previews and the admin's broadcasts
  admin('GET', '/api/admin/agents', ({ query }) => {
    const days = Number(query.get('days') || 30);
    if (![7, 30, 90].includes(days)) throw new HttpError(400, 'days must be 7, 30 or 90');
    return store.mcpUsage({ days });
  });
  admin('GET', '/api/admin/reports', ({ query }) => ({
    open: store.openReportCount(),
    reports: store.listReports({ status: ['open', 'handled', 'all'].includes(query.get('status')) ? query.get('status') : 'open' }),
  }));
  admin('POST', '/api/admin/reports/:id', async ({ req, params }) => {
    const b = check({ type: 'object', properties: { action: { type: 'string', enum: ['delist', 'resolved', 'dismissed'] }, note: { type: 'string', maxLength: 500 } }, required: ['action'], additionalProperties: false }, await readJson(req));
    const out = found(store.handleReport(needId(params.id), { action: b.action, note: b.note?.trim() || undefined }), 'Report not found');
    // a delisted app on Shipholm gives its skolappar address back
    const address = out.delisted_app_id ? await store.syncAddress(out.delisted_app_id) : null;
    return address ? { ...out, address } : out;
  });
  admin('POST', '/api/admin/confirm-email', async ({ req }) => {
    const b = check({ type: 'object', properties: { email: { type: 'string', format: 'email', maxLength: 254 } }, required: ['email'], additionalProperties: false }, await readJson(req));
    return { email: b.email, confirmed_apps: store.confirmAddress(b.email) };
  });
  admin('GET', '/api/admin/mailings', () => ({ ...store.mailingsOverview(), placeholders: PLACEHOLDERS }));
  const MAILING = {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: MAILINGS.map((m) => m.id) },
      ref: { type: 'string', maxLength: 60 },
      app_id: { type: 'string', format: 'uuid' },
      subject: { type: 'string', maxLength: 200 },
      body: { type: 'string', maxLength: 20000 },
      andringar: { type: 'string', maxLength: 5000 },
      galler_fran: { type: 'string', maxLength: 40 },
      dry_run: { type: 'boolean' },
    },
    required: ['kind'],
    additionalProperties: false,
  };
  const mailingVars = (b) => ({ ...(b.andringar ? { andringar: b.andringar } : {}), ...(b.galler_fran ? { galler_fran: b.galler_fran } : {}) });
  admin('POST', '/api/admin/mailings/preview', async ({ req }) => {
    const b = check(MAILING, await readJson(req));
    return found(store.previewMailing({ kind: b.kind, appId: b.app_id, subject: b.subject, body: b.body, vars: mailingVars(b) }), 'No such mail');
  });
  admin('POST', '/api/admin/mailings/send', async ({ req }) => {
    const b = check(MAILING, await readJson(req));
    const out = await store.sendBroadcast({ kind: b.kind, ref: b.ref, subject: b.subject, body: b.body, vars: mailingVars(b), dryRun: b.dry_run !== false });
    if (out.error) throw new HttpError(400, out.error);
    return out;
  });
  admin('POST', '/api/admin/apps/:id/change', async ({ req, params }) => {
    const body = check({ type: 'object', properties: { approve: { type: 'boolean' }, reason: { type: 'string', maxLength: 500 } }, required: ['approve'] }, await readJson(req));
    return found(store.reviewChange(needId(params.id), body.approve, body.reason || null), 'No change waits for this app');
  });
  admin('POST', '/api/admin/upload', async ({ req }) => {
    const buf = await readBody(req, MAX_IMAGE_BYTES);
    if (!sniffImage(buf)) throw new HttpError(415, 'Not a supported image (png, jpg, gif, webp, avif, ico, svg)');
    return { status: 201, body: { url: images.save(buf).url } };
  });
  admin('GET', '/api/admin/categories', () => store.listCategories().sort((a, b) => a.type.localeCompare(b.type) || a.sort_order - b.sort_order));
  admin('POST', '/api/admin/categories', async ({ req }) => {
    const body = check({ ...CATEGORY, required: ['name', 'slug', 'type'] }, await readJson(req));
    return { status: 201, body: store.createCategory(body) };
  });
  admin('PATCH', '/api/admin/categories/:id', async ({ req, params }) =>
    found(store.updateCategory(needId(params.id), check(CATEGORY, await readJson(req))), 'Category not found'));
  admin('DELETE', '/api/admin/categories/:id', ({ params }) => ({ deleted: found(store.deleteCategory(needId(params.id)), 'Category not found') && params.id }));
  admin('GET', '/api/admin/resources', () => store.listResources({ publishedOnly: false }).sort((a, b) => a.category.localeCompare(b.category) || a.sort_order - b.sort_order));
  admin('POST', '/api/admin/resources', async ({ req }) => {
    const body = check({ ...RESOURCE, required: ['title', 'slug', 'content', 'category'] }, await readJson(req));
    return { status: 201, body: store.createResource(body) };
  });
  admin('PATCH', '/api/admin/resources/:id', async ({ req, params }) =>
    found(store.updateResource(needId(params.id), check(RESOURCE, await readJson(req))), 'Resource not found'));
  admin('DELETE', '/api/admin/resources/:id', ({ params }) => ({ deleted: found(store.deleteResource(needId(params.id)), 'Resource not found') && params.id }));
  admin('GET', '/api/admin/ideas', () => store.listIdeas({ admin: true }));
  admin('GET', '/api/admin/ideas/stats', () => store.ideaStats());
  admin('PATCH', '/api/admin/ideas/:id', async ({ req, params }) =>
    found(store.updateIdea(needId(params.id), check(IDEA_PATCH, await readJson(req))), 'Idea not found'));
  admin('DELETE', '/api/admin/ideas/:id', ({ params }) => ({ deleted: found(store.deleteIdea(needId(params.id)), 'Idea not found') && params.id }));
  admin('GET', '/api/admin/settings', () => store.listSettings());
  admin('PUT', '/api/admin/settings/:key', async ({ req, params }) => {
    const key = decodeURIComponent(params.key);
    if (!/^[A-Za-z0-9_.-]{1,120}$/.test(key)) throw new HttpError(400, 'Invalid setting key');
    const body = await readJson(req);
    if (!('value' in body)) throw new HttpError(400, 'value: required');
    return store.setSetting(key, body.value);
  });
  admin('POST', '/api/admin/import', async ({ req }) => {
    const body = await readJson(req, 20 * MB);
    try {
      const out = await importer.run(body);
      store.fillSlugs();
      return out;
    } catch (err) {
      if (err instanceof ImportError) throw new HttpError(400, err.message);
      throw err;
    }
  });

  // ---------- request handling ----------

  async function handleMcp(req, res) {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' });
      res.end();
      return;
    }
    const role = mcpRole(req);
    const partner = partnerOf(req);
    const type = String(req.headers['content-type'] || '').toLowerCase();
    if (!type.startsWith('application/json')) throw new HttpError(415, 'Content-Type must be application/json');
    let body;
    try {
      body = JSON.parse((await readBody(req, MB)).toString('utf8'));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const out = await mcp.handle(body, {
      role,
      partner,
      // who an admin call is, kept with an approval (approved_by)
      actor: role === 'admin' ? keyName(req) : null,
      // the client's own name from its User-Agent (e.g. claude-code/1.2 -> claude-code); initialize also gives clientInfo
      client: String(req.headers['user-agent'] || '').split(/[\s/]/)[0],
      submitAllowed: () => (partner ? partnerSubmitLimiter.hit(partner) : submitLimiter.hit(clientIp(req))),
      checkAllowed: () => (role === 'admin' ? { ok: true } : partner ? partnerCheckLimiter.hit(partner) : checkLimiter.hit(clientIp(req))),
      recoverAllowed: () => recoverLimiter.hit(clientIp(req)),
    });
    if (out === null) {
      res.writeHead(202);
      res.end();
      return;
    }
    sendJson(res, 200, out);
  }

  function confirmPage(ok) {
    const title = ok ? 'Tack! Din e-postadress är bekräftad' : 'Länken fungerar inte';
    const text = ok
      ? 'Vi hör av oss när appen du tipsade om har granskats.'
      : 'Länken är ogiltig eller har redan använts på ett annat sätt. Kontrollera att du kopierat hela länken.';
    return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)} – Skolappar</title>
<style>body{font-family:ui-rounded,system-ui,sans-serif;background:#fffcf5;color:#1f1f33;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
main{max-width:480px;background:#fff;border-radius:24px;padding:32px;box-shadow:0 8px 30px rgba(0,0,0,.08);text-align:center}
a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:999px;background:#f0613a;color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p><a href="/">Till Skolappar</a></main></body></html>`;
  }

  function simplePage(title, text, extra = '') {
    return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)} – Skolappar</title>
<style>body{font-family:ui-rounded,system-ui,sans-serif;background:#fffcf5;color:#1f1f33;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
main{max-width:560px;background:#fff;border-radius:24px;padding:32px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
button,a.btn{display:inline-block;margin-top:16px;padding:12px 20px;border:0;border-radius:999px;background:#f0613a;color:#fff;text-decoration:none;font:inherit;font-weight:600;cursor:pointer}
li{margin:12px 0}code{display:block;margin-top:4px;padding:8px 10px;background:#f4efe3;border-radius:8px;word-break:break-all;user-select:all}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>${extra}</main></body></html>`;
  }

  function keysPage(apps) {
    if (!apps.length) return simplePage('Inga appar', 'Det finns inga appar för den här adressen längre.');
    const list = apps.map((a) => `<li><strong>${escapeHtml(a.title)}</strong><br>id: <code>${escapeHtml(a.id)}</code>nyckel: <code>${escapeHtml(a.app_key)}</code></li>`).join('');
    return simplePage('Nya nycklar', 'Ge id och nyckel till din agent. Nycklarna visas bara nu; de gamla gäller inte längre.', `<ul>${list}</ul><a class="btn" href="/">Till Skolappar</a>`);
  }

  /** The page for an unused <name>.<domain>: Kotten, the closest app names, the catalogue. */
  function noSuchAppPage(name, apps) {
    const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
    const distance = (a, b) => {
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
      for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      return d[a.length][b.length];
    };
    const wanted = slug(name);
    const close = apps.map((a) => {
      let host = '';
      try { host = new URL(a.url).hostname.split('.')[0]; } catch { /* none */ }
      const score = Math.min(distance(wanted, slug(host)), distance(wanted, slug(a.title)),
        slug(a.title).includes(wanted) || wanted.includes(slug(host)) ? 1 : 99);
      return { a, score };
    }).filter((x) => wanted.length >= 3 && x.score <= Math.max(2, Math.floor(wanted.length / 3)))
      .sort((x, y) => x.score - y.score).slice(0, 3).map((x) => x.a);
    const site = config.siteUrl;
    const list = close.length
      ? `<p>Menade du</p><ul>${close.map((a) => `<li><a href="${escapeHtml(a.url)}">${escapeHtml(a.title)}</a></li>`).join('')}</ul>`
      : '';
    return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Den appen finns inte – Skolappar</title><link rel="icon" href="${site}/favicon.svg" type="image/svg+xml">
<style>body{font-family:ui-rounded,system-ui,sans-serif;background:#fffcf5;color:#1f1f33;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px;text-align:center}
main{max-width:520px}img{width:140px;height:140px}h1{margin:.5em 0 .2em}ul{list-style:none;padding:0}li{margin:8px 0}a{color:#c2410c;font-weight:600}
a.btn{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#f0613a;color:#fff;text-decoration:none}</style></head>
<body><main><img src="${site}/icon-512.png" alt=""><h1>Den appen finns inte</h1>
<p>Kotten har letat, men ingen app heter <strong>${escapeHtml(name)}.${escapeHtml(baseHost)}</strong>.</p>${list}
<a class="btn" href="${site}/apps">Alla appar på Skolappar</a></main></body></html>`;
  }

  // When the site lives on www.<domain>, the bare <domain> redirects there (one address for
  // visitors and search engines). Other hosts – <app>.shipholm.dev, previews – are served as is.
  const canonicalHost = new URL(config.siteUrl).host.toLowerCase();
  const apexHost = canonicalHost.startsWith('www.') ? canonicalHost.slice(4) : null;
  const baseHost = apexHost || canonicalHost;
  // Domains the site had before (2026-11-26: skolappar.com -> skolappar.org). Their pages move to the
  // main address with a 301; what apps and agents call (/mcp, /api/…, /kotten.js, card images) and
  // anything that is not a GET is still answered there, since a redirected POST loses its body.
  const legacyDomains = String(config.env?.SITE_ALIASES ?? (baseHost === 'skolappar.com' ? '' : 'skolappar.com'))
    .split(',').map((d) => d.trim().toLowerCase()).filter((d) => d && d !== baseHost);
  const servedOnLegacy = (path) => path === '/mcp' || path === '/kotten.js' || path === '/healthz' || path.startsWith('/api/') || path.startsWith('/images/');

  async function handle(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const path = url.pathname;

    const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
    const legacy = legacyDomains.find((d) => host === d || host === `www.${d}`);
    if (legacy && (req.method === 'GET' || req.method === 'HEAD') && !servedOnLegacy(path)) {
      res.writeHead(301, { Location: config.siteUrl + (req.url || '/'), 'Cache-Control': 'public, max-age=86400' });
      return res.end();
    }
    if (apexHost && host === apexHost && path !== '/healthz') {
      const status = req.method === 'GET' || req.method === 'HEAD' ? 301 : 308;
      res.writeHead(status, { Location: config.siteUrl + (req.url || '/'), 'Cache-Control': 'public, max-age=86400' });
      return res.end();
    }

    // <something>.skolappar.org that no app has: the platform sends it here (a wildcard route with the
    // lowest priority) – a friendly page with Kotten and the apps whose names are closest, never the site itself
    const under = [baseHost, ...legacyDomains].find((d) => host.endsWith(`.${d}`) && host !== `www.${d}`);
    if (under && host !== canonicalHost && path !== '/healthz') {
      const name = host.slice(0, -(under.length + 1));
      return sendText(res, 404, noSuchAppPage(name, store.listPublicApps({ sort: 'recommended' })), 'text/html; charset=utf-8',
        { 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
    }

    if (path === '/healthz') {
      db.prepare('SELECT 1').get();
      return sendJson(res, 200, { ok: true, schema: schemaVersion(db) });
    }
    if (path === '/mcp') return handleMcp(req, res);

    if (path.startsWith('/api/')) {
      // crawlers may fetch the API (a page renders from it) but never list it
      res.setHeader('X-Robots-Tag', 'noindex');
      const candidates = routes.filter((r) => r.re.test(path));
      if (!candidates.length) throw new HttpError(404, 'Not found');
      const r = candidates.find((c) => c.method === req.method || (req.method === 'HEAD' && c.method === 'GET'));
      if (!r) {
        res.setHeader('Allow', [...new Set(candidates.map((c) => c.method))].join(', '));
        throw new HttpError(405, 'Method not allowed');
      }
      const m = r.re.exec(path);
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const result = await r.handler({ req, res, params, query: url.searchParams });
      if (result && typeof result === 'object' && 'status' in result && 'body' in result) {
        return sendJson(res, result.status, result.body);
      }
      return sendJson(res, 200, result);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && (path.startsWith('/nyckel/') || path.startsWith('/brev/av/')))) throw new HttpError(405, 'Method not allowed');

    if (path.startsWith('/images/')) {
      const f = images.file(path.slice('/images/'.length));
      if (!f) throw new HttpError(404, 'Not found');
      res.writeHead(200, {
        'Content-Type': f.type,
        'Content-Length': f.size,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      });
      if (req.method === 'HEAD') return res.end();
      f.stream().pipe(res);
      return;
    }
    // the starter template, live, and the skills as files
    if (path === '/starter') {
      res.writeHead(301, { Location: '/starter/' });
      return res.end();
    }
    if (path === '/starter/stationer') {
      res.writeHead(301, { Location: '/starter/stationer/' });
      return res.end();
    }
    const stationsFile = /^\/starter\/stationer\/([\w.-]*)$/.exec(path);
    if (stationsFile) {
      const f = content.starterStationsFile(stationsFile[1] || 'index.html');
      if (f) {
        return sendText(res, 200, f.content, f.type, {
          'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
          'Content-Security-Policy': "default-src 'self'; script-src 'self' https://www.skolappar.org; connect-src 'self' https://www.skolappar.org; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'",
        });
      }
    }
    // Kotten as SVG files, one per mood, for apps to download (scripts/kotten-svg.mjs makes them)
    const kottenFile = /^\/kotten\/([a-z]+(?:-utan)?\.svg)$/.exec(path);
    if (kottenFile && content.kottenFigure(kottenFile[1])) {
      return sendText(res, 200, content.kottenFigure(kottenFile[1]).content, 'image/svg+xml', {
        'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
      });
    }
    const starterFile = /^\/starter\/((?:ljud\/)?[\w.-]*)$/.exec(path);
    if (starterFile) {
      const f = content.starterFile(starterFile[1] || 'index.html');
      if (f) {
        return sendText(res, 200, f.content, f.type, {
          'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
          'Content-Security-Policy': "default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
        });
      }
    }
    if (path === '/kotten.js') {
      return sendText(res, 200, content.kotten, 'text/javascript; charset=utf-8', {
        'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
      });
    }
    if (path === '/skills' || path === '/skills/') {
      return sendJson(res, 200, content.skills.map((s) => ({ name: s.name, description: s.description, url: `${config.siteUrl}/skills/${s.name}/SKILL.md` })),
        { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' });
    }
    const skillFile = /^\/skills\/([\w-]+)\/SKILL\.md$/.exec(path);
    if (skillFile && content.skill(skillFile[1])) {
      return sendText(res, 200, content.skill(skillFile[1]).content, 'text/markdown; charset=utf-8', {
        'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
      });
    }
    if (path === '/guide.md') {
      return sendText(res, 200, guideMarkdown(), 'text/markdown; charset=utf-8', {
        'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
      });
    }
    if (path === '/llms.txt') {
      return sendText(res, 200, buildLlmsTxt(store, config.siteUrl), 'text/plain; charset=utf-8', {
        'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
      });
    }
    // IndexNow's key file: the search engines fetch it to know a ping is ours (server/indexnow.mjs)
    const keyFile = /^\/([0-9a-f]{32})\.txt$/.exec(path);
    if (keyFile && keyFile[1] === store.getSetting('indexnow_key')) {
      return sendText(res, 200, keyFile[1], 'text/plain; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
    }
    const sitemap = /^\/sitemap(?:-([a-z]+))?\.xml$/.exec(path);
    if (sitemap) {
      const body = buildSitemap(store, config.siteUrl, laroplan, stigen, sitemap[1] || null);
      if (body) return sendText(res, 200, body, 'application/xml; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
    }
    // new app keys: the mailed link shows a button first (a mail scanner opening it changes nothing)
    const keys = /^\/nyckel\/([^/]+)\/?$/.exec(path);
    if (keys) {
      const page = (status, html) => sendText(res, status, html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      if (req.method === 'POST') {
        const apps = store.finishKeyRecovery(keys[1]);
        return apps ? page(200, keysPage(apps)) : page(410, simplePage('Länken fungerar inte', 'Länken är för gammal eller redan använd. Be din agent fråga efter nya nycklar igen.'));
      }
      return store.keyRecoveryValid(keys[1])
        ? page(200, simplePage('Nya nycklar till dina appar', 'Tryck på knappen så får du en ny nyckel för varje app du skickat in. De gamla nycklarna slutar gälla.',
          `<form method="post"><button type="submit">Visa nya nycklar</button></form>`))
        : page(410, simplePage('Länken fungerar inte', 'Länken är för gammal eller redan använd. Be din agent fråga efter nya nycklar igen.'));
    }

    // stop the weekly letter: a button first, so a mail scanner opening the link changes nothing
    const stop = /^\/brev\/av\/([^/]+)\/?$/.exec(path);
    if (stop) {
      const page = (status, html) => sendText(res, status, html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      const gone = () => page(404, simplePage('Länken fungerar inte', 'Länken är inte giltig. Svara på mejlet om du vill sluta få fler.'));
      if (req.method === 'POST') {
        return store.stopDigest(stop[1]) ? page(200, simplePage('Klart', 'Du får inga fler veckobrev, uppföljningar eller nyheter från Skolappar. Apparna ligger kvar i katalogen som vanligt, och besked om granskning och ändrade villkor kommer fortfarande.', '<a class="btn" href="/">Till Skolappar</a>')) : gone();
      }
      return store.digestApp(stop[1])
        ? page(200, simplePage('Sluta få mejl från Skolappar?', 'Tryck på knappen så slutar veckobrevet, uppföljningarna och nyheterna att komma, för alla era appar. Besked om granskning och ändrade villkor kommer ändå.',
          '<form method="post"><button type="submit">Sluta skicka</button></form>'))
        : gone();
    }

    const confirm = /^\/bekrafta\/([^/]+)\/?$/.exec(path);
    if (confirm) {
      const ok = store.confirmEmail(confirm[1]);
      return sendText(res, ok ? 200 : 404, confirmPage(ok), 'text/html; charset=utf-8', { 'Cache-Control': 'no-store' });
    }

    if (statics.serveFile(req, res, path)) return;

    // Missing build assets must not turn into HTML.
    if (path.startsWith('/assets/')) throw new HttpError(404, 'Not found');
    // Every page gets its own title, description, canonical address and text in the HTML itself
    // (server/prerender.mjs); an address that is no page answers 404 with the app's "finns inte".
    const page = pageFor(path, { store, siteUrl: config.siteUrl, laroplan, stigen, siffror });
    if (page.location) {
      // the query (?klass=…, utm_…) goes along, unless the new address has its own
      const query = new URL(req.url, 'http://x').search;
      const location = page.location.includes('?') ? page.location : page.location + query;
      res.writeHead(page.status, { Location: location, 'Cache-Control': 'public, max-age=3600' });
      return res.end();
    }
    return statics.serveIndex(req, res, (html) => applyPage(html, page), page.status);
  }

  const server = http.createServer((req, res) => {
    const started = Date.now();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.on('finish', () => {
      const p = (req.url || '').split('?')[0];
      if (p === '/healthz' || p.startsWith('/assets/') || p.startsWith('/images/')) return;
      const shown = p.startsWith('/bekrafta/') ? '/bekrafta/…' : p.startsWith('/brev/av/') ? '/brev/av/…' : p;
      log.info?.(`${req.method} ${shown} ${res.statusCode} ${Date.now() - started}ms`);
    });
    handle(req, res).catch((err) => sendError(res, err));
  });
  // the weekly letter (Monday morning, once per week) and the follow-ups a week and a month after
  // publishing: looked at every hour (DIGEST=off stops both)
  // lessons (class mode) that ended more than a day ago are deleted on the same round, and once at start
  const cleanLessons = () => { try { store.cleanupLessons(); } catch (err) { log.warn?.(`lesson cleanup failed: ${err?.message || err}`); } };
  cleanLessons();
  const digestTimer = setInterval(() => {
    cleanLessons();
    // once a day: did Skolverket change the curriculum we store? (reads only; the answer is the setting curriculum_check)
    indexNow.maybeRun().catch((err) => log.warn?.(`indexnow failed: ${err?.message || err}`));
    store.retrySources().catch((err) => log.warn?.(`keeping code failed: ${err?.message || err}`));
    if (config.env?.CURRICULUM_CHECK !== 'off') maybeCheckCurriculum({ store, log }).catch((err) => log.warn?.(`curriculum check failed: ${err?.message || err}`));
    if (config.env?.DIGEST === 'off') return;
    store.maybeSendWeeklyDigest().catch((err) => log.warn?.(`weekly letter failed: ${err?.message || err}`));
    store.maybeSendFollowUps().catch((err) => log.warn?.(`follow-ups failed: ${err?.message || err}`));
    if (config.env?.JOURNEY !== 'off') journey.maybeRun().catch((err) => log.warn?.(`journey failed: ${err?.message || err}`));
  }, HOUR);
  digestTimer.unref?.();

  // the saved guide check of listed apps follows the live apps: a few of the oldest each round
  // (server/recheck.mjs; RECHECK=off stops it)
  const rechecker = createRechecker({ store, checkApp, log });
  const recheckTimer = config.env?.RECHECK === 'off' ? null : setInterval(() => {
    rechecker.runOnce().catch((err) => log.warn?.(`recheck failed: ${err?.message || err}`));
  }, RECHECK_EVERY);
  recheckTimer?.unref?.();

  server.requestTimeout = 120_000;
  server.headersTimeout = 30_000;

  function close() {
    clearInterval(digestTimer);
    if (recheckTimer) clearInterval(recheckTimer);
    eventLimiter.stop();
    lessonEventLimiter.stop();
    lessonLimiter.stop();
    lessonMissLimiter.stop();
    submitLimiter.stop();
    checkLimiter.stop();
    uploadLimiter.stop();
    recoverLimiter.stop();
    partnerSubmitLimiter.stop();
    partnerCheckLimiter.stop();
    partnerUploadLimiter.stop();
    ideaLimiter.stop();
    voteLimiter.stop();
    searchMissLimiter.stop();
    return new Promise((resolve) => {
      server.close(() => {
        try { db.close(); } catch { /* already closed */ }
        resolve();
      });
      server.closeAllConnections?.();
    });
  }

  return { server, store, db, images, mailer, close, rechecker, limiters: { submitLimiter, ideaLimiter, voteLimiter, lessonLimiter, lessonMissLimiter } };
}
