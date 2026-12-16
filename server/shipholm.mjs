// The address <name>.skolappar.org for an app that runs on Shipholm: given when the app is
// listed, taken back when it leaves the catalogue. Shipholm's tools grant_subdomain and
// revoke_subdomain do it, called with an API key of the account that serves skolappar.org
// (SHIPHOLM_API_KEY). Without the key nothing happens and apps keep the address they came with.

const PROTOCOL_VERSION = '2025-06-18';

/** The last JSON message of an answer that is plain JSON or a server-sent event stream. */
function parse(raw) {
  const events = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
  const text = events.length ? events[events.length - 1] : raw.trim();
  return text ? JSON.parse(text) : null;
}

/**
 * A tool's answer as an object: its structured content when the server sends one, otherwise the JSON
 * of its text – Shipholm's API answers with text only since early December 2026, and an empty object
 * here read every attestation as not valid.
 */
function answer(result, text) {
  const structured = result.structuredContent?.result ?? result.structuredContent;
  if (structured !== undefined) return structured;
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { text }; }
}

export function createShipholm(env = process.env, { fetchImpl = globalThis.fetch, log = console } = {}) {
  const apiKey = env.SHIPHOLM_API_KEY || '';
  const apiUrl = env.SHIPHOLM_API_URL || 'https://api.shipholm.com/mcp';
  const platformDomain = (env.SHIPHOLM_APP_DOMAIN || 'shipholm.dev').toLowerCase();
  const ownDomain = (env.ADDRESS_DOMAIN || 'skolappar.org').toLowerCase();

  async function post(body, extra = {}) {
    const res = await fetchImpl(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${apiKey}`, 'X-Shipholm-Client': 'skolappar', ...extra },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Shipholm answered HTTP ${res.status}`);
    return { session: res.headers.get('mcp-session-id'), message: parse(await res.text()) };
  }

  /** Call one tool; the answer's object, or an Error with Shipholm's own words. */
  async function call(tool, args) {
    const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'skolappar', version: '1.0.0' } } });
    const sid = init.session ? { 'Mcp-Session-Id': init.session } : {};
    try {
      await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, sid);
      const { message } = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } }, sid);
      if (!message) throw new Error('Shipholm sent an empty answer');
      if (message.error) throw new Error(message.error.message || 'Shipholm refused');
      const result = message.result || {};
      const text = (result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
      if (result.isError) throw new Error(text || 'Shipholm refused');
      return answer(result, text);
    } finally {
      // the API keeps a session in memory until it is told it is over
      if (init.session) fetchImpl(apiUrl, { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey}`, ...sid } }).catch(() => {});
    }
  }

  /** One tool call the way the simplest agent makes it: a single POST, no initialize, no session. */
  async function callDirect(tool, args) {
    const { message } = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
    if (!message) throw new Error('Shipholm sent an empty answer');
    if (message.error) throw new Error(message.error.message || 'Shipholm refused');
    const result = message.result || {};
    const text = (result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    if (result.isError) throw new Error(text || 'Shipholm refused');
    return answer(result, text);
  }

  return {
    configured: Boolean(apiKey),
    call,
    callDirect,
    ownDomain,
    /** 'klockan' for https://klockan.shipholm.dev/…; null for an app that does not run on Shipholm. */
    labelOf(url) {
      try {
        const host = new URL(url).hostname.toLowerCase();
        const suffix = `.${platformDomain}`;
        const label = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
        return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label) ? label : null;
      } catch { return null; }
    },
    hostOf: (label) => `${label}.${platformDomain}`,
    async grant(label) {
      const out = await call('grant_subdomain', { domain: `${label}.${ownDomain}`, host: `${label}.${platformDomain}` });
      log.info?.(`shipholm: ${label}.${ownDomain} given`);
      return out;
    },
    /** Shipholm's word on an attestation from app_attestation: {valid, app, email, urls}. */
    async verifyAttestation(attestation) {
      return call('verify_attestation', { attestation });
    },
    /** The organisation the catalogue keeps listed apps' code in (SOURCE_HOME_ORG); '' = it keeps none. */
    sourceOrg: (env.SOURCE_HOME_ORG || '').trim(),
    /** Take the code of the app at <label>.shipholm.dev into `repository` (its owner offered it). {url, …} */
    async adoptSource(label, repository, readme) {
      const out = await call('adopt_source', { host: `${label}.${platformDomain}`, repository, files: { 'README.md': readme } });
      log.info?.(`shipholm: the code of ${label} kept in ${repository}`);
      return out;
    },
    /** The app leaves: its repository is archived (never deleted). */
    async releaseSource(label) {
      const out = await call('release_source', { host: `${label}.${platformDomain}` });
      log.info?.(`shipholm: the code of ${label} let go`);
      return out;
    },
    /** domain: the one the address was given under (an app listed before a move keeps its old one). */
    async revoke(label, domain = ownDomain) {
      const out = await call('revoke_subdomain', { domain: `${label}.${domain}` });
      log.info?.(`shipholm: ${label}.${domain} taken back`);
      return out;
    },
  };
}
