// Runs test files at the same time, one per processor core, and shows the output of each when it is done.
// node test/run.mjs calc      every test/*.test.* that needs no browser, new files are found by themselves
// node test/run.mjs browser   the three interface suites (BROWSER, E2E_URL: see browser.js and the suites)
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const browser = ['e2e.test.js', 'walkthrough.test.js', 'guidelines.test.js'];
const separate = [...browser, 'safari.test.mjs']; // Safari: by hand
const groups = { browser, calc: readdirSync(dir).filter(f => /\.test\.m?js$/.test(f) && !separate.includes(f)) };
const files = groups[process.argv[2]];
if (!files) { console.error('Use: node test/run.mjs calc|browser'); process.exit(2); }

const failed = [], queue = [...files];
const run = file => new Promise(done => {
  const start = Date.now(), out = [];
  const child = spawn(process.execPath, [dir + file], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => out.push(d));
  child.stderr.on('data', d => out.push(d));
  child.on('error', e => out.push(Buffer.from(String(e))));
  child.on('close', code => {
    if (code !== 0) failed.push(file);
    const title = `${code === 0 ? 'passed' : 'FAILED'}  ${file}  ${((Date.now() - start) / 1000).toFixed(1)} s`;
    const fold = process.env.GITHUB_ACTIONS && code === 0;
    console.log(`${fold ? '::group::' : '\n'}${title}\n${Buffer.concat(out)}${fold ? '\n::endgroup::' : ''}`);
    done();
  });
});
const worker = async () => { while (queue.length) await run(queue.shift()); };
await Promise.all(Array.from({ length: Math.min(files.length, availableParallelism()) }, worker));
console.log(failed.length ? `\nFAILED: ${failed.join(', ')}` : `\nAll ${files.length} test files passed`);
process.exit(failed.length ? 1 : 0);
