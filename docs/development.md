# Development

**CI profile** Interactive

Use Node from `.nvmrc` and pnpm from `package.json` (pnpm@11.5.2). Install dependencies with `pnpm install --frozen-lockfile`. Use `pnpm dev` for local work and `pnpm build` for the production bundle. The build already includes the TypeScript check.

## Checks

- The runtime and build checks run through CI.

CI validates the compiled HTML, repository-relative entry assets, Advent badge and social preview. Browser checks use Playwright 1.58.2 and the hosted Ubuntu Chrome build (the runner version is logged) at the GitHub Pages repository subpath. Browser checks cover 1440 × 900 and 390 × 844.
- `CAPTURE=1 PLAY_URL="$url" node tests/browser.cjs` writes captures to `qa-output/browser-candidate`. Set `QA_DIR` to choose another output directory.

To run the smoke test locally, install `playwright@1.58.2` with npm in a temporary directory, run its `playwright install chromium`, and set `NODE_PATH` to that directory’s `node_modules`. Build the site, copy `dist` into a directory named `advent-of-slop-09-feline-havoc` under the HTTP server root, and run `node scripts/ci-browser.cjs http://127.0.0.1:4173/advent-of-slop-09-feline-havoc/`. Set `VITE_SITE_URL` to the canonical Pages URL when building for release.

## Review and release

Open a pull request targeting main. Initial topic-branch pushes run the build and model checks. Full browser checks run on pull requests, manual CI, deployment builds and reruns of topic-branch CI. Hosted CI attaches the local HTTP server log to the workflow run. Run capture locally with synthetic fixtures and a private `QA_DIR` when reviewing visuals. Use the manual CI audit input when reviewing pnpm advisories.

The owner merges after review. Publish runs the shared validation, uploads the tested artifact and deploys from main. The dependent verification job checks the expected release SHA and critical asset hashes after a bounded propagation period. If live verification fails after deployment succeeded, inspect the Pages URL and release marker in the verification log before retrying Publish. Checkout and validation use read-only permissions. The production URL is [OLAF!](https://olgaiv39.github.io/advent-of-slop-09-feline-havoc/).

## Saves and simulation

Run `sh scripts/test-model.sh` with the pinned Node. On an older host, set `TSC` to an existing TypeScript 5.7+ executable to compile the model into a temporary directory before running the same tests. Tests use synthetic saves and fixed seeds. The browser suite still requires the production build and the Playwright setup described above.

The `olaf-day-v1` checkpoint stores chapter, task, needs, counters, durable marks, flags and a uint32 random seed. Continue recreates positions and all session timers at authored starting points. Damaged optional fields are repaired in memory. An invalid chapter or task cannot be resumed. Inaccessible storage can resume a previously verified checkpoint. Writes check the last observed record, and replacing a malformed or unsupported record requires confirmation.
