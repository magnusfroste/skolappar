// "Siffror" (/siffror): anonymous figures about Skolappar for anyone to see – how much the apps are
// played, what is played most, how much of the curriculum is covered. Nothing about a child or a
// visitor: only the counters the site already keeps per app and day (opens from the catalogue,
// finished rounds and minutes from the snippet). Small numbers are not shown, and every number is
// rounded down, so no figure can point at one class or one child.
//
// The page works for anyone with the address, but the site links to it (footer, sitemap, search
// engines) only once an admin turns the setting on in /admin – shown when there is something to be
// proud of.

export const STATS_SETTING = 'stats_public';
export const statsOpen = (store) => store.getSetting?.(STATS_SETTING) === true;

export const SIFFROR_PATH = '/siffror';
export const SIFFROR_TITLE = 'Skolappar i siffror';
export const SIFFROR_DESCRIPTION = 'Hur mycket apparna används, vad som spelas mest och hur mycket av läroplanen som täcks – anonyma siffror, inget om barnen.';

export const STATS_MIN = 10;     // a number below this reads "under 10"
export const TOP_MIN = 20;       // an app is in "mest spelat" from this many opens in the week
export const TOP_LIMIT = 3;      // apps per age
export const WEEKS = 8;          // weeks in the chart
const DAY = 86_400_000;

/** A number as shown: null below STATS_MIN, otherwise rounded down (tens, hundreds, thousands). */
export function shown(n) {
  if (!Number.isFinite(n) || n < STATS_MIN) return null;
  const step = n < 1000 ? 10 : n < 10_000 ? 100 : 1000;
  return Math.floor(n / step) * step;
}

/** Monday 00:00 UTC of the week `t` is in. */
function weekStart(t) {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const dayLabel = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const iso = (t) => new Date(t).toISOString();

/**
 * Curriculum points and how many Stigen covers. In åk 1–3 geography, history, religion and civics
 * share the same points under four ids (GE.1-3.1.2, HI.1-3.1.2 …): there a point is its text, so a
 * shared point counts once, and as covered when any of the four subjects has a sheet for it.
 */
const SHARED = new Set(['GE', 'HI', 'RE', 'SH']);
function curriculumCoverage(stigen, curriculum) {
  const page = stigen?.page?.('/stigen/tackning');
  if (!page?.points || !curriculum?.content) return null;
  const all = new Set();
  const covered = new Set();
  for (const p of page.points) {
    const missing = new Set((p.missing || []).map((m) => m.id));
    try {
      for (const a of curriculum.content(p.amne, p.stage).areas) {
        for (const pt of a.points) {
          const key = SHARED.has(p.amne) && p.stage === '1-3' ? `SO|${pt.text}` : pt.id;
          all.add(key);
          if (!missing.has(pt.id)) covered.add(key);
        }
      }
    } catch { /* a subject the curriculum does not know is left out */ }
  }
  if (!all.size) return null;
  return { points: all.size, covered: covered.size, totals: page.totals || {} };
}

export function createSiffror({ store, stigen = null, curriculum = null, now = () => Date.now() }) {
  function page() {
    const t = now();
    const weekAgo = iso(t - 7 * DAY);
    const nowIso = iso(t);
    const week = store.statsTotals(weekAgo, nowIso);
    const listed = store.listPublicApps({ sort: 'newest' }).length;

    const numbers = [
      { key: 'rounds', label: 'spelade omgångar', value: shown(week.rounds) },
      { key: 'minutes', label: 'minuter med apparna', value: shown(week.minutes) },
      { key: 'opens', label: 'gånger en app öppnades', value: shown(week.opens) },
      { key: 'apps', label: 'appar i katalogen', value: shown(listed) },
    ];

    // complete weeks only: a week still running would always look like a drop
    const thisWeek = weekStart(t);
    const weeks = [];
    for (let i = WEEKS; i >= 1; i--) {
      const from = thisWeek - i * 7 * DAY;
      const to = from + 7 * DAY;
      const w = store.statsTotals(iso(from), iso(to));
      weeks.push({ week: iso(from).slice(0, 10), label: `v. ${dayLabel(from)}`, opens: shown(w.opens), rounds: shown(w.rounds), minutes: shown(w.minutes) });
    }

    const top = store.statsTopByAge(weekAgo, nowIso, { min: TOP_MIN, limit: TOP_LIMIT })
      .filter((a) => a.slug !== 'larare')
      .map((a) => ({ slug: a.slug, name: a.name, apps: a.apps.map(({ id, slug, title, image_url }) => ({ id, slug, title, image_url })) }));

    const cov = curriculumCoverage(stigen, curriculum);
    const coverage = cov ? [
      { key: 'points', label: 'punkter i läroplanen (Lgr22) har arbetsblad i Stigen', value: cov.covered, of: cov.points },
      { key: 'sheets', label: 'arbetsblad i Stigen, från förskoleklass till åk 9', value: cov.totals.totalt ?? null },
      { key: 'units', label: 'arbetsområden', value: cov.totals.enheter ?? null },
    ].filter((c) => c.value != null) : [];

    return {
      kind: 'siffror',
      status: 200,
      path: SIFFROR_PATH,
      title: SIFFROR_TITLE,
      description: SIFFROR_DESCRIPTION,
      open: statsOpen(store),
      period: 'de senaste 7 dagarna',
      numbers,
      weeks,
      top,
      top_min: TOP_MIN,
      coverage,
      method: [
        'Inga konton och inget om barnen: vi räknar bara hur många gånger varje app öppnas från katalogen, och – i appar som räknar själva – hur många omgångar som spelas klart och hur länge, per app och dag.',
        `Tal under ${STATS_MIN} visas inte, och alla tal är avrundade nedåt. En app kommer med i "mest spelat" först när den öppnats minst ${TOP_MIN} gånger på en vecka.`,
        'Veckorna räknas måndag till söndag; den vecka som pågår visas inte förrän den är slut.',
      ],
    };
  }
  return { page };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n) => (n == null ? `under ${STATS_MIN}` : n.toLocaleString('sv-SE'));

/** The page as plain HTML for search engines and readers without JavaScript. */
export function siffrorHtml(m) {
  return `<h1>${esc(m.title)}</h1><p>${esc(m.description)}</p>` +
    `<h2>${esc(m.period[0].toUpperCase() + m.period.slice(1))}</h2><ul>${m.numbers.map((n) => `<li>${esc(num(n.value))} ${esc(n.label)}</li>`).join('')}</ul>` +
    (m.top.length ? `<h2>Mest spelat</h2>${m.top.map((a) => `<h3>${esc(a.name)}</h3><ul>${a.apps.map((x) => `<li><a href="/app/${esc(x.slug || x.id)}">${esc(x.title)}</a></li>`).join('')}</ul>`).join('')}` : '') +
    (m.coverage.length ? `<h2>Läroplanen</h2><ul>${m.coverage.map((c) => `<li>${esc(num(c.value))}${c.of ? ` av ${esc(num(c.of))}` : ''} ${esc(c.label)}</li>`).join('')}</ul>` : '') +
    `<h2>Så räknar vi</h2>${m.method.map((t) => `<p>${esc(t)}</p>`).join('')}`;
}
