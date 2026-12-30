# Task 01 — Workspace, gates, CI

**Goal:** An empty but running application: one command builds and serves the API and the user
interface on port 3000, and every check the later tasks rely on exists, runs in parallel and is
required in CI. `.claude/ethernal.json` names the fast and the full gate from here on.

**Estimate:** 0.5 h. **Branch:** `build/01-workspace`.
**PR title:** `build: set up the workspace, the gates and CI`.

**Touches:**

- Create: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.npmrc` (only if needed),
  `tsconfig.base.json`, `.oxlintrc.json`, `.prettierrc.json`, `.prettierignore`, `DECISIONS.md`
- Create: `packages/contract/package.json`, `packages/contract/index.d.ts`
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.build.json`,
  `apps/api/vitest.config.ts`, `apps/api/vitest.config.e2e.ts`, `apps/api/src/main.ts`,
  `apps/api/src/app.module.ts`, `apps/api/src/configure-app.ts`, `apps/api/src/config.ts`,
  `apps/api/src/config.spec.ts`, `apps/api/src/health/health.controller.ts`,
  `apps/api/test/health.e2e-spec.ts`
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`,
  `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/src/app.tsx`, `apps/web/src/app.test.tsx`,
  `apps/web/src/styles.css`, `apps/web/src/test-setup.ts`
- Create: `e2e/tsconfig.json`, `e2e/playwright.config.ts`, `e2e/support/app.ts`, `e2e/tests/smoke.spec.ts`
- Modify: `.claude/ethernal.json` (`gates`, `sourceGlobs`), `.github/workflows/ci.yml` (jobs),
  `.gitignore` (`*.tsbuildinfo`), `.env.example` (names), `CLAUDE.md` (Stack, Layout, Commands,
  Verification), `README.md` (how to run)

**Interfaces:**

- Consumes: nothing.
- Produces: the root scripts, `@otc/contract`, `configureApp(app)`, `test`/`expect` of
  `e2e/support/app.ts`, as in the index. `config.ts` exports `readConfig(env: NodeJS.ProcessEnv): Config` with
  `Config = { port: number; databaseUrl: string; testClock: boolean; cookieSecure: boolean; dbPoolMax: number }`
  (`DB_POOL_MAX`, 10 when missing).

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a built application, when `GET /api/health` is called, then 200 `{ "status": "ok" }` | test `health answers ok` (red at Step 3) |
| S2 | happy | Given a built application, when `/` and `/cases/case-0001` are opened, then the web page is served for both | test `the page is served at every address of the application` (red at Step 3) |
| S3 | negative | Given a built application, when `/assets/none.js` or `/api/none` is asked for, then 404, and never the page | test `an unknown asset and an unknown API route are 404` (red at Step 3) |
| S4 | negative | Given `DATABASE_URL` missing or `PORT=abc`, when the configuration is read, then it throws and names the variable | test `a missing or wrong variable is named` (red at Step 3) |
| S5 | negative | Given `TEST_CLOCK` is `0`, `true` or unset, when the configuration is read, then the test clock is off; only `1` turns it on | test `only 1 turns the test clock on` (red at Step 3) |
| S6 | interaction | Given `.claude/ethernal.json`, when the push gate runs `gates.fast` and `core:verify full` runs `gates.full`, then both commands exist and pass | live: `pnpm check:fast && pnpm check` → exit 0 |
| S7 | negative | Given a deliberate type error, lint error or failing test (one at a time, reverted), when `pnpm check:fast` runs, then it exits non-zero | live: `pnpm check:fast; echo $?` → not 0 for each |
| S8 | interaction | Given a clone without `node_modules`, when `pnpm install --frozen-lockfile` runs, then it exits 0 without asking for build approvals | live: see Verify → `exit 0` |
| S9 (round 0) | negative | Given `PORT` is `65536`, `-1`, `1.5` or `3000abc`, or `DB_POOL_MAX` is `0`, `-1` or `abc`, when `readConfig` runs, then it throws and names the variable | test `a number outside its range is named` (red at Step 3) |
| S10 (round 0) | negative | Given `PORT=` and `DB_POOL_MAX=` are empty, when `readConfig` runs, then 3000 and 10 apply; an empty `DATABASE_URL` throws | test `an empty variable counts as missing` (red at Step 3) |
| S11 (round 0) | negative | Given `COOKIE_SECURE` is `0`, `true` or unset, when `readConfig` runs, then `cookieSecure` is false; only `1` turns it on | test `only 1 turns the secure cookie on` (red at Step 3) |
| S12 (round 0) | negative | Given a malformed `DATABASE_URL` with a password, when `readConfig` throws, then the message names the variable but not its value | test `a wrong variable is named without its value` (red at Step 3) |
| S13 (round 0) | happy | Given a built application, when `/` is fetched, then the CSP is `'self'` without `upgrade-insecure-requests`, there is no `Strict-Transport-Security`, `index.html` is not cached and a hashed asset is cached for a year | test `the page works over plain HTTP and is never stale` in `smoke.spec.ts` (red at Step 3) |
| S14 (round 0) | negative | Given a built application, when `/api`, `/api/` or `POST /cases` is requested, then 404 as JSON; `/apiary` gets the page; an encoded `..` under `/assets/` never returns a file outside `apps/web/dist` | test `the fallback stops at whole path segments` in `smoke.spec.ts` (red at Step 3) |
| S15 (round 0) | interaction | Given the server is started from the root or from `apps/api`, when `/` is opened, then the page is served; given no `apps/web/dist`, then `GET /api/health` still answers 200 | tests `the page does not depend on the working directory` in `smoke.spec.ts` and `health answers without a web build` in `health.e2e-spec.ts` (red at Step 3) |
| S16 (round 0) | interaction | Given `pnpm start` is running, when its process gets SIGTERM, then the Node server ends and the port is free | live: Verify's start and `kill %1`, then `curl -s localhost:3101/api/health; echo $?` → `7` |
| S17 (round 0) | negative | Given one failing API test, then one failing Playwright test (each reverted), when `pnpm check` runs, then it exits non-zero and prints that failure | live: `pnpm check; echo $?` → not 0 for each |

## Steps

- [x] **Step 1: Set up the workspace.** `pnpm-workspace.yaml` with `apps/*`, `packages/*`, `e2e` and the
  `allowBuilds` of the index's facts; `packageManager` `pnpm@12.31.0` and `engines.node` `>=24.11`.
  Install every dependency of the plan now, newest stable, exact versions in the lockfile:
  - api: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`, the
    five `@prisma/orm-*` packages, `pg`, `temporal-polyfill`, `zod`, `luxon`, `@node-rs/argon2`, `helmet`;
    dev: `prisma`, `@nestjs/testing`, `supertest`, `fast-check`, `vitest`, `@vitest/coverage-v8`, the
    `@types/*` of `node` (24), `pg`, `luxon`, `supertest`, `express`
  - web: `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `zod`; dev: `vite`,
    `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `@vitest/coverage-v8`, `jsdom`,
    `msw`, `@testing-library/react`, `/user-event`, `/jest-dom`, `@types/react`, `@types/react-dom`
  - e2e: `@playwright/test`, `@axe-core/playwright`, `pg`; root dev: `typescript`, `oxlint`,
    `oxlint-tsgolint`, `prettier`

  Command: `pnpm install; echo "exit $?"`. Expected: `exit 0`.

- [x] **Step 2: Write the compiler, lint and format settings.** Strict TypeScript as
  `typescript:ts-conventions` asks (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitOverride`, `noFallthroughCasesInSwitch`); api `module: nodenext` with decorators and
  metadata, web `module: esnext`, `moduleResolution: bundler`, `noEmit`. `tsconfig.build.json` leaves out
  `*.spec.ts` and `test/`. Both Vitest configs exclude `dist`. Oxlint type-aware with the convention's
  banned patterns as errors, relaxed in tests only where it says so. Prettier ignores `spec/`, `docs/`, `.claude/`, `.github/`,
  the emitted contract files, `migrations/` and the lockfile.
  Command: `pnpm exec oxlint --version`. Expected: a version.

- [x] **Step 3: Write the failing tests and see them fail.** `config.spec.ts`, `health.e2e-spec.ts`
  (supertest), `smoke.spec.ts` (Playwright), `app.test.tsx` (the page names the product). `e2e/support/app.ts`
  starts `node apps/api/dist/main.js` on a free port per worker, waits for `/api/health`, stops it at the
  end and prints the server's output when a test fails. Playwright and the API suite use two workers each.
  Command: `pnpm test:unit; pnpm test:api; pnpm test:e2e`. Expected: each fails because the code is missing.

- [x] **Step 4: Implement the two applications.** `main.ts` creates the app with `bodyParser: false`,
  calls `configureApp`, enables shutdown hooks and listens on `PORT` (default 3000). `configureApp`:
  `helmet` with a content security policy of `'self'` and without `upgrade-insecure-requests` and HSTS
  (the application is also served over plain HTTP); static files of `apps/web/dist` (hashed assets
  cached for a year, `index.html` never); `index.html` for any other `GET` outside `/api` and `/assets`.
  The API answers errors as JSON. Vite proxies `/api` to port 3000 in development.
  Command: `pnpm build && pnpm test:unit && pnpm test:api && pnpm test:e2e`. Expected: all pass.

- [x] **Step 5: Write `@otc/contract`.** Exactly the shapes of `spec/api.md`, as types in `index.d.ts`
  (no runtime code, so nothing has to be built before another package).
  Command: `pnpm typecheck`. Expected: exit 0.

- [x] **Step 6: Write the root scripts.** As in the index. `check:fast` runs lint (Oxlint and
  `prettier --check`), typecheck and unit tests at the same time; `check` builds once, then runs those
  three, `test:api` and `test:e2e` at the same time; a failure of one fails the whole and its output is
  readable. `start` is `build` and then `node apps/api/dist/main.js` (task 02 adds the migration).
  Arguments pass through to the runner: `pnpm test:api <file>`, `pnpm test:e2e <file>`.
  Command: `time pnpm check:fast && time pnpm check`. Expected: exit 0, the fast gate under 60 s.

- [x] **Step 7: Name the gates.** In `.claude/ethernal.json`: `"gates": { "fast": { "run": "pnpm
  check:fast" }, "full": { "run": "pnpm check" } }` and `sourceGlobs` for `apps/**`, `packages/**` and
  `e2e/**` TypeScript, TSX and CSS. Run S7 with three scratch changes and revert them.
  Command: `python3 -m json.tool .claude/ethernal.json >/dev/null && pnpm check:fast`. Expected: exit 0.

- [x] **Step 8: Extend CI.** In `ci.yml`, by `.claude/rules/workflows.md`, three jobs with the index's
  pins, Node 24 and the pnpm of `packageManager`: `static` (lint, typecheck, unit, build), `api` and `ui`
  (each with a `postgres` service from the pinned image, a health check, `DATABASE_URL` set to that
  throw-away database; `ui` installs Chromium with `--with-deps` and uploads the Playwright report on
  failure). `ci-ok` needs all of them; `workflow-lint` and `security` stay as they are.
  Command: `python3 -c "import re;t=open('.github/workflows/ci.yml').read();assert not re.search(r'uses: (?!.*@[0-9a-f]{40} #)',t)"`.
  Expected: exit 0; `actionlint` and `zizmor` too, installed outside the repository.

- [x] **Step 9: Write the documents.** `DECISIONS.md`: every decision D1 to D14 of the index and the
  technology choices (Prisma 8 although it is new: the project's rule asks for the newest stable; types-only
  contract package; one process and one origin; Oxlint; database per test worker), each with its reason
  and the option turned down. `CLAUDE.md`: fill Stack, Layout, Commands and Verification from what now
  exists, at most 150 lines. `README.md`: requirements, `pnpm install` and `pnpm start` (task 02 adds `pnpm db:reset`), development, tests.
  `.env.example`: `DATABASE_URL`, `PORT`, `TEST_CLOCK`, `COOKIE_SECURE`, `DB_POOL_MAX`, names only, each explained.
  Command: `grep -c '^## ' DECISIONS.md`. Expected: at least 14.

- [x] **Step 10: Commit.**

  ```bash
  git add -A
  git commit -m "build: set up the workspace, the gates and CI"
  ```

## Verify

```bash
pnpm check:fast && pnpm check
d=$(mktemp -d) && git clone -q . "$d/c" && (cd "$d/c" && pnpm install --frozen-lockfile; echo "exit $?")
PORT=3101 pnpm start & until curl -sf localhost:3101/api/health; do :; done; kill %1
python3 -c "import json;g=json.load(open('.claude/ethernal.json'))['gates'];print(g['fast']['run'],'|',g['full']['run'])"
gh pr checks --watch
```

Expected: both gates exit 0 (S1–S6); `exit 0` in the clone (S8); `{"status":"ok"}`;
`pnpm check:fast | pnpm check`; every CI job green. S7 is proven at Step 7.

## Done when

- `pnpm start` serves the page and the API on one port (S1, S2, S3), and wrong settings are named (S4, S5).
- Both gates are named in `.claude/ethernal.json`, pass, and fail on a broken change (S6, S7).
- A clean install needs no approval (S8), and `ci-ok` depends on the new jobs.
