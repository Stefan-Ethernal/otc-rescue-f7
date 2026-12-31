# Report: stage 3

Three reports of users are answered, and a case can be handed over to a colleague, as `docs/brief-3.md` asks. An installation of
stage 1 or 2 is updated with `pnpm db:migrate` and keeps what people entered. All four checks below passed on 31 December 2026.

The last commit on `main` that changed code is `0e49b83` (pull request 33). The checks ran on that code with only documents
changed since. `git diff --stat 0e49b83 origin/main -- apps packages scripts e2e spec` shows nothing as long as this is still so.

Read the known gaps before real use. Three matter most for stage 3: nobody is told that they received a case, a case can wait for ever once too many approvers have owned it, and a handover cannot be taken back by the trader who made it.

## The three reports

`ANSWERS.md` has an answer for each person, in their words. Send each person only their own section: the two teams do not see each other's clients.

- [Adam](ANSWERS.md#adam-the-client-file-from-zurich), the client file from Zurich: a mistake of ours. The import now reads files separated by semicolons as well as by commas (D31).
- [Sami](ANSWERS.md#sami-cases-that-the-search-did-not-find), cases that the search did not find: a mistake of ours. The search now ignores accents: "cafe zoe" finds "Café Zoë Holding" (D32).
- [Nora](ANSWERS.md#nora-tidewater-says-that-its-limit-is-reached), the limit of Tidewater: the limit was right, the message was not. The open cases of both teams count, and the page now says so (D33).

## What changed in stage 3

**Every case has an owner**, at first the person who created it. The case, the list and Approvals show the owner; who created the case stays visible.

**Traders** hand their own open cases over to a trader or approver of their team, with a note if they like. After that the
new owner can cancel the case or hand it on, and the old one no longer can. Every trader and approver of the team can still settle it.

**Approvers** hand over any open case of their team, or take it over themselves. Whoever owns a case, or has ever owned it, can never approve or
reject it. Whoever has approved a case cannot become its owner. An approval given before a handover still counts.

**Administrators** see owners and handovers in the cases of both teams, and hand nothing over. Their import also names more clearly what is wrong in a file.

**Traders and approvers** can narrow the list to their own cases with "Only my cases", and save that list as a file.

**The API** has two new routes and now has 17. Whoever calls it has to expect this:

- `POST /api/cases/{id}/handover` hands a case over. `GET /api/team` lists the traders and approvers of one's own team.
- Every case also has `owner` and `previousOwners`. `GET /api/cases` and its file take `mine`.
- `ALREADY_OWNER` (409) and `HAS_APPROVED` (422) are new codes, and `HANDED_OVER` is a new type of event.
- Cancelling answers 403 to a trader who is not the owner; before it was the creator who counted. Approving and rejecting answer 403 to every owner, past or present.
- The exported file keeps its columns. It has none for the owner.

**Older cases** belong to whoever created them. Nothing else about them changed.

## What still holds from before

**Traders** see the clients and cases of their team. They enter a trade that failed, see which desks can take it with the
fee, and why the others cannot, confirm it, and get a case. Up to 500,000.00 it is approved at once, up to 1,500,000.00
one approval is enough, and above that two different approvers are needed. The team settles a case at once or in parts. Once a part is
settled, nobody can cancel the case.

**Approvers** do everything a trader does. They approve or reject, with a reason, and may cancel any pending or approved case of the team.

**Administrators** see both teams and import clients from a CSV file, after a page has shown what will be added and
changed.

**Everybody** can search and narrow the list of cases, send its address on and save it as a file. The pages work at the
width of a phone and of a desktop, in a light and a dark scheme, and with a keyboard.

**The API** never creates a second case when a request to create one is sent again. When two people act on one case at the
same moment, one wins and the other is told, except that two approvals that a case both needs both count.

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

The old server must not run on the new database. It does not know who owns a case, so an approver could approve a case that they own by now. A server
of stage 1 would also approve a case above 1,500,000.00 with one approval.

A migration that fails changes nothing. One that succeeded can be undone only by restoring the backup, without what was
entered since.

## How to run the tests

The user of `DATABASE_URL` needs the right to create databases. `pnpm check:contract` and `pnpm check:clone` also need
`psql`, and the second one `curl`, a free port 3000 and a checkout without uncommitted changes. The browser tests need
Chromium once: `pnpm --filter @otc/e2e exec playwright install chromium`. CI runs all four for each pull request and for
`main`.

| Command                 | What it proves                                                                                          | Result on 31 December 2026, commit `31e5b7e`                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm check`            | build, lint, types, unit tests with coverage, API tests on a real database, browser tests               | passed in 321 seconds: 899 unit tests (221 API, 678 pages), 212 API tests, 142 browser tests |
| `pnpm check:acceptance` | each sentence of the specification has a test or command that exists                                    | passed: 169 parts of the specification in 116 rows                                           |
| `pnpm check:contract`   | a program that knows only `spec/api.md` finds no difference in any route or error                       | passed in 9 seconds: 17 routes, 15 error codes                                               |
| `pnpm check:clone`      | the three commands work in a fresh clone, a restart keeps the data, and migrating again changes nothing | passed in 19 seconds, 9 of them to the first answer                                          |

The commit `31e5b7e` is the one before this report on the branch of its pull request; its code is that of `0e49b83`.

Run `pnpm check` alone: other work on the same machine makes the browser tests slow. While other checks ran beside it, one browser test once took longer than its 30 seconds
(`typed text is only text` in `e2e/tests/case.spec.ts`, on pull request 29). It has passed in every run since. We take the load for the cause, but did not prove it.

## What else was verified

| What                                                                                                           | Result                                                                                                                                                        | Measured on                 |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Update of an installation of stage 2 (`1ff9d14`) with 32 cases, by the steps of `README.md` without the backup | 432 answers of the API for nine people compared before and after: no difference beside `owner` and `previousOwners`. Every older case belongs to its creator. | `0e49b83`                   |
| Work after that update, over HTTP                                                                              | handing over, refusals, the second approval, settling the rest, one's own cases and their file: nothing wrong                                                 | `0e49b83`                   |
| 25 statements of `ANSWERS.md`, tried on the running application                                                | all hold; the advice for Excel was not tried                                                                                                                  | pull request 33             |
| The walk of a case through two owners, from the request to the file, in 36 screenshots                         | a usability review found 5 major points; one is fixed, four are in the known gaps below                                                                       | pull request 33             |
| Update of an installation of stage 1 (`6004f8c`) with 58 cases                                                 | measured in stage 2: no difference in 748 answers. In stage 3 the tests repeat it with a smaller database of stage 1.                                         | `e020ad8` (pull request 22) |

The browser tests of the final run also start from migrated databases of stages 1 and 2 (`e2e/tests/upgrade.spec.ts`). For each trader and
approver of team North, the administrator and several chains of owners, they check that the page offers exactly the actions that the API accepts
(`e2e/tests/roles.spec.ts`). Over the API, each of the nine people of the seed sees exactly the clients and cases of their team.

A second agent reviewed each change, and the changes of files from outside, of rights and of their tests also got a security review. No blocker or major finding of these
code and security reviews is open. Usability reviews looked at each changed screen; the major points that we did not change are in the known gaps, the smaller ones in the pull requests.
The author and the reviewers were AI agents. No person has reviewed the work. The plans, their deviations and the measurements are in `docs/plans/` and
`docs/efficiency/journal.d/`.

## Known gaps

"D" and a number name an entry of `DECISIONS.md`.

### Handing over

| Gap                                                                                                                                                                                                  | Effect                                                                                                                                                                | Next step                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Nobody is told that they received a case                                                                                                                                                             | the page asks to tell the person; the new owner finds the case under "Only my cases", without a mark that it is new                                                   | messages, or a mark in the list                             |
| Every owner is excluded from approving for good. A team with two approvers cannot finish a case above 1,500,000.00 once one of them has owned it, nor any case that needs an approval once both have | the case waits until a third approver joins or somebody ends it; the dialog of the handover warns before (D38), Approvals and the case do not count who is left (D30) | a third approver per team, or refuse such a handover        |
| A trader cannot take a handover back                                                                                                                                                                 | after a mistake, only the new owner or an approver can hand the case back; the dialog says so before                                                                  | none needed: the brief gives the rights to the new owner    |
| The API cannot recognize a repeated handover (D38)                                                                                                                                                   | the page looks the case up before it sends again; if a colleague hands the case on in just that moment, an approver's second sending still counts                     | an id per handover in `spec/api.md`                         |
| Handovers without an answer are remembered only until the page is left or reloaded                                                                                                                   | a late one is then seen only in the history                                                                                                                           | none needed: the history is right                           |
| The saved file does not say who owns a case (D37)                                                                                                                                                    | the pages and the API do                                                                                                                                              | a column, if the desks' programs allow it                   |
| There is no single filter for all open cases                                                                                                                                                         | before a holiday, one's own open cases take a look at three statuses                                                                                                  | a value for `status` in `spec/api.md`                       |
| Approvals says who cannot approve a case, not who still can                                                                                                                                          | people have to ask                                                                                                                                                    | the page can use `GET /api/team`                            |
| "Settle" records what the desk has done, which the page explains only beside the button                                                                                                              | somebody new may take it for a payment                                                                                                                                | a name such as "Record a settlement", agreed with the teams |

### The three reports

| Gap                                                                                                                         | Effect                                                                 | Next step                                                  |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| "Mueller" does not find "Müller" (D32)                                                                                      | type "Muller" or "Müller"; the page says so when nothing is found      | none needed                                                |
| By trying amounts, one can find out what is left of a desk's limit, and so how much the other team has open there (D33)     | a sum, without names or cases                                          | none: the reason that the limit is reached has to be given |
| The search takes an apostrophe as it is: "O'Brien" does not find a name written with another mark, such as "O´Brien"        | type "Brien"                                                           | compare apostrophes too                                    |
| The saved clients and the format shown on the import page have commas, also for an office whose Excel uses semicolons (D31) | that Excel may show each line in one cell; the import reads both forms | a template with semicolons, if the office wants one        |
| A full desk's reason is given twice in slightly different words                                                             | none on the work                                                       | shorter words                                              |
| A client file must be UTF-8                                                                                                 | a file of an older Excel format is refused, with the way to save it    | none needed                                                |

### Two approvals and settling in parts

| Gap                                                                                              | Effect                                                                                                                         | Next step                                |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| A settlement cannot be taken back or corrected                                                   | a wrong amount or reference stays in the case                                                                                  | decide with the desks how to correct one |
| Nobody can cancel or close a partly settled case whose rest is never settled                     | it stays open, and its rest counts towards the desk's limit for good                                                           | decide who may write off a rest          |
| Nobody is notified when a case waits for a second approval or has got its last one               | the page says so; people have to tell each other                                                                               | messages, if the teams want them         |
| The API cannot recognize a repeated settlement (D28)                                             | a program that sends one again settles twice if both fit                                                                       | an id per settlement in `spec/api.md`    |
| A settlement whose answer was lost can reach the server after the page has loaded the case again | the page warns that it may still arrive; if the person settles anew, both count if they fit                                    | the same id                              |
| Two people can settle within the moment that the page needs to look and send                     | the second person is not shown the first settlement beforehand; when both count, they still never come to more than the amount | a version of the case in `spec/api.md`   |
| The number of settlements of a case has no limit (D26)                                           | somebody of the team could add very many                                                                                       | a limit, if it ever matters              |
| An update needs the server to be stopped (D29)                                                   | the teams cannot work meanwhile                                                                                                | none needed at this size                 |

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

| Gap                                                                                                                                                                                                                 | Effect                                                                                                                                           | Next step                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Nothing limits exports and imports that run at once                                                                                                                                                                 | measured in stage 1: 20,000 cases took 1.7 to 5.6 seconds and are held in memory; the worst 5 MB import blocks the server for 0.7 to 1.8 seconds | a queue                                                |
| An import names at most 10,000 wrong lines, and mistakes after an unclosed quote only at the next try                                                                                                               | a second upload                                                                                                                                  | none needed for lists of this size                     |
| A colleague's import while a preview is open is overwritten                                                                                                                                                         | the later file wins                                                                                                                              | a version in the API                                   |
| The saved clients keep names exactly, also the file that the preview of an import offers                                                                                                                            | a name that starts with `=`, or has one after a semicolon, can run as a formula in a spreadsheet                                                 | only administrators can import names; check the source |
| The file does not name the team                                                                                                                                                                                     | an administrator sees teams only on the page                                                                                                     | needs a change of `spec/api.md`                        |
| An approval, rejection, cancellation or handover, and every action of a program that calls the API, counts by the state the server finds, not the one on the screen                                                 | cancelling from an old screen can cancel a case approved meanwhile; for a settlement the page looks first                                        | needs a change of `spec/api.md`                        |
| The API gives neither the server's day nor what is left of a desk's limit                                                                                                                                           | the page cannot say "last day of consent" or "open now"                                                                                          | fields in the API                                      |
| The specification does not say whether the fee comes on top of the amount                                                                                                                                           | the page shows both side by side                                                                                                                 | ask the desks                                          |
| The person to ask for a password is described, not named                                                                                                                                                            | the text on the sign-in page is general                                                                                                          | put in a name                                          |
| An unsent request, search words and a running export outlive signing out in the same tab                                                                                                                            | the next person at that computer could find them                                                                                                 | close the tab; clear them at sign-out                  |
| Text typed in a dialog is lost when the session ends                                                                                                                                                                | it has to be typed again                                                                                                                         | keep it as the new request does                        |
| The list cannot be searched by the reference of a settlement                                                                                                                                                        | it is found only in the history of the case; the file has the last note of each case                                                             | needs a change of `spec/api.md`                        |
| A finished case shows the client and the desk as they are today                                                                                                                                                     | they may differ from the day of the trade                                                                                                        | copies in the case, if the teams need them             |
| The list shows the one approver of an older large case without saying that one was enough then                                                                                                                      | it can look as if one were missing; the case itself explains it                                                                                  | the same words in the list                             |
| On a page enlarged to 400 %, a dialog without a field opens with its focused button below the edge                                                                                                                  | the person has to scroll                                                                                                                         | a layout for very low screens                          |
| A screen reader does not announce how many approvals the amount needs while it is typed                                                                                                                             | it is heard on the confirmation, before anything is created                                                                                      | a `role="status"` element in `entry-form.tsx`          |
| Small differences in looks: "0.40 %" on the new request and "0.40%" on the case; the button that saves the file is not at the right edge for an administrator at 1280 px, and moves when there are filters to clear | none on the work                                                                                                                                 | the same words, and a fixed place for the button       |

### Not verified

- No browser but Chromium, no screen reader, no real phone and no phone with its on-screen keyboard open was used, nor 200 %
  zoom. The automatic accessibility check of stage 1 did not see every dialog and state of the new request.
- Backup and restore as in `README.md` were tried in stage 2 only, on data of stage 1.
- Dropping a file on the import page was tested without a real mouse.
- The pages were walked with the test clock at a Wednesday morning. The real clock ran only in `pnpm check:clone`.
- Whether an unexpected database error writes values of a row to the log is not known.
- The update was tried on databases made for it, not on a copy of the installation that the teams use. Try it on a copy first.
- The migration of stage 2 took 8.8 seconds on 201,624 cases. The migration of stage 3, the pages and the API were not measured at that size.
- No file from Zurich was seen, only the two lines that Adam sent, and nothing was tried in Excel.

STATUS: STAGE 3 DONE
