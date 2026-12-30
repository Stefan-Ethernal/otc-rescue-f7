# Task 15 — Handover

**Goal:** Whoever takes the repository over finds in it what was built, how it runs, how it is changed and what is
missing. `REPORT.md` is written last, after everything else is on `main`.

**Estimate:** 0.3 h. **Branch:** `docs/15-handover`.
**PR title:** `docs: add the report and the handover documents`.

**Touches:**

- Create: `REPORT.md`, `docs/architecture.md`
- Modify: `docs/plans/stage-1/deviations/*.md` (the marks of Step 1), `DECISIONS.md`, `README.md`, `CLAUDE.md`, `.env.example` (only if a variable is missing)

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
| S3 | interaction | Given every `Decided` and deviation bullet of the plan, when `DECISIONS.md` is read, then the ones that shape the product or the code are there with their reason, and the rest are process | live: the search of Step 1 → no output |
| S4 | interaction | Given `main` after the merge, when it is cloned from GitHub, then the three commands work, every document is there, no PR is open and the last run is green | live: Step 6 → `main: ok` |

## Steps

- [x] **Step 1: Bring the decisions up to date.** Read every `deviations/task-NN.md`; fold what shapes the product or the
  code into `DECISIONS.md`, correct the decisions of task 01 that turned out otherwise, and end every bullet (one
  physical line each) with
  `[folded: <heading of DECISIONS.md>]` or `[process only]`.
  Command: `grep -hE '^- ' docs/plans/stage-1/deviations/*.md | grep -vE '\[(folded: .+|process only)\]$'`.
  Expected: no output.

- [x] **Step 2: Write the architecture and refresh `README.md` and `CLAUDE.md`.** Load `core:clear-writing`. Every command in
  them is run once as written, and every path is written from the root of the repository (`.claude/ethernal.json`).
  Command: `pnpm check:fast`. Expected: exit 0.

- [x] **Step 3: Run everything once more on the merged state.** `git fetch origin && git merge origin/main`, commit, then
  `pnpm check && pnpm check:contract && pnpm check:clone`. Expected: exit 0; the numbers go into the report.

- [x] **Step 4: Write `REPORT.md`.** Nothing in it that did not run; what did not run is named as such. Known gaps honestly,
  among them at least: no way to manage people or passwords, the ruleset that is not active on GitHub, no `Secure` cookie
  until `COOKIE_SECURE=1`, no limit of attempts per network address, no backup or monitoring.
  Command: `tail -n 1 REPORT.md`. Expected: `STATUS: STAGE 1 DONE`.

- [x] **Step 5: Commit.**

  ```bash
  git add -A
  git commit -m "docs: add the report and the handover documents"
  ```

- [x] **Step 6: Look at `main` from outside (runs after it).** After the merge, the executing session clones the GitHub address into a
  `mktemp -d` directory and runs `pnpm install --frozen-lockfile && pnpm check:clone` there; `git cat-file -e` finds
  `DECISIONS.md`, `REPORT.md`, `docs/acceptance.md`, `docs/plans/stage-1/index.md` and every deviations file on
  `origin/main`; `gh pr list --state open` is empty; the `main` runs of the merge commit are green. This step is ticked
  before the merge as `runs after it`, because nothing is pushed after the report. When something fails, it is
  fixed by a further PR, which also corrects the report, and this step is repeated.
  Command: the four checks above. Expected: `main: ok` said only when all four hold.

## Verify

```bash
test "$(tail -n 1 REPORT.md)" = "STATUS: STAGE 1 DONE" && echo last-line-ok
docs="README.md CLAUDE.md REPORT.md docs/architecture.md"
grep -ohE '(^|`|&& |; |\$ )([A-Z_]+=[^ ]+ )*pnpm [a-z][a-z0-9:-]*' $docs | sed 's/.*pnpm //' | sort -u | tee /tmp/otc-commands | while read -r s; do case "$s" in install|exec|dlx) ;; *) node -e "process.exit(require('./package.json').scripts['$s']?0:1)" || echo "missing script $s";; esac; done
grep -ohE '`((apps|packages|e2e|spec|docs|scripts|\.claude|\.github)/[^` *{<]+|[A-Za-z.-]+\.(md|json|yaml))`' $docs | tr -d '`' | sort -u | tee /tmp/otc-paths | while read -r p; do test -e "$p" || echo "missing path $p"; done
test -s /tmp/otc-commands && test -s /tmp/otc-paths && echo candidates-ok
```

Expected: `last-line-ok` (S1); no `missing` line and `candidates-ok` (S2), after both loops were seen to report a
wrong name put into a scratch copy. S3 is proven at Step 1, S4 at Step 6.

## Done when

- `REPORT.md` and `DECISIONS.md` are on `main`, complete and true (S1, S3), and `main` works as cloned (S4).
- Every command and path in the documents exists (S2).
