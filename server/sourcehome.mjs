// The catalogue keeps the code of an app it lists, when the app's owner offered it (Shipholm's
// offer_source to skolappar.org): at approval Shipholm's adopt_source makes github.com/<org>/<name>
// from the newest version, with this README, and every version the owner publishes after that
// lands there too. When the app leaves the catalogue, release_source archives the repository (it
// stays readable under its licence). Without SOURCE_HOME_ORG nothing of this happens.

/** One line of text for Markdown: no line breaks, no HTML. */
function line(text) {
  return String(text || '').replace(/[\r\n]+/g, ' ').replace(/[<>]/g, '').trim();
}

/**
 * The repository's README, the catalogue's own (the template of the README run of 2026-12-12):
 * what the app is, where it is played, what Skolappar is and how to build one. The owner's own
 * README is replaced by it; their LICENSE is kept by Shipholm.
 */
export function sourceReadme({ title, description, playUrl, pageUrl, siteUrl = 'https://www.skolappar.org' }) {
  const name = line(title) || 'App';
  const about = line(description);
  const site = String(siteUrl).replace(/\/+$/, '');
  return [
    `# ${name}`,
    '',
    `${name} is a learning app for children on [Skolappar](${site}).`,
    '',
    '## Play it',
    '',
    `**${playUrl}** – free, no account, works on a tablet, a phone and a computer.`,
    `In the catalogue: ${pageUrl}`,
    '',
    ...(about ? [`> ${about}`, ''] : []),
    '## About Skolappar',
    '',
    `[Skolappar](${site}) is a free catalogue of learning apps for children, made by parents who build`,
    'apps for their own children with their AI agents. The apps are open source: free to play, free to',
    'share and free to build on.',
    '',
    '## Build your own',
    '',
    `Connect your AI agent (Claude, ChatGPT, Hermes, Cursor …) to **\`${site}/mcp\`**. It gets the`,
    'build guide, ready-made starters, Kotten the mascot and the checks, and it submits the finished app for review.',
    '',
    'Publish the app wherever you like:',
    '',
    '- **[Shipholm](https://shipholm.com)** is made for it – your agent publishes in one step, it runs in',
    '  Europe and small apps are free. It also gives the app recorded Swedish voices, pictures in',
    "  Skolappar's style and AI of its own.",
    '- **Vercel, Netlify** or any other web host works just as well – Skolappar only needs a public https address.',
    '',
    '## This repository',
    '',
    `The code of ${name}, given to Skolappar by its maker under the licence in \`LICENSE\`. Every version`,
    'the maker publishes lands here as one commit. Changes are made by the maker, not here.',
    '',
  ].join('\n');
}

/** "skolappar/klockan" for an app at klockan.shipholm.dev, or null when there is no organisation. */
export function homeRepository(org, label) {
  const o = String(org || '').trim();
  return o && label ? `${o}/${label}` : null;
}

/** True when the app's link to its code already points into the organisation (a repository moved there). */
export function inOrganisation(sourceUrl, org) {
  if (!sourceUrl || !org) return false;
  try {
    const u = new URL(sourceUrl);
    return u.hostname.toLowerCase() === 'github.com' && u.pathname.split('/')[1]?.toLowerCase() === String(org).toLowerCase();
  } catch { return false; }
}

/** Shipholm's refusal of a second adoption names the repository the first one made: "skolappar/klockan", or null. */
export function homeAlready(message) {
  return /has a home already: github\.com\/([\w.-]+\/[\w.-]*\w)/.exec(String(message || ''))?.[1] ?? null;
}

/** True when Shipholm says the catalogue keeps no code of the app: there is nothing (left) to let go. */
export function keepsNothing(message) {
  return /you keep no code of/i.test(String(message || ''));
}
