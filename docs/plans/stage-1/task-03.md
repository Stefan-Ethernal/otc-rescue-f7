# Task 03 — Domain rules

**Goal:** Every rule of the product that needs no database, as pure functions with tests at each
boundary: money and fees, what a desk can take, consent, the sign-in lock, CSV and the client file.
Later tasks call them and never repeat them.

**Estimate:** 0.4 h. **Branch:** `feat/03-domain`.
**PR title:** `feat(api): add the rules of desks, money, consent and files`.

**Touches:**

- Create, each with its `.spec.ts` beside it, in `apps/api/src/domain/`: `money.ts`, `desk-rules.ts`,
  `consent.ts`, `sign-in-lock.ts`, `csv.ts`, `client-file.ts`, `names.ts`

**Interfaces:**

- Consumes: `IneligibilityReason`, `ImportLineError` of `@otc/contract` (01).
- Produces: the functions of the index's rows Money, Desk rules, Consent, Lock, CSV, Client file and
  Names, with these types:

  ```ts
  // desk-rules.ts; every amount and percentage in hundredths
  export interface DeskRules {
    readonly min: bigint; readonly max: bigint; readonly openLimit: bigint;
    readonly currencies: readonly string[]; readonly perimeter: readonly string[];
    readonly feeTiers: readonly { readonly upTo: bigint; readonly feePct: bigint }[];
    readonly hasAgreement: boolean; readonly timezone: string; readonly cutoff: string;
  }
  export interface TradeFacts {
    readonly amount: bigint; readonly currency: string; readonly jurisdiction: string;
    readonly openWithoutThis: bigint; readonly now: Date;
  }
  export type Assessment =
    | { readonly eligible: true; readonly feePct: bigint; readonly feeAmount: bigint }
    | { readonly eligible: false; readonly reasons: readonly IneligibilityReason[] };
  ```

  ```ts
  // sign-in-lock.ts; in the order in which they were stored
  export interface SignInAttempt { readonly at: Date; readonly succeeded: boolean }
  // csv.ts; line is that of the record's first character, the first line being 1
  export type CsvRecord =
    | { readonly line: number; readonly fields: readonly string[] }
    | { readonly line: number; readonly error: string };
  // client-file.ts
  export interface KnownIds {
    readonly teamIds: ReadonlySet<string>; readonly teamOfClient: ReadonlyMap<string, string>;
  }
  export interface ClientLine {
    readonly id: string; readonly name: string; readonly jurisdiction: string;
    readonly consentExpiresOn: string; readonly teamId: string;
  }
  export type ClientFile =
    | { readonly ok: true; readonly clients: readonly ClientLine[] }
    | { readonly ok: false; readonly errors: readonly ImportLineError[] };
  // names.ts
  export interface Named { readonly id: string; readonly name: string }
  ```

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given `600000`, `600000.5`, `999999999999.99`, `0.01`, when parsed and formatted, then two decimals and no loss | test `amounts are read and written exactly` (red at Step 2) |
| S2 | negative | Given `0`, `0.00`, `-1`, `+1`, `1e5`, `1.`, `.5`, `1.001`, `1,000`, 13 digits, spaces, an empty text or other digits than 0–9, when parsed, then null | test `anything else is not an amount` (red at Step 2) |
| S3 | happy | Given amounts whose fee ends in exactly half a cent and just below it, when the fee is computed, then half goes up; 600,000.00 at 0.40 is 2,400.00 | test `a fee is rounded half up` (red at Step 2) |
| S4 | happy | Given an amount equal to `upTo` and one cent above, when the fee is chosen, then the first and the next tier apply to the whole amount | test `the first tier that reaches the amount applies` (red at Step 2) |
| S5 | negative | Given two trades that break every rule they can at once, one below `min` and one above `max`, when assessed, then all reasons come in the order of the product | test `every reason is given, in order` (red at Step 2) |
| S6 | negative | Given the amount at `min`, `max` and the limit, and one cent beyond each, when assessed, then equal is fine and beyond is not | test `the bounds are included` (red at Step 2) |
| S7 | negative | Given the minute before the cutoff, the cutoff itself, Saturday 00:00 and Sunday 23:59 in each desk's timezone, in winter and in summer time, when assessed, then only the first is open; Monday 00:00 there is open again, also while it is Sunday in UTC | test `a desk is closed from its cutoff and at weekends, in its own time` (red at Step 2) |
| S8 | happy | Given a consent day, when it is 23:59:59.999 UTC of that day and 00:00 of the next, then valid and not valid | test `a consent holds through its last day in UTC` (red at Step 2) |
| S9 | negative | Given five failures, when asked at the fifth, one millisecond before and exactly at 15 minutes, then locked, locked, open; afterwards five new failures are needed | test `five failures in a row lock for fifteen minutes` (red at Step 2) |
| S10 | interaction | Given attempts stored out of time order and a request dated before the lock, when asked, then only attempts at or before that time count (D3) | test `the lock follows the time of the request` (red at Step 2) |
| S11 | happy | Given any table of texts with at least one field in each row, when written as CSV and parsed, then the same table comes back | test `what is written is read back` (property, red at Step 2) |
| S12 | negative | Given texts that start with each character of D10, when made safe, then they start with an apostrophe; `a=1` and an ordinary name do not change | test `typed text never becomes a formula` (red at Step 2) |
| S13 | negative | Given a file with one wrong line of each kind of D11 that a client line can have (the header is S21, the 1,001st client S15), the year 0000 included, between right lines, when read, then exactly those lines are reported, once each, with every reason, and nothing else | test `every wrong line is reported with its reasons` (red at Step 2) |
| S14 | negative | Given a stray quote in one line and an unclosed quote in another, when read, then the lines after them are still checked | test `a broken quote does not hide later errors` (red at Step 2) |
| S15 | happy | Given a byte order mark, CRLF, quoted commas and quotes, blank lines and 1,000 clients, when read, then all are accepted; a 1,001st is an error at its line | test `a file as a spreadsheet writes it is accepted` (red at Step 2) |
| S16 (round 0) | negative | Given 500,000.00 and 500,000.01, when asked whether an approval is needed, then no and yes | test `only an amount above 500,000.00 needs an approval` (red at Step 2) |
| S17 (round 0) | negative | Given four failures, a success and four failures, then open; given five failures days apart with no success between, then locked at the fifth; given a success dated inside a running lock, then still locked | test `only a success outside a lock resets the count` (red at Step 2) |
| S18 (round 0) | negative | Given an unclosed quote on one line, then right lines with quoted fields and one wrong line, when read, then only the unclosed line and the wrong line are reported, each at its own number | test `an unclosed quote costs only its own line` (red at Step 2) |
| S19 (round 0) | negative | Given wrong lines after blank lines, CRLF ends and a quoted field that spans two lines, when read, then each error has the line number of the file as uploaded | test `an error names the line of the file` (red at Step 2) |
| S20 (round 0) | negative | Given `0`, `0.00` and a sum of more than 12 digits, when `toHundredths` reads them, then they are exact; given text that is no decimal, then it throws | test `stored amounts and sums are read exactly` (red at Step 2) |
| S21 (round 0) | negative | Given an empty file, and a header in another order or separated by semicolons, when read, then one error on line 1 that shows the expected header; given all fields quoted, header included, then accepted; given the header alone, then `ok` with no clients | test `the header is checked first` (red at Step 2) |
| S22 (round 0) | negative | Given an id of 100 and 101 and a name of 200 and 201 code points, emoji included, and the days 0001-01-01, 9999-12-31, 2028-02-29 and 2027-02-29, when read, then only 101, 201 and 2027-02-29 are errors | test `the limits of a client line are included` (red at Step 2) |
| S23 (round 0) | happy | Given names that differ in case and accents, and two equal names, when sorted with `byName`, then in English dictionary order, equal names by id, whatever the input order | test `names sort as people expect, then by id` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests.** One spec file per module, with the names above; table-driven
  where the row is a list. The desks of S5 to S7 are built from `spec/seed.json`, read by the test.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/api run test:unit domain`. Expected: every spec fails, the
  modules do not exist.

- [x] **Step 3: Implement money, consent, names and the lock.** Fee: `(amount × pct + 5000) / 10000`
  in hundredths. The lock replays the attempts with `at` not after `now`, sorted by time and stably by
  storage order, and skips those that fall into a running lock.
  Command: `pnpm --filter @otc/api run test:unit money consent names sign-in-lock`. Expected: pass.

- [x] **Step 4: Implement the desk rules.** One check per reason, in the product's order; the desk's
  local weekday and time through Luxon. `needsApproval` is true above 500,000.00.
  Command: `pnpm --filter @otc/api run test:unit desk-rules`. Expected: pass.

- [x] **Step 5: Implement CSV and the client file.** A small reader of its own instead of a library,
  because a library stops at the first broken quote and the product wants every wrong line. After a
  broken quote it continues at the physical line after the record's first line. `toCsv` writes a row of one empty field as `""`;
  `parseCsv` skips only truly blank lines; `readClientFile` removes the byte order mark. A quote inside an unquoted field is broken; text
  after a closing quote is broken. Messages name the field, the value found and what is expected, in
  words an administrator can act on (`consentExpiresOn "2027-02-30" is not a date like 2027-12-31`),
  with long values shortened. A wrong header is an error of line 1 and ends the check.
  Command: `pnpm --filter @otc/api run test:unit csv client-file`. Expected: pass.

- [x] **Step 6: Run the fast gate and commit.** `pnpm check:fast`. Expected: exit 0.

  ```bash
  git add apps/api/src/domain
  git commit -m "feat(api): add the rules of desks, money, consent and files"
  ```

## Verify

```bash
pnpm check:fast
pnpm --filter @otc/api run test:unit domain --reporter=verbose
grep -rnE "from '(@nestjs|@prisma|pg)|Date\.now|new Date\(\)" apps/api/src/domain --include='*.ts' --exclude='*.spec.ts'; test $? -eq 1
```

Expected: exit 0 with every test S1 to S26 listed as passed; the search finds nothing, so the rules
depend on no framework, no database and no real clock.

## Done when

- Each boundary the product names has a test on both sides (S3–S9).
- Reasons and wrong lines are complete, not only the first (S5, S13, S14).
- Files written by a spreadsheet are read, and typed text is safe in one (S10–S12, S15).
- Wrong amounts are refused and right ones are exact (S1, S2).

## Plan revision

**Problem** (review finding 1): an unclosed quote takes in every line up to the next quote that happens to stand before a
comma or a line end. Those lines are then one valid record, so their mistakes stay hidden until the next upload, and
the message speaks of a line break instead of the quote.

**Why the steps did not hold:** Step 5 looks only at a quote that never closes or closes at a wrong place. In a client file
no value may contain a line break, so a record that spans lines is always wrong, and it can be examined further.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S24 | negative | Given line 2 `a,"Alder,DE,2028-12-31,team-north`, line 3 with jurisdiction `de`, line 4 with the date `soon` and an unknown team, line 5 `d,Quay",DE,2028-12-31,team-north` and a right line 6, when read, then lines 2 (its quote is never closed), 3, 4 and 5 are reported and nothing else | test `an unclosed quote does not swallow the lines below it` (red at Step 7) |

- [x] **Step 7: Check the lines inside a record that spans lines.** `parseCsv` stays general (S11). In `readClientFile`, when a
  record spans lines and one of its later physical lines gives five values on its own, its first line is an unclosed quote and
  the later lines are read one by one; otherwise it stays one error at its first line (S19). Write S24 first and see it fail.
  Command: `pnpm --filter @otc/api run test:unit csv client-file`. Expected: pass.

**Security review, findings 1 and 2.** A spreadsheet that splits at `;` can still turn typed text into a formula (D10 is
extended in the index), and a huge wrong file costs work after its 1,000th client.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S25 | negative | Given `x;=1+1`, `x\n=1+1`, `x\t@A1`, `x; "=1` and `x;＝1`, when made safe, then an apostrophe stands before the formula character; `a;b`, `a-b` and `a; b=1` do not change | test `typed text is no formula after a separator either` (red at Step 8) |
| S26 | negative | Given a wrong line after the 1,000th client, when read, then its only reason is the limit | test `a line after the 1,000th client is not examined further` (red at Step 8) |

- [x] **Step 8: Extend the protection and stop examining after the limit.** Write S25 and S26 first and see them fail.
  Command: `pnpm --filter @otc/api run test:unit csv client-file`. Expected: pass.
