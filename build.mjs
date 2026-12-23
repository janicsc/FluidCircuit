/* node build.mjs            builds the calculation core, src/core/*.ts → js/core.js
 * node build.mjs --bundle   also writes dist/fluidcircuit.html, the whole tool in one file (online version)
 * js/core.js is committed, so that index.html opens without a build step. */
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = p => fileURLToPath(new URL(p, import.meta.url));

export async function buildCore() {
  const r = await build({
    entryPoints: [path('src/core/index.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8',
    absWorkingDir: path('.'), banner: { js: '/* Generated from src/core by "npm run build" – do not edit. */' },
  });
  return r.outputFiles[0].text;
}

// the font files a stylesheet names, as data URLs
async function embedFonts(css, file) {
  const parts = css.split(/url\(([\w-]+\.woff2)\)/);
  return (await Promise.all(parts.map(async (s, i) => i % 2 === 0 ? s
    : `url(data:font/woff2;base64,${(await readFile(new URL(s, new URL(file, import.meta.url)))).toString('base64')})`))).join('');
}

export async function bundle() {
  const html = await readFile(path('index.html'), 'utf8');
  const parts = html.split(/(<link rel="stylesheet" href="[\w/-]+\.css">|<script src="js\/[\w-]+\.js"><\/script>)/);
  const out = await Promise.all(parts.map(async (s, i) => {
    if (i % 2 === 0) return s;
    const file = /(?:src|href)="([^"]+)"/.exec(s)[1], text = await readFile(path(file), 'utf8');
    if (file.endsWith('.css')) return `<style>\n${await embedFonts(text, file)}</style>`;
    return `<script>\n${text.replace(/<\/(?=script)/gi, '<\\/')}</script>`;
  }));
  const res = out.join('');
  if (/<script src=|<link rel="stylesheet"|url\([\w-]+\.woff2/.test(res)) throw new Error('index.html loads a file that the bundle does not contain');
  return res;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(path('js/core.js'), await buildCore());
  if (process.argv.includes('--bundle')) {
    await mkdir(path('dist'), { recursive: true });
    await writeFile(path('dist/fluidcircuit.html'), await bundle());
  }
}
