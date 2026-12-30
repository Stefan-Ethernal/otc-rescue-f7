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
| S5 | negative | Given a trade that breaks every rule it can at once, when assessed, then all reasons come in the order of the product | test `every reason is given, in order` (red at Step 2) |
| S6 | negative | Given the amount at `min`, `max` and the limit, and one cent beyond each, when assessed, then equal is fine and beyond is not | test `the bounds are included` (red at Step 2) |
| S7 | negative | Given the minute before the cutoff, the cutoff itself, Saturday 00:00 and Sunday 23:59 in each desk's timezone, in winter and in summer time, when assessed, then only the first is open; Monday 00:00 there is open again, also while it is Sunday in UTC | test `a desk is closed from its cutoff and at weekends, in its own time` (red at Step 2) |
| S8 | happy | Given a consent day, when it is 23:59:59.999 UTC of that day and 00:00 of the next, then valid and not valid | test `a consent holds through its last day in UTC` (red at Step 2) |
| S9 | negative | Given five failures, when asked at the fifth, one millisecond before and exactly at 15 minutes, then locked, locked, open; afterwards five new failures are needed | test `five failures in a row lock for fifteen minutes` (red at Step 2) |
| S10 | interaction | Given attempts stored out of time order and a request dated before the lock, when asked, then only attempts at or before that time count (D3) | test `the lock follows the time of the request` (red at Step 2) |
| S11 | happy | Given any table of texts, when written as CSV and parsed, then the same table comes back | test `what is written is read back` (property, red at Step 2) |
| S12 | negative | Given texts that start with each character of D10, when made safe, then they start with an apostrophe; `a=1` and an ordinary name do not change | test `typed text never becomes a formula` (red at Step 2) |
| S13 | negative | Given a file with one wrong line of each kind of D11, the year 0000 included, between right lines, when read, then exactly those lines are reported, once each, with every reason, and nothing else | test `every wrong line is reported with its reasons` (red at Step 2) |
| S14 | negative | Given a stray quote in one line and an unclosed quote in another, when read, then the lines after them are still checked | test `a broken quote does not hide later errors` (red at Step 2) |
| S15 | happy | Given a byte order mark, CRLF, quoted commas and quotes, blank lines and 1,000 clients, when read, then all are accepted; a 1,001st is an error at its line | test `a file as a spreadsheet writes it is accepted` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** One spec file per module, with the names above; table-driven
  where the row is a list. The desks of S5 to S7 are built from `spec/seed.json`, read by the test.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit domain`. Expected: every spec fails, the
  modules do not exist.

- [ ] **Step 3: Implement money, consent, names and the lock.** Fee: `(amount × pct + 5000) / 10000`
  in hundredths. The lock replays the attempts with `at` not after `now`, sorted by time and stably by
  storage order, and skips those that fall into a running lock.
  Command: `pnpm test:unit money consent names sign-in-lock`. Expected: pass.

- [ ] **Step 4: Implement the desk rules.** One check per reason, in the product's order; the desk's
  local weekday and time through Luxon. `needsApproval` is true above 500,000.00.
  Command: `pnpm test:unit desk-rules`. Expected: pass.

- [ ] **Step 5: Implement CSV and the client file.** A small reader of its own instead of a library,
  because a library stops at the first broken quote and the product wants every wrong line. After a
  broken quote it continues at the next physical line. A quote inside an unquoted field is broken; text
  after a closing quote is broken. Messages name the field, the value found and what is expected, in
  words an administrator can act on (`consentExpiresOn "2027-02-30" is not a date like 2027-12-31`),
  with long values shortened. A wrong header is an error of line 1 and ends the check.
  Command: `pnpm test:unit csv client-file`. Expected: pass.

- [ ] **Step 6: Run the fast gate and commit.** `pnpm check:fast`. Expected: exit 0.

  ```bash
  git add apps/api/src/domain
  git commit -m "feat(api): add the rules of desks, money, consent and files"
  ```

## Verify

```bash
pnpm check:fast
pnpm test:unit domain
grep -rnE "from '(@nestjs|@prisma|pg)|Date\.now|new Date\(\)" apps/api/src/domain --include='*.ts' --exclude='*.spec.ts'; test $? -eq 1
```

Expected: exit 0 with every test S1 to S15 listed as passed; the search finds nothing, so the rules
depend on no framework, no database and no real clock.

## Done when

- Each boundary the product names has a test on both sides (S3–S9).
- Reasons and wrong lines are complete, not only the first (S5, S13, S14).
- Files written by a spreadsheet are read, and typed text is safe in one (S10–S12, S15).
- Wrong amounts are refused and right ones are exact (S1, S2).
