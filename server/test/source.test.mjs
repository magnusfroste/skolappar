import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, api } from './helpers.mjs';
import { isSourceUrl } from '../validate.mjs';

// An app may carry a link to its source code (source_url): optional, https only, at most 500 characters.
describe('a link to the app\'s source code', () => {
  let s; let pub; let admin; let n = 0;
  const call = async (name, args) => {
    const r = await pub('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  const repo = 'https://github.com/exempel/klockjakten';
  before(async () => { s = await startServer({ adminKey: 'k-source' }); pub = api(s.base); admin = api(s.base, { key: 'k-source' }); });
  after(() => s.stop());

  test('the check: https on any host, nothing else', () => {
    for (const ok of [repo, 'https://gitlab.com/a/b', 'https://codeberg.org/a/b', 'https://git.exempel.se/a/b']) assert.equal(isSourceUrl(ok), true, ok);
    for (const bad of ['http://github.com/a/b', 'github.com/a/b', 'ftp://exempel.se/x', 'inte en länk', '', `https://github.com/${'a'.repeat(500)}`]) {
      assert.equal(isSourceUrl(bad), false, bad);
    }
  });

  test('stored, returned by the public API and shown on the app\'s page', async () => {
    const created = await admin('POST', '/api/admin/apps', { title: 'Klockjakten', description: 'Öva klockan.', url: 'https://klocka.example/', source_url: repo });
    assert.equal(created.status, 201, created.text);
    const id = created.json.app.id;
    assert.equal(created.json.app.source_url, repo);
    assert.equal((await pub('GET', `/api/apps/${id}`)).json.source_url, repo);
    assert.equal((await pub('GET', '/api/apps')).json.find((a) => a.id === id).source_url, repo);
    const page = await pub('GET', `/app/${id}`);
    assert.match(page.text, /Öppen källkod: <a href="https:\/\/github\.com\/exempel\/klockjakten" rel="noopener" target="_blank">Se källkoden<\/a>/);
    const viaTool = await call('get_app', { id });
    assert.equal(viaTool.ok, true, viaTool.text);
    assert.equal(JSON.parse(viaTool.text).source_url, repo);

    // null removes it; an app without one shows no line
    const cleared = await admin('PATCH', `/api/admin/apps/${id}`, { source_url: null });
    assert.equal(cleared.status, 200, cleared.text);
    assert.equal(cleared.json.app.source_url, null);
    assert.doesNotMatch((await pub('GET', `/app/${id}`)).text, /Se källkoden/);
  });

  test('http:// and what is not a link are refused, by the API and the tools', async () => {
    for (const bad of ['http://github.com/exempel/klockjakten', 'github.com/exempel/klockjakten', 'inte en länk']) {
      const r = await admin('POST', '/api/admin/apps', { title: 'Fel', description: 'Fel länk.', url: 'https://fel.example/', source_url: bad });
      assert.equal(r.status, 400, bad);
      assert.match(r.json.error, /source_url: must be an https URL/);
      const form = await pub('POST', '/api/submissions', { url: 'https://tips.example/', email: 'tips@example.com', accept_terms: true, source_url: bad });
      assert.equal(form.status, 400, bad);
      const tool = await call('submit_app', { url: 'https://ny.example', title: 'Nyapp', description: 'Öva något bra varje dag.', first_name: 'Anna', email: 'anna@example.com', accept_terms: true, source_url: bad });
      assert.equal(tool.ok, false, bad);
      assert.match(tool.text, /source_url: must be an https URL/);
    }
    const long = await admin('POST', '/api/admin/apps', { title: 'Lång', description: 'För lång länk.', url: 'https://lang.example/', source_url: `https://github.com/${'a'.repeat(500)}` });
    assert.equal(long.status, 400);
  });

  test('submit_app and the form take it; update_my_app changes it, and on a listed app the change is reviewed', async () => {
    const sub = await call('submit_app', { url: 'https://bra.example', title: 'Bråkpizzan', description: 'Öva bråk med pizzabitar.', first_name: 'Anna', email: 'anna@example.com', accept_terms: true, source_url: repo });
    assert.equal(sub.ok, true, sub.text);
    const { id, app_key } = JSON.parse(sub.text);
    assert.equal(s.app.store.getApp(id, { admin: true }).source_url, repo);

    const other = 'https://codeberg.org/exempel/brakpizzan';
    const upd = await call('update_my_app', { id, app_key, source_url: other });
    assert.equal(upd.ok, true, upd.text);
    assert.equal(s.app.store.getApp(id, { admin: true }).source_url, other);

    await admin('PATCH', `/api/admin/apps/${id}`, { status: 'approved' });
    const third = 'https://gitlab.com/exempel/brakpizzan';
    assert.equal((await call('update_my_app', { id, app_key, source_url: third })).ok, true);
    const app = s.app.store.getApp(id, { admin: true });
    assert.equal(app.source_url, other, 'the listed version stays until the change is reviewed');
    assert.equal(app.proposed_change.fields.source_url, third);

    const form = await pub('POST', '/api/submissions', { url: 'https://formular.example/', email: 'form@example.com', accept_terms: true, source_url: repo });
    assert.equal(form.status, 201, form.text);
    const row = s.app.store.listAdminApps({ status: 'pending' }).find((a) => a.url === 'https://formular.example/');
    assert.equal(row.source_url, repo);
  });
});
