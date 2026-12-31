# Development

**CI profile** Interactive

Use Node from `.nvmrc` and pnpm from `package.json` (pnpm@11.5.2). Install dependencies with `pnpm install --frozen-lockfile`. Use `pnpm dev` for local work and `pnpm build` for the production bundle. The build already includes the TypeScript check.

## Checks

- Run `pnpm test` for the permanent storage, audio graph and transport regressions. The runtime and build checks run through CI.

CI validates the compiled HTML, repository-relative entry assets, Advent badge and social preview. Browser checks use Playwright 1.58.2 and the hosted Ubuntu Chrome build (the runner version is logged) at the GitHub Pages repository subpath. Browser checks cover 1440 × 900 and 390 × 844.
- `PLAY_URL="$url" PAGES_SITE_URL="https://olgaiv39.github.io/$name/" node qa/day10.cjs`
- `PLAY_URL="$url" node qa/session-reliability.cjs`

To run the smoke test locally, install `playwright@1.58.2` with npm in a temporary directory, run its `playwright install chromium`, and set `NODE_PATH` to that directory’s `node_modules`. Build the site, copy `dist` into a directory named `advent-of-slop-10-musical-instrument` under the HTTP server root, and run `node scripts/ci-browser.cjs http://127.0.0.1:4173/advent-of-slop-10-musical-instrument/`. Set `VITE_SITE_URL` to the canonical Pages URL when building for release.

## Timing and storage contracts

Transport uses the Web Audio clock with a 145 ms scheduling horizon. When a
main-thread stall consumes that horizon, expired events are skipped and the
next schedulable events retain their original phase. Stop and Pause
release already planned voices. Offline WAV keeps its own authored tail.

V1 saved data stays in `december-2000-v1`. Every automatic write first checks
the observed raw record. Recovery can download either copy, load a reviewed
valid saved record, or explicitly replace reviewed bytes. Compare and write
remain separate localStorage operations, so fully simultaneous writes can
race. This protection also cannot control writes from a pre-fix open tab.

## Review and release

Open a pull request targeting main. Initial topic-branch pushes run the build and model checks. Full browser checks run on pull requests, manual CI, deployment builds and reruns of topic-branch CI. CI evidence is attached to the workflow run. Use the manual CI audit input when reviewing pnpm advisories.

The owner merges after review. Publish runs the shared validation, uploads the tested artifact and deploys from main. The dependent verification job checks the expected release SHA and critical asset hashes after a bounded propagation period. If live verification fails after deployment succeeded, inspect the Pages URL and release marker in the verification log before retrying Publish. Checkout and validation use read-only permissions. The production URL is [December, 2000](https://olgaiv39.github.io/advent-of-slop-10-musical-instrument/).
