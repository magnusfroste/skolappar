# Architecture rules

- The site has no user accounts. Visitors suggest apps (`POST /api/submissions`, stored as `pending` with the
  submitter's email) and post ideas anonymously; both are rate-limited per IP. Upvotes are anonymous: the
  browser keeps a random id in localStorage and the server stores only sha256(id + server secret).
- All data access goes through `server/store.mjs`, so the public API, the admin API and the MCP tools share
  one set of rules. The frontend talks to the server only via `src/lib/api.ts`.
- The server has no runtime npm dependencies (Node built-ins only, `node:sqlite`). Schema changes are new
  entries appended to `MIGRATIONS` in `server/db.mjs` – never edit a released one.
- Admin (`/api/admin/*`, `/admin`, the administration tools of `/mcp`) is protected by the `ADMIN_KEY` secret.
  `/mcp` without a key is the open part (`server/mcp-public.mjs`): it must never return an e-mail address or
  let anything unreviewed into the catalogue – a change to a listed app waits in `proposed_change` for
  `review_change`. An e-mail address is never proof of anything: it only receives links and the weekly letter (which must keep its stop link). Without `ADMIN_KEY` the admin endpoints
  answer 503 and the public site keeps working. Never log the admin key or email addresses.
- The build guide lives in `server/guide.mjs` only; the page `/bygg`, `/guide.md` and `get_guide` render it.
  A tool it names must exist in the open MCP part (a test checks that).
- The starter template and the skills are files under `server/content/`. They name tools and guide sections;
  a test checks that each exists, so rename in both places.
- An address that a visitor or an agent gave us is fetched with `fetchOutside` (`server/safefetch.mjs`), never
  with plain `fetch`: the open MCP part must not be a way into the cluster's network.
- An app's address in the catalogue follows its status: call `store.syncAddress(id)` after a status change and
  `store.releaseAddress(id)` before a delete, or a `<name>.skolappar.org` address is left behind at Shipholm.
- The code of a listed app on Shipholm is kept in the catalogue's organisation when its owner offered it
  (`syncSource` in the store, after `syncAddress`; `releaseSource` before `releaseAddress` takes the address back).
  It never stops an approval, and a refusal other than "not offered" goes in `source_note`, which only admins see
  and `retrySources` (hourly) tries again.
- Opening counts: `POST /api/apps/:id/click` counts only listed apps and logs a timestamped event without
  visitor identity; the admin view and the `app_analytics` MCP tool read the same report.
- The snippet (`server/content/kotten.js`, served at `/kotten.js`) runs inside other people's apps, for children:
  it must never set a cookie, use storage, send an id or anything typed by the child. `POST /api/events` keeps
  only counts and sums per app, day and event (`app_events_daily`); the IP address is a rate-limit key in memory,
  never stored. A new event name goes in `EVENT_NAMES` in the store, the snippet and the guide section `kodsnutten`.
- Class mode (`/klass`, `/k/<code>`, `server/klass.mjs`): a teacher starts a lesson without an account and gets a
  code and a secret key (kept only as a hash; sent as `X-Lesson-Key`, in the page's `#fragment`, never in an address
  the server logs). The snippet may read `klass` from its page's address once, keep it in memory and add it to its
  events: the code is made by a teacher and names a lesson, never a child – it is the only thing the snippet sends
  besides the counts. A lesson keeps only sums per lesson, app and event (`lesson_events`; the last minute's
  activity in memory), never a row per pupil or an address; the average result is shown from 3 finished rounds.
  It takes events for 12 hours and is deleted 24 hours after it ends (`cleanupLessons`, on the hourly round);
  `lessons_daily` keeps only how many were started.
- The recommended order is the same for every visitor; it uses nothing about the visitor. What a child played
  steers "Mer som det här" only inside the tab (`sessionStorage`), never on the server and never across visits.
- Every public page is rendered by the server too (`server/prerender.mjs`): a new route in `src/App.tsx` needs a
  case in `pageFor` (title, description, canonical, text) or it answers 404. Canonical addresses never point
  to another page.
- The curriculum is data with a version (`server/curriculum.mjs`): code never names the curriculum or its last term, and
  text shown as the curriculum's words is the stored text, exact (`isQuote`; a test reads every page). An explanation of
  ours is marked as ours. The curriculum gives content per stage – never write what belongs to one grade, never say
  what grade a child would get. Facts about 2028 live in `server/content/laroplan-2028.json` with source and date;
  the proposals under `docs/laroplan-2028-PROPOSAL-…` are never shown as rules.
- Articles (resources) are Markdown. Agents edit parts of one with `edit_resource` (old_str/new_str or a whole
  section under a heading, all or nothing) after reading it with `get_resource`.
- Reuse a shared app-thumbnail component across card variants so screenshot and fallback behaviour stays consistent.
