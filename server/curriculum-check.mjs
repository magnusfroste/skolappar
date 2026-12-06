// Did Skolverket change the curriculum we store? Reads the open Syllabus API the same way the import does
// (server/curriculum-import.mjs) and compares with server/content/lgr22.json: version, date of change and
// the text itself, per subject and for the curriculum's own parts. It changes nothing – a difference means
// "run scripts/lgr22.mjs and read the diff" (apps link to points by position).
// The server looks once a day on its hourly round and keeps the answer in the setting `curriculum_check`;
// admins read it in platform_stats and run it at once with the tool check_curriculum.
import { readFileSync } from 'node:fs';
import { LGR22, SYLLABUS_API, fingerprint, parseCurriculum, parseSubject } from './curriculum-import.mjs';

const storedFile = new URL('./content/lgr22.json', import.meta.url);
export const CURRICULUM_CHECK_SETTING = 'curriculum_check';
const DAY = 24 * 3600 * 1000;

const PARTS = { stages: 'centralt innehåll', purpose: 'syfte', description: 'ämnesbeskrivning', criteria: 'kriterier' };

/**
 * {checked_at, curriculum, ok, changed, differences: [{what, name, kinds[], stored: {version, modified}, remote: {version, modified}}], errors: [{what, error}]}
 * ok is true only when everything was read and nothing differs.
 */
export async function checkCurriculum({ fetchImpl = fetch, api = SYLLABUS_API, plan = LGR22, stored = JSON.parse(readFileSync(storedFile, 'utf8')), now = () => new Date() } = {}) {
  const get = async (path) => {
    const res = await fetchImpl(`${api}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const differences = [];
  const errors = [];
  const compare = (what, name, mine, theirs, parts) => {
    if (!mine) { differences.push({ what, name, kinds: ['saknas hos oss'], stored: null, remote: { version: theirs.version, modified: theirs.modified } }); return; }
    const kinds = [];
    if (mine.version !== theirs.version) kinds.push('version');
    if (mine.modified !== theirs.modified) kinds.push('ändringsdatum');
    if (mine.regulation !== theirs.regulation) kinds.push('SKOLFS');
    for (const [key, label] of Object.entries(parts)) if (fingerprint(mine[key]) !== fingerprint(theirs[key])) kinds.push(label);
    if (kinds.length) differences.push({ what, name, kinds, stored: { version: mine.version, modified: mine.modified }, remote: { version: theirs.version, modified: theirs.modified } });
  };
  for (const code of plan.subjects) {
    try {
      const theirs = parseSubject((await get(`/subjects/${code}`)).subject);
      compare(theirs.code, theirs.name, stored.subjects.find((s) => s.syllabus === code), theirs, PARTS);
    } catch (err) { errors.push({ what: code, error: String(err?.message || err).slice(0, 200) }); }
  }
  try {
    const theirs = parseCurriculum((await get(`/curriculums/${plan.curriculum}`)).curriculum);
    compare(theirs.id, theirs.name, stored.curriculum, theirs, { sections: 'läroplanens delar 1–4' });
  } catch (err) { errors.push({ what: plan.curriculum, error: String(err?.message || err).slice(0, 200) }); }
  for (const s of stored.subjects) if (!plan.subjects.includes(s.syllabus)) differences.push({ what: s.code, name: s.name, kinds: ['importeras inte längre'], stored: { version: s.version, modified: s.modified }, remote: null });
  return {
    checked_at: now().toISOString(), curriculum: plan.curriculum, ok: !differences.length && !errors.length, changed: differences.length > 0,
    differences, errors,
    ...(differences.length ? { hint: 'Läroplanen har ändrats hos Skolverket. Kör node scripts/lgr22.mjs, läs diffen (appar länkar till punkter efter plats) och lägg ut.' } : {}),
  };
}

/** Run the check when the last one is a day old (or there is none); keeps the answer as a setting. Never throws. */
export async function maybeCheckCurriculum({ store, log = console, force = false, ...options } = {}) {
  const last = store.getSetting(CURRICULUM_CHECK_SETTING);
  const at = (options.now || (() => new Date()))().getTime();
  if (!force && last?.checked_at && at - Date.parse(last.checked_at) < DAY) return null;
  let result;
  try { result = await checkCurriculum(options); } catch (err) {
    result = { checked_at: new Date(at).toISOString(), ok: false, changed: false, differences: [], errors: [{ what: 'check', error: String(err?.message || err).slice(0, 200) }] };
  }
  // an answer where nothing could be read does not hide a difference found before
  if (!result.changed && result.errors.length && last?.changed) result = { ...result, changed: true, differences: last.differences, hint: last.hint, differences_from: last.differences_from || last.checked_at };
  store.setSetting(CURRICULUM_CHECK_SETTING, result);
  if (result.changed) log.warn?.(`curriculum: changed at Skolverket – ${result.differences.map((d) => `${d.what} (${d.kinds.join(', ')})`).join('; ')}`);
  else if (result.errors.length) log.warn?.(`curriculum check: ${result.errors.length} could not be read (${result.errors[0].what}: ${result.errors[0].error})`);
  return result;
}
