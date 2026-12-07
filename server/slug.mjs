// An app's readable address: /app/<slug> (2026-12-08, for search engines and for sharing).
// The slug is the app's own name on its address when it has one (kottenstubben.skolappar.org,
// <name>.shipholm.dev), otherwise its title without the subtitle. It is set once and never changes
// with the title, so a shared link keeps working; /app/<id> answers with a redirect to it.

const HOST_LABEL = /^https?:\/\/([a-z0-9][a-z0-9-]{1,60})\.(?:skolappar\.(?:org|com)|shipholm\.dev)\/?/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESERVED = new Set(['www', 'api', 'admin', 'new', 'ny']);

/** Letters a–z, digits and dashes; å/ä → a, ö → o, é → e … */
export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[åä]/g, 'a').replace(/ö/g, 'o')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/** The slug an app would like: its address's own name, or its title before " – ". */
export function wantedSlug({ title, url }) {
  for (const u of [url].flat()) {
    const label = HOST_LABEL.exec(u || '')?.[1]?.toLowerCase();
    if (label && !RESERVED.has(label)) return label;
  }
  const name = String(title || '').split(/\s[–—-]\s/)[0];
  return slugify(name) || 'app';
}

/** The wanted slug, or with -2, -3 … when another app has it (`taken(slug)` says). */
export function freeSlug(wanted, taken) {
  const base = UUID.test(wanted) || RESERVED.has(wanted) ? `app-${wanted}`.slice(0, 60) : wanted;
  if (!taken(base)) return base;
  for (let i = 2; ; i++) {
    const s = `${base.slice(0, 56)}-${i}`;
    if (!taken(s)) return s;
  }
}

export const isUuidLike = (s) => UUID.test(String(s || ''));
