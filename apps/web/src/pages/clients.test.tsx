import type { Client, User } from '@otc/contract';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app';
import { adam, nadia, nora, refusal, sessionOf, startTestServer } from '../test-server';

const server = startTestServer();

beforeEach(() => window.history.replaceState(null, '', '/clients'));

const alder: Client = {
  id: 'client-01',
  name: 'Alder Quay Group',
  jurisdiction: 'DE',
  consentExpiresOn: '2028-12-31',
  teamId: 'team-north',
  consentValid: true,
};
const copperfield: Client = {
  ...alder,
  id: 'client-03',
  name: 'Copperfield Assets',
  jurisdiction: 'FR',
};
const foxglove: Client = {
  id: 'client-06',
  name: 'Foxglove Industries',
  jurisdiction: 'GB',
  consentExpiresOn: '2026-06-30',
  teamId: 'team-south',
  consentValid: false,
};

const listOf = (...clients: Client[]) => http.get('/api/clients', () => HttpResponse.json(clients));

async function openClients(person: User, ...clients: Client[]): Promise<void> {
  server.use(sessionOf(person), listOf(...clients));
  render(<App />);
  expect(await screen.findByRole('table')).toBeVisible();
}

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);
const search = () => screen.getByRole('searchbox', { name: 'Search by client name' });

it('the clients of the team are shown', async () => {
  await openClients(nora, alder, copperfield);
  expect(names()).toEqual(['Alder Quay Group', 'Copperfield Assets']);
  expect(rowOf('Alder')).toHaveTextContent('Germany (DE)');
  expect(rowOf('Alder')).toHaveTextContent('31 Dec 2028');
  expect(screen.queryByRole('columnheader', { name: 'Team' })).not.toBeInTheDocument();
  expect(screen.queryByText('client-01')).not.toBeInTheDocument();

  await userEvent.type(search(), ' copper');
  expect(names()).toEqual(['Copperfield Assets']);
  expect(screen.getByText('1 of 2 clients')).toBeVisible();
});

it('a client without consent is marked', async () => {
  await openClients(nora, alder, { ...foxglove, teamId: 'team-north' });
  const row = rowOf('Foxglove');
  expect(row).toHaveTextContent('Expired');
  expect(row).toHaveTextContent('30 Jun 2026');
  expect(row).toHaveTextContent('No new request possible');
  expect(within(row).queryByRole('link')).not.toBeInTheDocument();
  expect(rowOf('Alder')).not.toHaveTextContent('Expired');
  expect(screen.getByText('2 clients, 1 with expired consent')).toBeVisible();
});

it('an administrator sees both teams', async () => {
  await openClients(adam, alder, foxglove);
  expect(within(rowOf('Alder')).getByRole('cell', { name: /North$/ })).toBeVisible();
  expect(within(rowOf('Foxglove')).getByRole('cell', { name: /South$/ })).toBeVisible();
  expect(within(screen.getByRole('table')).queryByRole('link')).not.toBeInTheDocument();
  expect(rowOf('Foxglove')).toHaveTextContent('Expired');
  // A file changes the client whose id it gives.
  expect(within(rowOf('Foxglove')).getByRole('cell', { name: /client-06$/ })).toBeVisible();
});

it('an administrator finds a client by its id', async () => {
  await openClients(adam, alder, foxglove);
  const field = screen.getByRole('searchbox', { name: 'Search by client name or id' });
  await userEvent.type(field, 'CLIENT-06');
  expect(names()).toEqual(['Foxglove Industries']);
  await userEvent.type(field, '6');
  expect(screen.getByText('No client has “CLIENT-066” in the name or id')).toBeVisible();
});

const cafe: Client = { ...alder, id: 'client-41', name: 'Café Zoë Holding' };
const sons: Client = { ...alder, id: 'client-42', name: 'Müller & Söhne' };

it.each([nora, adam])('clients are found without accents: $name', async (person) => {
  await openClients(person, alder, cafe, sons);
  const field = screen.getByRole('searchbox');
  for (const [typed, name] of [
    ['muller', 'Müller & Söhne'],
    ['SOHNE', 'Müller & Söhne'],
    ['cafe zoe', 'Café Zoë Holding'],
    ['Café'.normalize('NFD'), 'Café Zoë Holding'],
    ['äldér', 'Alder Quay Group'],
  ] as const) {
    await userEvent.clear(field);
    await userEvent.type(field, typed);
    expect(names(), `${typed}`).toEqual([name]);
    expect(screen.getByText('1 of 3 clients')).toBeVisible();
  }
  await userEvent.clear(field);
  await userEvent.type(field, 'mueller');
  expect(screen.getByText(/^No client has “mueller” in the name/)).toBeVisible();
  expect(screen.getByText(/Müller or Muller, not Mueller/)).toBeVisible();
});

it('marks alone find no client', async () => {
  await openClients(nora, alder, sons);
  for (const mark of ['´', '¨', '\u0301']) {
    await userEvent.clear(search());
    await userEvent.type(search(), mark);
    expect(screen.queryByRole('table'), `${JSON.stringify(mark)}`).not.toBeInTheDocument();
    expect(screen.getByText('0 of 2 clients')).toBeVisible();
    expect(screen.getByText(`No client has “${mark}” in the name`)).toBeVisible();
  }
  await userEvent.clear(search());
  expect(names()).toHaveLength(2);
  await userEvent.type(search(), '  ');
  expect(names()).toHaveLength(2);
  expect(screen.getByText('2 clients')).toBeVisible();
});

it('a mark finds the client that has it in the name', async () => {
  await openClients(nora, alder, { ...sons, name: 'O´Brien Ltd' });
  await userEvent.type(search(), '´');
  expect(names()).toEqual(['O´Brien Ltd']);
});

it('the search of a trader says nothing about ids', async () => {
  await openClients(nora, alder, copperfield);
  await userEvent.type(search(), 'client-01');
  expect(screen.getByText('No client has “client-01” in the name')).toBeVisible();
});

it('the link carries the exact client', async () => {
  await openClients(nadia, {
    ...alder,
    id: 'a&b #1',
    consentExpiresOn: '2027-03-10',
    consentValid: true,
  });
  const link = screen.getByRole('link', { name: 'New request for Alder Quay Group' });
  const { pathname, searchParams, hash } = new URL(
    link.getAttribute('href')!,
    'http://otc.example',
  );
  expect(pathname).toBe('/cases/new');
  expect([...searchParams]).toEqual([['clientId', 'a&b #1']]);
  expect(hash).toBe('');
});

describe('a list without clients says why', () => {
  it('when it cannot be loaded', async () => {
    server.use(
      sessionOf(nora),
      http.get('/api/clients', () => refusal(500, 'INTERNAL_ERROR', 'The server failed.')),
    );
    render(<App />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The clients could not be loaded');
    expect(alert).toHaveTextContent('The server failed.');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    server.use(listOf(alder));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [nora, 'Your team has no clients yet', 'Ask an administrator'],
    [adam, 'There are no clients yet', 'Import a file'],
  ])('when there are none: $name', async (person, title, advice) => {
    server.use(sessionOf(person), listOf());
    render(<App />);
    expect(await screen.findByText(title)).toBeVisible();
    expect(within(screen.getByRole('main')).getByText(new RegExp(advice))).toBeVisible();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('when the search finds nothing, in any letter case', async () => {
    await openClients(nora, alder, copperfield);
    await userEvent.type(search(), 'QUAY');
    expect(names()).toEqual(['Alder Quay Group']);
    await userEvent.type(search(), 'x');
    expect(screen.getByText('No client has “QUAYx” in the name')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear the search' }));
    expect(names()).toHaveLength(2);
    expect(search()).toHaveValue('');
    expect(search()).toHaveFocus();
  });
});

it('a list that cannot be refreshed stays, and says so', async () => {
  await openClients(nora, alder);
  server.use(http.get('/api/clients', () => refusal(500, 'INTERNAL_ERROR')));
  // The query library looks for news when the page becomes visible again.
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This list may be out of date');
  expect(names()).toEqual(['Alder Quay Group']);
});
