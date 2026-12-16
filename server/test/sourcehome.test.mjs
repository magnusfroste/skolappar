import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, api } from './helpers.mjs';
import { sourceReadme, inOrganisation, homeRepository } from '../sourcehome.mjs';

/** Shipholm's MCP endpoint as the catalogue sees it: addresses, and the code of apps whose owners offered it. */
function fakeShipholm() {
  const calls = [];
  const state = { offered: new Set(), adoptRefusal: null, releaseRefusal: null };
  const server = http.createServer(async (req, res) => {
    if (req.method === 'DELETE') { res.writeHead(200); return res.end(); }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw);
    const send = (result) => { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 's1' }); res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })}\n\n`); };
    const refuse = (text) => send({ isError: true, content: [{ type: 'text', text }] });
    if (msg.method === 'initialize') return send({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake', version: '1' } });
    if (msg.method === 'notifications/initialized') { res.writeHead(202); return res.end(); }
    const { name, arguments: args } = msg.params;
    calls.push([name, args]);
    if (name === 'adopt_source') {
      if (state.adoptRefusal) return refuse(state.adoptRefusal);
      if (!state.offered.has(args.host)) return refuse(`the owner of ${args.host} has not offered its source to a domain you serve – they call offer_source(to=<your domain>) first`);
      return send({ content: [{ type: 'text', text: JSON.stringify({ repository: args.repository, url: `https://github.com/${args.repository}` }) }] });
    }
    if (name === 'release_source') {
      if (state.releaseRefusal) return refuse(state.releaseRefusal);
      return send({ content: [{ type: 'text', text: JSON.stringify({ host: args.host, archived: true }) }] });
    }
    send({ content: [{ type: 'text', text: '{}' }] });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}/mcp`, calls, state, stop: () => new Promise((r) => server.close(r)),
  })));
}

describe('the catalogue keeps the code of a listed app its owner offered', () => {
  const KEY = 'k-source';
  let s; let shipholm; let admin; let pub; let n = 0;
  const call = async (who, name, args = {}) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent };
  };
  const submit = async (url, title = 'Klockjakten', extra = {}) => {
    s.app.limiters.submitLimiter.reset();
    return (await call(pub, 'submit_app', { url, title, description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true, ...extra })).data;
  };
  const since = (i) => shipholm.calls.slice(i).filter(([tool]) => tool.endsWith('_source'));

  before(async () => {
    shipholm = await fakeShipholm();
    s = await startServer({ adminKey: KEY, env: { SHIPHOLM_API_KEY: 'abt_test', SHIPHOLM_API_URL: shipholm.url, SOURCE_HOME_ORG: 'skolappar' } });
    admin = api(s.base, { key: KEY });
    pub = api(s.base);
  });
  after(async () => { await s.stop(); await shipholm.stop(); });

  test('at approval its code goes to skolappar/<name> with the catalogue README; the link follows; leaving archives it', async () => {
    shipholm.state.offered.add('klockjakten.shipholm.dev');
    const { id, app_key: key } = await submit('https://klockjakten.shipholm.dev/');
    let i = shipholm.calls.length;
    const approved = (await call(admin, 'update_app', { id, status: 'approved' })).data;
    const adopted = since(i);
    assert.equal(adopted.length, 1);
    const [tool, args] = adopted[0];
    assert.equal(tool, 'adopt_source');
    assert.equal(args.host, 'klockjakten.shipholm.dev');
    assert.equal(args.repository, 'skolappar/klockjakten');
    assert.deepEqual(Object.keys(args.files), ['README.md']);
    assert.match(args.files['README.md'], /^# Klockjakten\n/);
    assert.match(args.files['README.md'], /\*\*https:\/\/klockjakten\.skolappar\.org\/\*\*/, 'played at the address it got at the same approval');
    assert.ok(!args.files['README.md'].includes('p@example.com'), 'never the e-mail address');

    const app = (await call(admin, 'get_app', { id })).data;
    assert.equal(app.source_home, 'skolappar/klockjakten');
    assert.equal(app.source_url, 'https://github.com/skolappar/klockjakten');
    assert.equal(app.source_note, null);
    assert.equal((await call(pub, 'get_app', { id })).data.source_url, 'https://github.com/skolappar/klockjakten');
    assert.equal(approved.app.status, 'approved');

    // featured is still listed: nothing more is asked
    i = shipholm.calls.length;
    await call(admin, 'update_app', { id, status: 'featured' });
    assert.deepEqual(since(i), []);

    i = shipholm.calls.length;
    await call(pub, 'withdraw_my_app', { id, app_key: key });
    assert.deepEqual(since(i), [['release_source', { host: 'klockjakten.shipholm.dev' }]]);
    const gone = (await call(admin, 'get_app', { id })).data;
    assert.equal(gone.source_home, null);
    assert.equal(gone.source_url, 'https://github.com/skolappar/klockjakten', 'the archived repository stays readable, so the link stays');
  });

  test('an owner who offered nothing: approved as before, nothing noted', async () => {
    const { id } = await submit('https://ingetkod.shipholm.dev/', 'Ingen kod', { source_url: 'https://github.com/someone/ingetkod' });
    const out = (await call(admin, 'update_app', { id, status: 'approved' })).data;
    assert.equal(out.app.status, 'approved');
    const app = (await call(admin, 'get_app', { id })).data;
    assert.equal(app.source_home, null);
    assert.equal(app.source_note, null);
    assert.equal(app.source_url, 'https://github.com/someone/ingetkod', 'its own link is left as it is');
  });

  test('a refusal is noted for the reviewer and never stops the approval', async () => {
    shipholm.state.adoptRefusal = 'that is all the adoptions for this hour – try again later';
    const { id } = await submit('https://tabellen.shipholm.dev/', 'Tabellen');
    const out = (await call(admin, 'update_app', { id, status: 'approved' })).data;
    shipholm.state.adoptRefusal = null;
    assert.equal(out.app.status, 'approved');
    const app = (await call(admin, 'get_app', { id })).data;
    assert.equal(app.source_home, null);
    assert.match(app.source_note, /skolappar\/tabellen.*adoptions for this hour/);
    assert.ok(!JSON.stringify((await call(pub, 'get_app', { id })).data).includes('adoptions'), 'the note is for the reviewer');
  });

  test('code already in the organisation, an app elsewhere and a reserved name are not adopted', async () => {
    const i = shipholm.calls.length;
    const moved = await submit('https://glosboken.shipholm.dev/', 'Glosboken', { source_url: 'https://github.com/skolappar/glosboken' });
    await call(admin, 'update_app', { id: moved.id, status: 'approved' });
    const other = await submit('https://klockan.vercel.app/', 'Klockan');
    await call(admin, 'update_app', { id: other.id, status: 'approved' });
    const reserved = await submit('https://admin.shipholm.dev/', 'Admin');
    await call(admin, 'update_app', { id: reserved.id, status: 'approved' });
    assert.deepEqual(since(i), []);
  });

  test('deleting a listed app archives its repository first', async () => {
    shipholm.state.offered.add('pianot.shipholm.dev');
    const { id } = await submit('https://pianot.shipholm.dev/', 'Pianot');
    await call(admin, 'update_app', { id, status: 'approved' });
    const i = shipholm.calls.length;
    assert.equal((await call(admin, 'delete_app', { id })).ok, true);
    assert.deepEqual(since(i), [['release_source', { host: 'pianot.shipholm.dev' }]]);
  });

  test('a repository that cannot be archived stays recorded, with the reason', async () => {
    shipholm.state.offered.add('stjarnor.shipholm.dev');
    const { id } = await submit('https://stjarnor.shipholm.dev/', 'Stjärnor');
    await call(admin, 'update_app', { id, status: 'approved' });
    shipholm.state.releaseRefusal = 'Shipholm answered HTTP 502';
    await call(admin, 'update_app', { id, status: 'delisted' });
    shipholm.state.releaseRefusal = null;
    const app = (await call(admin, 'get_app', { id })).data;
    assert.equal(app.source_home, 'skolappar/stjarnor', 'kept, so a later change can try again');
    assert.match(app.source_note, /kunde inte arkiveras/);
  });
});

test('without SOURCE_HOME_ORG nothing is adopted', async () => {
  const shipholm = await fakeShipholm();
  shipholm.state.offered.add('klockjakten.shipholm.dev');
  const s = await startServer({ adminKey: 'k', env: { SHIPHOLM_API_KEY: 'abt_test', SHIPHOLM_API_URL: shipholm.url } });
  try {
    const a = api(s.base, { key: 'k' });
    const p = api(s.base);
    const r = await p('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'submit_app', arguments: { url: 'https://klockjakten.shipholm.dev/', title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true } } });
    const id = (r.json.result.structuredContent?.result ?? r.json.result.structuredContent).id;
    await a('POST', '/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'update_app', arguments: { id, status: 'approved' } } });
    assert.deepEqual(shipholm.calls.map(([t]) => t), ['grant_subdomain']);
  } finally { await s.stop(); await shipholm.stop(); }
});

test('the README: the catalogue\'s text, one line per field, no markup from the app', () => {
  const md = sourceReadme({ title: 'Klock<script>jakten\nX', description: 'Öva\nklockan.', playUrl: 'https://klockjakten.skolappar.org/', pageUrl: 'https://www.skolappar.org/app/klockjakten' });
  assert.match(md, /^# Klockscriptjakten X\n/);
  assert.match(md, /> Öva klockan\.\n/);
  assert.match(md, /In the catalogue: https:\/\/www\.skolappar\.org\/app\/klockjakten/);
  assert.match(md, /`https:\/\/www\.skolappar\.org\/mcp`/);
  assert.equal(homeRepository('skolappar', 'klockan'), 'skolappar/klockan');
  assert.equal(homeRepository('', 'klockan'), null);
  assert.equal(inOrganisation('https://github.com/Skolappar/glosboken', 'skolappar'), true);
  assert.equal(inOrganisation('https://github.com/magnusfroste/glosboken', 'skolappar'), false);
  assert.equal(inOrganisation('https://gitlab.com/skolappar/x', 'skolappar'), false);
});
