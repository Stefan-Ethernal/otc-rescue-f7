import type { Client, User } from '@otc/contract';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Frame, SessionGate } from '../frame';
import { nora, notSignedIn, refusal, sami, sessionOf, startTestServer } from '../test-server';
import { useClients, useDesks } from './queries';
import { SessionProvider, useSignIn } from './session';

const server = startTestServer();

function clientOf({ teamId }: User, name: string): Client {
  return {
    id: `client-${name}`,
    name,
    jurisdiction: 'DE',
    consentExpiresOn: '2028-12-31',
    teamId: teamId!,
    consentValid: true,
  };
}

/** A page with two queries of its own. */
function Probe() {
  const desks = useDesks();
  const clients = useClients();
  return (
    <>
      <p>{desks.isPending ? 'desks pending' : 'desks settled'}</p>
      <p>{clients.data?.map(({ name }) => name).join() ?? 'no clients yet'}</p>
      <Link to="/probe?x=2">Narrow</Link>
      <Link to="/other">Elsewhere</Link>
    </>
  );
}

/** Stands for the page of signing in: the place it was opened with, and one button per person. */
function SignInProbe() {
  const { pathname, search } = useLocation();
  const { user, signIn } = useSignIn();
  return (
    <>
      <p>{`at ${pathname}${search}`}</p>
      <button onClick={() => void signIn('sami.okoye@otc.example', 'sami-demo')}>Sami</button>
      {user && <Link to="/probe">Go on</Link>}
    </>
  );
}

const visited: string[] = [];
function Visits() {
  const { pathname, search } = useLocation();
  const place = pathname + search;
  if (visited.at(-1) !== place) visited.push(place);
  return null;
}

function renderProbe(): void {
  render(
    <BrowserRouter>
      <Visits />
      <SessionProvider>
        <Routes>
          <Route element={<SessionGate />}>
            <Route path="/sign-in" element={<SignInProbe />} />
            <Route element={<Frame />}>
              <Route path="*" element={<Probe />} />
            </Route>
          </Route>
        </Routes>
      </SessionProvider>
    </BrowserRouter>,
  );
}

afterEach(() => vi.useRealTimers());

beforeEach(() => {
  window.history.replaceState(null, '', '/probe?x=1');
  visited.length = 0;
  server.use(
    http.get('/api/desks', () => HttpResponse.json([])),
    http.get('/api/clients', () => HttpResponse.json([clientOf(nora, 'Alder')])),
  );
});

it('several refusals lead to signing in once', async () => {
  let isOver = false;
  let release: () => void = () => undefined;
  const bothAsked = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  const refuse = async () => {
    asked += 1;
    if (asked === 2) {
      isOver = true;
      release();
    }
    await bothAsked;
    return notSignedIn();
  };
  server.use(
    http.get('/api/session', () => (isOver ? notSignedIn() : HttpResponse.json(nora))),
    http.get('/api/desks', refuse),
    http.get('/api/clients', refuse),
  );
  renderProbe();
  expect(await screen.findByText('at /sign-in?returnTo=%2Fprobe%3Fx%3D1')).toBeVisible();
  expect(visited).toEqual(['/probe?x=1', '/sign-in?returnTo=%2Fprobe%3Fx%3D1']);
});

it('nothing of the last person is left', async () => {
  const user = userEvent.setup();
  server.use(sessionOf(nora));
  renderProbe();
  expect(await screen.findByText('Alder')).toBeVisible();

  server.use(
    sessionOf(null),
    http.delete('/api/session', () => new HttpResponse(null, { status: 204 })),
  );
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByText('at /sign-in')).toBeVisible();
  expect(screen.queryByText('Alder')).not.toBeInTheDocument();

  let answer: (names: Client[]) => void = () => undefined;
  const clients = new Promise<Client[]>((resolve) => (answer = resolve));
  server.use(
    sessionOf(sami),
    http.post('/api/session', () => HttpResponse.json(sami)),
    http.get('/api/clients', async () => HttpResponse.json(await clients)),
  );
  await user.click(screen.getByRole('button', { name: 'Sami' }));
  await user.click(await screen.findByRole('link', { name: 'Go on' }));
  expect(await screen.findByText('no clients yet')).toBeVisible();
  answer([clientOf(sami, 'Eastmoor')]);
  expect(await screen.findByText('Eastmoor')).toBeVisible();
});

it('a page restored by Back asks for the session before it shows anything', async () => {
  server.use(sessionOf(nora));
  renderProbe();
  expect(await screen.findByText('Alder')).toBeVisible();

  server.use(
    sessionOf(sami),
    http.get('/api/clients', () => HttpResponse.json([clientOf(sami, 'Eastmoor')])),
  );
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await waitFor(() => expect(screen.queryByText('Alder')).not.toBeInTheDocument());
  expect(await screen.findByText('Sami Okoye')).toBeVisible();
  expect(await screen.findByText('Eastmoor')).toBeVisible();
});

it('a refusal is not asked for again', async () => {
  let asked = 0;
  server.use(
    sessionOf(nora),
    http.get('/api/desks', () => {
      asked += 1;
      return refusal(500, 'INTERNAL_ERROR');
    }),
  );
  renderProbe();
  expect(await screen.findByText('desks settled')).toBeVisible();
  expect(asked).toBe(1);
});

it('an unattended page signs itself out', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  server.use(sessionOf(nora));
  renderProbe();
  expect(await screen.findByText('Alder')).toBeVisible();

  server.use(sessionOf(null));
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(await screen.findByText('at /sign-in?returnTo=%2Fprobe%3Fx%3D1')).toBeVisible();
  expect(screen.queryByText('Alder')).not.toBeInTheDocument();
});

it('the session is asked for on a new path, not on a new query', async () => {
  server.use(sessionOf(nora));
  // Counted here, not at the server, which a last request of another test may still reach.
  const fetch = vi.spyOn(globalThis, 'fetch');
  const asked = () => fetch.mock.calls.filter(([path]) => path === '/api/session').length;
  renderProbe();
  await userEvent.click(await screen.findByRole('link', { name: 'Narrow' }));
  expect(visited.at(-1)).toBe('/probe?x=2');
  expect(asked()).toBe(1);
  await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  await waitFor(() => expect(asked()).toBe(2));
});
