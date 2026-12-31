import type { CaseSummary, User } from '@otc/contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { App } from './app';
import { Frame, SessionGate } from './frame';
import { SessionProvider } from './lib/session';
import { Page } from './ui/page';
import {
  adam,
  nadia,
  nora,
  notSignedIn,
  refusal,
  sami,
  sessionOf,
  startTestServer,
} from './test-server';

const server = startTestServer();

beforeEach(() => window.history.replaceState(null, '', '/cases'));

/** What another tab of the application says and hears. */
function openOtherTab(): BroadcastChannel {
  const channel = new BroadcastChannel('otc-rescue-session');
  onTestFinished(() => channel.close());
  return channel;
}

describe('each role sees its own navigation', () => {
  it.each<[User, string, string[]]>([
    [nora, 'Trader, North', ['Cases', 'New request', 'Clients']],
    [nadia, 'Approver, North', ['Cases', 'New request', 'Clients', 'Approvals']],
    [adam, 'Administrator, both teams', ['Cases', 'Clients', 'Import clients']],
  ])('$name', async (person, role, places) => {
    server.use(sessionOf(person));
    render(<App />);
    const banner = within(await screen.findByRole('banner'));
    expect(banner.getByText(person.name)).toBeVisible();
    expect(banner.getByText(role)).toBeVisible();
    const links = within(banner.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(places);
  });
});

/** Pending cases by their number and creator, as the API lists them. */
function pendingCases(...creators: User[]) {
  return listOf(creators.map((creator, index) => pendingCase(index + 1, creator)));
}

function pendingCase(number: number, { id, name }: User): CaseSummary {
  return {
    id: `case-000${number}`,
    status: 'PENDING',
    teamId: 'team-north',
    clientId: 'client-03',
    clientName: 'Copperfield Assets',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000.00',
    approvalsNeeded: 1,
    approvals: [],
    settledAmount: '0.00',
    settlements: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets',
    feePct: '0.40',
    feeAmount: '2400.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id, name },
    owner: { id, name },
    previousOwners: [],
  };
}

function listOf(items: CaseSummary[]) {
  return http.get('/api/cases', () =>
    HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 }),
  );
}

describe('the navigation counts what waits', () => {
  it('without her own cases, and the name of the link says what the number means', async () => {
    server.use(sessionOf(nadia), pendingCases(nora, nadia, nora));
    render(<App />);
    expect(
      await screen.findByRole('link', { name: 'Approvals 2 waiting for your decision' }),
    ).toBeVisible();
  });

  it('the number leaves out what one has owned', async () => {
    const received = pendingCase(1, nora);
    const passedOn = pendingCase(2, nora);
    const person = ({ id, name }: User) => ({ id, name });
    server.use(
      sessionOf(nadia),
      listOf([
        { ...received, owner: person(nadia), previousOwners: [person(nora)] },
        { ...passedOn, owner: person(sami), previousOwners: [person(nora), person(nadia)] },
        pendingCase(3, nora),
      ]),
    );
    render(<App />);
    expect(
      await screen.findByRole('link', { name: 'Approvals 1 waiting for your decision' }),
    ).toBeVisible();
  });

  it.each([nora, adam])('nobody else is asked to decide: $name', async (person) => {
    const asked = vi.fn<() => void>();
    server.use(
      sessionOf(person),
      http.get('/api/cases', ({ request }) => {
        // The page itself asks for the cases of every status.
        if (new URL(request.url).searchParams.has('status')) asked();
        return refusal(500, 'INTERNAL_ERROR');
      }),
    );
    render(<App />);
    await screen.findByRole('navigation', { name: 'Main' });
    await userEvent.click(screen.getByRole('link', { name: 'Cases' }));
    expect(screen.queryByRole('link', { name: /Approvals/ })).not.toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });
});

describe('the navigation works without the count', () => {
  const approvedByNadia: CaseSummary = {
    ...pendingCase(1, nora),
    amount: '2000000.00',
    approvalsNeeded: 2,
    approvals: [{ by: { id: nadia.id, name: nadia.name }, at: '2027-03-10T10:00:00.000Z' }],
  };
  it.each([
    ['nothing waits', pendingCases()],
    ['only her own case waits', pendingCases(nadia)],
    ["no number after one's own approval", listOf([approvedByNadia])],
  ])('%s', async (_name, answer) => {
    server.use(sessionOf(nadia), answer);
    const fetch = vi.spyOn(globalThis, 'fetch');
    render(<App />);
    const link = await screen.findByRole('link', { name: 'Approvals' });
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('status=PENDING'),
        expect.anything(),
      ),
    );
    await act(() => Promise.allSettled(fetch.mock.results.map(({ value }) => value as unknown)));
    expect(link).toHaveAccessibleName('Approvals');
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Approvals' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Approvals' })).toBeVisible();
  });

  it('the count cannot be loaded, and the name of the link says so', async () => {
    server.use(
      sessionOf(nadia),
      http.get('/api/cases', () => refusal(500, 'INTERNAL_ERROR')),
    );
    render(<App />);
    const link = await screen.findByRole('link', { name: 'Approvals number of cases not known' });
    expect(link).toHaveTextContent('?');
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Approvals' })).toBeVisible();
  });
});

describe('signing out tells the truth', () => {
  it('a session that is already over is signed out like any other', async () => {
    server.use(
      sessionOf(nora),
      http.delete('/api/session', () => notSignedIn()),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(within(screen.getByRole('main')).getByText('You are signed out.')).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('You are signed out.'),
    );
  });

  it.each([
    ['no answer', () => HttpResponse.error(), 'Signing out was not confirmed'],
    [
      'a page of a proxy',
      () => HttpResponse.html('<title>Bad gateway</title>', { status: 502 }),
      'Signing out was not confirmed',
    ],
    ['a failure', () => refusal(500, 'INTERNAL_ERROR'), 'You are still signed in'],
  ])('after %s she is told so and can try again', async (_name, answer, title) => {
    server.use(sessionOf(nora), http.delete('/api/session', answer));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(title);
    expect(screen.getByText('Nora Lind')).toBeVisible();

    server.use(http.delete('/api/session', () => new HttpResponse(null, { status: 204 })));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  it('a sign-out that arrived without an answer still counts as one', async () => {
    window.history.replaceState(null, '', '/clients');
    server.use(
      sessionOf(nora),
      http.get('/api/clients', () => HttpResponse.json([])),
      http.delete('/api/session', () => HttpResponse.error()),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Do not leave this computer before it says “You are signed out.”',
    );

    const otherTab = openOtherTab();
    const news = new Promise((resolve) => {
      otherTab.onmessage = ({ data }: MessageEvent<unknown>) => resolve(data);
    });
    server.use(sessionOf(null));
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(within(screen.getByRole('main')).getByText('You are signed out.')).toBeVisible();
    expect(window.location.search).toBe('');
    expect(await news).toBe('signed-out');
  });

  it.each([
    ['no answer', 'signed-out', null, 'Sign in', () => HttpResponse.error()],
    ['no answer', 'signed-in', sami, 'Cases', () => HttpResponse.error()],
    ['a 401', 'signed-in', sami, 'Cases', () => notSignedIn()],
  ])('a sign-out that fails late brings nobody back: %s, %s', async (...row) => {
    const [_failure, news, person, title, answer] = row;
    let fail: () => void = () => undefined;
    const failed = new Promise<void>((resolve) => (fail = resolve));
    server.use(
      sessionOf(nora),
      http.delete('/api/session', async () => {
        await failed;
        return answer();
      }),
    );
    const fetch = vi.spyOn(globalThis, 'fetch');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    const signingOut: unknown = fetch.mock.results.at(-1)?.value;

    // Without a person the server stays out of reach, so nothing puts a wrong name right again.
    server.use(person ? sessionOf(person) : http.get('/api/session', () => HttpResponse.error()));
    const otherTab = openOtherTab();
    const heard = vi.fn<(news: unknown) => void>();
    otherTab.onmessage = ({ data }: MessageEvent<unknown>) => heard(data);
    otherTab.postMessage(news);
    await waitFor(() => expect(screen.queryByText('Nora Lind')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();

    await act(async () => {
      fail();
      await Promise.allSettled([signingOut]);
    });
    await new Promise((resolve) => setTimeout(resolve)); // for the body of an answer
    await userEvent.tab(); // whatever the failure leads to has happened by then
    expect(heard).not.toHaveBeenCalled();
    expect(screen.queryByText('Nora Lind')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });
});

/** A page that breaks at `?broken`. */
function Fragile() {
  if (useLocation().search === '?broken') throw new Error('broken on purpose');
  return <Page title="It works" />;
}

describe('a page that broke recovers on navigation', () => {
  it.each(['/fragile?whole', '/other'])('to %s', async (target) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined); // React reports the error
    window.history.replaceState(null, '', '/fragile?broken');
    server.use(sessionOf(nora));
    render(
      <BrowserRouter>
        <Link to={target}>Go on</Link>
        <SessionProvider>
          <Routes>
            <Route element={<SessionGate />}>
              <Route element={<Frame />}>
                <Route path="*" element={<Fragile />} />
              </Route>
            </Route>
          </Routes>
        </SessionProvider>
      </BrowserRouter>,
    );
    expect(
      await screen.findByRole('heading', { name: 'This page has stopped working' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Go on' }));
    expect(await screen.findByRole('heading', { name: 'It works' })).toBeVisible();
  });
});

it('an address without a page tells each role which cases there are', async () => {
  window.history.replaceState(null, '', '/nothing');
  server.use(sessionOf(nora));
  const { unmount } = render(<App />);
  expect(await screen.findByText(/The cases of your team are in the list/)).toBeVisible();
  unmount();
  server.use(sessionOf(adam));
  render(<App />);
  expect(await screen.findByText(/Every case is in the list/)).toBeVisible();
});
