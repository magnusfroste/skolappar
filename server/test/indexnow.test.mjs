import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, startImageServer, api, samplePayload } from './helpers.mjs';
import { createIndexNow, INDEXNOW_ENDPOINT, indexNowKey } from '../indexnow.mjs';

const KEY = 'k-indexnow';

describe('IndexNow', () => {
  let s; let images; let pub; let admin;
  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY });
    pub = api(s.base);
    admin = api(s.base, { key: KEY });
    await admin('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => { await s.stop(); await images.stop(); });

  const recorder = (status = 202) => {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(null, { status }); };
    return { calls, fetchImpl };
  };

  test('off until turned on; the key file answers only with the key', async () => {
    const { calls, fetchImpl } = recorder();
    const n = createIndexNow({ store: s.app.store, siteUrl: 'https://skolappar.test', fetchImpl });
    assert.equal(await n.maybeRun(), null);
    assert.equal(calls.length, 0);
    const key = indexNowKey(s.app.store);
    assert.match(key, /^[0-9a-f]{32}$/);
    assert.equal(indexNowKey(s.app.store), key, 'kept');
    const file = await pub('GET', `/${key}.txt`);
    assert.equal(file.status, 200);
    assert.equal(file.text, key);
    assert.notEqual((await pub('GET', `/${'0'.repeat(32)}.txt`)).text, key);
  });

  test('the first run sends apps and pages, then only what changed, at most once an hour', async () => {
    assert.equal((await admin('PUT', '/api/admin/settings/indexnow', { value: true })).status, 200);
    const { calls, fetchImpl } = recorder();
    let t = Date.parse('2026-12-07T10:00:00Z');
    const n = createIndexNow({ store: s.app.store, siteUrl: 'https://skolappar.test', fetchImpl, now: () => new Date(t) });
    const first = await n.maybeRun();
    assert.equal(first.ok, true);
    assert.equal(calls[0].url, INDEXNOW_ENDPOINT);
    const sent = calls[0].body;
    assert.equal(sent.host, 'skolappar.test');
    assert.equal(sent.keyLocation, `https://skolappar.test/${sent.key}.txt`);
    assert.ok(sent.urlList.includes('https://skolappar.test/app/plusspelet'), sent.urlList.join(' '));
    assert.ok(sent.urlList.includes('https://skolappar.test/apps'));
    assert.ok(!sent.urlList.some((u) => /\/stigen\//.test(u)), 'Stigen\'s sheets are left to the sitemap');

    t += 10 * 60_000;
    assert.equal(await n.maybeRun(), null, 'not again within the hour');

    // an app approved after the last run is sent, with the lists it is on
    t = Date.now() + 60 * 60_000;
    await new Promise((r) => setTimeout(r, 5));
    s.app.store.setSetting('indexnow_last', { ...s.app.store.getSetting('indexnow_last'), at: new Date().toISOString() });
    const made = (await admin('POST', '/api/admin/apps', {
      title: 'Ny app', description: 'En ny app.', url: 'https://ny-app.example', status: 'approved', category_ids: [],
    })).json.app;
    const second = await n.maybeRun();
    assert.equal(second.ok, true);
    assert.deepEqual(calls[1].body.urlList, ['https://skolappar.test/', 'https://skolappar.test/apps', `https://skolappar.test/app/${made.slug}`]);
  });

  test('a refusal is kept and the next run sends the same addresses again', async () => {
    const { fetchImpl } = recorder(403);
    s.app.store.setSetting('indexnow_last', { ok: true, at: '2026-01-01T00:00:00.000Z' });
    const before = s.app.store.getSetting('indexnow_last');
    const n = createIndexNow({ store: s.app.store, siteUrl: 'https://skolappar.test', fetchImpl, log: { warn() {} } });
    const r = await n.run();
    assert.equal(r.ok, false);
    assert.match(r.error, /403/);
    assert.equal(r.since, before.at);
    const ok = recorder();
    const again = await createIndexNow({ store: s.app.store, siteUrl: 'https://skolappar.test', fetchImpl: ok.fetchImpl }).run();
    assert.equal(again.since, before.at, 'measured from the last run that arrived');
  });

  test('the admin tool sends given addresses of this site only', async () => {
    const { calls, fetchImpl } = recorder(200);
    const n = createIndexNow({ store: s.app.store, siteUrl: 'https://skolappar.test', fetchImpl });
    const r = await n.submit(['/app/plusspelet', 'https://skolappar.test/apps', 'https://elsewhere.example/x']);
    assert.deepEqual(r, { sent: 2, status: 200 });
    assert.deepEqual(calls[0].body.urlList, ['https://skolappar.test/app/plusspelet', 'https://skolappar.test/apps']);
  });
});
