import type { ErrorCode, User } from '@otc/contract';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';

export const nora: User = {
  id: 'user-nora',
  name: 'Nora Lind',
  email: 'nora.lind@otc.example',
  role: 'TRADER',
  teamId: 'team-north',
};
export const nadia: User = {
  id: 'user-nadia',
  name: 'Nadia Berg',
  email: 'nadia.berg@otc.example',
  role: 'APPROVER',
  teamId: 'team-north',
};
export const sami: User = {
  id: 'user-sami',
  name: 'Sami Okoye',
  email: 'sami.okoye@otc.example',
  role: 'TRADER',
  teamId: 'team-south',
};
export const adam: User = {
  id: 'user-adam',
  name: 'Adam Frost',
  email: 'adam.frost@otc.example',
  role: 'ADMIN',
  teamId: null,
};

export function refusal(status: number, code: ErrorCode | 'INTERNAL_ERROR', message = 'No.') {
  return HttpResponse.json({ code, message }, { status });
}

export const notSignedIn = () => refusal(401, 'NOT_SIGNED_IN', 'You are not signed in.');

/** Answers `GET /api/session` with the person, or with 401 for `null`. */
export function sessionOf(user: User | null) {
  return http.get('/api/session', () => (user ? HttpResponse.json(user) : notSignedIn()));
}

/** The frame asks for the pending cases of every approver, whatever the test is about. */
const noPendingCases = http.get('/api/cases', () =>
  HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 100 }),
);

/**
 * A server on the network of a test file; a request without a handler fails the test. No case is
 * pending unless a test says otherwise.
 */
export function startTestServer() {
  const server = setupServer(noPendingCases);
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
  return server;
}
