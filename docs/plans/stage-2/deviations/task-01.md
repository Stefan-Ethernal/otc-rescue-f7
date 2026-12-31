# Task 01 deviations

- Touches gets five more files: `case-export.e2e-spec.ts` (its `settle` helper writes `amount: stored.amount`), `words.test.ts` (six words instead of five), `test-app.ts` (an optional `database` that is used and not seeded), `list-address.ts` and its test (`PARTIALLY_SETTLED` is dropped from an address until the API takes it). Why: round 0; without them the gate is red, the migrated data cannot be served, and an address would send the API a value it refuses. Approved by: docs/brief-2.md (decide yourself).
- For task 03: `isStatus` in `apps/web/src/pages/cases/list-address.ts` leaves out `PARTIALLY_SETTLED` until the API accepts the filter; remove the exception and its test case. Why: round 0 of task 01. Approved by: main session.
