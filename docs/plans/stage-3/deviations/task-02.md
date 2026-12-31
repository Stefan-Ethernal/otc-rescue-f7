# Task 02 deviations

- Decided (class 4): the property test of S9 runs in the API only; the page test uses a fixed table, and both write the semicolon form themselves. Evidence: `fast-check` is in `apps/api/package.json` only, `toCsv` joins with commas. Undo: add `fast-check` to `apps/web`.
- Decided (class 4): data lines with the other character have a test of their own (S12). Evidence: `the header is checked first: %s` expects one error on line 1. Undo: restore the row S5.
- Decided (class 4): the notice for a wrong header is tested in `a picture` of `import.test.tsx`. Evidence: that test reads the notice. Undo: restore the row S5.
- Decided (class 4): Step 3 reads the first line that is not blank. Evidence: both parsers skip blank lines above the header today (D11). Undo: restore the line.
- S7: the API keeps its short reason for each line, and the page says once how to save the file, instead of the API saying it in the reason. Why: an existing test pins a reason per line, and the advice would be repeated for every client of a file. Approved by: docs/brief-3.md (decide yourself).
- Decided (class 4): a wrong header reads "separated only by commas or only by semicolons", a wrong count "N values instead of 5, separated by semicolons as in the first line". Evidence: S5 and S12 fix the content, not the words. Undo: edit both messages in `apps/api/src/domain/client-file.ts`.
- Decided (class 4): only the header inside the message keeps its names whole (`HeaderMessage` in `import.tsx`), the words around it wrap. Evidence: S13 passes. Undo: use `BrokenAtCommas` for the whole message.
- Decided (class 4): the rules say "The first line always has the same names". Evidence: the separator of that line may differ now. Undo: restore the sentence in `FileRules`.
- S10 was not seen red: the page refused every header with semicolons before. Why: the row allows it, and the case fails when the joined header is compared. Approved by: docs/brief-3.md (decide yourself).
- For task 09: widen the known gap in `REPORT.md` about formulas in the saved clients: a name that starts with `=`, or that has one after a semicolon, because a spreadsheet that separates at semicolons splits it. Why: security review of task 02, low. Approved by: main session.
- Decided (class 4): a quoted line that uses the other character gets a reason without a count. Evidence: with the separator of the file it cannot be divided into values, so a number would be untrue. Undo: change the text in `otherSeparatorMistake` in `apps/api/src/domain/client-file.ts`.
- Decided (class 4): only the first line of such a record is read again. Evidence: a client's values hold no line breaks, and the work stays linear. Undo: pass the whole record to `otherSeparatorMistake`.
- Decided (class 4): the row S12 allows a reason without a count for quoted lines. Evidence: code review round 2 and the test `a line that uses the other character is reported`. Undo: restore the row.
