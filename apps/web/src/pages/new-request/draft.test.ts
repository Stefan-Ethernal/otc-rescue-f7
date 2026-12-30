import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure, NetworkFailure } from '../../lib/api';
import {
  type Draft,
  deleteDraft,
  draftAfterFailure,
  emptyDraft,
  readDraft,
  writeDraft,
} from './draft';
import { newRequestId } from './request-id';

const draft: Draft = {
  entry: { clientId: 'client-03', side: 'BUY', asset: 'BTC', currency: 'EUR', amount: '600,000' },
  confirmation: {
    trade: {
      clientId: 'client-03',
      side: 'BUY',
      asset: 'BTC',
      currency: 'EUR',
      amount: '600000.00',
    },
    clientName: 'Copperfield Assets, France',
    desk: {
      deskId: 'desk-quarry',
      deskName: 'Quarry Lane Markets',
      feePct: '0.40',
      feeAmount: '2400.00',
    },
    requestId: '3f0c9a52-7a53-4d6e-9d0e-0d4f3b0f6b11',
    isOutstanding: true,
  },
};

beforeEach(() => sessionStorage.clear());

describe('a draft is kept per person', () => {
  it('is read as it was written, and only by the same person', () => {
    writeDraft('user-nora', draft);
    expect(readDraft('user-nora')).toEqual(draft);
    expect(readDraft('user-sami')).toEqual(emptyDraft);
  });

  it('is gone once deleted', () => {
    writeDraft('user-nora', draft);
    deleteDraft('user-nora');
    expect(readDraft('user-nora')).toEqual(emptyDraft);
  });

  it.each([
    ['no JSON', '{'],
    ['another shape', '{"entry":{}}'],
    [
      'a broken requestId',
      JSON.stringify({ ...draft, confirmation: { ...draft.confirmation, requestId: 'x' } }),
    ],
    [
      'an amount that is none',
      JSON.stringify({
        ...draft,
        confirmation: {
          ...draft.confirmation,
          trade: { ...draft.confirmation?.trade, amount: 'abc' },
        },
      }),
    ],
  ])('is dropped when damaged: %s', (_name, stored) => {
    writeDraft('user-nora', draft);
    sessionStorage.setItem(sessionStorage.key(0)!, stored);
    expect(readDraft('user-nora')).toEqual(emptyDraft);
    expect(sessionStorage).toHaveLength(0);
  });
});

describe('only a refusal of the API settles an open question', () => {
  it.each([
    [422, 'DESK_INELIGIBLE'],
    [422, 'CONSENT_EXPIRED'],
    [404, 'NOT_FOUND'],
  ])('%i %s keeps the entry alone', (status, code) => {
    expect(draftAfterFailure(draft, new ApiFailure(status, code, 'No.'))).toEqual({
      entry: draft.entry,
      confirmation: null,
    });
  });

  it.each([
    ['no answer', new NetworkFailure()],
    ['an ended session', new ApiFailure(401, 'NOT_SIGNED_IN', 'No.')],
    ['a failure', new ApiFailure(500, 'INTERNAL_ERROR', 'No.')],
    ['a page of a proxy', new ApiFailure(403, 'UNREADABLE_ANSWER', 'No.')],
  ])('%s keeps everything', (_name, error) => {
    expect(draftAfterFailure(draft, error)).toBe(draft);
  });
});

it('a requestId is a new UUID each time, also without randomUUID', () => {
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
    throw new Error('only over HTTPS');
  });
  const ids = Array.from({ length: 100 }, newRequestId);
  expect(new Set(ids).size).toBe(100);
  for (const id of ids) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});
