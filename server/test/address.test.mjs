import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, api } from './helpers.mjs';

/** A stand-in for Shipholm's MCP endpoint: answers initialize and the two tools, remembers the calls. */
function fakeShipholm() {
  const calls = [];
  const state = { refuse: null };
  const server = http.createServer(async (req, res) => {
    if (req.method === 'DELETE') { res.writeHead(200); return res.end(); }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw);
    if (req.headers.authorization !== 'Bearer abt_test') { res.writeHead(401); return res.end(); }
    const send = (result) => { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 's1' }); res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })}\n\n`); };
    if (msg.method === 'initialize') return send({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake', version: '1' } });
    if (msg.method === 'notifications/initialized') { res.writeHead(202); return res.end(); }
    const { name, arguments: args } = msg.params;
    calls.push([name, args]);
    if (state.refuse) return send({ isError: true, content: [{ type: 'text', text: state.refuse }] });
    send({ content: [{ type: 'text', text: '{}' }], structuredContent: { domain: args.domain, host: args.host } });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}/mcp`, calls, state, stop: () => new Promise((r) => server.close(r)),
  })));
}

describe('an app on Shipholm gets <name>.skolappar.org while it is listed', () => {
  const KEY = 'k-address';
  let s; let shipholm; let admin; let pub; let n = 0;
  const call = async (who, name, args = {}) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent };
  };
  const submit = async (url) => {
    s.app.limiters.submitLimiter.reset();
    const sent = (await call(pub, 'submit_app', { url, title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true })).data;
    return sent;
  };

  before(async () => {
    shipholm = await fakeShipholm();
    s = await startServer({ adminKey: KEY, env: { SHIPHOLM_API_KEY: 'abt_test', SHIPHOLM_API_URL: shipholm.url } });
    admin = api(s.base, { key: KEY });
    pub = api(s.base);
  });
  after(async () => { await s.stop(); await shipholm.stop(); });

  test('given at approval, used in the catalogue, taken back when the app leaves it', async () => {
    const { id, app_key: key } = await submit('https://klockjakten.shipholm.dev/');
    assert.equal(shipholm.calls.length, 0, 'nothing is given while the app waits');

    const approved = (await call(admin, 'update_app', { id, status: 'approved' })).data;
    assert.deepEqual(shipholm.calls, [['grant_subdomain', { domain: 'klockjakten.skolappar.org', host: 'klockjakten.shipholm.dev' }]]);
    assert.deepEqual(approved.address, { url: 'https://klockjakten.skolappar.org/', changed: true, note: null });
    assert.equal(approved.app.url, 'https://klockjakten.skolappar.org/');
    assert.equal(approved.app.origin_url, 'https://klockjakten.shipholm.dev/');
    assert.equal((await call(pub, 'get_app', { id })).data.url, 'https://klockjakten.skolappar.org/');
    assert.equal((await call(pub, 'app_status', { id })).data.url, 'https://klockjakten.skolappar.org/');
    // the address it came with is still "this app": it cannot be submitted a second time
    assert.match((await call(pub, 'submit_app', { url: 'https://klockjakten.shipholm.dev/', title: 'Igen', description: 'Samma app en gång till.', first_name: 'Anna', email: 'p@example.com', accept_terms: true })).text, /finns redan/);
    // featured is still listed: nothing more is asked of Shipholm
    await call(admin, 'update_app', { id, status: 'featured' });
    assert.equal(shipholm.calls.length, 1);

    const gone = (await call(pub, 'withdraw_my_app', { id, app_key: key })).data;
    assert.equal(gone.status, 'delisted');
    assert.deepEqual(shipholm.calls[1], ['revoke_subdomain', { domain: 'klockjakten.skolappar.org' }]);
    const after = (await call(admin, 'get_app', { id })).data;
    assert.deepEqual([after.url, after.origin_url], ['https://klockjakten.shipholm.dev/', null]);
  });

  test('an app the admin adds as listed gets its address at once; one added as pending waits', async () => {
    const before = shipholm.calls.length;
    const made = (await call(admin, 'create_app', { title: 'Magnetlabbet', description: 'Upptäck magnetism i åtta experiment.', url: 'https://magnetlabbet.shipholm.dev/' })).data;
    assert.deepEqual(shipholm.calls.slice(before), [['grant_subdomain', { domain: 'magnetlabbet.skolappar.org', host: 'magnetlabbet.shipholm.dev' }]]);
    assert.deepEqual(made.address, { url: 'https://magnetlabbet.skolappar.org/', changed: true, note: null });
    assert.deepEqual([made.app.url, made.app.origin_url], ['https://magnetlabbet.skolappar.org/', 'https://magnetlabbet.shipholm.dev/']);

    const waiting = (await call(admin, 'create_app', { title: 'Väntar', description: 'Granskas innan den listas.', url: 'https://vantar.shipholm.dev/', status: 'pending' })).data;
    assert.equal(waiting.address, undefined);
    assert.equal(waiting.app.url, 'https://vantar.shipholm.dev/');
    assert.equal(shipholm.calls.length, before + 1, 'nothing given for an app that is not listed');

    // the admin page's own route does the same
    const rest = await admin('POST', '/api/admin/apps', { title: 'Kompassen', description: 'Hitta norr med kompassen.', url: 'https://kompassen.shipholm.dev/' });
    assert.equal(rest.status, 201);
    assert.equal(rest.json.app.url, 'https://kompassen.skolappar.org/');
  });

  test('an app elsewhere keeps its own address, and a reserved name is not given', async () => {
    const before = shipholm.calls.length;
    const other = await submit('https://klockan.vercel.app/');
    const out = (await call(admin, 'update_app', { id: other.id, status: 'approved' })).data;
    assert.equal(out.address, undefined);
    assert.equal(out.app.url, 'https://klockan.vercel.app/');

    const reserved = await submit('https://admin.shipholm.dev/');
    const res = (await call(admin, 'update_app', { id: reserved.id, status: 'approved' })).data;
    assert.match(res.address.note, /reserverat/);
    assert.equal(res.app.url, 'https://admin.shipholm.dev/');
    assert.equal(shipholm.calls.length, before);
  });

  test('when Shipholm says no the app is listed anyway, with the reason for the reviewer', async () => {
    shipholm.state.refuse = "'pianot.skolappar.org' is already in use";
    const { id } = await submit('https://pianot.shipholm.dev/');
    const out = (await call(admin, 'update_app', { id, status: 'approved' })).data;
    assert.equal(out.app.status, 'approved');
    assert.equal(out.app.url, 'https://pianot.shipholm.dev/');
    assert.match(out.address.note, /already in use/);
    assert.match(out.app.address_note, /already in use/);
    assert.ok(!JSON.stringify((await call(pub, 'app_status', { id })).data).includes('already in use'), 'the note is for the reviewer');
    shipholm.state.refuse = null;
  });

  test('deleting a listed app takes the address back first', async () => {
    const { id } = await submit('https://tabeller.shipholm.dev/');
    await call(admin, 'update_app', { id, status: 'approved' });
    const before = shipholm.calls.length;
    assert.equal((await call(admin, 'delete_app', { id })).ok, true);
    assert.deepEqual(shipholm.calls[before], ['revoke_subdomain', { domain: 'tabeller.skolappar.org' }]);
  });

  test('without a key nothing is asked of Shipholm', async () => {
    const plain = await startServer({ adminKey: KEY });
    try {
      const a = api(plain.base, { key: KEY });
      const p = api(plain.base);
      const sent = (await call(p, 'submit_app', { url: 'https://klockjakten.shipholm.dev/', title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true })).data;
      const out = (await call(a, 'update_app', { id: sent.id, status: 'approved' })).data;
      assert.match(out.address.note, /SHIPHOLM_API_KEY/);
      assert.equal(out.app.url, 'https://klockjakten.shipholm.dev/');
    } finally { await plain.stop(); }
  });

  test('publish_on_shipholm tells an agent the way', async () => {
    const out = (await call(pub, 'publish_on_shipholm', { name: 'klockjakten' })).data;
    assert.equal(out.address_when_listed, 'https://klockjakten.skolappar.org');
    assert.ok(out.steps.some((x) => x.includes('api.shipholm.com/agent/start')));
  });
});

describe('skolappar.com after the move to skolappar.org', () => {
  test('pages move with a 301; what apps and agents call is still answered', async () => {
    const http = await import('node:http');
    const s = await startServer();
    const ask = (method, path, host, body) => new Promise((resolve, reject) => {
      const u = new URL(s.base);
      const req = http.request({ host: u.hostname, port: u.port, path, method, headers: { Host: host, 'Content-Type': 'application/json' } }, (res) => {
        let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, text }));
      });
      req.on('error', reject); if (body) req.write(body); req.end();
    });
    try {
      const page = await ask('GET', '/apps?amne=matte', 'www.skolappar.com');
      assert.equal(page.status, 301);
      assert.equal(page.location, 'https://skolappar.test/apps?amne=matte');
      assert.equal((await ask('GET', '/', 'skolappar.com')).status, 301);
      assert.equal((await ask('GET', '/kotten.js', 'www.skolappar.com')).status, 200);
      assert.equal((await ask('GET', '/api/categories', 'www.skolappar.com')).status, 200);
      const mcp = await ask('POST', '/mcp', 'www.skolappar.com', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
      assert.equal(mcp.status, 200);
      assert.equal((await ask('GET', '/', 'nosuchapp.skolappar.com')).status, 404, 'an unknown <name>.skolappar.com gets the friendly page');
    } finally { s.stop(); }
  });
});

test('addresses given under skolappar.com are kept under skolappar.org (migration)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { openDatabase, migrate, schemaVersion, LATEST_SCHEMA_VERSION } = await import('../db.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'skolappar-move-'));
  try {
    const db = openDatabase(dir);
    const cols = db.prepare('PRAGMA table_info(apps)').all();
    const insert = (id, url, originUrl = null) => {
      // every NOT NULL column without a default gets a value of its type
      const need = cols.filter((c) => c.notnull && c.dflt_value === null && !['id', 'url', 'origin_url'].includes(c.name));
      const names = ['id', 'url', 'origin_url', ...need.map((c) => c.name)];
      const values = [id, url, originUrl, ...need.map((c) => (/INT|REAL/i.test(c.type) ? 0 : 'x'))];
      db.prepare(`INSERT INTO apps (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...values);
    };
    const cases = {
      given: ['https://klockan.skolappar.com/', 'https://klockan.skolappar.org/'],
      path: ['https://lasresan.skolappar.com/spel?niva=2', 'https://lasresan.skolappar.org/spel?niva=2'],
      bare: ['https://memory.skolappar.com', 'https://memory.skolappar.org'],
      inQuery: ['https://ett.skolappar.com/?fran=tva.skolappar.com', 'https://ett.skolappar.org/?fran=tva.skolappar.com'],
      already: ['https://nyapp.skolappar.org/', 'https://nyapp.skolappar.org/'],
      site: ['https://www.skolappar.com/app/1', 'https://www.skolappar.com/app/1'],
      elsewhere: ['https://exempel.se/', 'https://exempel.se/'],
      inPath: ['https://exempel.se/x.skolappar.com/', 'https://exempel.se/x.skolappar.com/'],
      lookalike: ['https://x.skolappar.com.exempel.se/', 'https://x.skolappar.com.exempel.se/'],
      shipholm: ['https://klockan2.shipholm.dev/', 'https://klockan2.shipholm.dev/'],
    };
    for (const [id, [before]] of Object.entries(cases)) insert(id, before, id === 'given' ? 'https://klockan.shipholm.dev/' : null);
    // run the move on this data, and the migrations after it (search_misses 2026-11-29, needs_work 2026-12-01,
    // source_url 2026-12-04, lessons 2026-12-05, slugs 2026-12-08, approvals 2026-12-09, source home 2026-12-16)
    db.exec('ALTER TABLE apps DROP COLUMN source_note');
    db.exec('ALTER TABLE apps DROP COLUMN source_home');
    db.exec('ALTER TABLE apps DROP COLUMN approved_by');
    db.exec('ALTER TABLE apps DROP COLUMN approved_at');
    db.exec('DROP INDEX apps_slug_idx');
    db.exec('ALTER TABLE apps DROP COLUMN slug');
    db.exec('DROP TABLE search_misses');
    db.exec('ALTER TABLE apps DROP COLUMN source_url');
    for (const t of ['lesson_events', 'lesson_apps', 'lessons', 'lessons_daily']) db.exec(`DROP TABLE ${t}`);
    db.prepare('UPDATE schema_version SET version = ?').run(LATEST_SCHEMA_VERSION - 8);
    migrate(db);
    assert.equal(schemaVersion(db), LATEST_SCHEMA_VERSION);
    for (const [id, [, after]] of Object.entries(cases)) {
      assert.equal(db.prepare('SELECT url FROM apps WHERE id = ?').get(id).url, after, id);
    }
    assert.equal(db.prepare("SELECT origin_url FROM apps WHERE id = 'given'").get().origin_url, 'https://klockan.shipholm.dev/');
    // every app got a readable address: its own name on its address, otherwise its title, never twice
    const slugs = Object.fromEntries(db.prepare('SELECT id, slug FROM apps').all().map((r) => [r.id, r.slug]));
    assert.equal(slugs.given, 'klockan');
    assert.equal(slugs.shipholm, 'klockan2');
    assert.equal(slugs.path, 'lasresan');
    assert.equal(new Set(Object.values(slugs)).size, Object.keys(cases).length);
    assert.ok(Object.values(slugs).every((x) => /^[a-z0-9-]+$/.test(x)));
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
