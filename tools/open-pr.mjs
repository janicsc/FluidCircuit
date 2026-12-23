/* Opens a pull request for a finished branch; .github/workflows/open-pr.yml runs it after a push.
 * A branch is finished when the message of its last commit has the line "Pull-Request: open".
 * The first line of that message becomes the title, the rest the description.
 * node tools/open-pr.mjs --dry-run   only shows title and description of the last commit
 * Needs the GitHub command line tool with GH_TOKEN, and BRANCH and GITHUB_REPOSITORY in the environment. */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findLinks } from './check-links.mjs';

const MARK = /^Pull-Request: open\s*$/m;
// null if the message does not ask for a pull request
export function pullRequestText(message) {
  if (!MARK.test(message)) return null;
  const [title, ...rest] = message.trim().split('\n');
  const body = rest.filter(l => !MARK.test(l) && !/^Co-Authored-By:/i.test(l)).join('\n').trim();
  return { title: title.trim(), body };
}

const run = (cmd, ...a) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

function main(dryRun) {
  const pr = pullRequestText(run('git', 'log', '-1', '--format=%B'));
  if (!pr) { console.log('The last commit has no line "Pull-Request: open", nothing to do'); return 0; }
  // GitHub keeps the first version of a description readable, so this has to be checked before
  if (findLinks(`${pr.title}\n${pr.body}`).length) { console.error('Link to a Claude conversation in the text, no pull request opened'); return 1; }
  if (dryRun) { console.log(`${pr.title}\n\n${pr.body}`); return 0; }
  const { BRANCH: branch, GITHUB_REPOSITORY: repo } = process.env;
  if (run('git', 'rev-list', '--count', 'origin/main..HEAD') === '0') { console.log('Everything is already in main'); return 0; }
  const open = run('gh', 'pr', 'list', '--repo', repo, '--head', branch, '--state', 'open', '--json', 'url', '--jq', '.[].url');
  if (open) { console.log(`Already open: ${open}`); return 0; }
  console.log(run('gh', 'pr', 'create', '--repo', repo, '--base', 'main', '--head', branch, '--title', pr.title, '--body', pr.body));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'opened=true\n'); // open-pr.yml starts the tests
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv[2] === '--dry-run'));
