import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, startImageServer, api, samplePayload } from './helpers.mjs';
import { shown, createSiffror, siffrorHtml, STATS_MIN, TOP_MIN, WEEKS } from '../siffror.mjs';

const KEY = 'k-siffror';

describe('siffror: numbers as shown', () => {
  test('small numbers are hidden, the rest rounded down', () => {
    assert.equal(shown(0), null);
    assert.equal(shown(STATS_MIN - 1), null);
    assert.equal(shown(STATS_MIN), 10);
    assert.equal(shown(57), 50);
    assert.equal(shown(999), 990);
    assert.equal(shown(1234), 1200);
    assert.equal(shown(56789), 56000);
    assert.equal(shown(NaN), null);
  });

  test('the model: four numbers, complete weeks only, teachers left out of "mest spelat"', () => {
    const calls = [];
    const store = {
      getSetting: () => undefined,
      listPublicApps: () => Array.from({ length: 303 }),
      statsTotals: (from, to) => { calls.push([from, to]); return { opens: 123, rounds: 4, minutes: 61 }; },
      statsTopByAge: (_f, _t, { min }) => {
        assert.equal(min, TOP_MIN);
        return [{ slug: 'fk-2', name: 'FK–2', apps: [{ id: 'a', title: 'A', image_url: null, opens: 40 }] }, { slug: 'larare', name: 'LÄ', apps: [{ id: 'b', title: 'B', opens: 30 }] }];
      },
    };
    const monday = Date.UTC(2026, 11, 7, 12); // Monday 7 Dec 2026, noon
    const m = createSiffror({ store, now: () => monday }).page();
    assert.equal(m.open, false);
    assert.deepEqual(m.numbers.map((n) => n.value), [null, 60, 120, 300]);
    assert.equal(m.weeks.length, WEEKS);
    assert.equal(m.weeks.at(-1).week, '2026-11-30', 'the week still running is not shown');
    assert.equal(m.weeks[0].week, '2026-10-12');
    assert.ok(calls.slice(1).every(([f, t]) => Date.parse(t) - Date.parse(f) === 7 * 86400000));
    assert.deepEqual(m.top.map((a) => a.slug), ['fk-2']);
    assert.equal(m.top[0].apps[0].opens, undefined, 'no raw counts per app');
    assert.deepEqual(m.coverage, []);
    const html = siffrorHtml(m);
    assert.match(html, /under 10 spelade omgångar/);
    assert.match(html, /<a href="\/app\/a">A<\/a>/);
  });
});

describe('siffror on the site', () => {
  let s; let images; let pub; let admin;
  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: KEY });
    pub = api(s.base);
    admin = api(s.base, { key: KEY });
    await admin('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => { await s.stop(); await images.stop(); });

  test('/api/siffror and /siffror work, hidden from search engines and the sitemap until turned on', async () => {
    const m = (await pub('GET', '/api/siffror')).json;
    assert.equal(m.kind, 'siffror');
    assert.equal(m.open, false);
    assert.equal(m.numbers.length, 4);
    const page = await pub('GET', '/siffror');
    assert.equal(page.status, 200);
    assert.match(page.text, /<title>Skolappar i siffror \| Skolappar<\/title>/);
    assert.match(page.text, /noindex/);
    assert.doesNotMatch((await pub('GET', '/sitemap-pages.xml')).text, /\/siffror</);
    assert.equal((await admin('PUT', '/api/admin/settings/stats_public', { value: true })).status, 200);
    assert.equal((await pub('GET', '/api/siffror')).json.open, true);
    assert.doesNotMatch((await pub('GET', '/siffror')).text, /noindex/);
    assert.match((await pub('GET', '/sitemap-pages.xml')).text, /\/siffror</);
  });

  test('"Liknande appar" puts the played app first among equally close ones', async () => {
    const cats = (await pub('GET', '/api/categories')).json.filter((c) => c.type !== 'device').slice(0, 2).map((c) => c.id);
    assert.equal(cats.length, 2);
    const make = async (title) => (await admin('POST', '/api/admin/apps', {
      title, description: 'En app att jämföra.', url: `https://${title.toLowerCase()}.example`, status: 'approved', category_ids: cats,
    })).json.app.id;
    const base = await make('Bas');
    const quiet = await make('Tyst');
    const played = await make('Spelad');
    for (let i = 0; i < 12; i++) await pub('POST', `/api/apps/${played}/click`);
    const ids = (await pub('GET', `/api/apps/${base}/related`)).json.map((a) => a.id);
    assert.ok(ids.includes(quiet) && ids.includes(played), JSON.stringify({ ids, quiet, played }));
    assert.ok(ids.indexOf(played) < ids.indexOf(quiet), ids.join(','));
  });
});
