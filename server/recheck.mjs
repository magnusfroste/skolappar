// Keeps the saved guide check of every listed app close to the live app. The check runs when an app
// is submitted and when an administrator asks for it; without this, an app fixed after approval kept
// "does not follow the guide" for good (52 of 379 apps on 2026-12-15, every one of them passing).
//
// Each round re-checks the few listed apps whose saved check is the oldest, so every listed app is
// looked at again within (listed apps / batch) rounds: with 380 apps, 4 a round and a round every
// five minutes, about eight hours. An app whose address does not answer keeps its last result (a
// restart or a slow wake must not take the mark away) and is tried again an hour later.

export const RECHECK_EVERY = 5 * 60 * 1000;
export const RECHECK_BATCH = 4;
const RETRY_UNREACHABLE = 60 * 60 * 1000;

/** Did the check fail only because the address could not be opened? */
export function unreachableOnly(result) {
  const failed = (result?.checks || []).filter((c) => c.status === 'fail');
  return failed.length > 0 && failed.every((c) => c.id === 'reachable');
}

export function createRechecker({ store, checkApp, log = console, batch = RECHECK_BATCH, now = () => Date.now() }) {
  const resting = new Map(); // app id -> time it may be tried again (did not answer)
  let running = false;

  /** One round. Returns {checked, kept, failed} for the tests and the log. */
  async function runOnce() {
    if (running || !checkApp) return { checked: 0, kept: 0, failed: 0 };
    running = true;
    const out = { checked: 0, kept: 0, failed: 0 };
    try {
      const t = now();
      for (const [id, until] of resting) if (until <= t) resting.delete(id);
      const due = store.appsToRecheck(batch + resting.size).filter((a) => !resting.has(a.id)).slice(0, batch);
      for (const app of due) {
        try {
          const result = await checkApp(app.url);
          if (unreachableOnly(result) && app.checked_at) {
            resting.set(app.id, now() + RETRY_UNREACHABLE);
            out.kept += 1;
            continue;
          }
          store.saveCheck(app.id, result);
          out.checked += 1;
        } catch (err) {
          out.failed += 1;
          resting.set(app.id, now() + RETRY_UNREACHABLE);
          log.warn?.(`recheck ${app.url} failed: ${err?.message || err}`);
        }
      }
    } finally {
      running = false;
    }
    return out;
  }

  return { runOnce };
}
