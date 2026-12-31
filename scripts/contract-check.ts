/**
 * Checks the built application as a client that knows only `spec/api.md`: the routes, who may use
 * them, the status codes and the shapes are read from there or written down here once more. It uses
 * no code of the project and reports every difference it finds.
 *
 * Needs `psql` and `DATABASE_URL`; works on a database of its own beside that one.
 */
import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

const root = join(import.meta.dirname, '..');
const spec = readFileSync(join(root, 'spec/api.md'), 'utf8');
const NOW = '2027-03-10T09:00:00Z';
const START_LIMIT_MS = 30_000;

const problems: string[] = [];
function report(where: string, what: string): void {
  problems.push(`${where}: ${what}`);
}

// --- What the specification says ---

/** `VALIDATION_ERROR` → 400, and so on. */
const statusOf = new Map(
  [...spec.matchAll(/^\| (\d{3}) \| `(\w+)`/gm)].map(([, status, code]) => [code, Number(status)]),
);
/** `GET /api/cases/{id}` → who may use it. */
const usersOf = new Map(
  [...spec.matchAll(/^\| `(\w+ \/api[^`?]*)[^|]*\| ([^|]+) \|/gm)].map(
    ([, route = '', who = '']) => [route, who],
  ),
);
const [userExample, clientExample, , , caseExample, memberExample, handoverExample] = (
  /```jsonc\n(.*?)```/s.exec(spec)?.[1] ?? ''
)
  .split(/\n\s*\n/)
  .map((block): unknown => JSON.parse(block.replaceAll(/^\/\/.*$/gm, '')));
const exportHeader = /has the columns `([^`]+)`/.exec(spec)?.[1] ?? '';
const seed: unknown = JSON.parse(readFileSync(join(root, 'spec/seed.json'), 'utf8'));

// --- Shapes ---

type Shape = (value: unknown, where: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function get(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function matching(form: RegExp, name: string): Shape {
  return (value, where) => {
    if (typeof value !== 'string' || !form.test(value))
      report(where, `${JSON.stringify(value)} is not ${name}`);
  };
}

function oneOf(...values: unknown[]): Shape {
  return (value, where) => {
    if (!values.includes(value))
      report(where, `${JSON.stringify(value)} is not one of ${JSON.stringify(values)}`);
  };
}

function list(item: Shape): Shape {
  return (value, where) => {
    if (!Array.isArray(value)) report(where, 'is not a list');
    listOf(value).forEach((element, index) => item(element, `${where}[${index}]`));
  };
}

/** Exactly these fields. */
function object(fields: Record<string, Shape>): Shape {
  return (value, where) => {
    if (!isRecord(value)) {
      report(where, `${JSON.stringify(value)} is not an object`);
      return;
    }
    for (const name of Object.keys(value))
      if (!Object.hasOwn(fields, name)) report(`${where}.${name}`, 'is a field too many');
    for (const [name, shape] of Object.entries(fields)) {
      if (Object.hasOwn(value, name)) shape(value[name], `${where}.${name}`);
      else report(`${where}.${name}`, 'is missing');
    }
  };
}

const text = matching(/\S/, 'a text');
const money = matching(/^\d+\.\d\d$/, 'a number with two decimals');
const day = matching(/^\d{4}-\d\d-\d\d$/, 'a day');
const time = matching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/, 'a time in UTC');
const count: Shape = (value, where) => {
  if (!Number.isInteger(value)) report(where, `${JSON.stringify(value)} is not a whole number`);
};
const orNull =
  (shape: Shape): Shape =>
  (value, where) => {
    if (value !== null) shape(value, where);
  };
const nothing: Shape = (value, where) => {
  if (value !== '') report(where, 'has a body');
};

const person = object({ id: text, name: text });
const user = object({
  id: text,
  name: text,
  email: text,
  role: oneOf('TRADER', 'APPROVER', 'ADMIN'),
  teamId: orNull(text),
});
const client = object({
  id: text,
  name: text,
  jurisdiction: matching(/^[A-Z]{2}$/, 'a jurisdiction'),
  consentExpiresOn: day,
  teamId: text,
  consentValid: oneOf(true, false),
});
const reasons = list(
  oneOf(
    'AMOUNT_BELOW_MIN',
    'AMOUNT_ABOVE_MAX',
    'CURRENCY_NOT_SUPPORTED',
    'JURISDICTION_OUTSIDE_PERIMETER',
    'NO_AGREEMENT',
    'PAST_CUTOFF',
    'OPEN_LIMIT_REACHED',
  ),
);
const eligibility = object({
  asOf: time,
  eligible: list(object({ deskId: text, deskName: text, feePct: money, feeAmount: money })),
  ineligible: list(object({ deskId: text, deskName: text, reasons })),
});
const caseFields = {
  id: text,
  status: oneOf('PENDING', 'APPROVED', 'PARTIALLY_SETTLED', 'REJECTED', 'SETTLED', 'CANCELLED'),
  teamId: text,
  clientId: text,
  clientName: text,
  side: oneOf('BUY', 'SELL'),
  asset: oneOf('BTC', 'ETH', 'USDC'),
  currency: matching(/^[A-Z]{3}$/, 'a currency'),
  amount: money,
  approvalsNeeded: oneOf(0, 1, 2),
  approvals: list(object({ by: person, at: time })),
  settledAmount: money,
  settlements: list(object({ amount: money, reference: text, at: time, by: person })),
  deskId: text,
  deskName: text,
  feePct: money,
  feeAmount: money,
  createdAt: time,
  createdBy: person,
  owner: person,
  previousOwners: list(person),
};
const member = object({ id: text, name: text, role: oneOf('TRADER', 'APPROVER') });
const event = object({
  type: oneOf('CREATED', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED', 'HANDED_OVER'),
  at: time,
  by: person,
  note: orNull(text),
});
/** By the amount: above 500,000.00 one, above 1,500,000.00 two. */
const approvalsFor = (amount: unknown): number =>
  [500_000, 1_500_000].filter((limit) => Number(amount) > limit).length;
/** An amount with two decimals in hundredths; anything else is reported by its shape. */
const hundredths = (value: unknown): bigint => {
  const digits = String(value).replace('.', '');
  return /^\d+$/.test(digits) ? BigInt(digits) : 0n;
};
/** What a case with this status may have settled, and whether it is that much. */
function isSettledLike(status: unknown, settled: bigint, amount: bigint): boolean {
  if (status === 'SETTLED') return settled === amount;
  if (status === 'PARTIALLY_SETTLED') return settled > 0n && settled < amount;
  return settled === 0n;
}
/** Fields and more: what a case says about its approvals and settlements fits its amount and its status. */
function caseWith(fields: Record<string, Shape>): Shape {
  return (value, where) => {
    object(fields)(value, where);
    const needed = get(value, 'approvalsNeeded');
    same(`${where}.approvalsNeeded`, needed, approvalsFor(get(value, 'amount')));
    const given = listOf(get(value, 'approvals')).length;
    const status = get(value, 'status');
    // Only because the database of this check has no older cases: those may be approved with one of two.
    if (status === 'APPROVED') same(`${where}: approvals`, given, needed);
    if (status === 'PENDING' && given >= Number(needed)) report(where, 'waits for no approval');
    const settled = hundredths(get(value, 'settledAmount'));
    const sum = listOf(get(value, 'settlements'))
      .map((settlement) => hundredths(get(settlement, 'amount')))
      .reduce((total, amount) => total + amount, 0n);
    if (settled !== sum) report(`${where}.settledAmount`, `is ${settled}, not the sum ${sum}`);
    const former = listOf(get(value, 'previousOwners'));
    const [first] = [...former, get(value, 'owner')];
    same(`${where}: the first owner`, first, get(value, 'createdBy'));
    if (!isSettledLike(status, settled, hundredths(get(value, 'amount'))))
      report(`${where}.settledAmount`, `does not fit ${String(status)}`);
  };
}
const caseOfList = caseWith(caseFields);
const wholeCase: Shape = (value, where) => {
  caseWith({ ...caseFields, events: list(event) })(value, where);
  const eventsOf = (type: string) =>
    listOf(get(value, 'events')).filter((each) => get(each, 'type') === type);
  const approvals = eventsOf('APPROVED').map((each) => ({
    by: get(each, 'by'),
    at: get(each, 'at'),
  }));
  same(`${where}.approvals`, get(value, 'approvals'), approvals);
  same(
    `${where}.previousOwners: how many`,
    listOf(get(value, 'previousOwners')).length,
    eventsOf('HANDED_OVER').length,
  );
  const partOf = (each: unknown, reference: string) =>
    [reference, 'at', 'by'].map((key) => get(each, key));
  same(
    `${where}.settlements`,
    listOf(get(value, 'settlements')).map((each) => partOf(each, 'reference')),
    eventsOf('SETTLED').map((each) => partOf(each, 'note')),
  );
};
const casePage = object({
  items: list(caseOfList),
  total: count,
  page: count,
  pageSize: count,
});
const csvOfCases: Shape = (value, where) => {
  const [header, ...lines] = String(value).trimEnd().split(/\r?\n/);
  if (header !== exportHeader) report(`${where} header`, `is ${header}`);
  if (lines.length === 0) report(where, 'has no case');
  for (const line of lines) if (!line.startsWith('case-')) report(where, `has the line ${line}`);
};
const detailsOf: Readonly<Record<string, Shape>> = {
  DESK_INELIGIBLE: object({ reasons }),
  IMPORT_INVALID: object({ errors: list(object({ line: count, message: text })) }),
};

function same(where: string, value: unknown, expected: unknown): void {
  if (!isDeepStrictEqual(value, expected))
    report(where, `is ${JSON.stringify(value)}, not ${JSON.stringify(expected)}`);
}

// --- Requests ---

type Role = 'trader' | 'approver' | 'administrator' | 'nobody';
const ROLES: readonly Role[] = ['trader', 'approver', 'administrator', 'nobody'];
const personOf = { trader: 'nora', approver: 'nadia', administrator: 'adam' } as const;

interface Answer {
  readonly where: string;
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
}

interface Call {
  readonly cookie?: string | undefined;
  readonly json?: unknown;
  readonly csv?: string;
  readonly asOf?: string;
}

let origin = '';

async function call(route: string, { cookie, json, csv, asOf = NOW }: Call = {}): Promise<Answer> {
  const [method = '', path = ''] = route.split(' ');
  const headers = new Headers({ 'X-As-Of': asOf });
  if (cookie !== undefined) headers.set('Cookie', cookie);
  if (json !== undefined) headers.set('Content-Type', 'application/json');
  if (csv !== undefined) headers.set('Content-Type', 'text/csv');
  const body = csv ?? (json === undefined ? null : JSON.stringify(json));
  const response = await fetch(origin + path, { method, headers, body });
  const content = await response.text();
  const isJson = response.headers.get('Content-Type')?.startsWith('application/json') ?? false;
  return {
    where: route,
    status: response.status,
    headers: response.headers,
    body: isJson ? JSON.parse(content) : content,
  };
}

function expectAnswer(answer: Answer, status: number, shape: Shape, note = ''): unknown {
  const where = `${answer.where}${note}`;
  if (answer.status === status) shape(answer.body, where);
  else report(where, `answers ${answer.status}, not ${status}: ${JSON.stringify(answer.body)}`);
  return answer.body;
}

const provoked = new Map<string, number>();

function expectError(answer: Answer, code: string, note = ''): unknown {
  const details = detailsOf[code];
  const shape = object({ code: oneOf(code), message: text, ...(details && { details }) });
  provoked.set(code, answer.status);
  return expectAnswer(answer, statusOf.get(code) ?? 0, shape, note);
}

const signInWith = (email: string, password: string): Promise<Answer> =>
  call('POST /api/session', { json: { email, password } });

function credentialsOf(name: string): [email: string, password: string] {
  const found = listOf(get(seed, 'users')).find((each) => get(each, 'id') === `user-${name}`);
  return [String(get(found, 'email')), String(get(found, 'password'))];
}

/** The cookie of a new session. */
async function signIn(name: string): Promise<string> {
  const answer = await signInWith(...credentialsOf(name));
  expectAnswer(answer, 200, user);
  return answer.headers.getSetCookie()[0]?.split(';')[0] ?? '';
}

const eligibleExample = {
  deskId: 'desk-quarry',
  deskName: 'Quarry Lane Markets',
  feePct: '0.40',
  feeAmount: '2400.00',
};
const ineligibleExample = {
  deskId: 'desk-larkspur',
  deskName: 'Larkspur Trading House',
  reasons: ['NO_AGREEMENT'],
};
const trade = {
  clientId: 'client-03',
  side: 'BUY',
  asset: 'BTC',
  currency: 'EUR',
  amount: '600000',
};
const newCase = (changes: object = {}) => ({
  ...trade,
  deskId: 'desk-quarry',
  requestId: randomUUID(),
  ...changes,
});

/** The id of a new case; above 500,000.00 it waits for an approval, above 1,500,000.00 for two. */
async function createCase(cookie: string, changes: object = {}): Promise<string> {
  const answer = await call('POST /api/cases', { cookie, json: newCase(changes) });
  return String(get(expectAnswer(answer, 201, wholeCase), 'id'));
}

const SMALL = { amount: '100000' };
const LARGE = { amount: '2000000' };
const importFile = (...lines: string[]) =>
  ['id,name,jurisdiction,consentExpiresOn,teamId', ...lines, ''].join('\n');

// --- The checks ---

interface RouteCheck {
  readonly status: number;
  readonly shape: Shape;
  /** Sends a valid request; a route that acts on a case gets one that the sender may act on. */
  readonly send: (cookie: string | undefined, role: Role) => Promise<Answer>;
}

/** One valid request per route of the specification. */
function routeChecks(nora: string, nadia: string): Record<string, RouteCheck> {
  const get200 = (path: string, shape: Shape): RouteCheck => ({
    status: 200,
    shape,
    send: (cookie) => call(`GET ${path}`, { cookie }),
  });
  /** The trader acts on her own case, the approver on hers. The event is mostly named after the new status. */
  const action = (
    name: string,
    status: string,
    changes: object,
    json?: unknown,
    type = status,
  ): RouteCheck => ({
    status: 200,
    shape: wholeCase,
    send: async (cookie) => {
      const id = await createCase(nora, changes);
      const answer = await call(`POST /api/cases/${id}/${name}`, { cookie, json });
      if (answer.status === 200) {
        const last = listOf(get(answer.body, 'events')).at(-1);
        same(`${name}: status`, get(answer.body, 'status'), status);
        same(`${name}: last event`, get(last, 'type'), type);
      }
      return answer;
    },
  });
  return {
    'POST /api/session': {
      status: 200,
      shape: user,
      send: (_cookie, role) =>
        signInWith(...credentialsOf(role === 'nobody' ? 'niels' : personOf[role])),
    },
    'GET /api/session': get200('/api/session', user),
    'DELETE /api/session': {
      status: 204,
      shape: nothing,
      send: async (cookie, role) =>
        call('DELETE /api/session', {
          cookie: cookie && role !== 'nobody' ? await signIn(personOf[role]) : undefined,
        }),
    },
    'GET /api/team': get200('/api/team', list(member)),
    'GET /api/desks': get200('/api/desks', (value, where) =>
      same(
        where,
        value,
        listOf(get(seed, 'desks')).toSorted((a, b) =>
          String(get(a, 'name')).localeCompare(String(get(b, 'name')), 'en'),
        ),
      ),
    ),
    'GET /api/clients': get200('/api/clients', list(client)),
    'POST /api/clients/import': {
      status: 200,
      shape: object({ created: count, updated: count }),
      send: (cookie) =>
        call('POST /api/clients/import', {
          cookie,
          csv: importFile('client-01,Alder Quay Group,DE,2028-12-31,team-north'),
        }),
    },
    'POST /api/eligibility': {
      status: 200,
      shape: eligibility,
      send: (cookie) => call('POST /api/eligibility', { cookie, json: trade }),
    },
    'POST /api/cases': {
      status: 201,
      shape: wholeCase,
      send: (cookie) => call('POST /api/cases', { cookie, json: newCase() }),
    },
    'GET /api/cases': get200('/api/cases?status=&deskId=&q=&mine=&page=&pageSize=', casePage),
    'GET /api/cases/export': get200('/api/cases/export?status=&deskId=&q=&mine=', csvOfCases),
    'GET /api/cases/{id}': {
      status: 200,
      shape: wholeCase,
      send: async (cookie) => call(`GET /api/cases/${await createCase(nadia)}`, { cookie }),
    },
    'POST /api/cases/{id}/approve': action('approve', 'APPROVED', {}),
    'POST /api/cases/{id}/reject': action('reject', 'REJECTED', {}, { reason: 'Too large.' }),
    'POST /api/cases/{id}/settle': action('settle', 'SETTLED', SMALL, { reference: 'S-1' }),
    'POST /api/cases/{id}/cancel': action('cancel', 'CANCELLED', {}),
    'POST /api/cases/{id}/handover': action(
      'handover',
      'PENDING',
      {},
      handoverExample,
      'HANDED_OVER',
    ),
  };
}

type Cookies = Readonly<Record<Role, string | undefined>>;

/** Every route as everybody: the right answer, or the refusal of someone who may not use it. */
async function checkRoutes(cookies: Cookies): Promise<void> {
  const checks = routeChecks(cookies.trader ?? '', cookies.approver ?? '');
  same('the routes', Object.keys(checks).toSorted(), [...usersOf.keys()].toSorted());
  for (const [route, { status, shape, send }] of Object.entries(checks)) {
    const users = usersOf.get(route) ?? '';
    for (const role of ROLES) {
      const answer = { ...(await send(cookies[role], role)), where: route };
      const note = ` as ${role}`;
      if (users === 'anyone') expectAnswer(answer, status, shape, note);
      else if (role === 'nobody') expectError(answer, 'NOT_SIGNED_IN', note);
      else if (users === 'signed in' || users.includes(role))
        expectAnswer(answer, status, shape, note);
      else expectError(answer, 'FORBIDDEN', note);
    }
    console.log(`route  ${route} (${users})`);
  }
}

/** Runs first: the example of the specification is the first case of a new database. */
async function checkExamples(cookie: string): Promise<void> {
  const { body: found } = await call('POST /api/eligibility', { cookie, json: trade });
  const ids = (key: string) => listOf(get(found, key)).map((desk) => get(desk, 'deskId'));
  same('the best desk of the example', listOf(get(found, 'eligible'))[0], eligibleExample);
  same('the desks that can', ids('eligible'), ['desk-quarry', 'desk-tidewater']);
  const larkspur = listOf(get(found, 'ineligible')).find(
    (desk) => get(desk, 'deskId') === 'desk-larkspur',
  );
  same('the desk that cannot', larkspur, ineligibleExample);
  const body = newCase();
  const first = await call('POST /api/cases', { cookie, json: body });
  same('the example of a case', expectAnswer(first, 201, wholeCase), caseExample);
  const repeated = await call('POST /api/cases', { cookie, json: body });
  same('a repeated request', expectAnswer(repeated, 200, wholeCase), caseExample);
  same('the example of a user', (await call('GET /api/session', { cookie })).body, userExample);
  const clients = await call('GET /api/clients', { cookie });
  same('the example of a client', listOf(clients.body)[0], clientExample);
  const team = await call('GET /api/team', { cookie });
  same('the example of a person of the team', listOf(team.body)[0], memberExample);
  same(
    'the team by name',
    listOf(team.body).map((each) => get(each, 'name')),
    ['Nadia Berg', 'Niels Aro', 'Noah Vance', 'Nora Lind'],
  );
}

/** Two approvals by two people; the first one alone changes only the history. */
async function checkApprovals(trader: string, first: string, second: string): Promise<void> {
  const id = await createCase(trader, LARGE);
  const approve = (cookie: string) => call(`POST /api/cases/${id}/approve`, { cookie });
  const expectApproved = (answer: Answer, status: string, names: readonly string[]) => {
    const body = expectAnswer(answer, 200, wholeCase);
    same('approve: status', get(body, 'status'), status);
    same('approve: last event', get(listOf(get(body, 'events')).at(-1), 'type'), 'APPROVED');
    const by = listOf(get(body, 'approvals')).map((approval) => get(get(approval, 'by'), 'name'));
    same('approve: approvals', by, names);
  };
  expectApproved(await approve(first), 'PENDING', ['Nadia Berg']);
  expectError(await approve(first), 'ALREADY_APPROVED');
  expectApproved(await approve(second), 'APPROVED', ['Nadia Berg', 'Noah Vance']);
  expectError(await approve(first), 'INVALID_STATE', ' (approved by both)');

  await checkInList(id, trader);
}

/** The list shows the case as its own route does. */
async function checkInList(id: string, cookie: string): Promise<void> {
  const { body } = await call(`GET /api/cases/${id}`, { cookie });
  const list = await call(`GET /api/cases?q=${id}`, { cookie });
  const [item] = listOf(get(list.body, 'items'));
  for (const key of Object.keys(caseFields))
    same(`the case in the list: ${key}`, get(item, key), get(body, key));
}

/** Parts by two people up to exactly the amount, the filter for what is between, and the file. */
async function checkSettlements(trader: string, approver: string): Promise<void> {
  const id = await createCase(trader, SMALL);
  const act = (cookie: string, action: string, json: object) =>
    call(`POST /api/cases/${id}/${action}`, { cookie, json });
  const expectSettled = (answer: Answer, status: string, sum: string, parts: string[]) => {
    const body = expectAnswer(answer, 200, wholeCase);
    same('settle: status', get(body, 'status'), status);
    same('settle: last event', get(listOf(get(body, 'events')).at(-1), 'type'), 'SETTLED');
    same('settle: settledAmount', get(body, 'settledAmount'), sum);
    const amounts = listOf(get(body, 'settlements')).map((part) => get(part, 'amount'));
    same('settle: settlements', amounts, parts);
  };
  const inFile = async (query: string) => {
    const file = await call(`GET /api/cases/export?${query}`, { cookie: trader });
    const lines = String(file.body).trimEnd().split('\n').slice(1);
    return lines.map((line) => line.split(',')).map((fields) => [fields[0], fields.at(-1)]);
  };
  for (const amount of ['0', '1.001', 5])
    expectError(await act(trader, 'settle', { amount, reference: 'S-3' }), 'VALIDATION_ERROR');
  expectError(
    await act(trader, 'settle', { amount: '100000.01', reference: 'S-3' }),
    'SETTLEMENT_TOO_LARGE',
  );
  const first = await act(trader, 'settle', { amount: '40000.5', reference: 'S-3' });
  expectSettled(first, 'PARTIALLY_SETTLED', '40000.50', ['40000.50']);
  await checkInList(id, trader);
  const partly = await call('GET /api/cases?status=PARTIALLY_SETTLED', { cookie: trader });
  const found = listOf(get(expectAnswer(partly, 200, casePage), 'items'));
  same(
    'the partially settled cases',
    found.map((each) => get(each, 'id')),
    [id],
  );
  same('their file', await inFile('status=PARTIALLY_SETTLED'), [[id, '40000.50']]);
  expectError(await act(trader, 'cancel', {}), 'INVALID_STATE', ' (partially settled)');
  expectError(
    await act(approver, 'settle', { amount: '59999.51', reference: 'S-4' }),
    'SETTLEMENT_TOO_LARGE',
    ' (more than is left)',
  );
  const rest = await act(approver, 'settle', { amount: null, reference: 'S-4' });
  expectSettled(rest, 'SETTLED', '100000.00', ['40000.50', '59999.50']);
  const late = await act(trader, 'settle', { amount: '999999', reference: 'S-5' });
  expectError(late, 'INVALID_STATE', ' (409 before 422)');
  await checkInList(id, trader);
}

/** From Nora over Niels to Nadia: who may do what before and after, and whose case it is in the list. */
async function checkHandover(nora: string, nadia: string, noah: string): Promise<void> {
  const niels = await signIn('niels');
  const id = await createCase(nora, LARGE);
  const act = (cookie: string, action: string, json?: unknown) =>
    call(`POST /api/cases/${id}/${action}`, { cookie, json });
  const handOver = (cookie: string, name: string, note?: unknown) =>
    act(cookie, 'handover', { userId: `user-${name}`, note });
  const expectOwners = (answer: Answer, ...names: string[]) => {
    const body = expectAnswer(answer, 200, wholeCase);
    const owners = [...listOf(get(body, 'previousOwners')), get(body, 'owner')];
    same(
      'handover: the owners',
      owners.map((each) => get(each, 'name')),
      names,
    );
    same('handover: status', get(body, 'status'), 'PENDING');
    return listOf(get(body, 'events')).at(-1);
  };
  const ownedBy = async (cookie: string) => {
    const { body } = await call(`GET /api/cases?mine=true&q=${id}`, { cookie });
    const file = await call(`GET /api/cases/export?mine=true&q=${id}`, { cookie });
    const isInFile = String(file.body).includes(`${id},`);
    same('mine=true: the file as the list', isInFile, get(body, 'total') === 1);
    return get(body, 'total');
  };

  for (const note of ['', ' ', 5, 'x'.repeat(501)])
    expectError(await handOver(nora, 'niels', note), 'VALIDATION_ERROR');
  expectError(await act(nora, 'handover', {}), 'VALIDATION_ERROR', ' (without userId)');
  for (const name of ['sami', 'adam', 'nobody'])
    expectError(await handOver(nora, name), 'NOT_FOUND', ` (to ${name})`);
  expectError(await handOver(niels, 'niels'), 'FORBIDDEN', ' (not the owner)');
  expectError(await handOver(nora, 'nora'), 'ALREADY_OWNER');
  expectAnswer(await act(noah, 'approve'), 200, wholeCase);
  expectError(await handOver(nora, 'noah'), 'HAS_APPROVED');

  same('mine=true for the owner', await ownedBy(nora), 1);
  const given = await act(nora, 'handover', handoverExample);
  const last = expectOwners(given, 'Nora Lind', 'Niels Aro');
  same('handover: last event', get(last, 'type'), 'HANDED_OVER');
  same('handover: note', get(last, 'note'), get(handoverExample, 'note'));
  await checkInList(id, nora);
  same('mine=true for the former owner', await ownedBy(nora), 0);
  same('mine=true for the new owner', await ownedBy(niels), 1);
  expectError(await handOver(nora, 'nora'), 'FORBIDDEN', ' (the former owner)');
  expectError(await act(nora, 'cancel', {}), 'FORBIDDEN', ' (the former owner)');

  const taken = await handOver(nadia, 'nadia', null);
  same(
    'handover: no note',
    get(expectOwners(taken, 'Nora Lind', 'Niels Aro', 'Nadia Berg'), 'note'),
    null,
  );
  expectError(await act(nadia, 'approve'), 'OWN_CASE', ' (the owner)');
  const back = await handOver(nadia, 'niels');
  expectOwners(back, 'Nora Lind', 'Niels Aro', 'Nadia Berg', 'Niels Aro');
  expectError(await act(nadia, 'approve'), 'OWN_CASE', ' (a former owner)');
  expectError(await act(nadia, 'reject', { reason: 'No.' }), 'OWN_CASE', ' (a former owner)');
  expectAnswer(await act(niels, 'cancel', {}), 200, wholeCase);
  expectError(await handOver(niels, 'niels'), 'INVALID_STATE', ' (a final case)');
  await checkInList(id, niels);
}

/** Paging, searching and the header of the export. */
async function checkList(cookie: string): Promise<void> {
  const total = get((await call('GET /api/cases', { cookie })).body, 'total');
  const pageOf = async (query: string) => {
    const { body } = await call(`GET /api/cases?${query}`, { cookie });
    const [items, ...rest] = ['items', 'total', 'page', 'pageSize'].map((key) => get(body, key));
    return [listOf(items).length, ...rest];
  };
  same('the first page', (await pageOf('')).slice(1), [total, 1, 20]);
  same('a page of one', await pageOf('page=2&pageSize=1'), [1, total, 2, 1]);
  same('a page after the last one', await pageOf('page=999'), [0, total, 999, 20]);
  same('a wildcard', await pageOf('q=%25'), [0, 0, 1, 20]);
  same('mine=false', (await pageOf('mine=false'))[1], total);
  same('an unknown field', (await pageOf('colour=red'))[1], total);
  same('a search in upper case', (await pageOf('q=COPPER'))[1], total);
  for (const query of ['page=0', 'pageSize=0', 'pageSize=101', 'status=OPEN', 'mine=yes'])
    expectError(await call(`GET /api/cases?${query}`, { cookie }), 'VALIDATION_ERROR');
  const file = await call('GET /api/cases/export', { cookie });
  if (!file.headers.get('Content-Type')?.startsWith('text/csv'))
    report('GET /api/cases/export', 'is not text/csv');
}

/** The codes that the roles alone do not provoke, and which check answers when several fail. */
async function checkErrors(trader: string, approver: string, administrator: string): Promise<void> {
  const [email, password] = credentialsOf('noah');
  expectError(await signInWith(email, 'wrong'), 'WRONG_CREDENTIALS');
  for (let attempt = 1; attempt < 5; attempt += 1) await signInWith(email, 'wrong');
  expectError(await signInWith(email.toUpperCase(), password), 'TOO_MANY_ATTEMPTS');

  const late = '2027-03-10T16:30:00Z'; // after the cutoff of the desk, before the session ends
  const create = (json: unknown, cookie?: string, asOf = NOW) =>
    call('POST /api/cases', { cookie, json, asOf });
  expectError(await call('GET /api/session', { asOf: 'nonsense' }), 'VALIDATION_ERROR');
  expectError(await create({}), 'NOT_SIGNED_IN', ' (401 before 400)');
  expectError(await create({}, administrator), 'FORBIDDEN', ' (403 before 400)');
  const foreign = { clientId: 'client-05' };
  expectError(
    await create(newCase({ ...foreign, amount: '0' }), trader),
    'VALIDATION_ERROR',
    ' (400 before 404)',
  );
  expectError(await create(newCase(foreign), trader), 'NOT_FOUND', ' (another team)');
  const act = (id: string, action: string, json?: unknown) =>
    call(`POST /api/cases/${id}/${action}`, { cookie: approver, json });
  expectError(await act('case-9999', 'settle', { reference: ' ' }), 'VALIDATION_ERROR');
  expectError(await act('case-9999', 'approve'), 'NOT_FOUND');

  const own = await createCase(approver);
  expectAnswer(await act(own, 'cancel'), 200, wholeCase);
  expectError(await act(own, 'approve'), 'OWN_CASE', ' (403 before 409)');
  const settled = await createCase(trader, { ...SMALL, clientId: 'client-02' });
  expectAnswer(await act(settled, 'settle', { reference: 'S-2' }), 200, wholeCase);
  const cancelled = await call(`POST /api/cases/${settled}/approve`, {
    cookie: approver,
    asOf: late,
  });
  expectError(cancelled, 'INVALID_STATE', ' (409 before 422)');
  const colleagues = await createCase(approver);
  const asTrader = await call(`POST /api/cases/${colleagues}/cancel`, { cookie: trader });
  expectError(asTrader, 'FORBIDDEN', ' (a case that the trader does not own)');

  const refused = expectError(await create(newCase(), trader, late), 'DESK_INELIGIBLE');
  same('details.reasons', get(get(refused, 'details'), 'reasons'), ['PAST_CUTOFF']);
  await checkExpiredConsent();
  const wrongFile = importFile('client-01,Alder Quay Group,DE,2028-02-30,team-north');
  const wrong = await call('POST /api/clients/import', { cookie: administrator, csv: wrongFile });
  const [error] = listOf(get(get(expectError(wrong, 'IMPORT_INVALID'), 'details'), 'errors'));
  same('the line of a wrong client', get(error, 'line'), 2);
}

/** In South, two clients have no valid consent. */
async function checkExpiredConsent(): Promise<void> {
  const cookie = await signIn('sami');
  const json = newCase({ clientId: 'client-06' });
  for (const route of ['POST /api/eligibility', 'POST /api/cases'])
    expectError(await call(route, { cookie, json }), 'CONSENT_EXPIRED');
}

function printCodes(): void {
  for (const [code = '', status] of statusOf) {
    if (provoked.has(code)) console.log(`code   ${status} ${code}`);
    else report(code, 'was not provoked');
  }
}

// --- The server ---

async function freePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  if (address === null || typeof address === 'string') throw new Error('no free port');
  return address.port;
}

async function waitFor(server: ChildProcess): Promise<void> {
  const deadline = Date.now() + START_LIMIT_MS;
  while (server.exitCode === null && Date.now() < deadline) {
    const isUp = await fetch(`${origin}/api/session`).then(
      () => true,
      () => false,
    );
    if (isUp) return;
    await pause(100);
  }
  throw new Error('the server did not start');
}

async function checkAll(): Promise<void> {
  const cookies: Cookies = {
    trader: await signIn('nora'),
    approver: await signIn('nadia'),
    administrator: await signIn('adam'),
    nobody: undefined,
  };
  const { trader = '', approver = '', administrator = '' } = cookies;
  await checkExamples(trader);
  await checkRoutes(cookies);
  const second = await signIn('noah');
  await checkApprovals(trader, approver, second);
  await checkSettlements(trader, approver);
  await checkHandover(trader, approver, second);
  await checkList(trader);
  await checkErrors(trader, approver, administrator);
  printCodes();
}

function psql(url: string, statement: string): void {
  execFileSync('psql', [url, '--quiet', '--command', statement], { stdio: 'inherit' });
}

const serverUrl = process.env['DATABASE_URL'];
if (!serverUrl) throw new Error('DATABASE_URL is missing');
const database = `otc_contract_${process.pid}_${Date.now()}`;
const databaseUrl = new URL(serverUrl);
databaseUrl.pathname = `/${database}`;

/** Runs a script of the project; its output matters only when it fails. */
function run(script: string, env: NodeJS.ProcessEnv): void {
  const { status, stdout, stderr } = spawnSync('pnpm', [script], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  if (status !== 0) throw new Error(`pnpm ${script} failed\n${stdout}\n${stderr}`);
}

let server: ChildProcess | undefined;

for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
] as const) {
  process.once(signal, () => {
    server?.kill('SIGTERM');
    psql(serverUrl, `DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    process.exit(code);
  });
}
psql(serverUrl, `CREATE DATABASE ${database}`);
try {
  const port = await freePort();
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl.href,
    TEST_CLOCK: '1',
    PORT: String(port),
  };
  run('build', env);
  run('db:reset', env);
  origin = `http://localhost:${port}`;
  server = spawn(process.execPath, ['apps/api/dist/main.js'], {
    cwd: root,
    env,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await waitFor(server);
  await checkAll();
} finally {
  if (server && server.exitCode === null) {
    const closed = once(server, 'close');
    server.kill('SIGTERM');
    await closed;
  }
  psql(serverUrl, `DROP DATABASE ${database} WITH (FORCE)`);
}

if (problems.length > 0) {
  console.error(`contract: ${problems.length} differences\n${problems.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('contract: ok');
}
