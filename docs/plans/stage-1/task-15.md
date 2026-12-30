# Task 15 — Handover

**Goal:** Whoever takes the repository over finds in it what was built, how it runs, how it is changed and what is
missing. `REPORT.md` is written last, after everything else is on `main`.

**Estimate:** 0.3 h. **Branch:** `docs/15-handover`.
**PR title:** `docs: add the report and the handover documents`.

**Touches:**

- Create: `REPORT.md`, `docs/architecture.md`
- Modify: `DECISIONS.md`, `README.md`, `CLAUDE.md`, `.env.example` (only if a variable is missing)

**Interfaces:**

- Consumes: `docs/acceptance.md`, `check:contract` and `check:clone` (14), every `deviations/task-NN.md` of this plan.
- Produces: the documents.

`REPORT.md`, in this order: what was built (per role, one paragraph each, and the API); how to run it (requirements, the
three commands, the environment variables, the people of the demonstration by reference to `spec/seed.json`); how to run
the tests (each command, what it proves, how long it took); what was verified (the numbers of the last run, with date and
commit); known gaps (each with its effect and the next step); then, as the last line of the file, exactly
`STATUS: STAGE 1 DONE`.

`docs/architecture.md`: a diagram of the parts; the way of a request through the guards; the locks and their order, and why;
the clock; where a new rule, route, field or screen goes; how the schema is changed.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given `REPORT.md`, when its last line is read, then it is exactly the status line | live: `tail -n 1 REPORT.md` → `STATUS: STAGE 1 DONE` |
| S2 | negative | Given every `pnpm` command and every path named in the documents, when checked, then each exists | live: the two loops of Verify → no output |
| S3 | interaction | Given every `Decided` and deviation bullet of the plan, when `DECISIONS.md` is read, then the ones that shape the product or the code are there with their reason | live: Step 1 → each bullet marked as folded in or as process only |

## Steps

- [ ] **Step 1: Bring the decisions up to date.** Read every `deviations/task-NN.md`; fold what shapes the product or the
  code into `DECISIONS.md` and correct the decisions of task 01 that turned out otherwise.
  Command: `grep -hc '^- ' docs/plans/stage-1/deviations/*.md`. Expected: a count per file, each bullet accounted for.

- [ ] **Step 2: Write the architecture and refresh `README.md` and `CLAUDE.md`.** Load `core:clear-writing`. Every command in
  them is run once as written.
  Command: `pnpm check:fast`. Expected: exit 0.

- [ ] **Step 3: Run everything once more on the merged state.** `git fetch origin && git merge origin/main`, then
  `pnpm check && pnpm check:contract && pnpm check:clone`. Expected: exit 0; the numbers go into the report.

- [ ] **Step 4: Write `REPORT.md`.** Nothing in it that did not run; what did not run is named as such. Known gaps honestly,
  among them at least: no way to manage people or passwords, the ruleset that is not active on GitHub, no `Secure` cookie
  until `COOKIE_SECURE=1`, no limit of attempts per network address, no backup or monitoring.
  Command: `tail -n 1 REPORT.md`. Expected: `STATUS: STAGE 1 DONE`.

- [ ] **Step 5: Commit.**

  ```bash
  git add -A
  git commit -m "docs: add the report and the handover documents"
  ```

## Verify

```bash
test "$(tail -n 1 REPORT.md)" = "STATUS: STAGE 1 DONE" && echo last-line-ok
grep -ohE '`pnpm [a-z:0-9]+' README.md CLAUDE.md REPORT.md docs/architecture.md | sort -u | sed 's/`pnpm //' | while read -r s; do case "$s" in install|exec) ;; *) node -e "process.exit(require('./package.json').scripts['$s']?0:1)" || echo "missing script $s";; esac; done
grep -ohE '`(apps|packages|e2e|spec|docs|scripts)/[^` *{<]+`' README.md CLAUDE.md REPORT.md docs/architecture.md | tr -d '`' | sort -u | while read -r p; do test -e "$p" || echo "missing path $p"; done
```

Expected: `last-line-ok` (S1); no output of the two loops (S2). S3 is proven at Step 1. After the merge:
`git fetch origin && git show origin/main:REPORT.md | tail -n 1` prints the status line and the `main` run is green.

## Done when

- `REPORT.md` and `DECISIONS.md` are on `main`, complete and true (S1, S3).
- Every command and path in the documents exists (S2).
