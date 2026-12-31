# Report: stage 2

The largest trades now need two approvals, and cases are settled in parts, as `docs/brief-2.md` asks. An installation of
stage 1 is updated with `pnpm db:migrate` and keeps what people entered. All four checks below passed on 31 December 2026.

The last commit on `main` that changed code is `103940f` (pull request 23). The checks ran on that code with only documents
changed since. `git diff --stat 103940f origin/main -- apps packages scripts e2e` shows nothing as long as this is still so.

Read the known gaps before real use. Three matter most for stage 2: a settlement cannot be taken back, a case above
1,500,000.00 that an approver created can wait for ever in a team with two approvers, and nobody can close a partly
settled case whose rest is never settled.

## What changed in stage 2

**Traders** settle an approved case in parts, each with an amount and a reference. Until all is settled, the case is
"Partly settled", and nobody can cancel it any more. The list and the case show how much is settled and how much is left.
What is settled frees the desk's open limit.

**Approvers** decide in pairs above 1,500,000.00: two different people, neither of whom created the case. The case stays
pending after the first approval. One rejection ends it, also then. The number in the navigation
counts only what waits for the person who looks; the page Approvals lists that first, then what waits for others. Approvers settle in parts too.

**Administrators** still create and decide nothing. They see approvals and settlements in the cases of both teams.

**The API** has the same 15 routes. Whoever calls it has to expect this:

- `POST /api/cases/{id}/approve` can leave a case `PENDING`, and answers 409 `ALREADY_APPROVED` to a second approval of
  the same person while the case is pending.
- `POST /api/cases/{id}/settle` takes an optional `amount`, and answers 422 `SETTLEMENT_TOO_LARGE` when it is more than what is
  left. Without an amount it settles all that is left, as before.
- `PARTIALLY_SETTLED` is a new status. Every case also has `approvalsNeeded`, `approvals`, `settledAmount` and `settlements`.
- The exported file has one more column at the end, `settledAmount`.

**Older cases** keep their state. One that was approved with one approval stays approved, whatever its amount. One that
still waits follows the new rule. One that was settled has one settlement of its whole amount.

## What still holds from stage 1

**Traders** see the clients and cases of their team. They enter a trade that failed, see which desks can take it with the
fee, and why the others cannot, confirm it, and get a case. Up to 500,000.00 it is approved at once, and up to 1,500,000.00
one approval is enough. They settle the cases of their team and cancel their own.

**Approvers** do everything a trader does. They approve or reject, with a reason, but never a case they created, and
may cancel any pending or approved case of the team.

**Administrators** see both teams and import clients from a CSV file, after a page has shown what will be added and
changed.

**Everybody** can search and narrow the list of cases, send its address on and save it as a file. The pages work at the
width of a phone and of a desktop, in a light and a dark scheme, and with a keyboard.

**The API** never creates a second case when a request to create one is sent again. When two people act on one case at the
same moment, one wins and the other is told. The exception is new: two approvals that a case both needs both count.

## How to run it

You need Node 24.11 or newer, pnpm 12 and a PostgreSQL 18 database that you own.

```bash
export DATABASE_URL=postgres://user@localhost:5432/otc_rescue
pnpm install
pnpm db:reset
pnpm start
```

The application is then at <http://localhost:3000>. `pnpm db:reset` deletes everything in that database, so never run it
on an installation that is in use. The people and their passwords for the demonstration are in `spec/seed.json`.
`.env.example` lists the five environment variables; only `DATABASE_URL` is required. `README.md` says what to do before
real use.

## How to update an installation

Stop the server first, then back up the database, get the new version, and run `pnpm install`, `pnpm db:migrate` and
`pnpm start`. At the end, ask everybody to reload their pages. "Update an installation" in `README.md` has the commands, and
the way back.

The old server must not run on the new database. It would still approve a case above 1,500,000.00 with one approval, and
nobody could tell that case from an older one afterwards.

A migration that fails changes nothing. One that succeeded can be undone only by restoring the backup, without what was
entered since.

## How to run the tests

The user of `DATABASE_URL` needs the right to create databases. `pnpm check:contract` and `pnpm check:clone` also need
`psql`, and the second one `curl`, a free port 3000 and a checkout without uncommitted changes. The browser tests need
Chromium once: `pnpm --filter @otc/e2e exec playwright install chromium`. CI runs all four for each pull request and for
`main`.

| Command                 | What it proves                                                                                          | Result on 31 December 2026                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm check`            | build, lint, types, unit tests with coverage, API tests on a real database, browser tests               | passed in 265 seconds: 668 unit tests (186 API, 482 pages), 163 API tests, 113 browser tests |
| `pnpm check:acceptance` | each sentence of the specification has a test or command that exists                                    | passed: 146 parts of the specification in 99 rows                                            |
| `pnpm check:contract`   | a program that knows only `spec/api.md` finds no difference in any route or error                       | passed in 11 seconds: 15 routes, 13 error codes                                              |
| `pnpm check:clone`      | the three commands work in a fresh clone, a restart keeps the data, and migrating again changes nothing | passed in 22 seconds, 11 of them to the first answer                                         |

Run `pnpm check` alone. In an earlier run on the same commit, the other three checks were started beside it, and 2 of the
113 browser tests failed (`the actions offered are those the API accepts` in `e2e/tests/roles.spec.ts`, as user-nora and as
user-nadia): the history of a case did not appear within 5 seconds. Alone, all passed. We take the load for
the cause, but did not prove it.

## What else was verified

These results were measured during stage 2 and not repeated for the final run.

| What                                                                      | Result                                                                                                                                                    | Measured on                                             |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Update of an installation of stage 1 (`6004f8c`) with 58 cases            | 30,403 fields in 748 answers of the API compared before and after: no difference. 5,960 checks of new fields: all right. Migrating again changed nothing. | `e020ad8` (pull request 22)                             |
| Work after the update, for the roles of both teams                        | 88 checks over HTTP and 62 steps on the screen without a failure; sessions and sign-in locks lasted                                                       | `e020ad8`                                               |
| Migration of 201,624 cases with 386,446 events, copies of data of stage 1 | 8.8 seconds; the settled amount of every case was right                                                                                                   | the migration of stage 2, unchanged since it was merged |
| Backup and restore as in `README.md`                                      | the restored database had the same dump as before the update, and stage 1 ran on such a backup                                                            | data of stage 1                                         |

Since `e020ad8`, a log line of the API and words and dialogs of the pages have changed. The browser tests of the final run
start from a migrated database of stage 1 too (`e2e/tests/upgrade.spec.ts`).

The tests check all nine people of the seed: over the API each sees exactly the clients and cases of their team.

A second agent reviewed each change. The security review of the whole stage has no open finding. A review of the whole walk through the
application, in 120 screenshots, looked at its usability; its major findings are fixed. The author and the reviewers were AI
agents. No person has reviewed the work. The plans, their deviations and the measurements are in `docs/plans/` and
`docs/efficiency/journal.d/`.

## Known gaps

"D" and a number name an entry of `DECISIONS.md`.

### Two approvals and settling in parts

| Gap                                                                                              | Effect                                                                                                                         | Next step                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| A settlement cannot be taken back or corrected                                                   | a wrong amount or reference stays in the case                                                                                  | decide with the desks how to correct one                     |
| Nobody can cancel or close a partly settled case whose rest is never settled                     | it stays open, and its rest counts towards the desk's limit for good                                                           | decide who may write off a rest                              |
| Above 1,500,000.00, a team with two approvers cannot finish a case that one of them created      | the case waits until a third approver joins or somebody ends it; both teams of the seed have two                               | a third approver per team, or let a trader enter such trades |
| The page cannot say that a team has too few approvers (D30)                                      | it says so only as a possibility, and not to everybody who opens the case                                                      | the people of a team in the API                              |
| Nobody is notified when a case waits for a second approval or has got its last one               | the page says so; people have to tell each other                                                                               | messages, if the teams want them                             |
| The API cannot recognize a repeated settlement (D28)                                             | a program that sends one again settles twice if both fit                                                                       | an id per settlement in `spec/api.md`                        |
| A settlement whose answer was lost can reach the server after the page has loaded the case again | the page warns that it may still arrive; if the person settles anew, both count if they fit                                    | the same id                                                  |
| Two people can settle within the moment that the page needs to look and send                     | the second person is not shown the first settlement beforehand; when both count, they still never come to more than the amount | a version of the case in `spec/api.md`                       |
| The number of settlements of a case has no limit (D26)                                           | somebody of the team could add very many                                                                                       | a limit, if it ever matters                                  |
| An update needs the server to be stopped (D29)                                                   | the teams cannot work meanwhile                                                                                                | none needed at this size                                     |

### Before real use

| Gap                                                                                                                  | Effect                                                                       | Next step                                             |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| The passwords of the seed are public                                                                                 | anybody can sign in                                                          | give each person a new password hash                  |
| No way to manage people, teams, desks or passwords                                                                   | changes need the database                                                    | a page for administrators                             |
| `COOKIE_SECURE` is off unless set, and the cookie has no `__Host-` prefix                                            | over plain HTTP the session can be read; a sibling subdomain could plant one | HTTPS, `COOKIE_SECURE=1`, then the prefix             |
| Sessions made with `TEST_CLOCK=1` in a later time stay valid                                                         | they work without the test clock too                                         | reset such a database before real use                 |
| Signing in is limited per email address, not per network address, and failed attempts for unknown addresses are kept | guessing across many addresses is not slowed, and the table grows            | a limit in the proxy, and a job that deletes old rows |
| One database role migrates and serves                                                                                | a flaw in the server could change the schema                                 | two roles                                             |
| No automatic backup, no monitoring                                                                                   | data loss and outages go unnoticed; `README.md` describes a backup by hand   | decide with whoever runs it                           |
| The ruleset in `.github/` is not active on GitHub, whose API returns an empty list                                   | nothing stops a push to `main`                                               | activate it in the settings of the repository         |

### In use

| Gap                                                                                                                                                                      | Effect                                                                                                                                           | Next step                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Nothing limits exports and imports that run at once                                                                                                                      | measured in stage 1: 20,000 cases took 1.7 to 5.6 seconds and are held in memory; the worst 5 MB import blocks the server for 0.7 to 1.8 seconds | a queue                                                |
| An import names at most 10,000 wrong lines, and mistakes after an unclosed quote only at the next try                                                                    | a second upload                                                                                                                                  | none needed for lists of this size                     |
| A colleague's import while a preview is open is overwritten                                                                                                              | the later file wins                                                                                                                              | a version in the API                                   |
| The saved list of clients keeps names exactly                                                                                                                            | a name that starts with `=` can run as a formula in a spreadsheet                                                                                | only administrators can import names; check the source |
| Nobody can list pending, approved and partly settled cases together, and the file does not name the team                                                                 | three lists; an administrator sees teams only on the page                                                                                        | needs a change of `spec/api.md`                        |
| An approval, rejection or cancellation, and every action of a program that calls the API, counts by the state the server finds, not the one on the screen                | cancelling from an old screen can cancel a case approved meanwhile; for a settlement the page looks first                                        | needs a change of `spec/api.md`                        |
| The API gives neither the server's day nor what is left of a desk's limit                                                                                                | the page cannot say "last day of consent" or "open now"                                                                                          | fields in the API                                      |
| The specification does not say whether the fee comes on top of the amount                                                                                                | the page shows both side by side                                                                                                                 | ask the desks                                          |
| The person to ask for a password is described, not named                                                                                                                 | the text on the sign-in page is general                                                                                                          | put in a name                                          |
| An unsent request, search words and a running export outlive signing out in the same tab                                                                                 | the next person at that computer could find them                                                                                                 | close the tab; clear them at sign-out                  |
| Text typed in a dialog is lost when the session ends                                                                                                                     | it has to be typed again                                                                                                                         | keep it as the new request does                        |
| The list cannot be searched by the reference of a settlement                                                                                                             | it is found only in the history of the case; the file has the last note of each case                                                             | needs a change of `spec/api.md`                        |
| A finished case shows the client and the desk as they are today                                                                                                          | they may differ from the day of the trade                                                                                                        | copies in the case, if the teams need them             |
| The list shows the one approver of an older large case without saying that one was enough then                                                                           | it can look as if one were missing; the case itself explains it                                                                                  | the same words in the list                             |
| On a page enlarged to 400 %, a dialog without a field opens with its focused button below the edge                                                                       | the person has to scroll                                                                                                                         | a layout for very low screens                          |
| A screen reader does not announce how many approvals the amount needs while it is typed                                                                                  | it is heard on the confirmation, before anything is created                                                                                      | a `role="status"` element in `entry-form.tsx`          |
| Small differences in looks: "0.40 %" on the new request and "0.40%" on the case; the button that saves the file is not at the right edge for an administrator at 1280 px | none on the work                                                                                                                                 | the same words, and a fixed place for the button       |

### Not verified

- No browser but Chromium, no screen reader, no real phone and no phone with its on-screen keyboard open was used, nor 200 %
  zoom. The automatic accessibility check of stage 1 did not see every dialog and state of the new request.
- Dropping a file on the import page was tested without a real mouse.
- The pages were walked with the test clock at a Wednesday morning. The real clock ran only in `pnpm check:clone`.
- Whether an unexpected database error writes values of a row to the log is not known.
- The update was tried on databases made for it, not on a copy of the installation that the teams use. Try it on a copy first.
- The migration ran on 201,624 cases, but the pages and the API were not measured at that size.

STATUS: STAGE 2 DONE
