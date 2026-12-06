// Stigen on paper, as a test: every written sheet and every unit's booklet in a real browser
// (scripts/stigen-sweep.mjs says what it measures). It needs the built site (dist/) and Playwright, which
// the site does not depend on, so it only runs when asked for:
//
//   npm run build && STIGEN_SWEEP=1 node --test server/test/stigen-sweep.test.mjs      (or: npm run sweep:stigen)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sweep } from '../../scripts/stigen-sweep.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const asked = process.env.STIGEN_SWEEP === '1';
const skip = !asked ? 'set STIGEN_SWEEP=1 to run it' : !existsSync(join(root, 'dist', 'index.html')) && !process.env.BASE ? 'no dist/ – run npm run build first' : false;

test('every written sheet and every booklet holds its pages in a browser', { skip, timeout: 30 * 60 * 1000 }, async (t) => {
  const r = await sweep({ log: () => {} });
  if (r.skipped) { t.skip(r.skipped); return; }
  assert.ok(r.sheets > 0, 'no written sheet was swept');
  assert.deepEqual(r.failures, []);
});
