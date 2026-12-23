// Opening pull requests from a workflow: when it happens, with which text, and never with a conversation link.
// Run: node test/open-pr.test.mjs
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pullRequestText } from '../tools/open-pr.mjs';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const MARK = 'Pull-Request: open', full = `Title\n\nFirst.\n\n- "a" $(b) \`c\`\n\n${MARK}\nCo-Authored-By: X <x@example.com>\n`;
ok(pullRequestText('Title\n\nText') === null, 'no pull request without the line');
ok(pullRequestText('Title\n\nwith the line "Pull-Request: open" in a sentence') === null, 'the line has to stand alone');
const t = pullRequestText(full);
ok(t.title === 'Title' && t.body === 'First.\n\n- "a" $(b) `c`', 'title and description, without the lines at the end');

// the whole script in a scratch repository, with a stand-in for gh that writes down its arguments
const tool = fileURLToPath(new URL('../tools/open-pr.mjs', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pr-'));
const work = join(dir, 'work'), log = join(dir, 'log'), bin = join(dir, 'bin');
const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: work, encoding: 'utf8' });
const start = (open = '') => {
  rmSync(log, { force: true });
  const r = spawnSync(process.execPath, [tool], { cwd: work, encoding: 'utf8',
    env: { ...process.env, PATH: bin + delimiter + process.env.PATH, BRANCH: 'claude/x', GITHUB_REPOSITORY: 'o/r', LOG: log, OPEN: open } });
  return { status: r.status, created: existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : null };
};
try {
  mkdirSync(work); mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const a = process.argv.slice(2);
if (a[1] === 'list') console.log(process.env.OPEN); else require('fs').writeFileSync(process.env.LOG, JSON.stringify(a));
`);
  chmodSync(join(bin, 'gh'), 0o755);
  git('init', '-q', '-b', 'main'); git('commit', '--allow-empty', '-m', full); git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  let r = start();
  ok(r.status === 0 && !r.created, 'nothing for a branch without new commits');
  git('commit', '--allow-empty', '-m', full); r = start();
  ok(r.status === 0 && r.created?.at(-1) === t.body && r.created.includes('claude/x'), 'opened, text passed on unchanged');
  r = start('https://example.com/pull/1');
  ok(r.status === 0 && !r.created, 'no second one while one is open');
  git('commit', '--allow-empty', '-m', 'Work in progress'); r = start();
  ok(r.status === 0 && !r.created, 'nothing for an unfinished branch');
  git('commit', '--allow-empty', '-m', `Title\n\nhttps://claude${'.ai/'}code/session${'_'}${'01Ab3'.repeat(5)}\n\n${MARK}`); r = start();
  ok(r.status === 1 && !r.created, 'refused with a conversation link');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
