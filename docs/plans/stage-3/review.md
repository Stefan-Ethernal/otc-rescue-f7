# Stage 3 — review log

Deviations from the spec, critic findings, owner actions and execution notes for this plan.

## Critic brief

`core:plan-critic` reviews this plan once, after every task file is written and before execution. It reads the spec
(`docs/brief-3.md`), `index.md`, every `task-NN.md` and this file. Weigh specially: whether every sentence of the brief has a
scenario; whether D31 to D38 contradict the brief or D1 to D30 of `DECISIONS.md`; whether somebody could approve a case they own or
owned, or an approver become its owner; whether anything tells one team about the other; and whether the tasks of one wave share a file.

## Planned deviations from the spec

| # | Spec | Plan | Why |
| --- | --- | --- | --- |
| 1 | "Every case … also has `owner`" | it also has `previousOwners` (D35) | the history has to say to whom a case went, and the page has to know who may never approve it |
| 2 | Nora: "Please just fix it" | the limit stays; only the words change (D33) | the product counts both teams together; loosening it would break the agreement with the desk |
| 3 | `note` "has 1 to 500 characters when it is there" | a note of spaces only is refused with 400, too (D36) | `reason` and `reference` follow the same rule in `spec/api.md`; the page leaves such a note out |

## Owner actions

- [ ] Accept or correct the estimates in `index.md`.
- [ ] Say whether a case may go to an approver when the team then has too few left to approve it: the page warns, the brief allows it.
- [ ] Activate `.github/rulesets/main.json` on GitHub (open since stage 1). Nothing in the plan waits for it.
- [ ] Known flaky here, never in CI: `typed text is only text` in `e2e/tests/case.spec.ts` once ran into the 30 s of Playwright (33.1 s) while other work kept this
  machine busy (2026-12-31, task 04); it takes about 11 s, and 8 s in CI. A second failure gets a fix.

## Critic findings

One pass on 2026-12-31: 11 findings, 11 accepted. The report ended with `Parallel plan: disagree`, only because of finding 1; after the
fixes the critic was asked about that verdict alone, not for a second pass, and answered `Parallel plan: agree`.

| # | Severity | File and step | Finding | Decision |
| --- | --- | --- | --- | --- |
| 1 | major | 05 Touches | "The tests in `apps/web/src/`" overlaps `words.ts` of 04 in wave 3, and `approvals.spec.ts` is missing | accepted: every file is named |
| 2 | major | 05 S10, D36 | Three acts that meet a handover would answer 403, because ownership is checked on the locked case | accepted: judged on the case as first read; the three meetings are in S10 |
| 3 | major | 04 S1 | 2,700,000 and 400,000 cannot both be open: together they pass the limit | accepted: 2,600,000 and 400,000, exactly the limit |
| 4 | major | 01 S8 | The live proof has no expected result; an old server would let an owner approve | accepted: results named, README and D29 |
| 5 | minor | 03 S5, D32 | `´` and `¨` alone become a space and match every name with one | accepted: trimmed before the check for empty |
| 6 | minor | 03 Step 3 | `lower` leaves `Ø` alone in a database with the collation C | accepted: both forms are replaced |
| 7 | minor | 05, 07 | D15, D20 and D30 contradict D35 or miss handovers | accepted: both tasks correct them |
| 8 | minor | 01 Step 3 | An existing test expects one migration from stage 1 | accepted: named, with two |
| 9 | minor | 02 Step 1 | An existing case expects a header with semicolons to be wrong | accepted: moved, and the PR names it |
| 10 | minor | 07 S9 | A handover can now turn an open cancel or approve dialog into a 403 | accepted: in S9 and Step 5 |
| 11 | minor | D36 | Refusing a note of spaces is narrower than the brief | accepted: kept, as deviation 3 |

The code review of the pull request (#25) found seven more, all accepted: browser tests that list the buttons of a case (07, the only
major), a notice that asks for commas (02), a commit before the final clone check (09), the entries of `DECISIONS.md` to correct (05, 07),
and two proofs that did not fit their task (05, 06). Its second round added one, accepted: task 05 runs its unit tests red, too.

## Execution deviations

Not kept here: each task's deviations live in `deviations/task-NN.md` (heading `# Task NN deviations`, one
`- <deviation>. Why: <why>. Approved by: <who>.` bullet each, on one physical line), written by the executing session, so
parallel tasks do not conflict.
