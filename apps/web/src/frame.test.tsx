import type { User } from '@otc/contract';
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
    ['signed-out', null, 'Sign in'],
    ['signed-in', sami, 'Cases'],
  ])('a sign-out that fails late brings nobody back: %s', async (news, person, title) => {
    let fail: () => void = () => undefined;
    const failed = new Promise<void>((resolve) => (fail = resolve));
    server.use(
      sessionOf(nora),
      http.delete('/api/session', async () => {
        await failed;
        return HttpResponse.error();
      }),
    );
    const fetch = vi.spyOn(globalThis, 'fetch');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    const signingOut: unknown = fetch.mock.results.at(-1)?.value;

    // Without a person the server stays out of reach, so nothing puts a wrong name right again.
    server.use(person ? sessionOf(person) : http.get('/api/session', () => HttpResponse.error()));
    openOtherTab().postMessage(news);
    await waitFor(() => expect(screen.queryByText('Nora Lind')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();

    await act(async () => {
      fail();
      await expect(signingOut).rejects.toBeInstanceOf(Error);
    });
    await userEvent.tab(); // whatever the failure leads to has happened by then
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
