import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, startImageServer, samplePayload, api, APP1, APP2 } from './helpers.mjs';

describe('how agents use /mcp', () => {
  let s; let pub; let admin; let n = 0;
  const rpc = (who, method, params, headers) => who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method, params }, headers);
  const call = async (who, name, args, headers) => {
    const r = await rpc(who, 'tools/call', { name, arguments: args }, headers);
    const result = r.json.result;
    return result ? { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent } : { ok: false, error: r.json.error };
  };
  before(async () => { s = await startServer({ adminKey: 'k-agents' }); pub = api(s.base); admin = api(s.base, { key: 'k-agents' }); });
  after(() => s.stop());

  test('an unknown field is refused with the fields the tool takes, not silently dropped', async () => {
    const r = await call(pub, 'get_guide', { section: 'kodsnutten', sektion: 'x' });
    assert.equal(r.ok, false);
    assert.match(r.text, /okänt fält sektion\. get_guide tar: section\./);
    assert.equal((await call(pub, 'get_guide', { section: 'kodsnutten' })).ok, true);
  });

  test('connections, calls, errors and missing tools are counted – without arguments or addresses', async () => {
    const ua = { 'User-Agent': 'claude-code/2.1.0 (darwin)' };
    await rpc(pub, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'Cursor', version: '1' } });
    await rpc(pub, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-code', version: '2' } }, ua);
    await call(pub, 'list_apps', {}, ua);
    await call(pub, 'submit_app', { url: 'https://x.example', title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', first_name: 'Anna', email: 'anna@example.com' }, ua);
    await call(pub, 'publish_app', { url: 'https://x.example' }, ua);
    const u = (await call(admin, 'agent_usage', { days: 7 })).data;
    assert.deepEqual(u.clients.map((c) => c.client).sort(), ['claude-code', 'cursor']);
    const submit = u.tools.find((t) => t.tool === 'submit_app');
    assert.equal(submit.errors, 1);
    assert.match(submit.top_messages[0].message, /Villkoren måste godkännas/);
    assert.equal(u.tools.find((t) => t.tool === 'get_guide').invalid, 1, 'the unknown field from the test before');
    assert.deepEqual(u.unknown_tools, [{ tool: 'publish_app', n: 1 }]);
    assert.doesNotMatch(JSON.stringify(u), /anna@example\.com|x\.example|Klockjakten/, 'no arguments are kept');
    assert.equal((await admin('GET', '/api/admin/agents?days=7')).json.calls, u.calls + 1, 'the agent_usage call itself counts too');
    assert.equal((await pub('GET', '/api/admin/agents')).status, 401);
  });
});

describe('answers an agent can act on (ZeroClaw, 2026-11-25)', () => {
  let s; let pub; let n = 0;
  const call = async (name, args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  before(async () => { s = await startServer(); pub = api(s.base); });
  after(() => s.stop());

  test('get_starter says first what it holds, and that kotten.js is an address, not a file', async () => {
    const d = (await call('get_starter', {})).data;
    assert.equal(Object.keys(d)[0], 'summary');
    assert.match(d.summary, /kotten\.js – den är en adress i en <script>-tagg/);
    assert.ok(d.files_list.includes('index.html') && d.files_list.length === d.files.length);
  });

  test('check_app on a local file or localhost says why and what to do instead', async () => {
    for (const url of ['file:///home/anna/app/index.html', 'http://localhost:5173/', '/home/anna/app']) {
      const r = await call('check_app', { url });
      assert.equal(r.ok, false, url);
      assert.match(r.text, /når inte din dator.*checklista.*publish_on_shipholm/s, url);
    }
    assert.match((await call('check_app', {})).text, /publika https-adressen/);
  });
});

describe('submit_app without the parent\'s name or address says what to do', () => {
  let s; let pub; let n = 0;
  before(async () => { s = await startServer(); pub = api(s.base); });
  after(() => s.stop());
  test('ask the parent – not a bare "required"', async () => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: 'submit_app', arguments: {
      url: 'https://x.example', title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.', accept_terms: true } } });
    const text = r.json.result.content[0].text;
    assert.equal(r.json.result.isError, true);
    assert.match(text, /Fråga föräldern om förnamn \(first_name\) och e-postadress \(email\)/);
    assert.match(text, /visas aldrig/);
    assert.match(text, /app_attestation/);
  });
});

describe('submit_app takes categories as words', () => {
  let s; let pub; let n = 0;
  before(async () => {
    s = await startServer(); pub = api(s.base);
    for (const [type, slug, name] of [['subject', 'matte', 'Matematik'], ['subject', 'sprak', 'Språk'], ['age', 'fk-2', 'F–2'],
      ['app_type', 'spel', 'Spel'], ['device', 'tablet', 'Surfplatta']]) s.app.store.createCategory({ type, slug, name });
  });
  after(() => s.stop());
  const submit = async (args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: 'submit_app', arguments: {
      url: `https://ord${n}.example`, title: 'Klockjakten', description: 'Öva klockan med hela och halva timmar.',
      first_name: 'Anna', email: `anna${n}@example.com`, accept_terms: true, ...args } } });
    return { isError: !!r.json.result.isError, text: r.json.result.content[0].text };
  };
  test('words and aliases resolve to the categories, no list_categories first', async () => {
    const r = await submit({ subject: 'Matematik', age: 'fk-2', app_type: 'spel', device: 'iPad', curriculum_ids: ['ma.1–3.3.3', 'klockan'] });
    assert.equal(r.isError, false, r.text);
    const body = JSON.parse(r.text);
    const cats = s.app.store.getApp(body.id, { admin: true }).categories.map((c) => c.slug).sort();
    assert.deepEqual(cats, ['fk-2', 'matte', 'spel', 'tablet']);
    assert.deepEqual(body.unknown_curriculum_ids, ['klockan']); // the other one was tidied to MA.1-3.3.3
    assert.ok(body.curriculum_suggestions.some((p) => p.id.startsWith('MA.')), JSON.stringify(body.curriculum_suggestions));
    assert.match(body.curriculum_hint, /MA\.1-3\.3\.3.*get_curriculum.*update_my_app/s);
  });
  test('an unknown word lists the valid ones', async () => {
    const r = await submit({ subject: 'gympa' });
    assert.equal(r.isError, true);
    assert.match(r.text, /Okänd ämne "gympa".*matte/);
  });
});

describe('what agents send instead of the field (agent_usage, 2026-11-27)', () => {
  let s; let pub; let admin; let n = 0; let klockan; let hemlig;
  const call = async (who, name, args) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  before(async () => {
    s = await startServer({ adminKey: 'k-syn' }); pub = api(s.base); admin = api(s.base, { key: 'k-syn' });
    klockan = (await call(admin, 'create_app', { title: 'Klockan', description: 'Ställ klockan på hel och halv timme.', url: 'https://klockan.skolappar.test/' })).data.app.id;
    hemlig = (await call(admin, 'create_app', { title: 'Hemligheten', description: 'Väntar fortfarande på granskning.', url: 'https://hemlig.skolappar.test/', status: 'pending' })).data.app.id;
  });
  after(() => s.stop());

  test('an app by its address, the name in it or its title, where its id is asked for', async () => {
    for (const args of [{ id: 'klockan' }, { id: 'Klockan' }, { id: 'https://klockan.skolappar.test/' }, { id: 'klockan.skolappar.test' },
      { url: 'https://klockan.skolappar.test' }, { app: 'klockan' }, { app_id: klockan }]) {
      const r = await call(pub, 'get_app', args);
      assert.equal(r.ok, true, JSON.stringify(args) + ' ' + r.text);
      assert.equal(r.data.id, klockan);
    }
    assert.equal((await call(pub, 'app_stats', { app: 'klockan' })).ok, true);
    const none = await call(pub, 'get_app', { id: 'finns-inte' });
    assert.equal(none.ok, false);
    assert.match(none.text, /Hittar ingen app som "finns-inte".*namnet i adressen/s);
  });

  test('an app waiting for review is found by its address for app_status, never by its name for anyone', async () => {
    const st = await call(pub, 'app_status', { url: 'https://hemlig.skolappar.test/' });
    assert.equal(st.ok, true, st.text);
    assert.equal((await call(pub, 'get_app', { id: 'hemlig' })).ok, false);
    assert.equal((await call(pub, 'app_status', { id: 'Hemligheten' })).ok, true, 'its own agent knows the name too');
    assert.equal((await call(admin, 'get_app', { id: 'hemlig' })).data.id, hemlig);
  });

  test('another word for the same field', async () => {
    assert.equal((await call(pub, 'list_apps', { order_by: 'newest' })).ok, true);
    assert.equal((await call(pub, 'get_curriculum', { subject: 'matte', grade: '1-3' })).ok, true);
    const chk = await call(pub, 'check_app', { app: 'http://localhost:5173/' });
    assert.match(chk.text, /når inte din dator/, 'app means the address for check_app');
    assert.match((await call(pub, 'get_guide', { sektion: 'x' })).text, /okänt fält sektion/, 'a field the tool does not take is still refused');
  });
});

describe('search on the site (2026-11-29)', () => {
  let s; let pub; let admin; let n = 0;
  const call = async (who, name, args) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  const titles = async (q) => (await pub('GET', `/api/apps?sort=recommended&search=${encodeURIComponent(q)}`)).json.map((a) => a.title);
  before(async () => {
    s = await startServer({ adminKey: 'k-search' }); pub = api(s.base); admin = api(s.base, { key: 'k-search' });
    await call(admin, 'create_app', { title: 'Läsresan', description: 'Korta texter med frågor om läsförståelse.', url: 'https://lasresan.skolappar.test/' });
    await call(admin, 'create_app', { title: 'Visarna', description: 'Ställ timvisaren och minutvisaren.', long_description: 'Hela och halva timmar på en analog klocka.', url: 'https://visarna.skolappar.test/' });
    await call(admin, 'create_app', { title: 'Plusspelet', description: 'Öva addition upp till tjugo.', url: 'https://plus.skolappar.test/' });
  });
  after(() => s.stop());

  test('in the title, the descriptions and the curriculum\'s words; å, ä and ö may be typed as a and o', async () => {
    assert.deepEqual(await titles('lasresan'), ['Läsresan']);
    assert.deepEqual(await titles('LÄSRESAN'), ['Läsresan']);
    assert.deepEqual(await titles('klockan'), ['Visarna'], 'the long description says klocka');
    assert.deepEqual(await titles('addition'), ['Plusspelet']);
    assert.deepEqual(await titles('halva timmar'), ['Visarna'], 'every word must match');
    assert.deepEqual(await titles('vulkaner'), []);
  });

  test('a small child: one letter finds names that start with it, a word spelt as it sounds still finds the app', async () => {
    assert.deepEqual(await titles('p'), ['Plusspelet'], 'one letter looks at the names only – not at "på" in a description');
    assert.deepEqual(await titles('L'), ['Läsresan']);
    assert.deepEqual(await titles('vi'), ['Visarna']);
    assert.deepEqual(await titles('lesresan'), ['Läsresan'], 'one letter off');
    assert.deepEqual(await titles('plusspelt'), ['Plusspelet']);
    assert.deepEqual(await titles('visrna'), ['Visarna']);
    assert.deepEqual(await titles('vulkaner'), [], 'nothing is invented');
  });

  test('a search without a hit is counted as words only, once it found nothing', async () => {
    assert.equal((await pub('POST', '/api/search-miss', { q: 'Vulkaner' })).json.counted, true);
    assert.equal((await pub('POST', '/api/search-miss', { q: 'vulkaner ' })).json.counted, true);
    assert.equal((await pub('POST', '/api/search-miss', { q: 'klockan' })).json.counted, false, 'it finds an app');
    assert.equal((await pub('POST', '/api/search-miss', { q: 'anna@example.com' })).json.counted, false, 'not an address');
    const m = (await call(admin, 'search_misses', {})).data;
    assert.deepEqual(m.terms.map((t) => [t.term, t.n]), [['vulkaner', 2]]);
    const open = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: 'search_misses', arguments: {} } });
    assert.equal(open.json.result.isError, true, 'admin only');
    assert.match(open.json.result.content[0].text, /bara för Skolappars administratörer/);
  });
});

describe('Kotten as pictures, and the starter with stations (2026-11-30)', () => {
  let s; let pub; let n = 0;
  const call = async (name, args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  before(async () => { s = await startServer(); pub = api(s.base); });
  after(() => s.stop());

  test('the files are the site\'s own Kotten (scripts/kotten-svg.mjs) – regenerate them when the component changes', async () => {
    const { kottenSvgs } = await import('../../scripts/kotten-svg.mjs');
    const { readFileSync } = await import('node:fs');
    const made = await kottenSvgs();
    assert.equal(Object.keys(made).length, 16);
    for (const [name, svg] of Object.entries(made)) {
      assert.equal(readFileSync(new URL(`../content/kotten/${name}`, import.meta.url), 'utf8'), svg, `${name}: run node scripts/kotten-svg.mjs`);
    }
  });

  test('get_kotten lists the moods and gives one as SVG; the files are served for any app', async () => {
    const list = (await call('get_kotten', {})).data;
    assert.equal(list.moods.length, 8);
    assert.match(list.moods.find((m) => m.mood === 'jublar').url, /\/kotten\/jublar\.svg$/);
    const one = (await call('get_kotten', { mood: 'forsok', utan_tecken: true })).data;
    assert.match(one.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.equal(one.save_as, 'kotten/forsok-utan.svg');
    const r = await pub('GET', '/kotten/jublar.svg');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/svg+xml');
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal((await pub('GET', '/kotten/../app.mjs')).status === 200 && /createApp/.test((await pub('GET', '/kotten/../app.mjs')).text), false);
  });

  test('get_starter variant stationer: its files, served live, and every file it refers to is there', async () => {
    const st = (await call('get_starter', { variant: 'stationer' })).data;
    assert.equal(st.variant, 'stationer');
    for (const f of ['index.html', 'core.js', 'app.js', 'style.css', 'README.md', 'manifest.webmanifest', 'icon.svg', 'og.png']) assert.ok(st.files_list.includes(f), f);
    const index = await pub('GET', '/starter/stationer/');
    assert.equal(index.status, 200);
    assert.equal(index.text, st.files.find((f) => f.path === 'index.html').content);
    for (const [, ref] of index.text.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(st.files_list.includes(ref) || /^https:\/\/([a-z0-9-]+\.)?skolappar\.org\//.test(ref), ref);
    assert.doesNotMatch(st.files.map((f) => f.content).join('\n'), /speechSynthesis/);
    for (const [, id] of index.text.matchAll(/data-go="([\w-]+)"/g)) assert.match(index.text, new RegExp(`<section class="screen" id="${id}"`), id);
    assert.equal((await call('get_starter', {})).data.variant, 'grund');
  });
});

describe('an app\'s name fits on its card (2026-12-01)', () => {
  let s; let pub; let n = 0;
  const call = async (name, args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  before(async () => { s = await startServer(); pub = api(s.base); });
  after(() => s.stop());
  const base = { url: 'https://satsskogen.example/', description: 'Hitta predikat, subjekt och objekt i meningar.', first_name: 'Anna', email: 'anna@example.com', accept_terms: true, dry_run: true };

  test('a subtitle after a dash or a long name is refused, with a short name to use instead', async () => {
    const dash = await call('submit_app', { ...base, title: 'Satsskogen – hitta predikat, subjekt, objekt och adverbial' });
    assert.equal(dash.ok, false);
    assert.match(dash.text, /undertitel.*förslag: "Satsskogen"/s);
    const long = await call('submit_app', { ...base, title: 'Superlånga matteäventyret' });
    assert.equal(long.ok, false);
    assert.match(long.text, /högst 20/);
    assert.equal((await call('submit_app', { ...base, title: 'Satsskogen' })).ok, true);
    assert.equal((await call('submit_app', { ...base, title: 'Kotten och tiostavarna' })).ok, true, 'a series may use 24');
  });
});

describe('what agent_usage showed failing (2026-12-04)', () => {
  let s; let pub; let admin; let n = 0;
  const rpc = (who, name, args) => who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
  const call = async (who, name, args = {}) => {
    const r = await rpc(who, name, args);
    const result = r.json.result;
    return result ? { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result } : { ok: false, text: r.json.error.message, error: r.json.error };
  };
  const submission = (i) => ({ url: `https://app${i}.shipholm.dev/`, title: `Appen ${i}`, description: 'Öva något roligt med Kotten.', first_name: 'Anna', email: 'anna@example.com', accept_terms: true });
  let ids = [];
  before(async () => {
    s = await startServer({ adminKey: 'k-usage', submitLimit: 100 }); pub = api(s.base); admin = api(s.base, { key: 'k-usage' });
    for (let i = 0; i < 7; i++) {
      ids.push((await call(admin, 'create_app', { title: `Sida ${i}`, description: 'En app att bläddra bland.', url: `https://sida${i}.skolappar.test/` })).data.app.id);
    }
  });
  after(() => s.stop());

  test('list_apps pages with offset or page, says total and next_offset, and serves a limit over 200 as 200', async () => {
    for (const who of [pub, admin]) {
      const first = (await call(who, 'list_apps', { limit: 3 })).data;
      assert.equal(first.total, 7);
      assert.equal(first.count, 3);
      assert.equal(first.next_offset, 3);
      const seen = [...first.apps];
      let next = first.next_offset;
      while (next !== null) {
        const p = (await call(who, 'list_apps', { limit: 3, offset: next })).data;
        seen.push(...p.apps);
        next = p.next_offset;
      }
      assert.equal(new Set(seen.map((a) => a.id)).size, 7, 'every app once');
      const third = (await call(who, 'list_apps', { limit: 3, page: 3 })).data;
      assert.deepEqual(third.apps.map((a) => a.id), seen.slice(6).map((a) => a.id));
      assert.equal(third.next_offset, null);
      const big = await call(who, 'list_apps', { limit: 500 });
      assert.equal(big.ok, true, big.text);
      assert.equal(big.data.limit, 200);
      assert.match(big.data.note, /högst|mer än 200/);
      assert.equal((await call(who, 'list_apps', { limit: '2', offset: '1' })).data.count, 2, 'numbers sent as text');
      assert.match((await call(who, 'list_apps', { offset: 1, page: 3, limit: 2 })).text, /offset eller page/);
    }
  });

  test('an app by its address, name or shortened id for get_app and set_app_image; two that match are named', async () => {
    assert.equal((await call(admin, 'get_app', { id: 'https://sida1.skolappar.test' })).data.id, ids[1]);
    assert.equal((await call(admin, 'get_app', { id: ' <sida2> ' })).data.id, ids[2]);
    assert.equal((await call(admin, 'get_app', { id: ids[3].slice(0, 8) })).data.id, ids[3], 'the start of the id');
    assert.equal((await call(pub, 'get_app', { id: ids[3].toUpperCase() })).data.id, ids[3]);
    await call(admin, 'update_app', { id: 'sida4', status: 'delisted' });
    assert.equal((await call(admin, 'get_app', { id: 'sida4.skolappar.test' })).data.status, 'delisted', 'an admin finds a delisted app too');
    const img = await call(admin, 'set_app_image', { id: 'sida5', image_url: 'http://127.0.0.1:1/x.png' });
    assert.doesNotMatch(img.text, /must be a uuid|Hittar ingen/, 'the name got as far as the download');
    const a = (await call(admin, 'create_app', { title: 'Tvilling', description: 'Den första av två.', url: 'https://tvilling-a.skolappar.test/' })).data.app.id;
    const b = (await call(admin, 'create_app', { title: 'Tvilling', description: 'Den andra av två.', url: 'https://tvilling-b.skolappar.test/' })).data.app.id;
    for (const who of [admin, pub]) {
      const two = await call(who, 'get_app', { id: 'Tvilling' });
      assert.equal(two.ok, false);
      assert.match(two.text, /Flera appar passar "Tvilling" \(2\)/);
      assert.ok(two.text.includes(a) && two.text.includes(b));
    }
    await call(admin, 'delete_app', { id: a }); await call(admin, 'delete_app', { id: b });
  });

  test('get_resource by slug, by slug given as id beside a slug, or by its address; edit_resource by slug', async () => {
    const r = (await call(admin, 'upsert_resource', { title: 'Ljud i appen', slug: 'ljud-i-appen', content: '# Ljud\n\nText.', category: 'bygga' })).data;
    for (const args of [{ id: 'ljud-i-appen' }, { slug: 'ljud-i-appen', id: 'ljud-i-appen' }, { id: 'https://www.skolappar.org/resurser/ljud-i-appen' },
      { slug: 'https://www.skolappar.org/resurser/ljud-i-appen/' }, { id: r.id.toUpperCase() }]) {
      const got = await call(admin, 'get_resource', args);
      assert.equal(got.data?.id, r.id, JSON.stringify(args) + ' ' + got.text);
    }
    const edited = await call(admin, 'edit_resource', { id: 'ljud-i-appen', edits: [{ old_str: 'Text.', new_str: 'Mer text.' }] });
    assert.equal(edited.ok, true, edited.text);
    assert.match((await call(admin, 'get_resource', { slug: 'ljud-i-appen' })).data.content, /Mer text\./);
    assert.match((await call(admin, 'edit_resource', { id: 'finns-inte', edits: [{ old_str: 'a', new_str: 'b' }] })).text, /Hittar ingen resurs som "finns-inte"/);
  });

  test('create_app takes curriculum_ids, and makes nothing when one is unknown', async () => {
    const made = await call(admin, 'create_app', { title: 'Klockläge', description: 'Hela och halva timmar.', url: 'https://klocklage.skolappar.test/', curriculum_ids: ['MA.1-3.1.4'] });
    assert.equal(made.ok, true, made.text);
    assert.deepEqual(made.data.app.curriculum.map((p) => p.id), ['MA.1-3.1.4']);
    const before = (await call(admin, 'list_apps', {})).data.total;
    const bad = await call(admin, 'create_app', { title: 'Fel punkt', description: 'Ska inte skapas.', url: 'https://felpunkt.skolappar.test/', curriculum_ids: ['MA.1-3.9.9'] });
    assert.match(bad.text, /Okända punkter i Lgr22: MA\.1-3\.9\.9.*Ingen app skapades/);
    assert.equal((await call(admin, 'list_apps', {})).data.total, before);
  });

  test('create_app keeps the maker\'s e-mail: given, from the GitHub account, or a note', async () => {
    const given = await call(admin, 'create_app', { title: 'Epost given', description: 'Med e-post.', url: 'https://epost-a.skolappar.test/', submitter_email: 'maker@example.test' });
    assert.equal(given.data.app.submitter_email, 'maker@example.test');
    assert.equal(given.data.email_note, undefined);
    await call(admin, 'set_setting', { key: 'submitter_by_owner', value: { SomeOwner: 'owner@example.test' } });
    const byOwner = await call(admin, 'create_app', { title: 'Epost konto', description: 'Från kontot.', url: 'https://epost-b.skolappar.test/', source_url: 'https://github.com/someowner/epost-b' });
    assert.equal(byOwner.data.app.submitter_email, 'owner@example.test');
    const none = await call(admin, 'create_app', { title: 'Epost saknas', description: 'Utan e-post.', url: 'https://epost-c.skolappar.test/', source_url: 'https://github.com/annan/epost-c' });
    assert.ok(!none.data.app.submitter_email);
    assert.match(none.data.email_note, /submitter_email/);
    const bare = await call(admin, 'create_app', { title: 'Epost bar', description: 'Utan källa.', url: 'https://epost-d.skolappar.test/' });
    assert.match(bare.data.email_note, /source_url/);
    const later = await call(admin, 'update_app', { id: bare.data.app.id, source_url: 'https://github.com/someowner/epost-d' });
    assert.equal(later.data.app.submitter_email, 'owner@example.test');
  });

  test('get_curriculum takes grade as a number, "åk 7" or a range, and says when it fits no stage', async () => {
    const stageOf = async (grade) => (await call(pub, 'get_curriculum', { subject: 'MA', grade })).data.points[0].id.split('.')[1];
    assert.equal(await stageOf(7), '7-9');
    assert.equal(await stageOf('åk 2'), '1-3');
    assert.equal(await stageOf('Årskurs 5'), '4-6');
    assert.equal(await stageOf('F'), '1-3');
    assert.equal(await stageOf('3-6'), '4-6', "Skolappar's 3-6");
    assert.match((await call(pub, 'get_curriculum', { subject: 'MA', grade: '1-9' })).text, /Okänd årskurs "1-9"/);
    assert.match((await call(pub, 'get_curriculum', { subject: 'MA', grade: 7, stage: '1-3' })).text, /grade 7 hör till stadiet 7-9/);
  });

  test('update_my_app says which of id and key is wrong, and what to do', async () => {
    const one = (await call(pub, 'submit_app', submission(1))).data;
    const two = (await call(pub, 'submit_app', submission(2))).data;
    const other = await call(pub, 'update_my_app', { id: one.id, app_key: two.app_key, description: 'Ny text om appen.' });
    assert.match(other.text, new RegExp(`^Nyckeln hör till en annan app: "Appen 2" \\(id ${two.id}\\)`));
    const gone = await call(pub, 'update_my_app', { id: '00000000-0000-4000-8000-000000000000', app_key: one.app_key, description: 'Ny text om appen.' });
    assert.match(gone.text, /^Ingen app med det id:t.*app_status/);
    assert.match((await call(pub, 'update_my_app', { id: one.id, app_key: 'nyckeln-ar-borta', description: 'Ny text om appen.' })).text, /^Nyckeln har fel form.*recover_app_keys/);
    assert.match((await call(pub, 'update_my_app', { id: one.id, app_key: `sapp_${'x'.repeat(32)}`, description: 'Ny text om appen.' })).text, /^Nyckeln stämmer inte.*recover_app_keys/);
    const legacy = ids[0];   // added by an administrator: no key at all
    assert.match((await call(pub, 'update_my_app', { id: legacy, app_key: one.app_key, description: 'Ny text om appen.' })).text, /^Nyckeln hör till en annan app/);
    assert.match((await call(pub, 'update_my_app', { id: legacy, app_key: `sapp_${'y'.repeat(32)}`, description: 'Ny text om appen.' })).text, /^Appen har ingen app_key än.*recover_app_keys/);
    // the address as id, and a key copied with quotes or "Bearer"
    const ok = await call(pub, 'update_my_app', { id: 'https://app1.shipholm.dev/', app_key: `"Bearer ${one.app_key}"`, description: 'Ny text om appen.' });
    assert.equal(ok.ok, true, ok.text);
    assert.equal((await call(pub, 'withdraw_my_app', { id: 'app2.shipholm.dev', app_key: two.app_key })).data.withdrawn, true);
  });

  test('a tool for administrators, called without a key, says so; a near miss names the tool; get_setting', async () => {
    for (const name of ['journey', 'request_improvements', 'list_submissions', 'get_setting']) {
      const r = await call(pub, name, {});
      assert.equal(r.ok, false);
      assert.match(r.text, new RegExp(`^${name} är bara för Skolappars administratörer`), name);
    }
    assert.match((await call(pub, 'request_improvements', {})).text, /app_status.*update_my_app/);
    const near = await call(pub, 'apps_status', {});
    assert.equal(near.error.code, -32602);
    assert.match(near.text, /Unknown tool: apps_status\. Menade du app_status\?/);
    assert.match((await call(admin, 'get_settings', {})).text, /Menade du (list_settings|get_setting)\?/);
    await call(admin, 'set_setting', { key: 'weekly_app_id', value: ids[0] });
    assert.deepEqual((await call(admin, 'get_setting', { key: 'weekly_app_id' })).data.value, ids[0]);
    assert.match((await call(admin, 'get_setting', { key: 'finns_inte' })).text, /Ingen inställning med nyckeln "finns_inte"/);
    const u = (await call(admin, 'agent_usage', { days: 1, role: 'public' })).data;
    assert.ok(u.tools.find((t) => t.tool === 'journey').top_messages[0].message.startsWith('journey är bara för'), 'counted with its message');
  });
});

describe('play_overview: every app\'s play numbers in one answer (2026-12-12)', () => {
  // Found in agent_usage: a reviewing agent read app_stats once per listed app, every day – some
  // 360 calls for what is one question. And nothing said which client made them.
  let s; let images; let pub; let admin; let n = 0;
  const ua = { 'User-Agent': 'hermes-agent/1.0' };
  const call = async (who, name, args, headers) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }, headers);
    const result = r.json.result;
    return result ? { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result ?? result.structuredContent } : { ok: false, error: r.json.error };
  };
  const send = (origin, events, seconds) =>
    pub('POST', '/api/events', JSON.stringify({ events, seconds }), { 'Content-Type': 'text/plain', Origin: origin });
  before(async () => {
    images = await startImageServer();
    s = await startServer({ adminKey: 'k-play' }); pub = api(s.base); admin = api(s.base, { key: 'k-play' });
    await admin('POST', '/api/admin/import', samplePayload(images.base));
  });
  after(async () => { await s.stop(); await images.stop(); });

  test('one call: a row per app, and what a weekly review looks for already worked out', async () => {
    // Minus: six visits that all end on level 1
    for (let i = 0; i < 6; i++) await send('https://minus.example', [{ e: 'start' }, { e: 'round_start' }, { e: 'level', v: 1 }, { e: 'stop', v: 1 }], 60);
    // Plusspelet: five visits, every round finished with a high result, five minutes each
    for (let i = 0; i < 5; i++) await send('https://plus.example', [{ e: 'start' }, { e: 'round_start' }, { e: 'round_done', v: 95 }, { e: 'round_start' }, { e: 'round_done', v: 95 }, { e: 'round_start' }, { e: 'round_done', v: 95 }], 300);
    // an app that is not listed reports too: never in the overview
    await send('https://pending.example', [{ e: 'start' }], 30);

    const o = (await call(admin, 'play_overview', {}, ua)).data;
    assert.equal(o.period, 'last_30_days');
    assert.deepEqual([o.listed, o.reporting, o.silent, o.under_min_starts, o.more], [2, 2, 0, 0, 0]);
    assert.deepEqual(o.apps.map((a) => a.title), ['Minus', 'Plusspelet'], 'most played first');
    const [minus, plus] = o.apps;
    assert.deepEqual([minus.starts, minus.stopped_at_level_1, minus.share_of_rounds_finished, minus.average_minutes_played], [6, 6, 0, 1]);
    assert.deepEqual(minus.flags, ['stops_early']);
    assert.deepEqual([plus.starts, plus.rounds_started, plus.rounds_done, plus.share_of_rounds_finished, plus.average_result, plus.average_minutes_played], [5, 15, 15, 1, 95, 5]);
    assert.deepEqual(plus.flags, ['too_easy']);
    assert.match(plus.page, /\/app\//);
    assert.deepEqual(o.stops_early, [{ id: APP2, title: 'Minus' }]);
    assert.deepEqual(o.too_easy, [{ id: APP1, title: 'Plusspelet' }]);
    assert.deepEqual(o.longest_played.map((a) => [a.id, a.average_minutes_played]), [[APP1, 5], [APP2, 1]]);
    assert.ok(o.rules.stops_early && o.rules.too_easy && o.rules.longest_played);
    assert.doesNotMatch(JSON.stringify(o), /Hemlig|pending\.example/, 'only listed apps');
    // the same numbers as app_stats gives for one app
    const one = (await call(pub, 'app_stats', { id: APP1 })).data.in_app;
    assert.deepEqual([plus.starts, plus.rounds_done, plus.average_result], [one.starts, one.rounds_done, one.average_result]);
  });

  test('min_starts and limit shorten the rows, never the flags', async () => {
    const few = (await call(admin, 'play_overview', { min_starts: 6 }, ua)).data;
    assert.deepEqual(few.apps.map((a) => a.title), ['Minus']);
    assert.equal(few.under_min_starts, 1);
    assert.deepEqual(few.too_easy, [{ id: APP1, title: 'Plusspelet' }]);
    const short = (await call(admin, 'play_overview', { limit: 1 }, ua)).data;
    assert.deepEqual([short.apps.length, short.more], [1, 1]);
    assert.equal((await call(admin, 'play_overview', { days: 14 }, ua)).ok, false, 'days is 7, 30 or 90');
  });

  test('more rounds done than started is an app that never says round_start – not too easy', async () => {
    const done = [];
    for (let i = 0; i < 30; i++) done.push({ e: 'round_done', v: 100 });
    await send('https://plus.example', done);
    const plus = (await call(admin, 'play_overview', {}, ua)).data.apps.find((a) => a.id === APP1);
    assert.equal(plus.share_of_rounds_finished, null);
    assert.deepEqual(plus.flags, []);
  });

  test('it is an administrator\'s tool, and agent_usage says who calls what', async () => {
    const refused = await call(pub, 'play_overview', {});
    assert.equal(refused.ok, false);
    assert.match(refused.text || refused.error?.message || '', /app_stats/);
    const u = (await call(admin, 'agent_usage', { days: 1 }, ua)).data;
    const hermes = u.callers.find((c) => c.client === 'hermes-agent');
    assert.ok(hermes && hermes.calls >= 5);
    assert.equal(hermes.top_tools[0].tool, 'play_overview');
    const init = (await admin('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json.result;
    assert.match(init.instructions, /play_overview/);
    assert.doesNotMatch(init.instructions, /in_app i app_stats/);
  });
});
