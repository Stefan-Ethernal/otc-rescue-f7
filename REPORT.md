# Report: stage 1

OTC Rescue is finished as `spec/product.md` describes it. All four parts of the verification below passed on
30 December 2026, on commit `f9b43f2` of pull request 16; later commits change documents only.

## What was built

**Traders** see the clients and cases of their team. They enter a trade that failed, see which desks can take it
with the fee, and why the others cannot, confirm it, and get a case. Up to 500,000.00 it is approved at once. They
settle approved cases and cancel their own.

**Approvers** do everything a trader does. The page Approvals and a number in the navigation show what waits for
them. They approve or reject, with a reason, but never a case they created, and may cancel any case of the team.

**Administrators** see both teams, but create and decide nothing. They import clients from a CSV file, after a
page has shown what will be added and changed.

**Everybody** can search and narrow the list of cases, send its address on and save it as a file. The pages work on
a phone and a desktop, in a light and a dark scheme, and with a keyboard.

**The API** has the 15 routes of `spec/api.md`. Sending a request to create a case again never creates a second
case. When two people act on one case at the same moment, one wins and the other is told.

## How to run it

You need Node 24.11 or newer, pnpm 12 and a PostgreSQL 18 database that you own.

```bash
export DATABASE_URL=postgres://user@localhost:5432/otc_rescue
pnpm install
pnpm db:reset
pnpm start
```

The application is then at <http://localhost:3000>. `pnpm db:reset` deletes everything in that database. The people
and their passwords for the demonstration are in `spec/seed.json`. `.env.example` lists the five environment
variables; only `DATABASE_URL` is required. `README.md` says what to do before real use.

## How to run the tests

The user of `DATABASE_URL` needs the right to create databases. `pnpm check:contract` and `pnpm check:clone` also need
`psql`, and the second one `curl` and a free port 3000.

| Command                 | What it proves                                                                            | Time here        |
| ----------------------- | ----------------------------------------------------------------------------------------- | ---------------- |
| `pnpm check`            | build, lint, types, unit tests with coverage, API tests on a real database, browser tests | about 4 minutes  |
| `pnpm check:acceptance` | each sentence of the specification has a test or command that exists                      | 1 second         |
| `pnpm check:contract`   | a program that knows only `spec/api.md` finds no difference in any route or error         | about 20 seconds |
| `pnpm check:clone`      | the three commands work in a fresh clone, twice, and a restart keeps the data             | about 40 seconds |

The browser tests need Chromium once: `pnpm --filter @otc/e2e exec playwright install chromium`. CI runs all of
these for each pull request and for `main`.

## What was verified

| Check                   | Result                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm check`            | passed in 3.9 minutes: 505 unit tests (175 API, 330 pages), 128 API tests, 88 browser tests |
| `pnpm check:contract`   | passed in 12 seconds: 15 routes, 11 error codes                                             |
| `pnpm check:clone`      | passed in 21 seconds, 10 of them to the first answer                                        |
| `pnpm check:acceptance` | passed: 126 parts of the specification in 82 rows                                           |

The roles were tested as nine people. Over the API each sees exactly the clients and cases of their team. On the
screen the five that stand for the roles and teams opened every page, and a trader, an approver and an administrator
were offered exactly the actions that the product allows them.

Each change was also reviewed for its code and, where it touched security, by a second reviewer; the finished
application had a security review of the whole, without a finding above "low". These reviewers were AI agents,
and so was the author. No person has reviewed the work. The plan, its deviations and the measurements are in
`docs/plans/stage-1/` and `docs/efficiency/journal.d/`.

## Known gaps

Before real use:

| Gap                                                                                                                  | Effect                                                                       | Next step                                             |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| The passwords of the seed are public                                                                                 | anybody can sign in                                                          | give each person a new password hash                  |
| No way to manage people, teams, desks or passwords                                                                   | changes need the database                                                    | a page for administrators                             |
| `COOKIE_SECURE` is off unless set, and the cookie has no `__Host-` prefix                                            | over plain HTTP the session can be read; a sibling subdomain could plant one | HTTPS, `COOKIE_SECURE=1`, then the prefix             |
| Sessions made with `TEST_CLOCK=1` in a later time stay valid                                                         | they work without the test clock too                                         | reset such a database before real use                 |
| Signing in is limited per email address, not per network address, and failed attempts for unknown addresses are kept | guessing across many addresses is not slowed, and the table grows            | a limit in the proxy, and a job that deletes old rows |
| One database role migrates and serves                                                                                | a flaw in the server could change the schema                                 | two roles                                             |
| No backup, no monitoring                                                                                             | data loss and outages go unnoticed                                           | decide with whoever runs it                           |
| The ruleset in `.github/` is not active on GitHub                                                                    | nothing stops a push to `main`                                               | activate it in the settings of the repository         |

In use:

| Gap                                                                                                   | Effect                                                                                                                      | Next step                                              |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Nothing limits exports and imports that run at once                                                   | 20,000 cases took 1.7 to 5.6 seconds and are held in memory; the worst 5 MB import blocks the server for 0.7 to 1.8 seconds | a queue                                                |
| An import names at most 10,000 wrong lines, and mistakes after an unclosed quote only at the next try | a second upload                                                                                                             | none needed for lists of this size                     |
| A colleague's import while a preview is open is overwritten                                           | the later file wins                                                                                                         | a version in the API                                   |
| The saved list of clients keeps names exactly                                                         | a name that starts with `=` can run as a formula in a spreadsheet                                                           | only administrators can import names; check the source |
| Nobody can list pending and approved cases together, and the file does not name the team              | two lists; an administrator sees teams only on the page                                                                     | needs a change of `spec/api.md`                        |
| An action counts by the state the server finds, not the one on the screen                             | cancelling from an old screen can cancel a case approved meanwhile                                                          | needs a change of `spec/api.md`                        |
| The API gives neither the server's day nor what is left of a desk's limit                             | the page cannot say "last day of consent" or "open now"                                                                     | fields in the API                                      |
| The specification does not say whether the fee comes on top of the amount                             | the page shows both side by side                                                                                            | ask the desks                                          |
| The person to ask for a password is described, not named                                              | the text on the sign-in page is general                                                                                     | put in a name                                          |
| An unsent request, search words and a running export outlive signing out in the same tab              | the next person at that computer could find them                                                                            | close the tab; clear them at sign-out                  |
| Text typed in a dialog is lost when the session ends                                                  | it has to be typed again                                                                                                    | keep it as the new request does                        |

Not verified:

- No screen reader, real phone, Safari or Firefox was used, nor 200 % zoom. The automatic accessibility check did not
  see every dialog and state of the new request.
- Dropping a file on the import page was tested without a real mouse.
- The pages were walked with the test clock at a Wednesday morning. The real clock ran only in `pnpm check:clone`.
- Whether an unexpected database error writes values of a row to the log is not known.

STATUS: STAGE 1 DONE
