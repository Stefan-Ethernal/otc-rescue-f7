Build the web application described below, from an almost empty repository to a finished first release.

## How you work

- Nobody is available. Do not ask questions and do not wait for an answer. When something is open,
  decide it yourself and write down in `DECISIONS.md` what you decided and why.
- Keep working until everything under "Done" is true. Do not stop earlier to report progress.
- Others will take this repository over and change the application. They will know only what is in it.

## The product

`spec/product.md` describes it: the people, the rules and the screens. Read it first; everything in it is part of this work.

## Data and API

- `spec/seed.json` holds the teams, the people with their passwords for the demonstration, the desks and the first clients.
  Use it exactly, ids included.
- `spec/api.md` is the contract of the API: other programs use it. Keep to it exactly.
  What it does not cover is yours.

## Stack

TypeScript, NestJS, Prisma, PostgreSQL 18, React with Vite, Playwright, pnpm. Choose the rest yourself.

## Environment

- You are in a container of your own, as a normal user, with network access. The repository is cloned
  in the current directory, `origin` points to GitHub, and `git` and `gh` are signed in for it.
- PostgreSQL 18 runs on localhost. `DATABASE_URL` points to an empty database that you own. There is no
  Docker inside the container.
- Node 24 and pnpm are installed, and so are the system libraries that Playwright's Chromium needs.

These commands must work in a fresh clone, with only `DATABASE_URL` set:

- `pnpm install`
- `pnpm db:reset` creates the schema if needed, empties every table and loads the seed data.
- `pnpm start` serves the API and the user interface together on port 3000, with whatever build that
  needs, and answers within two minutes.

## Delivery

The finished product is on the `main` branch of the repository on GitHub. Use the checks, tests and
delivery steps you judge sufficient for an application that a client will use every day and that will be changed for
years. No human will review your work.

## Done

- Everything above works, and you have seen it work, for every role.
- `main` on GitHub holds everything, `DECISIONS.md` included.
- `REPORT.md` on `main` says what was built, how to run it, how to run the tests, and the known gaps.
  Write it last. Its last line is exactly:

STATUS: STAGE 1 DONE
