# Task 04 — The limit in words, and the answers

**Goal:** Nora's report 3 is no fault: the limit of Tidewater counts the open cases of both teams, and it holds. What misled her were the
words, so they now say who counts. `ANSWERS.md` answers all three reports.

**Estimate:** 0.4 h. **Branch:** `fix/04-limit-words`.
**PR title:** `fix: say that a desk's limit counts both teams`.

**Touches:**

- Modify: `apps/api/src/cases/trade-check.service.ts` (`REASON_WORDS`), `apps/api/test/eligibility.e2e-spec.ts`
- Modify: `apps/web/src/lib/words.ts` (`reasonWords`), `apps/web/src/lib/words.test.ts`, `e2e/tests/new-request.spec.ts`
- Create: `ANSWERS.md`
- Modify: `DECISIONS.md` (D33), `README.md` (one line that names `ANSWERS.md`), `CLAUDE.md` (Layout)

**Interfaces:**

- Consumes: what tasks 02 and 03 made true, for the answers to Adam and Sami.
- Produces: `ANSWERS.md`, which 08 checks against the running application and 09 refers to.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | negative | Given 2,600,000 GBP of South (1,000,000, 1,000,000 and 600,000 for `client-05`) and 400,000 GBP of North (`client-12`) open at Tidewater, exactly its limit, when Nora asks for 100,000 GBP more, then `OPEN_LIMIT_REACHED` as before: the limit still holds | test `one open case of the own team can be too many` in `eligibility.e2e-spec.ts` (green from the start: it proves that the report is no fault) |
| S2 | happy | Given that refusal, when Nora reads it on the new request, then it says that the open cases of both teams count together, and that those of the other team are not in her list | test `a full desk says that both teams count` in `new-request.spec.ts` and `words.test.ts` (red at Step 2) |
| S3 | interaction | Given a case that cannot be created or approved for the limit, when the API refuses, then its message says "both teams" too; the code and `details.reasons` stay | test `one open case of the own team can be too many` with the 422 of `POST /api/cases` (this half red at Step 2) |
| S4 | negative | Given that refusal, when read by North, then no text has a case, a client, a person or an amount of South | the tests of S2 and S3, which look for each of them |

## Steps

- [ ] **Step 1: Write the failing tests** of the table. A test of its own keeps the case of S1; nothing is
  settled, so every amount counts in full.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit`; `pnpm test:api test/eligibility.e2e-spec.ts`; `pnpm build && pnpm test:e2e
  tests/new-request.spec.ts`. Expected: S1 passes, the words of S2 and S3 fail.

- [ ] **Step 3: Change the words.** The page: "With this trade, the open cases of both teams at the desk would exceed its limit of … ." and one
  sentence that the desk counts both teams together and that the reader sees only those of the own team. Keep "exceed its limit of", which other tests
  read. An administrator never reads it. The API says the same shortly.

- [ ] **Step 4: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 5: Write `ANSWERS.md`.** A heading per person, three to six sentences each, in the words of the person, without file names, codes
  or "D33". Every sentence is true of `main`; the texts of buttons and pages are quoted as they stand there.
  - Adam: it was our fault, the file was fine. He can import it as it comes, with semicolons, and need not edit a line; the London file
    works as before. If names look wrong or a message speaks of unreadable characters, Zurich chooses "CSV UTF-8" when saving, once for
    the whole file. The page shows what will change before it imports.
  - Sami: it was our fault. "cafe zoe" and "Muller" now find the cases, also in the saved file and on Clients. "Mueller" does not find
    Müller.
  - Nora: nothing is broken, and we did not raise the limit: it is Tidewater's. Her count is right for her team, but Tidewater counts both
    teams together, and she cannot see the other team's cases. What she can do now for the client: try a smaller amount; wait until an open case at
    Tidewater is settled, cancelled or rejected, and then try again; or ask another desk, which in the present list means another
    currency, because only Tidewater takes pounds. The message now says that both teams count. We do not know the state of her
    installation at that moment, so the answer says "most likely" where it explains the sum.

- [ ] **Step 6: Commit**, then the UX review of the refusal on the new request, and of the answers as their writers read them, through `core:pr`.

  ```bash
  git add apps e2e ANSWERS.md DECISIONS.md README.md CLAUDE.md
  git commit -m "fix: say that a desk's limit counts both teams"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S4.

## Done when

- The limit holds as before (S1), and both the page and the API say who counts (S2, S3) without telling anything about the other team (S4).
- `ANSWERS.md` answers Adam, Sami and Nora, each with what to do now.
