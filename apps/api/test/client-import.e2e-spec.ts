import { Logger } from '@nestjs/common';
import type { Client, ErrorBody, ImportLineError } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

type Agent = Awaited<ReturnType<TestApp['as']>>;

const PATH = '/api/clients/import';
const HEADER = 'id,name,jurisdiction,consentExpiresOn,teamId';
const LIMIT = 5 * 1024 * 1024;

/** One known client and two new ones. */
const THREE_CLIENTS = file(
  'client-01,Alder Quay Holding,FR,2029-01-31,team-north',
  'client-21,"Marlow, Reed & Co",DE,2029-02-28,team-north',
  'client-22,Nettle Bay,GB,2026-01-01,team-south',
);

function file(...lines: string[]): string {
  return [HEADER, ...lines, ''].join('\n');
}

function numbered(count: number, line: (index: number) => string): string[] {
  return Array.from({ length: count }, (_, index) => line(index));
}

function errorsOf(response: Response): ImportLineError[] {
  return ((response.body as ErrorBody).details as { errors: ImportLineError[] }).errors;
}

describe('client import (e2e)', () => {
  let app: TestApp;
  let admin: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    admin = await app.as('user-adam');
  });
  afterAll(() => app?.close());

  async function send(content: string, type = 'text/csv'): Promise<Response> {
    return admin.post(PATH).set('Content-Type', type).send(content);
  }

  /** The whole table, by id. */
  function storedClients() {
    return app.db.orm.public.Client.orderBy((row) => row.id.asc()).all();
  }

  async function clientSeenBy(userId: string, clientId: string): Promise<Client | undefined> {
    const response = await (await app.as(userId)).get('/api/clients');
    return (response.body as Client[]).find(({ id }) => id === clientId);
  }

  it('an import adds and updates', async () => {
    for (const type of ['text/csv', 'text/csv; charset=utf-8']) {
      await app.reset();
      admin = await app.as('user-adam');
      const response = await send(THREE_CLIENTS, type);
      expect(response.status, `${type}`).toBe(200);
      expect(response.body).toEqual({ created: 2, updated: 1 });

      expect(await clientSeenBy('user-nora', 'client-01')).toEqual({
        id: 'client-01',
        name: 'Alder Quay Holding',
        jurisdiction: 'FR',
        consentExpiresOn: '2029-01-31',
        teamId: 'team-north',
        consentValid: true,
      });
      expect(await clientSeenBy('user-nora', 'client-21')).toMatchObject({
        name: 'Marlow, Reed & Co',
      });
      expect(await clientSeenBy('user-nora', 'client-22')).toBeUndefined();
      expect(await clientSeenBy('user-sami', 'client-22')).toMatchObject({
        name: 'Nettle Bay',
        consentValid: false,
      });
    }
  });

  it('a file with semicolons is imported', async () => {
    const response = await send(
      'id;name;jurisdiction;consentExpiresOn;teamId\n' +
        'client-41;"Zürich Partner; Söhne AG";CH;2028-12-31;team-south\n',
    );
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ created: 1, updated: 0 });
    expect(await clientSeenBy('user-sami', 'client-41')).toEqual({
      id: 'client-41',
      name: 'Zürich Partner; Söhne AG',
      jurisdiction: 'CH',
      consentExpiresOn: '2028-12-31',
      teamId: 'team-south',
      consentValid: true,
    });
  });

  it('the same file again changes nothing', async () => {
    const before = await storedClients();
    expect((await send(THREE_CLIENTS)).status).toBe(200);
    const once = await storedClients();

    const again = await send(THREE_CLIENTS);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ created: 0, updated: 3 });
    expect(await storedClients()).toEqual(once);

    const named = ['client-01', 'client-21', 'client-22'];
    expect(once.filter(({ id }) => !named.includes(id))).toEqual(
      before.filter(({ id }) => !named.includes(id)),
    );
  });

  it('one wrong line and nothing is imported', async () => {
    const before = await storedClients();
    const response = await send(
      file(
        'client-01,Changed Name,DE,2029-01-31,team-north',
        'client-31,Wrong Country,Germany,2029-01-31,team-north',
        'client-32,New Client,DE,2029-01-31,team-north',
        'client-33,Wrong Day,DE,2029-02-30,team-north',
        'client-34,Too Short,DE',
        'client-35,Wrong Team,DE,2029-01-31,team-west',
        'client-32,Same Id,DE,2029-01-31,team-north',
      ),
    );

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'IMPORT_INVALID' });
    const wrong = [
      [3, 'jurisdiction "Germany"'],
      [5, 'consentExpiresOn "2029-02-30"'],
      [6, '3 values instead of 5'],
      [7, 'teamId "team-west"'],
      [8, 'already on line 4'],
    ] as const;
    expect(errorsOf(response)).toEqual(
      wrong.map(([line, part]) => ({ line, message: expect.stringContaining(part) as unknown })),
    );
    expect(await storedClients()).toEqual(before);
  });

  it('a client cannot change teams', async () => {
    const before = await storedClients();
    const response = await send(
      file(
        'client-02,Bramble & Finch,DE,2029-01-31,team-north',
        'client-01,Alder Quay Group,DE,2029-01-31,team-south',
      ),
    );

    expect(response.status).toBe(422);
    expect(errorsOf(response)).toEqual([
      { line: 3, message: expect.stringContaining('cannot change teams') as unknown },
    ]);
    expect(await storedClients()).toEqual(before);
  });

  it('only an administrator imports', async () => {
    const before = await storedClients();
    const bodies = [
      ['text/csv', THREE_CLIENTS],
      ['text/csv', 'not a client file'],
      ['application/json', '{"broken'],
    ] as const;
    for (const [type, body] of bodies) {
      for (const person of ['user-nora', 'user-nadia']) {
        const agent = await app.as(person);
        const refused = await agent.post(PATH).set('Content-Type', type).send(body);
        expect(refused.status, `${person}, ${type}`).toBe(403);
        expect(refused.body).toMatchObject({ code: 'FORBIDDEN' });
      }
      const nobody = await app
        .http()
        .post(PATH)
        .set({ 'X-As-Of': TEST_TIME, 'Content-Type': type })
        .send(body);
      expect(nobody.status, `nobody, ${type}`).toBe(401);
      expect(nobody.body).toMatchObject({ code: 'NOT_SIGNED_IN' });
    }
    expect(await storedClients()).toEqual(before);
  });

  it('hostile names are only text', async () => {
    const names = ['=HYPERLINK("x")', '<b>', "'; DROP TABLE client;--", 'Ærø & Søn', '${1} $1 \\'];
    const lines = names.map(
      (name, index) => `client-4${index},"${name.replaceAll('"', '""')}",DE,2029-01-31,team-north`,
    );
    const response = await send(file(...lines));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ created: names.length, updated: 0 });

    const clients = (await admin.get('/api/clients')).body as Client[];
    const returned = new Map(clients.map(({ id, name }) => [id, name]));
    expect(names.map((_, index) => returned.get(`client-4${index}`))).toEqual(names);
    expect(clients).toHaveLength(12 + names.length);
  });

  it('the limits of a file', async () => {
    const before = await storedClients();
    const json = await send('{}', 'application/json');
    expect([json.status, json.body]).toMatchObject([400, { code: 'VALIDATION_ERROR' }]);

    for (const empty of [await send(''), await admin.post(PATH)]) {
      expect([empty.status, empty.body]).toMatchObject([422, { code: 'IMPORT_INVALID' }]);
      expect(errorsOf(empty).map(({ line }) => line)).toEqual([1]);
    }

    const onlyHeader = await send(file());
    expect([onlyHeader.status, onlyHeader.body]).toEqual([200, { created: 0, updated: 0 }]);

    const line = (index: number) => `many-${index},Many ${index},DE,2029-01-31,team-north`;
    const tooMany = await send(file(...numbered(1_001, line)));
    expect(tooMany.status).toBe(422);
    expect(errorsOf(tooMany)).toEqual([
      { line: 1_002, message: expect.stringContaining('1,000 clients') as unknown },
    ]);

    const tooLarge = await send(file().padEnd(LIMIT + 1, '\n'));
    expect([tooLarge.status, tooLarge.body]).toMatchObject([400, { code: 'VALIDATION_ERROR' }]);
    expect(await storedClients()).toEqual(before);
  });

  it('two imports at once do not mix', async () => {
    const count = 500;
    const linesOf = (name: string, jurisdiction: string) =>
      numbered(
        count,
        (index) => `both-${index},${name} ${index},${jurisdiction},2029-01-31,team-north`,
      );
    const first = file(...linesOf('First', 'DE'));
    const second = file(...linesOf('Second', 'FR').toReversed());

    for (let round = 0; round < 3; round += 1) {
      const answers = await Promise.all([send(first), send(second)]);
      expect(answers.map(({ status }) => status)).toEqual([200, 200]);

      const stored = (await storedClients()).filter(({ id }) => id.startsWith('both-'));
      expect(stored).toHaveLength(count);
      const written = new Set(
        stored.map(({ name, jurisdiction }) => `${name.split(' ')[0]} ${jurisdiction}`),
      );
      expect(['First DE', 'Second FR']).toContain([...written].join());
    }
  });

  it('two imports at once cannot move a client', async () => {
    for (let round = 0; round < 5; round += 1) {
      const id = `new-${round}`;
      const teams = ['team-north', 'team-south'];
      const answers = await Promise.all(
        teams.map((team) => send(file(`${id},New Client,DE,2029-01-31,${team}`))),
      );
      expect(answers.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([200, 422]);

      const refused = answers.find(({ status }) => status === 422)!;
      expect(errorsOf(refused)).toEqual([
        { line: 2, message: expect.stringContaining('cannot change teams') as unknown },
      ]);
      const winner = teams[answers.findIndex(({ status }) => status === 200)];
      expect(await app.db.orm.public.Client.first({ id })).toMatchObject({ teamId: winner });
    }
  });

  it('a full file is imported quickly', async () => {
    const content = file(
      ...numbered(1_000, (index) => `full-${index},Full ${index},DE,2029-01-31,team-north`),
    );
    const start = performance.now();
    const response = await send(content);
    const elapsed = performance.now() - start;

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ created: 1_000, updated: 0 });
    expect(elapsed).toBeLessThan(5_000);
  });

  it('the message counts the wrong lines', async () => {
    const wrongLine = (index: number) => `wrong-${index},Wrong ${index},DE,soon,team-north`;
    for (const [content, count] of [
      [file(wrongLine(0)), '1 line is wrong'],
      [file(...numbered(3, wrongLine)), '3 lines are wrong'],
      ['id;name\nclient-01;Alder\n', '1 line is wrong'],
    ] as const) {
      const response = await send(content);
      const { code, message, details } = response.body as ErrorBody;
      expect([response.status, code]).toEqual([422, 'IMPORT_INVALID']);
      expect(message).toContain(count);
      expect(message).toContain('nothing was imported');
      expect(message).toMatch(/Please correct .* again\.$/);
      expect(Object.keys(details as object)).toEqual(['errors']);
    }
  });

  it('a huge wrong file gets a short answer', async () => {
    const wrongLines = Math.floor((LIMIT - HEADER.length - 2) / 2);
    const response = await send(`${HEADER}\n${'a\n'.repeat(wrongLines)}`);

    expect(response.status).toBe(422);
    expect((response.body as ErrorBody).message).toContain(wrongLines.toLocaleString('en'));
    expect((response.body as ErrorBody).message).toContain('only the first 10,000');
    const lines = errorsOf(response).map(({ line }) => line);
    expect(lines).toEqual(numbered(10_000, String).map((index) => Number(index) + 2));
    expect((await app.http().get('/api/health')).status).toBe(200);
  });

  it('an import is logged with its person and counts', async () => {
    const methods = ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const;
    const spies = methods.map((method) => vi.spyOn(Logger.prototype, method));
    const lines = () => spies.flatMap((spy) => spy.mock.calls.map((call) => call.join()));

    const refused = await send(file('client-01,Alder Quay Holding,DE,soon,team-north'));
    expect(refused.status).toBe(422);
    expect(lines()).toEqual([]);

    expect((await send(THREE_CLIENTS)).status).toBe(200);
    expect(lines()).toEqual(['user-adam imported clients: 2 created, 1 updated']);
  });
});
