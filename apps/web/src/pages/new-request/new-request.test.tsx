import type { CaseSummary, Client, Desk, Eligibility } from '@otc/contract';
import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { formatMoment } from '../../lib/format';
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

const sameTrade: CaseSummary = {
  id: 'case-0007',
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
  deskId: 'desk-larkspur',
  deskName: 'Larkspur Trading House',
  feePct: '0.40',
  feeAmount: '2400.00',
  createdAt: '2027-03-10T08:00:00.000Z',
  createdBy: { id: 'user-nadia', name: 'Nadia Berg' },
  owner: { id: 'user-nadia', name: 'Nadia Berg' },
  previousOwners: [],
};
const casePage = (items: CaseSummary[]) =>
  HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/cases/new');
  Element.prototype.scrollIntoView = vi.fn<() => void>(); // jsdom has no layout
  server.use(
    sessionOf(nora),
    http.get('/api/desks', () => HttpResponse.json([larkspur, quarry])),
    http.get('/api/clients', () => HttpResponse.json([copperfield, foxglove])),
    http.get('/api/cases', () => casePage([])),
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

async function goToConfirmation(entry?: { typed: string }): Promise<void> {
  await openPage();
  await enterTrade(entry);
  await press('Find a desk');
  await userEvent.click(await screen.findByRole('button', { name: 'Choose Quarry Lane Markets' }));
}

async function confirmWithQuarry(): Promise<void> {
  await goToConfirmation();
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

  it('names a wrong field when searching again', async () => {
    const details = { reasons: ['PAST_CUTOFF'] };
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.post('/api/cases', () =>
        HttpResponse.json({ code: 'DESK_INELIGIBLE', message: 'No.', details }, { status: 422 }),
      ),
    );
    await confirmWithQuarry();
    expect(await screen.findByRole('alert')).toHaveTextContent('No case was created');
    await userEvent.clear(amount());
    await press('Search again');
    expect(amount()).toHaveFocus();
    expect(amount()).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('No case was created');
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

  it('a desk that the page does not know yet asks for a reload', async () => {
    const reasons = ['PAST_CUTOFF'] as const;
    const ineligible = [{ deskId: 'desk-new', deskName: 'New Desk', reasons: [...reasons] }];
    server.use(search(() => HttpResponse.json({ ...nobodyTakesIt, ineligible })));
    await openPage();
    await enterTrade();
    await press('Find a desk');
    expect(
      await screen.findByText('New Desk: reload the page to see what would help.'),
    ).toBeVisible();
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

it('searching again asks again', async () => {
  server.use(search(() => HttpResponse.json(quarryTakesIt)));
  await openPage();
  await enterTrade();
  await press('Find a desk');
  expect(await screen.findByRole('button', { name: /^Choose/ })).toBeVisible();
  expect(screen.getByText(/Checked/)).toHaveTextContent(formatMoment(quarryTakesIt.asOf));

  const later = '2027-03-10T17:00:00.000Z';
  server.use(search(() => HttpResponse.json({ ...nobodyTakesIt, asOf: later })));
  await press('Find a desk');
  expect(await screen.findByText('No desk can take this trade now')).toBeVisible();
  expect(screen.getByText(/Checked/)).toHaveTextContent(formatMoment(later));

  server.use(search(() => HttpResponse.json(quarryTakesIt)));
  await press('Find a desk');
  expect(await screen.findByRole('button', { name: /^Choose/ })).toBeVisible();
});

describe('the desk says until when it takes trades', () => {
  const deadline = 'The approval must come before 17:00, Berlin time';

  it('in the choice and, above the limit, as the deadline of the approval', async () => {
    server.use(search(() => HttpResponse.json(quarryTakesIt)));
    await openPage();
    await enterTrade();
    await press('Find a desk');
    expect(await screen.findByText('Takes trades before 17:00, Berlin time')).toBeVisible();
    await press('Choose Quarry Lane Markets');
    expect(screen.getByText('before 17:00, Berlin time')).toBeVisible();
    expect(screen.getByText(new RegExp(deadline))).toBeVisible();
    expect(screen.getByText(/you can cancel it/)).toHaveTextContent(/settle/);
  });

  it('without a deadline when no approval is needed', async () => {
    server.use(search(() => HttpResponse.json(quarryTakesIt)));
    await goToConfirmation({ typed: '500,000' });
    expect(screen.getByText('before 17:00, Berlin time')).toBeVisible();
    expect(screen.queryByText(new RegExp(deadline))).not.toBeInTheDocument();
  });

  it('both approvals have the deadline of the desk', async () => {
    server.use(search(() => HttpResponse.json(quarryTakesIt)));
    await goToConfirmation({ typed: '1,500,000.01' });
    expect(
      screen.getByText(
        /Both approvals must come before 17:00, Berlin time, or wait until the desk is open again\./,
      ),
    ).toBeVisible();
    expect(screen.queryByText(new RegExp(deadline))).not.toBeInTheDocument();
  });
});

it('the confirmation says how a case is settled and until when it can be cancelled', async () => {
  server.use(search(() => HttpResponse.json(quarryTakesIt)));
  await goToConfirmation();
  const words = screen.getByText(/you can cancel it/);
  expect(words).toHaveTextContent('all at once or in parts');
  expect(words).toHaveTextContent('Until something is settled, you can cancel it.');
});

describe('a case that is already there is named', () => {
  it('with a link, and does not block', async () => {
    let query = new URLSearchParams();
    const others: CaseSummary[] = [
      { ...sameTrade, id: 'case-0001', status: 'CANCELLED' },
      { ...sameTrade, id: 'case-0002', side: 'SELL' },
      { ...sameTrade, id: 'case-0003', asset: 'ETH' },
      { ...sameTrade, id: 'case-0004', currency: 'USD' },
      { ...sameTrade, id: 'case-0005', amount: '600000.01' },
      { ...sameTrade, id: 'case-0006', clientId: 'client-33' },
    ];
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.get('/api/cases', ({ request }) => {
        query = new URL(request.url).searchParams;
        return casePage([
          ...others,
          sameTrade,
          { ...sameTrade, id: 'case-0008', status: 'APPROVED' },
        ]);
      }),
    );
    await goToConfirmation();
    const notice = await screen.findByRole('alert');
    expect(
      within(notice)
        .getAllByRole('link')
        .map(({ textContent }) => textContent),
    ).toEqual(['case-0007', 'case-0008']);
    expect(within(notice).getByRole('link', { name: 'case-0007' })).toHaveAttribute(
      'href',
      '/cases/case-0007',
    );
    expect(notice).toHaveTextContent('Waiting for approval');
    expect(notice).toHaveTextContent('Nadia Berg');
    expect(Object.fromEntries(query)).toEqual({ q: 'Copperfield Assets', pageSize: '100' });
    expect(screen.getByRole('button', { name: 'Create the case' })).toBeEnabled();
  });

  it('with its owner, and its creator where that is somebody else', async () => {
    const [nadiaBerg, nielsAro] = [sameTrade.owner, { id: 'user-niels', name: 'Niels Aro' }];
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.get('/api/cases', () =>
        casePage([
          sameTrade,
          { ...sameTrade, id: 'case-0008', owner: nielsAro, previousOwners: [nadiaBerg] },
        ]),
      ),
    );
    await goToConfirmation();
    const [plain, given] = within(await screen.findByRole('alert')).getAllByRole('listitem');
    expect(plain).toHaveTextContent('Larkspur Trading House, by Nadia Berg, 10 Mar 2027');
    expect(plain!.textContent.match(/Nadia Berg/g)).toHaveLength(1);
    expect(given).toHaveTextContent(
      'Larkspur Trading House, owned by Niels Aro, created by Nadia Berg, 10 Mar 2027',
    );
  });

  it('a partly settled case is still open', async () => {
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.get('/api/cases', () =>
        casePage([{ ...sameTrade, status: 'PARTIALLY_SETTLED', settledAmount: '250000.00' }]),
      ),
    );
    await goToConfirmation();
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent('Your team already has an open case for this trade');
    expect(notice).toHaveTextContent('case-0007: Partly settled');
  });

  it('and nothing when there is none', async () => {
    server.use(search(() => HttpResponse.json(quarryTakesIt)));
    await goToConfirmation();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('and confirming works when the cases cannot be loaded', async () => {
    const created = vi.fn<() => void>();
    server.use(
      search(() => HttpResponse.json(quarryTakesIt)),
      http.get('/api/cases', () => refusal(500, 'INTERNAL_ERROR')),
      http.post('/api/cases', () => {
        created();
        return HttpResponse.json({ ...sameTrade, events: [] }, { status: 201 });
      }),
    );
    await goToConfirmation();
    expect(await screen.findByText(/could not be checked/)).toBeVisible();
    await press('Create the case');
    await waitFor(() => expect(window.location.pathname).toBe('/cases/case-0007'));
    expect(created).toHaveBeenCalledTimes(1);
  });
});

it('an open question says that no clear answer came', async () => {
  server.use(
    search(() => HttpResponse.json(quarryTakesIt)),
    http.post('/api/cases', () => HttpResponse.error()),
  );
  await confirmWithQuarry();
  expect(await screen.findByText(/^Your confirmation was sent, but no/)).toBeVisible();
  expect(screen.queryByText(/becomes a case when you confirm/)).not.toBeInTheDocument();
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
