import type { CasePage, CaseSummary, Client, Desk, TeamMember } from '@otc/contract';
import { QueryClient, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api, NetworkFailure } from './api';
import { casePageShape, clientsShape, desksShape, teamShape } from './shapes';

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

/** Everybody in the own team, by name. An administrator has none, so it is asked for only where needed. */
export function useTeam(isNeeded: boolean): UseQueryResult<TeamMember[]> {
  return useQuery({
    queryKey: ['team'],
    queryFn: () => api('/api/team', teamShape),
    enabled: isNeeded,
  });
}

/**
 * Loads again when the window gets the focus. TanStack Query does so only when the page becomes
 * visible, so moving between two windows beside each other would show nothing new.
 */
export function useReloadOnFocus(refetch: UseQueryResult['refetch']): void {
  useEffect(() => {
    const reload = () => void refetch({ cancelRefetch: false });
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [refetch]);
}

export const pendingCasesKey = ['cases', 'pending'];

/** The most that the API gives at once. */
const PAGE_SIZE = 100;
const MAX_READINGS = 3;
const COUNT_AGAIN_MS = 60_000;

/** Every pending case the approver may see, the oldest first. */
export function usePendingCases(): UseQueryResult<CaseSummary[]> {
  const query = useQuery({
    queryKey: pendingCasesKey,
    queryFn: loadPendingCases,
    refetchInterval: COUNT_AGAIN_MS,
  });
  useReloadOnFocus(query.refetch);
  return query;
}

async function loadPendingCases(): Promise<CaseSummary[]> {
  let cases = new Map<string, CaseSummary>();
  // A case that comes or goes between two pages moves the others, so one could be missing.
  for (let reading = 1; reading <= MAX_READINGS; reading += 1) {
    const { items, isWhole } = await readPendingCases();
    cases = items;
    if (isWhole) break;
  }
  return [...cases.values()].toReversed(); // the API gives the newest first
}

/** Reads one page after the other. It is whole when nothing changed meanwhile. */
async function readPendingCases(): Promise<{ items: Map<string, CaseSummary>; isWhole: boolean }> {
  const items = new Map<string, CaseSummary>();
  const totals = new Set<number>();
  let page: CasePage;
  let number = 1;
  do {
    page = await api(
      `/api/cases?status=PENDING&pageSize=${PAGE_SIZE}&page=${number}`,
      casePageShape,
    );
    for (const item of page.items) items.set(item.id, item);
    totals.add(page.total);
    number += 1;
  } while (page.items.length === PAGE_SIZE);
  return { items, isWhole: totals.size === 1 && items.size === page.total };
}
