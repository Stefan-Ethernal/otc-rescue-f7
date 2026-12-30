import type { Client, Desk, Eligibility } from '@otc/contract';
import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { nora, refusal, sessionOf, startTestServer } from '../../test-server';

const server = startTestServer();

// A whole page per test, with the other suites running beside it: the limits must not depend on that.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 20_000 });

const copperfield: Client = {
  id: 'client-03',
  name: 'Copperfield Assets',
  jurisdiction: 'FR',
  consentExpiresOn: '2028-06-30',
  teamId: 'team-north',
  consentValid: true,
};
const foxglove: Client = {
  ...copperfield,
  id: 'client-06',
  name: 'Foxglove Industries',
  consentExpiresOn: '2026-06-30',
  consentValid: false,
};

const quarry: Desk = {
  id: 'desk-quarry',
  name: 'Quarry Lane Markets',
  min: '100000.00',
  max: '4000000.00',
  currencies: ['EUR', 'USD', 'CHF'],
  perimeter: ['DE', 'FR'],
  feeTiers: [{ upTo: '4000000.00', feePct: '0.40' }],
  hasAgreement: true,
  timezone: 'Europe/Berlin',
  cutoff: '17:00',
  openLimit: '500000000.00',
};
const larkspur: Desk = {
  ...quarry,
  id: 'desk-larkspur',
  name: 'Larkspur Trading House',
  hasAgreement: false,
};

const quarryTakesIt: Eligibility = {
  asOf: '2027-03-10T09:00:00.000Z',
  eligible: [
    {
      deskId: 'desk-quarry',
      deskName: 'Quarry Lane Markets',
      feePct: '0.40',
      feeAmount: '2400.00',
    },
  ],
  ineligible: [
    { deskId: 'desk-larkspur', deskName: 'Larkspur Trading House', reasons: ['NO_AGREEMENT'] },
  ],
};
const nobodyTakesIt: Eligibility = {
  ...quarryTakesIt,
  eligible: [],
  ineligible: [
    ...quarryTakesIt.ineligible,
    {
      deskId: 'desk-quarry',
      deskName: 'Quarry Lane Markets',
      reasons: ['AMOUNT_BELOW_MIN', 'PAST_CUTOFF'],
    },
  ],
};

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/cases/new');
  Element.prototype.scrollIntoView = vi.fn<() => void>(); // jsdom has no layout
  server.use(
    sessionOf(nora),
    http.get('/api/desks', () => HttpResponse.json([larkspur, quarry])),
    http.get('/api/clients', () => HttpResponse.json([copperfield, foxglove])),
  );
});

const search = (answer: Parameters<typeof http.post>[1]) => http.post('/api/eligibility', answer);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const amount = () => screen.getByLabelText('Amount');

async function openPage(): Promise<void> {
  render(<App />);
  expect(await screen.findByLabelText('Client')).toBeVisible();
}

async function enterTrade({ client = 'client-03', typed = '600,000' } = {}): Promise<void> {
  await userEvent.selectOptions(screen.getByLabelText('Client'), client);
  await userEvent.click(screen.getByRole('radio', { name: 'Buy' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Bitcoin (BTC)' }));
  await userEvent.selectOptions(screen.getByLabelText('Currency'), 'EUR');
  await userEvent.clear(amount());
  await userEvent.type(amount(), typed);
}

async function confirmWithQuarry(): Promise<void> {
  await openPage();
  await enterTrade();
  await press('Find a desk');
  await userEvent.click(await screen.findByRole('button', { name: 'Choose Quarry Lane Markets' }));
  await press('Create the case');
}

describe('a desk that became impossible is explained', () => {
  it('names every reason, keeps the entry and searches again', async () => {
    const message = 'The desk cannot take the trade.';
    const details = { reasons: ['PAST_CUTOFF', 'OPEN_LIMIT_REACHED'] };
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.post('/api/cases', () =>
        HttpResponse.json({ code: 'DESK_INELIGIBLE', message, details }, { status: 422 }),
      ),
    );
    await confirmWithQuarry();

    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent('No case was created');
    expect(notice).toHaveTextContent('Quarry Lane Markets can no longer take this trade');
    expect(notice).toHaveTextContent('The desk is closed now.');
    expect(notice).toHaveTextContent('exceed its limit of 500,000,000.00 EUR');
    expect(notice).toHaveFocus();
    expect(amount()).toHaveValue('600,000');
    expect(screen.getByLabelText('Client')).toHaveValue('client-03');

    server.use(search(() => HttpResponse.json(nobodyTakesIt)));
    await press('Find a desk');
    expect(await screen.findByText('No desk can take this trade now')).toBeVisible();
    expect(screen.queryByText('No case was created')).not.toBeInTheDocument();
  });

  it('names a consent that ended', async () => {
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.post('/api/cases', () => refusal(422, 'CONSENT_EXPIRED')),
    );
    await confirmWithQuarry();
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent('No case was created');
    expect(notice).toHaveTextContent('The consent of Copperfield Assets, France is not valid');
    expect(amount()).toHaveValue('600,000');
  });
});

it('a client without consent is shown with the reason', async () => {
  // There is no handler for a search, so sending one would fail the test.
  await openPage();
  expect(screen.getByRole('option', { name: /^Foxglove Industries/ })).toHaveTextContent(
    'Foxglove Industries, France (consent ended 30 Jun 2026)',
  );
  await enterTrade({ client: 'client-06' });
  const client = screen.getByLabelText('Client');
  expect(client).toHaveAccessibleDescription(/consent of this client ended on 30 Jun 2026/);
  await press('Find a desk');
  expect(client).toHaveFocus();
  expect(client).toBeInvalid();
  expect(screen.queryByRole('heading', { name: '2. Choose a desk' })).not.toBeInTheDocument();
});

describe('no desk at all is explained', () => {
  it('says what would help and every reason', async () => {
    server.use(search(() => HttpResponse.json(nobodyTakesIt)));
    await openPage();
    await enterTrade({ typed: '5,000' });
    await press('Find a desk');
    expect(await screen.findByText('No desk can take this trade now')).toBeVisible();
    expect(
      screen.getByText(
        'Quarry Lane Markets: a larger amount and searching again while the desk is open.',
      ),
    ).toBeVisible();
    expect(screen.getByText('We have no agreement with Larkspur Trading House.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Choose/ })).not.toBeInTheDocument();
  });

  it('says so when nothing would help', async () => {
    server.use(search(() => HttpResponse.json({ ...quarryTakesIt, eligible: [] })));
    await openPage();
    await enterTrade();
    await press('Find a desk');
    expect(await screen.findByText(/Another amount or currency would not help/)).toBeVisible();
  });
});

describe('old results never belong to a new entry', () => {
  it('a change removes the desks', async () => {
    server.use(search(() => HttpResponse.json(quarryTakesIt)));
    await openPage();
    await enterTrade();
    await press('Find a desk');
    expect(await screen.findByRole('button', { name: /^Choose/ })).toBeVisible();
    await userEvent.type(amount(), '0');
    expect(screen.queryByRole('button', { name: /^Choose/ })).not.toBeInTheDocument();
  });

  it('a late answer is ignored', async () => {
    let answerFirst: () => void = () => undefined;
    const first = new Promise<void>((resolve) => (answerFirst = resolve));
    const answered: string[] = [];
    server.use(
      search(async ({ request }) => {
        const trade = (await request.json()) as { amount: string };
        if (trade.amount === '600000.00') await first;
        answered.push(trade.amount);
        return HttpResponse.json(trade.amount === '600000.00' ? quarryTakesIt : nobodyTakesIt);
      }),
    );
    await openPage();
    await enterTrade();
    await press('Find a desk');
    await userEvent.clear(amount());
    await userEvent.type(amount(), '5,000');
    await press('Find a desk');
    expect(await screen.findByText('No desk can take this trade now')).toBeVisible();
    answerFirst();
    await waitFor(() => expect(answered).toEqual(['5000.00', '600000.00']));
    expect(screen.getByText('No desk can take this trade now')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Choose/ })).not.toBeInTheDocument();
  });
});

describe('an amount is never guessed', () => {
  it('what was understood is shown grouped', async () => {
    await openPage();
    await enterTrade({ typed: '1 000 000' });
    expect(amount()).toHaveAccessibleDescription(/1,000,000\.00 EUR/);
  });

  it('what is unclear is not sent', async () => {
    // There is no handler for a search, so sending one would fail the test.
    await openPage();
    await enterTrade({ typed: '1.000.000,50' });
    await userEvent.tab();
    expect(amount()).toHaveAccessibleDescription(/Commas or spaces go between thousands/);
    await press('Find a desk');
    expect(amount()).toHaveFocus();
    expect(screen.queryByRole('heading', { name: '2. Choose a desk' })).not.toBeInTheDocument();
  });
});

it('everything missing is named before sending', async () => {
  await openPage();
  await press('Find a desk');
  expect(screen.getByLabelText('Client')).toHaveFocus();
  expect(screen.getByLabelText('Client')).toHaveAccessibleDescription(/Choose the client/);
  expect(
    within(screen.getByRole('group', { name: 'Buy or sell' })).getByText('Choose buy or sell.'),
  ).toBeVisible();
  expect(screen.getByLabelText('Currency')).toBeInvalid();
  expect(amount()).toBeInvalid();
});

it('clearing the fields leads back to the first one', async () => {
  await openPage();
  await enterTrade();
  await press('Clear all fields');
  expect(screen.getByLabelText('Client')).toHaveFocus();
  expect(screen.getByLabelText('Client')).toHaveValue('');
  expect(amount()).toHaveValue('');
  expect(amount()).toBeValid();
  expect(screen.queryByRole('button', { name: 'Clear all fields' })).not.toBeInTheDocument();
});
