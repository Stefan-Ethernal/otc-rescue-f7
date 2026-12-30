# Task 07 deviations

- Decided (class 4): `lockForTrade` keeps its signature; the team is checked when the client is looked up before the transaction. Evidence: a client never changes team (D11), and eligibility needs the same lookup. Undo: add `teamId` to `CheckedTrade`.
- Decided (class 4): only a violation of the unique request id counts as a replay, told by the constraint's name. Evidence: `Case` has two other unique rules in `contract.prisma`. Undo: none sensible.
- Decided (class 4): the wrong values of S9 are proven in `case-schemas.spec.ts`, one per field over HTTP. Evidence: `pnpm test:api` runs only `test/`. Undo: move the table.
