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
  // shapes.ts: a Zod schema per response, each `satisfies z.ZodType<…>` of @otc/contract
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

## Steps

- [ ] **Step 1: Write the failing tests.** First see that Playwright loads the API's `seed.ts` with its JSON contract; if it does not,
  seed through the compiled `apps/api/dist`. Component tests with MSW for S3, S4, S9, S11; Playwright for S1, S2 and
  S5 to S8. In `e2e/support/app.ts` each worker now gets a database of its own (suite `e2e`, prepared by the global
  setup), a server with `TEST_CLOCK=1`, pages that send the index's test time, and the fixtures
  `signIn`, `apiAs` and `resetData`; `asOf(time)` changes the time for one test.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit web; pnpm build && pnpm test:e2e sign-in`.
  Expected: fail, there is no sign-in page.

- [ ] **Step 3: Design the tokens and components.** Load `react:react-component` and `typescript:ts-conventions`.
  Tailwind theme variables for colour roles (page, surface, line, text, quiet text, accent, and one pair per
  status), light and dark by `prefers-color-scheme`, contrast at least 4.5:1. System fonts, tabular figures for
  money, targets of at least 44 px on a phone. Native `button`, `input`, `select` and `dialog`. A status is a
  word and a colour, never a colour alone. `Field` ties label, hint and error together. `Dialog` returns the
  focus. `Notice` has the kinds info, success, warning and danger and is announced.
  Command: `pnpm test:unit ui`. Expected: pass.

- [ ] **Step 4: Implement library, frame and routes.** Pages are loaded lazily; the slots show their title and
  a short text only. Queries are not repeated after an `ApiFailure`; mutations are never repeated by the
  library. The query cache is emptied on signing in and out, and a page restored by Back asks for the session
  again. An error boundary offers to reload. Every page sets the document title and moves the focus to its
  heading on navigation; a skip link leads to the content. On a phone the navigation is reachable with a thumb.
  Command: `pnpm test:unit web`. Expected: pass.

- [ ] **Step 5: Implement signing in.** One line says what the product is for. The button shows that it works
  and cannot be pressed twice; password managers work (`autocomplete`). The demonstration passwords are not
  shown on the page.
  Command: `pnpm build && pnpm test:e2e sign-in smoke`. Expected: pass.

- [ ] **Step 6: Look at it.** Take screenshots of sign-in (empty, wrong, locked) and the frame per role, at both
  widths and schemes, into a directory made with `mktemp -d`, open them and fix what looks unfinished.
  Command: `pnpm check`. Expected: exit 0.

- [ ] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add signing in, the application frame and its components"
  ```

## Verify

```bash
pnpm check
pnpm test:e2e sign-in --reporter=list
```

Expected: exit 0 (S10); every test S1 to S8 listed as passed (S9 and S11 in the unit run). `core:pr` then runs the UX
review of the sign-in page and the frame as each role, with the application started as the index's
Workflow section says; its blockers and majors are fixed before the PR is ready.

## Done when

- A link survives signing in and an ended session, and leads nowhere else (S1, S2, S6).
- Each role sees its own application, and is told about the rest (S4, S5); nothing leaks to the next person (S7).
- Errors say what to do (S3, S9, S11), both suites run side by side (S10), and the frame is accessible in both widths and schemes (S8).
- The UX review ran on real screens and has no open blocker or major.
