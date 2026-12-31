# Stage 2 — review log

Deviations from the spec, critic findings, owner actions and execution notes for this plan.

## Critic brief

`core:plan-critic` reviews this plan once, after every task file is written and before execution. It reads the spec
(`docs/brief-2.md`), `index.md`, every `task-NN.md` and this file. Weigh specially: whether every sentence of the brief has a
scenario; whether D22 to D29 contradict the brief or D1 to D21 of `DECISIONS.md`; whether a trade could be settled twice or
an old case be shown or treated wrongly; and whether tasks 04 and 05 share a file.

## Planned deviations from the spec

| # | Spec | Plan | Why |
| --- | --- | --- | --- |
| 1 | "`pnpm db:migrate` is new" | the script exists since stage 1; it stays and gets the new migration | the command does what the brief asks for, and a second one would do the same |

## Owner actions

- [ ] Accept or correct the estimates in `index.md`.
- [ ] Say whether a team with two approvers is enough: a case above 1,500,000.00 that an approver created waits until a third joins.
- [ ] Activate `.github/rulesets/main.json` on GitHub (open since stage 1). Nothing in the plan waits for it.

## Critic findings

One pass on 2026-12-31: 13 findings, 13 accepted. The report ended with `Parallel plan: disagree`, only because of finding 6; after
the fixes the critic was asked about that verdict alone, not for a second pass, and answered `Parallel plan: agree`.

| # | Severity | File and step | Finding | Decision |
| --- | --- | --- | --- | --- |
| 1 | blocker | 01 Steps 5, 6 | The new status in the database alone does not compile: contract and page have to know it | accepted: `PARTIALLY_SETTLED` moves from 03 to 01, where it allows nothing yet |
| 2 | major | 01 S3, 06 S7 | `pg_dump` of CI refuses the server of version 18 | accepted: rows and catalogs are compared through `pg` and `psql` |
| 3 | major | 05 S4, D28 | Two people who record the same part one after the other settle it twice, when it still fits | accepted: the case is loaded before a settlement is sent; row S16, D28, a gap in the report |
| 4 | major | D29, 01 Step 8 | An old server on the new database still approves with one approval | accepted: D29, the fact and the README say why it must be stopped |
| 5 | major | 02, 03 Touches | `largeCase` in `cases.spec.ts` needs the new fields | accepted: in both Touches and in `git add` |
| 6 | major | 04, 05 Verify | Both need port 3000 for `check:clone` | accepted: a lock, in the index and in both tasks |
| 7 | major | 05 Steps 3, 4 | "Next" counts cases one has approved, and the notice of a new case speaks of one approver | accepted: Step 4, rows S17 and S18 |
| 8 | major | 03 S9 | An approval cannot meet the limit as described | accepted: row S15 with a lowered limit |
| 9 | major | 02, 03, 06 | "At a glance" never reaches `spec/product.md` | accepted: task 06, row S10 |
| 10 | minor | 04 S6, 05 S13 | One test reads both screens | accepted: 04 extends its half, 05 keeps the words |
| 11 | minor | 05 Step 4 | Read literally, "Reject" disappears after one's own approval | accepted: `waitsFor` decides only `approve` |
| 12 | minor | 02 Step 1 | A new person cannot sign in through the test support | accepted: Niels becomes an approver |
| 13 | minor | index | No step brings plan and brief to `main` | accepted: said before wave 1; the first message does it |

The code review of the pull request found six more, all accepted: tests of stage 1 that set `SETTLED` by hand (01), tests that would
have passed without a migration or were green from the start (01 to 04), the case page between tasks 02 and 05 (02), an unnamed proof
(04), and two stale references (04, index). Its second round asked for the guards to be broken after the implementation (02 to 04).

## Execution deviations

Not kept here: each task's deviations live in `deviations/task-NN.md` (heading `# Task NN deviations`, one
`- <deviation>. Why: <why>. Approved by: <who>.` bullet each, on one physical line), written by the executing session, so
parallel tasks do not conflict.
