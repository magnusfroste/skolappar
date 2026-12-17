// Data access: every read and write of the catalogue goes through here, so the
// public API, the admin API and the MCP tools share one set of rules.
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { transaction, serverSecret } from './db.mjs';
import { createSearch, fold } from './search.mjs';
import { wantedSlug, freeSlug, isUuidLike } from './slug.mjs';
import { lessonCode, newLessonCode, LESSON_HOURS, LESSON_KEEP_HOURS, LESSON_MAX_APPS, LESSON_EVENTS, LESSON_MIN_ROUNDS_FOR_AVERAGE } from './klass.mjs';
import { appKeysMail, confirmSubmissionMail, weeklyDigestMail } from './mailer.mjs';
import { MAILINGS, mailing, render, appsPhrase, TERMS, onShipholm, shipholmOffer } from './mailings.mjs';
import { sourceReadme, homeRepository, inOrganisation, homeAlready, keepsNothing } from './sourcehome.mjs';

export const APP_STATUSES = ['pending', 'approved', 'rejected', 'featured', 'delisted', 'needs_work'];
/** What each status means, in the words an agent passes on to the family (app_status, my_apps). */
export const STATUS_TEXT = {
  pending: 'Väntar på granskning. Inget att göra – vi tittar oftast inom ett dygn.',
  needs_work: 'Behöver förbättras innan den kommer in i katalogen. reason säger vad; rätta det och anropa update_my_app, så granskas appen igen.',
  approved: 'Publicerad i katalogen.',
  featured: 'Publicerad och utvald i katalogen.',
  rejected: 'Inte godkänd. reason säger varför, om granskaren skrev det; update_my_app ställer appen i kö igen.',
  delisted: 'Avlistad: inte längre i katalogen. reason säger varför. Ändras inte här – skicka in den på nytt med submit_app.',
};
/** Statuses whose creator's agent may still change the app and send it back to review. */
export const OPEN_STATUSES = ['pending', 'rejected', 'needs_work'];
export const PUBLIC_STATUSES = ['approved', 'featured'];
export const IDEA_STATUSES = ['open', 'claimed', 'built'];
export const TRACKING_SINCE = '2026-11-18T00:00:00Z';

const now = () => new Date().toISOString();

/** ISO week, e.g. 2026-W48. */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
const nul = (v) => (v === undefined ? null : v);
const bool = (v) => (v ? 1 : 0);
const likeEscape = (s) => `%${String(s).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const placeholders = (n) => Array.from({ length: n }, () => '?').join(',');

function parseJson(text) {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 'sent' | 'not_configured' | 'failed:<reason>' (+ time) -> {status, reason, at} or null. */
function mailState(value, at) {
  if (!value) return null;
  const [status, ...rest] = value.split(':');
  return { status, reason: rest.join(':') || null, at };
}

function personOrNull(name) {
  return name ? { display_name: name, avatar_url: null } : null;
}

export const REPORT_REASON_IDS = ['inappropriate', 'mistagged', 'broken', 'other'];

export function createStore(db, { mailer, curriculum, shipholm, siteUrl = 'https://www.skolappar.org', log = console } = {}) {
  const voterSalt = serverSecret(db);

  /** sha256(voter id + server secret) – the raw browser id is never stored. */
  const voterHash = (voterId) => createHash('sha256').update(`${voterId}:${voterSalt}`).digest('hex');

  // ---------- categories ----------

  function categoryRow(r) {
    return {
      id: r.id, name: r.name, slug: r.slug, type: r.type, description: r.description,
      icon: r.icon, color: r.color, sort_order: r.sort_order, created_at: r.created_at,
    };
  }

  function listCategories({ type } = {}) {
    const rows = type
      ? db.prepare('SELECT * FROM categories WHERE type = ? ORDER BY sort_order, name').all(type)
      : db.prepare('SELECT * FROM categories ORDER BY sort_order, name').all();
    return rows.map(categoryRow);
  }

  function getCategory(id) {
    const r = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    return r ? categoryRow(r) : null;
  }

  const CATEGORY_FIELDS = ['name', 'slug', 'type', 'description', 'icon', 'color', 'sort_order'];

  function createCategory(fields) {
    const id = fields.id || randomUUID();
    db.prepare(
      `INSERT INTO categories (id, name, slug, type, description, icon, color, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, fields.name, fields.slug, fields.type, nul(fields.description), nul(fields.icon),
      nul(fields.color), fields.sort_order ?? 0, fields.created_at || now());
    return getCategory(id);
  }

  function updateCategory(id, patch) {
    const sets = CATEGORY_FIELDS.filter((f) => patch[f] !== undefined);
    if (sets.length) {
      db.prepare(`UPDATE categories SET ${sets.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`)
        .run(...sets.map((f) => nul(patch[f])), id);
    }
    return getCategory(id);
  }

  function deleteCategory(id) {
    return db.prepare('DELETE FROM categories WHERE id = ?').run(id).changes > 0;
  }

  // ---------- apps ----------

  function checkField(r, key) {
    if (!r.check_result) return null;
    try { return JSON.parse(r.check_result)[key] ?? null; } catch { return null; }
  }

  // Class mode: apps that have told skolappar about a round (the snippet's round events), read again
  // at most every five minutes – with the check's finding, what lets a teacher pick an app on /klass.
  let roundsSeen = { at: 0, ids: new Set() };
  function reportsRounds(id) {
    if (Date.now() - roundsSeen.at > 300_000) {
      roundsSeen = { at: Date.now(), ids: new Set(db.prepare(`SELECT DISTINCT app_id FROM app_events_daily WHERE event IN ('round_start','round_done')`).all().map((r) => r.app_id)) };
    }
    return roundsSeen.ids.has(id);
  }
  /** Can a teacher pick the app in class mode: its last check found the snippet and round events, or it has reported rounds. */
  const classMode = (r) => checkField(r, 'class_mode') === true || reportsRounds(r.id);

  /** From the last automatic check: ['ai', 'read_aloud', 'listen'] – what the app needs the internet for. */
  function needsInternet(r) {
    if (!r.check_result) return [];
    try { return JSON.parse(r.check_result).needs_internet || []; } catch { return []; }
  }

  /** The last automatic check, short: what failed and what was warned about. */
  function checkSummary(r) {
    if (!r.check_result) return null;
    let result;
    try { result = JSON.parse(r.check_result); } catch { return null; }
    const of = (status) => (result.checks || []).filter((c) => c.status === status).map((c) => c.message);
    return { passed: r.check_passed === 1, checked_at: r.checked_at, failed: of('fail'), warnings: of('warn') };
  }

  /**
   * Set the card image of an app its creator's agent submitted. Only while the app waits, was
   * rejected or needs work (it is then queued again): a listed app does not change without a review.
   * Returns the app's status, or {error} with 'key' or 'listed'.
   */
  function setOwnImage(id, key, imageUrl) {
    if (!appKeyMatches(id, key)) return { error: 'key' };
    const r = db.prepare('SELECT status, delist_reason FROM apps WHERE id = ?').get(id);
    if (!OPEN_STATUSES.includes(r.status)) {
      if (!PUBLIC_STATUSES.includes(r.status)) return { error: 'listed' };   // delisted: withdraw and submit again
      proposeChange(id, { patch: { image_url: imageUrl } });                // listed: waits for review
      return appStatus(id);
    }
    updateApp(id, { image_url: imageUrl, ...(r.status === 'rejected' ? { status: 'pending' } : {}), ...backToReview(r) });
    return appStatus(id);
  }

  /**
   * An app that needed work goes back to review: pending, and the reviewer still sees what they
   * asked for. The same whichever tool the creator's agent sends it back with (update_my_app or
   * set_my_app_image). Empty for any other status.
   */
  function backToReview(row) {
    if (row.status !== 'needs_work') return {};
    return { status: 'pending', delist_reason: `Förbättrad efter granskningen: ${row.delist_reason || '(ingen orsak angiven)'}`.slice(0, 500) };
  }

  // ---------- changes to a listed app, proposed by its creator ----------
  // A listed app is never changed without a review: what its creator sends waits here, and the
  // listed version stays until the reviewer (Hermes) approves the change.

  const CHANGE_FIELDS = ['title', 'description', 'long_description', 'image_url', 'source_url'];

  function parseChange(text) {
    try { return text ? JSON.parse(text) : null; } catch { return null; }
  }

  /** Merge a proposal into the app's waiting change. patch: some of CHANGE_FIELDS; ids replace the lists. */
  function proposeChange(id, { patch = {}, category_ids, curriculum_ids } = {}) {
    const r = db.prepare('SELECT proposed_change FROM apps WHERE id = ?').get(id);
    if (!r) return null;
    const before = parseChange(r.proposed_change) || { fields: {} };
    const fields = { ...before.fields };
    for (const f of CHANGE_FIELDS) if (patch[f] !== undefined) fields[f] = patch[f];
    const change = {
      fields,
      ...(category_ids ? { category_ids } : before.category_ids ? { category_ids: before.category_ids } : {}),
      ...(curriculum_ids ? { curriculum_ids } : before.curriculum_ids ? { curriculum_ids: before.curriculum_ids } : {}),
      at: now(),
    };
    db.prepare('UPDATE apps SET proposed_change = ?, change_note = NULL WHERE id = ?').run(JSON.stringify(change), id);
    return change;
  }

  /** What waits: the listed version next to the proposal, oldest first. For the reviewer. */
  function listChanges() {
    return db.prepare(`SELECT id FROM apps WHERE proposed_change IS NOT NULL ORDER BY json_extract(proposed_change, '$.at')`).all()
      .map((r) => {
        const app = getApp(r.id, { admin: true });
        const change = parseChange(db.prepare('SELECT proposed_change FROM apps WHERE id = ?').get(r.id).proposed_change);
        const listed = Object.fromEntries(Object.keys(change.fields).map((f) => [f, app[f] ?? null]));
        return { id: app.id, title: app.title, url: app.url, status: app.status, page: `${siteUrl}/app/${app.slug || app.id}`, listed, proposed: change };
      });
  }

  /** Approve (apply) or turn down a waiting change. Returns the app, or null when nothing waits. */
  function reviewChange(id, approve, reason = null, by = null) {
    const r = db.prepare('SELECT proposed_change FROM apps WHERE id = ?').get(id);
    const change = parseChange(r?.proposed_change);
    if (!change) return null;
    if (approve) {
      transaction(db, () => {
        updateApp(id, change.fields, change.category_ids, by);
        if (change.curriculum_ids) setCurriculum(id, change.curriculum_ids);
        db.prepare('UPDATE apps SET proposed_change = NULL, change_note = NULL WHERE id = ?').run(id);
      });
    } else {
      db.prepare('UPDATE apps SET proposed_change = NULL, change_note = ? WHERE id = ?').run(reason || 'Ändringen godkändes inte.', id);
    }
    return getApp(id, { admin: true });
  }

  // ---------- new app keys by e-mail ----------
  // The address is never an identifier by itself: anyone can type it. It only receives a link, and
  // whoever opens that link (the parent) gets new keys and hands them to their agent.

  const RECOVERY_TTL = 24 * 3600 * 1000;
  const RECOVERIES_PER_ADDRESS = 3;           // per day

  /** Mail a recovery link if the address has apps. Answers the same either way (no address lookup). */
  async function startKeyRecovery(email) {
    const address = String(email || '').trim().toLowerCase();
    const apps = db.prepare('SELECT COUNT(*) AS n FROM apps WHERE lower(submitter_email) = ?').get(address).n;
    const since = new Date(Date.now() - RECOVERY_TTL).toISOString();
    const recent = db.prepare('SELECT COUNT(*) AS n FROM key_recoveries WHERE email = ? AND created_at >= ?').get(address, since).n;
    if (!apps || recent >= RECOVERIES_PER_ADDRESS || !mailer) return;
    const token = randomBytes(24).toString('base64url');
    db.prepare('INSERT INTO key_recoveries (token_hash, email, created_at) VALUES (?, ?, ?)')
      .run(createHash('sha256').update(token).digest('hex'), address, now());
    await mailer.send({ to: address, ...appKeysMail({ siteUrl, token }) }).catch(() => {});
  }

  function recoveryOf(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
    const r = db.prepare('SELECT * FROM key_recoveries WHERE token_hash = ?').get(createHash('sha256').update(token).digest('hex'));
    if (!r || r.used_at || Date.parse(r.created_at) + RECOVERY_TTL < Date.now()) return null;
    return r;
  }

  /** Is the link still good? (The page shows a button first, so a mail scanner opening it changes nothing.) */
  const keyRecoveryValid = (token) => Boolean(recoveryOf(token));

  /**
   * Use the link once: every app of that address gets a new key (old ones stop working) and its
   * address counts as confirmed – the link went to it. Returns [{id, title, status, app_key}] or null.
   */
  function finishKeyRecovery(token) {
    const r = recoveryOf(token);
    if (!r) return null;
    return transaction(db, () => {
      db.prepare('UPDATE key_recoveries SET used_at = ? WHERE token_hash = ?').run(now(), r.token_hash);
      return db.prepare(`SELECT id, title, status FROM apps WHERE lower(submitter_email) = ? ORDER BY created_at`).all(r.email).map((a) => {
        const key = `sapp_${randomBytes(24).toString('base64url')}`;
        db.prepare('UPDATE apps SET app_key_hash = ?, email_confirmed = 1 WHERE id = ?').run(createHash('sha256').update(key).digest('hex'), a.id);
        return { id: a.id, title: a.title, status: a.status, app_key: key };
      });
    });
  }

  // ---------- what the snippet reports from inside an app ----------

  const EVENT_NAMES = new Set(['start', 'round_start', 'round_done', 'level', 'stop', 'hint', 'sound_off', 'voice_file', 'voice_browser']);
  const MAX_LEVEL = 50;

  /** The app served at this host (its address, or the address it came with), or null. Not a deleted one. */
  function appAtHost(host) {
    const h = String(host || '').toLowerCase();
    if (!h) return null;
    for (const r of db.prepare(`SELECT id, url, origin_url FROM apps WHERE status IN ('pending','needs_work','approved','featured')`).all()) {
      for (const u of [r.url, r.origin_url]) {
        try { if (u && new URL(u).hostname.toLowerCase() === h) return r.id; } catch { /* skip */ }
      }
    }
    return null;
  }

  /**
   * The apps that match what an agent has at hand instead of an id: its address (with or without
   * https://), the name in its address ("klockan" for klockan.skolappar.org), its title, or the start
   * of its id (at least 8 characters, as agents shorten ids). [{id, title, url, status}].
   * publishedOnly: a name, title or shortened id is looked up among the published apps only (an
   * address may also find the agent's own app that waits for review). all: rejected and delisted apps too.
   */
  function matchApps(ref, { publishedOnly = false, all = false } = {}) {
    const r = String(ref || '').trim().replace(/^[<"'{\[(]+|[>"'}\])]+$/g, '').trim();
    if (!r) return [];
    const rows = db.prepare(`SELECT id, url, origin_url, title, status FROM apps ${all ? '' : "WHERE status IN ('pending','needs_work','approved','featured')"}`).all();
    const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return null; } };
    const shown = (list) => list.map(({ id, title, url, status }) => ({ id, title, url, status }));
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r)) return shown(rows.filter((a) => a.id === r.toLowerCase()));
    if (/[./]/.test(r)) {                                         // an address
      const host = hostOf(/^https?:\/\//i.test(r) ? r : `https://${r}`);
      return host ? shown(rows.filter((a) => [a.url, a.origin_url].some((u) => u && hostOf(u) === host))) : [];
    }
    const name = r.toLowerCase();
    const listed = rows.filter((a) => !publishedOnly || a.status !== 'pending');
    if (/^[0-9a-f]{8}[0-9a-f-]*$/.test(name)) {                   // a shortened id
      const hit = listed.filter((a) => a.id.startsWith(name));
      if (hit.length) return shown(hit);
    }
    for (const match of [(a) => (hostOf(a.url) || '').split('.')[0] === name, (a) => String(a.title || '').trim().toLowerCase() === name]) {
      const hit = listed.filter(match);
      if (hit.length) return shown(hit);
    }
    return [];
  }

  /** findApp: the id when exactly one app matches (matchApps), else null. */
  function findApp(ref, opts) {
    const hit = matchApps(ref, opts);
    return hit.length === 1 ? hit[0].id : null;
  }

  /** The app a submit_app key belongs to, {id, title} or null – only ever shown to the key's holder. */
  function appByKey(key) {
    if (typeof key !== 'string' || !key) return null;
    const hash = createHash('sha256').update(key).digest('hex');
    return db.prepare('SELECT id, title FROM apps WHERE app_key_hash = ?').get(hash) || null;
  }

  /** Does the app exist, and does it have a key at all (apps added by an administrator have none)? */
  function appKeyState(id) {
    const row = db.prepare('SELECT app_key_hash, status FROM apps WHERE id = ?').get(id);
    return row ? { exists: true, has_key: Boolean(row.app_key_hash), status: row.status } : { exists: false, has_key: false };
  }

  /** Add one report: events [{e, v?}] and the seconds played. Unknown names are dropped. */
  function recordEvents(appId, events = [], seconds = 0) {
    const day = now().slice(0, 10);
    const add = db.prepare(
      `INSERT INTO app_events_daily (app_id, day, event, n, total) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(app_id, day, event) DO UPDATE SET n = n + excluded.n, total = total + excluded.total`
    );
    let kept = 0;
    transaction(db, () => {
      for (const ev of events.slice(0, 50)) {
        if (!ev || !EVENT_NAMES.has(ev.e)) continue;
        const v = Number.isFinite(ev.v) ? Math.max(0, Math.min(100, Math.round(ev.v))) : 0;
        add.run(appId, day, ev.e, 1, v);
        // levels also per level, so the maker sees how far children get and where they stop
        if ((ev.e === 'level' || ev.e === 'stop') && v >= 1 && v <= MAX_LEVEL) add.run(appId, day, `${ev.e}_${v}`, 1, 0);
        kept++;
      }
      const s = Math.max(0, Math.min(7200, Math.round(Number(seconds) || 0)));
      if (s) add.run(appId, day, 'play_seconds', 1, s);
    });
    return kept;
  }

  /** Per level: how many times it was reached, its share of starts, and how many visits ended there. */
  function levelFunnel(by, starts) {
    const out = [];
    for (let l = 1; l <= MAX_LEVEL; l++) {
      const reached = by[`level_${l}`]?.n || 0;
      const stopped = by[`stop_${l}`]?.n || 0;
      if (reached || stopped) out.push({ level: l, reached, share_of_starts: starts ? Math.round((reached / starts) * 100) / 100 : null, stopped_here: stopped });
    }
    return out.length ? out : null;
  }

  /** The snippet's numbers for the last 30 days, or null when the app has never reported. */
  function inAppStats(appId, days = 30) {
    const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    const rows = db.prepare('SELECT event, SUM(n) AS n, SUM(total) AS total FROM app_events_daily WHERE app_id = ? AND day >= ? GROUP BY event').all(appId, since);
    if (!rows.length) return null;
    return inAppFrom(Object.fromEntries(rows.map((r) => [r.event, r])), days);
  }
  function inAppFrom(by, days) {
    const n = (e) => by[e]?.n || 0;
    const avg = (e) => (by[e]?.n ? Math.round((by[e].total / by[e].n) * 10) / 10 : null);
    return {
      period: `last_${days}_days`,
      starts: n('start'),
      sessions_with_time: n('play_seconds'),
      average_minutes_played: by.play_seconds?.n ? Math.round((by.play_seconds.total / by.play_seconds.n / 60) * 10) / 10 : null,
      rounds_started: n('round_start'),
      rounds_done: n('round_done'),
      share_of_rounds_finished: n('round_start') ? Math.round((n('round_done') / n('round_start')) * 100) / 100 : null,
      average_result: avg('round_done'),
      average_level_reached: avg('level'),
      average_level_at_stop: avg('stop'),
      levels: levelFunnel(by, n('start')),
      hints: n('hint'),
      sound_turned_off: n('sound_off'),
      // read aloud: recorded lines (audio files) against the browser's own voice; share only from 5 lines
      voice: (() => {
        const recorded = n('voice_file'); const browser = n('voice_browser');
        return recorded + browser ? { recorded, browser, share_recorded: recorded + browser >= 5 ? Math.round((recorded / (recorded + browser)) * 100) / 100 : null } : null;
      })(),
      note: 'Från kodsnutten i appen (kotten.js). Antal per dag, inget om enskilda barn.',
    };
  }

  // What the weekly review looks for (play_overview). An app is judged from PLAY_MIN_STARTS starts.
  const PLAY_MIN_STARTS = 5;
  const PLAY_RULES = {
    stops_early: `minst ${PLAY_MIN_STARTS} starter, och mer än hälften av besöken slutar på nivå 1 eller färre än 30 % av påbörjade omgångar blir klara`,
    too_easy: 'minst 10 klara omgångar, mer än 90 % av påbörjade omgångar blir klara och snittresultatet är över 90',
    longest_played: `de tre med flest minuter per besök bland appar med minst ${PLAY_MIN_STARTS} starter`,
  };

  /**
   * The snippet's numbers for every listed app in one answer – what a reviewer otherwise reads with
   * one app_stats call per app. One row per app with at least `minStarts` starts, most played first;
   * the flags are worked out over all of them, not only the rows that fit in `limit`.
   */
  function playOverview({ days = 30, minStarts = PLAY_MIN_STARTS, limit = 100 } = {}) {
    if (![7, 30, 90].includes(days)) throw new Error('days must be 7, 30 or 90');
    const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    const apps = db.prepare(`SELECT id, slug, title FROM apps WHERE status IN ('approved','featured')`).all();
    const events = new Map();
    for (const r of db.prepare('SELECT app_id, event, SUM(n) AS n, SUM(total) AS total FROM app_events_daily WHERE day >= ? GROUP BY app_id, event').all(since)) {
      if (!events.has(r.app_id)) events.set(r.app_id, {});
      events.get(r.app_id)[r.event] = r;
    }
    const rows = [];
    let reporting = 0;
    for (const a of apps) {
      const by = events.get(a.id);
      if (!by) continue;
      reporting++;
      const s = inAppFrom(by, days);
      const stoppedAt1 = by.stop_1?.n || 0;
      // more rounds done than started is an app that never says round_start, not children who finish everything
      const roundsOk = s.rounds_started > 0 && s.rounds_done <= s.rounds_started;
      const flags = [];
      if (s.starts >= PLAY_MIN_STARTS && (stoppedAt1 > s.starts / 2 || (roundsOk && s.share_of_rounds_finished < 0.3))) flags.push('stops_early');
      if (roundsOk && s.rounds_done >= 10 && s.share_of_rounds_finished > 0.9 && s.average_result > 90) flags.push('too_easy');
      rows.push({
        id: a.id, title: a.title, page: `${siteUrl}/app/${a.slug || a.id}`,
        starts: s.starts, average_minutes_played: s.average_minutes_played,
        rounds_started: s.rounds_started, rounds_done: s.rounds_done,
        share_of_rounds_finished: roundsOk ? s.share_of_rounds_finished : null,
        average_result: s.average_result, average_level_reached: s.average_level_reached, stopped_at_level_1: stoppedAt1,
        flags,
      });
    }
    rows.sort((a, b) => b.starts - a.starts || a.title.localeCompare(b.title, 'sv'));
    const judged = rows.filter((r) => r.starts >= PLAY_MIN_STARTS);
    const shown = rows.filter((r) => r.starts >= minStarts);
    const name = (r) => ({ id: r.id, title: r.title });
    return {
      period: `last_${days}_days`,
      listed: apps.length,
      reporting,                                   // listed apps the snippet reported from in the period
      silent: apps.length - reporting,             // no snippet, or nobody played
      under_min_starts: rows.length - shown.length,
      rules: PLAY_RULES,
      stops_early: judged.filter((r) => r.flags.includes('stops_early')).map(name),
      too_easy: rows.filter((r) => r.flags.includes('too_easy')).map(name),
      longest_played: judged.filter((r) => r.average_minutes_played != null)
        .sort((a, b) => b.average_minutes_played - a.average_minutes_played || b.starts - a.starts).slice(0, 3)
        .map((r) => ({ ...name(r), average_minutes_played: r.average_minutes_played, starts: r.starts })),
      apps: shown.slice(0, limit),
      more: Math.max(0, shown.length - limit),
      note: 'Från kodsnutten i apparna (kotten.js). Antal per app, inget om enskilda barn. En apps nivåer och dagar: app_stats.',
    };
  }

  // ---------- class mode: lessons ----------
  // A teacher starts a lesson (a code and a secret key, no account); pupils open its apps with
  // ?klass=<code>, and the snippet adds the code to what it already sends. Kept: sums per lesson,
  // app and event – never a row per pupil, never an address. The activity of the last minute is in
  // memory only. A lesson takes events for LESSON_HOURS and is deleted LESSON_KEEP_HOURS after it ends.

  const keyHash = (key) => createHash('sha256').update(String(key)).digest('hex');
  const lessonActivity = new Map();   // `${code} ${appId}` -> [[ms, events], …] of the last minute

  function lessonRow(code) {
    const c = lessonCode(code);
    return c ? db.prepare('SELECT * FROM lessons WHERE code = ?').get(c) || null : null;
  }
  const lessonActive = (row) => Boolean(row) && row.ends_at > now();

  function lessonApps(code) {
    return db.prepare(
      `SELECT a.id, a.slug, a.title, a.url, a.image_url FROM lesson_apps la JOIN apps a ON a.id = la.app_id
       WHERE la.code = ? AND a.status IN ('approved','featured') ORDER BY la.position`
    ).all(code).map((a) => ({
      id: a.id, slug: a.slug ?? null, title: a.title, url: a.url, image_url: a.image_url || null,
      // the subject, for the card's colour and symbol
      categories: db.prepare(`SELECT c.type, c.slug, c.icon, c.name FROM app_categories ac JOIN categories c ON c.id = ac.category_id WHERE ac.app_id = ? AND c.type = 'subject'`).all(a.id).map((c) => ({ ...c })),
    }));
  }

  /** A new lesson with these listed apps: {code, key, ends_at, apps}. The key is shown once and kept only as a hash. */
  function createLesson(appIds = []) {
    cleanupLessons();
    const ids = [...new Set((Array.isArray(appIds) ? appIds : []).filter((id) => typeof id === 'string'))];
    if (!ids.length || ids.length > LESSON_MAX_APPS) return { error: `Välj 1–${LESSON_MAX_APPS} appar` };
    const listed = new Set(db.prepare(`SELECT id FROM apps WHERE status IN ('approved','featured') AND id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.id));
    const apps = ids.filter((id) => listed.has(id));
    if (apps.length !== ids.length) return { error: 'En av apparna finns inte i katalogen' };
    const key = randomBytes(24).toString('base64url');
    const createdAt = now();
    const endsAt = new Date(Date.now() + LESSON_HOURS * 3600_000).toISOString();
    let code = null;
    transaction(db, () => {
      for (let i = 0; i < 20 && !code; i++) {
        const c = newLessonCode();
        if (!db.prepare('SELECT 1 FROM lessons WHERE code = ?').get(c)) code = c;
      }
      if (!code) throw new Error('no free lesson code');
      db.prepare('INSERT INTO lessons (code, key_hash, created_at, ends_at) VALUES (?, ?, ?, ?)').run(code, keyHash(key), createdAt, endsAt);
      const add = db.prepare('INSERT INTO lesson_apps (code, app_id, position) VALUES (?, ?, ?)');
      apps.forEach((id, i) => add.run(code, id, i));
      db.prepare(`INSERT INTO lessons_daily (day, started) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET started = started + 1`).run(createdAt.slice(0, 10));
    });
    return { code, key, created_at: createdAt, ends_at: endsAt, apps: lessonApps(code) };
  }

  /** What a pupil sees: the lesson's apps, and whether it is still on. No counts. Null when there is no such lesson. */
  function getLesson(code) {
    const row = lessonRow(code);
    if (!row) return null;
    return { code: row.code, ends_at: row.ends_at, active: lessonActive(row), apps: lessonApps(row.code) };
  }

  /** Does the key open this lesson? (compared as hashes, in constant time) */
  function lessonKeyMatches(row, key) {
    if (!row || typeof key !== 'string' || !key) return false;
    return timingSafeEqual(Buffer.from(keyHash(key), 'hex'), Buffer.from(row.key_hash, 'hex'));
  }

  function recentActivity(code, appId, at = Date.now()) {
    const k = `${code} ${appId}`;
    const fresh = (lessonActivity.get(k) || []).filter(([t]) => at - t < 60_000);
    if (fresh.length) lessonActivity.set(k, fresh); else lessonActivity.delete(k);
    return fresh.reduce((s, [, n]) => s + n, 0);
  }

  /**
   * The teacher's view: per app the class's sums. null: no such lesson; false: the key does not open it.
   * The average result is shown from LESSON_MIN_ROUNDS_FOR_AVERAGE finished rounds, so it is never one pupil's.
   */
  function lessonView(code, key) {
    const row = lessonRow(code);
    if (!row) return null;
    if (!lessonKeyMatches(row, key)) return false;
    const sums = new Map();
    for (const r of db.prepare('SELECT app_id, event, n, total FROM lesson_events WHERE code = ?').all(row.code)) sums.set(`${r.app_id} ${r.event}`, r);
    const reports = new Set(db.prepare(`SELECT DISTINCT app_id FROM app_events_daily WHERE event IN ('round_start','round_done')`).all().map((r) => r.app_id));
    const at = Date.now();
    const apps = lessonApps(row.code).map((a) => {
      const n = (e) => sums.get(`${a.id} ${e}`)?.n || 0;
      const done = sums.get(`${a.id} round_done`);
      return {
        ...a,
        opened: n('start'),
        rounds_started: n('round_start'),
        rounds_done: n('round_done'),
        average_result: done && done.n >= LESSON_MIN_ROUNDS_FOR_AVERAGE ? Math.round(done.total / done.n) : null,
        hints: n('hint'),
        events_last_minute: recentActivity(row.code, a.id, at),
        // the app has ever told skolappar about its rounds (else the teacher sees only "opened")
        reports_rounds: reports.has(a.id),
      };
    });
    return { code: row.code, created_at: row.created_at, ends_at: row.ends_at, active: lessonActive(row), apps };
  }

  /** The teacher ends the lesson now: no more events are taken; the counts go 24 hours later. */
  function endLesson(code, key) {
    const row = lessonRow(code);
    if (!row) return null;
    if (!lessonKeyMatches(row, key)) return false;
    if (lessonActive(row)) db.prepare('UPDATE lessons SET ends_at = ? WHERE code = ?').run(now(), row.code);
    return lessonView(row.code, key);
  }

  /** Is there a lesson on now with this code? (the code in its one form, or null) */
  function activeLessonCode(code) {
    const row = lessonRow(code);
    return lessonActive(row) ? row.code : null;
  }

  /** Add the snippet's events to a lesson that is on and has this app. Only the sums; the number is also kept a minute in memory. */
  function recordLessonEvents(code, appId, events = []) {
    const row = lessonRow(code);
    if (!lessonActive(row) || !db.prepare('SELECT 1 FROM lesson_apps WHERE code = ? AND app_id = ?').get(row.code, appId)) return 0;
    const add = db.prepare(
      `INSERT INTO lesson_events (code, app_id, event, n, total) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(code, app_id, event) DO UPDATE SET n = n + 1, total = total + excluded.total`
    );
    let kept = 0;
    transaction(db, () => {
      for (const ev of (Array.isArray(events) ? events : []).slice(0, 50)) {
        if (!ev || !LESSON_EVENTS.has(ev.e)) continue;
        const v = ev.e === 'round_done' && Number.isFinite(ev.v) ? Math.max(0, Math.min(100, Math.round(ev.v))) : 0;
        add.run(row.code, appId, ev.e, v);
        kept++;
      }
    });
    if (kept) {
      const k = `${row.code} ${appId}`;
      recentActivity(row.code, appId);
      lessonActivity.set(k, [...(lessonActivity.get(k) || []), [Date.now(), kept]]);
    }
    return kept;
  }

  /** Delete the lessons that ended more than LESSON_KEEP_HOURS ago, with their counts. Returns how many. */
  function cleanupLessons(at = Date.now()) {
    const before = new Date(at - LESSON_KEEP_HOURS * 3600_000).toISOString();
    const gone = db.prepare('SELECT code FROM lessons WHERE ends_at < ?').all(before).map((r) => r.code);
    if (gone.length) db.prepare('DELETE FROM lessons WHERE ends_at < ?').run(before);
    for (const k of lessonActivity.keys()) if (gone.includes(k.split(' ')[0])) lessonActivity.delete(k);
    return gone.length;
  }

  /** For admin: how many lessons were started (counts only) and how many are on now. */
  function lessonStats() {
    const day = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const since = (d) => db.prepare('SELECT COALESCE(SUM(started), 0) AS n FROM lessons_daily WHERE day >= ?').get(day(d)).n;
    return {
      started_today: since(0),
      started_last_7_days: since(6),
      started_last_30_days: since(29),
      started_total: db.prepare('SELECT COALESCE(SUM(started), 0) AS n FROM lessons_daily').get().n,
      on_now: db.prepare('SELECT COUNT(*) AS n FROM lessons WHERE ends_at > ?').get(now()).n,
    };
  }

  // ---------- the weekly letter to makers ----------
  // Once a week, every confirmed address behind listed apps gets how its apps did the last 7 days.
  // The link to stop it carries the app's id and a signature, never the address.

  const digestSecret = () => serverSecret(db, 'digest_secret');
  const digestSig = (appId) => createHash('sha256').update(`${digestSecret()}:digest:${appId}`).digest('base64url').slice(0, 22);
  const digestToken = (appId) => `${appId}.${digestSig(appId)}`;

  function digestApp(token) {
    const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(String(token || ''));
    if (!m) return null;
    const a = Buffer.from(m[2]);
    const b = Buffer.from(digestSig(m[1]));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return db.prepare('SELECT id, submitter_email, digest_off FROM apps WHERE id = ?').get(m[1]) || null;
  }

  /** Stop the letter for every app of the address behind this link. True when the link is valid. */
  function stopDigest(token) {
    const r = digestApp(token);
    if (!r) return false;
    if (r.submitter_email) db.prepare('UPDATE apps SET digest_off = 1 WHERE lower(submitter_email) = lower(?)').run(r.submitter_email);
    else db.prepare('UPDATE apps SET digest_off = 1 WHERE id = ?').run(r.id);
    return true;
  }

  function opensBetween(appId, from, to) {
    return db.prepare('SELECT COUNT(*) AS n FROM app_open_events WHERE app_id = ? AND opened_at >= ? AND opened_at < ?').get(appId, from, to).n;
  }

  /** One letter per address: {to, subject, text}. Addresses whose apps had no visit at all are left out. */
  function weeklyDigests() {
    const nowMs = Date.now();
    const weekAgo = new Date(nowMs - 7 * 86400000).toISOString();
    const twoWeeksAgo = new Date(nowMs - 14 * 86400000).toISOString();
    const rows = db.prepare(
      `SELECT id, title, submitter_email FROM apps
       WHERE status IN ('approved','featured') AND email_confirmed = 1 AND digest_off = 0 AND submitter_email IS NOT NULL
       ORDER BY created_at`
    ).all();
    const byAddress = new Map();
    for (const r of rows) {
      const key = r.submitter_email.toLowerCase();
      if (!byAddress.has(key)) byAddress.set(key, { to: r.submitter_email, apps: [] });
      byAddress.get(key).apps.push({
        id: r.id, slug: r.slug ?? null, title: r.title,
        opens: opensBetween(r.id, weekAgo, new Date(nowMs + 1000).toISOString()),
        opens_before: opensBetween(r.id, twoWeeksAgo, weekAgo),
        in_app: inAppStats(r.id, 7),
      });
    }
    const letters = [];
    for (const { to, apps } of byAddress.values()) {
      if (!apps.some((a) => a.opens || a.in_app)) continue;
      letters.push({ to, apps: apps.map((a) => a.title), ...weeklyDigestMail({ siteUrl, apps, stopToken: digestToken(apps[0].id) }) });
    }
    return letters;
  }

  /** Send this week's letters. dryRun: only say what would go out (without addresses). */
  async function sendWeeklyDigest({ dryRun = false } = {}) {
    const letters = weeklyDigests();
    if (dryRun) return { would_send: letters.length, letters: letters.map(({ apps, subject, text }) => ({ apps, subject, text })) };
    let sent = 0;
    for (const l of letters) {
      try {
        const r = mailer ? await mailer.send({ to: l.to, subject: l.subject, text: l.text }) : { sent: false };
        if (r.sent) sent++;
      } catch { /* one failing address does not stop the others */ }
    }
    log.info?.(`weekly letter: ${sent} of ${letters.length} sent`);
    return { sent, of: letters.length };
  }

  /** Called every hour: on Monday from 08:00 Swedish time, once per ISO week. */
  async function maybeSendWeeklyDigest(date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', weekday: 'short', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).map((p) => [p.type, p.value]));
    if (parts.weekday !== 'Mon' || Number(parts.hour) < 8) return null;
    const week = isoWeek(date);
    if (getSetting('digest_week') === week) return null;
    setSetting('digest_week', week);
    return sendWeeklyDigest();
  }


  // ---------- mails to makers: the five templates (server/content/mail/) ----------
  // godkand goes with the review, en-vecka and en-manad by the hourly tick, villkor and nyheter when
  // an admin sends them. Each mail is a row in mail_sends (kind, ref, address) – that is what makes
  // every one go out once. The stop link (the weekly letter's) turns off what is `stoppable`.

  const addressKey = (a) => String(a || '').trim().toLowerCase();

  function logSend(kind, ref, address, appId, subject, result, { replace = false } = {}) {
    db.prepare(`INSERT ${replace ? 'OR REPLACE' : 'OR IGNORE'} INTO mail_sends (kind, ref, address, app_id, subject, result, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(kind, String(ref), addressKey(address), appId || null, subject || null, result, now());
  }
  const wasSent = (kind, ref, address) =>
    Boolean(db.prepare(`SELECT 1 FROM mail_sends WHERE kind = ? AND ref = ? AND address = ? AND result = 'sent'`).get(kind, String(ref), addressKey(address)));

  /** What the templates can say about one app. */
  function appVars(row) {
    return {
      namn: row.creator_name || '', app: row.title, appar: appsPhrase([row.title]),
      lank: `${siteUrl}/app/${row.slug || row.id}`, webbplats: siteUrl, av: `${siteUrl}/brev/av/${digestToken(row.id)}`,
      shipholm: onShipholm(row.url, row.origin_url) ? '' : shipholmOffer({ app: row.title }),
    };
  }

  /** One sentence on how an app was used since it was published (for en-vecka and en-manad). */
  function usageSentence(row, days) {
    const from = new Date(Date.now() - days * 86400000).toISOString();
    const opens = opensBetween(row.id, from, new Date(Date.now() + 1000).toISOString());
    const s = inAppStats(row.id, days);
    const parts = [`Den har öppnats ${opens} ${opens === 1 ? 'gång' : 'gånger'}`];
    if (s?.rounds_started) parts.push(`${s.rounds_started} omgångar har påbörjats och ${Math.round(s.share_of_rounds_finished * 100)} % blev klara`);
    let text = `${parts.join(', ')}.`;
    if (!s) text += ` Med kodsnutten ser du också hur långt barnen kommer: ${siteUrl}/bygg#kodsnutten`;
    else if (!opens) text = 'Den har inte öppnats än – dela gärna länken med någon som har barn i rätt ålder.';
    return text;
  }

  /** Listed apps whose maker has confirmed the address, grouped by address. */
  function makers({ stoppable }) {
    const rows = db.prepare(
      `SELECT * FROM apps WHERE status IN ('approved','featured') AND email_confirmed = 1 AND submitter_email IS NOT NULL ORDER BY created_at`
    ).all();
    const by = new Map();
    for (const r of rows) {
      const key = addressKey(r.submitter_email);
      if (!by.has(key)) by.set(key, { to: r.submitter_email, apps: [], off: false });
      const m = by.get(key);
      m.apps.push(r);
      if (r.digest_off) m.off = true;   // the stop link turns off every app of the address
    }
    return [...by.values()].filter((m) => !(stoppable && m.off));
  }

  function makerVars(m, extra = {}) {
    const first = m.apps[0];
    return { ...appVars(first), namn: m.apps.find((a) => a.creator_name)?.creator_name || '', appar: appsPhrase(m.apps.map((a) => a.title)), ...extra };
  }

  /**
   * An admin's mail to every maker: villkor (ref = the terms version) or nyheter (ref = a short id
   * of the news). subject/body replace the template's for this send; vars fill andringar, galler_fran.
   * dryRun says how many would get it and shows one, without addresses.
   */
  async function sendBroadcast({ kind, ref, subject, body, vars = {}, dryRun = true }) {
    const tpl = mailing(kind);
    if (!tpl || tpl.auto) return { error: `"${kind}" skickas inte för hand – välj villkor eller nyheter` };
    ref = String(ref || (kind === 'villkor' ? TERMS.version : '')).trim();
    if (!/^[\w.-]{2,60}$/.test(ref)) return { error: 'ref behövs: ett kort id för utskicket, t.ex. 2026-12-ljud-ai (bokstäver, siffror, - . _)' };
    if (kind === 'villkor' && (!String(vars.andringar || '').trim() || !String(vars.galler_fran || '').trim())) {
      return { error: 'Ett villkorsmejl behöver andringar (vad som ändras) och galler_fran (från vilket datum).' };
    }
    const template = { subject: subject || tpl.subject, body: body || tpl.body };
    const all = makers({ stoppable: tpl.stoppable });
    const due = all.filter((m) => !wasSent(kind, ref, m.to));
    const letters = due.map((m) => ({ m, ...render(template, makerVars(m, vars)) }));
    const summary = { kind, ref, recipients: all.length, already_sent: all.length - due.length };
    if (dryRun) return { ...summary, would_send: letters.length, example: letters[0] ? { subject: letters[0].subject, text: letters[0].text } : null };
    let sent = 0;
    for (const l of letters) {
      let r = { sent: false, reason: 'not_configured' };
      try { if (mailer) r = await mailer.send({ to: l.m.to, subject: l.subject, text: l.text }); } catch { r = { sent: false, reason: 'error' }; }
      logSend(kind, ref, l.m.to, l.m.apps[0].id, l.subject, r.sent ? 'sent' : `failed:${r.reason || 'error'}`, { replace: true });
      if (r.sent) sent++;
    }
    log.info?.(`mail ${kind}/${ref}: ${sent} of ${letters.length} sent`);
    return { ...summary, sent, of: letters.length };
  }

  /** The follow-ups that are due now: [{row, kind, subject, text}], at most one per address. */
  function dueFollowUps(date = new Date()) {
    const since = getSetting('followups_since');
    if (!since) return [];   // set on the first tick: apps published before the follow-ups existed get none
    const out = [];
    const busy = new Set();
    for (const m of makers({ stoppable: true })) {
      for (const row of m.apps) {
        if (!row.published_notified_at || row.published_notified_at < since) continue;
        const age = (date.getTime() - Date.parse(row.published_notified_at)) / 86400000;
        // the later one first: an app that is already a month old gets en-manad, not a late en-vecka
        for (const tpl of [mailing('en-manad'), mailing('en-vecka')]) {
          if (age < tpl.days || busy.has(addressKey(m.to))) continue;
          if (wasSent(tpl.id, row.id, m.to)) break;
          if (tpl.id === 'en-vecka' && wasSent('en-manad', row.id, m.to)) break;
          busy.add(addressKey(m.to));
          out.push({ row, to: m.to, kind: tpl.id, ...render(tpl, { ...appVars(row), statistik: usageSentence(row, tpl.days) }) });
          break;
        }
      }
    }
    return out;
  }

  /** Called every hour: sends the follow-ups that are due, 09–19 Swedish time. */
  async function maybeSendFollowUps(date = new Date()) {
    if (!getSetting('followups_since')) { setSetting('followups_since', date.toISOString()); return null; }
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23' }).format(date));
    if (hour < 9 || hour >= 19) return null;
    let sent = 0;
    const due = dueFollowUps(date);
    for (const f of due) {
      let r = { sent: false, reason: 'not_configured' };
      try { if (mailer) r = await mailer.send({ to: f.to, subject: f.subject, text: f.text }); } catch { r = { sent: false, reason: 'error' }; }
      logSend(f.kind, f.row.id, f.to, f.row.id, f.subject, r.sent ? 'sent' : `failed:${r.reason || 'error'}`, { replace: true });
      if (r.sent) sent++;
    }
    if (due.length) log.info?.(`follow-ups: ${sent} of ${due.length} sent`);
    return { sent, of: due.length };
  }

  /** A template filled in for one app (or the first listed one), for the admin's preview. */
  function previewMailing({ kind, appId, subject, body, vars = {} }) {
    const tpl = mailing(kind);
    if (!tpl) return null;
    const row = appId ? db.prepare('SELECT * FROM apps WHERE id = ?').get(appId)
      : db.prepare(`SELECT * FROM apps WHERE status IN ('approved','featured') ORDER BY created_at LIMIT 1`).get();
    const base = row ? { ...appVars(row), statistik: row ? usageSentence(row, tpl.days || 7) : '' } : { webbplats: siteUrl };
    return render({ subject: subject || tpl.subject, body: body || tpl.body }, { ...base, galler_fran: vars.galler_fran || '{{galler_fran}}', andringar: vars.andringar || '{{andringar}}', ...vars });
  }

  /** Everything the admin's Utskick page shows. Addresses only for the admin. */
  function mailingsOverview({ limit = 50 } = {}) {
    const stats = (kind) => db.prepare(`SELECT COUNT(*) AS n, MAX(sent_at) AS last FROM mail_sends WHERE kind = ? AND result = 'sent'`).get(kind);
    return {
      terms_version: TERMS.version,
      followups_since: getSetting('followups_since'),
      makers: makers({ stoppable: false }).length,
      makers_reachable: makers({ stoppable: true }).length,
      templates: MAILINGS.map((m) => ({ ...m, sent: stats(m.id).n, last_sent_at: stats(m.id).last })),
      log: db.prepare(
        `SELECT s.kind, s.ref, s.address, s.subject, s.result, s.sent_at, a.title AS app_title
         FROM mail_sends s LEFT JOIN apps a ON a.id = s.app_id ORDER BY s.sent_at DESC, s.id DESC LIMIT ?`
      ).all(Math.min(Math.max(limit, 1), 500)),
    };
  }


  // ---------- reports: anyone can flag a listed app; an admin or Hermes handles it ----------

  const REPORT_REASONS = {
    inappropriate: 'Olämpligt innehåll',
    mistagged: 'Fel ämne eller ålder',
    broken: 'Fungerar inte',
    other: 'Annat',
  };

  /** A new report. {duplicate: true} when the same reporter already reported this app today. */
  function createReport({ appId, reason, message, email, reporterKey }) {
    const app = db.prepare(`SELECT id, title FROM apps WHERE id = ? AND status IN ('approved','featured')`).get(appId);
    if (!app) return null;
    const day = now().slice(0, 10);
    const reporter = reporterKey ? createHash('sha256').update(`${serverSecret(db, 'digest_secret')}:report:${day}:${reporterKey}`).digest('hex').slice(0, 32) : null;
    if (reporter && db.prepare(`SELECT 1 FROM app_reports WHERE app_id = ? AND reporter = ? AND status = 'open'`).get(appId, reporter)) {
      return { duplicate: true, app };
    }
    const id = randomUUID();
    db.prepare(`INSERT INTO app_reports (id, app_id, reason, message, email, reporter, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, appId, reason, nul(message), nul(email), reporter, now());
    return { id, app };
  }

  function reportRow(r) {
    return {
      id: r.id, status: r.status, reason: r.reason, reason_name: REPORT_REASONS[r.reason] || r.reason,
      message: r.message, email: r.email, created_at: r.created_at, handled_at: r.handled_at, handled_note: r.handled_note,
      app: { id: r.app_id, title: r.title, url: r.url, image_url: r.image_url, status: r.app_status },
      open_reports_for_app: r.open_for_app,
    };
  }

  /** Reports, newest first; status 'open' (default), 'handled' or 'all'. */
  function listReports({ status = 'open', limit = 100 } = {}) {
    const where = status === 'all' ? '' : status === 'handled' ? `WHERE r.status <> 'open'` : `WHERE r.status = 'open'`;
    return db.prepare(
      `SELECT r.*, a.title, a.url, a.image_url, a.status AS app_status,
         (SELECT COUNT(*) FROM app_reports o WHERE o.app_id = r.app_id AND o.status = 'open') AS open_for_app
       FROM app_reports r JOIN apps a ON a.id = r.app_id ${where} ORDER BY r.created_at DESC LIMIT ?`
    ).all(Math.min(Math.max(limit, 1), 500)).map(reportRow);
  }

  const openReportCount = () => db.prepare(`SELECT COUNT(*) AS n FROM app_reports WHERE status = 'open'`).get().n;

  /**
   * Handle a report: 'delist' takes the app out of the catalogue (with the note as the reason) and
   * closes every open report of it; 'resolved' (fixed, e.g. the tags) and 'dismissed' close this one.
   * Returns {report, delisted_app_id?} or null.
   */
  function handleReport(id, { action, note }) {
    const r = db.prepare('SELECT * FROM app_reports WHERE id = ?').get(id);
    if (!r) return null;
    const t = now();
    let delisted = null;
    transaction(db, () => {
      if (action === 'delist') {
        const reason = note || `Rapporterad: ${REPORT_REASONS[r.reason] || r.reason}`;
        updateApp(r.app_id, { status: 'delisted', delist_reason: reason });
        db.prepare(`UPDATE app_reports SET status = 'delisted', handled_note = ?, handled_at = ? WHERE app_id = ? AND status = 'open'`).run(reason, t, r.app_id);
        delisted = r.app_id;
      } else {
        db.prepare('UPDATE app_reports SET status = ?, handled_note = ?, handled_at = ? WHERE id = ?').run(action, nul(note), t, id);
      }
    });
    const row = db.prepare(
      `SELECT r.*, a.title, a.url, a.image_url, a.status AS app_status,
         (SELECT COUNT(*) FROM app_reports o WHERE o.app_id = r.app_id AND o.status = 'open') AS open_for_app
       FROM app_reports r JOIN apps a ON a.id = r.app_id WHERE r.id = ?`).get(id);
    return { report: reportRow(row), ...(delisted ? { delisted_app_id: delisted } : {}) };
  }

  /** Tell the owner about a new report (setting report_email), fire and forget. */
  async function notifyReport(reportId) {
    const to = getSetting('report_email');
    if (!mailer || typeof to !== 'string' || !to.includes('@')) return { sent: false, reason: 'no_report_email' };
    const r = listReports({ status: 'all', limit: 500 }).find((x) => x.id === reportId);
    if (!r) return { sent: false };
    const text = `Någon har rapporterat en app på Skolappar.\n\n` +
      `App: ${r.app.title}\n${siteUrl}/app/${r.app.slug || r.app.id}\n${r.app.url}\n\n` +
      `Skäl: ${r.reason_name}\n${r.message ? `Meddelande: ${r.message}\n` : ''}${r.email ? `Svar till: ${r.email}\n` : ''}` +
      `Öppna rapporter för appen: ${r.open_reports_for_app}\n\n` +
      `Hantera: ${siteUrl}/admin?tab=reports (eller list_reports / handle_report över MCP)\n\n– Skolappar`;
    try { return await mailer.send({ to, subject: `Rapport: ${r.app.title} – ${r.reason_name}`, text }); } catch { return { sent: false, reason: 'error' }; }
  }


  // ---------- how agents use /mcp (counts per day, nothing about a person) ----------

  /** A short, person-free key for a message: ids, addresses, links and numbers taken out. */
  function plainDetail(text) {
    return String(text || '').split(/(?<=[.!?])\s/)[0]
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
      .replace(/\S+@\S+/g, '<e-post>').replace(/https?:\/\/\S+/g, '<url>').replace(/\d+/g, 'N')
      .slice(0, 100);
  }
  const plainName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9._ -]/g, '').trim().slice(0, 40) || 'okänd';

  /** Count one thing an agent did: kind 'connect' (name = the client) or 'call' (name = the tool). */
  function recordMcp({ role = 'public', client, kind, name = '', outcome = 'ok', detail = '' }) {
    try {
      db.prepare(
        `INSERT INTO mcp_usage_daily (day, role, client, kind, name, outcome, detail, n) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(day, role, client, kind, name, outcome, detail) DO UPDATE SET n = n + 1`
      ).run(now().slice(0, 10), role, plainName(client), kind, String(name).slice(0, 60), outcome, plainDetail(detail));
    } catch { /* counting never stops an agent */ }
  }

  /** The last `days` days of /mcp: clients, tools with errors, tools that do not exist, the path to a submission. */
  function mcpUsage({ days = 30, role } = {}) {
    const from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    const where = `day >= ? ${role ? 'AND role = ?' : ''}`;
    const args = role ? [from, role] : [from];
    const rows = db.prepare(`SELECT * FROM mcp_usage_daily WHERE ${where}`).all(...args);
    const sum = (f) => rows.filter(f).reduce((n, r) => n + r.n, 0);
    const clients = new Map();
    for (const r of rows.filter((r) => r.kind === 'connect')) clients.set(r.client, (clients.get(r.client) || 0) + r.n);
    const tools = new Map();
    for (const r of rows.filter((r) => r.kind === 'call' && r.outcome !== 'unknown_tool')) {
      const t = tools.get(r.name) || { tool: r.name, calls: 0, errors: 0, invalid: 0, messages: new Map() };
      t.calls += r.n;
      if (r.outcome !== 'ok') {
        if (r.outcome === 'invalid') t.invalid += r.n; else t.errors += r.n;
        t.messages.set(r.detail, (t.messages.get(r.detail) || 0) + r.n);
      }
      tools.set(r.name, t);
    }
    // who calls: the client of each call (what it says it is), with the tool it calls most
    const callers = new Map();
    for (const r of rows.filter((r) => r.kind === 'call')) {
      const c = callers.get(r.client) || { client: r.client, calls: 0, tools: new Map() };
      c.calls += r.n;
      c.tools.set(r.name, (c.tools.get(r.name) || 0) + r.n);
      callers.set(r.client, c);
    }
    const unknown = new Map();
    for (const r of rows.filter((r) => r.outcome === 'unknown_tool')) unknown.set(r.name, (unknown.get(r.name) || 0) + r.n);
    const top = (m, k = 5) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k);
    const okCalls = (tool) => sum((r) => r.kind === 'call' && r.name === tool && r.outcome === 'ok');
    return {
      days, from,
      connections: sum((r) => r.kind === 'connect'),
      clients: top(clients, 20).map(([client, n]) => ({ client, connections: n })),
      calls: sum((r) => r.kind === 'call'),
      callers: [...callers.values()].sort((a, b) => b.calls - a.calls).slice(0, 20)
        .map((c) => ({ client: c.client, calls: c.calls, top_tools: top(c.tools, 3).map(([tool, n]) => ({ tool, n })) })),
      tools: [...tools.values()].sort((a, b) => b.calls - a.calls).map((t) => ({
        tool: t.tool, calls: t.calls, errors: t.errors, invalid: t.invalid,
        error_share: t.calls ? Math.round(((t.errors + t.invalid) / t.calls) * 100) / 100 : 0,
        top_messages: top(t.messages, 3).map(([message, n]) => ({ message, n })),
      })),
      unknown_tools: top(unknown, 20).map(([tool, n]) => ({ tool, n })),
      path: ['get_guide', 'check_app', 'submit_app', 'set_my_app_image', 'app_status'].map((tool) => ({ tool, ok: okCalls(tool) })),
      note: 'Antal per dag. Inga argument, adresser eller uppgifter om personer sparas.',
    };
  }

  /**
   * Does Shipholm attest that this e-mail address is verified for the app at this url? (The agent got
   * the attestation from Shipholm's app_attestation.) {ok} or {ok: false, reason}; never throws.
   */
  async function attestedEmail(attestation, { email, url }) {
    if (!attestation) return { ok: false, reason: 'none' };
    if (!shipholm?.configured || !shipholm.verifyAttestation) return { ok: false, reason: 'not_configured' };
    const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
    try {
      const v = await shipholm.verifyAttestation(String(attestation));
      if (!v?.valid) return { ok: false, reason: 'invalid' };
      if (String(v.email || '').toLowerCase() !== String(email || '').trim().toLowerCase()) return { ok: false, reason: 'other_email' };
      if (!(v.urls || []).some((u) => host(u) && host(u) === host(url))) return { ok: false, reason: 'other_app' };
      return { ok: true };
    } catch {
      return { ok: false, reason: 'unreachable' };
    }
  }

  /** Keep the outcome of a check on the app. */
  /** Has this address been confirmed for an app before? (A new app of it needs no confirmation mail.) */
  function emailConfirmed(email) {
    return Boolean(email) && Boolean(db.prepare('SELECT 1 FROM apps WHERE lower(submitter_email) = lower(?) AND email_confirmed = 1 LIMIT 1').get(String(email).trim()));
  }

  function saveCheck(id, result) {
    db.prepare('UPDATE apps SET check_result = ?, check_passed = ?, checked_at = ? WHERE id = ?')
      .run(JSON.stringify(result), result.passed ? 1 : 0, result.checked_at, id);
  }

  /** Listed apps whose saved check is the oldest (never checked first): [{id, url, checked_at}]. */
  function appsToRecheck(limit) {
    return db.prepare(`SELECT id, url, checked_at FROM apps WHERE status IN ('approved','featured')
      ORDER BY checked_at IS NOT NULL, checked_at ASC LIMIT ?`).all(Math.max(0, Math.floor(limit) || 0));
  }

  /** The listed app whose catalogue address is exactly this one (same host and path, no query), or null. */
  function listedAppAtUrl(url) {
    const key = (u) => {
      const x = new URL(u);
      if (x.search || x.hash) return null;
      return `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/+$/, '')}`;
    };
    let want;
    try { want = key(url); } catch { return null; }
    if (!want) return null;
    for (const r of db.prepare(`SELECT id, url FROM apps WHERE status IN ('approved','featured')`).all()) {
      try { if (key(r.url) === want) return r.id; } catch { /* skip */ }
    }
    return null;
  }

  function appRow(r, { admin = false } = {}) {
    const app = {
      id: r.id,
      // the readable address: /app/<slug> (server/slug.mjs)
      slug: r.slug ?? null,
      user_id: r.user_id,
      title: r.title,
      description: r.description,
      long_description: r.long_description,
      url: r.url,
      image_url: r.image_url,
      // a link to the app's source code (https), when its creator gave one
      source_url: r.source_url ?? null,
      status: r.status,
      is_featured: Boolean(r.is_featured),
      upvotes_count: r.upvotes_count,
      comments_count: r.comments_count,
      clicks_count: r.clicks_count,
      delist_reason: r.delist_reason,
      creator_name: r.creator_name,
      profile: personOrNull(r.creator_name),
      // true when the last automatic check of the address found nothing that breaks the build guide
      guide_ok: r.check_passed === 1,
      // what needs the internet while the app is used (AI, reading aloud …), read from its code by the check
      needs_internet: needsInternet(r),
      // the corner the app asked for Kotten, Skolappar's floating home button (<meta name="skolappar:kotten">)
      kotten: checkField(r, 'kotten'),
      // a teacher can pick it on /klass: it loads the snippet and reports its rounds
      class_mode: classMode(r),
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
    if (admin) {
      app.check = checkSummary(r);
      app.origin_url = r.origin_url;
      app.source = r.source;
      app.proposed_change = parseChange(r.proposed_change);
      app.address_note = r.address_note;
      // the repository the catalogue keeps its code in (server/sourcehome.mjs), and why not when it failed
      app.source_home = r.source_home ?? null;
      app.source_note = r.source_note ?? null;
      app.submitter_email = r.submitter_email;
      app.submitter_note = r.submitter_note;
      app.email_confirmed = Boolean(r.email_confirmed);
      app.published_notified_at = r.published_notified_at;
      // the last time it became listed, and who did it (null: before this was kept, or not known)
      app.approved_at = r.approved_at ?? null;
      app.approved_by = r.approved_by ?? null;
      app.terms_version = r.terms_version;
      app.terms_accepted_at = r.terms_accepted_at;
      app.mail = {
        confirm: mailState(r.confirm_mail, r.confirm_mail_at),
        published: mailState(r.published_mail, r.published_mail_at),
      };
    }
    return app;
  }

  /** Attach categories ({id,name,slug,type,icon,color}) to a list of apps. */
  function withCategories(apps) {
    if (!apps.length) return apps;
    const ids = apps.map((a) => a.id);
    const byApp = new Map(ids.map((id) => [id, []]));
    // Chunk to stay well below SQLite's parameter limit.
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const rows = db.prepare(
        `SELECT ac.app_id, c.id, c.name, c.slug, c.type, c.icon, c.color, c.sort_order
         FROM app_categories ac JOIN categories c ON c.id = ac.category_id
         WHERE ac.app_id IN (${placeholders(chunk.length)})
         ORDER BY c.sort_order, c.name`
      ).all(...chunk);
      for (const r of rows) {
        byApp.get(r.app_id).push({ id: r.id, name: r.name, slug: r.slug, type: r.type, icon: r.icon, color: r.color });
      }
    }
    for (const app of apps) app.categories = byApp.get(app.id) || [];
    return withCurriculum(apps);
  }

  /** Attach the points of Lgr22 an app trains ({id, subject_name, stage, area, text}); ids no longer in the data are left out. */
  function withCurriculum(apps) {
    const byApp = new Map(apps.map((a) => [a.id, []]));
    const ids = [...byApp.keys()];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const rows = db.prepare(`SELECT app_id, point_id FROM app_curriculum WHERE app_id IN (${placeholders(chunk.length)}) ORDER BY point_id`).all(...chunk);
      for (const r of rows) {
        const point = curriculum?.point(r.point_id);
        if (point) byApp.get(r.app_id).push(point);
      }
    }
    for (const app of apps) app.curriculum = byApp.get(app.id) || [];
    return apps;
  }

  /** Replace the points of Lgr22 an app trains. Returns the ids that are not in the curriculum (not stored). */
  function setCurriculum(appId, pointIds) {
    const { known, unknown } = curriculum ? curriculum.sort(pointIds) : { known: [], unknown: pointIds };
    transaction(db, () => {
      db.prepare('DELETE FROM app_curriculum WHERE app_id = ?').run(appId);
      const add = db.prepare('INSERT INTO app_curriculum (app_id, point_id) VALUES (?, ?)');
      for (const id of known) add.run(appId, id);
    });
    return unknown;
  }

  /** The areas of Lgr22 that listed apps train, with the number of apps: what the site's filter offers. */
  function curriculumUsed() {
    const rows = db.prepare(
      `SELECT ac.point_id, ac.app_id FROM app_curriculum ac JOIN apps a ON a.id = ac.app_id WHERE a.status IN ('approved','featured')`
    ).all();
    const byArea = new Map();
    for (const r of rows) {
      const point = curriculum?.point(r.point_id);
      if (!point) continue;
      if (!byArea.has(point.area_id)) byArea.set(point.area_id, new Set());
      byArea.get(point.area_id).add(r.app_id);
    }
    return [...byArea].map(([id, apps]) => ({ ...curriculum.area(id), apps: apps.size }))
      .sort((a, b) => a.subject_name.localeCompare(b.subject_name, 'sv') || a.id.localeCompare(b.id));
  }

  const SORTS = {
    newest: 'created_at DESC',
    popular: 'upvotes_count DESC, clicks_count DESC, created_at DESC',
    comments: 'comments_count DESC, created_at DESC',
    clicks: 'clicks_count DESC, created_at DESC',
    oldest: 'created_at ASC',
  };

  // ---------- the recommended order ----------
  // One score per app, the same for every visitor (nothing about the visitor goes in):
  // played now (opens in 7 days), liked, children stay (finished rounds and minutes from the
  // snippet; neutral without it), new (fading over 14 days), lifted by us (featured), and a small
  // shake seeded by the date so near-equal apps change places from day to day.
  // Week one (2026-12-01): finished rounds are pulled toward neutral by `prior` imagined rounds, so
  // five rounds no longer count as much as fifty, and an app that reports more finished rounds than
  // started ones (`round_done` without `round_start`) is neutral rather than perfect. Opens weigh a
  // little more, newness a little less – 30 new apps in a week otherwise pushed played ones down.
  const RANK = { opens: 1.2, likes: 0.4, stay: 0.7, fresh: 0.7, featured: 0.5, shake: 0.15, freshDays: 14, enough: 5, prior: 5, overDone: 1.2 };

  function rankScores(rows) {
    const day = now().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const monthAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    const opens = new Map(db.prepare('SELECT app_id, COUNT(*) AS n FROM app_open_events WHERE opened_at >= ? GROUP BY app_id').all(weekAgo).map((r) => [r.app_id, r.n]));
    const ev = new Map();
    for (const r of db.prepare('SELECT app_id, event, SUM(n) AS n, SUM(total) AS total FROM app_events_daily WHERE day >= ? AND event IN (\'round_start\', \'round_done\', \'play_seconds\') GROUP BY app_id, event').all(monthAgo)) {
      if (!ev.has(r.app_id)) ev.set(r.app_id, {});
      ev.get(r.app_id)[r.event] = r;
    }
    const maxOpens = Math.log1p(Math.max(1, ...opens.values()));
    const maxLikes = Math.log1p(Math.max(1, ...rows.map((r) => r.upvotes_count || 0)));
    const scores = new Map();
    for (const r of rows) {
      const e = ev.get(r.id) || {};
      const parts = [];
      const started = e.round_start?.n || 0, done = e.round_done?.n || 0;
      if (started >= RANK.enough && done <= started * RANK.overDone) parts.push(Math.min(1, (done + RANK.prior * 0.5) / (started + RANK.prior)));
      if ((e.play_seconds?.n || 0) >= RANK.enough) parts.push(Math.min(1, e.play_seconds.total / e.play_seconds.n / 600));
      const stay = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0.5;
      const ageDays = (Date.now() - Date.parse(r.created_at || 0)) / 86400000;
      const fresh = Number.isFinite(ageDays) ? Math.max(0, 1 - ageDays / RANK.freshDays) : 0;
      const featured = r.status === 'featured' || r.is_featured ? 1 : 0;
      const shake = createHash('sha256').update(`${day}:${r.id}`).digest().readUInt32BE(0) / 0xffffffff;
      scores.set(r.id,
        RANK.opens * (Math.log1p(opens.get(r.id) || 0) / maxOpens)
        + RANK.likes * (Math.log1p(r.upvotes_count || 0) / maxLikes)
        + RANK.stay * stay + RANK.fresh * fresh + RANK.featured * featured + RANK.shake * shake);
    }
    return scores;
  }

  function listPublicApps({ search, subjects, ages, types, curriculumArea, classOnly = false, sort = 'newest' } = {}) {
    const where = [`status IN ('approved','featured')`];
    const params = [];
    let rows = db.prepare(`SELECT * FROM apps WHERE ${where.join(' AND ')} ORDER BY ${SORTS[sort] || SORTS.newest}`).all(...params);
    if (sort === 'recommended') {
      const score = rankScores(rows);
      rows = rows.sort((a, b) => score.get(b.id) - score.get(a.id));
    }
    let apps = withCategories(rows.map((r) => appRow(r)));
    const filterBy = (type, slugs) => {
      if (!slugs?.length) return;
      apps = apps.filter((a) => a.categories.some((c) => c.type === type && slugs.includes(c.slug)));
    };
    filterBy('subject', subjects);
    filterBy('age', ages);
    filterBy('app_type', types);
    if (curriculumArea) apps = apps.filter((a) => a.curriculum.some((p) => p.area_id === curriculumArea || p.id === curriculumArea));
    if (classOnly) apps = apps.filter((a) => a.class_mode);
    if (search) apps = searchApps(apps, search);
    return apps;
  }

  const searchApps = createSearch(curriculum);

  /** A search on the site that found nothing: the words, counted per day – nothing about who searched. */
  function recordSearchMiss(q) {
    const term = fold(q).replace(/\s+/g, ' ').trim();
    if (term.length < 3 || term.length > 40 || /@|https?:|\d{4,}/.test(term)) return false;
    db.prepare(`INSERT INTO search_misses (day, term, n) VALUES (?, ?, 1) ON CONFLICT(day, term) DO UPDATE SET n = n + 1`).run(now().slice(0, 10), term);
    return true;
  }

  /** The words searched for without a hit in the last `days` days, most often first. */
  function searchMisses({ days = 30, limit = 50 } = {}) {
    const from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    const terms = db.prepare(`SELECT term, SUM(n) AS n, MAX(day) AS last FROM search_misses WHERE day >= ? GROUP BY term ORDER BY n DESC, last DESC LIMIT ?`).all(from, limit);
    return { days, from, terms };
  }

  function adminAppsWhere({ status, search } = {}) {
    const where = [];
    const params = [];
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (search) {
      where.push(`(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\')`);
      params.push(likeEscape(search), likeEscape(search), likeEscape(search));
    }
    return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
  }

  /** How many apps listAdminApps would return without a limit. */
  function countAdminApps(filter = {}) {
    const { sql, params } = adminAppsWhere(filter);
    return db.prepare(`SELECT COUNT(*) AS n FROM apps ${sql}`).get(...params).n;
  }

  function listAdminApps({ status, search, limit = 1000, offset = 0, order_by = 'created_at' } = {}) {
    const { sql, params } = adminAppsWhere({ status, search });
    const order = ['created_at', 'upvotes_count', 'clicks_count', 'comments_count', 'title'].includes(order_by) ? order_by : 'created_at';
    const dir = order === 'title' ? 'ASC' : 'DESC';
    // id breaks ties, so pages never repeat or skip an app
    const rows = db.prepare(
      `SELECT * FROM apps ${sql} ORDER BY ${order} ${dir}, id ASC LIMIT ? OFFSET ?`
    ).all(...params, limit, offset);
    return withCategories(rows.map((r) => appRow(r, { admin: true })));
  }

  function getApp(ref, { admin = false } = {}) {
    const r = db.prepare('SELECT * FROM apps WHERE id = ?').get(appIdOf(ref));
    if (!r) return null;
    if (!admin && !PUBLIC_STATUSES.includes(r.status)) return null;
    return withCategories([appRow(r, { admin })])[0];
  }

  function topApps(limit = 5) {
    const rows = db.prepare(
      `SELECT * FROM apps WHERE status IN ('approved','featured') ORDER BY clicks_count DESC LIMIT 6`
    ).all();
    // with categories: the cards frame the image in the colour of the app's subject
    return withCategories(rows
      .map((r) => {
        const a = appRow(r);
        return { ...a, score: (a.clicks_count || 0) + (a.upvotes_count || 0) * 2 };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit));
  }

  function recentApps(limit = 6) {
    return withCategories(db.prepare(
      `SELECT * FROM apps WHERE status IN ('approved','featured') ORDER BY created_at DESC LIMIT ?`
    ).all(limit).map((r) => appRow(r)));
  }

  /** Up to 4 public apps sharing the most (non-device) categories with the app. */
  // "Liknande appar": apps that share categories with this one, in the start page's order (what is
  // played, liked and finished) – how close an app is still counts most (RELATED_CLOSE per shared
  // category, against the score's 3.65 at most), so a played app of another subject never wins.
  const RELATED_CLOSE = 1.5;
  function relatedApps(id, limit = 4) {
    const candidates = db.prepare(
      `SELECT a.*, COUNT(*) AS shared
       FROM app_categories mine
       JOIN categories c ON c.id = mine.category_id AND c.type <> 'device'
       JOIN app_categories other ON other.category_id = mine.category_id AND other.app_id <> mine.app_id
       JOIN apps a ON a.id = other.app_id AND a.status IN ('approved','featured')
       WHERE mine.app_id = ?
       GROUP BY a.id`
    ).all(id);
    const scores = rankScores(candidates);
    const value = (r) => RELATED_CLOSE * r.shared + (scores.get(r.id) || 0);
    const rows = candidates.sort((a, b) => value(b) - value(a) || String(b.created_at).localeCompare(String(a.created_at))).slice(0, limit);
    return withCategories(rows.map((r) => appRow(r))).map((a) => ({
      id: a.id, slug: a.slug, title: a.title, description: a.description, image_url: a.image_url, url: a.url,
      categories: a.categories.filter((c) => c.type !== 'device').map((c) => ({ id: c.id, name: c.name, icon: c.icon, slug: c.slug, type: c.type })),
    }));
  }

  function setAppCategories(appId, categoryIds) {
    db.prepare('DELETE FROM app_categories WHERE app_id = ?').run(appId);
    const exists = db.prepare('SELECT 1 FROM categories WHERE id = ?');
    const insert = db.prepare('INSERT OR IGNORE INTO app_categories (app_id, category_id) VALUES (?, ?)');
    const unknown = [];
    for (const cid of new Set(categoryIds)) {
      if (exists.get(cid)) insert.run(appId, cid);
      else unknown.push(cid);
    }
    return unknown;
  }

  const APP_FIELDS = ['title', 'description', 'long_description', 'url', 'image_url', 'source_url', 'status', 'is_featured',
    'delist_reason', 'creator_name', 'user_id'];

  /** Gives every app without one its readable address (/app/<slug>); a slug, once set, never changes. */
  function fillSlugs() {
    const taken = (slug) => Boolean(db.prepare('SELECT 1 FROM apps WHERE slug = ?').get(slug));
    const set = db.prepare('UPDATE apps SET slug = ? WHERE id = ?');
    for (const r of db.prepare('SELECT id, title, url, origin_url FROM apps WHERE slug IS NULL ORDER BY created_at, id').all()) {
      set.run(freeSlug(wantedSlug({ title: r.title, url: [r.url, r.origin_url] }), taken), r.id);
    }
  }

  /** An app's id from its id or its slug (null when neither is known). */
  function appIdOf(ref) {
    if (!ref) return null;
    if (isUuidLike(ref)) return ref;
    return db.prepare('SELECT id FROM apps WHERE slug = ?').get(String(ref).toLowerCase())?.id || null;
  }

  /**
   * Add an app as an admin. `by` names who did it (e.g. "admin-nyckeln (MCP, claude-code)"); an app
   * listed at once counts as approved then, by them.
   */
  function createApp(fields, categoryIds, by = null) {
    const id = randomUUID();
    const t = now();
    const status = fields.status || 'approved';
    const listed = PUBLIC_STATUSES.includes(status);
    return transaction(db, () => {
      db.prepare(
        `INSERT INTO apps (id, user_id, creator_name, title, description, long_description, url, image_url, source_url,
           status, is_featured, approved_at, approved_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, nul(fields.user_id), nul(fields.creator_name), fields.title, fields.description ?? '',
        nul(fields.long_description), fields.url, nul(fields.image_url), nul(fields.source_url), status,
        bool(fields.is_featured), listed ? t : null, listed ? nul(by) : null, t, t);
      fillSlugs();
      const unknown = categoryIds?.length ? setAppCategories(id, categoryIds) : [];
      return { app: getApp(id, { admin: true }), unknown_category_ids: unknown };
    });
  }

  /**
   * Update an app. `patch` may hold any of APP_FIELDS; categoryIds (if given)
   * replaces all categories. Sends the "published" mail when a submission is
   * approved for the first time. When the app becomes listed (approved or featured from any
   * other status) approved_at and approved_by are set: now, and `by` (who did it; null = not known).
   */
  function updateApp(id, patch, categoryIds, by = null) {
    const before = db.prepare('SELECT * FROM apps WHERE id = ?').get(id);
    if (!before) return null;
    const fields = { ...patch };
    // the reason belongs to delisted and needs_work: it is what the creator's agent reads in app_status
    if (fields.status && !['delisted', 'needs_work'].includes(fields.status) && fields.delist_reason === undefined) fields.delist_reason = null;
    if (fields.is_featured !== undefined) fields.is_featured = bool(fields.is_featured);
    const sets = APP_FIELDS.filter((f) => fields[f] !== undefined);
    let unknown = [];
    transaction(db, () => {
      // an address set by an admin counts as confirmed (the admin vouches for it); null removes it
      if (fields.submitter_email !== undefined) {
        const email = fields.submitter_email ? String(fields.submitter_email).trim() : null;
        db.prepare('UPDATE apps SET submitter_email = ?, email_confirmed = ?, updated_at = ? WHERE id = ?').run(email, email ? 1 : 0, now(), id);
      }
      if (sets.length) {
        db.prepare(`UPDATE apps SET ${sets.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
          .run(...sets.map((f) => nul(fields[f])), now(), id);
      }
      if (PUBLIC_STATUSES.includes(fields.status) && !PUBLIC_STATUSES.includes(before.status)) {
        db.prepare('UPDATE apps SET approved_at = ?, approved_by = ? WHERE id = ?').run(now(), nul(by), id);
      }
      if (categoryIds) {
        unknown = setAppCategories(id, categoryIds);
        if (!sets.length) db.prepare('UPDATE apps SET updated_at = ? WHERE id = ?').run(now(), id);
      }
    });
    const after = db.prepare('SELECT * FROM apps WHERE id = ?').get(id);
    maybeNotifyPublished(after, before.status);
    maybeNotifyNeedsWork(after, before);
    return { app: getApp(id, { admin: true }), unknown_category_ids: unknown };
  }

  // Names under skolappar.org that are never given to an app, whatever it is called on Shipholm.
  const RESERVED_LABELS = new Set(['www', 'api', 'admin', 'app', 'apps', 'mail', 'mcp', 'bygg', 'starter', 'skills', 'images', 'cf-bounce',
    'hermes', 'marre', 'skolappar', 'login', 'konto', 'help', 'hjalp', 'status', 'docs', 'blog', 'test', 'dev', 'staging', 'cdn', 'static']);

  /**
   * Make the app's address match its place in the catalogue. An app on Shipholm that is listed
   * gets <name>.skolappar.org; when it leaves the catalogue it goes back to the address it came
   * with. Safe to call at any time and more than once. Returns {url, changed, note}.
   */
  async function syncAddress(id) {
    const out = await syncAddressOnly(id);
    if (out) await syncSource(id);
    return out;
  }

  /**
   * The catalogue keeps a listed app's code (server/sourcehome.mjs): at approval Shipholm makes
   * github.com/<SOURCE_HOME_ORG>/<name> from the newest version its owner offered, and the app's
   * link to its code points there; when it leaves, the repository is archived. An app whose owner
   * did not offer the code, or whose code is in the organisation already, is left as it is. A
   * failure never stops the approval: source_note says why for the reviewer, and retrySources tries
   * again every hour. An answer that came too late (the call is given up after a minute, Shipholm goes
   * on) is found then: Shipholm says which repository it made.
   */
  async function syncSource(id) {
    const org = shipholm?.sourceOrg;
    if (!org || !shipholm.configured) return null;
    const r = db.prepare('SELECT id, title, description, slug, url, status, origin_url, source_url, source_home, source_note FROM apps WHERE id = ?').get(id);
    if (!r) return null;
    const live = PUBLIC_STATUSES.includes(r.status);
    if (!live) return r.source_home || r.source_note ? releaseSource(id) : null;
    if (r.source_home) return null;
    const label = shipholm.labelOf(r.origin_url || r.url);
    if (!label || RESERVED_LABELS.has(label) || inOrganisation(r.source_url, org)) return null;
    const repository = homeRepository(org, label);
    const readme = sourceReadme({ title: r.title, description: r.description, playUrl: r.url,
      pageUrl: `${siteUrl}/app/${r.slug || r.id}`, siteUrl });
    const keep = (home, url) => {
      db.prepare('UPDATE apps SET source_home = ?, source_url = ?, source_note = NULL, updated_at = ? WHERE id = ?').run(home, url, now(), id);
      return { repository: home, url };
    };
    try {
      const out = await shipholm.adoptSource(label, repository, readme);
      return keep(repository, out?.url || `https://github.com/${repository}`);
    } catch (err) {
      // made by an earlier call whose answer never came: it is ours already
      const made = homeAlready(err.message);
      if (made && inOrganisation(`https://github.com/${made}`, org)) return keep(made, `https://github.com/${made}`);
      // most owners have not offered their code: that is no fault, and nothing to note
      const quiet = /has not offered/i.test(err.message);
      if (!quiet) log.warn?.(`source for ${id}: ${err.message}`);
      db.prepare('UPDATE apps SET source_note = ? WHERE id = ?').run(quiet ? null : `Koden kunde inte sparas i ${repository}: ${err.message}`, id);
      return null;
    }
  }

  /**
   * The app leaves the catalogue (or is deleted): its repository is archived, its link kept – it
   * stays readable. Asked for an app with only a note too: its repository may have been made by a
   * call whose answer never came.
   */
  async function releaseSource(id) {
    const r = db.prepare('SELECT origin_url, url, source_home, source_note FROM apps WHERE id = ?').get(id);
    if (!r?.source_home && !r?.source_note) return null;
    const label = shipholm?.labelOf(r.origin_url || r.url) || r.source_home?.split('/')[1];
    const repository = r.source_home || homeRepository(shipholm?.sourceOrg, label);
    const gone = () => db.prepare('UPDATE apps SET source_home = NULL, source_note = NULL WHERE id = ?').run(id);
    try {
      if (shipholm?.configured && label) await shipholm.releaseSource(label);
      gone();
    } catch (err) {
      if (keepsNothing(err.message)) gone();        // let go already, or never made
      else {
        log.warn?.(`source for ${id}: ${err.message}`);
        db.prepare('UPDATE apps SET source_note = ? WHERE id = ?').run(`${repository || 'Koden'} kunde inte arkiveras: ${err.message}`, id);
      }
    }
    return { repository, released: true };
  }

  /**
   * The apps whose code could not be kept or let go (source_note) are tried again, a few an hour. Not
   * those that are gone from Shipholm: there is nothing left to ask about. Returns how many were tried.
   */
  async function retrySources(limit = 5) {
    if (!shipholm?.sourceOrg || !shipholm.configured) return 0;
    const ids = db.prepare("SELECT id FROM apps WHERE source_note IS NOT NULL AND source_note NOT LIKE '%no app answers at%' ORDER BY RANDOM() LIMIT ?").all(limit);
    for (const { id } of ids) await syncSource(id);
    return ids.length;
  }

  async function syncAddressOnly(id) {
    const r = db.prepare('SELECT id, url, status, origin_url FROM apps WHERE id = ?').get(id);
    if (!r) return null;
    const live = PUBLIC_STATUSES.includes(r.status);
    const note = (text) => { db.prepare('UPDATE apps SET address_note = ? WHERE id = ?').run(text, id); return { url: r.url, changed: false, note: text }; };
    if (live && !r.origin_url) {
      const label = shipholm?.labelOf(r.url);
      if (!label) return { url: r.url, changed: false, note: null };          // not on Shipholm: its own address stays
      if (!shipholm.configured) return note('Ingen skolappar-adress: SHIPHOLM_API_KEY är inte satt.');
      if (RESERVED_LABELS.has(label)) return note(`Ingen skolappar-adress: namnet "${label}" är reserverat.`);
      try {
        await shipholm.grant(label);
      } catch (err) {
        log.warn?.(`address for ${id}: ${err.message}`);
        return note(`Ingen skolappar-adress: ${err.message}`);
      }
      const url = `https://${label}.${shipholm.ownDomain}/`;
      db.prepare('UPDATE apps SET origin_url = url, url = ?, address_note = NULL, updated_at = ? WHERE id = ?').run(url, now(), id);
      return { url, changed: true, note: null };
    }
    if (!live && r.origin_url) return releaseAddress(id);
    return { url: r.url, changed: false, note: null };
  }

  /** Take the skolappar address back (before an app is deleted, or when it leaves the catalogue). */
  async function releaseAddress(id) {
    await releaseSource(id);
    const r = db.prepare('SELECT url, origin_url FROM apps WHERE id = ?').get(id);
    if (!r?.origin_url) return r ? { url: r.url, changed: false, note: null } : null;
    const label = shipholm?.labelOf(r.origin_url);
    let failed = null;
    try {
      // under the domain of the address it has (the catalogue's own, or the one it was given under
      // before ADDRESS_DOMAIN changed; Shipholm takes back the name under both when a domain has moved)
      const given = (() => { try { return new URL(r.url).hostname.split('.').slice(1).join('.'); } catch { return undefined; } })();
      if (label && shipholm.configured) await shipholm.revoke(label, given || undefined);
    } catch (err) {
      // the catalogue stops using the address either way; the note tells the reviewer it may still answer
      failed = `Adressen ${r.url} kunde inte tas tillbaka hos Shipholm: ${err.message}`;
      log.warn?.(`address for ${id}: ${err.message}`);
    }
    db.prepare('UPDATE apps SET url = origin_url, origin_url = NULL, address_note = ?, updated_at = ? WHERE id = ?').run(failed, now(), id);
    return { url: r.origin_url, changed: true, note: failed };
  }

  /**
   * A reviewer asked for improvements: tell the creator once per request (a new reason is a new
   * request), with the reason and what their agent does next. Only to a confirmed address.
   */
  function maybeNotifyNeedsWork(row, before) {
    if (row.status !== 'needs_work') return;
    if (before.status === 'needs_work' && before.delist_reason === row.delist_reason) return;
    if (!row.submitter_email || !row.email_confirmed || !mailer) return;
    const ref = `${row.id}:${row.updated_at}`;
    const mail = render(mailing('forbattras'), { ...appVars(row), orsak: row.delist_reason || 'Granskaren skrev ingen orsak – fråga oss gärna genom att svara på mejlet.' });
    mailer.send({ to: row.submitter_email, ...mail })
      .then((r) => logSend('forbattras', ref, row.submitter_email, row.id, mail.subject, r.sent ? 'sent' : `failed:${r.reason || 'error'}`))
      .catch(() => logSend('forbattras', ref, row.submitter_email, row.id, mail.subject, 'failed:error'));
  }

  function maybeNotifyPublished(row, previousStatus) {
    if (!PUBLIC_STATUSES.includes(row.status) || PUBLIC_STATUSES.includes(previousStatus)) return;
    if (!row.submitter_email || !row.email_confirmed || row.published_notified_at) return;
    db.prepare('UPDATE apps SET published_notified_at = ? WHERE id = ?').run(now(), row.id);
    sendMail(row, 'published').catch(() => {});
  }

  // ---------- submission mails ----------

  const MAIL_KINDS = {
    confirm: (row) => confirmSubmissionMail({ siteUrl, token: row.confirm_token }),
    published: (row) => render(mailing('godkand'), appVars(row)),
  };

  /** Send one of the submission mails and remember the outcome on the app. */
  async function sendMail(row, kind) {
    if (!mailer) return { sent: false, reason: 'not_configured' };
    let result;
    try {
      result = await mailer.send({ to: row.submitter_email, ...MAIL_KINDS[kind](row) });
    } catch {
      result = { sent: false, reason: 'error' };
    }
    const value = result.sent ? 'sent' : result.reason === 'not_configured' ? 'not_configured' : `failed:${result.reason || 'error'}`;
    db.prepare(`UPDATE apps SET ${kind}_mail = ?, ${kind}_mail_at = ? WHERE id = ?`).run(value, now(), row.id);
    if (kind === 'published') logSend('godkand', row.id, row.submitter_email, row.id, MAIL_KINDS.published(row).subject, value, { replace: true });
    return result;
  }

  /** Why a mail cannot be (re)sent for this app, or null when it can. */
  function mailBlocker(row, kind) {
    if (!row.submitter_email) return 'no_submitter_email';
    if (kind === 'confirm') {
      if (row.email_confirmed) return 'already_confirmed';
      if (!row.confirm_token) return 'no_confirm_token';
    } else {
      if (!row.email_confirmed) return 'email_not_confirmed';
      if (!PUBLIC_STATUSES.includes(row.status)) return 'not_published';
    }
    return null;
  }

  /** Send the confirmation mail for a new submission (fire and forget from the API). */
  function sendConfirmation(id) {
    const row = db.prepare('SELECT * FROM apps WHERE id = ?').get(id);
    if (!row || mailBlocker(row, 'confirm')) return Promise.resolve({ sent: false, reason: 'not_applicable' });
    // one confirmation mail per address and day: an agent that submits several apps in a row sends
    // one mail, and its link confirms them all (confirmEmail)
    const recent = db.prepare(
      `SELECT 1 FROM apps WHERE lower(submitter_email) = lower(?) AND id <> ? AND email_confirmed = 0
         AND confirm_mail = 'sent' AND confirm_mail_at >= ? LIMIT 1`
    ).get(row.submitter_email, row.id, new Date(Date.now() - 86400000).toISOString());
    if (recent) return Promise.resolve({ sent: false, reason: 'recent_confirmation' });
    return sendMail(row, 'confirm');
  }

  /** Admin: send a submission mail again. null = no such app; {error} = not applicable. */
  async function resendMail(id, kind) {
    if (!MAIL_KINDS[kind]) return { error: 'unknown_kind' };
    const row = db.prepare('SELECT * FROM apps WHERE id = ?').get(id);
    if (!row) return null;
    const blocker = mailBlocker(row, kind);
    if (blocker) return { error: blocker };
    if (kind === 'published' && !row.published_notified_at) {
      db.prepare('UPDATE apps SET published_notified_at = ? WHERE id = ?').run(now(), id);
    }
    const result = await sendMail(row, kind);
    return { result, app: getApp(id, { admin: true }) };
  }

  function deleteApp(id) {
    return db.prepare('DELETE FROM apps WHERE id = ?').run(id).changes > 0;
  }

  /** increment_clicks: only public apps count; every open is also logged as an event. */
  function trackClick(id) {
    return transaction(db, () => {
      const changed = db.prepare(
        `UPDATE apps SET clicks_count = clicks_count + 1 WHERE id = ? AND status IN ('approved','featured')`
      ).run(id).changes;
      if (changed) db.prepare('INSERT INTO app_open_events (app_id, opened_at) VALUES (?, ?)').run(id, now());
      return changed > 0;
    });
  }

  // ---------- submissions ----------

  /**
   * A new suggestion, waiting for review. From the form: url and email. From an agent (MCP
   * submit_app): also the creator's first name, categories and the hash of the app's own key.
   */
  function createSubmission({ url, email, title, description, long_description, source_url, note, creator_name, categoryIds, keyHash, source = null, emailVerified = false, termsVersion = null }) {
    const id = randomUUID();
    const token = randomBytes(24).toString('base64url');
    const t = now();
    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname.replace(/^www\./, '');
    } catch { /* keep url */ }
    // an address already confirmed on another app (or vouched for by an admin) needs no new confirmation
    const known = !emailVerified && email
      && Boolean(db.prepare('SELECT 1 FROM apps WHERE lower(submitter_email) = lower(?) AND email_confirmed = 1 LIMIT 1').get(String(email).trim()));
    emailVerified = emailVerified || known;
    return transaction(db, () => {
      db.prepare(
        `INSERT INTO apps (id, title, description, long_description, url, source_url, status, creator_name, submitter_email, submitter_note,
           email_confirmed, confirm_token, app_key_hash, source, terms_version, terms_accepted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, title || fallbackTitle, description || '', nul(long_description), url, nul(source_url), nul(creator_name), email, nul(note),
        emailVerified ? 1 : 0, token, nul(keyHash), nul(source), nul(termsVersion), termsVersion ? t : null, t, t);
      fillSlugs();
      const unknown = categoryIds?.length ? setAppCategories(id, categoryIds) : [];
      return { id, token, unknown_category_ids: unknown, already_confirmed: Boolean(known) };
    });
  }

  /** Is this the key that submit_app handed out for the app? Constant-time on the hashes. */
  function appKeyMatches(id, key) {
    const row = db.prepare('SELECT app_key_hash FROM apps WHERE id = ?').get(id);
    if (!row?.app_key_hash || typeof key !== 'string' || !key) return false;
    const given = createHash('sha256').update(key).digest();
    return timingSafeEqual(given, Buffer.from(row.app_key_hash, 'hex'));
  }

  /** Is a public app already listed at this address? */
  function listedAt(url) {
    return db.prepare(`SELECT id FROM apps WHERE (url = ? OR origin_url = ?) AND status IN ('approved','featured') LIMIT 1`).get(url, url)?.id || null;
  }

  const NEEDS_WORK_NEXT = 'Granskaren vill att appen blir bättre innan den kommer in i katalogen – reason säger vad. ' +
    'Rätta det i appen på dess adress, kör check_app och anropa sedan update_my_app med id och app_key (med eller utan ändrade fält): ' +
    'då går appen tillbaka till granskning. Tappad nyckel: recover_app_keys.';

  /** An app at this address that a reviewer sent back for improvements: {id, title, reason}, or null. */
  function needsWorkAt(url) {
    const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return null; } })();
    if (!host) return null;
    for (const r of db.prepare(`SELECT id, title, url, origin_url, delist_reason FROM apps WHERE status = 'needs_work'`).all()) {
      for (const u of [r.url, r.origin_url]) {
        try { if (u && new URL(u).hostname.toLowerCase() === host) return { id: r.id, title: r.title, reason: r.delist_reason || null }; } catch { /* skip */ }
      }
    }
    return null;
  }

  /** Where a submitted app is in the review – open to anyone who has its id, nothing about the submitter. */
  function appStatus(id) {
    const r = db.prepare('SELECT id, slug, title, url, status, email_confirmed, delist_reason, created_at, updated_at, check_result, check_passed, checked_at, proposed_change, change_note FROM apps WHERE id = ?').get(id);
    if (!r) return null;
    const live = PUBLIC_STATUSES.includes(r.status);
    return {
      id: r.id, title: r.title, url: r.url, status: r.status, status_text: STATUS_TEXT[r.status] || null, published: live,
      email_confirmed: Boolean(r.email_confirmed),
      page: live ? `${siteUrl}/app/${r.slug || r.id}` : null,
      reason: live ? null : r.delist_reason || null,
      ...(r.status === 'needs_work' ? { next: NEEDS_WORK_NEXT } : {}),
      check: checkSummary(r),
      // a change to a listed app waits for review; the listed version stays until then
      change: r.proposed_change ? { waiting: true, fields: Object.keys(parseChange(r.proposed_change)?.fields || {}), at: parseChange(r.proposed_change)?.at }
        : r.change_note ? { waiting: false, reason: r.change_note } : null,
      submitted_at: r.created_at, updated_at: r.updated_at,
    };
  }

  /** How a public app is used: opens and likes as plain counts, never anything about a visitor. */
  function appStats(id) {
    const r = db.prepare(`SELECT id, slug, title, clicks_count, upvotes_count FROM apps WHERE id = ? AND status IN ('approved','featured')`).get(id);
    if (!r) return null;
    const end = new Date();
    const dayStart = (back) => new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - back)).toISOString();
    const opensSince = (from) => db.prepare('SELECT COUNT(*) AS n FROM app_open_events WHERE app_id = ? AND opened_at >= ?').get(id, from).n;
    const days = new Map(
      db.prepare('SELECT substr(opened_at, 1, 10) AS day, COUNT(*) AS n FROM app_open_events WHERE app_id = ? AND opened_at >= ? GROUP BY day')
        .all(id, dayStart(29)).map((d) => [d.day, d.n])
    );
    const daily = [];
    for (let back = 29; back >= 0; back--) {
      const day = dayStart(back).slice(0, 10);
      daily.push({ date: day, opens: days.get(day) || 0 });
    }
    const subject = db.prepare(
      `SELECT c.id, c.name FROM app_categories ac JOIN categories c ON c.id = ac.category_id
       WHERE ac.app_id = ? AND c.type = 'subject' ORDER BY c.sort_order LIMIT 1`
    ).get(id);
    let rank = null;
    if (subject) {
      const peers = db.prepare(
        `SELECT a.clicks_count AS n FROM apps a JOIN app_categories ac ON ac.app_id = a.id
         WHERE ac.category_id = ? AND a.status IN ('approved','featured')`
      ).all(subject.id);
      rank = { subject: subject.name, place: 1 + peers.filter((p) => p.n > r.clicks_count).length, of: peers.length };
    }
    return {
      id: r.id, title: r.title, page: `${siteUrl}/app/${r.slug || r.id}`,
      opens: { today: opensSince(dayStart(0)), last_7_days: opensSince(dayStart(6)), last_30_days: opensSince(dayStart(29)), total: r.clicks_count || 0 },
      likes: r.upvotes_count || 0,
      in_app: inAppStats(r.id),
      rank_in_subject: rank,
      daily,
      timezone: 'UTC',
      tracking_since: TRACKING_SINCE,
    };
  }

  /**
   * Admin: vouch for an address – every app submitted with it counts as confirmed, as if the link
   * in the confirmation mail had been opened. Sends nothing. The number of apps changed.
   */
  function confirmAddress(email) {
    return db.prepare('UPDATE apps SET email_confirmed = 1 WHERE lower(submitter_email) = lower(?) AND email_confirmed = 0').run(String(email || '').trim()).changes;
  }

  function confirmEmail(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return false;
    const r = db.prepare('SELECT id, submitter_email FROM apps WHERE confirm_token = ?').get(token);
    if (!r) return false;
    // the address is now proven: every app submitted with it counts as confirmed
    if (r.submitter_email) db.prepare('UPDATE apps SET email_confirmed = 1 WHERE lower(submitter_email) = lower(?)').run(r.submitter_email);
    else db.prepare('UPDATE apps SET email_confirmed = 1 WHERE id = ?').run(r.id);
    return true;
  }

  // ---------- upvotes ----------

  function toggleUpvote(kind, targetId, voterId) {
    const table = kind === 'idea' ? 'idea_upvotes' : 'app_upvotes';
    const col = kind === 'idea' ? 'idea_id' : 'app_id';
    const parent = kind === 'idea' ? 'ideas' : 'apps';
    const hash = voterHash(voterId);
    return transaction(db, () => {
      const target = kind === 'idea'
        ? db.prepare('SELECT id FROM ideas WHERE id = ?').get(targetId)
        : db.prepare(`SELECT id FROM apps WHERE id = ? AND status IN ('approved','featured')`).get(targetId);
      if (!target) return null;
      const removed = db.prepare(`DELETE FROM ${table} WHERE ${col} = ? AND voter_hash = ?`).run(targetId, hash).changes;
      let upvoted;
      if (removed) {
        db.prepare(`UPDATE ${parent} SET upvotes_count = MAX(upvotes_count - 1, 0) WHERE id = ?`).run(targetId);
        upvoted = false;
      } else {
        db.prepare(`INSERT INTO ${table} (${col}, voter_hash, created_at) VALUES (?, ?, ?)`).run(targetId, hash, now());
        db.prepare(`UPDATE ${parent} SET upvotes_count = upvotes_count + 1 WHERE id = ?`).run(targetId);
        upvoted = true;
      }
      const { upvotes_count } = db.prepare(`SELECT upvotes_count FROM ${parent} WHERE id = ?`).get(targetId);
      return { upvoted, upvotes_count };
    });
  }

  function myUpvotes(voterId) {
    const hash = voterHash(voterId);
    return {
      apps: db.prepare('SELECT app_id FROM app_upvotes WHERE voter_hash = ?').all(hash).map((r) => r.app_id),
      ideas: db.prepare('SELECT idea_id FROM idea_upvotes WHERE voter_hash = ?').all(hash).map((r) => r.idea_id),
    };
  }

  // ---------- resources ----------

  function resourceRow(r, { withContent = true } = {}) {
    const res = {
      id: r.id, title: r.title, slug: r.slug, excerpt: r.excerpt, category: r.category, icon: r.icon,
      sort_order: r.sort_order, is_published: Boolean(r.is_published), created_at: r.created_at, updated_at: r.updated_at,
    };
    if (withContent) res.content = r.content;
    return res;
  }

  function listResources({ category, publishedOnly = true, withContent = true, limit = 1000 } = {}) {
    const where = [];
    const params = [];
    if (publishedOnly) where.push('is_published = 1');
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    return db.prepare(
      `SELECT * FROM resources ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY sort_order, title LIMIT ?`
    ).all(...params, limit).map((r) => resourceRow(r, { withContent }));
  }

  function getResourceBySlug(slug) {
    const r = db.prepare('SELECT * FROM resources WHERE slug = ? AND is_published = 1 ORDER BY sort_order LIMIT 1').get(slug);
    return r ? resourceRow(r) : null;
  }

  function getResource(id) {
    const r = db.prepare('SELECT * FROM resources WHERE id = ?').get(id);
    return r ? resourceRow(r) : null;
  }

  const RESOURCE_FIELDS = ['title', 'slug', 'excerpt', 'content', 'category', 'icon', 'sort_order', 'is_published'];

  function createResource(fields) {
    const id = randomUUID();
    const t = now();
    db.prepare(
      `INSERT INTO resources (id, title, slug, excerpt, content, category, icon, sort_order, is_published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, fields.title, fields.slug, nul(fields.excerpt), fields.content ?? '', fields.category, nul(fields.icon),
      fields.sort_order ?? 0, fields.is_published === undefined ? 1 : bool(fields.is_published), t, t);
    return getResource(id);
  }

  function updateResource(id, patch) {
    const fields = { ...patch };
    if (fields.is_published !== undefined) fields.is_published = bool(fields.is_published);
    const sets = RESOURCE_FIELDS.filter((f) => fields[f] !== undefined);
    if (sets.length) {
      db.prepare(`UPDATE resources SET ${sets.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...sets.map((f) => nul(fields[f])), now(), id);
    }
    return getResource(id);
  }

  function deleteResource(id) {
    return db.prepare('DELETE FROM resources WHERE id = ?').run(id).changes > 0;
  }

  // ---------- settings ----------

  function allSettings() {
    const out = {};
    for (const r of db.prepare('SELECT key, value FROM settings ORDER BY key').all()) out[r.key] = parseJson(r.value);
    return out;
  }

  function listSettings({ keyPrefix } = {}) {
    const rows = keyPrefix
      ? db.prepare(`SELECT * FROM settings WHERE key LIKE ? ESCAPE '\\' ORDER BY key`).all(`${String(keyPrefix).replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
      : db.prepare('SELECT * FROM settings ORDER BY key').all();
    return rows.map((r) => ({ key: r.key, value: parseJson(r.value), updated_at: r.updated_at }));
  }

  function getSetting(key) {
    const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return r ? parseJson(r.value) : null;
  }

  function setSetting(key, value) {
    const t = now();
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(key, JSON.stringify(value ?? null), t);
    return { key, value: value ?? null, updated_at: t };
  }

  // ---------- ideas ----------

  function ideaRow(r, { admin = false } = {}) {
    const idea = {
      id: r.id, user_id: r.user_id, title: r.title, description: r.description,
      target_age: r.target_age, target_subject: r.target_subject, status: r.status,
      claimed_by: r.claimed_by, claimed_at: r.claimed_at, built_app_id: r.built_app_id,
      upvotes_count: r.upvotes_count, comments_count: r.comments_count,
      created_at: r.created_at, updated_at: r.updated_at,
      creator_name: r.creator_name, claimer_name: r.claimer_name,
      profiles: personOrNull(r.creator_name),
      claimer: personOrNull(r.claimer_name),
    };
    if (admin) {
      idea.submitter_email = r.submitter_email;
      idea.profile = idea.profiles;
      idea.claimer_profile = idea.claimer;
    }
    return idea;
  }

  function listIdeas({ status, target_age, target_subject, search, sortBy, limit = 1000, admin = false } = {}) {
    const where = [];
    const params = [];
    if (status && status !== 'all') {
      where.push('status = ?');
      params.push(status);
    }
    if (target_age) {
      where.push('target_age = ?');
      params.push(target_age);
    }
    if (target_subject) {
      where.push('target_subject = ?');
      params.push(target_subject);
    }
    if (search) {
      where.push(`(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')`);
      params.push(likeEscape(search), likeEscape(search));
    }
    let order = 'created_at DESC';
    if (sortBy === 'popular') order = 'upvotes_count DESC, created_at DESC';
    if (sortBy === 'claimed') {
      where.push(`status = 'claimed'`);
      order = 'claimed_at DESC';
    }
    return db.prepare(
      `SELECT * FROM ideas ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order} LIMIT ?`
    ).all(...params, limit).map((r) => ideaRow(r, { admin }));
  }

  function topIdeas(limit = 3) {
    return db.prepare(`SELECT * FROM ideas WHERE status = 'open' ORDER BY upvotes_count DESC, created_at DESC LIMIT ?`)
      .all(limit).map((r) => ideaRow(r));
  }

  function getIdea(id, { admin = false } = {}) {
    const r = db.prepare('SELECT * FROM ideas WHERE id = ?').get(id);
    return r ? ideaRow(r, { admin }) : null;
  }

  function createIdea(fields) {
    const id = randomUUID();
    const t = now();
    db.prepare(
      `INSERT INTO ideas (id, creator_name, submitter_email, title, description, target_age, target_subject, status,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, nul(fields.creator_name), nul(fields.email), fields.title, fields.description ?? '',
      nul(fields.target_age), nul(fields.target_subject), fields.status || 'open', t, t);
    return getIdea(id, { admin: true });
  }

  const IDEA_FIELDS = ['title', 'description', 'target_age', 'target_subject', 'status', 'claimed_by', 'claimer_name',
    'claimed_at', 'built_app_id', 'creator_name'];

  function updateIdea(id, patch) {
    const fields = { ...patch };
    if (fields.status === 'open') {
      fields.claimed_by = null;
      fields.claimer_name = fields.claimer_name ?? null;
      fields.claimed_at = null;
    }
    if (fields.status === 'claimed' && fields.claimed_at === undefined) {
      const cur = db.prepare('SELECT claimed_at FROM ideas WHERE id = ?').get(id);
      if (cur && !cur.claimed_at) fields.claimed_at = now();
    }
    const sets = IDEA_FIELDS.filter((f) => fields[f] !== undefined);
    if (sets.length) {
      db.prepare(`UPDATE ideas SET ${sets.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...sets.map((f) => nul(fields[f])), now(), id);
    }
    return getIdea(id, { admin: true });
  }

  function deleteIdea(id) {
    return db.prepare('DELETE FROM ideas WHERE id = ?').run(id).changes > 0;
  }

  function ideaStats() {
    const rows = db.prepare('SELECT status, upvotes_count, comments_count FROM ideas').all();
    const built = rows.filter((i) => i.status === 'built').length;
    return {
      total: rows.length,
      open: rows.filter((i) => i.status === 'open').length,
      claimed: rows.filter((i) => i.status === 'claimed').length,
      built,
      totalUpvotes: rows.reduce((s, i) => s + (i.upvotes_count || 0), 0),
      totalComments: rows.reduce((s, i) => s + (i.comments_count || 0), 0),
      conversionRate: rows.length ? Math.round((built / rows.length) * 100) : 0,
    };
  }

  // ---------- statistics ----------

  function publicStats() {
    const apps = db.prepare(
      `SELECT COUNT(*) AS n, COUNT(DISTINCT COALESCE(user_id, creator_name)) AS creators,
         COALESCE(SUM(upvotes_count), 0) AS upvotes
       FROM apps WHERE status IN ('approved','featured')`
    ).get();
    const subjects = db.prepare(`SELECT COUNT(*) AS n FROM categories WHERE type = 'subject'`).get().n;
    return { apps: apps.n, creators: apps.creators, subjects, upvotes: apps.upvotes };
  }

  function platformStats() {
    const count = (sql, ...p) => db.prepare(sql).get(...p).n;
    const byStatus = Object.fromEntries(APP_STATUSES.map((s) => [s, count('SELECT COUNT(*) AS n FROM apps WHERE status = ?', s)]));
    return {
      apps: { total: count('SELECT COUNT(*) AS n FROM apps'), ...byStatus },
      pending_unconfirmed_email: count(`SELECT COUNT(*) AS n FROM apps WHERE status = 'pending' AND submitter_email IS NOT NULL AND email_confirmed = 0`),
      ideas: count('SELECT COUNT(*) AS n FROM ideas'),
      resources: count('SELECT COUNT(*) AS n FROM resources'),
      categories: count('SELECT COUNT(*) AS n FROM categories'),
      upvotes: count('SELECT COALESCE(SUM(upvotes_count), 0) AS n FROM apps') + count('SELECT COALESCE(SUM(upvotes_count), 0) AS n FROM ideas'),
      clicks: count('SELECT COALESCE(SUM(clicks_count), 0) AS n FROM apps'),
      lessons: lessonStats(),
      // the daily look at Skolverket (server/curriculum-check.mjs): changed = the stored curriculum is out of date
      curriculum_check: getSetting('curriculum_check'),
    };
  }

  /**
   * Anonymous totals for the public figures (/siffror, server/siffror.mjs) between two ISO times:
   * opens from the catalogue, finished rounds and minutes played (from the snippet's day counters).
   */
  function statsTotals(from, to) {
    const opens = db.prepare('SELECT COUNT(*) AS n FROM app_open_events WHERE opened_at >= ? AND opened_at < ?').get(from, to).n;
    const ev = (event) => db.prepare('SELECT COALESCE(SUM(n), 0) AS n, COALESCE(SUM(total), 0) AS total FROM app_events_daily WHERE event = ? AND day >= ? AND day < ?')
      .get(event, from.slice(0, 10), to.slice(0, 10));
    return { opens, rounds: ev('round_done').n, minutes: Math.floor(ev('play_seconds').total / 60) };
  }

  /** The most opened listed apps between two ISO times per age category: [{ slug, name, apps: [{ id, title, image_url, opens }] }]. */
  function statsTopByAge(from, to, { min = 1, limit = 3 } = {}) {
    const rows = db.prepare(
      `SELECT c.slug, c.name, c.sort_order, a.id, a.slug AS app_slug, a.title, a.image_url, COUNT(*) AS opens
       FROM app_open_events e
       JOIN apps a ON a.id = e.app_id AND a.status IN ('approved','featured')
       JOIN app_categories ac ON ac.app_id = a.id
       JOIN categories c ON c.id = ac.category_id AND c.type = 'age'
       WHERE e.opened_at >= ? AND e.opened_at < ?
       GROUP BY c.id, a.id
       HAVING COUNT(*) >= ?
       ORDER BY c.sort_order, opens DESC, a.title`
    ).all(from, to, min);
    const ages = new Map();
    for (const r of rows) {
      if (!ages.has(r.slug)) ages.set(r.slug, { slug: r.slug, name: r.name, apps: [] });
      const age = ages.get(r.slug);
      if (age.apps.length < limit) age.apps.push({ id: r.id, slug: r.app_slug, title: r.title, image_url: r.image_url, opens: r.opens });
    }
    return [...ages.values()];
  }

  /** Same report as the old app_open_analytics RPC (UTC calendar days including today). */
  function appAnalytics(days = 7) {
    if (![7, 30, 90].includes(days)) throw new Error('days must be 7, 30 or 90');
    const end = new Date();
    const startDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - (days - 1)));
    const periodStart = startDay.toISOString();
    const periodEnd = end.toISOString();
    const counts = new Map(
      db.prepare('SELECT app_id, COUNT(*) AS n FROM app_open_events WHERE opened_at >= ? AND opened_at <= ? GROUP BY app_id')
        .all(periodStart, periodEnd).map((r) => [r.app_id, r.n])
    );
    const dailyRows = new Map(
      db.prepare('SELECT substr(opened_at, 1, 10) AS day, COUNT(*) AS n FROM app_open_events WHERE opened_at >= ? AND opened_at <= ? GROUP BY day')
        .all(periodStart, periodEnd).map((r) => [r.day, r.n])
    );
    const appRows = db.prepare('SELECT id, title, status, clicks_count, upvotes_count, comments_count FROM apps').all()
      .map((a) => ({
        id: a.id, title: a.title, status: a.status, total_opens: a.clicks_count || 0,
        period_opens: counts.get(a.id) || 0, upvotes: a.upvotes_count || 0, comments: a.comments_count || 0,
      }));
    appRows.sort((a, b) => b.period_opens - a.period_opens || b.total_opens - a.total_opens || a.title.localeCompare(b.title));
    const daily = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startDay.getTime() + i * 86_400_000).toISOString().slice(0, 10);
      daily.push({ date: d, opens: dailyRows.get(d) || 0 });
    }
    return {
      period_days: days,
      period_start: periodStart,
      period_end: periodEnd,
      timezone: 'UTC',
      tracking_since: TRACKING_SINCE,
      total_opens: appRows.reduce((s, a) => s + a.total_opens, 0),
      period_opens: [...counts.values()].reduce((s, n) => s + n, 0),
      apps_opened: counts.size,
      apps: appRows.slice(0, 100),
      daily,
    };
  }

  return {
    db, voterHash,
    listCategories, getCategory, createCategory, updateCategory, deleteCategory,
    listPublicApps, listAdminApps, countAdminApps, getApp, appIdOf, fillSlugs, recordSearchMiss, searchMisses, topApps, recentApps, relatedApps, statsTotals, statsTopByAge,
    createApp, updateApp, deleteApp, setAppCategories, trackClick,
    createSubmission, confirmEmail, sendConfirmation, resendMail,
    appKeyMatches, appByKey, appKeyState, saveCheck, appsToRecheck, listedAppAtUrl, emailConfirmed, appAtHost, findApp, matchApps, recordEvents, inAppStats, playOverview, stopDigest, digestApp, weeklyDigests, sendWeeklyDigest, maybeSendWeeklyDigest, sendBroadcast, confirmAddress, recordMcp, mcpUsage, attestedEmail, createReport, listReports, openReportCount, handleReport, notifyReport, dueFollowUps, maybeSendFollowUps, previewMailing, mailingsOverview, proposeChange, listChanges, reviewChange, startKeyRecovery, keyRecoveryValid, finishKeyRecovery, setOwnImage, setCurriculum, curriculumUsed, syncAddress, releaseAddress, retrySources, listedAt, needsWorkAt, backToReview, appStatus, appStats,
    toggleUpvote, myUpvotes,
    listResources, getResource, getResourceBySlug, createResource, updateResource, deleteResource,
    allSettings, listSettings, getSetting, setSetting,
    listIdeas, topIdeas, getIdea, createIdea, updateIdea, deleteIdea, ideaStats,
    createLesson, getLesson, lessonView, endLesson, activeLessonCode, recordLessonEvents, cleanupLessons, lessonStats,
    publicStats, platformStats, appAnalytics,
    log,
  };
}
