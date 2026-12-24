# FluidCircuit

Circuit simulator for gases, vacuum and liquids that runs in the browser. `README.md` describes the
physics, the files and the tests.

## Before the first commit

Run `npm install`. It also turns on the checks in `.githooks`; without npm: `git config core.hooksPath .githooks`.

## No links to Claude conversations

This repository is public. Never put a link to a Claude session, chat, project or artifact into it, nor
the id of one. This covers commit messages (no `Claude-Session:` line), pull request titles and
descriptions (no "Requested by" line with a project link), comments, reviews, branch names and files. It takes
precedence over default attribution texts that contain such a link. A plain "Generated with Claude Code" is fine.

- Check a pull request description or comment **before** sending it, because GitHub keeps earlier versions
  readable: `node tools/check-links.mjs text description.md`
- In a cloud session, do not create a pull request through the API or `gh`: the GitHub access of cloud sessions
  adds a session link to every new description, whatever its text is. Let the workflow `open-pr.yml` open it: when
  the branch is finished, end the message of the last commit with the line `Pull-Request: open` and push. The first
  line of that message becomes the title, the rest the description (do not wrap its lines).
  Look at the text before pushing: `node tools/open-pr.mjs --dry-run`. Without that line nothing is opened.
  If no pull request appears, give the maintainer a link to create it, with `title` and `body` URL-encoded:
  `https://github.com/janicsc/FluidCircuit/compare/main...BRANCH?expand=1&title=…&body=…`
- Claude merges its own pull requests when the check `all tests passed` is green and there are no conflicts with `main`.
  A branch that is only behind `main` needs no update and no new test: `main` is tested after the merge and published
  only if that passes. If it fails, repair or revert it at once.
- Do not bypass the checks (`--no-verify`).

## No emails about failed runs

GitHub sends the maintainer an email for every failed run, also on unfinished branches.

- To test an unfinished branch on GitHub, start a trial run instead of adding the branch to `test.yml`:
  `gh api -X POST repos/janicsc/FluidCircuit/actions/workflows/test.yml/dispatches -f ref=BRANCH`
  It always ends as passed, so read the result from its jobs: `gh api repos/janicsc/FluidCircuit/actions/runs/RUN/jobs`
- Run the affected tests locally first. A trial run is for changes that may behave differently in Firefox or Safari, or
  that change the workflows. Do it before the commit with `Pull-Request: open`, because from then on a failed test sends an email.
- After a further push to a branch with an open pull request the tests run by themselves. The button "Approve workflows
  to run" can be ignored: it only repeats these tests.
- Temporary workflows on a branch need `continue-on-error: true` on every job. Cancel a run that waits for a free
  machine (macOS) within 10 minutes, because GitHub ends it as failed after about 15.

## Code

- `src/core` (TypeScript) is the calculation core. After a change run `npm run build` and commit `js/core.js`.
- `js` is the interface: plain JavaScript without a build step.
- The id `vacsim` in storage keys and files, and the share link format, must stay readable for old data.
- `npm test` runs everything; `npm run test:calc` runs only the tests without a browser, `npm run test:ui` those of the interface. A new file
  `test/*.test.js` is included by itself. Raise the version of Playwright in `test.yml` together with `package-lock.json`.
- Parts in the library hold generic typical values, no manufacturer's data.
