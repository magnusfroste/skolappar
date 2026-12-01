// Needs work: a reviewer (an admin, or the owner's own Hermes) sends an app back with what to
// improve; the creator's agent reads it in /mcp, fixes the app and sends it back to review.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, api } from './helpers.mjs';

function fakeMail() {
  const sent = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    sent.push(JSON.parse(raw));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"id":"m1"}');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}/emails`, sent, stop: () => new Promise((d) => server.close(d)) })));
}

/** Every listed address answers with a small, good page. */
function fakeWeb(urls) {
  const body = Buffer.from('<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Kulor</title></head><body><h1>Kulor</h1></body></html>');
  return async (url) => {
    if (!urls.includes(String(url))) throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
    return { ok: true, status: 200, url: String(url), headers: { get: (n) => (n.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) }, body: (async function* () { yield body; })() };
  };
}
describe('needs work: the reviewer asks for improvements the agent can make (2026-12-01)', () => {
  let s; let pub; let admin; let n = 0;
  const call = async (who, name, args = {}) => {
    const r = await who('POST', '/mcp', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.json.result;
    return { ok: !result.isError, text: result.content[0].text, data: result.structuredContent?.result };
  };
  let mail;
  before(async () => {
    mail = await fakeMail();
    s = await startServer({ adminKey: 'k-nw', submitLimit: 20, fetchOutside: fakeWeb(['https://kulor.example/', 'https://stavning.example/', 'https://bild.example/']),
      env: { MAIL_PROVIDER: 'resend', MAIL_API_URL: mail.url, MAIL_API_KEY: 'k', MAIL_FROM: 'Skolappar <hej@skolappar.test>' } });
    pub = api(s.base); admin = api(s.base, { key: 'k-nw' });
  });
  after(async () => { await s.stop(); await mail.stop(); });

  test('sent back with a reason, seen by the agent, improved and back in the queue', async () => {
    const sub = await call(pub, 'submit_app', { url: 'https://kulor.example/', title: 'Kulspelet', description: 'Räkna kulor med Kotten, för de yngsta.', first_name: 'Ada', email: 'ada@example.com', accept_terms: true });
    assert.equal(sub.ok, true, sub.text);
    const { id, app_key: key } = sub.data;

    assert.equal((await call(admin, 'request_improvements', { id, reason: 'kort' })).ok, false, 'a reason that says something');
    await call(admin, 'update_app', { id, submitter_email: 'ada@example.com' });   // set by an admin: confirmed
    const mailsBefore = mail.sent.length;
    const asked = await call(admin, 'request_improvements', { id, reason: 'Rubriken ligger i Kottens hörn. Nivå 1 är för svår.' });
    assert.equal(asked.ok, true, asked.text);
    assert.equal(asked.data.status, 'needs_work');
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(mail.sent.length, mailsBefore + 1, 'the creator gets one mail');
    assert.match(mail.sent.at(-1).subject, /Kulspelet behöver bli lite bättre/);
    assert.match(mail.sent.at(-1).text, /Rubriken ligger i Kottens hörn[\s\S]*update_my_app/);
    assert.ok((await call(admin, 'list_mailings')).data.log.some((l) => l.kind === 'forbattras' && l.result === 'sent'));

    // the agent sees it: app_status, my_apps, check_app, and submit_app does not make a copy
    const st = (await call(pub, 'app_status', { id })).data;
    assert.deepEqual([st.status, st.published, st.reason], ['needs_work', false, 'Rubriken ligger i Kottens hörn. Nivå 1 är för svår.']);
    assert.match(st.status_text, /förbättras/);
    assert.match(st.next, /update_my_app/);
    const mine = (await call(pub, 'my_apps', { ids: [id, 'https://finns-inte.example/'] })).data;
    assert.equal(mine.needs_work, 1);
    assert.equal(mine.groups[0].status, 'needs_work');
    assert.equal(mine.groups[0].apps[0].id, id);
    assert.deepEqual(mine.unknown, ['https://finns-inte.example/']);
    const checked = await call(pub, 'check_app', { url: 'https://kulor.example/' });
    assert.equal(checked.ok, true, checked.text);
    assert.equal(checked.data.needs_work.id, id);
    const again = await call(pub, 'submit_app', { url: 'https://kulor.example/', title: 'Kulspelet', description: 'Räkna kulor med Kotten, för de yngsta.', first_name: 'Ada', email: 'ada@example.com', accept_terms: true });
    assert.equal(again.ok, false);
    assert.match(again.text, /behöver förbättras.*update_my_app/s);

    // not public, and not among the waiting until it is improved
    assert.equal((await call(pub, 'get_app', { id })).ok, false);
    assert.ok(!(await call(admin, 'list_submissions')).data.some((a) => a.id === id));

    // the app itself was fixed at its address: update_my_app without fields sends it back
    const back = await call(pub, 'update_my_app', { id, app_key: key });
    assert.equal(back.ok, true, back.text);
    assert.equal(back.data.status, 'pending');
    assert.match(back.data.reason, /^Förbättrad efter granskningen: Rubriken/);
    assert.ok((await call(admin, 'list_submissions')).data.some((a) => a.id === id));

    // approved: the reason goes
    assert.equal((await call(admin, 'update_app', { id, status: 'approved' })).ok, true);
    assert.equal((await call(pub, 'app_status', { id })).data.reason, null);
  });

  test('sent back with a new card image: the reviewer still sees what they asked for', async () => {
    const sub = await call(pub, 'submit_app', { url: 'https://bild.example/', title: 'Bildspelet', description: 'Räkna kulor med Kotten, för de yngsta.', first_name: 'Ada', email: 'ada@example.com', accept_terms: true });
    assert.equal(sub.ok, true, sub.text);
    const { id, app_key: key } = sub.data;
    await call(admin, 'request_improvements', { id, reason: 'Kortbilden saknas.' });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#fc0"/></svg>';
    const img = await call(pub, 'set_my_app_image', { id, app_key: key, svg });
    assert.equal(img.ok, true, img.text);
    assert.equal(img.data.status, 'pending');
    assert.equal(img.data.reason, 'Förbättrad efter granskningen: Kortbilden saknas.');
    // and update_my_app afterwards keeps it
    await call(pub, 'update_my_app', { id, app_key: key, description: 'Räkna kulor med Kotten, för de allra yngsta.' });
    assert.equal((await call(pub, 'app_status', { id })).data.reason, 'Förbättrad efter granskningen: Kortbilden saknas.');
  });

  test('an app in the catalogue that is sent back leaves it', async () => {
    const sub = await call(pub, 'submit_app', { url: 'https://stavning.example/', title: 'Stavaren', description: 'Stava ord med Kotten, för de yngsta.', first_name: 'Ada', email: 'ada@example.com', accept_terms: true });
    const { id } = sub.data;
    await call(admin, 'update_app', { id, status: 'approved' });
    assert.equal((await call(pub, 'get_app', { id })).ok, true);
    await call(admin, 'request_improvements', { id, reason: 'Ljudet går inte att stänga av.' });
    assert.equal((await call(pub, 'get_app', { id })).ok, false);
    assert.ok(!(await pub('GET', '/api/apps')).json.some((a) => a.id === id));
  });
});
