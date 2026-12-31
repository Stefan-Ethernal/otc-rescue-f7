# Task 03 deviations

- Marks alone may find a name that literally has the mark. Why: the present `ILIKE` stays so that nothing found before gets lost, and `O´Brien Ltd` contains `´`; every case or every name with a space is still never found. Approved by: docs/brief-3.md (decide yourself).
- Decided (class 4): the limit counts the smaller of the typed and the composed length. Evidence: `U+0958` is two code points in NFC, and the import allows 200 typed ones (`client-file.ts`). Undo: count NFC only.
- Decided (class 4): a name of 200 characters typed with `ss`, `ae` or `oe` may pass the limit; D21 says so. Evidence: no other text of that length is a name. Undo: raise the limit.
- Decided (class 4): Step 4 names `same-trades.tsx` as another search. Evidence: it sends the client's name as `q`. Undo: restore the sentence.
- Decided (class 4): the page Clients keeps its old comparison beside the new one, so `´` still finds "O´Brien Ltd". Evidence: nothing found before may get lost, and the API does the same. Undo: remove the `includes(typed)` line in `clients.tsx`.
- Decided (class 4): on the page Clients the search by id ignores accents too; the case number in the API is compared as before. Evidence: the page searches names and ids in one expression. Undo: use `searchable` for the name only.
- Decided (class 4): `％` finds a name with `%`, so that half of S5 was red at Step 2. Evidence: NFKD folds it (facts of the index). Undo: remove `'％'` from the test.
- Decided (class 4): `spec/product.md` says that clients are searched by name in the same way. Evidence: D32 covers that page. Undo: remove the sentence and its row in `docs/acceptance.md`.
- Decided (class 4): only the accents of Latin, Greek and Cyrillic letters are dropped, and the rest is composed again. Evidence: code review round 1: `가` found `각`, and a Japanese mark alone found `ガス`. Undo: drop the second `normalize` in `comparable` and `searchable`.
- `apps/web/src/pages/cases.tsx` and `cases/cases.test.tsx` join Touches: both pages say what to type instead of "Mueller" when nothing is found. Why: UX review, major 1. Approved by: docs/brief-3.md (decide yourself).
- For task 06: `apps/web/src/pages/cases.tsx` got the advice `umlautAdvice` in its empty state: keep it when the filter "Only my cases" joins that text. Why: changed in task 03. Approved by: main session.
- For task 06: add a table to `search.test.ts` for `umlautAdvice`: `Soehne`, `Baer` and `MUELLER` give the advice; `Müller`, `nobody` and an empty text give none. Why: code review round 2 of task 03, minor. Approved by: main session.
