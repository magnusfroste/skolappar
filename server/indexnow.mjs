// IndexNow: tells Bing (and Yandex, Seznam, Naver – they share what they get) which addresses are new
// or changed, so a listed app is found in hours instead of weeks. Google does not take part; it reads
// the sitemap. Off until the setting indexnow is true. The key is the setting indexnow_key (made at
// the first run) and is served at /<key>.txt, which is how the search engines know the ping is ours.
// Each run sends what changed since the last (apps and resources); the first sends the apps, the
// pages and "Vad ska man kunna?". The answer of the last run is the setting indexnow_last.
import { randomBytes } from 'node:crypto';
import { sitemapPaths } from './seo.mjs';
import { resourcePath } from './prerender.mjs';

export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10_000; // per request, IndexNow's limit

export const indexNowOn = (store) => store.getSetting('indexnow') === true;

/** The key, made and kept the first time it is asked for. */
export function indexNowKey(store) {
  const have = store.getSetting('indexnow_key');
  if (typeof have === 'string' && /^[0-9a-f]{32}$/.test(have)) return have;
  const key = randomBytes(16).toString('hex');
  store.setSetting('indexnow_key', key);
  return key;
}

export function createIndexNow({ store, siteUrl, laroplan = null, fetchImpl = globalThis.fetch, log = console, now = () => new Date() }) {
  /** Absolute addresses for paths; only those of this site. */
  const absolute = (paths) => [...new Set(paths.map((p) => (/^https?:\/\//.test(p) ? p : siteUrl + (p.startsWith('/') ? p : `/${p}`))))]
    .filter((u) => u.startsWith(`${siteUrl}/`) || u === siteUrl);

  /** Sends the addresses (paths or absolute ones of this site); returns what was sent and the answer. */
  async function submit(paths) {
    const urls = absolute(paths).slice(0, MAX_URLS);
    if (!urls.length) return { sent: 0, status: null };
    const key = indexNowKey(store);
    const res = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(siteUrl).host, key, keyLocation: `${siteUrl}/${key}.txt`, urlList: urls }),
      signal: AbortSignal.timeout(30_000),
    });
    // 200 and 202 are both "received"; 403 = the key file was not found, 422 = an address is not ours
    if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow answered HTTP ${res.status}`);
    return { sent: urls.length, status: res.status };
  }

  /** What changed since `since` (an ISO time), or everything worth sending when there is no since. */
  function changed(since) {
    const apps = sitemapPaths('apps', store);
    if (!since) return [...sitemapPaths('pages', store), ...apps, ...(sitemapPaths('laroplan', store, laroplan) || [])].map((p) => p.path);
    const fresh = (iso) => typeof iso === 'string' && iso > since;
    const newApps = store.listPublicApps({ sort: 'newest' }).filter((a) => fresh(a.updated_at) || fresh(a.created_at)).map((a) => `/app/${a.slug || a.id}`);
    const newResources = store.listResources({ withContent: false }).filter((r) => fresh(r.updated_at)).map(resourcePath);
    // a new app changes the lists it is on
    return newApps.length ? ['/', '/apps', ...newApps, ...newResources] : newResources;
  }

  async function run() {
    const at = now().toISOString();
    const last = store.getSetting('indexnow_last');
    const since = last?.ok ? last.at : last?.since ?? null;
    let result;
    try {
      const paths = changed(since);
      result = { at, ok: true, since, ...(await submit(paths)) };
    } catch (err) {
      result = { at, ok: false, since, error: String(err?.message || err) };
      log.warn?.(`indexnow failed: ${result.error}`);
    }
    store.setSetting('indexnow_last', result);
    return result;
  }

  /** At most once an hour, and only when turned on. */
  async function maybeRun() {
    if (!indexNowOn(store)) return null;
    const last = store.getSetting('indexnow_last');
    if (last?.at && now() - new Date(last.at) < 55 * 60_000) return null;
    return run();
  }

  return { run, maybeRun, submit, last: () => store.getSetting('indexnow_last') };
}
