// Builds server/content/lgr22.json from Skolverket's open Syllabus API: for each of the compulsory
// school's syllabuses the central content (centralt innehåll), the purpose (syfte, with the long-term
// goals) and the criteria (åk 3 where there are any; grades E–A at the end of åk 6 and 9), and the
// curriculum's own parts (värdegrund, övergripande mål, förskoleklass, fritidshem). Run it again when
// Skolverket changes something (the daily check tells an admin):  node scripts/lgr22.mjs
//
// A point's id is <subject>.<stage>.<area>.<point> by position (e.g. MA.1-3.1.2). Apps refer to
// points by id, so the script says whether the points are the same as before; if they moved, apps
// linked to them need a look. The reading itself is server/curriculum-import.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importCurriculum } from '../server/curriculum-import.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'content', 'lgr22.json');
const points = (data) => JSON.stringify((data.subjects || []).map((s) => [s.code, s.stages]));
const before = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;

const data = await importCurriculum({
  onSubject: (s) => console.log(s.code.padEnd(4), s.name.padEnd(28), `v${s.version}`.padEnd(4),
    s.stages.map((st) => `${st.stage}: ${st.areas.length} områden, ${st.areas.reduce((n, a) => n + a.points.length, 0)} punkter`).join(' · '),
    `· kriterier ${[...new Set(s.criteria.map((c) => c.year))].join(', ')}`),
});
console.log(`${data.curriculum.short} v${data.curriculum.version} (${data.curriculum.modified}): ${data.curriculum.sections.map((s) => s.heading).join(' · ')}`);

writeFileSync(out, `${JSON.stringify(data, null, 1)}\n`);
console.log(`wrote ${out}`);
if (before) console.log(points(before) === points(data) ? 'central content: every point is where it was' : 'CENTRAL CONTENT CHANGED – read the diff: apps link to points by id');
