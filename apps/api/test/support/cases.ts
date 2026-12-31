import type { Case, CaseStatus, CreateCaseRequest } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import type { TestApp } from './test-app.js';

export type Agent = Awaited<ReturnType<TestApp['as']>>;

/** What North asks of Quarry Lane at `TEST_TIME`; it needs an approval. Each call is a new request. */
export function caseRequest(overrides: Partial<CreateCaseRequest> = {}): CreateCaseRequest {
  return {
    clientId: 'client-03',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000',
    deskId: 'desk-quarry',
    requestId: randomUUID(),
    ...overrides,
  };
}

/** Creates a case over HTTP, `caseRequest()` with the overrides, and fails when that is refused. */
export async function createCase(
  agent: Agent,
  overrides: Partial<CreateCaseRequest> = {},
): Promise<Case> {
  const response = await agent.post('/api/cases').send(caseRequest(overrides));
  if (response.status !== 201) {
    throw new Error(`Creating a case answered ${response.status}: ${response.text}`);
  }
  return response.body as Case;
}

/**
 * Gives a case without settlements the status, whatever it went through. A settled one gets the sum and
 * the event that the database asks for.
 */
export async function putInStatus(
  { db }: TestApp,
  { id }: Case,
  status: Exclude<CaseStatus, 'PARTIALLY_SETTLED'>,
): Promise<void> {
  const { Case: cases, CaseEvent: events } = db.orm.public;
  if (status !== 'SETTLED') {
    await cases.where({ id }).updateFirst({ status });
    return;
  }
  const stored = await cases.first({ id });
  if (!stored) throw new Error(`There is no ${id}`);
  const { seq: caseSeq, amount, createdAt: at, createdById: byId } = stored;
  await cases.where({ id }).updateFirst({ status, settledAmount: amount });
  await events.create({ caseSeq, type: 'SETTLED', at, byId, note: 'SET-1', amount });
}
