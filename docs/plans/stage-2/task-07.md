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

## Steps

- [ ] **Step 1: Fold the decisions.** D22 to D29 stand already; further ones get the next numbers. Entries of stage 1 that no longer hold are corrected in
  place: check D7, D8, D12, D15 and D20. The introduction names the numbers.

- [ ] **Step 2: Bring the documents up to date.** `docs/architecture.md`: approvals and settlements as events, the sum and its constraints, the
  unchanged order of locks, where a new status goes. `README.md`: updating. `CLAUDE.md`: the layout (`docs/brief-2.md`, the fixture of stage 1), at most
  150 lines.

- [ ] **Step 3: Check the commands** as S2 says. Expected: none is unknown.

- [ ] **Step 4: Write `REPORT.md`.** For stage 2: what changed for traders, approvers and administrators and in the API; how to update an
  installation; the results of the final run with commit and date; what of stage 1 still holds; known gaps. The gaps must name: the API
  cannot recognize a repeated settlement (D28); a settlement cannot be taken back; a team with two approvers cannot finish a case above
  1,500,000.00 that an approver created; the
  server has to stop for the update, because the old one would approve with one approval; two people who settle within the same
  moment that the page needs to look and send. Gaps of stage 1 stay unless they are closed. Anything
  not verified is listed as not verified. The last line is exactly `STATUS: STAGE 2 DONE`, with nothing after it.
  Command: `tail -1 REPORT.md`. Expected: `STATUS: STAGE 2 DONE`.

- [ ] **Step 5: Run everything once more** with the commands of Verify on the last commit, and write no number that they do not show.

- [ ] **Step 6: Commit, open the PR with `core:pr`, merge, and look at `main`.**

  ```bash
  git add REPORT.md DECISIONS.md README.md CLAUDE.md docs
  git commit -m "docs: report stage 2"
  ```

  After the merge: `git fetch && git show origin/main:REPORT.md | tail -1`,
  `git ls-tree -r --name-only origin/main spec DECISIONS.md docs/brief-2.md apps/api/migrations` and
  `gh run list --branch main --workflow ci --limit 1`. Expected: the status line, the files, and `success`.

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
