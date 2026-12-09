import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createChecker } from '../check.mjs';
import { createSafeFetch, isPublicAddress } from '../safefetch.mjs';
import { startServer, api } from './helpers.mjs';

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

const status = (result, id) => result.checks.find((c) => c.id === id)?.status;

describe('check_app', () => {
  test('an app that follows the guide passes, and says what was not looked at', async () => {
    const check = createChecker({ fetchPage: fakeWeb({
      'https://klocka.example/': { body: GOOD },
      'https://klocka.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://klocka.example/app.js': { type: 'text/javascript', body: 'localStorage.setItem("level", 2);skolappar.event("round_done",80)' },
    }) });
    const r = await check('https://klocka.example/');
    assert.equal(r.passed, true, JSON.stringify(r.checks.filter((c) => c.status !== 'ok')));
    assert.equal(r.failed, 0);
    assert.equal(r.warnings, 0);
    assert.equal(r.title, 'Klockjakten');
    assert.deepEqual([r.version, r.updated], ['3', '2026-12-02']);
    assert.ok(r.not_checked.length >= 3);
    assert.ok(r.checks.every((c) => c.guide_section));
  });

  test('found and shared: description, a whole og:image and canonical, a link to the catalogue', async () => {
    const page = GOOD.replace(/<meta name="description"[^>]*><link rel="canonical"[^>]*>\n<meta property="og:image"[^>]*>/, '<meta property="og:image" content="og.png">')
      .replace(/<a href="https:\/\/www\.skolappar\.org\/app\/klockjakten">Mer om appen<\/a>/, '');
    const r = await createChecker({ fetchPage: fakeWeb({
      'https://f.example/': { body: page },
      'https://f.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://f.example/app.js': { type: 'text/javascript', body: 'skolappar.event("round_done",80)' },
    }) })('https://f.example/');
    for (const id of ['description', 'share_image', 'canonical', 'catalogue_link']) assert.equal(status(r, id), 'warn', id);
    assert.match(r.checks.find((c) => c.id === 'share_image').message, /https:\/\/f\.example\/og\.png/);
    assert.equal(r.passed, true, 'warnings, not failures');
    assert.ok(r.checks.filter((c) => ['description', 'share_image', 'canonical', 'catalogue_link'].includes(c.id)).every((c) => c.guide_section === 'hittas'));
  });

  test('modules the page imports from its own address are read too: a link drawn by views.js counts', async () => {
    const page = GOOD.replace(/<a href="https:\/\/www\.skolappar\.org\/app\/klockjakten">Mer om appen<\/a>/, '');
    const run = (extra) => createChecker({ fetchPage: fakeWeb({
      'https://m.example/': { body: page },
      'https://m.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://m.example/app.js': { type: 'text/javascript', body: 'import { draw } from "./js/views.js";\nimport("https://elsewhere.example/x.js");skolappar.event("round_done",80)' },
      ...extra,
    }) })('https://m.example/');
    const linked = await run({ 'https://m.example/js/views.js': { type: 'text/javascript', body: 'import "./more.js"; h("a",{href:"https://www.skolappar.org/app/klockjakten"})' },
      'https://m.example/js/more.js': { type: 'text/javascript', body: '' } });
    assert.equal(status(linked, 'catalogue_link'), 'ok');
    const tracked = await run({ 'https://m.example/js/views.js': { type: 'text/javascript', body: 'fetch("https://www.google-analytics.com/collect")' } });
    assert.equal(status(tracked, 'no_tracking'), 'fail');
    assert.equal(status(tracked, 'catalogue_link'), 'warn');
  });

  test('the revision: read from skolappar:version and skolappar:updated, a warning when missing or malformed', async () => {
    const run = (head) => createChecker({ fetchPage: fakeWeb({
      'https://v.example/': { body: GOOD.replace(/<meta name="skolappar:version"[^>]*><meta name="skolappar:updated"[^>]*>/, head) },
      'https://v.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://v.example/app.js': { type: 'text/javascript', body: '' },
    }) })('https://v.example/');
    const none = await run('');
    assert.equal(status(none, 'version'), 'warn');
    assert.match(none.checks.find((c) => c.id === 'version').message, /skolappar:version/);
    assert.equal(none.passed, true, 'a warning, not a failure');
    assert.deepEqual([none.version, none.updated], [null, null]);
    const bad = await run('<meta name="skolappar:version" content="2"><meta name="skolappar:updated" content="2 dec">');
    assert.equal(status(bad, 'version'), 'warn');
    assert.match(bad.checks.find((c) => c.id === 'version').message, /ÅÅÅÅ-MM-DD/);
    const ok = await run('<meta name="skolappar:version" content="2"><meta name="skolappar:updated" content="2026-12-02">');
    assert.equal(status(ok, 'version'), 'ok');
  });

  test('the start screen\'s part for the adult: found in the page or its code, a warning when missing', async () => {
    const run = (body, js = '') => createChecker({ fetchPage: fakeWeb({
      'https://a.example/': { body },
      'https://a.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://a.example/app.js': { type: 'text/javascript', body: js },
    }) })('https://a.example/');
    const none = await run(GOOD.replace(/<details>[\s\S]*<\/details>/, ''));
    assert.equal(status(none, 'adult'), 'warn');
    assert.equal(none.checks.find((c) => c.id === 'adult').guide_section, 'startskarm');
    assert.equal(none.passed, true, 'a warning, not a failure');
    const built = await run(GOOD.replace(/<details>[\s\S]*<\/details>/, ''), 'h("summary",null,"För dig som är vuxen")');
    assert.equal(status(built, 'adult'), 'ok', 'an app that renders it from its script');
  });

  test('what the app uses the internet for is read from its code – for the card, nothing to declare', async () => {
    const web = (js) => createChecker({ fetchPage: fakeWeb({
      'https://saga.example/': { body: GOOD },
      'https://saga.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://saga.example/app.js': { type: 'text/javascript', body: js },
    }) })('https://saga.example/');
    const both = await web('fetch("https://api.shipholm.com/speak",{method:"POST"});fetch("https://api.shipholm.com/ai/saga")');
    assert.deepEqual(both.needs_internet, ['ai', 'read_aloud']);
    assert.equal(status(both, 'needs_internet'), 'ok');
    assert.equal(both.passed, true);
    assert.match(both.checks.find((c) => c.id === 'needs_internet').message, /AI och uppläsning.*inget att fylla i/);
    assert.deepEqual((await web('new Audio("/ljud/hej.mp3")')).needs_internet, []);
    assert.deepEqual((await web('x("https://api.shipholm.com/listen")')).needs_internet, ['listen']);
  });

  test('class mode: an app with the snippet that reports its rounds can be picked by a teacher', async () => {
    const web = (body, js) => createChecker({ fetchPage: fakeWeb({
      'https://runda.example/': { body },
      'https://runda.example/app.css': { type: 'text/css', body: '.board{touch-action:manipulation}' },
      'https://runda.example/app.js': { type: 'text/javascript', body: js },
    }) })('https://runda.example/');
    const rounds = 'skolappar.event("round_start");skolappar.event("round_done",80)';
    const yes = await web(GOOD, rounds);
    assert.equal(yes.class_mode, true);
    assert.equal(status(yes, 'class_mode'), 'ok');
    const noRounds = await web(GOOD, 'skolappar.event("level",2)');
    assert.equal(noRounds.class_mode, false);
    assert.equal(status(noRounds, 'class_mode'), 'warn');
    assert.match(noRounds.checks.find((c) => c.id === 'class_mode').message, /berättar inte om sina omgångar/);
    assert.equal(noRounds.passed, true, 'a warning, not a failure');
    const noSnippet = await web(GOOD.replace(/<script src="https:\/\/www\.skolappar\.com\/kotten\.js" defer><\/script>/, ''), rounds);
    assert.equal(noSnippet.class_mode, false, 'the rounds reach no one without the snippet');
    assert.match(noSnippet.checks.find((c) => c.id === 'class_mode').message, /saknar kodsnutten/);
  });

  test('what breaks the guide is a fail; what could be better is a warning', async () => {
    const bad = `<html><head><title>Vite + React</title>
      <script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script><script src="https://cdn.example.net/lib.js"></script></head>
      <body><input type="password"><a href="https://shop.example.org/buy">Köp</a></body></html>`;
    const r = await createChecker({ fetchPage: fakeWeb({ 'https://bad.example/': { body: bad } }) })('https://bad.example/');
    assert.equal(r.passed, false);
    assert.equal(status(r, 'viewport'), 'fail');
    assert.equal(status(r, 'no_login'), 'fail');
    assert.equal(status(r, 'no_tracking'), 'fail');
    assert.equal(status(r, 'title'), 'warn');
    assert.equal(status(r, 'language'), 'warn');
    assert.equal(status(r, 'own_files'), 'warn');
    assert.equal(status(r, 'no_links_out'), 'warn');
    assert.equal(status(r, 'touch'), 'warn');
    assert.equal(status(r, 'snippet'), 'warn');
  });

  test('not https, not there, not a page, behind a login', async () => {
    const check = createChecker({ fetchPage: fakeWeb({
      'https://pdf.example/': { type: 'application/pdf', body: '%PDF' },
      'https://gone.example/': { status: 404, body: 'no' },
      'https://preview.example/': { redirect: 'https://builder.example/login?next=x' },
      'https://builder.example/login?next=x': { body: GOOD },
    }) });
    assert.equal(status(await check('http://klocka.example/'), 'https'), 'fail');
    assert.equal(status(await check('not a url'), 'address'), 'fail');
    assert.equal(status(await check('https://missing.example/'), 'reachable'), 'fail');
    assert.equal(status(await check('https://pdf.example/'), 'reachable'), 'fail');
    assert.equal(status(await check('https://gone.example/'), 'reachable'), 'fail');
    assert.equal(status(await check('https://preview.example/'), 'no_login'), 'fail');
  });
});

describe('fetching an address someone gave us', () => {
  test('private, loopback and link-local addresses are not public', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
      '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1', 'not-an-ip']) assert.equal(isPublicAddress(ip), false, ip);
    for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:1.1.1.1']) assert.equal(isPublicAddress(ip), true, ip);
  });

  test('the server does not fetch from its own network, by address, by name or after a redirect', async () => {
    let hits = 0;
    const inside = http.createServer((req, res) => { hits++; res.end('secret'); });
    await new Promise((r) => inside.listen(0, '127.0.0.1', r));
    const port = inside.address().port;
    const safe = createSafeFetch();
    try {
      await assert.rejects(safe(`http://127.0.0.1:${port}/`), { code: 'EADDRNOTALLOWED' });
      await assert.rejects(safe(`http://localhost:${port}/`), { code: 'EADDRNOTALLOWED' });
      await assert.rejects(safe(`http://[::1]:${port}/`), { code: 'EADDRNOTALLOWED' });
      await assert.rejects(safe('file:///etc/passwd'), /http/);
      assert.equal(hits, 0);
      // allowed in tests and local development only
      const open = createSafeFetch({ allowPrivate: true });
      const hop = http.createServer((req, res) => { res.writeHead(302, { Location: `http://127.0.0.1:${port}/x` }); res.end(); });
      await new Promise((r) => hop.listen(0, '127.0.0.1', r));
      const res = await open(`http://127.0.0.1:${hop.address().port}/`);
      assert.equal(res.status, 200);
      assert.equal(res.redirected, true);
      res.body.resume();
      hop.close();
      assert.equal(hits, 1);
    } finally {
      inside.close();
    }
  });
});

describe('check_app over MCP', () => {
  test('open for an address with a limit; by id only with a key, and then kept on the app', async () => {
    const KEY = 'k-check';
    const pages = { 'https://klocka.example/': { body: GOOD.replace('viewport', 'x-viewport') } };
    const s = await startServer({ adminKey: KEY, checkLimit: 2, fetchOutside: fakeWeb(pages) });
    let n = 0;
    const call = async (who, name, args) => {
      const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
      const result = r.json.result;
      return { ok: !result.isError, text: result.content[0].text };
    };
    const pub = api(s.base);
    const admin = api(s.base, { key: KEY });
    try {
      const first = await call(pub, 'check_app', { url: 'https://klocka.example/' });
      assert.ok(first.ok);
      assert.match(first.text, /"passed":\s*false/);
      assert.match(first.text, /viewport/);

      const sub = await call(pub, 'submit_app', { url: 'https://klocka.example/', title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'p@example.com', accept_terms: true });
      const id = /"id":\s*"([0-9a-f-]{36})"/.exec(sub.text)[1];
      await new Promise((r) => setTimeout(r, 50));
      const st = await call(pub, 'app_status', { id });
      assert.match(st.text, /"passed":\s*false/, 'submit_app runs the check and app_status shows it');
      assert.equal((await call(pub, 'check_app', { id })).ok, false, 'by id needs a key');

      pages['https://klocka.example/'] = { body: GOOD };
      pages['https://klocka.example/app.css'] = { type: 'text/css', body: '*{touch-action:manipulation}' };
      const again = await call(admin, 'check_app', { id });
      assert.match(again.text, /"passed":\s*true/);
      const queue = await call(admin, 'list_submissions', {});
      assert.match(queue.text, /"check":\s*\{\s*"passed":\s*true/);

      assert.ok((await call(pub, 'check_app', { url: 'https://klocka.example/' })).ok);
      const third = await call(pub, 'check_app', { url: 'https://klocka.example/' });
      assert.equal(third.ok, false);
      assert.match(third.text, /För många kontroller/);
      assert.ok((await call(admin, 'check_app', { url: 'https://klocka.example/' })).ok, 'no limit with a key');
    } finally {
      await s.stop();
    }
  });
});

describe('check_app: where Kotten sits', () => {
  test('Kotten always sits at the top left; another corner is a warning', async () => {
    const page = (meta) => GOOD.replace('<link rel="icon"', `${meta}<link rel="icon"`);
    const run = (meta) => createChecker({ fetchPage: fakeWeb({
      'https://k.example/': { body: page(meta) },
      'https://k.example/app.css': { type: 'text/css', body: '.b{touch-action:manipulation}' },
      'https://k.example/app.js': { type: 'text/javascript', body: '' },
    }) })('https://k.example/');
    const none = await run('');
    assert.equal(none.kotten, null);
    assert.equal(none.checks.find((c) => c.id === 'kotten').status, 'ok');
    assert.match(none.checks.find((c) => c.id === 'kotten').message, /uppe till vänster/);
    const right = await run('<meta name="skolappar:kotten" content="Top-Right">');
    assert.equal(right.kotten, null);
    assert.equal(right.checks.find((c) => c.id === 'kotten').status, 'warn');
    assert.equal((await run('<meta name="skolappar:kotten" content="top-left">')).checks.find((c) => c.id === 'kotten').status, 'ok');
  });
});

describe('check_app: browser speech', () => {
  test('speechSynthesis is a warning, recorded lines are fine', async () => {
    const run = (js) => createChecker({ fetchPage: fakeWeb({
      'https://v.example/': { body: GOOD },
      'https://v.example/app.css': { type: 'text/css', body: '.b{touch-action:manipulation}' },
      'https://v.example/app.js': { type: 'text/javascript', body: js },
    }) })('https://v.example/');
    const tts = await run('speechSynthesis.speak(new SpeechSynthesisUtterance("Hej"))');
    assert.equal(tts.checks.find((c) => c.id === 'voice').status, 'warn');
    assert.equal(tts.passed, true);
    assert.equal((await run('new Audio("ljud/hej.mp3").play()')).checks.find((c) => c.id === 'voice').status, 'ok');
  });
});
