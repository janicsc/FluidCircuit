// Only a complete, passed test of the pull request may replace the test on main.
// Run: node test/already-tested.test.mjs
import { readFile } from 'node:fs/promises';
import { passed } from '../tools/already-tested.mjs';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const check = (name, conclusion, slug = 'github-actions') => ({ name, conclusion, app: { slug } });
ok(passed([check('calculation', 'success'), check('all tests passed', 'success')]), 'passed in the pull request');
ok(passed([check('tests / all tests passed', 'success')]), 'passed in the workflow that opened the pull request');
ok(!passed([]), 'no test at all does not count');
ok(!passed([check('calculation', 'success')]), 'a part of the tests does not count');
for (const c of ['skipped', 'failure', 'cancelled', null]) ok(!passed([check('all tests passed', c)]), `result "${c}" does not count`);
ok(!passed([check('all tests passed', 'success', 'other-app')]), 'a check of another app does not count');
const yml = await readFile(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
ok(/^    name: all tests passed$/m.test(yml), 'test.yml has a job with this name');
process.exit(fail ? 1 : 0);
