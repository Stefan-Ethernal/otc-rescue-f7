import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestServer } from '../test-server';
import { api, NetworkFailure } from './api';
import { createQueryClient, useTeam } from './queries';
import { desksShape } from './shapes';

const server = startTestServer();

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
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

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

it('the team is only loaded where it is needed', async () => {
  const team = [{ id: 'user-niels', name: 'Niels Aro', role: 'TRADER' }];
  let asked = 0;
  server.use(
    http.get('/api/team', () => {
      asked += 1;
      return HttpResponse.json(team);
    }),
  );
  const client = createQueryClient();
  const { result, rerender } = renderHook(({ isNeeded }) => useTeam(isNeeded), {
    initialProps: { isNeeded: false },
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children),
  });
  expect(result.current.fetchStatus).toBe('idle');
  expect(asked).toBe(0);
  rerender({ isNeeded: true });
  await waitFor(() => expect(result.current.data).toEqual(team));
});
