import type { User } from '@otc/contract';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { adam, nadia, nora, notSignedIn, refusal, sessionOf, startTestServer } from './test-server';

const server = startTestServer();

beforeEach(() => window.history.replaceState(null, '', '/cases'));

describe('each role sees its own navigation', () => {
  it.each<[User, string, string[]]>([
    [nora, 'Trader, North', ['Cases', 'New request', 'Clients']],
    [nadia, 'Approver, North', ['Cases', 'New request', 'Clients', 'Approvals']],
    [adam, 'Administrator, both teams', ['Cases', 'Clients', 'Import']],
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
    expect(screen.getByText('You are signed out.')).toBeVisible();
  });

  it.each([
    ['no answer', () => HttpResponse.error()],
    ['a failure', () => refusal(500, 'INTERNAL_ERROR')],
  ])('after %s she is still signed in and can try again', async (_name, answer) => {
    server.use(sessionOf(nora), http.delete('/api/session', answer));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are still signed in');
    expect(screen.getByText('Nora Lind')).toBeVisible();

    server.use(http.delete('/api/session', () => new HttpResponse(null, { status: 204 })));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});
