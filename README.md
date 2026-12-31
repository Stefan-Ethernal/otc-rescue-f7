# OTC Rescue

OTC Rescue saves trades that failed elsewhere: a trader finds another desk that can take the trade, and a
case follows it until it is settled. The product is described in `spec/product.md`, the contract of its
API in `spec/api.md` and the first data in `spec/seed.json`. `DECISIONS.md` says what those leave open and
how it was settled. `docs/architecture.md` explains the parts, and `REPORT.md` what was verified and what is
missing. `ANSWERS.md` answers the reports that users sent in.

## Run it

You need Node 24.11 or newer, pnpm 12 and a PostgreSQL 18 database that you own, with the encoding UTF8 (the usual one).

```bash
export DATABASE_URL=postgres://user@localhost:5432/otc_rescue
pnpm install
pnpm db:reset
pnpm start
```

`pnpm db:reset` creates the tables and loads the teams, people, desks and clients of `spec/seed.json`, which
also holds the passwords to sign in with. Those passwords are public and for demonstration only: before real
use, give every person a new password hash. The server listens on every network interface, so others on your
network can reach it. **`pnpm db:reset` deletes everything else in that database**, so run it once, or
whenever you want to start over.

`pnpm start` builds the application, applies new migrations (the data stays) and serves the API and the user
interface together on <http://localhost:3000>. `.env.example` lists every setting; the application reads them
from the environment only.

Before real use:

- Set `COOKIE_SECURE=1` and serve the application over HTTPS. A reverse proxy has to pass on the original `Host`.
- Start with a database that never ran with `TEST_CLOCK=1`, and never set that variable.

## Update an installation

A new version may need changes to the database. `pnpm db:migrate` makes them and keeps everything that people
entered; on a database that is up to date it changes nothing.

1. Stop the server.
2. Back the database up with a `pg_dump` of version 18 or newer. The file holds every trade, client and password hash,
   so keep it outside this directory, readable by you alone:

   ```bash
   (umask 077 && pg_dump --format=custom --file="$HOME/otc_rescue-$(date +%F-%H%M).dump" "$DATABASE_URL")
   ```

   While it runs, other users of the same computer can see the address of the database with its password. Where that
   matters, leave the password out of the address and keep it in a [password file](https://www.postgresql.org/docs/18/libpq-pgpass.html).

3. Get the new version of this repository, then run:

   ```bash
   pnpm install
   pnpm db:migrate
   pnpm start
   ```

4. Ask everybody to reload the pages that they had open.

Stop the server before you migrate, not after. On the new database, a server of an older version fails with an error
where it creates a case, but it still does other things, and some of them wrongly:

- A server of the first version, without settling in parts, cannot settle either. It still approves a case above
  1,500,000.00 with a single approval, and nobody could tell that case from an older one afterwards.
- A server of the second version, with settling in parts but without owners, still approves, rejects, settles and cancels.
- Neither knows who owns a case: approvers can approve a case that they own by now, and somebody who gave a case away can
  still cancel it.

All pending migrations run in one transaction. When `pnpm db:migrate` fails, it says why, exits with an error and has
changed nothing: the old version still runs on that database. Remove the cause and run it again. Once it has
succeeded, there is no way back except the backup.

To go back to the old version, restore the backup into a new, empty database; what people entered since then is not
in it. Stop the server first.

```bash
psql "$DATABASE_URL" --command='CREATE DATABASE otc_rescue_restored'
# Now set DATABASE_URL to the address of otc_rescue_restored.
pg_restore --exit-on-error --single-transaction --no-owner --dbname="$DATABASE_URL" "$HOME/otc_rescue-<date>.dump"
```

Then start the old version of this repository on that database, with `pnpm install` and `pnpm start`.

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

## Change the database

The schema is `apps/api/src/prisma/contract.prisma`. After an edit:

```bash
pnpm db:plan --name add_desk_phone   # writes the contract and a migration, and prints its SQL
pnpm db:migrate                      # applies it; pnpm start does that too
```

Read the SQL, then commit everything the first command wrote under `apps/api/src/prisma` and
`apps/api/migrations`.

A new required column needs a value in the rows that exist. Without more, the plan fills in an empty one, such as `''` or
0, and only warns. Name the column to choose the value yourself:

```bash
pnpm db:plan --name add_desk_phone --backfill Desk.phone
```

This prints no SQL. The new `migration.ts` under `apps/api/migrations/app/` has two placeholders instead: `check` finds rows
without a value, and `run` fills them. Complete the placeholders, then run `migration.ts`, from `apps/api`:
`node migrations/app/<directory>/migration.ts`. It writes the SQL to `ops.json` beside it. The migration
`20261231T1141_hand_over` is an example. When you have already planned without `--backfill`, first restore
`apps/api/migrations` and delete the new directories there; otherwise the second plan is refused.

A plan that would lose data is refused until `--rename` or `--delete` says what is
meant. A migration cannot be undone: correct it with another one. A new table also has to be named in
`apps/api/src/db/seed.ts`, which empties the tables; a test fails until it is.

## Test

```bash
pnpm check:fast   # lint, types and unit tests
pnpm check        # builds, then all of that, the API tests and the browser tests
pnpm check:acceptance   # every sentence of the specification has a proof in docs/acceptance.md
pnpm check:contract     # a program that knows only spec/api.md calls every route
pnpm check:clone        # the commands of "Run it" and then `pnpm db:migrate`, in a fresh clone; needs port 3000 and a clean checkout
```

The API tests create databases of their own beside the one in `DATABASE_URL`, and drop them afterwards. The
user of `DATABASE_URL` needs the right to create databases for that, and only for running the tests; the data
of that database is never touched.

`pnpm check:contract` and `pnpm check:clone` create databases of their own in the same way. Both need `psql`, and
`pnpm check:clone` also needs `curl`.

The browser tests need Chromium once: `pnpm --filter @otc/e2e exec playwright install chromium`.

One suite or one file, with the path as seen from its package:

```bash
pnpm build && pnpm test:e2e tests/smoke.spec.ts
pnpm test:api test/health.e2e-spec.ts
pnpm --filter @otc/api test:unit src/config.spec.ts
```
