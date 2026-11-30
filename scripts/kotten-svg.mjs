// Kotten as plain SVG files, one per mood, made from the site's own component (src/components/Kotten.tsx)
// so that every app can show the same Kotten. `node scripts/kotten-svg.mjs` writes server/content/kotten/;
// a test checks that the files still match the component.
import { build } from 'esbuild';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const MOODS = ['hej', 'vantar', 'granskar', 'godkand', 'jublar', 'gillar', 'forsok', 'sover'];

/** { 'hej.svg': '<svg …>', 'hej-utan.svg': … } – with and without the small mark beside Kotten. */
export async function kottenSvgs() {
  const entry = `import { createElement } from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { Kotten } from './src/components/Kotten.tsx';
    export const render = (mood, attribute) => renderToStaticMarkup(createElement(Kotten, { mood, attribute, title: 'Kotten' }));`;
  // inside the project, so the bundle finds react in node_modules
  const cache = join(here, '..', 'node_modules', '.cache'); mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'kotten-'));
  try {
    const out = join(dir, 'k.mjs');
    await build({ stdin: { contents: entry, resolveDir: join(here, '..'), loader: 'js' }, bundle: true, platform: 'node', format: 'esm',
      jsx: 'automatic', outfile: out, logLevel: 'silent', external: ['react', 'react-dom', 'react/jsx-runtime'] });
    const { render } = await import(pathToFileURL(out).href + `?${Date.now()}`);
    const files = {};
    for (const mood of MOODS) for (const attribute of [true, false]) {
      // a file of its own: the namespace, a fixed id for the clip path, no class names of the site
      const svg = render(mood, attribute)
        .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
        .replace(/id="[^"]*"/, 'id="kotten-clip"').replace(/url\(#[^)]*\)/, 'url(#kotten-clip)')
        .replace(/ class="[^"]*"/g, '');
      files[`${mood}${attribute ? '' : '-utan'}.svg`] = `${svg}\n`;
    }
    return files;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = await kottenSvgs();
  for (const [name, svg] of Object.entries(files)) writeFileSync(join(here, '..', 'server', 'content', 'kotten', name), svg);
  console.log(`wrote ${Object.keys(files).length} files to server/content/kotten/`);
}
