import { Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SECRET_SQL } from './support/probe.controller.js';
import { startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

type Agent = Awaited<ReturnType<TestApp['as']>>;

const CSV_LIMIT = 5 * 1024 * 1024;
const JSON_LIMIT = 100 * 1024;

function expectError(response: Response, status: number, code: string, what = 'the answer'): void {
  expect(response.status, `${what}`).toBe(status);
  expect(response.body, `${what}`).toEqual({
    code,
    message: expect.stringMatching(/\w.*\.$/) as unknown,
  });
}

/** Sends the bytes in chunks, so without `Content-Length`. */
function sendChunked(agent: Agent, path: string, type: string, bytes: Buffer): Promise<Response> {
  const post = agent.post(path).set('Content-Type', type).set('Transfer-Encoding', 'chunked');
  for (let from = 0; from < bytes.length; from += 65_536) {
    post.write(bytes.subarray(from, from + 65_536) as unknown as string);
  }
  return Promise.resolve(post);
}

describe('order of checks (e2e)', () => {
  let app: TestApp;
  let trader: Agent;
  let admin: Agent;
  const cleanUps: (() => Promise<void>)[] = [];

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    trader = await app.as('user-nora');
    admin = await app.as('user-adam');
  });
  afterEach(async () => {
    for (const cleanUp of cleanUps.splice(0).toReversed()) await cleanUp();
  });
  afterAll(() => app?.close());

  async function start(options: Parameters<typeof startTestApp>[0]): Promise<TestApp> {
    const other = await startTestApp(options);
    cleanUps.push(() => other.close());
    return other;
  }

  it('a value that is not a time is refused', async () => {
    const wrong = [
      '2027-03-10T09:00:00',
      '2027-03-10',
      '2027-02-30T09:00:00Z',
      '0000-01-01T09:00:00Z',
      '9999-12-31T23:59:59-23:59',
      'now',
      '',
      [TEST_TIME, TEST_TIME],
    ];
    for (const value of wrong) {
      // superagent sends a list as several headers of one name.
      const asOf = { 'X-As-Of': value as string };
      for (const response of [
        await app.http().get('/api/health').set(asOf),
        await app.http().get('/api/session').set(asOf),
        await app.http().post('/api/session').set(asOf).send({}),
        await trader.get('/api/session').set(asOf),
      ]) {
        expect(response.status, `${JSON.stringify(value)}`).toBe(400);
        expectError(response, 400, 'VALIDATION_ERROR');
      }
    }
  });

  it('the time of a request is the one of the header, else the real one', async () => {
    const asOf = '2027-03-10T09:00+05:30';
    const set = await app.http().get('/api/probe/time').set('X-As-Of', asOf);
    expect(set.body).toEqual({ asOf: '2027-03-10T03:30:00.000Z' });

    const before = Date.now();
    const real = await app.http().get('/api/probe/time');
    const { asOf: moment } = real.body as { asOf: string };
    expect(Date.parse(moment)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(moment)).toBeLessThanOrEqual(Date.now());
  });

  it('without the test clock the header is ignored', async () => {
    const realClock = await start({ testClock: false });
    const agent = await realClock.as('user-nora', 'now');
    for (const asOf of ['now', '', '0001-01-01T00:00:00Z', '9999-12-31T23:59:59Z']) {
      expect((await agent.get('/api/session').set('X-As-Of', asOf)).status, `${asOf}`).toBe(200);
      const time = await realClock.http().get('/api/probe/time').set('X-As-Of', asOf);
      const { asOf: moment } = time.body as { asOf: string };
      expect(Math.abs(Date.parse(moment) - Date.now())).toBeLessThan(60_000);
    }
  });

  it('the test clock is announced at the start', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const announcements = () =>
      warn.mock.calls.filter((call) => call.join().includes('TEST_CLOCK'));

    await start({ testClock: false });
    expect(announcements()).toHaveLength(0);
    await start({ testClock: true });
    expect(announcements()).toHaveLength(1);
  });

  it('checks run in the order of the contract', async () => {
    const path = '/api/probe/notes?side=HOLD';
    const malformed = (agent: Agent) =>
      agent.post(path).set('Content-Type', 'application/json').send('{"note":');

    expectError(await malformed(app.http()), 401, 'NOT_SIGNED_IN');
    expectError(await malformed(admin), 403, 'FORBIDDEN');
    expectError(await malformed(trader), 400, 'VALIDATION_ERROR');
    const unknown = { note: 'unknown' };
    expectError(await trader.post(path).send(unknown), 400, 'VALIDATION_ERROR');
    expectError(await trader.post('/api/probe/notes').send(unknown), 404, 'NOT_FOUND');
    expect((await trader.post('/api/probe/notes').send({ note: 'known' })).status).toBe(201);

    expect((await app.http().get('/api/health')).status).toBe(200);
  });

  it('a body that is not valid is refused', async () => {
    const JSON_TYPE = 'application/json';
    const wrong: [what: string, type: string | undefined, content: string | undefined][] = [
      ['malformed', JSON_TYPE, '{"note":'],
      ['an array', JSON_TYPE, '[]'],
      ['null', JSON_TYPE, 'null'],
      ['a text', JSON_TYPE, '"note"'],
      ['no body', undefined, undefined],
      ['no body, with a type', JSON_TYPE, undefined],
      ['another type', 'text/plain', '{"note":"a"}'],
      ['a form', 'application/x-www-form-urlencoded', 'note=a'],
      ['too large', JSON_TYPE, JSON.stringify({ note: 'a', more: 'a'.repeat(JSON_LIMIT) })],
      ['U+0000', JSON_TYPE, String.raw`{"note":"a\u0000"}`],
      ['U+0000 deep inside', JSON_TYPE, String.raw`{"note":"a","tags":["a\u0000"]}`],
      ['a missing field', JSON_TYPE, '{}'],
    ];
    for (const [what, type, content] of wrong) {
      const post = trader.post('/api/probe/notes');
      if (type) post.set('Content-Type', type);
      expectError(await post.send(content), 400, 'VALIDATION_ERROR', what);
    }
    const missing = await trader.post('/api/probe/notes').send({});
    expect(missing.body).toMatchObject({ message: 'The field "note" is missing.' });

    const full = `{"note":"a","more":"${'a'.repeat(JSON_LIMIT - 22)}"}`;
    expect(full).toHaveLength(JSON_LIMIT);
    const largest = trader.post('/api/probe/notes').set('Content-Type', JSON_TYPE);
    expect((await largest.send(full)).status).toBe(201);

    const optional = await trader.post('/api/probe/optional');
    expect(optional.status).toBe(201);
    expect(optional.body).toEqual({ received: 'nothing' });
    const empty = await trader.post('/api/probe/optional').send({});
    expect(empty.body).toEqual({ received: {} });
    for (const content of ['null', '{"reason":null}', '{"reason":" "}', '{']) {
      const post = trader.post('/api/probe/optional').set('Content-Type', JSON_TYPE);
      expectError(await post.send(content), 400, 'VALIDATION_ERROR', content);
    }
  });

  it('unknown fields are ignored', async () => {
    const response = await trader
      .post('/api/probe/notes?side=BUY&colour=red&colour=blue&more=%00')
      .send({ note: 'a', id: 'case-1', role: 'ADMIN', more: '\u0000' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ body: { note: 'a' }, query: { side: 'BUY' } });
    expect((response.body as { body: object }).body).toEqual({ note: 'a' });
    expect((response.body as { query: object }).query).toEqual({ side: 'BUY' });

    const twice = await trader.post('/api/probe/notes?side=BUY&side=BUY').send({ note: 'a' });
    expectError(twice, 400, 'VALIDATION_ERROR');
  });

  it('errors never show the inside', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    for (const agent of [app.http(), trader]) {
      expectError(await agent.get('/api/nothing-here'), 404, 'NOT_FOUND');
      expectError(await agent.put('/api/session').send({}), 404, 'NOT_FOUND');
      expectError(await agent.get('/api/probe/%E0'), 404, 'NOT_FOUND');
    }
    expect(log).not.toHaveBeenCalled();

    const failure = await trader.get('/api/probe/failure');
    expectError(failure, 500, 'INTERNAL_ERROR');
    expect(failure.text).not.toContain('SELECT');
    expect(JSON.stringify(failure.headers)).not.toContain('SELECT');
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain(SECRET_SQL);
    expect(logged).toContain('the disk is full');
    expect(logged).toContain('/api/probe/failure');
  });

  it('a CSV body arrives byte for byte up to its limit', async () => {
    const path = '/api/probe/csv';
    const csv = (agent: Agent, bytes: Buffer, type = 'text/csv') =>
      agent.post(path).set('Content-Type', type).send(bytes);
    const patterned = (length: number) => Buffer.alloc(length, Buffer.from([0, 255, 13, 10, 65]));
    const received = (bytes: Buffer) => ({
      length: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });

    for (const bytes of [patterned(200_000), patterned(CSV_LIMIT)]) {
      const response = await csv(admin, bytes);
      expect(response.status).toBe(201);
      expect(response.body).toEqual(received(bytes));
      const chunked = await sendChunked(admin, path, 'text/csv; charset=utf-8', bytes);
      expect(chunked.body).toEqual(received(bytes));
    }

    const tooLarge = patterned(CSV_LIMIT + 1);
    expectError(await csv(admin, tooLarge), 400, 'VALIDATION_ERROR', 'too large');
    expectError(
      await sendChunked(admin, path, 'text/csv', tooLarge),
      400,
      'VALIDATION_ERROR',
      'too large, in chunks',
    );
    const small = patterned(10);
    expectError(await csv(admin, small, 'application/json'), 400, 'VALIDATION_ERROR');
    expectError(await csv(app.http(), small), 401, 'NOT_SIGNED_IN');
    expectError(await csv(trader, small), 403, 'FORBIDDEN');
  });

  it('answers of the API are never stored', async () => {
    const webRoot = await mkdtemp(join(tmpdir(), 'otc-web-'));
    cleanUps.push(() => rm(webRoot, { recursive: true }));
    await mkdir(join(webRoot, 'assets'));
    await writeFile(join(webRoot, 'index.html'), '<!doctype html><title>OTC Rescue</title>');
    await writeFile(join(webRoot, 'assets/app.js'), '');
    const withWeb = await start({ webRoot });
    const withoutWeb = await start({ webRoot: join(webRoot, 'missing') });

    for (const on of [withWeb, withoutWeb]) {
      const agent = await on.as('user-nora');
      const answers: [status: number, response: Response][] = [
        [200, await agent.get('/api/session')],
        [200, await on.http().get('/API/Health')],
        [400, await on.http().get('/api/session').set('X-As-Of', 'now')],
        [401, await on.http().get('/api/session')],
        [404, await on.http().get('/api/nothing-here')],
        [500, await agent.get('/api/probe/failure')],
        [204, await agent.delete('/api/session')],
      ];
      for (const [status, response] of answers) {
        expect(response.status).toBe(status);
        expect(response.headers['cache-control'], `${status}`).toBe('no-store');
      }
    }

    const page = await withWeb.http().get('/cases');
    expect(page.headers['cache-control']).toBe('no-cache');
    const asset = await withWeb.http().get('/assets/app.js');
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('the content type may carry a charset', async () => {
    const send = (bytes: Buffer) =>
      trader
        .post('/api/probe/notes')
        .set('Content-Type', 'Application/JSON; charset=utf-8')
        .serialize((content) => content as string) // else superagent writes the Buffer as JSON
        .send(bytes);

    const accepted = await send(Buffer.from('{"note":"Zoë"}'));
    expect(accepted.status).toBe(201);
    expect(accepted.body).toMatchObject({ body: { note: 'Zoë' } });
    const latin1 = Buffer.from('{"note":"Zoë"}', 'latin1');
    expectError(await send(latin1), 400, 'VALIDATION_ERROR');
  });
});
