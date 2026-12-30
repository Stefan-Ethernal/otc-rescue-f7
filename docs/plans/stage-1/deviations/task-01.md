# Task 01 deviations

- Decided (class 4): `actionlint` and `zizmor` are installed outside the repository and run before the PR. Evidence: `.claude/rules/workflows.md` asks for both on a changed workflow. Undo: restore the line in Step 8.
- Decided (class 4): Prettier also ignores `.claude/` and `.github/`. Evidence: the files there are written by the playbook's tools in their own format. Undo: remove the two entries from `.prettierignore`.
- Decided (class 4): `README.md` names `pnpm db:reset` only once task 02 adds it. Evidence: task 01 creates no such script. Undo: none needed, task 02 adds the line.
- Decided (class 4): `ErrorCode` of `@otc/contract` stays exactly the table of `spec/api.md`, without a code for a 500. Evidence: task 04 adds `INTERNAL_ERROR` to the API's own type only. Undo: add the member to `index.d.ts`.
- Decided (class 3): `e2e/package.json` exists although Touches omits it. Evidence: Step 1 makes `e2e` a workspace package with its own dependencies. Undo: move them to the root.
- Decided (class 3): `configureApp(app, webRoot?)` has an optional second parameter. Evidence: S15 needs a missing web build, and `configureApp(app)` still works. Undo: drop the parameter and that test.
- Decided (class 3): the agent skills shipped by `prisma` and `@prisma/orm-postgres` are denied in `pnpm-workspace.yaml`. Evidence: pnpm 12 listed them as awaiting approval during the install. Undo: remove the `permissions` block.
- Decided (class 4): `PORT=0` is refused. Evidence: nobody could know which port was opened. Undo: allow 0 in `config.ts`.
- Decided (class 4): the page is sent with `no-cache`, so a browser asks again each time. Evidence: S13 wants it never stale. Undo: change `PAGE_CACHE`.
- Decided (class 4): `baseURL` of the Playwright fixtures stays test-scoped and reads a worker-scoped `server`. Evidence: Playwright defines `baseURL` as test-scoped. Undo: none needed.
- Decided (class 4): PostgreSQL in CI uses `trust` authentication. Evidence: it is a throw-away database and the workflow needs no password. Undo: set `POSTGRES_PASSWORD`.
- Decided (class 4): the root has the scripts `dev:web` and `format` too. Evidence: the README needs a command for development. Undo: delete them.
- Decided (class 3): the server logs `Listening on port <n>`, and the Playwright fixture waits for that line of its own server and tries again on a taken port. Evidence: review finding 2, two workers could share one server unnoticed. Undo: wait for `/api/health` only.
- For task 05: in `e2e/support/app.ts`, `stop()` always waits for the `close` of the child (a promise made right after `spawn`), so that the output of a server that ended is complete before the error is built. Why: review finding 3 of task 01. Approved by: main session.
- For task 05: where the sign-in page describes the product, say what it does: "Find another desk for a trade that failed at our own firm, and follow it until it is settled." Why: UX review of task 01, finding 1. Approved by: main session.
