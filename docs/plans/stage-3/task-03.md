# Task 03 — Search without accents

**Goal:** Somebody who types "cafe zoe" or "Muller" finds Café Zoë Holding and Müller & Söhne (report 2): in the list of cases, in the file
that is saved from it, and on the page Clients. Whatever was found before is still found.

**Estimate:** 0.6 h. **Branch:** `fix/03-search-accents`.
**PR title:** `fix: find clients and cases without typing accents`.

**Touches:**

- Modify: `apps/api/src/cases/case-list-query.ts`, `apps/api/src/cases/case-list-query.spec.ts`, `apps/api/test/case-list.e2e-spec.ts`,
  `apps/api/test/case-export.e2e-spec.ts`
- Create: `apps/web/src/lib/search.ts`, `apps/web/src/lib/search.test.ts`
- Modify: `apps/web/src/pages/clients.tsx`, `apps/web/src/pages/clients.test.tsx`, `e2e/tests/cases.spec.ts`, `e2e/tests/clients.spec.ts`
- Modify: `spec/product.md` ("Screens"), `spec/api.md` (`q`), `docs/acceptance.md`, `DECISIONS.md` (D32; D21 on the length)

**Interfaces:**

- Consumes: nothing of this plan. Task 02 edited the same documents before.
- Produces: `searchable(text: string): string` in `apps/web/src/lib/search.ts`, the text as the search compares it. Task 05 adds `mine`
  to the same `caseFilter` and `matchingCases`.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a case each of `Café Zoë Holding` and `Müller & Söhne`, when Sami searches `cafe zoe`, `CAFE`, `Muller`, `sohne`, then he finds it, in the list and in the export | tests `the search does not mind accents` and `the export finds the same cases` (red at Step 2) |
| S2 | happy | Given a client `Muller Ltd`, when `Müller` is typed, then it is found: accents too many do not matter either | test `the search does not mind accents` (red at Step 2) |
| S3 | interaction | Given a name stored or a text typed with separate marks (NFD), as a Mac sends it, when searched in the other form, then it is found, also when the typed text has more than 200 code points only because of its marks | test `both ways to write an accent are the same` (red at Step 2) |
| S4 | happy | Given `Straßen AG`, `Ørsted Łódź`, `Ægir Œuvre`, when `strassen`, `orsted lodz`, `aegir oeuvre` or the original is typed, then each is found | test `letters without a plain form are found by their usual spelling` (red at Step 2) |
| S5 | negative | Given a search of `%`, `_`, `\`, `％`, `'` or of `´`, `¨` or one combining mark alone, when sent, then the first five are ordinary characters, and the marks find only a name that has the mark itself, never every case or every name with a space | tests `wildcards are ordinary characters`, extended, and `marks alone find nothing` (a guard for the new comparison, green at Step 2) |
| S6 | interaction | Given a case of North with the same name, when Sami searches, then he finds only the cases of South; a status, a desk and `q` still narrow together; the total and the pages count what is found | test `the search does not mind accents` with a client of each team, and the existing `filters narrow together` |
| S7 | interaction | Given the page Clients, when Sami types `muller`, or Adam does, then the client is found; a text that nothing has says so as before | test `clients are found without accents` in `clients.test.tsx` and in `clients.spec.ts` (red at Step 2) |
| S8 | negative | Given 20,000 cases of 2,000 clients in a scratch database, when a search runs, then the list answers in less than a second | live: Step 6 → the time of `GET /api/cases?q=cafe%20zoe` |
| S9 (round 0) | negative | Given the page Clients with `Müller & Söhne` and `Alder Quay Group`, when `´`, `¨` or one combining mark alone is typed, then no client is shown, the count says `0 of 2 clients`, and the page says that no client has it in the name; an empty field or spaces still show every client | test `marks alone find no client` in `clients.test.tsx`, and the same inputs in `search.test.ts` (red when `searchable` is used without this case) |
| S10 (round 0) | interaction | Given clients stored as `´´`, as `O´Brien Ltd` and as 200 times `U+0958` (400 code points in NFC), each with a case, when the stored name is sent as `q`, as the confirmation of a new request does, then its case is found, in the list and in the export | test `a name as it is stored finds its own cases` in `case-list.e2e-spec.ts`; the length in `case-list-query.spec.ts` (guards, green at Step 2) |
| S11 (round 0) | happy | Given a case of `Café Zoë Holding`, when Sami types `cafe zoe` on the page Cases, then the case is shown and `Save 1 case as a file` saves it; the address with `q=café zoë` shows it too | test `a case is found without accents` in `cases.spec.ts` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests** of the table. Import the clients through the API: the seed has no name with an accent.

- [x] **Step 2: Run them and see them fail.** `pnpm test:unit`; `pnpm test:api test/case-list.e2e-spec.ts test/case-export.e2e-spec.ts`; `pnpm build &&
  pnpm test:e2e tests/cases.spec.ts tests/clients.spec.ts`. Expected: only the new and extended tests fail.

- [x] **Step 3: Search in the database.** One helper builds the SQL that makes a value comparable: `normalize(…, NFKD)`, without `U+0300` to `U+036F`,
  `lower`, then the letters of D32 in both the small and the capital form, because `lower` depends on the collation of the database. It is applied to the name of the client and to what was typed, so both follow one rule, and they are compared
  with `strpos`, which has no wildcards. The text is a bound value. What was typed is trimmed after that, and when it is empty then, this comparison finds nothing. The search in the case number
  stays, and the present `ILIKE` on the name stays beside the new comparison, so nothing that was found gets lost. The length limit of D21 counts
  the smaller of what was typed and its composed form (NFC), because NFC can be longer. That a name of 200 characters typed with `ss`, `ae` or `oe`
  can pass the limit is accepted and named in D21.

- [x] **Step 4: Search on the page.** `searchable` does the same in the browser for `clients.tsx`. Its test has the same examples as S1 to S4, because
  the two sides share no code (T2). `same-trades.tsx` sends the whole name of a client as `q` and filters by
  the client afterwards: it needs no change (S10). The new request offers its clients in a `select`.

- [x] **Step 5: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [x] **Step 6: Measure.** A script that is not committed fills a scratch database and asks three times. Expected: each answer below one second; the
  PR has the numbers. Drop the database.

- [x] **Step 7: Bring the documents up to date.** `spec/product.md`: "in upper or lower case, with or without accents". `spec/api.md`: what `q`
  takes as the same. The rows of `docs/acceptance.md`, D32, D21.
  Command: `pnpm check:acceptance`. Expected: `acceptance: ok`.

- [x] **Step 8: Commit**, then the UX review of both searches through `core:pr`.

  ```bash
  git add apps e2e spec docs/acceptance.md DECISIONS.md
  git commit -m "fix: find clients and cases without typing accents"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance & pnpm check:contract & wait
pnpm check:clone
```

Expected: all green; proves S1 to S7 and S9 to S11. Step 6 proves S8.

## Done when

- "cafe zoe" and "Muller" find their cases, in the list, in the file and among the clients (S1 to S4, S7, S10, S11).
- No search finds more than it should (S5, S6, S9), and it stays quick (S8).
