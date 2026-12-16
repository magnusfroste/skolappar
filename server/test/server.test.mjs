import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, schemaVersion, LATEST_SCHEMA_VERSION } from '../db.mjs';
import { parseKeyHashes } from '../app.mjs';
import { startServer, startImageServer, api, samplePayload, CAT, APP1, APP2, PENDING, IDEA1, PNG } from './helpers.mjs';

// Shipholm's own tools and fields, which the guide and skills point to (called on api.shipholm.com/mcp)
const SHIPHOLM_NAMES = ['enable_ai', 'app_attestation', 'shipholm_attestation', 'rebuild_app', 'offer_source'];
// submit_app's fields and answers, which the guide and skills name too
const FIELD_NAMES = ['app_type', 'unknown_curriculum_ids', 'curriculum_suggestions', 'needs_internet', 'dry_run', 'needs_work', 'source_url'];
// tools on Bildstöd's own MCP (bildstod.skolappar.org/mcp), the sister site's picture library
const BILDSTOD_NAMES = ['find_symbol', 'get_symbol'];

const KEY = 'test-admin-key';
const AGENT_KEY = 'skol_test-agent-key';
const AGENT_HASH = createHash('sha256').update(AGENT_KEY).digest('hex');

describe('schema', () => {
  test('creates the latest schema and is stable when reopened', () => {
    const dir = mkdtempSync(join(tmpdir(), 'skolappar-db-'));
    try {
      const db = openDatabase(dir);
      assert.equal(schemaVersion(db), LATEST_SCHEMA_VERSION);
      const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((r) => r.name);
      for (const t of ['apps', 'categories', 'app_categories', 'resources', 'settings', 'ideas', 'app_upvotes', 'idea_upvotes', 'app_open_events', 'schema_version']) {
        assert.ok(tables.includes(t), `table ${t} exists`);
      }
      assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      db.close();
      const again = openDatabase(dir);
      assert.equal(schemaVersion(again), LATEST_SCHEMA_VERSION);
      assert.equal(again.prepare('SELECT COUNT(*) AS n FROM schema_version').get().n, 1);
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('without ADMIN_KEY', () => {
  let s;
  before(async () => { s = await startServer({ adminKey: '' }); });
  after(() => s.stop());

  test('healthz answers 200', async () => {
    const r = await api(s.base)('GET', '/healthz');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
  });

  test('admin API and import refuse with 503; /mcp answers with the open tools only', async () => {
    const call = api(s.base, { key: 'anything' });
    for (const [method, path, body] of [['GET', '/api/admin/check'], ['POST', '/api/admin/import', {}]]) {
      const r = await call(method, path, body);
      assert.equal(r.status, 503, `${method} ${path}`);
      assert.equal(r.json.error, 'ADMIN_KEY not set');
    }
    const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    assert.equal((await call('POST', '/mcp', list)).status, 401, 'a key nobody issued is refused');
    const open = await api(s.base)('POST', '/mcp', list);
    assert.equal(open.status, 200);
    assert.ok(open.json.result.tools.some((t) => t.name === 'submit_app'));
    assert.ok(!open.json.result.tools.some((t) => t.name === 'update_app'));
  });

  test('public site still works', async () => {
    const call = api(s.base);
    assert.equal((await call('GET', '/api/apps')).status, 200);
    const page = await call('GET', '/apps');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-cache');
  });
});

describe('with ADMIN_KEY', () => {
  let s;
  let images;
  let admin;
  let pub;
  let importResult;

  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY, agentKeyHashes: parseKeyHashes(` ${AGENT_HASH.toUpperCase()}, not-a-hash`) });
    admin = api(s.base, { key: KEY });
    pub = api(s.base);
    importResult = await admin('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => {
    await s.stop();
    await images.stop();
  });

  test('admin auth: wrong or missing key is 401, right key is 200', async () => {
    assert.equal((await pub('GET', '/api/admin/check')).status, 401);
    assert.equal((await api(s.base, { key: 'wrong' })('GET', '/api/admin/check')).status, 401);
    assert.equal((await admin('GET', '/api/admin/check')).status, 200);
    assert.equal((await api(s.base, { key: 'wrong' })('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 401);
  });

  test('agent key: opens /mcp (Bearer or X-Api-Key) but not the admin API', async () => {
    const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    assert.equal((await api(s.base, { key: AGENT_KEY })('POST', '/mcp', list)).status, 200);
    const viaHeader = await fetch(`${s.base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': AGENT_KEY }, body: JSON.stringify(list) });
    assert.equal(viaHeader.status, 200);
    assert.equal((await api(s.base, { key: `${AGENT_KEY}x` })('POST', '/mcp', list)).status, 401);
    assert.equal((await api(s.base, { key: AGENT_KEY })('GET', '/api/admin/check')).status, 401);
  });

  test('approval: kept with time and who, through MCP with an agent key', async () => {
    const agent = api(s.base, { key: AGENT_KEY });
    const call = (name, args) => agent('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
      { 'User-Agent': 'claude-code/1.0' });
    const made = await call('create_app', { title: 'Godkännandeprov', description: 'Ett prov av godkännandet.', url: 'https://godkannande.example.org', status: 'pending' });
    const id = made.json.result.structuredContent.result.app.id;
    assert.equal(made.json.result.structuredContent.result.app.approved_at, null, 'a pending app is not approved');
    const hash = createHash('sha256').update(AGENT_KEY).digest('hex').slice(0, 8);
    const up = (await call('update_app', { id, status: 'approved' })).json.result.structuredContent.result.app;
    assert.ok(up.approved_at);
    assert.equal(up.approved_by, `agentnyckel ${hash} (MCP, claude-code)`);
    const featured = (await call('update_app', { id, status: 'featured' })).json.result.structuredContent.result.app;
    assert.equal(featured.approved_at, up.approved_at, 'approved to featured is not a new approval');
    const listedAtOnce = (await call('create_app', { title: 'Direktlistad', description: 'Listas direkt av admin.', url: 'https://direkt.example.org' })).json.result.structuredContent.result.app;
    assert.ok(listedAtOnce.approved_at);
    assert.equal(listedAtOnce.approved_by, `agentnyckel ${hash} (MCP, claude-code)`);
    // leave the catalogue as the later tests count it
    for (const app of [id, listedAtOnce.id]) assert.equal((await call('delete_app', { id: app })).status, 200);
  });

  test('import stores rows and downloads images', async () => {
    assert.equal(importResult.status, 200, importResult.text);
    const { imported, images: img } = importResult.json;
    assert.deepEqual(
      [imported.categories, imported.apps, imported.app_categories, imported.resources, imported.settings, imported.ideas],
      [3, 3, 4, 2, 5, 1]
    );
    assert.equal(img.found, 2); // app image + branding logo; the mShots URL is left alone
    assert.equal(img.stored, 2);
    assert.equal(img.errors.length, 0);

    const app = (await pub('GET', `/api/apps/${APP1}`)).json;
    assert.match(app.image_url, /^\/images\/[0-9a-f]{32}\.png$/);
    assert.equal(app.profile.display_name, 'Magnus');
    assert.equal(app.is_featured, true);
    assert.equal(app.created_at, '2025-12-06T10:00:00.000Z');
    assert.deepEqual(app.categories.map((c) => c.slug).sort(), ['fk-2', 'matte']);

    const imgRes = await fetch(s.base + app.image_url);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await imgRes.arrayBuffer()), PNG);

    const settings = (await pub('GET', '/api/settings')).json;
    assert.match(settings.brand_logo_url, /^\/images\/[0-9a-f]{32}\.png$/);
    assert.equal(settings.site_url, 'https://skolappar.test', 'the address the site runs on, not the imported setting');
    assert.deepEqual(settings.theme_colors, { primary: '12 90% 58%' });
    assert.equal(settings.show_top_ideas, true);
    const mshots = (await pub('GET', `/api/apps/${APP2}`)).json;
    assert.match(mshots.image_url, /^https:\/\/s\.wordpress\.com\/mshots/);
  });

  test('import is idempotent', async () => {
    const hitsBefore = images.hits;
    const again = await admin('POST', '/api/admin/import', samplePayload(images.base));
    assert.equal(again.status, 200);
    assert.equal(again.json.images.downloaded, 0);
    assert.equal(images.hits, hitsBefore, 'no image downloaded twice');
    const { db } = s.app;
    const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    assert.deepEqual([n('categories'), n('apps'), n('app_categories'), n('resources'), n('settings'), n('ideas')], [3, 3, 4, 2, 5, 1]);
    assert.equal(db.prepare('SELECT upvotes_count FROM apps WHERE id = ?').get(APP1).upvotes_count, 3);
  });

  test('import rejects bad input and reports failed images', async () => {
    assert.equal((await admin('POST', '/api/admin/import', { apps: 'nope' })).status, 400);
    assert.equal((await admin('POST', '/api/admin/import', '{bad', { 'Content-Type': 'application/json' })).status, 400);
    const r = await admin('POST', '/api/admin/import', {
      apps: [{ id: '99999999-9999-4999-8999-999999999999', title: 'Trasig bild', url: 'https://x.example', status: 'approved', image_url: `${images.base}/missing.png` }],
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.images.errors.length, 1);
    const app = (await pub('GET', '/api/apps/99999999-9999-4999-8999-999999999999')).json;
    assert.equal(app.image_url, `${images.base}/missing.png`); // kept as it was
    await admin('DELETE', '/api/admin/apps/99999999-9999-4999-8999-999999999999');
  });

  test('public catalogue: only approved apps, filters, search, related', async () => {
    const all = (await pub('GET', '/api/apps?sort=popular')).json;
    assert.deepEqual(all.map((a) => a.id), [APP1, APP2]);
    assert.equal(all[0].submitter_email, undefined);
    assert.deepEqual((await pub('GET', '/api/apps?subjects=matte&ages=fk-2')).json.map((a) => a.id), [APP1]);
    assert.deepEqual((await pub('GET', '/api/apps?types=spel')).json.map((a) => a.id), [APP2]);
    assert.deepEqual((await pub('GET', '/api/apps?search=minus')).json.map((a) => a.id), [APP2]);
    assert.deepEqual((await pub('GET', '/api/apps?search=%25')).json, []);
    assert.equal((await pub('GET', `/api/apps/${PENDING}`)).status, 404);
    const related = (await pub('GET', `/api/apps/${APP1}/related`)).json;
    assert.deepEqual(related.map((a) => a.id), [APP2]);
    // every card frames its image in the subject's colour, so each list carries the subject's slug and type
    const subject = (list) => list.map((a) => a.categories.find((c) => c.type === 'subject')?.slug);
    assert.deepEqual(subject(related), ['matte']);
    for (const path of ['/api/apps/top', '/api/apps/recent']) {
      const list = (await pub('GET', path)).json;
      assert.ok(list.length && subject(list).every((slug) => slug === 'matte'), path);
    }
    const stats = (await pub('GET', '/api/stats')).json;
    assert.deepEqual(stats, { apps: 2, creators: 2, subjects: 1, upvotes: 4 });
    assert.equal((await pub('GET', '/api/resources')).json.length, 1);
    assert.equal((await pub('GET', '/api/resources/utkast')).status, 404);
    assert.equal((await pub('GET', '/api/resources/kom-igang')).json.content, '# Hej');
  });

  test('click counting only counts public apps and is logged as an event', async () => {
    assert.equal((await pub('POST', `/api/apps/${APP1}/click`)).json.counted, true);
    assert.equal((await pub('POST', `/api/apps/${PENDING}/click`)).json.counted, false);
    assert.equal((await pub('GET', `/api/apps/${APP1}`)).json.clicks_count, 11);
    const report = (await admin('GET', '/api/admin/analytics?days=7')).json;
    assert.equal(report.period_opens, 1);
    assert.equal(report.daily.length, 7);
    assert.equal(report.apps[0].id, APP1);
  });

  test('upvotes toggle per anonymous voter', async () => {
    const voter = { 'X-Voter-Id': 'browser-0123456789abcdef' };
    const other = { 'X-Voter-Id': 'browser-fedcba9876543210' };
    assert.equal((await pub('POST', `/api/apps/${APP2}/upvote`)).status, 400);
    let r = await pub('POST', `/api/apps/${APP2}/upvote`, undefined, voter);
    assert.deepEqual(r.json, { upvoted: true, upvotes_count: 2 });
    r = await pub('POST', `/api/apps/${APP2}/upvote`, undefined, other);
    assert.deepEqual(r.json, { upvoted: true, upvotes_count: 3 });
    assert.deepEqual((await pub('GET', '/api/upvotes', undefined, voter)).json, { apps: [APP2], ideas: [] });
    r = await pub('POST', `/api/apps/${APP2}/upvote`, undefined, voter);
    assert.deepEqual(r.json, { upvoted: false, upvotes_count: 2 });
    assert.deepEqual((await pub('GET', '/api/upvotes', undefined, voter)).json, { apps: [], ideas: [] });
    r = await pub('POST', `/api/ideas/${IDEA1}/upvote`, undefined, voter);
    assert.deepEqual(r.json, { upvoted: true, upvotes_count: 3 });
    assert.equal((await pub('POST', `/api/apps/${PENDING}/upvote`, undefined, voter)).status, 404);
    // Only a hash is stored, never the browser's id.
    const rows = s.app.db.prepare('SELECT voter_hash FROM app_upvotes').all();
    assert.ok(rows.every((x) => /^[0-9a-f]{64}$/.test(x.voter_hash)));
  });

  test('ideas: anonymous creation and admin status changes', async () => {
    const bad = await pub('POST', '/api/ideas', { title: 'x' });
    assert.equal(bad.status, 400);
    const r = await pub('POST', '/api/ideas', { title: 'Glosor', description: 'Ett glosspel för engelska', target_age: 'Mellanstadiet', email: 'a@b.se' });
    assert.equal(r.status, 201);
    const idea = (await pub('GET', `/api/ideas/${r.json.id}`)).json;
    assert.equal(idea.status, 'open');
    assert.equal(idea.submitter_email, undefined);
    const patched = await admin('PATCH', `/api/admin/ideas/${r.json.id}`, { status: 'claimed', claimer_name: 'Hermes' });
    assert.equal(patched.json.status, 'claimed');
    assert.equal(patched.json.claimer.display_name, 'Hermes');
    assert.ok(patched.json.claimed_at);
    assert.equal((await pub('GET', '/api/ideas/top')).json[0].id, IDEA1);
  });

  test('settings and app edits via the admin API', async () => {
    const put = await admin('PUT', '/api/admin/settings/brand_tagline', { value: 'Ny slogan' });
    assert.equal(put.status, 200);
    assert.equal((await pub('GET', '/api/settings')).json.brand_tagline, 'Ny slogan');
    const patch = await admin('PATCH', `/api/admin/apps/${APP2}`, { title: 'Minusmästaren', category_ids: [CAT.math] });
    assert.equal(patch.status, 200);
    assert.equal(patch.json.app.title, 'Minusmästaren');
    assert.deepEqual(patch.json.app.categories.map((c) => c.id), [CAT.math]);
    assert.equal((await admin('PATCH', `/api/admin/apps/${APP2}`, { image_url: 'javascript:alert(1)' })).status, 400);
    const upload = await admin('POST', '/api/admin/upload', PNG, { 'Content-Type': 'image/png' });
    assert.equal(upload.status, 201);
    assert.match(upload.json.url, /^\/images\//);
    assert.equal((await admin('POST', '/api/admin/upload', Buffer.from('hello'), { 'Content-Type': 'image/png' })).status, 415);
  });

  test('submissions: validation, confirmation link, approval mail and rate limit', async () => {
    const ip = { 'X-Forwarded-For': '203.0.113.7' };
    const bad = [
      { email: 'a@b.se' },
      { url: 'https://ok.example' },
      { url: 'javascript:alert(1)', email: 'a@b.se' },
      { url: 'ftp://x.example', email: 'a@b.se' },
      { url: `https://x.example/${'a'.repeat(2100)}`, email: 'a@b.se' },
      { url: 'https://ok.example', email: 'not-an-email' },
    ];
    for (const body of bad) assert.equal((await pub('POST', '/api/submissions', body, ip)).status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal((await pub('POST', '/api/submissions', 'url=x', { ...ip, 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);

    const ok = await pub('POST', '/api/submissions', { url: 'https://nytt.example/spel', email: 'Tipsare@Example.se', accept_terms: true, title: 'Nytt spel', note: 'Min dotter älskar det' }, ip);
    assert.equal(ok.status, 201, ok.text);
    assert.ok(s.log.lines.some((l) => l.startsWith('mail not configured – would send')));
    assert.ok(!s.log.lines.some((l) => /tipsare@example\.se/i.test(l)), 'email addresses are never logged');

    // Already listed apps are refused.
    const dup = await pub('POST', '/api/submissions', { url: 'https://plus.example', email: 'a@b.se', accept_terms: true }, { 'X-Forwarded-For': '198.51.100.1' });
    assert.equal(dup.status, 409);

    const pending = (await admin('GET', '/api/admin/apps?status=pending')).json.find((a) => a.url === 'https://nytt.example/spel');
    assert.equal(pending.status, 'pending');
    assert.equal(pending.submitter_email, 'Tipsare@Example.se');
    assert.equal(pending.email_confirmed, false);
    assert.equal(pending.submitter_note, 'Min dotter älskar det');
    assert.equal(pending.mail.confirm.status, 'not_configured');
    assert.ok(pending.mail.confirm.at);
    assert.equal(pending.mail.published, null);
    const resent = await admin('POST', `/api/admin/apps/${pending.id}/resend-mail`, { kind: 'confirm' });
    assert.equal(resent.status, 200, resent.text);
    assert.equal(resent.json.result.reason, 'not_configured');
    assert.equal((await admin('POST', `/api/admin/apps/${pending.id}/resend-mail`, { kind: 'published' })).json.reason, 'email_not_confirmed');
    assert.equal((await admin('POST', `/api/admin/apps/${pending.id}/resend-mail`, { kind: 'other' })).status, 400);
    assert.equal((await pub('GET', `/api/apps/${pending.id}`)).status, 404);

    const { confirm_token: token } = s.app.db.prepare('SELECT confirm_token FROM apps WHERE id = ?').get(pending.id);
    assert.equal((await pub('GET', '/bekrafta/not-a-valid-token-at-all')).status, 404);
    const page = await pub('GET', `/bekrafta/${token}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /bekräftad/);
    assert.equal((await admin('GET', `/api/admin/apps/${pending.id}`)).json.email_confirmed, true);

    const before = s.log.lines.length;
    const approved = await admin('PATCH', `/api/admin/apps/${pending.id}`, { status: 'approved' });
    assert.equal(approved.json.app.status, 'approved');
    assert.ok(approved.json.app.published_notified_at);
    assert.ok(approved.json.app.approved_at, 'the approval time is kept');
    assert.equal(approved.json.app.approved_by, 'admin-nyckeln (admin-API)');
    assert.ok(s.log.lines.slice(before).some((l) => l.includes('would send "Nu finns')));
    const afterApproval = (await admin('GET', `/api/admin/apps/${pending.id}`)).json;
    assert.equal(afterApproval.mail.published.status, 'not_configured');
    const again = await admin('POST', `/api/admin/apps/${pending.id}/resend-mail`, { kind: 'confirm' });
    assert.equal(again.status, 409);
    assert.equal(again.json.reason, 'already_confirmed');
    assert.equal((await admin('POST', `/api/admin/apps/${pending.id}/resend-mail`, { kind: 'published' })).status, 200);
    assert.equal((await admin('POST', '/api/admin/apps/00000000-0000-4000-8000-000000000000/resend-mail', { kind: 'confirm' })).status, 404);

    // Rate limit: 5 per hour per IP (this IP has used 1).
    for (let i = 0; i < 4; i++) {
      assert.equal((await pub('POST', '/api/submissions', { url: `https://flood${i}.example`, email: 'a@b.se', accept_terms: true }, ip)).status, 201);
    }
    const limited = await pub('POST', '/api/submissions', { url: 'https://flood9.example', email: 'a@b.se', accept_terms: true }, ip);
    assert.equal(limited.status, 429);
    assert.ok(limited.json.retry_after > 0);
    assert.equal((await pub('POST', '/api/submissions', { url: 'https://other.example', email: 'a@b.se', accept_terms: true }, { 'X-Forwarded-For': '198.51.100.2' })).status, 201);
  });

  test('request bodies are limited', async () => {
    const huge = JSON.stringify({ url: 'https://x.example', email: 'a@b.se', note: 'x'.repeat(1.2 * 1024 * 1024) });
    const r = await pub('POST', '/api/submissions', huge, { 'X-Forwarded-For': '198.51.100.3' });
    assert.equal(r.status, 413);
  });

  test('MCP: initialize, tools/list and tools/call', async () => {
    const init = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.protocolVersion, '2025-06-18');
    assert.ok(init.json.result.capabilities.tools);

    const note = await admin('POST', '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(note.status, 202);

    const list = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const names = list.json.result.tools.map((t) => t.name);
    // the image guideline: a moment inside the game, no bright start page, and the card draws the frame
    const hint = list.json.result.tools.find((t) => t.name === 'set_app_image').description;
    assert.match(hint, /inifrån själva spelet/);
    assert.match(hint, /1200×900/);
    assert.match(hint, /kortet lägger själv en ram/);
    assert.doesNotMatch(hint, /ljus bild/);
    for (const n of ['list_submissions', 'resend_mail', 'list_apps', 'update_app', 'set_app_image', 'list_categories', 'set_setting', 'app_analytics', 'platform_stats']) {
      assert.ok(names.includes(n), n);
    }
    for (const n of ['list_users', 'set_user_role', 'list_comments', 'delete_comment', 'admin_users']) assert.ok(!names.includes(n), n);
    assert.ok(list.json.result.tools.every((t) => t.inputSchema.type === 'object'));

    const call = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_categories', arguments: { type: 'subject' } } });
    assert.equal(call.status, 200);
    assert.equal(call.json.result.isError, undefined);
    assert.deepEqual(call.json.result.structuredContent.result.map((c) => c.slug), ['matte']);

    const image = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'set_app_image', arguments: { id: APP2, image_url: `${images.base}/shot.png` } } });
    assert.match(image.json.result.structuredContent.result.app.image_url, /^\/images\//);

    const invalid = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_app', arguments: { id: 'nope' } } });
    assert.equal(invalid.json.result.isError, true);
    const unknown = await admin('POST', '/mcp', { jsonrpc: '2.0', id: 6, method: 'nope' });
    assert.equal(unknown.json.error.code, -32601);
  });

  test('an app has one readable address: /app/<slug>; its id redirects there with the query', async () => {
    const old = await fetch(`${s.base}/app/${APP1}?klass=ABC234`, { redirect: 'manual' });
    assert.equal(old.status, 301);
    assert.equal(old.headers.get('location'), '/app/plusspelet?klass=ABC234');
    assert.equal((await pub('GET', '/api/apps/plusspelet')).json.id, APP1);
    assert.equal((await pub('GET', `/api/apps/${APP1}`)).json.slug, 'plusspelet');
    assert.ok(Array.isArray((await pub('GET', '/api/apps/plusspelet/related')).json));
    assert.equal((await pub('GET', '/app/finns-inte-alls')).status, 404);
  });

  test('app pages, llms.txt and sitemap.xml', async () => {
    const page = await pub('GET', `/app/${APP1}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /<title>Plusspelet \| Skolappar<\/title>/);
    assert.match(page.text, /og:image" content="https:\/\/skolappar\.test\/images\//);
    const pendingPage = await pub('GET', `/app/${PENDING}`);
    assert.doesNotMatch(pendingPage.text, /Hemlig/);

    const llms = await pub('GET', '/llms.txt');
    assert.equal(llms.status, 200);
    assert.match(llms.text, /https:\/\/skolappar\.test\/app\/plusspelet\)/);
    assert.doesNotMatch(llms.text, /Hemlig/);
    const index = await pub('GET', '/sitemap.xml');
    assert.match(index.headers.get('content-type'), /application\/xml/);
    assert.match(index.text, /<sitemapindex /);
    for (const part of ['pages', 'apps', 'laroplan', 'stigen']) assert.match(index.text, new RegExp(`<loc>https://skolappar\\.test/sitemap-${part}\\.xml</loc>`));
    const apps = await pub('GET', '/sitemap-apps.xml');
    assert.match(apps.text, /<url><loc>https:\/\/skolappar\.test\/app\/plusspelet<\/loc><lastmod>\d{4}-\d\d-\d\d<\/lastmod><\/url>/);
    const pages = (await pub('GET', '/sitemap-pages.xml')).text;
    assert.match(pages, /resurser\/tips\/kom-igang/);
    assert.doesNotMatch(pages, /utkast|changefreq|priority/);
    assert.equal((await pub('GET', '/sitemap-nope.xml')).status, 404);
  });

  test('/for-skolor is prerendered from its Markdown file and in the sitemap', async () => {
    const page = await pub('GET', '/for-skolor');
    assert.equal(page.status, 200);
    assert.match(page.text, /<title>För skolor \| Skolappar<\/title>/);
    assert.match(page.text, /<link rel="canonical" href="https:\/\/skolappar\.test\/for-skolor"/);
    assert.match(page.text, /<main class="ssr"><article><h1>Skolappar för skolor<\/h1>/);
    assert.match(page.text, /<h2>Personuppgiftsbiträdesavtal<\/h2>/);
    assert.match(page.text, /<blockquote>/, 'the short answer in a box at the top');
    assert.doesNotMatch(page.text, /^---/m, 'no front matter in the text');
    assert.match((await pub('GET', '/sitemap-pages.xml')).text, /<loc>https:\/\/skolappar\.test\/for-skolor<\/loc>/);
  });

  test('an agent edits parts of an article over MCP', async () => {
    let n = 0;
    const call = async (who, name, args = {}) => {
      const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
      if (r.json.error) return { ok: false, text: r.json.error.message };
      const res = r.json.result;
      return { ok: !res.isError, text: res.content[0].text, data: res.structuredContent?.result ?? res.structuredContent };
    };
    const id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const before = (await call(admin, 'get_resource', { slug: 'kom-igang' })).data;
    assert.equal(before.id, id);
    const r = await call(admin, 'edit_resource', { id, edits: [{ old_str: '# Hej', new_str: '# Hej\n\n## Steg\n\nGör så här.' }] });
    assert.equal(r.ok, true, r.text);
    assert.match((await call(admin, 'edit_resource', { id, edits: [{ section: 'Steg', content: 'Gör så här i stället.' }] })).data.content, /## Steg\n\nGör så här i stället\./);
    const bad = await call(admin, 'edit_resource', { id, edits: [{ old_str: 'finns inte', new_str: 'x' }] });
    assert.equal(bad.ok, false);
    assert.match((await call(admin, 'get_resource', { id })).data.content, /i stället/, 'a failed edit changes nothing');
    assert.equal((await call(pub, 'edit_resource', { id, edits: [{ old_str: 'Hej', new_str: 'x' }] })).ok, false, 'not without a key');
  });

  test('every page has its own title, description, canonical address and text in the HTML; no page is 404', async () => {
    const meta = (html, re) => re.exec(html)?.[1];
    const canonical = (html) => meta(html, /<link rel="canonical" href="([^"]+)"/);

    const app = await pub('GET', `/app/${APP1}`);
    assert.equal(canonical(app.text), 'https://skolappar.test/app/plusspelet', 'an app page is not a copy of the start page');
    assert.match(app.text, /<main class="ssr"><h1>Plusspelet<\/h1>/);
    assert.match(app.text, /"@type":"LearningResource"/);
    assert.ok(app.text.indexOf('class="ssr"') > app.text.indexOf('app-loading'), 'the text comes after the loading screen');

    const article = await pub('GET', '/resurser/tips/kom-igang');
    assert.equal(article.status, 200);
    assert.equal(canonical(article.text), 'https://skolappar.test/resurser/tips/kom-igang');
    assert.match(article.text, /<title>Kom igång \| Skolappar<\/title>/);
    assert.match(article.text, /name="description" content="Så börjar du"/);
    assert.match(article.text, /"@type":"Article"/);
    assert.equal((await pub('GET', '/resurser/tips/finns-inte')).status, 404);
    assert.equal(canonical((await pub('GET', '/resurser/tips')).text), 'https://skolappar.test/resurser/tips');

    const guide = await pub('GET', '/bygg');
    assert.match(guide.text, /<h1>Så bygger du en skolapp<\/h1>/);
    assert.match(guide.text, /<h2>/);

    const home = await pub('GET', '/');
    assert.equal(canonical(home.text), 'https://skolappar.test/');
    assert.match(home.text, /href="\/app\/plusspelet"/);
    assert.doesNotMatch(home.text, /Hemlig/, 'nothing unreviewed');

    // subject pages: a subject with apps; a subject or grade without enough apps is no page
    const subject = await pub('GET', '/appar/matte');
    assert.equal(subject.status, 200);
    assert.match(subject.text, /<h1>Matteappar för barn<\/h1>/);
    assert.match(subject.text, /"@type":"CollectionPage"/);
    assert.equal((await pub('GET', '/api/landing/matte')).json.apps.length, 2);
    assert.equal((await pub('GET', '/appar/kreativt')).status, 404);
    assert.equal((await pub('GET', '/appar/matte/7-9')).status, 404);
    assert.equal((await pub('GET', '/api/landing/nope')).status, 404);
    assert.match((await pub('GET', '/sitemap-pages.xml')).text, /<loc>https:\/\/skolappar\.test\/appar\/matte<\/loc>/);

    // a hidden article goes where the setting says; an article under another category moves to its own
    const manual = (path) => fetch(s.base + path, { redirect: 'manual' });
    assert.equal((await manual('/resurser/tips/gammal-artikel')).status, 404);
    await admin('PUT', '/api/admin/settings/resource_redirects', { value: { 'gammal-artikel': '/resurser/tips/kom-igang' } });
    const moved = await manual('/resurser/tips/gammal-artikel');
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('location'), '/resurser/tips/kom-igang');
    const wrongCategory = await manual('/resurser/lara/kom-igang');
    assert.equal(wrongCategory.status, 301);
    assert.equal(wrongCategory.headers.get('location'), '/resurser/tips/kom-igang');

    // an unused <name>.<domain>: Kotten's page with the closest app names, never the site
    const byHost = (host) => new Promise((resolve, reject) => {
      const u = new URL(s.base);
      http.get({ hostname: u.hostname, port: u.port, path: '/', headers: { Host: host } }, (r) => {
        let body = '';
        r.on('data', (c) => { body += c; });
        r.on('end', () => resolve({ status: r.statusCode, text: body }));
      }).on('error', reject);
    });
    const sub = await byHost('plusspel.skolappar.test');
    assert.equal(sub.status, 404);
    const subText = sub.text;
    assert.match(subText, /Den appen finns inte/);
    assert.match(subText, /plusspel\.skolappar\.test/);
    assert.match(subText, /Menade du.*Plusspelet/s);
    assert.doesNotMatch(subText, /id="root"/);
    assert.equal((await byHost('www.skolappar.test')).status, 200, 'the site itself is not touched');

    const none = await pub('GET', '/finns-inte');
    assert.equal(none.status, 404);
    assert.match(none.text, /name="robots" content="noindex, follow"/);
    assert.doesNotMatch(none.text, /rel="canonical"/);
    assert.match((await pub('GET', '/admin')).text, /noindex/);
  });

  test('static files: hashed assets are immutable, unknown API paths are JSON 404', async () => {
    const asset = await pub('GET', '/assets/app-abc123.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('cache-control'), /immutable/);
    assert.equal((await pub('GET', '/assets/missing.js')).status, 404);
    const outside = await pub('GET', '/../../etc/passwd'); // normalised to the SPA (a page that does not exist), never a file outside dist
    assert.equal(outside.status, 404);
    assert.match(outside.headers.get('content-type'), /text\/html/);
    assert.doesNotMatch(outside.text, /root:/);
    const nf = await pub('GET', '/api/nope');
    assert.equal(nf.status, 404);
    assert.equal(nf.json.error, 'Not found');
    assert.equal((await pub('DELETE', '/api/apps')).status, 405);
  });
});

describe('mail failures are recorded', () => {
  let s;
  let mailApi;
  before(async () => {
    mailApi = await startImageServer();
    s = await startServer({ env: { MAIL_PROVIDER: 'resend', MAIL_API_URL: `${mailApi.base}/missing`, MAIL_API_KEY: 'k', MAIL_FROM: 'Skolappar <hej@skolappar.test>' } });
  });
  after(async () => { await s.stop(); await mailApi.stop(); });

  test('a failed confirmation shows in the admin view and can be sent again', async () => {
    const pub = api(s.base);
    const admin = api(s.base, { key: KEY });
    assert.equal((await pub('POST', '/api/submissions', { url: 'https://fail.example', email: 'x@example.se', accept_terms: true })).status, 201);
    let app;
    for (let i = 0; i < 50 && !app?.mail?.confirm; i++) {
      app = (await admin('GET', '/api/admin/apps?status=pending')).json.find((a) => a.url === 'https://fail.example');
      if (!app.mail.confirm) await new Promise((r) => setTimeout(r, 20));
    }
    assert.deepEqual({ status: app.mail.confirm.status, reason: app.mail.confirm.reason }, { status: 'failed', reason: 'http_404' });
    const hits = mailApi.hits;
    const r = await admin('POST', `/api/admin/apps/${app.id}/resend-mail`, { kind: 'confirm' });
    assert.equal(r.status, 200);
    assert.equal(r.json.result.sent, false);
    assert.equal(r.json.app.mail.confirm.reason, 'http_404');
    assert.equal(mailApi.hits, hits + 1);
    assert.ok(!s.log.lines.some((l) => l.includes('x@example.se')));
  });
});

describe('apex redirects to www', () => {
  let srv;
  before(async () => { srv = await startServer({ siteUrl: 'https://www.skolappar.test' }); });
  after(() => srv.stop());

  async function get(host, path, method = 'GET') {
    const http = await import('node:http');
    const { port } = srv.app.server.address();
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, method, headers: { Host: host } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      });
      req.on('error', reject);
      req.end();
    });
  }

  test('the bare domain gets a permanent redirect with path and query', async () => {
    const res = await get('skolappar.test', '/app/abc?x=1');
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location, 'https://www.skolappar.test/app/abc?x=1');
    assert.equal((await get('SKOLAPPAR.test:443', '/')).statusCode, 301);
    assert.equal((await get('skolappar.test', '/api/ideas', 'POST')).statusCode, 308);
  });

  test('www, other hosts and the health check are served', async () => {
    assert.equal((await get('www.skolappar.test', '/')).statusCode, 200);
    assert.equal((await get('skolappar.shipholm.dev', '/')).statusCode, 200);
    assert.equal((await get('skolappar.test', '/healthz')).statusCode, 200);
  });
});

describe('the open MCP: an agent submits an app and follows it', () => {
  let s;
  let images;
  let admin;
  let n = 0;
  const rpc = (who, method, params) => who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method, params });
  const call = async (who, name, args = {}) => {
    const r = await rpc(who, 'tools/call', { name, arguments: args });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  let pub;
  const submission = { url: 'https://robot.example', title: 'Roboträknaren', description: 'Räkna äpplen med roboten, för de yngsta.', first_name: 'Anna-Karin', email: 'parent@example.com', accept_terms: true };

  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY, submitLimit: 3 });
    admin = api(s.base, { key: KEY });
    pub = api(s.base);
    await admin('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => {
    await s.stop();
    await images.stop();
  });

  test('the build guide is one text: get_guide, /guide.md, /api/guide and llms.txt', async () => {
    const whole = await call(pub, 'get_guide');
    assert.ok(whole.ok);
    assert.match(whole.text, /Så bygger du en skolapp/);
    assert.match(whole.text, /Checklista före inskick/);
    const one = await call(pub, 'get_guide', { section: 'touch' });
    assert.match(one.text, /44 × 44 px/);
    assert.doesNotMatch(one.text, /Checklista före inskick\\n\\n- \[/);
    assert.equal((await call(pub, 'get_guide', { section: 'nope' })).ok, false);

    const md = await pub('GET', '/guide.md');
    assert.equal(md.status, 200);
    assert.match(md.text, /^# Så bygger du en skolapp/);
    const json = (await pub('GET', '/api/guide')).json;
    assert.ok(json.sections.length >= 10);
    for (const sec of json.sections) assert.ok(md.text.includes(`## ${sec.title}`), sec.id);
    // every tool the guide names exists in the open part
    const open = (await rpc(pub, 'tools/list')).json.result.tools.map((t) => t.name);
    for (const [, name] of md.text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) if (!['app_key', 'curriculum_ids', 'in_app', ...SHIPHOLM_NAMES, ...BILDSTOD_NAMES, ...FIELD_NAMES].includes(name)) assert.ok(open.includes(name), name);
    assert.match((await pub('GET', '/llms.txt')).text, /https:\/\/skolappar\.test\/guide\.md/);
    assert.match((await pub('GET', '/sitemap-pages.xml')).text, /\/bygg</);
  });

  test('the starter template and the skills: as files and over MCP, and they name only what exists', async () => {
    const open = (await rpc(pub, 'tools/list')).json.result.tools.map((t) => t.name);
    const guideSections = (await pub('GET', '/api/guide')).json.sections.map((x) => x.id);

    const starter = (await call(pub, 'get_starter')).data;
    const names = starter.files.map((f) => f.path);
    for (const f of ['index.html', 'style.css', 'app.js', 'tasks.js', 'manifest.webmanifest', 'icon.svg', 'README.md']) assert.ok(names.includes(f), f);
    const index = await pub('GET', '/starter/');
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(index.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.equal(index.text, starter.files.find((f) => f.path === 'index.html').content);
    // the starter follows the guide it ships with: every file it refers to is there, nothing from elsewhere
    for (const [, ref] of index.text.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(names.includes(ref) || /^https:\/\/([a-z0-9-]+\.)?skolappar\.org\//.test(ref), ref);
    assert.match(index.text, /<html lang="sv">/);
    assert.match(index.text, /viewport-fit=cover/);
    assert.match((await pub('GET', '/starter/style.css')).text, /touch-action: manipulation/);
    assert.match((await pub('GET', '/starter/app.js')).headers.get('content-type'), /javascript/);
    assert.equal((await pub('GET', '/starter/../app.mjs')).status === 200 && /createApp/.test((await pub('GET', '/starter/../app.mjs')).text), false);
    for (const f of starter.files.filter((x) => x.content !== undefined)) assert.doesNotMatch(f.content, /https?:\/\/(?!([a-z0-9-]+\.)?skolappar\.org|www\.w3\.org)/, f.path);
    // the recorded lines: every line in ljud/lines.json has its file, served as audio and listed with a url
    const lines = JSON.parse(starter.files.find((f) => f.path === 'ljud/lines.json').content);
    assert.ok(lines.length >= 9);
    for (const line of lines) {
      const listed = starter.files.find((f) => f.path === `ljud/${line.id}.mp3`);
      assert.equal(listed?.url, `https://skolappar.test/starter/ljud/${line.id}.mp3`, line.id);
    }
    const mp3 = await pub('GET', '/starter/ljud/fraga-3.mp3');
    assert.equal(mp3.status, 200);
    assert.equal(mp3.headers.get('content-type'), 'audio/mpeg');
    const tasks = starter.files.find((f) => f.path === 'tasks.js').content;
    for (const [, id] of tasks.matchAll(/'([a-z-]+)'/g)) if (/^(nastan|bra)-/.test(id)) assert.ok(lines.some((l) => l.id === id), id);

    const skills = (await call(pub, 'list_skills')).data;
    assert.deepEqual(skills.map((x) => x.name), ['skolappar-bygg', 'skolappar-kortbild', 'skolappar-publicera']);
    assert.deepEqual((await pub('GET', '/skills')).json.map((x) => x.name), skills.map((x) => x.name));
    for (const skill of skills) {
      assert.ok(skill.description.length > 40, skill.name);
      const md = (await pub('GET', `/skills/${skill.name}/SKILL.md`)).text;
      assert.equal(md, (await call(pub, 'get_skill', { name: skill.name })).data.markdown);
      assert.match(md, new RegExp(`^---\\nname: ${skill.name}\\ndescription: `));
      for (const [, tool] of md.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
        if (!['app_key', 'long_description', 'image_url', 'curriculum_ids', ...SHIPHOLM_NAMES, ...BILDSTOD_NAMES, ...FIELD_NAMES].includes(tool)) assert.ok(open.includes(tool), `${skill.name}: ${tool}`);
      }
      for (const [, section] of md.matchAll(/avsnitt(?:et)? `([a-z-]+)`/g)) assert.ok(guideSections.includes(section), `${skill.name}: ${section}`);
    }
    assert.equal((await call(pub, 'get_skill', { name: 'nope' })).ok, false);
    assert.equal((await pub('GET', '/skills/nope/SKILL.md')).status === 200 && /^---/.test((await pub('GET', '/skills/nope/SKILL.md')).text), false);
    assert.match((await pub('GET', '/llms.txt')).text, /\/starter\//);
  });

  test('Lgr22: the central content is searchable, an app is linked to points, the site filters on them', async () => {
    const overview = (await call(pub, 'get_curriculum')).data;
    assert.match(overview.source, /Skolverket/);
    const maths = overview.subjects.find((x) => x.subject === 'MA');
    assert.deepEqual(maths.stages.map((x) => x.stage), ['1-3', '4-6', '7-9']);
    assert.equal(maths.stages[0].areas[0].id, 'MA.1-3.1');

    const found = (await call(pub, 'get_curriculum', { subject: 'matematik', stage: '1-3', search: 'bråk' })).data.points;
    assert.ok(found.length >= 1 && found.every((p) => p.subject === 'MA' && p.stage === '1-3' && /bråk/i.test(p.text)));
    const point = found[0].id;
    assert.match(point, /^MA\.1-3\.\d+\.\d+$/);

    // an agent's everyday words find the curriculum's (zeroclaw asked for "MATEMATIK" + "klockan" and got nothing)
    const clock = (await call(pub, 'get_curriculum', { subject: 'MATEMATIK', stage: '1-3', search: 'klockan' })).data.points;
    assert.equal(clock[0].id, 'MA.1-3.3.3', 'klockan is "tid" in Lgr22');
    assert.equal((await call(pub, 'get_curriculum', { subject: 'matte', search: 'gånger' })).data.points[0].id, 'MA.1-3.1.6');
    const none = (await call(pub, 'get_curriculum', { subject: 'MA', stage: '1-3', search: 'dinosaurier' })).data;
    assert.deepEqual(none.points, []);
    assert.match(none.hint, /Välj ett område/);
    assert.ok(none.areas.some((a) => a.id === 'MA.1-3.3'));
    const wrong = await call(pub, 'get_curriculum', { subject: 'Mattematik', search: 'tid' });
    assert.equal(wrong.ok, false);
    assert.match(wrong.text, /Okänt ämne "Mattematik"\. Ange koden eller namnet: .*MA \(Matematik\)/);
    assert.equal((await pub('GET', '/api/curriculum?area=MA.1-3.1')).json.points[0].area_id, 'MA.1-3.1');
    assert.ok((await pub('GET', '/api/curriculum')).json.subjects.length >= 15);

    // nothing is linked yet: no filter to offer
    assert.deepEqual((await pub('GET', '/api/curriculum/used')).json, []);
    // an unknown point is refused; known ones are kept and shown with their text
    assert.match((await call(admin, 'update_app', { id: APP1, curriculum_ids: ['MA.1-3.9.9'] })).text, /Okända punkter/);
    assert.equal((await call(admin, 'update_app', { id: APP1, curriculum_ids: [point] })).ok, true);
    const shown = (await pub('GET', `/api/apps/${APP1}`)).json.curriculum;
    assert.deepEqual(shown.map((p) => p.id), [point]);
    assert.ok(shown[0].text.length > 20 && shown[0].subject_name === 'Matematik');
    assert.deepEqual((await call(pub, 'get_app', { id: APP1 })).data.curriculum.map((p) => p.id), [point]);

    const area = shown[0].area_id;
    const used = (await pub('GET', '/api/curriculum/used')).json;
    assert.deepEqual(used.map((a) => [a.id, a.apps]), [[area, 1]]);
    assert.deepEqual((await pub('GET', `/api/apps?lgr=${area}`)).json.map((a) => a.id), [APP1]);
    assert.deepEqual((await pub('GET', '/api/apps?lgr=SV.1-3.1')).json, []);

    // an agent links its own app when it submits, and may change the link while the app waits
    s.app.limiters.submitLimiter.reset();
    const sent = await call(pub, 'submit_app', { ...submission, url: 'https://lgr.example', curriculum_ids: [point, 'XX.1-3.1.1'] });
    assert.deepEqual(sent.data.unknown_curriculum_ids, ['XX.1-3.1.1']);
    const queued = (await call(admin, 'list_submissions')).data.find((a) => a.id === sent.data.id);
    assert.deepEqual(queued.curriculum.map((p) => p.id), [point]);
    assert.equal((await call(pub, 'update_my_app', { id: sent.data.id, app_key: sent.data.app_key, curriculum_ids: [] })).ok, true);
    assert.deepEqual((await call(admin, 'get_app', { id: sent.data.id })).data.curriculum, []);
    assert.equal((await call(pub, 'withdraw_my_app', { id: sent.data.id, app_key: sent.data.app_key })).ok, true);
    assert.equal((await call(admin, 'update_app', { id: APP1, curriculum_ids: [] })).ok, true);
    s.app.limiters.submitLimiter.reset(); // the other tests count their own submissions
  });

  test('no key: the open tools and their instructions; a key: the administration as well', async () => {
    const init = await rpc(pub, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.match(init.json.result.instructions, /submit_app/);
    const open = (await rpc(pub, 'tools/list')).json.result.tools.map((t) => t.name).sort();
    assert.deepEqual(open, ['app_stats', 'app_status', 'check_app', 'get_app', 'get_blad', 'get_curriculum', 'get_guide', 'get_kotten', 'get_skill', 'get_starter', 'get_stigen', 'get_terms', 'list_apps', 'list_categories', 'list_ideas', 'list_resources', 'list_skills', 'my_apps', 'publish_on_shipholm', 'quote_curriculum', 'recover_app_keys', 'set_my_app_image', 'submit_app', 'update_my_app', 'withdraw_my_app']);
    const keyed = (await rpc(admin, 'tools/list')).json.result.tools.map((t) => t.name);
    for (const name of ['update_app', 'list_submissions', 'submit_app', 'app_stats']) assert.ok(keyed.includes(name), name);
    assert.equal(keyed.length, new Set(keyed).size, 'no tool twice');
    // an admin tool is unknown without a key, and the open list never shows what is not public
    // … and says so, with what to use instead (agent_usage 2026-12: journey, list_submissions without a key)
    const upd = (await rpc(pub, 'tools/call', { name: 'update_app', arguments: { id: APP1, status: 'rejected' } })).json.result;
    assert.equal(upd.isError, true);
    assert.match(upd.content[0].text, /update_app är bara för Skolappars administratörer.*update_my_app/);
    assert.equal((await call(admin, 'get_app', { id: APP1 })).data.status !== 'rejected', true, 'nothing changed');
    assert.match((await call(pub, 'list_submissions', {})).text, /bara för.*my_apps/);
    assert.equal((await rpc(pub, 'tools/call', { name: 'no_such_tool', arguments: {} })).json.error.code, -32602);
    const apps = (await call(pub, 'list_apps')).data.apps;
    assert.deepEqual(apps.map((a) => a.id).sort(), [APP1, APP2]);
    assert.ok(apps.every((a) => !('submitter_email' in a) && !('user_id' in a)));
    assert.equal((await call(pub, 'get_app', { id: PENDING })).ok, false);
    assert.deepEqual((await call(pub, 'list_categories', { type: 'subject' })).data.map((c) => c.slug), ['matte']);
  });

  test('submit_app: first name and e-mail required, a key for the app, the confirmation link, the daily review', async () => {
    for (const bad of [{ first_name: undefined }, { email: undefined }, { first_name: 'Anna Svensson' }, { email: 'nope' }]) {
      const r = await call(pub, 'submit_app', { ...submission, ...bad });
      assert.equal(r.ok, false, JSON.stringify(bad));
      assert.match(r.text, /Ogiltig indata|Fråga föräldern/);
    }
    assert.match((await call(pub, 'submit_app', { ...submission, url: 'http://robot.example' })).text, /https/);
    assert.match((await call(pub, 'submit_app', { ...submission, url: 'https://plus.example' })).text, /finns redan/);

    const sent = await call(pub, 'submit_app', { ...submission, category_ids: [CAT.math, CAT.age] });
    assert.equal(sent.ok, true, sent.text);
    const { id, app_key: key } = sent.data;
    assert.match(key, /^sapp_[A-Za-z0-9_-]{32}$/);
    assert.equal(sent.data.status, 'pending');
    // only the hash of the key is stored
    const row = s.app.db.prepare('SELECT app_key_hash, confirm_token, creator_name, submitter_email FROM apps WHERE id = ?').get(id);
    assert.match(row.app_key_hash, /^[0-9a-f]{64}$/);
    assert.ok(!row.app_key_hash.includes(key));
    assert.equal(row.creator_name, 'Anna-Karin');

    // not public, and its status says why: waiting, the address not confirmed
    assert.equal((await call(pub, 'get_app', { id })).ok, false);
    assert.equal((await call(pub, 'app_stats', { id })).ok, false);
    let status = (await call(pub, 'app_status', { id })).data;
    assert.deepEqual([status.status, status.published, status.email_confirmed, status.page], ['pending', false, false, null]);
    assert.ok(!JSON.stringify(status).includes('parent@example.com'), 'the status never shows the address');

    // the reviewer sees it in the same queue as the form's suggestions, with the address and its state
    const queued = (await call(admin, 'list_submissions')).data.find((a) => a.id === id);
    assert.equal(queued.submitter_email, 'parent@example.com');
    assert.equal(queued.email_confirmed, false);
    assert.deepEqual(queued.categories.map((c) => c.slug).sort(), ['fk-2', 'matte']);

    // the agent may still change it, with the key only
    assert.equal((await call(pub, 'update_my_app', { id, app_key: 'sapp_wrongwrongwrongwrongwrongwrongwr', title: 'Kapad' })).ok, false);
    assert.equal((await call(pub, 'update_my_app', { id, app_key: key, title: 'Robotens räknespel' })).ok, true);
    assert.equal((await call(pub, 'app_status', { id })).data.title, 'Robotens räknespel');

    // the card image: drawn as SVG, fetched from an address, or uploaded as a file – with the key only
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#fc0"/></svg>';
    assert.equal((await call(pub, 'set_my_app_image', { id, app_key: 'sapp_wrongwrongwrongwrongwrongwrongwr', svg })).ok, false);
    assert.match((await call(pub, 'set_my_app_image', { id, app_key: key })).text, /svg eller image_url/);
    for (const evil of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><rect/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/t.png"/></svg>']) {
      assert.match((await call(pub, 'set_my_app_image', { id, app_key: key, svg: evil })).text, /får inte innehålla/);
    }
    const drawn = await call(pub, 'set_my_app_image', { id, app_key: key, svg });
    assert.equal(drawn.ok, true, drawn.text);
    assert.match(drawn.data.image_url, /^https:\/\/skolappar\.test\/images\/[0-9a-f]{32}\.svg$/);
    assert.equal((await call(pub, 'set_my_app_image', { id, app_key: key, image_url: `${images.base}/pic.png` })).ok, true);

    const put = (k, body) => pub('PUT', `/api/apps/${id}/image`, body, { 'Content-Type': 'image/png', ...(k ? { 'X-App-Key': k } : {}) });
    assert.equal((await put(null, PNG)).status, 401);
    assert.equal((await put('sapp_wrongwrongwrongwrongwrongwrongwr', PNG)).status, 401);
    assert.equal((await put(key, Buffer.from('not an image'))).status, 415);
    const uploaded = await put(key, PNG);
    assert.equal(uploaded.status, 200, uploaded.text);
    assert.match(s.app.db.prepare('SELECT image_url FROM apps WHERE id = ?').get(id).image_url, /^\/images\/[0-9a-f]{32}\.png$/);
    assert.ok(!uploaded.text.includes('parent@example.com'));

    // the parent clicks the link; the reviewer approves; the app is public
    assert.equal((await pub('GET', `/bekrafta/${row.confirm_token}`)).status, 200);
    assert.equal((await call(pub, 'app_status', { id })).data.email_confirmed, true);
    assert.equal((await call(admin, 'update_app', { id, status: 'approved' })).ok, true);
    status = (await call(pub, 'app_status', { id })).data;
    const { slug } = (await call(pub, 'get_app', { id })).data;
    assert.deepEqual([status.status, status.published, status.page], ['approved', true, `https://skolappar.test/app/${slug}`]);
    assert.equal((await call(pub, 'get_app', { id })).data.creator_name, 'Anna-Karin');

    // published: a change waits for review while the listed version stays
    const proposed = await call(pub, 'update_my_app', { id, app_key: key, title: 'Något annat', curriculum_ids: ['MA.1-3.1.4'] });
    assert.equal(proposed.ok, true, proposed.text);
    assert.equal(proposed.data.change.waiting, true);
    assert.deepEqual(proposed.data.change.fields, ['title']);
    assert.equal((await call(pub, 'get_app', { id })).data.title, 'Robotens räknespel', 'the listed version stays');
    assert.equal((await call(pub, 'set_my_app_image', { id, app_key: key, svg })).ok, true);
    assert.equal((await put(key, PNG)).status, 200);
    const queue = (await call(admin, 'list_changes')).data.find((c) => c.id === id);
    assert.deepEqual(Object.keys(queue.proposed.fields).sort(), ['image_url', 'title']);
    assert.equal(queue.listed.title, 'Robotens räknespel');
    assert.deepEqual(queue.proposed.curriculum_ids, ['MA.1-3.1.4']);
    assert.match((await call(admin, 'review_change', { id, approve: false })).text, /reason/);
    const turned = (await call(admin, 'review_change', { id, approve: false, reason: 'Titeln ska vara på svenska.' })).data;
    assert.equal(turned.title, 'Robotens räknespel');
    assert.deepEqual((await call(pub, 'app_status', { id })).data.change, { waiting: false, reason: 'Titeln ska vara på svenska.' });
    await call(pub, 'update_my_app', { id, app_key: key, title: 'Robotens räknebana', curriculum_ids: ['MA.1-3.1.4'] });
    const applied = (await call(admin, 'review_change', { id, approve: true })).data;
    assert.equal(applied.title, 'Robotens räknebana');
    assert.deepEqual(applied.curriculum.map((p) => p.id), ['MA.1-3.1.4']);
    assert.equal((await call(pub, 'app_status', { id })).data.change, null);
    assert.equal((await call(admin, 'review_change', { id, approve: true })).ok, false, 'nothing waits any more');
    // the same review in the admin view (REST)
    await call(pub, 'update_my_app', { id, app_key: key, title: 'Robotens räknebana 2' });
    const waiting = (await admin('GET', '/api/admin/changes')).json.find((c) => c.id === id);
    assert.equal(waiting.proposed.fields.title, 'Robotens räknebana 2');
    assert.equal((await pub('GET', '/api/admin/changes')).status, 401, 'not without the key');
    assert.equal((await admin('POST', `/api/admin/apps/${id}/change`, { approve: true })).json.title, 'Robotens räknebana 2');
    assert.equal((await admin('POST', `/api/admin/apps/${id}/change`, { approve: true })).status, 404, 'nothing waits any more');
    assert.equal((await call(pub, 'withdraw_my_app', { id, app_key: 'sapp_wrongwrongwrongwrongwrongwrongwr' })).ok, false);
    assert.deepEqual((await call(pub, 'withdraw_my_app', { id, app_key: key })).data, { id, withdrawn: true, status: 'delisted' });
    assert.equal((await call(pub, 'get_app', { id })).ok, false);
    assert.equal((await call(pub, 'app_status', { id })).data.reason, 'Tillbakadragen av skaparen');
  });

  test('the snippet: kotten.js is served, reports count per app and day, levels as a funnel, nothing else', async () => {
    const js = await pub('GET', '/kotten.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.equal(js.headers.get('access-control-allow-origin'), '*');
    assert.match(js.text, /\/api\/events/);
    assert.doesNotMatch(js.text, /document\.cookie|localStorage|sessionStorage|indexedDB/);

    const send = (body, origin = 'https://minus.example') =>
      pub('POST', '/api/events', JSON.stringify(body), { 'Content-Type': 'text/plain;charset=UTF-8', Origin: origin });
    const r = await send({ events: [{ e: 'start' }, { e: 'round_start' }, { e: 'level', v: 1 }, { e: 'level', v: 2 }, { e: 'hint' }, { e: 'round_done', v: 80 }, { e: 'made_up' }] });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    await send({ events: [{ e: 'start' }, { e: 'round_start' }, { e: 'level', v: 1 }, { e: 'stop', v: 1 }], seconds: 240 });
    await send({ events: [{ e: 'stop', v: 2 }], seconds: 120 });
    // not a listed app, broken bodies, too large: answered the same, nothing kept
    assert.equal((await send({ events: [{ e: 'start' }] }, 'https://elsewhere.example')).status, 204);
    assert.equal((await pub('POST', '/api/events', 'not json', { 'Content-Type': 'text/plain', Origin: 'https://minus.example' })).status, 204);
    assert.equal((await send({ events: [{ e: 'start' }], pad: 'x'.repeat(9000) })).status, 204);

    const inApp = (await call(pub, 'app_stats', { id: APP2 })).data.in_app;
    assert.equal(inApp.starts, 2);
    assert.equal(inApp.rounds_started, 2);
    assert.equal(inApp.rounds_done, 1);
    assert.equal(inApp.share_of_rounds_finished, 0.5);
    assert.equal(inApp.average_result, 80);
    assert.equal(inApp.hints, 1);
    assert.equal(inApp.sessions_with_time, 2);
    assert.equal(inApp.average_minutes_played, 3);
    assert.equal(inApp.average_level_at_stop, 1.5);
    assert.deepEqual(inApp.levels, [
      { level: 1, reached: 2, share_of_starts: 1, stopped_here: 1 },
      { level: 2, reached: 1, share_of_starts: 0.5, stopped_here: 1 },
    ]);
    assert.equal((await call(pub, 'app_stats', { id: APP1 })).data.in_app, null, 'an app that never reported');
  });

  test('app_stats: opens and likes as counts, the place within the subject', async () => {
    for (let i = 0; i < 3; i++) await pub('POST', `/api/apps/${APP1}/click`);
    const stats = (await call(pub, 'app_stats', { id: APP1 })).data;
    assert.deepEqual(stats.opens, { today: 3, last_7_days: 3, last_30_days: 3, total: 13 });
    assert.equal(stats.likes, 3);
    assert.deepEqual(stats.rank_in_subject, { subject: 'Matte', place: 1, of: 2 });
    assert.equal(stats.daily.length, 30);
    assert.equal(stats.daily.at(-1).opens, 3);
    assert.equal((await call(pub, 'app_stats', { id: PENDING })).ok, false);
  });

  test('the recommended order: played now and children stay count, the same for everyone, and only listed apps', async () => {
    const order = async () => (await pub('GET', '/api/apps?sort=recommended')).json.map((a) => a.id);
    const first = await order();
    assert.deepEqual(new Set(first), new Set((await pub('GET', '/api/apps')).json.map((a) => a.id)));
    assert.deepEqual(await order(), first, 'the same order on the same day');
    // APP2 is played a lot this week and children finish its rounds: it goes first
    for (let i = 0; i < 15; i++) await pub('POST', `/api/apps/${APP2}/click`);
    const events = [];
    for (let i = 0; i < 6; i++) events.push({ e: 'round_start' }, { e: 'round_done', v: 90 });
    await pub('POST', '/api/events', JSON.stringify({ events }), { 'Content-Type': 'text/plain', Origin: 'https://minus.example' });
    assert.equal((await order())[0], APP2);
    const listed = (await call(pub, 'list_apps', {})).data.apps;
    assert.equal(listed[0].id, APP2, 'list_apps uses the same order');
    // APP1 (lifted by us) reports far more finished rounds than started ones: that is a snippet that
    // never says round_start, not children who finish everything – it counts as neutral, not perfect
    const odd = [];
    for (let i = 0; i < 6; i++) odd.push({ e: 'round_start' });
    for (let i = 0; i < 30; i++) odd.push({ e: 'round_done', v: 100 });
    await pub('POST', '/api/events', JSON.stringify({ events: odd }), { 'Content-Type': 'text/plain', Origin: 'https://plus.example' });
    assert.equal((await order())[0], APP2);
  });

  test('a waiting app is withdrawn for good, and submissions share the form\'s rate limit', async () => {
    const one = await call(pub, 'submit_app', { ...submission, url: 'https://two.example' });
    assert.equal(one.ok, true, one.text);
    assert.deepEqual((await call(pub, 'withdraw_my_app', { id: one.data.id, app_key: one.data.app_key })).data.status, 'deleted');
    assert.equal((await call(pub, 'app_status', { id: one.data.id })).ok, false);
    // the limit is 3 an hour here: two used above, the third passes, the fourth does not
    assert.equal((await call(pub, 'submit_app', { ...submission, url: 'https://three.example' })).ok, true);
    assert.match((await call(pub, 'submit_app', { ...submission, url: 'https://four.example' })).text, /För många inskick/);
  });
});
