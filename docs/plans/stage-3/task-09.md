# Task 09 — Handover

**Goal:** Whoever takes the repository over finds what changed, how it was verified and what is missing. `REPORT.md` is the last thing
written.

**Estimate:** 0.4 h. **Branch:** `docs/09-handover`.
**PR title:** `docs: report stage 3`.

**Touches:**

- Modify: `README.md`, `CLAUDE.md`, `docs/architecture.md`, `DECISIONS.md` (the introduction, and what the deviations of tasks 01 to 08 decided), `REPORT.md`

**Interfaces:**

- Consumes: the results of task 08, the deviations and journal rows of every task.
- Produces: `REPORT.md` with the last line `STATUS: STAGE 3 DONE`.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given the merged `main`, when all four checks run on its code, then the report has their real results with date and commit | live: Step 3 → green, the numbers copied from the output |
| S2 | negative | Given the finished documents, when searched for placeholders, commands and paths that do not exist, or statements that stage 3 made untrue (15 routes, "nobody can hand over", who may cancel), then none is found | live: Step 4 → no hit |
| S3 | happy | Given `REPORT.md` on `main`, when its last line is read, then it is exactly `STATUS: STAGE 3 DONE` | live: `git show origin/main:REPORT.md \| tail -n 1` → `STATUS: STAGE 3 DONE` |

## Steps

- [ ] **Step 1: Fold the decisions in.** Go through `deviations/task-01.md` to `task-08.md`: what others need to know becomes part of an entry of
  `DECISIONS.md`. The introduction names D31 to D38 and `docs/brief-3.md`.

- [ ] **Step 2: Bring the guides up to date.** `CLAUDE.md`: `docs/brief-3.md`, `docs/plans/stage-3/`, `ANSWERS.md`, `stage-2.sql`, at most 150 lines.
  `docs/architecture.md`: ownership, where a new event type has to be added, the module of the team. `README.md`: the update from stage 2.

- [ ] **Step 3: Run the final checks** on this branch, up to date with `origin/main`: first commit the documents of Steps 1 and 2, because
  `pnpm check:clone` tests the commit and refuses open changes. Then `pnpm check` alone; then `pnpm check:acceptance` and
  `pnpm check:contract` beside each other; then `pnpm check:clone`. Expected: green. A failure is fixed in a PR of its own before the report.

- [ ] **Step 4: Write `REPORT.md` last.** What changed in stage 3 for traders, approvers, administrators and callers of the API (two routes, `mine`, `owner`,
  `previousOwners`, two codes, one event type; the unchanged file); the three reports in a line each with a link to `ANSWERS.md`; what still holds; how to run,
  update and test; the results of Step 3 and of task 08, each with its commit; the known gaps of before that still exist, corrected where stage 3
  changed them, and the new ones; what was not verified. No statement without output behind it. Its last line is `STATUS: STAGE 3 DONE`.
  Command: `tail -n 1 REPORT.md` and a search for the words of S2. Expected: the line, and no hit.

- [ ] **Step 5: Commit** the report as a commit of its own, open the PR through `core:pr`, merge on green.

  ```bash
  git add README.md CLAUDE.md docs DECISIONS.md REPORT.md
  git commit -m "docs: report stage 3"
  ```

## Verify

```bash
pnpm check:fast
pnpm check:acceptance
git fetch origin && git show origin/main:REPORT.md | tail -n 1
gh run list --branch main --limit 1
```

Expected: green; after the merge the last line is `STATUS: STAGE 3 DONE`, and the run of `main` succeeded; proves S1 to S3.

## Done when

- The report has real results (S1), no document says what is no longer true (S2), and `main` ends with the status line (S3).
