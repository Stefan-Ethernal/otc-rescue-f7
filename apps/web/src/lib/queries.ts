import type { Client, Desk } from '@otc/contract';
import { QueryClient, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api, NetworkFailure } from './api';
import { clientsShape, desksShape } from './shapes';

const MAX_REPEATS = 2;

/**
 * What one person has loaded. Reading is repeated only when the connection failed; after a request that
 * hung, the person has waited long enough. A change is never repeated by itself, nor held back until
 * the network returns: the person decides.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        retry: (repeats, error) =>
          error instanceof NetworkFailure && !error.timedOut && repeats < MAX_REPEATS,
      },
      mutations: { networkMode: 'always', retry: false },
    },
  });
}

export function useDesks(): UseQueryResult<Desk[]> {
  return useQuery({ queryKey: ['desks'], queryFn: () => api('/api/desks', desksShape) });
}

export function useClients(): UseQueryResult<Client[]> {
  return useQuery({ queryKey: ['clients'], queryFn: () => api('/api/clients', clientsShape) });
}
