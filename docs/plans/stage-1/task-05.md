# Task 05 — Web shell and sign-in

**Goal:** The frame of the user interface: signing in and coming back to the place the link named, the
navigation of each role, the look in light and dark on a desk and on a phone, and the library and
components the page tasks build on. After it, a page task touches only its own page.

**Estimate:** 0.8 h. **Branch:** `feat/05-web-shell`.
**PR title:** `feat(web): add signing in, the application frame and its components`.

**Touches:**

- Create, in `apps/web/src/lib/`, with tests beside the logic: `api.ts`, `shapes.ts`, `session.tsx`, `queries.ts`,
  `format.ts`, `words.ts`, `return-to.ts`
- Create, in `apps/web/src/ui/`: `button.tsx`, `field.tsx`, `select.tsx`, `dialog.tsx`, `status-badge.tsx`,
  `notice.tsx`, `empty-state.tsx`, `skeleton.tsx`, `page.tsx`, `facts.tsx`, `pagination.tsx`, `ui.test.tsx`
- Create: `apps/web/src/routes.tsx`, `apps/web/src/frame.tsx`, `apps/web/src/frame.test.tsx`, and in
  `apps/web/src/pages/`: `sign-in.tsx`, `sign-in.test.tsx`, `not-found.tsx`, `not-allowed.tsx`, and the slots
  `cases.tsx`, `new-request.tsx`, `case.tsx`, `approvals.tsx`, `clients.tsx`, `import.tsx`
- Create: `apps/web/public/favicon.svg`, `e2e/tests/sign-in.spec.ts`, `e2e/support/global-setup.ts`
- Modify: `apps/web/src/app.tsx`, `apps/web/src/app.test.tsx`, `apps/web/src/main.tsx`,
  `apps/web/src/styles.css` (design tokens), `apps/web/index.html`, `e2e/support/app.ts` (fixtures), `e2e/playwright.config.ts` (global setup),
  `e2e/tests/smoke.spec.ts`

**Interfaces:**

- Consumes: `GET`, `POST`, `DELETE /api/session` (04), the test databases, `seedDatabase` (02), the types of
  `@otc/contract` (01). `GET /api/desks` and `GET /api/clients` are called by hooks only, not used yet.
- Produces: the components, page slots and Playwright fixtures of the index, and the web library:

  ```ts
  // api.ts: throws ApiFailure for an error answer, NetworkFailure when no answer came
  // the schema parses the body, a 204 being undefined (z.undefined() for signing out); a 401 of a signed-in person leads to signing in
  export function api<T>(path: string, schema: z.ZodType<T>, init?: { method?: string; json?: unknown; csv?: Blob }): Promise<T>;
  export function download(path: string): Promise<{ bytes: ArrayBuffer; fileName: string }>; // same failures
  export class ApiFailure extends Error { readonly status: number; readonly code: string; readonly details: unknown }
  export class NetworkFailure extends Error {}
  export function importErrors(error: unknown): ImportLineError[];       // [] when it is another failure
  export function deskReasons(error: unknown): IneligibilityReason[];    // [] when it is another failure
  // shapes.ts: a Zod schema per response, each `satisfies z.ZodType<…>` of @otc/contract; only the one for errors has
  // `code: z.string()`, because a 500 carries `INTERNAL_ERROR`, which `ErrorCode` does not have
  // session.tsx
  export function useSession(): { user: User; signOut: () => Promise<void> };
  // queries.ts (TanStack Query)
  export function useDesks(): UseQueryResult<Desk[]>;
  export function useClients(): UseQueryResult<Client[]>;
  // format.ts
  export function formatMoney(amount: string, currency?: string): string;  // "600,000.00 EUR"
  export function formatMoment(iso: string): string;                       // local time with its zone
  export function formatDay(day: string): string;                         // "10 Mar 2027"
  // words.ts
  export const statusWords: Record<CaseStatus, string>;
  export function reasonWords(reason: IneligibilityReason, desk: Desk, trade: { currency: string; jurisdiction: string }): string;
  export function failureWords(error: unknown): string;
  export function teamName(teamId: string): string;                      // "North"; an unknown id as it is
  // return-to.ts: a path of this application, else "/cases"
  export function safeReturnTo(raw: string | null): string;
  ```

Navigation: trader Cases, New request, Clients; approver the same and Approvals; administrator Cases,
Clients, Import. `/` leads to `/cases`. A route the role may not use shows `not-allowed`, which says who may.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given nobody signed in, when `/cases/case-0007?x=1` is opened and Nora signs in, then she is at that address | test `a link opened before signing in is reached after it` (red at Step 2) |
| S2 | negative | Given `returnTo` values `//evil.example`, `https://evil.example`, `/\evil.example`, `javascript:alert(1)`, `/sign-in`, when signing in, then `/cases` opens | test `only places in the application are returned to` (red at Step 2) |
| S3 | negative | Given a wrong password, a locked address and a dead network, when signing in, then each has its own sentence, the address stays, the password field has the focus | test `a failed sign-in says what to do` (red at Step 2) |
| S4 | happy | Given each role, when signed in, then exactly its navigation shows, with the person's name, role and team | test `each role sees its own navigation` (red at Step 2) |
| S5 | negative | Given a trader, when `/import` or `/approvals` is opened by address, then the page says who may, and offers the way back | test `a page of another role is explained` (red at Step 2) |
| S6 | interaction | Given a session that ends while a page is open, when the next request answers 401, then the sign-in page opens, says why, and returns there | test `an ended session leads back to the same place` (red at Step 2) |
| S7 | interaction | Given Nora signs out and Sami signs in on the same browser, when Sami's page opens, then nothing Nora loaded is shown, and Back does not show it either | test `nothing of the last person is left` (red at Step 2) |
| S8 | happy | Given widths of 390 and 1280 px in light and dark, when sign-in and frame are shown, then nothing scrolls sideways and axe finds no violation | test `sign-in and frame are accessible at both widths` (red at Step 2) |
| S9 | happy | Given each reason code and a desk of the seed, when put into words, then the sentence has the desk's number, currency or time and no code | test `every reason has words` (red at Step 2) |
| S10 | interaction | Given `test:api` and `test:e2e` started at the same moment, when both end, then both pass | live: `pnpm check` → exit 0 |
| S11 | negative | Given an answer that is not JSON, lacks a field, or is an HTML page of a proxy, when read, then a failure with words, not a crash; a 204 to signing out is a success; the team names equal those of the seed | test `an answer of another shape is a failure` (red at Step 2) |
| S12 (round 0) | negative | Given a page of Nora's, when she signs out and the answer is 401, then she is signed out like after a 204; when no answer comes or it is a 500, then the page says she is still signed in and offers to try again | test `signing out tells the truth` (red at Step 2) |
| S13 (round 0) | interaction | Given Nora's page in one tab, when Sami signs in in another tab and Nora's tab gets the focus, then it shows Sami's name and navigation and nothing Nora loaded | test `a tab follows the person of the session` (red at Step 2) |
| S14 (round 0) | negative | Given a link is opened, when `GET /api/session` gets no answer or a 500, then the page says so and offers to try again at the same address, and does not show signing in | test `an unreachable server is not a missing session` (red at Step 2) |
| S15 (round 0) | negative | Given `returnTo` is missing, empty, `/<tab>/evil.example`, `/cases/../sign-in`, `/sign-in?returnTo=%2Fcases` or `/api/cases/export`, when signing in, then `/cases` opens; `/cases?q=a%26b#x` is kept whole | test `returnTo is judged as the browser reads it` (red at Step 2) |
| S16 (round 0) | negative | Given Adam, when he opens `/cases/new` or `/approvals`, then the page says who may; given Nora, `/cases/new` opens the new request, not a case called `new` | test `an administrator is told who may create and approve` (red at Step 2) |
| S17 (round 0) | interaction | Given two requests that answer 401 at once, when signing in opens, then it opens once and `returnTo` is the page, not `/sign-in`; a 401 `WRONG_CREDENTIALS` never counts as an ended session | test `several refusals lead to signing in once` (red at Step 2) |
| S18 (round 0) | happy | Given a browser west of UTC, when `2027-03-10`, a moment and `999999999999.99` are formatted, then the day stays 10 Mar 2027, the moment names its zone, and no digit of the money changes | test `days, moments and money keep their value` (red at Step 2) |
| S19 (round 0) | negative | Given `PAST_CUTOFF` on a Saturday morning, when put into words, then the sentence is also true at the weekend | test `a closed desk is explained at the weekend too` (red at Step 2) |
| S20 (round 0) | negative | Given a signed-in person, when an unknown address is opened, then the page says so and leads to the cases; when she opens `/sign-in`, then she gets to `returnTo` or `/cases` | test `an address without a page leads on` (red at Step 2) |
| S21 (round 0) | negative | Given an empty address or password, when signing in, then the field says what is missing, gets the focus, and nothing is sent | test `an empty field is named before sending` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests.** First see that Playwright loads the API's `seed.ts` with its JSON contract; if it does not,
  run `apps/api/dist/db/reset.js` as a child process with the worker's `DATABASE_URL`. Component tests with MSW for S3, S4, S9,
  S11, S12, S14, S15, S17 to S19 and S21; Playwright for S1, S2, S5 to S8, S13, S16 and S20 (S6 with `asOf` 8 hours later; the
  emptied cache of S7 also in a component test with a query of its own). `startServer` becomes
  `startServer(options: { databaseUrl: string; cwd?: string })`; databases are named by `workerIndex`. `smoke.spec.ts` signs in
  first and collects console errors over a reload of `/cases`, since Chromium logs the 401 of someone not signed in. In `e2e/support/app.ts` each worker now gets a database of its own (suite `e2e`, prepared by the global
  setup), a server with `TEST_CLOCK=1`, pages that send the index's test time, and the fixtures
  `signIn`, `apiAs` and `resetData`; `asOf(time)` changes the time for one test.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web run test:unit; pnpm build && pnpm test:e2e sign-in`.
  Expected: fail, there is no sign-in page.

- [x] **Step 3: Design the tokens and components.** Load `react:react-component` and `typescript:ts-conventions`.
  Tailwind theme variables for colour roles (page, surface, line, text, quiet text, accent, and one pair per
  status), light and dark by `prefers-color-scheme`, contrast at least 4.5:1. System fonts, tabular figures for
  money, targets of at least 44 px on a phone. Native `button`, `input`, `select` and `dialog`. A status is a
  word and a colour, never a colour alone. `Field` ties label, hint and error together. `Dialog` returns the
  focus. `Notice` has the kinds info, success, warning and danger and is announced.
  jsdom has no `showModal`: `ui.test.tsx` stubs it, and the first page task with a dialog proves the focus in the browser.
  Command: `pnpm --filter @otc/web run test:unit src/ui`. Expected: pass.

- [x] **Step 4: Implement library, frame and routes.** Pages are loaded lazily; the slots show their title and
  a short text only. Queries are not repeated after an `ApiFailure`; mutations are never repeated by the
  library. The query cache is emptied on signing in and out, and a page restored by Back asks for the session
  again. An error boundary offers to reload. Every page sets the document title and moves the focus to its
  heading on navigation; a skip link leads to the content. On a phone the navigation is reachable with a thumb.
  The frame asks for the session again when the tab gets the focus and on navigation (S6, S13).
  Command: `pnpm --filter @otc/web run test:unit`. Expected: pass.

- [x] **Step 5: Implement signing in.** One line says what the product is for. The button shows that it works
  and cannot be pressed twice; password managers work (`autocomplete`). The demonstration passwords are not
  shown on the page.
  Command: `pnpm build && pnpm test:e2e sign-in smoke`. Expected: pass.

- [x] **Step 6: Look at it.** Take screenshots of sign-in (empty, wrong, locked) and the frame per role, at both
  widths and schemes, into a directory made with `mktemp -d`, open them and fix what looks unfinished.
  Command: `pnpm check`. Expected: exit 0.

- [x] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add signing in, the application frame and its components"
  ```

## Verify

```bash
pnpm check
pnpm test:e2e sign-in --reporter=list
```

Expected: exit 0 (S10); every Playwright test of Step 1 listed as passed (the others in the unit run). `core:pr` then runs the UX
review of the sign-in page and the frame as each role, with the application started as the index's
Workflow section says; its blockers and majors are fixed before the PR is ready.

## Done when

- A link survives signing in and an ended session, and leads nowhere else (S1, S2, S6, S15, S17).
- Each role sees its own application, and is told about the rest (S4, S5, S16, S20); nothing leaks to the next person (S7, S12, S13).
- Errors say what to do (S3, S9, S11, S14, S18, S19, S21), both suites run side by side (S10), and the frame is accessible in both widths and schemes (S8).
- The UX review ran on real screens and has no open blocker or major.

## Plan revision

**Problem** (code, security and UX review of round 1). Paths are under `apps/web/src/`.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S22 | negative | Given Nora in two tabs, when she signs out in one, also while `/api/session` does not answer the other, then the other at once shows "You are signed out.", no name and nothing she loaded, and signing in there does not lead to her page; when Sami signs in in one, the other shows nothing until the server has answered | test `signing out reaches every tab` (Playwright, red at Step 8) |
| S23 | negative | Given a page that throws, when shown, then it says so and offers to reload; when the person then follows a link, also to the same path with another query, then the page works again | test `a page that broke recovers on navigation` (red at Step 8) |
| S24 | negative | Given a request that hangs, when its time is over, then it is not repeated; one that failed to connect is repeated twice | test `a hanging request is not repeated` (red at Step 8) |
| S25 | interaction | Given an open page whose session ends by time, when a minute has passed, then it leads to signing in without a touch | test `an unattended page signs itself out` (red at Step 8) |
| S26 | interaction | Given a list with pages, when the page changes, then the heading has the focus and is in view; when only a filter changes, the focus stays | test `turning the page leads to its top` (red at Step 8) |
| S27 | negative | Given the built application, when pages load, then no `securitypolicyviolation` is raised | extended smoke test (red at Step 8) |

- [x] **Step 8: Close the gaps.** Tests first, then:
  - `lib/session.tsx`: a `BroadcastChannel` without personal data tells the other tabs of a sign-out (they become `left`, without
    asking) and of a sign-in (they reset the session query); the session is asked for again every minute, also in the
    background, and on a new `pathname`, not on every `location.key`.
  - `frame.tsx`: the error boundary clears itself when `location.key` changes (a prop, not its React key). After a
    `NetworkFailure` the failed sign-out is titled "Signing out was not confirmed" and says not to leave the computer before
    "You are signed out." is there; after a 500 the present title stays (S12). On the phone the current place has a mark
    besides its colour, and the role line wraps instead of being cut at 320 px. The administrator's place is named "Import clients".
  - `lib/api.ts`: `NetworkFailure` has `timedOut: boolean`; `isRefusal(error: unknown): boolean` is true only when the API's own
    error body with a status of 400 to 499 was read, and the comment of `ApiFailure` says that `UNREADABLE_ANSWER` proves nothing.
  - `lib/shapes.ts` (or the entry): `z.config({ jitless: true })` before the first schema parses.
  - `ui/page.tsx`: `focusKey?: string | number`, which focuses the heading again when it changes; `ui/pagination.tsx` names it.
  - `ui/notice.tsx`: `info` and `success` are read out although they arrive filled: one permanent `role="status"` region in the
    frame and on the sign-in page takes their text; `Notice` takes `ref` and `tabIndex`.
  - `pages/sign-in.tsx`: a locked address is titled "This address is locked" and says that after 5 wrong passwords it stays locked
    for 15 minutes, counted from the fifth, and that until then the right password is refused too. One line below the button in every state: "Forgot
    your password or need an account? Ask the person who looks after OTC Rescue at your firm." With a `returnTo` other than
    `/cases`, a notice says "Sign in to open the page you were sent." A button shows and hides the password (`aria-pressed`,
    44 px on a phone). A field's error goes as soon as it has a value.
  - `pages/not-found.tsx`: traders and approvers are told of the cases of their team, an administrator of every case.

  Command: `pnpm check`. Expected: exit 0.

**Problem** (second round of the code and security reviews). Tests first and seen red; the names are those of the extended tests.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S28 | negative | Given Nora's sign-out hangs and meanwhile the session became `left` or somebody else's, when it fails, then nobody is brought back | test `a sign-out that fails late brings nobody back` (red at Step 9) |
| S29 | negative | Given a 401 `NOT_SIGNED_IN`, when asked, then `isRefusal` is false, because it says nothing of an earlier attempt | row in the test of `isRefusal` (red at Step 9) |
| S30 | interaction | Given page 3 of a list, when a letter is typed into a filter that leads to page 1, then the focus stays in the field | extended `turning the page leads to its top` (red at Step 9) |
| S31 | negative | Given signing out answered by a proxy's HTML page (502), then it is told like a missing answer | row in `signing out tells the truth` (red at Step 9) |
| S32 | negative | Given a sign-out whose answer was lost and a 401 after it, then the other tabs are told too | extended `a sign-out that arrived without an answer still counts as one` (red at Step 9) |

- [ ] **Step 9: Close them.** `signOut` never writes a captured person back, only marks the current answer when it is still theirs; the
  heading does not take the focus from an `input`, `select` or `textarea`.
  Command: `pnpm check`. Expected: exit 0.
