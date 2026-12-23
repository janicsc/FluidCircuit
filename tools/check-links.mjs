/* Finds links to Claude conversations, projects and artifacts. They are private and do not belong in this repository.
 * node tools/check-links.mjs files             files in the working tree that git tracks or would add
 * node tools/check-links.mjs commits [range]   messages and changes of commits (default: all up to HEAD)
 * node tools/check-links.mjs text [file]       a text, e.g. a commit message or pull request description (default: stdin)
 * node tools/check-links.mjs event             title and description of the pull request that started a GitHub workflow
 * Exit code 1 if something was found. The link itself is not printed, because logs of a public repository are public. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = [
  /claude\.ai\/(?:code\/)?(?:session_|project\/|chat\/|share\/|public\/|artifact)[^\s)>\]]*/i, // links with an id behind them
  /\b(?:session|cse|chan|cmsg)_[0-9A-Za-z]{20,}/, // ids without the address
  /^\s*Claude-Session:/im,
];
// line numbers of the lines that contain such a link
export const findLinks = text => text.split('\n').flatMap((l, i) => RULES.some(r => r.test(l)) ? [i + 1] : []);

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 30 });

function run(mode, arg) {
  const found = [];
  const check = (name, text) => { for (const n of findLinks(text)) found.push(`${name}, line ${n}`); };
  if (mode === 'files') {
    for (const f of new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean))) {
      let b; try { b = readFileSync(f); } catch { continue; } // deleted, not yet committed
      if (!b.includes(0)) check(f, b.toString('utf8'));
    }
  } else if (mode === 'commits') {
    for (const c of git('rev-list', ...(arg || 'HEAD').split(' ')).split('\n').filter(Boolean)) {
      check(`commit ${c.slice(0, 10)}, message`, git('log', '-1', '--format=%B', c));
      check(`commit ${c.slice(0, 10)}, changes`, git('show', '--format=', '--unified=0', c).split('\n').filter(l => l.startsWith('+')).join('\n'));
    }
  } else if (mode === 'text') check(arg || 'text', readFileSync(arg || 0, 'utf8'));
  else if (mode === 'event') {
    const pr = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
    if (pr) { check('pull request title', pr.title); check('pull request description', pr.body || ''); }
  } else { console.error('Use: files | commits [range] | text [file] | event'); return 2; }
  if (!found.length) { console.log(`${mode}: no Claude conversation links`); return 0; }
  console.error('Link to a Claude conversation, project or artifact found. Please remove it:\n  ' + found.join('\n  '));
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(run(process.argv[2], process.argv[3]));
