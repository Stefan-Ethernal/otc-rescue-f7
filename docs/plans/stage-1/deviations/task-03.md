# Task 03 deviations

- Decided (class 4): the commands filter the API's package (`pnpm --filter @otc/api run test:unit <filter>`). Evidence: `package.json` passes a filter to every package, and Vitest fails where nothing matches. Undo: restore the commands.
- Decided (class 4): S13 covers the errors a client line can have; the header is S21 and the 1,001st client S15. Evidence: Step 5 ends the check at a wrong header. Undo: restore the row.
- Decided (class 4): `toCsv` writes a row of one empty field as `""`, `parseCsv` skips only truly blank lines, and the byte order mark is removed by `readClientFile`. Evidence: otherwise S11 cannot hold. Undo: narrow the property of S11.
- Decided (class 4): after a broken quote the reader goes on at the line after the record's first line. Evidence: `spec/product.md` wants every wrong line. Undo: restore Step 5.
- Decided (class 4): S5 uses two trades, because an amount cannot be below `min` and above `max`. Evidence: `spec/product.md`, the rules of a desk. Undo: restore the row.
- Decided (class 4): a value that contains U+FFFD counts as invalid UTF-8. Evidence: D11 refuses invalid UTF-8, and that character means that a letter was lost before. Undo: decode each line with `fatal: true`.
- Decided (class 4): of two lines with one id the later one is reported and names the first. Evidence: S13, "exactly those lines". Undo: report the first line too.
- Decided (class 4): the form of a value is checked after trimming, so a padded value is reported as padded only. Evidence: D11 wants every reason, not a wrong one. Undo: check the raw value.
- Decided (class 4): a line with a wrong number of values or broken quoting gets only that reason. Evidence: its values cannot be assigned to columns. Undo: none sensible.
- Decided (class 4): blank lines before a right header are accepted, and a wrong header is reported on line 1. Evidence: D11 and Step 5. Undo: use the line of the record.
- Decided (class 4): every line after the 1,000th client is reported. Evidence: D11, "any line after the 1,000th client". Undo: stop after the first.
- Decided (class 4): `assessDesk` throws when no fee tier reaches an amount that the desk accepts, or its timezone is unknown. Evidence: both are mistakes in the desk's data, not reasons of the product. Undo: map them to a reason.
- For task 06: `readClientFile` limits neither the size of the file nor the number of errors, its messages show team ids, and 5 MB of the worst input take 0.7 to 1.8 s in the process. Why: measured in task 03. Approved by: main session.
- For task 07: `toHundredths` refuses negative numbers and more than two decimals, so cast sums to scale 2. Why: it reads stored amounts only. Approved by: main session.
- For task 09: `toHundredths` refuses negative numbers and more than two decimals, so cast sums to scale 2. Why: it reads stored amounts only. Approved by: main session.
- For task 08: `toCsv` does not call `asSpreadsheetText`; apply it to the four typed columns of D10. Why: it cannot know which columns are typed. Approved by: main session.
- The task file has a Plan revision: a record that spans lines is examined line by line, so that an unclosed quote does not hide mistakes below it (S24). Why: review finding 1, `spec/product.md` wants every wrong line. Approved by: docs/brief.md (decide yourself).
