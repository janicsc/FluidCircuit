/* Tells pages.yml whether the content of main was already tested in the pull request that was just merged.
 * That is so if the merge changed nothing compared with the tested branch: the branch contained everything from main.
 * In every other case, also when something is unclear, the answer is no and main is tested before it is published.
 * Needs the GitHub command line tool with GH_TOKEN, and GITHUB_REPOSITORY and GITHUB_OUTPUT in the environment. */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The last job of test.yml. It is skipped in trial runs, because those pass even with failed tests.
export const passed = checks => checks.some(c =>
  /(^|\/ )all tests passed$/.test(c.name) && c.conclusion === 'success' && c.app?.slug === 'github-actions');

const run = (cmd, ...a) => execFileSync(cmd, a, { encoding: 'utf8' }).trim();

function tested() {
  const [, , branch, more] = run('git', 'rev-list', '--parents', '-1', 'HEAD').split(' ');
  if (!branch || more) return false; // not a merge of one branch
  if (run('git', 'rev-parse', 'HEAD^{tree}') !== run('git', 'rev-parse', `${branch}^{tree}`)) return false;
  const answer = run('gh', 'api', `repos/${process.env.GITHUB_REPOSITORY}/commits/${branch}/check-runs?per_page=100`);
  return passed(JSON.parse(answer).check_runs);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let yes = false;
  try { yes = tested(); } catch (e) { console.log(`Not clear: ${e.message}`); }
  console.log(yes ? 'Same content as the tested pull request, no second test' : 'Not tested in this form yet, the tests run now');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tested=${yes}\n`);
}
