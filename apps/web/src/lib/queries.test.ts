import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestServer } from '../test-server';
import { api, NetworkFailure } from './api';
import { createQueryClient } from './queries';
import { desksShape } from './shapes';

const server = startTestServer();

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

/** Loads the desks, without waiting between the repeats, and gives the failure. */
async function failureOfLoading(): Promise<unknown> {
  let failure: unknown;
  createQueryClient()
    .fetchQuery({ queryKey: ['desks'], queryFn: () => api('/api/desks', desksShape) })
    .catch((error: unknown) => (failure = error));
  await vi.waitFor(
    () => {
      vi.advanceTimersByTime(1_000);
      expect(failure).toBeDefined();
    },
    { interval: 10 },
  );
  return failure;
}

describe('a hanging request is not repeated', () => {
  it('its time is over', async () => {
    let limit = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      limit = new AbortController();
      return limit.signal;
    });
    let asked = 0;
    server.use(
      http.get('/api/desks', () => {
        asked += 1;
        limit.abort(new DOMException('The time is over.', 'TimeoutError'));
        return new Promise<never>(() => undefined);
      }),
    );
    const failure = await failureOfLoading();
    expect(asked).toBe(1);
    expect(failure).toBeInstanceOf(NetworkFailure);
    expect(failure).toMatchObject({ timedOut: true });
  });

  it('one that failed to connect is repeated twice', async () => {
    let asked = 0;
    server.use(
      http.get('/api/desks', () => {
        asked += 1;
        return HttpResponse.error();
      }),
    );
    expect(await failureOfLoading()).toMatchObject({ timedOut: false });
    expect(asked).toBe(3);
  });
});
