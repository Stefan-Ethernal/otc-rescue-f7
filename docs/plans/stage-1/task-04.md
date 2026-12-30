# Task 04 — HTTP base and session

**Goal:** The part of the API every route stands on: the test clock, signing in and out, roles, the
order of checks, validation and errors in the contract's format. It also creates the empty modules that
the tasks of the next wave fill, so that they do not touch the same file.

**Estimate:** 0.6 h. **Branch:** `feat/04-http-session`.
**PR title:** `feat(api): add signing in, roles, errors and the test clock`.

**Touches:**

- Create, in `apps/api/src/http/`: `api-error.ts`, `error.filter.ts`, `clock.guard.ts`, `clock.ts`,
  `clock.spec.ts`, `body.interceptor.ts`, `validation.ts`, `schemas.ts`, `schemas.spec.ts`, `decorators.ts`, `http.module.ts`
- Create, in `apps/api/src/session/`: `session.module.ts`, `session.controller.ts`, `session.service.ts`,
  `session.guard.ts`, `roles.guard.ts`
- Create: `apps/api/src/desks/desks.module.ts`, `apps/api/src/clients/clients.module.ts`,
  `apps/api/src/cases/cases.module.ts` (empty modules)
- Create: `apps/api/test/support/test-app.ts`, `apps/api/test/support/probe.controller.ts`,
  `apps/api/test/session.e2e-spec.ts`, `apps/api/test/order-of-checks.e2e-spec.ts`
- Modify: `apps/api/src/health/health.controller.ts` (`@Public()`), `apps/api/src/app.module.ts` (imports), `apps/api/src/configure-app.ts` (`no-store` for `/api`, before the early return; unknown `/api` routes get their shape from
  `error.filter.ts`, with a message of its own), `apps/api/test/database.e2e-spec.ts` (S24),
  `apps/api/src/config.ts` (as a provider)

**Interfaces:**

- Consumes: `DbService`, `seedDatabase`, `createTestDatabase`, `verifyPassword`, `hashPassword` (02),
  `isLocked` (03), `readConfig`, `configureApp` (01).
- Produces: `ApiError`, the request decorators, `text(max)`, `queryValue(schema)`, `startTestApp(options?)`, the module slots, as in the
  index. With `queryValue` a missing or empty parameter becomes `undefined`, a repeated one is invalid (D5). `TestApp.as(userId, asOf?)` signs that seed user in and returns a
  supertest agent whose requests carry `X-As-Of`; the default is the index's test time.

The chain for one request: `ClockGuard` (400), `SessionGuard` (401) unless `@Public()`, `RolesGuard` (403),
`BodyInterceptor` (reads and parses the body, 400), the validation of `@ValidBody` and `@ValidQuery` (400),
the handler (404, 403, 409, 422).

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a seed user, when signing in with the address in mixed case, then 200 with exactly the user shape and a cookie as in D2; `GET /api/session` gives the same user | test `signing in answers the user and sets the cookie` (red at Step 2) |
| S2 | negative | Given an unknown address and a wrong password, when signing in, then status, body and headers are the same, both lock after five, and one password verification ran for each (a counting wrapper around the real verifier, passed to the constructor) | test `an unknown address answers like a wrong password` (red at Step 2) |
| S3 | negative | Given five wrong passwords, when the right one follows, then 429 `TOO_MANY_ATTEMPTS`; 15 minutes later 200; another address is not affected | test `five wrong passwords lock the address` (red at Step 2) |
| S4 | negative | Given 20 wrong attempts at the same moment, once with one `X-As-Of` and once on the real clock without `TEST_CLOCK`, when all are answered, then exactly five are 401 and the rest 429 | test `parallel guesses do not pass the limit` (red at Step 2) |
| S5 | negative | Given a session, when it is used at 8 h less 1 ms, at 8 h and then again earlier, then 200, 401, 200 (D2) | test `a session ends eight hours after signing in` (red at Step 2) |
| S6 | negative | Given a session that was signed out (204, no body), when its cookie is sent again, at any time, then 401; another session of the same person still works | test `a signed-out session is of no use` (red at Step 2) |
| S7 | negative | Given each wrong form of `X-As-Of` (no offset, no time, 30 February, year 0000, `9999-12-31T23:59:59-23:59`, `now`, empty, twice), when any route is called with the test clock on, then 400 `VALIDATION_ERROR` | test `a value that is not a time is refused` (red at Step 2) |
| S8 | interaction | Given `TEST_CLOCK` is not `1`, when a wrong or a far-away `X-As-Of` is sent, then it is ignored | test `without the test clock the header is ignored` (red at Step 2) |
| S9 | interaction | Given requests that break several checks at once, when sent, then 401 comes before 403 before 400 before the handler; malformed JSON without a session is 401, with the wrong role 403; `/api/health` needs no session | test `checks run in the order of the contract` (red at Step 2) |
| S10 | negative | Given malformed JSON, an array, `null`, no body where one is required, another content type, a body above the limit, or `U+0000`, when sent to a route with a body, then 400 with the error shape; a route whose body is optional accepts none | test `a body that is not valid is refused` (red at Step 2) |
| S11 | happy | Given unknown fields in body and query, when sent, then they are ignored and do not reach the handler | test `unknown fields are ignored` (red at Step 2) |
| S12 | negative | Given an unknown `/api` route and an unexpected exception, when answered, then 404 `NOT_FOUND` and 500 `INTERNAL_ERROR` in the error shape, without a stack or SQL; the log has the cause | test `errors never show the inside` (red at Step 2) |
| S13 | negative | Given sign-in bodies without a field, with a number or an empty text, when sent, then 400, and no attempt is stored | test `an incomplete sign-in is not an attempt` (red at Step 2) |
| S14 | interaction | Given old attempts and expired sessions, when somebody signs in without the test clock, then the older attempts of that address and the expired sessions of that person are gone, others' stay; four failures of last year and one now lock; with the test clock nothing is deleted | test `signing in tidies up without changing a rule` (red at Step 2) |
| S15 (round 0) | negative | Given an address over 254 or a password over 200 characters, when signing in, then 400 `VALIDATION_ERROR`, no password verification runs and no attempt is stored; exactly 254 and 200 are examined normally (401) | test `an overlong sign-in is refused before hashing` (red at Step 2) |
| S16 (round 0) | negative | Given wrong passwords for one address in different letter cases, when five are counted, then every spelling is locked. Four wrong, one right and four wrong at one `X-As-Of` do not lock. Five failures at 10:00 do not refuse a sign-in at 09:00 | test `the lock counts one address in every spelling and by time` (red at Step 2) |
| S17 (round 0) | negative | Given a session cookie that is garbage, badly percent-encoded or expired, alone or among other cookies, when `GET /api/session` is called, then 401, never 500. Signing in with that cookie still gives 200 and a new token. A valid cookie among foreign ones works | test `a strange cookie is only a missing session` (red at Step 2) |
| S18 (round 0) | happy | Given a route with `@CsvBody()`, when `text/csv` over 100 kB and up to 5 MB is sent, then the handler gets the exact bytes. Above 5 MB, also chunked without `Content-Length`, or with another content type: 400. Without a session or with the wrong role: 401 or 403 | test `a CSV body arrives byte for byte up to its limit` (red at Step 2) |
| S19 (round 0) | negative | Given `queryValue(schema)`, when a parameter is missing or empty, then the handler gets `undefined`; when a known one is repeated, 400. `text(max)` counts code points (an emoji is one), and refuses only spaces, `U+0000` and `max + 1` | tests `one query parameter follows D5` and `a text is measured in code points` in `schemas.spec.ts` (red at Step 2) |
| S20 (round 0) | happy | Given the test clock is on, when `X-As-Of` has `Z`, `+05:30`, no seconds, or a fraction, then the request has that UTC time. Without the header the real time applies. Signing in and reading the session work in the years 0001 and 9999 | tests `every accepted form gives the right moment` in `clock.spec.ts` and `a session works at the edges of the calendar` (red at Step 2) |
| S21 (round 0) | interaction | Given `COOKIE_SECURE` is `1`, when signing in, then the cookie also has `Secure`; without it, it does not. Signing out sends an expired `otc_session` with the same `Path` and flags | test `the cookie is secure when asked and removed on signing out` (red at Step 2) |
| S22 (round 0) | interaction | Given any `/api` answer (200, 204, 400, 401, 404, 500), when sent, then it carries `Cache-Control: no-store`, with and without a web build; the page keeps `no-cache` and assets their long cache | test `answers of the API are never stored` (red at Step 2) |
| S23 (round 0) | happy | Given a JSON body with `Application/JSON; charset=utf-8`, when sent, then it is accepted; given bytes that are not valid UTF-8, then 400 | test `the content type may carry a charset` (red at Step 2) |
| S24 (round 0) | interaction | Given an autovacuum worker on the test database, when the connections of the application are counted, then only `backend_type = 'client backend'` counts | live: `pnpm test:api database` → pass with the narrowed query (the worker appears by chance, so no red run) |

## Steps

- [x] **Step 1: Write the failing tests.** `clock.spec.ts`, `schemas.spec.ts` and the two E2E files. The probe
  controller exists only in tests: a route with a role, a body and a query, one with an optional body, one with `@CsvBody()`, and one that throws an error with SQL in its text. `test-app.ts` starts the
  application from `AppModule` on a database of its own (worker id and a counter in the name), overrides `DbService`, seeds it, and
  drops it in `close()`.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/api run test:unit http; pnpm test:api session order-of-checks`.
  Expected: fail, the modules are missing.

- [x] **Step 3: Implement clock, errors, body and validation.** `parseAsOf(text): Date | null` by D1. The
  filter turns `ApiError` and Nest's own exceptions into the contract's shape and logs unknown ones with
  their cause. `ErrorCode` gains `INTERNAL_ERROR` in the API's own type only, not in `@otc/contract`'s
  table of the spec, with a comment. The interceptor reads the stream after the guards, with the limits of
  D4. Zod messages become one sentence for a person that names the field.
  Command: `pnpm --filter @otc/api run test:unit http`. Expected: pass.

- [x] **Step 4: Implement the session.** Load `nestjs:security-checklist` first. Sign-in: normalise the
  address, load the user, verify against the hash or a dummy hash, then in a short transaction take an
  advisory lock on the address, read the clock again when `X-As-Of` is not in effect (D3), read its attempts, answer 429 when locked, else store the attempt and,
  on success, the session. Nothing is logged that holds an address with a password or a token. Responses
  of `/api` carry `Cache-Control: no-store`.
  Command: `pnpm test:api session order-of-checks`. Expected: pass.

- [x] **Step 5: Create the module slots** and import them in `AppModule`.
  Command: `pnpm check`. Expected: exit 0.

- [x] **Step 6: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add signing in, roles, errors and the test clock"
  ```

## Verify

```bash
pnpm check
pnpm db:reset && (PORT=3104 TEST_CLOCK=1 node apps/api/dist/main.js & echo $! > /tmp/otc-04.pid)
until curl -sf localhost:3104/api/health >/dev/null; do :; done
curl -si localhost:3104/api/session -H 'content-type: application/json' -d '{"email":"NORA.LIND@otc.example","password":"nora-demo"}'
curl -s -o /dev/null -w '%{http_code}\n' localhost:3104/api/session
curl -s localhost:3104/api/session -H 'X-As-Of: yesterday'
kill "$(cat /tmp/otc-04.pid)"
```

Expected: the gate exits 0 (S1–S27); 200 with the user of the contract and one `Set-Cookie` with
`HttpOnly; SameSite=Lax`; `401`; an error with `VALIDATION_ERROR`.

## Done when

- Signing in, out, the eight hours and the lock behave as the product says, also under parallel guesses
  and with clocks in any order (S1–S6, S13, S14).
- The test clock works only when it is switched on (S7, S8).
- Every later route gets the order of checks and the error shape for free (S9–S12).
- The security review of the PR says `OK`.

## Plan revision

**Problem** (security review, findings 1, 2, 3 and 5): `SameSite=Lax` ignores the port, so a page on another port of the same
host can send a form to a route without a body, such as approving a case; nothing tests what the log holds; signing in
again leaves the browser's former session valid; the test clock can be on without anybody noticing.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S25 | negative | Given a signed-in browser, when a writing request without a body carries a foreign `Origin` or `Sec-Fetch-Site: same-site`, then 403 `FORBIDDEN` and the handler does not run; with its own origin, or with neither header (another program), it passes | test `a page of another origin cannot act for somebody` (red at Step 7) |
| S26 | negative | Given a wrong password of a known and of an unknown address, a lock, a success, a sign-out and a refused role, when the log is read, then each is there with the user id or `an unknown address`, and no line holds an address, a password or a token | test `the log names the event and the person, never a secret` (red at Step 7) |
| S27 | interaction | Given a browser with A's session, when B signs in there, then A's old cookie answers 401; when the sign-in fails, then A's session still works; A's sessions elsewhere stay | test `signing in again replaces the session of that browser` (red at Step 7) |

- [ ] **Step 7: Close the four gaps.** `app.enableCsrfProtection()` in `configureApp`, its refusal as 403 `FORBIDDEN` in the error
  filter; S27 in the transaction of the sign-in; one warning at start when `TEST_CLOCK=1`. Tests first; S26 is seen red by
  logging an address on purpose.
  Command: `pnpm check`. Expected: exit 0.
