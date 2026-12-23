// js/core.js has to match src/core (npm run build), and the one-file version has to contain everything.
// Run: node test/build.test.mjs
import { readFile } from 'node:fs/promises';
import { buildCore, bundle } from '../build.mjs';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
ok(await buildCore() === await readFile(new URL('../js/core.js', import.meta.url), 'utf8'), 'js/core.js is up to date with src/core (otherwise: npm run build)');
const html = await bundle();
ok(html.includes('VAC_SUBSTANCE_DATA') && html.includes('globalThis.VAC') && html.includes('window.vacsim'), 'one-file version contains tables, calculation core and interface');
ok(!/<(script|img)[^>]* src=|<link rel="stylesheet"|url\((?!["']?data:)/.test(html.replace(/<script>[\s\S]*?<\/script>/g, '')), 'one-file version loads nothing else, so files of two versions cannot mix');
ok(/build\.mjs --bundle[\s\S]*cp dist\/fluidcircuit\.html _site\/index\.html/.test(await readFile(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')), 'the one-file version is what gets published');
process.exit(fail ? 1 : 0);
