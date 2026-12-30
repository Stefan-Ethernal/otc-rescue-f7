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
| `apps/api/src/session/`, `apps/api/src/clients/`, `apps/api/src/desks/`, `apps/api/src/cases/` | one module per subject: a controller per group of routes, a service with the transactions |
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

## Locks

A transaction that changes something locks rows in one order: case, desk, client. The import locks clients by
their id, after an advisory lock that lets one import run at a time. Signing in takes an advisory lock per email
address and none of the others. Two transactions therefore never wait for each other in a circle, and a desk's limit cannot be
exceeded by two requests at once. A change that needs a further lock has to find its place in this order.

A repeated request to create a case is recognized by its `requestId` and gets the case that exists.

## Where something new goes

| What | Where |
| --- | --- |
| a rule for desks | `apps/api/src/domain/desk-rules.ts`, its code in `packages/contract/`, its words in `apps/web/src/lib/words.ts` |
| a route | a controller of its subject, with the roles that may use it; a row in the contract check |
| a query for clients or cases | limited to the reader's team (`DECISIONS.md`, D16) as `teamSeenBy` in `apps/api/src/cases/case-store.ts` and `visibleTo` in `apps/api/src/cases/case-list-query.ts` and `apps/api/src/clients/clients.service.ts` do it |
| a field of the JSON | the Zod schema or the service, `packages/contract/`, `apps/web/src/lib/shapes.ts`, `scripts/contract-check.ts` |
| a page | `apps/web/src/pages/`, its address in `apps/web/src/routes.tsx` |
| a column or a table | `apps/api/src/prisma/contract.prisma`, then `pnpm db:plan`; the README has the steps |

A migration is applied by `pnpm start` and cannot be undone. A mistake is corrected by another migration.

## What proves it

Unit tests cover the rules and the components, API tests every route against a real database, and Playwright the
pages in Chromium. `docs/acceptance.md` names the proof for each sentence of the specification. T8 in
`DECISIONS.md` describes the three checks from outside.
