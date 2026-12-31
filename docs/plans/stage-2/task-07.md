# Task 07 — Handover

**Goal:** Whoever takes over reads in `REPORT.md` what changed, how it was verified and what is missing, and finds every other document
true. The report is written last.

**Estimate:** 0.5 h. **Branch:** `docs/07-handover`.
**PR title:** `docs: report stage 2`.

**Touches:**

- Modify: `REPORT.md`, `DECISIONS.md` (what the deviations files of 01 to 06 decided), `README.md`, `CLAUDE.md`, `docs/architecture.md`

**Interfaces:**

- Consumes: the results of task 06 and the deviations files of every task.
- Produces: the end of the plan.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given `REPORT.md` on `main`, when read, then it says what changed for each role, how to update an installation, what was verified with numbers from real output, and what is missing; its last line is the status | live: `git show origin/main:REPORT.md \| tail -1` → `STATUS: STAGE 2 DONE` |
| S2 | negative | Given every command in the README, `CLAUDE.md` and the report, when run or looked up in `package.json`, then each exists and does what is said | live: Step 3 → no unknown command |
| S3 | negative | Given the deviations files, when every bullet is looked at, then each is folded into `DECISIONS.md` or marked `[process only]` | live: `grep -L '\[' docs/plans/stage-2/deviations/*.md; grep -hE '^- ' docs/plans/stage-2/deviations/*.md \| grep -vE '\[(folded: .+\|process only)\]$'` → nothing |
| S4 | interaction | Given the merge, when `main` is looked at, then its CI run is green and `spec/`, `DECISIONS.md`, `docs/brief-2.md` and the migration are on it | live: Step 6 → the run and the files |
| S5 (round 0) | negative | Given `REPORT.md`, when a number is read, then it names the commit it was measured on, that commit is on `main`, and results older than the last code change are marked so or measured again | live: `git merge-base --is-ancestor <commit> origin/main` for each commit named → exit 0; `git diff --stat <commit> origin/main -- apps packages scripts e2e` → empty, or the report says what changed since |
| S6 (round 0) | negative | Given a schema change that adds a required column, when a maintainer follows the README, then old rows do not silently get a wrong default | live: `grep -n -- '--backfill' README.md CLAUDE.md` → found in the README, with "complete the placeholders, then run `migration.ts`" |
| S7 (round 0) | negative | Given the rest of a partly settled case that will never be settled, when `REPORT.md` is read, then it says that nobody can cancel or close the case and that the rest counts towards the desk's limit for good | tests: `each state allows only its own actions`, `what is settled frees the limit, the rest does not`; live: the gap is in `REPORT.md` |
| S8 (round 0) | negative | Given a settlement whose answer was lost and which reaches the server only after the page has loaded the case again, when the person settles anew, then `REPORT.md` says that both count if they fit | live: the gap is in `REPORT.md`; the words "It may still arrive" in `LostSettlement` |
| S9 (round 0) | interaction | Given a second `STATUS:` line or leftover stage 1 results, when the report is read, then only one status and one set of current results exist | live: `grep -c '^STATUS:' REPORT.md` → 1; `grep -nE '505 unit\|11 error codes\|126 parts' REPORT.md` → nothing, or marked as stage 1 |

## Steps

- [x] **Step 1: Fold the decisions.** D22 to D29 stand already; further ones get the next numbers. Entries of stage 1 that no longer hold are corrected in
  place: check D7, D8, D12, D15 and D20. The introduction names the numbers.

- [x] **Step 2: Bring the documents up to date.** `docs/architecture.md`: approvals and settlements as events, the sum and its constraints, the
  unchanged order of locks, where a new status goes. `README.md`: updating. `CLAUDE.md`: the layout (`docs/brief-2.md`, the fixture of stage 1), at most
  150 lines.

- [x] **Step 3: Check the commands** as S2 says. Expected: none is unknown.

- [x] **Step 4: Write `REPORT.md`.** For stage 2: what changed for traders, approvers and administrators and in the API; how to update an
  installation; the results of the final run with commit and date; what of stage 1 still holds; known gaps. The gaps must name: the API
  cannot recognize a repeated settlement (D28); a settlement cannot be taken back; a team with two approvers cannot finish a case above
  1,500,000.00 that an approver created; the
  server has to stop for the update, because the old one would approve with one approval; two people who settle within the same
  moment that the page needs to look and send. Gaps of stage 1 stay unless they are closed. Anything
  not verified is listed as not verified. The last line is exactly `STATUS: STAGE 2 DONE`, with nothing after it.
  Command: `tail -1 REPORT.md`. Expected: `STATUS: STAGE 2 DONE`.

- [x] **Step 5: Run everything once more** with the commands of Verify on the last commit, and write no number that they do not show.

- [ ] **Step 6: Commit, open the PR with `core:pr`, merge, and look at `main`.**

  ```bash
  git add REPORT.md DECISIONS.md README.md CLAUDE.md docs
  git commit -m "docs: report stage 2"
  ```

  After the merge: `git fetch && git show origin/main:REPORT.md | tail -1`,
  `git ls-tree -r --name-only origin/main spec DECISIONS.md docs/brief-2.md apps/api/migrations` and
  `gh run list --branch main --workflow ci --limit 1`. Expected: the status line, the files, and `success`.

## Corrections of round 0

They win over the lines above.

- Step 4, "with commit and date"; Step 5, "on the last commit" (`REPORT.md:4`): Commit all other documents, run, write the numbers, and commit only `REPORT.md`. Name the PR and the `main` commit of the last code change (task 06 squash), and say that later commits change documents only.
- Step order: 4 writes the report, 5 runs everything (`scripts/fresh-clone.sh` (`status --porcelain`)): Run Step 5 before the results section of Step 4. After the last commit, run `check:clone` and `check:acceptance` again.
- S3 proof, `\[(folded: .+\|process only)\]$` (`docs/plans/stage-2/task-07.md:24`): Run it with plain `\|` replaced by the pipe character. Mark `Overturned` and "For task NN" bullets `[process only]`.
- Step 4, "what of stage 1 still holds" (`REPORT.md:22`): Name the exception.
- Same (`REPORT.md:9`, `REPORT.md:12`): Rewrite both paragraphs.
- Same (`REPORT.md:58-61`): Replace all of them from the final run.
- "Gaps of stage 1 stay unless they are closed" (`REPORT.md:84`): "No automatic backup, no monitoring".
- Same (`REPORT.md:95`): "pending, approved and partly settled"; three lists.
- Same (`REPORT.md:96`): Limit the row to the other actions and to API clients.
- Step 1, "check D7, D8, D12, D15 and D20" (`DECISIONS.md:78`): Correct D7: "what is left of the other open cases (D27)". Leave the other four.
- Same (`DECISIONS.md:174`): Say "of a new case" and point to D28.
- Step 2, README: only "updating" (`README.md:106`): Add it to "Change the database", and briefly at `CLAUDE.md:40`.
- Step 2, architecture (`docs/architecture.md:46`, `:59`): Correct both. Settling locks the case only.
- Step 2, "where a new status goes" (`apps/api/src/domain/case-life.ts`): Name `contract.prisma` with its check constraints, `packages/contract`, `case-life.ts`, `caseFilter`, `openAmounts`, `STATUS_WORDS`, the web's `shapes.ts`, `words.ts`, `status-badge.tsx` and `allowed-actions.ts`, and `contract-check.ts`. The compiler does not find the SQL in `openAmounts`.
- Step 2, `CLAUDE.md` layout (`CLAUDE.md:27`): Add `brief-2.md`, `plans/stage-2/` and the fixture. The file has 86 lines, so there is room.

### Decisions worth folding

| File | Gist | Where |
| --- | --- | --- |
| task-02 | An approval stays when its approver changes role or team; these count as of the start of the request | D22, there already |
| task-02 | `ALREADY_APPROVED` only while `PENDING` | D23 and D24, there already |
| task-03 | The number of settlements has no limit | D26, there already |
| task-05 | While the result of a settlement is unknown, the page offers no action | D28, there already |
| task-05 | After a 409 or 422 to a settlement, the dialog stays open with both fields | D28, add |
| task-05 | The page does not repeat "try again" after an unclear answer to a settlement | D28, add |
| task-05 | A known reference gives a warning, not a refusal | D26, add |
| task-06 | The settle dialog starts with all that is left; the button names the amount | D28, add |
| task-06 | No unique index backs "two different approvers"; the locked case is the only guard | D25, add |
| task-05, task-06 | An older case with one approval: the page says that one was enough then and claims none is missing. For a cancelled case it cannot tell | D22, add |
| task-02, 04, 06 | The page says that the case waits if approvers are too few. It cannot name who may still approve or say that the team has too few, because the API does not give a team's people. No message is sent | new D30 |
| task-04 | Rejected and cancelled cases show no approvals in the list | D30, add |

Everything else in the six files is process only.

### Further gaps for `REPORT.md`

- Nobody is notified when a case waits for a second approval or has got its last one.
- The page cannot say that a team has too few approvers.
- The number of settlements of a case has no limit (D26).
- The update was compared field by field on 58 cases (`e020ad8`). The migration also ran on 201,624 cases with 386,446 events, copies of the data of stage 1: 8.8 seconds, every sum right.
- The minor follow-ups at the end of `task-06.md` are open: no search by reference, today's client and desk facts on finished cases, and dialogs at 400 % zoom.
- The ruleset is still not active: the GitHub API returns an empty list.


## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
pnpm check:clone
```

Expected: all green; Steps 3 and 6 with S1 and S3's commands prove S1 to S4.

## Done when

- `REPORT.md` on `main` is true, complete and ends with the status (S1, S2).
- Every decision is in `DECISIONS.md` (S3), and `main` is green and holds everything (S4).
