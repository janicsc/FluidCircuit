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
- Do not bypass the checks (`--no-verify`).

## Code

- `src/core` (TypeScript) is the calculation core. After a change run `npm run build` and commit `js/core.js`.
- `js` is the interface: plain JavaScript without a build step.
- The id `vacsim` in storage keys and files, and the share link format, must stay readable for old data.
- `npm test` runs everything; `npm run test:calc` runs only the calculation tests.
- Parts in the library hold generic typical values, no manufacturer's data.
