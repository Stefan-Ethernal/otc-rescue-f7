# Task 02 — Files with semicolons

**Goal:** The file of the Zurich office imports as it is (report 1). Files with commas work as before, and every wrong line is still
named with its reason, in both forms.

**Estimate:** 0.6 h. **Branch:** `fix/02-semicolon-files`.
**PR title:** `fix: import client files that use semicolons`.

**Touches:**

- Modify: `apps/api/src/domain/csv.ts`, `apps/api/src/domain/csv.spec.ts`, `apps/api/src/domain/client-file.ts`,
  `apps/api/src/domain/client-file.spec.ts`, `apps/api/test/client-import.e2e-spec.ts`
- Modify: `apps/web/src/pages/import.tsx`, `apps/web/src/pages/import.test.tsx`, `apps/web/src/pages/import/client-file.ts`,
  `apps/web/src/pages/import/client-file.test.ts`, `e2e/tests/import.spec.ts`
- Modify: `spec/product.md` ("Import of clients"), `docs/acceptance.md`, `DECISIONS.md` (D31; D11 names the header)

**Interfaces:**

- Consumes: nothing of this plan.
- Produces: `parseCsv(text: string, separator?: ',' | ';'): CsvRecord[]`, with the comma when it is missing. `toCsv` and
  `asSpreadsheetText` stay as they are.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given the two lines of report 1, when Adam uploads them, then one client is created, named `Zürich Partner; Söhne AG` | test `a file with semicolons is imported` in `client-import.e2e-spec.ts` (red at Step 2) |
| S2 | happy | Given the same file in the browser, when chosen, then the preview shows the client with its whole name, team and consent before anything is sent, and it is in the list of clients afterwards | test `a file from another spreadsheet is imported` in `import.spec.ts` (red at Step 2) |
| S3 | interaction | Given a file with commas, with a semicolon inside a name, quoted or not, when read, then the semicolon stays in the name; given one with semicolons, an unquoted comma stays in the name | tests `the header decides what separates the values` in both `client-file` tests (the second half red at Step 2) |
| S4 | negative | Given a file with semicolons and lines with a value too few, a bad date, a repeated id, an unknown team, a quote never closed, when uploaded, then nothing is imported and each wrong line has its number and reasons, as with commas | test `every wrong line of a file with semicolons is reported` in `client-file.spec.ts` (red at Step 2) |
| S5 | negative | Given a header with tabs, with `;` and `,` mixed, in another order, or data lines that use the other character, when uploaded, then 422; a wrong header names both ways to separate | test `the header is checked first: %s`, extended (red at Step 2) |
| S6 | interaction | Given a semicolon file with a byte order mark, CRLF, blank lines, quoted header names, and 400 clients, when uploaded, then all are imported | test `a file as a spreadsheet writes it, with semicolons` in `client-file.spec.ts` (red at Step 2) |
| S7 | negative | Given a file whose umlauts are not UTF-8, when uploaded, then nothing is imported, and the reason says how to save the whole file: as "CSV UTF-8" in Excel | test `text that is not UTF-8 is refused with the way out` in `client-file.spec.ts` (red at Step 2) |
| S8 | negative | Given values such as `=1+1`, `<b>` and `..;` in a file with semicolons, when shown in the preview, then they are text | test `a file from another spreadsheet is previewed as text` in `import.test.tsx` (red at Step 2) |
| S9 | interaction | Given any clients, when written with either character and read again, then the API and the page read the same clients | property test `what is written is read` in both `client-file` tests (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table. Keep every existing test of files with commas; only the words of the wrong header may
  change. The case `semicolons` of `the header is checked first: %s` is no wrong header any more: it moves to `every wrong line of a file with
  semicolons is reported`, with line 2 as the wrong one, and a header with tabs and a mixed one take its place. The PR names each.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit`; `pnpm test:api test/client-import.e2e-spec.ts`; `pnpm build && pnpm test:e2e
  tests/import.spec.ts`. Expected: only the new and extended tests fail.

- [ ] **Step 3: Read either form in the API.** The first line is read with each separator; the one that gives the five names is that of the whole
  file, also where `splitAtUnclosedQuotes` reads single lines again. The message for a wrong header names commas and semicolons. The messages for a
  wrong count of values name the separator of this file.

- [ ] **Step 4: Read either form on the page.** `readClientFile` of the page does the same for the preview. The page still sends the bytes it was given.
  `FileRules` says that the values are separated by commas or semicolons, that a name with that character stands in quotes, which a
  spreadsheet does by itself, and "Save the file as “CSV UTF-8”" without "with commas". So does the notice
  beside a wrong header, which says "with commas between the values" today; the test of S5 in `import.test.tsx` reads it. The template and the saved clients keep commas.

- [ ] **Step 5: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 6: Bring the documents up to date.** `spec/product.md`: the file is separated by commas or, all of it, by semicolons, as the header line
  shows. The rows of `docs/acceptance.md`, D31, and what D11 says about the header. `spec/api.md` needs no change: `text/csv` stays.
  Command: `pnpm check:acceptance`. Expected: `acceptance: ok`.

- [ ] **Step 7: UX review** of the import page: rules, preview of the file of report 1, and the list of wrong lines, through `core:pr`.

- [ ] **Step 8: Commit.**

  ```bash
  git add apps e2e spec/product.md docs/acceptance.md DECISIONS.md
  git commit -m "fix: import client files that use semicolons"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S9.

## Done when

- The file of report 1 imports over HTTP and on the screen, with its semicolon inside the name (S1, S2, S6).
- Files with commas behave as before (S3, S9), and wrong files of either form are refused as a whole, with every line named (S4, S5, S7, S8).
