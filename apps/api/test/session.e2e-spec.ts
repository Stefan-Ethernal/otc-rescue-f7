import { Logger } from '@nestjs/common';
import type { User } from '@otc/contract';
import { createHash } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '../src/db/passwords.js';
import { credentialsOf, startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

const NORA: User = {
  id: 'user-nora',
  name: 'Nora Lind',
  email: 'nora.lind@otc.example',
  role: 'TRADER',
  teamId: 'team-north',
};
const TOKEN_COOKIE = /^otc_session=([\w-]{43});/;

function later(time: string, ms: number): string {
  return new Date(Date.parse(time) + ms).toISOString();
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function setCookieOf(response: Response): string {
  const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
  expect(cookies).toHaveLength(1);
  return cookies![0]!;
}

/** What a browser sends back. */
function cookieOf(response: Response): string {
  return setCookieOf(response).split(';')[0]!;
}

/** Everything of an answer that the caller can tell apart. */
function visible({ status, body, headers }: Response) {
  return { status, body: body as unknown, headers: { ...headers, date: undefined } };
}

describe('session (e2e)', () => {
  let app: TestApp;
  const others: TestApp[] = [];

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(() => app.reset());
  afterEach(async () => {
    for (const other of others.splice(0)) await other.close();
  });
  afterAll(() => app?.close());

  async function start(options: Parameters<typeof startTestApp>[0]): Promise<TestApp> {
    const other = await startTestApp(options);
    others.push(other);
    return other;
  }

  function signIn(email: string, password: string, asOf = TEST_TIME, on = app) {
    return on.http().post('/api/session').set('X-As-Of', asOf).send({ email, password });
  }

  function readSession(cookie: string, asOf = TEST_TIME, on = app) {
    return on.http().get('/api/session').set('X-As-Of', asOf).set('Cookie', cookie);
  }

  async function statusesOf(count: number, send: () => ReturnType<typeof signIn>) {
    const statuses: number[] = [];
    for (let i = 0; i < count; i += 1) statuses.push((await send()).status);
    return statuses;
  }

  it('signing in answers the user and sets the cookie', async () => {
    const response = await signIn('NORA.Lind@OTC.example', 'nora-demo');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(NORA);
    const attributes = setCookieOf(response).split('; ').slice(1);
    expect(attributes.filter((text) => !text.startsWith('Expires=')).toSorted()).toEqual([
      'HttpOnly',
      'Max-Age=28800',
      'Path=/',
      'SameSite=Lax',
    ]);

    const session = await readSession(cookieOf(response));
    expect(session.status).toBe(200);
    expect(session.body).toEqual(NORA);

    const token = TOKEN_COOKIE.exec(setCookieOf(response))![1]!;
    expect(await app.db.orm.public.Session.all()).toEqual([
      {
        tokenHash: createHash('sha256').update(token).digest('hex'),
        userId: 'user-nora',
        signedInAt: new Date(TEST_TIME),
      },
    ]);
  });

  it('an unknown address answers like a wrong password', async () => {
    let verifications = 0;
    const counting = await start({
      verifyPassword: (hash, password) => {
        verifications += 1;
        return verifyPassword(hash, password);
      },
    });

    async function guess(email: string) {
      const before = verifications;
      const response = await signIn(email, 'wrong', TEST_TIME, counting);
      return { ...visible(response), verifications: verifications - before };
    }

    for (let i = 0; i < 5; i += 1) {
      const known = await guess('nora.lind@otc.example');
      expect(known).toMatchObject({
        status: 401,
        body: { code: 'WRONG_CREDENTIALS' },
        verifications: 1,
      });
      expect(await guess('nobody.here@otc.example')).toEqual(known);
    }
    const locked = await guess('nora.lind@otc.example');
    expect(locked).toMatchObject({
      status: 429,
      body: { code: 'TOO_MANY_ATTEMPTS' },
      verifications: 1,
    });
    expect(await guess('nobody.here@otc.example')).toEqual(locked);
  });

  it('five wrong passwords lock the address', async () => {
    expect(await statusesOf(5, () => signIn(NORA.email, 'wrong'))).toEqual(Array(5).fill(401));

    const refused = await signIn(NORA.email, 'nora-demo');
    expect(refused.status).toBe(429);
    expect(refused.body).toMatchObject({ code: 'TOO_MANY_ATTEMPTS' });
    expect(refused.headers['set-cookie']).toBeUndefined();
    const almost = later(TEST_TIME, 15 * MINUTE - 1);
    expect((await signIn(NORA.email, 'nora-demo', almost)).status).toBe(429);
    expect((await signIn('niels.aro@otc.example', 'niels-demo')).status).toBe(200);

    const over = later(TEST_TIME, 15 * MINUTE);
    expect((await signIn(NORA.email, 'nora-demo', over)).status).toBe(200);
  });

  it('parallel guesses do not pass the limit', async () => {
    const realClock = await start({ testClock: false });
    for (const on of [app, realClock]) {
      const answers = await Promise.all(
        Array.from({ length: 20 }, () => signIn(NORA.email, 'wrong', TEST_TIME, on)),
      );
      const answered = (wanted: number) => answers.filter(({ status }) => status === wanted);
      expect([answered(401).length, answered(429).length]).toEqual([5, 15]);
    }
  });

  it('a session ends eight hours after signing in', async () => {
    const cookie = cookieOf(await signIn(NORA.email, 'nora-demo'));
    const statusAt = async (ms: number) => (await readSession(cookie, later(TEST_TIME, ms))).status;

    expect(await statusAt(8 * HOUR - 1)).toBe(200);
    expect(await statusAt(8 * HOUR)).toBe(401);
    expect(await statusAt(HOUR)).toBe(200);
    expect(await statusAt(-HOUR)).toBe(200);
  });

  it('a signed-out session is of no use', async () => {
    const cookie = cookieOf(await signIn(NORA.email, 'nora-demo'));
    const other = cookieOf(await signIn(NORA.email, 'nora-demo'));

    const signOut = () =>
      app.http().delete('/api/session').set('X-As-Of', TEST_TIME).set('Cookie', cookie);
    const signedOut = await signOut();
    expect(signedOut.status).toBe(204);
    expect(signedOut.text).toBe('');

    for (const ms of [-HOUR, 0, HOUR]) {
      const response = await readSession(cookie, later(TEST_TIME, ms));
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'NOT_SIGNED_IN' });
    }
    expect((await signOut()).status).toBe(401);
    expect((await readSession(other)).status).toBe(200);
  });

  it('an incomplete sign-in is not an attempt', async () => {
    const { email, password } = credentialsOf('user-nora');
    const bodies = [
      {},
      { email },
      { password },
      { email, password: 5 },
      { email: 5, password },
      { email, password: '' },
      { email: '', password },
      { email: null, password },
      { email: 'a\u0000', password },
      { email, password: 'a\u0000' },
    ];
    for (const body of bodies) {
      const response = await app.http().post('/api/session').send(body);
      expect(response.status, `${JSON.stringify(body)}`).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    }
    expect(await app.db.orm.public.SignInAttempt.all()).toEqual([]);
  });

  it('signing in tidies up without changing a rule', async () => {
    const realClock = await start({ testClock: false });
    const lastYear = later(new Date().toISOString(), -365 * 24 * HOUR);

    async function leaveTraces({ db }: TestApp) {
      const { SignInAttempt, Session } = db.orm.public;
      const at = new Date(lastYear);
      await SignInAttempt.createAll(
        [NORA.email, NORA.email, 'niels.aro@otc.example'].map((address) => ({
          address,
          at,
          succeeded: false,
        })),
      );
      await Session.createAll([
        { tokenHash: 'nora, expired', userId: 'user-nora', signedInAt: at },
        { tokenHash: 'nora, valid', userId: 'user-nora', signedInAt: new Date() },
        { tokenHash: 'niels, expired', userId: 'user-niels', signedInAt: at },
      ]);
    }
    async function traces({ db }: TestApp) {
      const attempts = await db.orm.public.SignInAttempt.orderBy((row) => row.seq.asc()).all();
      const sessions = await db.orm.public.Session.all();
      return {
        attempts: attempts.map(({ address, succeeded }) => [address, succeeded]),
        sessions: sessions
          .map(({ tokenHash }) => tokenHash)
          .filter((hash) => hash.includes(','))
          .toSorted(),
        total: sessions.length,
      };
    }

    await leaveTraces(realClock);
    expect((await signIn(NORA.email, 'nora-demo', TEST_TIME, realClock)).status).toBe(200);
    expect(await traces(realClock)).toEqual({
      attempts: [
        ['niels.aro@otc.example', false],
        [NORA.email, true],
      ],
      sessions: ['niels, expired', 'nora, valid'],
      total: 3,
    });

    await leaveTraces(app);
    expect((await signIn(NORA.email, 'nora-demo')).status).toBe(200);
    expect(await traces(app)).toEqual({
      attempts: [
        [NORA.email, false],
        [NORA.email, false],
        ['niels.aro@otc.example', false],
        [NORA.email, true],
      ],
      sessions: ['niels, expired', 'nora, expired', 'nora, valid'],
      total: 4,
    });

    const failure = { address: 'sami.okoye@otc.example', at: new Date(lastYear), succeeded: false };
    await realClock.db.orm.public.SignInAttempt.createAll(Array(4).fill(failure));
    const sami = (password: string) =>
      signIn('sami.okoye@otc.example', password, TEST_TIME, realClock);
    expect((await sami('wrong')).status).toBe(401);
    expect((await sami('sami-demo')).status).toBe(429);
  });

  it('an overlong sign-in is refused before hashing', async () => {
    let verifications = 0;
    const counting = await start({
      verifyPassword: (hash, password) => {
        verifications += 1;
        return verifyPassword(hash, password);
      },
    });
    const longest = { email: `${'a'.repeat(242)}@otc.example`, password: '😀'.repeat(200) };
    expect(longest.email).toHaveLength(254);

    for (const [email, password] of [
      [`a${longest.email}`, 'wrong'],
      [NORA.email, `${longest.password}a`],
    ] as const) {
      const response = await signIn(email, password, TEST_TIME, counting);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    }
    expect(verifications).toBe(0);
    expect(await counting.db.orm.public.SignInAttempt.all()).toEqual([]);

    expect((await signIn(longest.email, 'wrong', TEST_TIME, counting)).status).toBe(401);
    expect((await signIn(NORA.email, longest.password, TEST_TIME, counting)).status).toBe(401);
    expect(verifications).toBe(2);
  });

  it('the lock counts one address in every spelling and by time', async () => {
    const spellings = ['nora.lind', 'NORA.LIND', 'Nora.Lind', 'nora.LIND', 'NORA.lind'].map(
      (name) => `${name}@otc.example`,
    );
    for (const email of spellings) expect((await signIn(email, 'wrong')).status).toBe(401);
    for (const email of spellings) expect((await signIn(email, 'nora-demo')).status).toBe(429);
    const anHourBefore = later(TEST_TIME, -HOUR);
    expect((await signIn(NORA.email, 'nora-demo', anHourBefore)).status).toBe(200);

    const niels = (password: string) => signIn('niels.aro@otc.example', password);
    expect(await statusesOf(4, () => niels('wrong'))).toEqual(Array(4).fill(401));
    expect((await niels('niels-demo')).status).toBe(200);
    expect(await statusesOf(4, () => niels('wrong'))).toEqual(Array(4).fill(401));
    expect((await niels('niels-demo')).status).toBe(200);
  });

  it('a strange cookie is only a missing session', async () => {
    const valid = cookieOf(await signIn(NORA.email, 'nora-demo'));
    const early = later(TEST_TIME, -9 * HOUR);
    const expired = cookieOf(await signIn(NORA.email, 'nora-demo', early));

    const strange = [
      'otc_session',
      'otc_session=',
      'otc_session=garbage',
      'otc_session=%E0%A4%A',
      'otc_session=%00',
      `otc_session=${'a'.repeat(43)}`,
      `x${valid}`,
      ';;=;',
      expired,
    ];
    for (const cookie of strange) {
      for (const header of [cookie, `theme=%E0; ${cookie}; lang=en`]) {
        const response = await readSession(header);
        expect(response.status, `${header}`).toBe(401);
        expect(response.body).toMatchObject({ code: 'NOT_SIGNED_IN' });
      }
      const again = await signIn(NORA.email, 'nora-demo').set('Cookie', cookie);
      expect(again.status).toBe(200);
      expect(cookieOf(again)).not.toBe(cookie);
    }
    expect((await readSession(`theme=%E0; ${valid}; lang=en`)).status).toBe(200);
  });

  it('a session works at the edges of the calendar', async () => {
    for (const [signedIn, read] of [
      ['0001-01-01T00:00:00Z', '0001-01-01T07:59:59.999Z'],
      ['9999-12-31T16:00:00Z', '9999-12-31T23:59:59.999Z'],
      ['9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
    ] as const) {
      const response = await signIn(NORA.email, 'nora-demo', signedIn);
      expect(response.status, `${signedIn}`).toBe(200);
      expect((await readSession(cookieOf(response), read)).status, `${read}`).toBe(200);
    }
    const first = await signIn(NORA.email, 'nora-demo', '0001-01-01T00:00:00Z');
    expect((await readSession(cookieOf(first), '0001-01-01T08:00:00Z')).status).toBe(401);
    expect((await readSession(cookieOf(first), '9999-12-31T00:00:00Z')).status).toBe(401);
  });

  it('the cookie is secure when asked and removed on signing out', async () => {
    const secure = await start({ cookieSecure: true });
    for (const [on, isSecure] of [
      [secure, true],
      [app, false],
    ] as const) {
      const signedIn = await signIn(NORA.email, 'nora-demo', TEST_TIME, on);
      const signedOut = await on
        .http()
        .delete('/api/session')
        .set('X-As-Of', TEST_TIME)
        .set('Cookie', cookieOf(signedIn));

      const flags = ['HttpOnly', 'Path=/', 'SameSite=Lax', ...(isSecure ? ['Secure'] : [])];
      const flagsOf = (response: Response) =>
        setCookieOf(response)
          .split('; ')
          .slice(1)
          .filter((text) => !/^(Expires|Max-Age)=/.test(text))
          .toSorted();
      expect(flagsOf(signedIn)).toEqual(flags);
      expect(flagsOf(signedOut)).toEqual(flags);
      const removal = setCookieOf(signedOut);
      expect(removal).toMatch(/^otc_session=;/);
      expect(removal).not.toContain('Max-Age');
      expect(Date.parse(/Expires=([^;]+)/.exec(removal)![1]!)).toBeLessThan(Date.now());
    }
  });

  it('a page of another origin cannot act for somebody', async () => {
    const cookie = cookieOf(await signIn(NORA.email, 'nora-demo'));
    const signOut = (headers: Record<string, string>) =>
      app
        .http()
        .delete('/api/session')
        .set({ 'X-As-Of': TEST_TIME, Cookie: cookie, Host: 'localhost:3000', ...headers });

    const foreign = [
      { Origin: 'http://localhost:8080' },
      { Origin: 'https://evil.example' },
      { Origin: 'null' },
      { 'Sec-Fetch-Site': 'same-site', Origin: 'http://localhost:8080' },
      { 'Sec-Fetch-Site': 'same-site' },
      { 'Sec-Fetch-Site': 'cross-site' },
    ];
    for (const headers of foreign) {
      const refused = await signOut(headers);
      expect(refused.status, `${JSON.stringify(headers)}`).toBe(403);
      expect(refused.body).toEqual({ code: 'FORBIDDEN', message: expect.any(String) as unknown });
      expect(refused.headers['cache-control']).toBe('no-store');
      expect((await readSession(cookie)).status).toBe(200);
    }

    for (const headers of [
      { 'Sec-Fetch-Site': 'same-origin', Origin: 'http://localhost:3000' },
      { Origin: 'http://localhost:3000' },
      {},
    ]) {
      const own = cookieOf(await signIn(NORA.email, 'nora-demo'));
      const accepted = await signOut({ ...headers, Cookie: own });
      expect(accepted.status, `${JSON.stringify(headers)}`).toBe(204);
    }
    const linked = await readSession(cookie).set('Sec-Fetch-Site', 'cross-site');
    expect(linked.status).toBe(200);
  });

  it('the log names the event and the person, never a secret', async () => {
    const methods = ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const;
    const spies = methods.map((method) => vi.spyOn(Logger.prototype, method));
    async function linesOf(act: () => PromiseLike<Response>) {
      for (const spy of spies) spy.mockClear();
      const response = await act();
      return { response, lines: spies.flatMap((spy) => spy.mock.calls.map((call) => call.join())) };
    }

    const right = await linesOf(() => signIn(NORA.email, 'nora-demo'));
    const cookie = cookieOf(right.response);
    const withCookie = { 'X-As-Of': TEST_TIME, Cookie: cookie };
    const foreign = { ...withCookie, Origin: 'https://evil.example' };
    const steps = [
      right,
      await linesOf(() => app.http().post('/api/probe/csv').set(withCookie)),
      await linesOf(() => app.http().delete('/api/session').set(foreign)),
      await linesOf(() => app.http().delete('/api/session').set(withCookie)),
      await linesOf(() => signIn(NORA.email, 'a-wrong-one')),
      await linesOf(() => signIn('nobody.here@otc.example', 'a-wrong-one')),
    ];
    await statusesOf(4, () => signIn(NORA.email, 'a-wrong-one'));
    steps.push(await linesOf(() => signIn(NORA.email, 'nora-demo')));

    expect(steps.map(({ response }) => response.status)).toEqual([
      200, 403, 403, 204, 401, 401, 429,
    ]);
    expect(steps.map(({ lines }) => lines)).toEqual([
      ['user-nora signed in'],
      ['user-nora may not POST /api/probe/csv'],
      ['Refused DELETE /api/session from a page of another origin'],
      ['user-nora signed out'],
      ['A wrong password was given for user-nora'],
      ['A wrong password was given for an unknown address'],
      ['Signing in is locked for user-nora'],
    ]);
    const secrets = [cookie.split('=')[1]!, 'nora-demo', 'a-wrong-one', 'otc.example'];
    const log = steps
      .flatMap(({ lines }) => lines)
      .join()
      .toLowerCase();
    for (const secret of secrets) expect(log).not.toContain(secret.toLowerCase());
  });

  it('signing in again replaces the session of that browser', async () => {
    const browser = cookieOf(await signIn(NORA.email, 'nora-demo'));
    const elsewhere = cookieOf(await signIn(NORA.email, 'nora-demo'));

    const failed = await signIn('niels.aro@otc.example', 'wrong').set('Cookie', browser);
    expect(failed.status).toBe(401);
    expect((await readSession(browser)).status).toBe(200);

    const niels = await signIn('niels.aro@otc.example', 'niels-demo').set('Cookie', browser);
    expect(niels.status).toBe(200);
    expect((await readSession(browser)).status).toBe(401);
    expect((await readSession(cookieOf(niels))).body).toMatchObject({ id: 'user-niels' });
    expect((await readSession(elsewhere)).status).toBe(200);
  });
});
