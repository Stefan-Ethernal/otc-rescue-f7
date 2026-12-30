# OTC Rescue

OTC Rescue saves trades that failed elsewhere: a trader finds another desk that can take the trade, and a
case follows it until it is settled. The product is described in `spec/product.md`, the contract of its
API in `spec/api.md` and the first data in `spec/seed.json`. `DECISIONS.md` says what those leave open and
how it was settled.

## Run it

You need Node 24.11 or newer, pnpm 12 and a PostgreSQL 18 database that you own.

```bash
export DATABASE_URL=postgres://user@localhost:5432/otc_rescue
pnpm install
pnpm start
```

`pnpm start` builds the application and serves the API and the user interface together on
<http://localhost:3000>. `.env.example` lists every setting; the application reads them from the environment
only.

## Develop

```bash
pnpm start      # the API on port 3000, in one terminal
pnpm dev:web    # the user interface with live reload, in another
```

Vite passes requests under `/api` on to port 3000. Run `pnpm start` again after a change to the API.

| Where               | What                                                        |
| ------------------- | ----------------------------------------------------------- |
| `apps/api`          | the NestJS service; it also serves the built user interface |
| `apps/web`          | the React application, built by Vite                        |
| `packages/contract` | the types of the API's JSON                                 |
| `e2e`               | Playwright tests against the built application              |

## Test

```bash
pnpm check:fast   # lint, types and unit tests
pnpm check        # builds, then all of that, the API tests and the browser tests
```

The browser tests need Chromium once: `pnpm --filter @otc/e2e exec playwright install chromium`.

One suite or one file, with the path as seen from its package:

```bash
pnpm build && pnpm test:e2e tests/smoke.spec.ts
pnpm test:api test/health.e2e-spec.ts
pnpm --filter @otc/api test:unit src/config.spec.ts
```
