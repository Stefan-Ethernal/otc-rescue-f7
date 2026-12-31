import { Logger } from '@nestjs/common';
import type { Case } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaseStore } from '../src/cases/case-store.js';
import { parseCsv } from '../src/domain/csv.js';
import { type Agent, createCase } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const PATH = '/api/cases/export';
/** Programs read these by their position. */
const HEADER_OF_STAGE_1 =
  'id,createdAt,status,client,side,asset,currency,amount,desk,feePct,feeAmount,createdBy,note';
const HEADER = `${HEADER_OF_STAGE_1},settledAmount`;
const NOTE = HEADER.split(',').indexOf('note');
const NADIA = { id: 'user-nadia', name: 'Nadia Berg' };

describe('the export of the cases (e2e)', () => {
  let app: TestApp;
  let nora: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
  });
  afterAll(() => app?.close());

  async function download(agent: Agent, query: Record<string, string> = {}): Promise<Response> {
    const response = await agent.get(PATH).query(query);
    expect(response.status, `${JSON.stringify(query)}`).toBe(200);
    return response;
  }

  /** The fields of every line below the header. */
  async function rowsOf(agent: Agent, query: Record<string, string> = {}): Promise<string[][]> {
    const [header, ...rows] = parseCsv((await download(agent, query)).text).map((record) => {
      if ('error' in record) throw new Error(`Line ${record.line}: ${record.error}`);
      return [...record.fields];
    });
    expect(header).toEqual(HEADER.split(','));
    return rows;
  }

  async function idsOf(agent: Agent, query: Record<string, string> = {}) {
    return (await rowsOf(agent, query)).map(([id]) => id);
  }

  async function createCases(count: number): Promise<string[]> {
    const newestFirst: string[] = [];
    for (let made = 0; made < count; made += 1) newestFirst.unshift((await createCase(nora)).id);
    return newestFirst;
  }

  /** Settles all that is left of a case, or a part of it, with the reference, whatever its state. */
  async function settle(
    { id }: Case,
    note: string,
    { at = new Date('2027-03-10T09:30:00Z'), part }: { at?: Date; part?: bigint } = {},
  ) {
    const store = new CaseStore();
    await app.db.transaction(async (tx) => {
      const stored = await store.lock(tx, id, null);
      if (!stored) throw new Error(`There is no ${id}`);
      const amount = part ?? stored.amount - stored.settledAmount;
      await store.append(tx, stored, {
        status: part === undefined ? 'SETTLED' : 'PARTIALLY_SETTLED',
        type: 'SETTLED',
        at,
        by: NADIA,
        note,
        amount,
        to: null,
      });
    });
  }

  /** Nadia, who may, hands the case over. */
  async function handOver(id: string, userId: string, note?: string): Promise<void> {
    const nadia = await app.as('user-nadia');
    const response = await nadia.post(`/api/cases/${id}/handover`).send({ userId, note });
    expect(response.status, `${response.text}`).toBe(200);
  }

  it('the file has the own cases', async () => {
    const own = await createCase(nora);
    const given = await createCase(nora, { deskId: 'desk-tidewater' });
    await handOver(given.id, 'user-niels');
    const received = await createCase(await app.as('user-niels'), { deskId: 'desk-tidewater' });
    await handOver(received.id, 'user-nora');

    expect(await idsOf(nora, { mine: 'true' })).toEqual([received.id, own.id]);
    expect(await idsOf(nora, { mine: 'true', deskId: 'desk-tidewater' })).toEqual([received.id]);
    for (const mine of ['', 'false']) {
      expect(await idsOf(nora, { mine }), `${mine}`).toEqual([received.id, given.id, own.id]);
    }
    expect(await idsOf(await app.as('user-adam'), { mine: 'true' })).toEqual([]);
    for (const query of ['mine=yes', 'mine=true&mine=true']) {
      const response = await nora.get(`${PATH}?${query}`);
      expect([response.status, response.body], `${query}`).toMatchObject([
        400,
        { code: 'VALIDATION_ERROR' },
      ]);
    }
  });

  it('the export has every page of the narrowed list', async () => {
    const left = await createCase(nora, { deskId: 'desk-tidewater' });
    const settled = await createCase(nora);
    await settle(settled, 'REF-1');
    const pending = await createCases(118);

    const rows = await rowsOf(nora, { deskId: 'desk-quarry', q: 'COPPER' });
    expect(rows.map(([id]) => id)).toEqual([...pending, settled.id]);
    expect(rows.map(([id]) => id)).not.toContain(left.id);
    const [header = ''] = (await download(nora)).text.split('\n');
    expect(header.split(',').slice(0, 13)).toEqual(HEADER_OF_STAGE_1.split(','));
    expect(rows.at(-1)).toEqual([
      settled.id,
      '2027-03-10T09:00:00.000Z',
      'SETTLED',
      'Copperfield Assets',
      'BUY',
      'BTC',
      'EUR',
      '600000.00',
      'Quarry Lane Markets',
      '0.40',
      '2400.00',
      'Nora Lind',
      'REF-1',
      '600000.00',
    ]);
    expect(rows[0]?.slice(NOTE)).toEqual(['', '0.00']);
  });

  it('the export finds the same cases', async () => {
    const imported = await (
      await app.as('user-adam')
    )
      .post('/api/clients/import')
      .set('Content-Type', 'text/csv')
      .send(
        [
          'id,name,jurisdiction,consentExpiresOn,teamId',
          'client-41,Café Zoë Holding,DE,2028-12-31,team-south',
          'client-42,Müller & Söhne,DE,2028-12-31,team-south',
          'client-43,Café Zoë Holding,DE,2028-12-31,team-north',
        ].join('\n'),
      );
    expect(imported.status).toBe(200);
    const sami = await app.as('user-sami');
    const cafe = await createCase(sami, { clientId: 'client-41' });
    const sons = await createCase(sami, { clientId: 'client-42' });
    await createCase(nora, { clientId: 'client-43' });

    for (const [q, { id }] of [
      ['cafe zoe', cafe],
      ['CAFE', cafe],
      ['Muller', sons],
      ['sohne', sons],
    ] as const) {
      expect(await idsOf(sami, { q }), `${q}`).toEqual([id]);
    }
    expect(await idsOf(sami, { q: '\u0301' })).toEqual([]);
  });

  it('the last event is the one that happened last', async () => {
    await settle(await createCase(await app.as('user-nora', '2027-03-10T10:00:00Z')), 'REF-0930', {
      at: new Date('2027-03-10T09:30:00Z'),
    });

    expect((await rowsOf(nora)).map((row) => row[NOTE])).toEqual(['REF-0930']);

    const partly = await createCase(nora);
    await settle(partly, 'REF-1', { part: 1n });
    await handOver(partly.id, 'user-niels', 'On holiday');
    const [row] = await rowsOf(nora, { q: partly.id });
    expect(row?.slice(NOTE - 1)).toEqual(['Nora Lind', 'On holiday', '0.01']);
    await handOver(partly.id, 'user-noah'); // without a note
    expect((await rowsOf(nora, { q: partly.id }))[0]?.[NOTE]).toBe('');
  });

  it('what people typed stays text in a spreadsheet', async () => {
    const imported = await (
      await app.as('user-adam')
    )
      .post('/api/clients/import')
      .set('Content-Type', 'text/csv')
      .send(
        'id,name,jurisdiction,consentExpiresOn,teamId\nclient-41,=1+1,DE,2028-12-31,team-north\n',
      );
    expect(imported.status).toBe(200);
    const notes = ['@SUM(A1)', '-2', '\tcmd', 'paid, "in full"\nthank you'];
    for (const note of notes) await settle(await createCase(nora, { clientId: 'client-41' }), note);
    const inParts = await createCase(nora, { clientId: 'client-41' });
    await settle(inParts, 'paid', { part: 100_000_50n });
    await settle(inParts, '=2+3', { part: 200_000_00n });
    const handed = ['=1+1', '<script>alert(1)</script>', 'back on\nMonday'];
    for (const note of handed) {
      const { id } = await createCase(nora, { clientId: 'client-41' });
      await handOver(id, 'user-niels', note);
      const { events } = (await nora.get(`/api/cases/${id}`)).body as Case;
      expect(events.at(-1)?.note).toBe(note);
    }

    const rows = (await rowsOf(nora)).toReversed();
    expect(rows.map((row) => row.slice(NOTE))).toEqual([
      ["'@SUM(A1)", '600000.00'],
      ["'-2", '600000.00'],
      ["'\tcmd", '600000.00'],
      [notes[3], '600000.00'],
      ["'=2+3", '300000.50'],
      ["'=1+1", '0.00'],
      [handed[1], '0.00'],
      [handed[2], '0.00'],
    ]);
    for (const row of rows) {
      expect(row).toHaveLength(HEADER.split(',').length);
      expect(row[3]).toBe("'=1+1");
    }
    expect((await download(nora)).text).toContain(',"paid, ""in full""\nthank you",600000.00\n');
  });

  it('every typed column stays text', async () => {
    const stored = await createCase(nora);
    await settle(stored, 'paid; =1+1');
    const { Desk, User } = app.db.orm.public;
    await Desk.where({ id: 'desk-quarry' }).updateFirst({ name: '=Quarry' });
    await User.where({ id: 'user-nora' }).updateFirst({ name: '=Nora' });

    const [row] = await rowsOf(nora);
    expect(row?.slice(8)).toEqual([
      "'=Quarry",
      '0.40',
      '2400.00',
      "'=Nora",
      "paid; '=1+1",
      '600000.00',
    ]);
  });

  it('export is not an id', async () => {
    const response = await download(nora);
    expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename=otc-cases-2027-03-10.csv',
    );
  });

  it('the file is named after the day of the request in UTC', async () => {
    const response = await (await app.as('user-nora', '2027-03-10T23:30:00-05:00')).get(PATH);
    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename=otc-cases-2027-03-11.csv',
    );
  });

  it('the export knows no pages', async () => {
    const all = await createCases(25);

    for (const query of [
      { page: '2', pageSize: '5' },
      { page: 'abc', pageSize: '0' },
    ]) {
      expect(await idsOf(nora, query), `${JSON.stringify(query)}`).toEqual(all);
    }
  });

  it('an export is logged with its person and size', async () => {
    await createCase(nora, { clientId: 'client-01' });
    await createCases(2);
    const methods = ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const;
    const spies = methods.map((method) => vi.spyOn(Logger.prototype, method));

    await download(nora, { q: 'copper' });
    const lines = spies.flatMap((spy) => spy.mock.calls.map((call) => call.join()));
    expect(lines).toEqual(['user-nora exported cases: 2']);
  });

  it('a filter that is not valid is refused', async () => {
    const response = await nora.get(PATH).query({ status: 'OPEN' });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(response.headers['content-disposition']).toBeUndefined();
  });

  it('each team exports its own cases', async () => {
    const ofNorth = await createCase(nora);
    const sami = await app.as('user-sami');
    const ofSouth = await createCase(sami, { clientId: 'client-11' });

    expect(await idsOf(nora)).toEqual([ofNorth.id]);
    expect(await idsOf(nora, { q: 'kestrel' })).toEqual([]);
    expect(await idsOf(sami)).toEqual([ofSouth.id]);
    expect(await idsOf(await app.as('user-adam'))).toEqual([ofSouth.id, ofNorth.id]);
  });
});
