// SQLite database: opening, schema and migrations.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { wantedSlug, freeSlug } from './slug.mjs';

/**
 * Migrations run in order; each one moves the schema to version index + 1. A migration is SQL, or a
 * function of the database for a step SQL alone cannot take.
 * Never edit a released migration – append a new one.
 */
const MIGRATIONS = [
  `
  CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    type TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    color TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX categories_type_idx ON categories(type, sort_order);

  CREATE TABLE apps (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    creator_name TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    long_description TEXT,
    url TEXT NOT NULL,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','approved','rejected','featured','delisted')),
    is_featured INTEGER NOT NULL DEFAULT 0,
    upvotes_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    clicks_count INTEGER NOT NULL DEFAULT 0,
    delist_reason TEXT,
    submitter_email TEXT,
    submitter_note TEXT,
    email_confirmed INTEGER NOT NULL DEFAULT 0,
    confirm_token TEXT UNIQUE,
    published_notified_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX apps_status_idx ON apps(status, created_at);

  CREATE TABLE app_categories (
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (app_id, category_id)
  );
  CREATE INDEX app_categories_category_idx ON app_categories(category_id);

  CREATE TABLE app_open_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    opened_at TEXT NOT NULL
  );
  CREATE INDEX app_open_events_time_idx ON app_open_events(opened_at, app_id);

  CREATE TABLE app_upvotes (
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    voter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (app_id, voter_hash)
  );
  CREATE INDEX app_upvotes_voter_idx ON app_upvotes(voter_hash);

  CREATE TABLE resources (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    excerpt TEXT,
    content TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    icon TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX resources_slug_idx ON resources(slug);

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE ideas (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    creator_name TEXT,
    submitter_email TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    target_age TEXT,
    target_subject TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    claimed_by TEXT,
    claimer_name TEXT,
    claimed_at TEXT,
    built_app_id TEXT,
    upvotes_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX ideas_status_idx ON ideas(status, created_at);

  CREATE TABLE idea_upvotes (
    idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    voter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (idea_id, voter_hash)
  );
  CREATE INDEX idea_upvotes_voter_idx ON idea_upvotes(voter_hash);

  -- Remembers which remote image URL was stored as which local file, so imports
  -- and repeated image updates do not download the same file again.
  CREATE TABLE image_sources (
    url TEXT PRIMARY KEY,
    file TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE server_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 2: the outcome of the last confirmation / published mail per submission
  // ('sent', 'not_configured' or 'failed:<reason>'), shown in the admin view.
  `
  ALTER TABLE apps ADD COLUMN confirm_mail TEXT;
  ALTER TABLE apps ADD COLUMN confirm_mail_at TEXT;
  ALTER TABLE apps ADD COLUMN published_mail TEXT;
  ALTER TABLE apps ADD COLUMN published_mail_at TEXT;
  `,
  // 3: an app submitted by its creator's agent has a key of its own (only the SHA-256 is kept);
  // with it the agent can change or withdraw that one app.
  `
  ALTER TABLE apps ADD COLUMN app_key_hash TEXT;
  `,
  // 4: the last automatic check of the app's address against the build guide (JSON) and whether it passed.
  `
  ALTER TABLE apps ADD COLUMN check_result TEXT;
  ALTER TABLE apps ADD COLUMN check_passed INTEGER;
  ALTER TABLE apps ADD COLUMN checked_at TEXT;
  `,
  // 5: which points of the curriculum (Lgr22, ids from server/curriculum.mjs) an app trains.
  `
  CREATE TABLE app_curriculum (
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    point_id TEXT NOT NULL,
    PRIMARY KEY (app_id, point_id)
  );
  CREATE INDEX app_curriculum_point_idx ON app_curriculum(point_id);
  `,
  // 6: an app on Shipholm gets <name>.skolappar.org while it is listed. origin_url is the address it
  // came with (and goes back to); address_note says why an address could not be given.
  `
  ALTER TABLE apps ADD COLUMN origin_url TEXT;
  ALTER TABLE apps ADD COLUMN address_note TEXT;
  `,
  // 7: a listed app's creator proposes a change (text, categories, image); it waits for review while
  // the listed version stays (proposed_change: JSON, change_note: why the last one was turned down).
  // key_recoveries: a mailed link that hands out new app keys for every app of one e-mail address.
  `
  ALTER TABLE apps ADD COLUMN proposed_change TEXT;
  ALTER TABLE apps ADD COLUMN change_note TEXT;
  CREATE TABLE key_recoveries (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    used_at TEXT
  );
  CREATE INDEX key_recoveries_email_idx ON key_recoveries(email, created_at);
  `,
  // 8: where a submission came from (a partner's name, e.g. shipholm-studio; null = the form or any agent).
  `
  ALTER TABLE apps ADD COLUMN source TEXT;
  `,
  // 9: what the snippet (kotten.js) reports from inside an app, summed per app, day and event.
  // Nothing about a visitor: no id, no IP address, no time of day – only how many and the sum of values.
  `
  CREATE TABLE app_events_daily (
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    event TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (app_id, day, event)
  );
  `,
  // 10: the weekly letter to an app's maker can be turned off (for every app of that address)
  `
  ALTER TABLE apps ADD COLUMN digest_off INTEGER NOT NULL DEFAULT 0;
  `,
  // 11: which version of the terms the submitter accepted, and when; every mail to makers
  // (one row per mail, kind + ref: the app for follow-ups, the terms version, the news id).
  `
  ALTER TABLE apps ADD COLUMN terms_version TEXT;
  ALTER TABLE apps ADD COLUMN terms_accepted_at TEXT;
  CREATE TABLE mail_sends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    address TEXT NOT NULL,
    app_id TEXT,
    subject TEXT,
    result TEXT NOT NULL,
    sent_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX mail_sends_once_idx ON mail_sends(kind, ref, address);
  CREATE INDEX mail_sends_time_idx ON mail_sends(sent_at);
  `,
  // 12: anyone can report a listed app (inappropriate, wrongly tagged, broken, other); an admin or
  // Hermes handles it (delist, resolved, dismissed). reporter: a hash of the IP address and the day,
  // only to stop one person from filing the same report again and again.
  `
  CREATE TABLE app_reports (
    id TEXT PRIMARY KEY,
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    message TEXT,
    email TEXT,
    reporter TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    handled_note TEXT,
    created_at TEXT NOT NULL,
    handled_at TEXT
  );
  CREATE INDEX app_reports_status_idx ON app_reports(status, created_at);
  `,
  // 13: how agents use /mcp, counted per day – who connects (the client's own name), which tools
  // they call, what goes wrong and which tools they look for that do not exist. Never arguments,
  // addresses or anything about a person: only names, outcomes and counts.
  `
  CREATE TABLE mcp_usage_daily (
    day TEXT NOT NULL,
    role TEXT NOT NULL,
    client TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    outcome TEXT NOT NULL,
    detail TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, role, client, kind, name, outcome, detail)
  );
  `,
  // skolappar.com moved to skolappar.org (2026-11-26). An app listed before the move still had
  // https://<name>.skolappar.com/ as its address: every click went through a redirect, play
  // statistics from its pages (now at .org) matched no app, and when it left the catalogue only
  // the old name was asked back from Shipholm. Only the host changes, and only where the address
  // IS <name>.skolappar.com (the first "/" after the scheme comes right after the host, or there
  // is none); www is the site itself.
  `
  UPDATE apps
     SET url = substr(url, 1, 8 + instr(substr(url, 9), '.skolappar.com') - 1)
               || '.skolappar.org'
               || substr(url, 8 + instr(substr(url, 9), '.skolappar.com') + 14)
   WHERE url LIKE 'https://%.skolappar.com%'
     AND url NOT LIKE 'https://www.skolappar.com%'
     AND instr(substr(url, 9) || '/', '/') = instr(substr(url, 9), '.skolappar.com') + 14;
  `,
  // 15: words searched for on the site that found no app, counted per day – what the catalogue lacks.
  // Only the words and how often: nothing about who searched.
  `
  CREATE TABLE search_misses (
    day TEXT NOT NULL,
    term TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, term)
  );
  `,
  // 16: a new status, needs_work – the reviewer asks for improvements the creator's agent can make
  // (2026-12-01). Only the CHECK on apps.status widens. SQLite cannot alter a CHECK, and rebuilding
  // apps would cascade into every table that references it, so the stored CREATE TABLE text is
  // edited instead – the way SQLite's own documentation allows for a constraint that no existing
  // row can break (https://sqlite.org/lang_altertable.html, "making other kinds of table schema
  // changes"). Defensive mode forbids writable_schema, so it is turned off for this one step.
  (db) => {
    const old = `'featured','delisted'))`;
    const row = db.prepare(`SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'apps'`).get();
    if (row.sql.includes(`'needs_work'`)) return;
    if (!row.sql.includes(old)) throw new Error('migration 16: the CHECK on apps.status is not the one expected');
    db.enableDefensive?.(false);
    const version = db.prepare('PRAGMA schema_version').get().schema_version;
    db.exec('PRAGMA writable_schema = ON');
    try {
      db.prepare(`UPDATE sqlite_schema SET sql = replace(sql, ?, ?) WHERE type = 'table' AND name = 'apps'`).run(old, `'featured','delisted','needs_work'))`);
      db.exec(`PRAGMA schema_version = ${version + 1}`);
    } finally {
      db.exec('PRAGMA writable_schema = OFF');
    }
  },
  // 17: an optional link to the app's source code (https, e.g. a public GitHub repository), shown on
  // its page for transparency – encouraged, never required (2026-12-04).
  `
  ALTER TABLE apps ADD COLUMN source_url TEXT;
  `,
  // 18: class mode (2026-12-05). A lesson is a code and the hash of the teacher's key; its counts are
  // sums per lesson, app and event – never a row per pupil, never an address. Deleted 24 hours after
  // the lesson ends; lessons_daily keeps only how many were started per day.
  `
  CREATE TABLE lessons (
    code TEXT PRIMARY KEY,
    key_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    ends_at TEXT NOT NULL
  );
  CREATE INDEX lessons_ends_idx ON lessons(ends_at);
  CREATE TABLE lesson_apps (
    code TEXT NOT NULL REFERENCES lessons(code) ON DELETE CASCADE,
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (code, app_id)
  );
  CREATE TABLE lesson_events (
    code TEXT NOT NULL REFERENCES lessons(code) ON DELETE CASCADE,
    app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    event TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (code, app_id, event)
  );
  CREATE TABLE lessons_daily (
    day TEXT PRIMARY KEY,
    started INTEGER NOT NULL DEFAULT 0
  );
  `,
  // 19: a readable address per app, /app/<slug> (server/slug.mjs) – oldest apps choose first.
  (db) => {
    db.exec('ALTER TABLE apps ADD COLUMN slug TEXT');
    const taken = new Set();
    const set = db.prepare('UPDATE apps SET slug = ? WHERE id = ?');
    for (const r of db.prepare('SELECT id, title, url, origin_url FROM apps ORDER BY created_at, id').all()) {
      const slug = freeSlug(wantedSlug({ title: r.title, url: [r.url, r.origin_url] }), (s) => taken.has(s));
      taken.add(slug);
      set.run(slug, r.id);
    }
    db.exec('CREATE UNIQUE INDEX apps_slug_idx ON apps(slug)');
  },
  // 20: when an app was last approved (became listed) and by whom. A listed app from before gets the
  // time its approval mail went out, where one did; who approved it is not known.
  `
  ALTER TABLE apps ADD COLUMN approved_at TEXT;
  ALTER TABLE apps ADD COLUMN approved_by TEXT;
  UPDATE apps SET approved_at = published_notified_at
    WHERE status IN ('approved','featured') AND published_notified_at IS NOT NULL;
  `,
  // 21: the repository the catalogue keeps a listed app's code in (Shipholm's adopt_source, server/
  // sourcehome.mjs), and why it could not be kept when that failed.
  `
  ALTER TABLE apps ADD COLUMN source_home TEXT;
  ALTER TABLE apps ADD COLUMN source_note TEXT;
  `,
];

export function openDatabase(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'skolappar.db'));
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  migrate(db);
  return db;
}

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  let row = db.prepare('SELECT version FROM schema_version').get();
  if (!row) {
    db.prepare('INSERT INTO schema_version (version) VALUES (0)').run();
    row = { version: 0 };
  }
  for (let v = row.version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      if (typeof MIGRATIONS[v] === 'function') MIGRATIONS[v](db); else db.exec(MIGRATIONS[v]);
      db.prepare('UPDATE schema_version SET version = ?').run(v + 1);
    });
  }
}

export function schemaVersion(db) {
  return db.prepare('SELECT version FROM schema_version').get().version;
}

export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;

/** Run fn inside a transaction (nested calls join the outer one). */
export function transaction(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** A random per-installation secret (used to hash anonymous voter ids). */
export function serverSecret(db, key = 'voter_salt') {
  const row = db.prepare('SELECT value FROM server_meta WHERE key = ?').get(key);
  if (row) return row.value;
  const value = randomBytes(32).toString('hex');
  db.prepare('INSERT OR IGNORE INTO server_meta (key, value) VALUES (?, ?)').run(key, value);
  return db.prepare('SELECT value FROM server_meta WHERE key = ?').get(key).value;
}
