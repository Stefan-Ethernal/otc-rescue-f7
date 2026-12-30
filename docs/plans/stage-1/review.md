# Stage 1 — review log

Deviations from the spec, critic findings, owner actions and execution notes for this plan.

## Critic brief

`core:plan-critic` reviews this plan once, after every task file is written and before
execution. It reads the spec, `index.md`, every `task-NN.md` and this file. Weigh specially: whether every
sentence of `spec/product.md` and `spec/api.md` has a scenario, whether a decision D1 to D14 contradicts the
spec, and whether tasks of one wave touch the same file.

## Planned deviations from the spec

| # | Spec | Plan | Why |
| --- | --- | --- | --- |
| 1 | none | the plan implements `docs/brief.md` as written; D1 to D14 of the index fill what it leaves open | – |

## Owner actions

- [ ] Accept or correct the estimates in `index.md`.
- [ ] Activate `.github/rulesets/main.json` on GitHub (needs an administrator): until then the required checks
  bind only through the plugin's merge gate. Nothing in the plan waits for it.

## Critic findings

One pass on 2026-12-30, split by task range because the plan has more than ten task files: findings 1 to 15
are about tasks 01 to 08, 16 to 37 about 09 to 15. 37 findings, 36 accepted, 1 rejected.
Both reports ended with `Parallel plan: disagree`. After the fixes each critic was asked about that verdict only,
not for a second pass, and both answered `Parallel plan: agree`. Decided by the executing session, because
nobody is available and a plan may not run on `disagree`.

| # | Severity | File and step | Finding | Decision |
| --- | --- | --- | --- | --- |
| 1 | blocker | 02 Step 3, 05 Step 1 | The API suite's clean-up drops the databases of the Playwright suite running beside it; nobody prepares a template for Playwright | accepted: names, templates and clean-up per suite, `prepareTestDatabases`, a Playwright global setup, rows 02 S7 and 05 S10 |
| 2 | blocker | 07 `requirePossible` | A repeated request can get 422 because its own case filled the limit | accepted: `lockForTrade` split from `requirePossible`, the replay looked up between them (D6), row S7 extended |
| 3 | major | index D3, 04 S4 | On the real clock parallel guesses can pass the lock, because times are stamped before the lock is held | accepted: the clock is read again under the lock when `X-As-Of` is not in effect; S4 runs with both clocks |
| 4 | major | 05 `api.ts` | `api<T>` cannot return unparsed JSON under the plan's own rules, has no `zod`, and gives no bytes or headers | accepted: `zod` in the web application, a schema argument, `shapes.ts`, `download` |
| 5 | major | 04 Touches | The new session guard would lock `/api/health` | accepted: `@Public()`, Touches, row S9 |
| 6 | major | index Max parallel | Four tasks could open 160 connections; the server allows 100 | accepted: two workers per suite, a pool of 5 in tests (`DB_POOL_MAX`), `Max parallel: 3` |
| 7 | major | 07 S13 | The race can pass without the lock on the client | accepted: the test waits until the creation is seen blocked, and is seen red without the lock |
| 8 | major | 02 S8 | A changed contract source without `contract emit` is not noticed | accepted: S8 emits and compares |
| 9 | minor | 05, 10, 12 | Three copies of the team names | accepted: `teamName` in task 05, tested against the seed |
| 10 | minor | index Shared interfaces | `queryValue`, `createCase`, the passwords and `asOf` are missing; the scripts of task 14 break a constraint | accepted: added |
| 11 | minor | index D1, D11 | The years 0000 and 10000 end as a 500 | accepted: years 0001 to 9999, rows 03 S13 and 04 S7 |
| 12 | minor | index D2, D3 | Deleting old attempts changes the rule; expired sessions pile up | accepted: only attempts older than a success and the person's expired sessions are deleted, row 04 S14 |
| 13 | minor | 04 S2 | A missing dummy hash would not be noticed | accepted: a counting verifier |
| 14 | minor | 03, 04, 06, 07 | Five sentences of the contract without a scenario | accepted: added to 03 S7, 04 S6, 06 S4, 07 S8 and S10 |
| 15 | minor | index waves, 05 | Split components and words from task 05 into wave 2 | rejected: components without a page cannot get the UX review, and a further PR with its reviews and CI costs more than the 0.2 h it would save |
| 16 | blocker | 11 `draft.ts` | A 5xx or a 401 on the retry ends the draft and allows a second case | accepted: only 2xx, 400, 403, 404 and 422 end it; rows S14 and S15 |
| 17 | major | 14 S7 | `restart keeps data` passes although a start reseeds | accepted: an imported client must survive the restart and vanish with a second reset |
| 18 | major | 14 Step 4, 15 Step 3 | The fresh-clone check tests the last commit, not the fixes; CI never runs the three commands | accepted: it stops on uncommitted changes, prints the commit, and runs in CI |
| 19 | major | 14 Step 3 | The contract check can miss an old build, roles, replays, the export and the order of checks | accepted: it builds, calls as every role, and is proven by five scratch breaks (S6) |
| 20 | major | 14 S5 | A role that may do too much passes | accepted: offered actions are compared with the API for every person and status; S8 breaks the application; Sami and Sofia are walked too |
| 21 | major | 14 Step 1 | The matrix check passes on an empty file | accepted: `acceptance-check.mjs`, row S9 |
| 22 | major | 15 Verify | The state of `main` is hardly looked at after the merge | accepted: Step 6 and row S4 |
| 23 | major | 15 S2 | The search for commands misses fenced blocks and passes without candidates | accepted: both searches widened, candidates required |
| 24 | major | 09 S3 with 04 S10 | Cancelling without a body is asked for in one task and refused in the other | accepted: the schema decides whether a body may be absent (D4) |
| 25 | major | 13 Scenarios | No scenario for cancelling and rejecting on the screen; S7 would block a cancellation without a reason | accepted: rows S14 and S15, S7 narrowed |
| 26 | major | 13 Step 5 | The number in the navigation has no file, no task and no scenario | accepted: the frame in Touches, row S16 |
| 27 | major | 05, 12 | No way to the bytes and the name of the export | accepted with finding 4 |
| 28 | major | index, 01 | Zod is not available in the web application | accepted: installed there, `importErrors`, `deskReasons`, the draft is parsed. The proposed exception for own responses is not taken: schemas parse them too |
| 29 | major | 11 S5 | Counts cases over a route of the same wave | accepted: 11 depends on 08 and moves to wave 6 |
| 30 | major | 02, 05 | The two suites drop each other's databases | accepted with finding 1 |
| 31 | major | 09 S10, 13 S2, S5 | Situations that the application cannot bring about | accepted: the set-ups are stated |
| 32 | major | 13 S10 | A waiting time cannot be computed without the server's clock | accepted: `Waiting since` and the moment |
| 33 | major | 15 S3 | The proof cannot fail | accepted: each bullet is marked, a search finds the unmarked |
| 34 | minor | 10, 12 | Copies of the team names | accepted with finding 9 |
| 35 | minor | index, 13 | `asOf`, the type of `apiAs` and `CaseAction` of the web are missing | accepted: added |
| 36 | minor | 12 | Cases of every status need task 09 | accepted: 12 depends on 09 |
| 37 | minor | 14 Step 5 | Thresholds at today's value turn CI red by chance, and the gates do not collect | accepted: three points below, collected by `pnpm check` and CI |

## Execution deviations

Not kept here: each task's deviations live in `deviations/task-NN.md` (heading `# Task NN
deviations`, one `- <deviation>. Why: <why>. Approved by: <who>.` bullet each, on one physical line), written by the
executing session, so parallel tasks do not conflict.
