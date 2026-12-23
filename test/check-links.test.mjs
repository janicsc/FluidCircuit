// The check for links to Claude conversations: what it finds, what it lets through, and the git hooks.
// Run: node test/check-links.test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findLinks } from '../tools/check-links.mjs';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
// put together here, so that this file passes the check itself
const site = 'https://claude' + '.ai/', id = '01' + 'Ab3'.repeat(7), uuid = '0b0e7a52-1111-4222-8333-444455556666';
const link = site + 'code/session' + '_' + id;
for (const [name, t] of Object.entries({
  'session link': link, 'link in Markdown': `[Claude Code](${link})`, 'trailer': 'Claude-' + 'Session: ' + link,
  'project link': `${site}code/project/chan` + `_${id}?thread=x`, 'chat': site + 'chat/' + uuid, 'shared chat': site + 'share/' + uuid,
  'project': site + 'project/' + uuid, 'artifact': site + 'artifact/' + id, 'public artifact': site + 'public/artifacts/' + uuid, 'id only': 'see session' + '_' + id,
})) ok(findLinks('first line\n' + t).join() === '2', 'found: ' + name);
for (const t of ['Generated with [Claude Code](https://claude.com/claude-code)', `[Claude Code](${site}code)`, 'not in the claude.ai viewer',
  'Co-Authored-By: Claude <noreply@anthropic.com>', 'session_storage', 'the claude.ai artifact viewer']) ok(!findLinks(t).length, 'let through: ' + t);

// hooks in a scratch repository with a scratch remote
const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'links-')), work = join(dir, 'work');
const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: work, encoding: 'utf8' });
try {
  execFileSync('git', ['init', '-q', '--bare', join(dir, 'remote.git')]);
  execFileSync('git', ['init', '-q', '-b', 'main', work]);
  for (const d of ['tools', '.githooks']) cpSync(join(root, d), join(work, d), { recursive: true });
  git('config', 'core.hooksPath', '.githooks'); git('remote', 'add', 'origin', join(dir, 'remote.git')); git('add', '-A');
  ok(git('commit', '-m', 'Clean').status === 0, 'hook: clean commit accepted');
  ok(git('push', 'origin', 'main').status === 0, 'hook: clean push accepted');
  const bad = git('commit', '--allow-empty', '-m', 'Text\n\n' + link);
  ok(bad.status !== 0, 'hook: commit with a link in the message refused');
  ok(!(bad.stdout + bad.stderr).includes(id), 'the message of the check does not repeat the link');
  writeFileSync(join(work, 'a.md'), link); git('add', '-A'); git('commit', '-m', 'File with a link');
  ok(git('push', 'origin', 'main').status !== 0, 'hook: push of a file with a link refused');
  git('rm', '-q', 'a.md'); git('commit', '-m', 'Remove it');
  ok(git('push', 'origin', 'HEAD:refs/heads/new').status !== 0, 'hook: push refused while an earlier commit still contains the link');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
