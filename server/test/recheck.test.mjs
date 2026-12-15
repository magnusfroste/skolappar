import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, api } from './helpers.mjs';
import { unreachableOnly } from '../recheck.mjs';

/** A fetchPage over a map of address -> {status, type, body, redirect}. */
function fakeWeb(pages) {
  return async (url) => {
    let href = String(url);
    for (let i = 0; i < 5 && pages[href]?.redirect; i++) href = pages[href].redirect;
    const page = pages[href];
    if (!page) throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
    const body = Buffer.from(page.body ?? '');
    return {
      ok: (page.status ?? 200) < 300, status: page.status ?? 200, url: href,
      headers: { get: (n) => (n.toLowerCase() === 'content-type' ? page.type ?? 'text/html; charset=utf-8' : null) },
      body: (async function* () { yield body; })(),
    };
  };
}

const GOOD = `<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>Klockjakten</title>
<meta name="description" content="Läs klockan."><link rel="canonical" href="https://klockjakten.skolappar.org/">
<meta property="og:image" content="https://klockjakten.skolappar.org/og.png">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="/icon.png"><link rel="manifest" href="/app.webmanifest">
<meta name="skolappar:version" content="3"><meta name="skolappar:updated" content="2026-12-02">
<link rel="stylesheet" href="/app.css"><script type="module" src="/app.js"></script>
<script src="https://www.skolappar.com/kotten.js" defer></script></head><body><div id="root"></div>
<details><summary>För dig som är vuxen</summary><p>Lgr22 …</p><a href="https://www.skolappar.org/app/klockjakten">Mer om appen</a></details></body></html>`;


const KEY = 'k-recheck';

/** A server with a fake web, and helpers to submit, approve and read an app's saved check. */
async function setup(pages) {
  const s = await startServer({ adminKey: KEY, checkLimit: 100, submitLimit: 50, fetchOutside: fakeWeb(pages), env: { RECHECK: 'off' } });
  let n = 0;
  const call = async (who, name, args) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text };
  };
  const pub = api(s.base);
  const admin = api(s.base, { key: KEY });
  const add = async (url, title, status = 'approved') => {
    const sub = await call(pub, 'submit_app', { url, title, description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true });
    const id = /"id":\s*"([0-9a-f-]{36})"/.exec(sub.text)[1];
    await new Promise((r) => setTimeout(r, 50)); // submit_app's own check
    if (status !== 'pending') assert.ok((await call(admin, 'update_app', { id, status })).ok);
    return id;
  };
  const saved = (id) => s.app.db.prepare('SELECT check_passed, checked_at FROM apps WHERE id = ?').get(id);
  return { s, call, pub, add, saved };
}

const good = (pages, host) => {
  pages[`https://${host}/`] = { body: GOOD };
  pages[`https://${host}/app.css`] = { type: 'text/css', body: '*{touch-action:manipulation}' };
};
const broken = (pages, host) => { pages[`https://${host}/`] = { body: GOOD.replace('viewport', 'x-viewport') }; };

describe('the catalogue re-checks listed apps', () => {
  test('an app fixed after approval loses its failing mark at the next round', async () => {
    const pages = {};
    broken(pages, 'klocka.example');
    const { s, add, saved } = await setup(pages);
    try {
      const id = await add('https://klocka.example/', 'Klockjakten');
      assert.equal(saved(id).check_passed, 0, 'submit_app saved the failing check');
      const before = saved(id).checked_at;
      good(pages, 'klocka.example');
      await new Promise((r) => setTimeout(r, 5));
      const round = await s.app.rechecker.runOnce();
      assert.equal(round.checked, 1);
      assert.equal(saved(id).check_passed, 1);
      assert.ok(saved(id).checked_at > before);
    } finally { await s.stop(); }
  });

  test('an address that does not answer keeps its last result and rests for a while', async () => {
    const pages = {};
    good(pages, 'klocka.example');
    const { s, add, saved } = await setup(pages);
    try {
      const id = await add('https://klocka.example/', 'Klockjakten');
      assert.equal(saved(id).check_passed, 1);
      delete pages['https://klocka.example/'];
      const round = await s.app.rechecker.runOnce();
      assert.deepEqual(round, { checked: 0, kept: 1, failed: 0 });
      assert.equal(saved(id).check_passed, 1, 'a restart or a slow wake does not take the mark away');
      assert.deepEqual(await s.app.rechecker.runOnce(), { checked: 0, kept: 0, failed: 0 }, 'not tried again at once');
    } finally { await s.stop(); }
  });

  test('only listed apps, the oldest check first, a batch at a time', async () => {
    const pages = {};
    for (const h of ['a.example', 'b.example', 'c.example', 'd.example', 'e.example', 'f.example']) good(pages, h);
    const { s, add, saved } = await setup(pages);
    try {
      const ids = [];
      for (const h of ['a', 'b', 'c', 'd', 'e']) ids.push(await add(`https://${h}.example/`, `App ${h}`));
      const pending = await add('https://f.example/', 'App f', 'pending');
      const old = ids.map((id) => saved(id).checked_at);
      const pendingAt = saved(pending).checked_at;
      await new Promise((r) => setTimeout(r, 5));
      assert.equal((await s.app.rechecker.runOnce()).checked, 4);
      const changed = ids.filter((id, i) => saved(id).checked_at !== old[i]);
      assert.deepEqual(changed, ids.slice(0, 4), 'the four oldest');
      assert.equal(saved(pending).checked_at, pendingAt, 'an app in the queue is not re-checked');
      await s.app.rechecker.runOnce();
      assert.notEqual(saved(ids[4]).checked_at, old[4], 'the last one in the next round');
    } finally { await s.stop(); }
  });

  test('a public check of a listed app\'s own address is kept on the app', async () => {
    const pages = {};
    good(pages, 'klocka.example');
    good(pages, 'ko.example');
    const { s, call, pub, add, saved } = await setup(pages);
    try {
      const id = await add('https://klocka.example/', 'Klockjakten');
      const queued = await add('https://ko.example/', 'I kön', 'pending');
      broken(pages, 'klocka.example');
      broken(pages, 'ko.example');
      pages['https://klocka.example/?x=1'] = pages['https://klocka.example/'];

      assert.ok((await call(pub, 'check_app', { url: 'https://klocka.example/?x=1' })).ok);
      assert.equal(saved(id).check_passed, 1, 'another address than the catalogue\'s is not kept');
      assert.ok((await call(pub, 'check_app', { url: 'https://klocka.example' })).ok);
      assert.equal(saved(id).check_passed, 0, 'the same address, with or without the slash');
      assert.ok((await call(pub, 'check_app', { url: 'https://ko.example/' })).ok);
      assert.equal(saved(queued).check_passed, 1, 'an app in the queue is not changed by a public check');

      good(pages, 'klocka.example');
      delete pages['https://klocka.example/'];
      assert.ok((await call(pub, 'check_app', { url: 'https://klocka.example/' })).ok);
      assert.equal(saved(id).check_passed, 0, 'an answer that did not arrive changes nothing');
    } finally { await s.stop(); }
  });

  test('unreachableOnly', () => {
    assert.equal(unreachableOnly({ checks: [{ id: 'https', status: 'ok' }, { id: 'reachable', status: 'fail' }] }), true);
    assert.equal(unreachableOnly({ checks: [{ id: 'reachable', status: 'fail' }, { id: 'https', status: 'fail' }] }), false);
    assert.equal(unreachableOnly({ checks: [{ id: 'viewport', status: 'fail' }] }), false);
    assert.equal(unreachableOnly({ checks: [{ id: 'reachable', status: 'ok' }] }), false);
  });
});
