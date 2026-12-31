# CLAUDE.md — OTC Rescue

## Overview

OTC Rescue is a web application for two trading teams. A trade that failed at the own firm is taken to another desk,
and a case follows it until it is settled. `spec/product.md` says what it does and for whom.

## Stack

- TypeScript 7.1 on Node 24, in a pnpm 12 workspace; Oxlint (type-aware) and Prettier
- Backend: NestJS 12, Zod 4, PostgreSQL 18, Prisma 8 (not 7: no `generate`, no `@prisma/client`)
- Frontend: React 19, Vite 8, Tailwind CSS 4; React Router 8 and TanStack Query 5
- Tests: Vitest 5, supertest, Testing Library, Playwright 1.66

## Layout

- `apps/api/`: the NestJS service; `src/configure-app.ts` holds the security headers and serves the
  build of `apps/web`, `src/config.ts` reads the environment;
  `src/db/` holds the client, the seed and the passwords
- `apps/api/src/prisma/`: `contract.prisma` is the schema; `apps/api/src/prisma/contract.json` and its `contract.d.ts` are
  emitted from it. `apps/api/migrations/`: planned by Prisma, never edited once merged
- `apps/web/`: the React application
- `packages/contract/`: the types of the API's JSON, without runtime code
- `e2e/`: Playwright tests; `support/app.ts` starts one server per worker
- `ANSWERS.md`: the answers to the reports of users, in their words
- `DECISIONS.md`: what the specification leaves open, and how it was settled
- `.github/`: GitHub workflows, the ruleset and the PR template
- `docs/`: `docs/architecture.md`, `docs/acceptance.md` (the proof for each sentence of `spec/`); the briefs `docs/brief.md`
  (stage 1), `docs/brief-2.md` (stage 2: two approvals, settling in parts) and `docs/brief-3.md` (stage 3: three reports of
  users, handing a case over); the plans `docs/plans/stage-1/`, `docs/plans/stage-2/` and `docs/plans/stage-3/`
- `apps/api/test/fixtures/stage-1.sql` and `apps/api/test/fixtures/stage-2.sql`: databases of the earlier stages, never edited;
  the tests of the migrations restore them
- `scripts/`: the three checks from outside, see Commands
- `REPORT.md`: what was built, how it was verified and what is missing
- `spec/`: the product and the contract of its API, brought up to date with every change of the behaviour, and
  the seed data, `seed.json`, which is never edited
- `.claude/`: Claude Code settings, the core plugin's `.claude/ethernal.json`, `rules/`

## Commands

- `pnpm install`: install; a new worktree needs its own
- `pnpm start`: build, migrate and serve everything on port 3000 (`PORT`); needs `DATABASE_URL`
- `pnpm db:reset`: migrate the database of `DATABASE_URL` and replace all its data by `spec/seed.json`
- `pnpm db:migrate`: only apply the pending migrations; `pnpm start` does it too
- `pnpm db:plan --name <change>`: after an edit of `contract.prisma`, emit the contract and plan its
  migration. Read the SQL it prints and commit all of it. A new required column on a
  table with rows needs `--backfill <Model>.<field>`: complete the placeholders, then run `migration.ts` (README, "Change
  the database"). A new table also goes into the `TRUNCATE`
  of `src/db/seed.ts`
- `pnpm dev:web`: the user interface with live reload, beside a running `pnpm start`
- `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm format`
- `pnpm test:unit`; one file: `pnpm --filter @otc/api test:unit src/config.spec.ts`
- `pnpm test:api`; one file: `pnpm test:api test/health.e2e-spec.ts`
- `pnpm test:e2e`, after `pnpm build`; one file: `pnpm test:e2e tests/smoke.spec.ts`

- `pnpm check:acceptance`: each sentence of `spec/` has a test that exists; run it after renaming a test
- `pnpm check:contract`: calls every route and compares it with `spec/api.md`
- `pnpm check:clone`: the README's commands in a fresh clone, then migrating again; commit first, port 3000 must be free;
  needs `psql` and `curl`, the contract check only `psql`

## Verification

- Before a push: `pnpm check:fast` (lint, types, unit tests).
- Before a PR: `pnpm check` (build, then the fast gate, the API and the Playwright tests), and
  the three `check:` commands, which CI runs too.
- API (nestjs): E2E tests over HTTP (`apps/api/test`) against a real database beside the one in
  `DATABASE_URL`, never in it (there is no Docker in this environment;
  `test/support/test-database.ts` creates and drops them), then scripted HTTP requests
  against the running service.
- UI (react): Playwright tests in `e2e/tests` against the built application, Vitest component tests
  next to the components.
- Database (sql): migrations applied on a disposable database; Prisma has no down path, so a
  mistake is fixed by a further migration.
- A changed workflow: `actionlint` and `zizmor`.
- Then ask Claude to run its verify skill: a Scenario, Layer, Outcome table from real output.
- Results come from real output; anything not run is reported as not run.

## Rules

- Conventional commits, `<type>(<scope>): <summary>`. Why: the squash commit takes the PR
  title, and a readable history is the project's record of changes.
- One task = one branch = one small PR with one boundary. Why: a small PR is reviewed well.
- New environment variables go into `.env.example` with a name and no value. Why: secrets stay
  out of git and out of the model's context.
- Adopt the newest stable release of a dependency; fix the code instead of pinning back. Why:
  old versions pile up security fixes that are hard to catch up on.

## Don't

- Don't push to `main` or force-push; open a PR.
- Don't merge with a red or missing required check.
- Don't read, print or commit `.env` files.
- Don't describe unverified behaviour as verified.
