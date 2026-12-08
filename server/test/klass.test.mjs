import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { startServer, startImageServer, api, samplePayload, APP1, APP2, PENDING } from './helpers.mjs';
import { newLessonCode, lessonCode, CODE_ALPHABET } from '../klass.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const KEY = 'k-klass';

describe('class mode: the lesson code', () => {
  test('six signs without look-alikes, typed in any case and with spaces or a dash', () => {
    for (const look of ['0', 'O', '1', 'I', 'L']) assert.ok(!CODE_ALPHABET.includes(look), look);
    const seen = new Set();
    for (let i = 0; i < 500; i++) {
      const c = newLessonCode();
      assert.match(c, /^[A-HJKMNP-Z2-9]{6}$/);
      seen.add(c);
    }
    assert.ok(seen.size > 495, 'random');
    assert.equal(lessonCode('abc 234'), 'ABC234');
    assert.equal(lessonCode('ABC-234'), 'ABC234');
    for (const bad of ['ABC23', 'ABC2345', 'ABC10O', 'ILLOO0', '', null, 42, '../../x']) assert.equal(lessonCode(bad), null, String(bad));
  });
});

describe('class mode', () => {
  let s; let images; let pub; let admin;
  const events = (body, origin = 'https://minus.example') =>
    pub('POST', '/api/events', JSON.stringify(body), { 'Content-Type': 'text/plain;charset=UTF-8', Origin: origin });
  const view = (code, key) => pub('GET', `/api/lessons/${code}/view`, undefined, key === undefined ? {} : { 'X-Lesson-Key': key });
  const start = (ids) => pub('POST', '/api/lessons', { app_ids: ids });

  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY });
    admin = api(s.base, { key: KEY });
    pub = api(s.base);
    assert.equal((await admin('POST', '/api/admin/import', samplePayload(images.base))).status, 200);
  });
  after(async () => { await s.stop(); await images.stop(); });

  test('a teacher starts a lesson with listed apps: a code, a key shown once, 12 hours', async () => {
    const r = await start([APP1, APP2]);
    assert.equal(r.status, 201, r.text);
    assert.match(r.json.code, /^[A-HJKMNP-Z2-9]{6}$/);
    assert.ok(r.json.key.length >= 30);
    const hours = (Date.parse(r.json.ends_at) - Date.now()) / 3600_000;
    assert.ok(hours > 11.9 && hours <= 12, String(hours));
    assert.deepEqual(r.json.apps.map((a) => a.id), [APP1, APP2]);
    // the key is kept only as a hash
    const row = s.app.db.prepare('SELECT * FROM lessons WHERE code = ?').get(r.json.code);
    assert.notEqual(row.key_hash, r.json.key);
    assert.doesNotMatch(JSON.stringify(row), new RegExp(r.json.key));

    assert.equal((await start([PENDING])).status, 400, 'not an app waiting for review');
    assert.equal((await start(['99999999-9999-4999-8999-999999999999'])).status, 400);
    assert.equal((await start([])).status, 400);
    assert.equal((await pub('POST', '/api/lessons', { app_ids: [APP1], email: 'x@example.com' })).status, 201, 'nothing else is read');
  });

  test('the teacher picks among apps that report rounds: /api/apps?klass=1', async () => {
    s.app.db.prepare('UPDATE apps SET check_result = ? WHERE id = ?').run(JSON.stringify({ class_mode: true }), APP1);
    const all = (await pub('GET', '/api/apps')).json;
    const ready = (await pub('GET', '/api/apps?klass=1')).json;
    assert.ok(ready.some((a) => a.id === APP1));
    assert.ok(ready.every((a) => a.class_mode === true));
    assert.ok(ready.length < all.length, 'apps without it are left out');
    assert.equal(all.find((a) => a.id === APP1).class_mode, true);
  });

  test('a pupil sees the apps only; the teacher\'s view needs the key', async () => {
    const { code, key } = (await start([APP2])).json;
    const pupil = await pub('GET', `/api/lessons/${code.toLowerCase()}`);
    assert.equal(pupil.status, 200);
    assert.equal(pupil.json.active, true);
    assert.deepEqual(Object.keys(pupil.json).sort(), ['active', 'apps', 'code', 'ends_at']);
    assert.deepEqual(Object.keys(pupil.json.apps[0]).sort(), ['categories', 'id', 'image_url', 'slug', 'title', 'url']);
    assert.deepEqual(pupil.json.apps[0].categories.map((c) => c.slug), ['matte']);
    assert.equal((await pub('GET', '/api/lessons/ZZZZZZ')).status, 404);

    assert.equal((await view(code)).status, 403);
    assert.equal((await view(code, 'wrong')).status, 403);
    assert.equal((await view(code, `${key}x`)).status, 403);
    assert.equal((await pub('POST', `/api/lessons/${code}/end`, undefined, { 'X-Lesson-Key': 'wrong' })).status, 403);
    const v = await view(code, key);
    assert.equal(v.status, 200);
    assert.deepEqual(v.json.apps[0], {
      id: APP2, slug: 'minus', title: 'Minus', url: 'https://minus.example', image_url: v.json.apps[0].image_url, categories: v.json.apps[0].categories,
      opened: 0, rounds_started: 0, rounds_done: 0, average_result: null, hints: 0, events_last_minute: 0, reports_rounds: false,
    });
  });

  test('the snippet\'s events with the code: sums per lesson and app, never a row per pupil or an address', async () => {
    const { code, key } = (await start([APP1, APP2])).json;
    const other = (await start([APP2])).json;
    await events({ klass: code.toLowerCase(), events: [{ e: 'start' }, { e: 'round_start' }, { e: 'round_done', v: 80 }, { e: 'hint' }, { e: 'level', v: 3 }, { e: 'made_up' }] });
    await events({ klass: code, events: [{ e: 'start' }, { e: 'round_start' }, { e: 'round_done', v: 60 }] });
    let app = (await view(code, key)).json.apps.find((a) => a.id === APP2);
    assert.equal(app.opened, 2);
    assert.equal(app.rounds_started, 2);
    assert.equal(app.rounds_done, 2);
    assert.equal(app.average_result, null, 'two finished rounds could be one pupil: no average yet');
    assert.equal(app.hints, 1);
    assert.equal(app.events_last_minute, 7);
    assert.equal(app.reports_rounds, true);
    await events({ klass: code, events: [{ e: 'round_done', v: 100 }] });
    app = (await view(code, key)).json.apps.find((a) => a.id === APP2);
    assert.equal(app.average_result, 80);

    // without the code, with another lesson's code, from an app not in the lesson: not in this lesson
    await events({ events: [{ e: 'start' }] });
    await events({ klass: 'ZZZZZZ', events: [{ e: 'start' }] });
    await events({ klass: code, events: [{ e: 'start' }] }, 'https://pending.example');
    assert.equal((await view(code, key)).json.apps.find((a) => a.id === APP2).opened, 2);
    assert.equal((await view(code, key)).json.apps.find((a) => a.id === APP1).opened, 0);
    assert.equal((await view(other.code, other.key)).json.apps[0].opened, 0);
    // the app's own numbers count as always
    const daily = s.app.db.prepare(`SELECT SUM(n) AS n FROM app_events_daily WHERE app_id = ? AND event = 'start'`).get(APP2).n;
    assert.ok(daily >= 4);

    // what is kept: one row per lesson, app and event – the columns are sums, nothing else
    const cols = s.app.db.prepare('PRAGMA table_info(lesson_events)').all().map((c) => c.name);
    assert.deepEqual(cols, ['code', 'app_id', 'event', 'n', 'total']);
    const rows = s.app.db.prepare('SELECT event, n FROM lesson_events WHERE code = ? ORDER BY event').all(code);
    assert.deepEqual(rows.map((r) => [r.event, r.n]), [['hint', 1], ['round_done', 3], ['round_start', 2], ['start', 2]]);
    for (const t of ['lessons', 'lesson_apps', 'lesson_events', 'lessons_daily']) {
      assert.doesNotMatch(JSON.stringify(s.app.db.prepare(`SELECT * FROM ${t}`).all()), /127\.0\.0\.1|::1|::ffff/, t);
    }
  });

  test('a lesson ends (by the teacher, or after 12 hours) and is deleted 24 hours later', async () => {
    const { code, key } = (await start([APP2])).json;
    await events({ klass: code, events: [{ e: 'start' }] });
    const ended = await pub('POST', `/api/lessons/${code}/end`, undefined, { 'X-Lesson-Key': key });
    assert.equal(ended.status, 200);
    assert.equal(ended.json.active, false);
    await events({ klass: code, events: [{ e: 'start' }] });
    assert.equal((await view(code, key)).json.apps[0].opened, 1, 'nothing after the end');
    assert.equal((await pub('GET', `/api/lessons/${code}`)).json.active, false);

    // 12 hours: a lesson started then takes no more
    const old = (await start([APP2])).json;
    s.app.db.prepare('UPDATE lessons SET ends_at = ? WHERE code = ?').run(new Date(Date.now() - 1000).toISOString(), old.code);
    await events({ klass: old.code, events: [{ e: 'start' }] });
    assert.equal((await view(old.code, old.key)).json.apps[0].opened, 0);
    assert.equal((await view(old.code, old.key)).json.active, false);

    // the cleanup: not before 24 hours after the end, then the lesson and its counts are gone
    assert.equal(s.app.store.cleanupLessons(), 0);
    const gone = s.app.store.cleanupLessons(Date.now() + 24 * 3600_000 + 60_000);
    assert.ok(gone >= 2);
    for (const c of [code, old.code]) {
      assert.equal((await pub('GET', `/api/lessons/${c}`)).status, 404);
      assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM lesson_events WHERE code = ?').get(c).n, 0);
      assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM lesson_apps WHERE code = ?').get(c).n, 0);
    }
  });

  test('before it is opened in /admin, /klass works but nothing links to it and it is not indexed', async () => {
    const page = await pub('GET', '/klass');
    assert.equal(page.status, 200);
    assert.match(page.text, /noindex/);
    assert.doesNotMatch(page.text, /rel="canonical"/);
    assert.doesNotMatch((await pub('GET', '/sitemap-pages.xml')).text, /\/klass</);
    assert.doesNotMatch((await pub('GET', '/')).text, /href="\/klass"/);
    assert.equal((await pub('GET', '/k')).status, 200);
    assert.equal((await admin('PUT', '/api/admin/settings/class_mode_public', { value: true })).status, 200);
    assert.match((await pub('GET', '/')).text, /href="\/klass"/);
  });

  test('pages: /klass is a page, a lesson\'s pages are never indexed, an unknown lesson is 404', async () => {
    const { code } = (await start([APP2])).json;
    const klass = await pub('GET', '/klass');
    assert.equal(klass.status, 200);
    assert.match(klass.text, /<title>Klassläget \| Skolappar<\/title>/);
    assert.match(klass.text, /inte vem som gjort vad/);
    for (const p of [`/k/${code}`, `/klass/${code}`, '/k']) {
      const r = await pub('GET', p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /noindex/, p);
      assert.doesNotMatch(r.text, /rel="canonical"/, p);
    }
    assert.equal((await pub('GET', '/k/ZZZZZZ')).status, 404);
    assert.equal((await pub('GET', '/klass/not-a-code')).status, 404);
    assert.match((await pub('GET', '/sitemap-pages.xml')).text, /\/klass</);
    assert.doesNotMatch((await pub('GET', '/sitemap-pages.xml')).text, new RegExp(code));
  });

  test('admin sees how many lessons were started – counts only', async () => {
    const stats = (await admin('GET', '/api/admin/stats')).json.lessons;
    assert.ok(stats.started_today >= 5);
    assert.equal(stats.started_today, stats.started_total);
    assert.deepEqual(Object.keys(stats).sort(), ['on_now', 'started_last_30_days', 'started_last_7_days', 'started_today', 'started_total']);
  });
});

describe('class mode: rate limits', () => {
  let s; let images; let pub;
  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY, env: { LESSON_RATE_LIMIT: '2', LESSON_MISS_LIMIT: '3', LESSON_EVENT_RATE_LIMIT: '3', EVENT_RATE_LIMIT: '1' } });
    pub = api(s.base);
    await api(s.base, { key: KEY })('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => { await s.stop(); await images.stop(); });

  test('starting lessons, guessing codes and keys, and events are limited per address', async () => {
    const a = (await pub('POST', '/api/lessons', { app_ids: [APP2] })).json;
    assert.equal((await pub('POST', '/api/lessons', { app_ids: [APP2] })).status, 201);
    assert.equal((await pub('POST', '/api/lessons', { app_ids: [APP2] })).status, 429);

    // the right code is never limited (a whole class behind one address), wrong ones are
    for (let i = 0; i < 10; i++) assert.equal((await pub('GET', `/api/lessons/${a.code}`)).status, 200);
    assert.equal((await pub('GET', '/api/lessons/ZZZZZZ')).status, 404);
    assert.equal((await pub('GET', `/api/lessons/${a.code}/view`, undefined, { 'X-Lesson-Key': 'guess' })).status, 403);
    assert.equal((await pub('GET', '/api/lessons/ZZZZZY')).status, 404);
    assert.equal((await pub('GET', '/api/lessons/ZZZZZX')).status, 429);

    // events in a lesson have their own, larger room per address and lesson (here 3 a minute)
    const send = (body) => pub('POST', '/api/events', JSON.stringify(body), { 'Content-Type': 'text/plain', Origin: 'https://minus.example' });
    for (let i = 0; i < 5; i++) await send({ klass: a.code, events: [{ e: 'start' }] });
    const v = await pub('GET', `/api/lessons/${a.code}/view`, undefined, { 'X-Lesson-Key': a.key });
    assert.equal(v.json.apps[0].opened, 3);
  });
});

/** Run the snippet in a pretend page and see what it sends, how often, and what it touches. */
function runSnippet(search) {
  const sent = []; const timers = []; const touched = [];
  const listeners = {};
  const document = {
    currentScript: { src: 'https://www.skolappar.org/kotten.js' },
    visibilityState: 'visible',
    addEventListener: (name, fn) => { listeners[name] = fn; },
  };
  Object.defineProperty(document, 'cookie', { get() { touched.push('cookie'); return ''; }, set() { touched.push('cookie'); } });
  function HTMLMediaElement() {}
  HTMLMediaElement.prototype.play = function () {};
  const ctx = {
    document, URL, URLSearchParams, Date, Math, JSON, Number, isFinite,
    location: { search, href: `https://minus.example/${search}` },
    navigator: { sendBeacon: (url, body) => { sent.push({ url, body: JSON.parse(body) }); return true; } },
    setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    HTMLMediaElement, HTMLAudioElement: function () {},
    addEventListener: (name, fn) => { listeners[name] = fn; },
  };
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(ctx, name, { get() { touched.push(name); return undefined; } });
  }
  vm.createContext(ctx);
  ctx.window = vm.runInContext('this', ctx);
  vm.runInContext(readFileSync(join(here, '..', 'content', 'kotten.js'), 'utf8'), ctx);
  return { sent, timers, touched, listeners, skolappar: ctx.window.skolappar };
}

describe('class mode: the snippet', () => {
  test('without ?klass= nothing changes: no code, every 30 seconds', () => {
    const page = runSnippet('');
    assert.deepEqual(page.timers.map((t) => t.ms), [30000]);
    page.skolappar.event('round_done', 70);
    page.timers[0].fn();
    assert.equal(page.sent.length, 1);
    assert.equal(page.sent[0].url, 'https://www.skolappar.org/api/events');
    assert.deepEqual(Object.keys(page.sent[0].body).sort(), ['events', 'seconds']);
    assert.deepEqual(page.touched, []);
  });

  test('with ?klass= the code goes with the same events, every 5 seconds, and nothing is stored', () => {
    const page = runSnippet('?niva=2&klass=abc-234');
    assert.deepEqual(page.timers.map((t) => t.ms), [5000]);
    page.skolappar.event('round_start');
    page.skolappar.event('round_done', 90);
    page.timers[0].fn();
    assert.equal(page.sent.length, 1);
    assert.deepEqual(page.sent[0].body, { events: [{ e: 'start' }, { e: 'round_start' }, { e: 'round_done', v: 90 }], seconds: 0, klass: 'ABC234' });
    page.timers[0].fn();
    assert.equal(page.sent.length, 1, 'nothing new: nothing sent');
    page.listeners.pagehide();
    assert.equal(page.sent.at(-1).body.klass, 'ABC234');
    assert.deepEqual(page.touched, [], 'no cookie, no storage');
  });

  test('a code that cannot be one is not sent', () => {
    for (const search of ['?klass=O0O0O0', '?klass=<script>', '?klass=ABCDEFGH', '?klass=']) {
      const page = runSnippet(search);
      assert.deepEqual(page.timers.map((t) => t.ms), [30000], search);
      page.timers[0].fn();
      assert.equal(page.sent[0].body.klass, undefined, search);
    }
  });
});
