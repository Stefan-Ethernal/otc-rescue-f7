# CLAUDE.md — OTC Rescue

## Overview

OTC Rescue is a web application for two trading teams. A trade that failed at the own firm is taken to another desk,
and a case follows it until it is settled. `spec/product.md` says what it does and for whom.

## Stack

- Frontend: react (planned)
- Backend: NestJS (planned)

## Layout

- `.github/`: GitHub workflows, the ruleset and the PR template
- `docs/`: documentation
- `spec/`: the product, the contract of its API and the seed data
- `.claude/`: Claude Code settings, the core plugin's `ethernal.json`, `rules/`

## Commands

No commands yet: add the install, build, lint and test commands as they appear.

## Verification

- Before a push: no fast gate is set; add `gates.fast` to `.claude/ethernal.json`.
- Before a PR: no full gate is set; add `gates.full` to `.claude/ethernal.json`.
- API (nestjs): E2E tests against a real database (the one in `DATABASE_URL`; there is no
  Docker in this environment), then scripted
  HTTP requests against the running service.
- UI (react): Playwright E2E tests where the project has them, else Vitest component
  tests.
- Database (sql): migrations applied, and rolled back where the tool has a down path, on a
  disposable database.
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
