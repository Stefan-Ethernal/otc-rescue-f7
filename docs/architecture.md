# Architecture

OTC Rescue is one Node process and one PostgreSQL database. The process serves the API under `/api` and the
built user interface at every other address, so the browser talks to a single origin (`DECISIONS.md`, T3).

## The parts

The diagram shows what runs and what each part asks of the next.

```mermaid
flowchart LR
  B["Browser: apps/web (React)"] -->|"JSON and CSV under /api, session cookie"| A["Server: apps/api (NestJS)"]
  A -->|"page, scripts and styles"| B
  A -->|"SQL through Prisma"| D[("PostgreSQL")]
```

| Place | What it holds |
| --- | --- |
| `apps/api/src/domain/` | the rules of the product as plain functions: desks, consent, money, the life of a case, the sign-in lock, CSV. No database, no HTTP. |
| `apps/api/src/session/`, `apps/api/src/team/`, `apps/api/src/clients/`, `apps/api/src/desks/`, `apps/api/src/cases/` | one module per subject (`team` answers who can receive a case): a controller per group of routes, a service with the transactions |
| `apps/api/src/http/` | the clock, the reading of bodies, the errors, the validation |
| `apps/api/src/db/` | the connection, the seed and the password hashes |
| `apps/web/src/pages/` | one file per page; a page with several parts has a directory beside it |
| `apps/web/src/ui/` | the components that pages share |
| `apps/web/src/lib/` | the calls to the API, the session, the words and the formats |
| `packages/contract/` | the types of the JSON that both sides use |

## The way of a request

1. `apps/api/src/configure-app.ts` sets the security headers and refuses a changing request from a foreign origin.
2. Three guards run in this order: the clock sets the time of the request, the session finds the person, the
   roles check whether the route allows their role. A route is closed unless it says otherwise.
3. The body is read only now (`DECISIONS.md`, D4) and checked against a Zod schema.
4. The service runs the transaction. The error filter turns every failure into the shape of `spec/api.md`.

The time comes from the clock guard and nowhere else. With `TEST_CLOCK=1` the header `X-As-Of` sets it, which
is how the tests meet closed desks and ended consents.

## Approvals, settlements and owners

None of them has a table of its own (`DECISIONS.md`, D25 and D34). An event `APPROVED` is an approval, and an event `SETTLED` is a
settlement, with its amount in `case_event.amount`. The API builds `approvals` and `settlements` from the events.
The JSON of an event has no amount: the history on the page pairs the nth event `SETTLED` with `settlements[n]`, so both have to
keep the same order.

`case."settledAmount"` repeats the sum of the settlements, because the desk's limit and the list need it. `append` in
`apps/api/src/cases/case-store.ts` writes the event and the sum together. Three constraints in `contract.prisma` guard them:
the sum is never below zero or above the amount of the case, the status fits the sum, and a settlement has an amount while
every other event has none. No constraint compares the sum with the events, so a program that writes to the
database by another way has to keep both.

How many approvals a case needs is computed from its amount (D22). An older case can therefore be approved with fewer than it
shows as needed.

An event `HANDED_OVER` is a handover, with who received the case in `case_event."toId"`. `case."ownerId"` repeats the last of
them, because the list is narrowed by it, and `append` writes both together. `ownersOf` in `case-store.ts` gives everybody who
has ever owned a case: its creator, then the receivers. `createdBy` never changes. The JSON of an event does not say who
received the case: the nth `HANDED_OVER` leads from the nth to the next of `[...previousOwners, owner]` (D35).

Two questions about ownership have different answers. Cancelling and handing over ask for the present owner, and an approver may both
anyway. Approving and rejecting ask for everybody who has ever owned the case. The page asks the same with `isOwner` and
`hasOwned` in `apps/web/src/lib/case-progress.ts`.

## Locks

A transaction that changes something locks rows in one order: case, desk, client. The import locks clients by
their id, after an advisory lock that lets one import run at a time. Signing in takes an advisory lock per email
address and none of the others. Two transactions therefore never wait for each other in a circle, and a desk's limit cannot be
exceeded by two requests at once. A change that needs a further lock has to find its place in this order.

Which rows an action locks depends on what it checks. Creating locks the desk and the client, and
an approval the case, the desk and the client. Rejecting, cancelling and settling lock the case only: they make room in the desk's limit and never use any (D27).
Handing over locks the case only too, and changes nothing that the limit counts.

A repeated request to create a case is recognized by its `requestId` and gets the case that exists. A repeated settlement
cannot be recognized and counts again if it fits, so the page looks the case up instead of repeating it (D28).

## Where something new goes

| What | Where |
| --- | --- |
| a rule for desks | `apps/api/src/domain/desk-rules.ts`, its code in `packages/contract/`, its words in `apps/web/src/lib/words.ts` |
| a route | a controller of its subject, with the roles that may use it; a row in the contract check |
| a query for clients or cases | limited to the reader's team (`DECISIONS.md`, D16) as `teamSeenBy` in `apps/api/src/cases/case-store.ts` and `visibleTo` in `apps/api/src/cases/case-list-query.ts` and `apps/api/src/clients/clients.service.ts` do it; people as in `apps/api/src/team/team.service.ts` |
| a field of the JSON | the Zod schema or the service, `packages/contract/`, `apps/web/src/lib/shapes.ts`, `scripts/contract-check.ts` |
| a page | `apps/web/src/pages/`, its address in `apps/web/src/routes.tsx` |
| a status of a case, a type of event | see below |
| a column or a table | `apps/api/src/prisma/contract.prisma`, then `pnpm db:plan`; the README has the steps |

A migration is applied by `pnpm db:migrate`, and by `pnpm start` too, and cannot be undone. A mistake is corrected by another
migration. For an installation, stop the server first (D29).

A new status of a case touches these places. The compiler finds many of them once the type has changed, but not these:

- the SQL in `openAmounts`: a forgotten status silently frees the desk's limit
- `caseFilter`: the API answers 400 when somebody filters by the status
- `shapes.ts`: the page cannot read any list or case with the status
- `case-progress-panel.tsx` and `case-table.tsx`: the page leaves out what is settled, or who has to act next
- the page's two lists of open statuses: such a case is not shown as open

All places:

- API: `CaseStatus` and the check constraints in `apps/api/src/prisma/contract.prisma`; the transitions in
  `apps/api/src/domain/case-life.ts`; `caseFilter` in `apps/api/src/cases/case-list-query.ts`; `openAmounts` in
  `apps/api/src/cases/trade-check.service.ts`; `STATUS_WORDS` in `apps/api/src/cases/case-actions.service.ts`
- Both sides: `packages/contract/index.d.ts`
- Page: `shapes.ts` and `words.ts` in `apps/web/src/lib/`; `apps/web/src/ui/status-badge.tsx`;
  `apps/web/src/pages/case/allowed-actions.ts`;
  `isApproved` in `apps/web/src/pages/case/case-progress-panel.tsx`; `nextStep` in `apps/web/src/pages/cases/case-table.tsx`; the statuses that count as open in
  `apps/web/src/pages/cases/case-filters.tsx` and `apps/web/src/pages/new-request/same-trades.tsx`
- Proof: `scripts/contract-check.ts`, `spec/` and `docs/acceptance.md`

A new type of event touches fewer places. Begin with `CaseEventType` in `packages/contract/index.d.ts`: the compiler
then finds the records of words and dots in `case-history.tsx`, but not these:

- `CaseEventType` and the check constraints of `case_event` in `contract.prisma`: an amount belongs to `SETTLED` only, a receiver
  to `HANDED_OVER` only
- the query for the events in `apps/api/src/cases/case-list.service.ts`: it reads only the types that the list needs
- the list of types in `shapes.ts`: the page cannot read a case with an unknown one
- `EVENT_OF` in `apps/api/src/cases/case-actions.service.ts`, if an action writes it
- `scripts/contract-check.ts`, which keeps a list of its own, `spec/api.md` and `docs/acceptance.md`

## What proves it

Unit tests cover the rules and the components, API tests every route against a real database, and Playwright the
pages in Chromium. `docs/acceptance.md` names the proof for each sentence of the specification. T8 in
`DECISIONS.md` describes the three checks from outside.
