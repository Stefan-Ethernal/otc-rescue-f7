import type { CasePage, CaseSummary, Desk } from '@otc/contract';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { adam, nora, refusal, sessionOf, startTestServer } from '../../test-server';
import '../cases'; // the application loads it on demand, which would count as waiting in the first test

const server = startTestServer();

const desk = (id: string, name: string): Desk => ({
  id,
  name,
  min: '100000.00',
  max: '4000000.00',
  currencies: ['EUR'],
  perimeter: ['DE'],
  feeTiers: [{ upTo: '4000000.00', feePct: '0.40' }],
  hasAgreement: true,
  timezone: 'Europe/Berlin',
  cutoff: '17:00',
  openLimit: '9000000.00',
});
const quarry = desk('desk-quarry', 'Quarry Lane Markets');
const tidewater = desk('desk-tidewater', 'Tidewater Exchange');

/** Case number `n`; the even ones are pending at Quarry Lane, the odd ones settled at Tidewater. */
function caseNumber(n: number): CaseSummary {
  const isEven = n % 2 === 0;
  return {
    id: `case-${String(n).padStart(4, '0')}`,
    status: isEven ? 'PENDING' : 'SETTLED',
    teamId: 'team-north',
    clientId: 'client-01',
    clientName: isEven ? 'Alder Quay Group' : 'Bramble & Finch',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000.00',
    approvalsNeeded: 1,
    approvals: [],
    settledAmount: isEven ? '0.00' : '600000.00',
    settlements: [],
    deskId: isEven ? quarry.id : tidewater.id,
    deskName: isEven ? quarry.name : tidewater.name,
    feePct: '0.40',
    feeAmount: '2400.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id: 'user-nora', name: 'Nora Lind' },
    owner: { id: 'user-nora', name: 'Nora Lind' },
    previousOwners: [],
  };
}

/** Fewer than the API gives, because jsdom is slow with long tables. */
const PAGE_SIZE = 5;

/** The newest first, as the API gives them. */
const casesUpTo = (count: number) =>
  Array.from({ length: count }, (_, index) => caseNumber(count - index));

/** One page of the cases, narrowed like the API does it for Nora. */
function pageOf(cases: readonly CaseSummary[], url: string): CasePage {
  const query = new URL(url).searchParams;
  const status = query.get('status');
  const deskId = query.get('deskId');
  const q = (query.get('q') ?? '').toLowerCase();
  const page = Number(query.get('page') ?? 1);
  const matches = cases.filter(
    (one) =>
      (status === null || one.status === status) &&
      (deskId === null || one.deskId === deskId) &&
      (query.get('mine') !== 'true' || one.owner.id === nora.id) &&
      `${one.id}\n${one.clientName}`.toLowerCase().includes(q),
  );
  return {
    items: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: matches.length,
    page,
    pageSize: PAGE_SIZE,
  };
}

const listOf = (cases: readonly CaseSummary[]) =>
  http.get('/api/cases', ({ request }) => HttpResponse.json(pageOf(cases, request.url)));
const desksAre = (...desks: Desk[]) => http.get('/api/desks', () => HttpResponse.json(desks));

beforeEach(() => server.use(sessionOf(nora), desksAre(quarry, tidewater), listOf(casesUpTo(12))));

async function open(address: string): Promise<void> {
  window.history.replaceState(null, '', address);
  render(<App />);
  // Longer than usual: the first test of the file also waits for everything to start.
  const heading = { level: 1, name: 'Cases' };
  expect(await screen.findByRole('heading', heading, { timeout: 3_000 })).toBeVisible();
}

const main = () => within(screen.getByRole('main'));
const search = () => screen.getByRole('searchbox');
const status = () => screen.getByRole('combobox', { name: 'Status' });
const ownOnly = () => screen.queryByRole('checkbox', { name: 'Only my cases' });
const deskChoice = () => screen.getByRole('combobox', { name: 'Desk' });
const address = () => window.location.pathname + window.location.search;
const saveButton = (name: string | RegExp) => main().findByRole('button', { name });

/** A door that requests wait at until it is opened. */
function door() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open: () => open() };
}

const csv = () =>
  HttpResponse.text('id\n', {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': 'attachment; filename=otc-cases-2027-03-10.csv',
    },
  });

/** jsdom cannot save a file; this counts how often the browser is told to. */
function countSavedFiles() {
  URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => 'blob:test');
  URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
}

it('a new filter starts at the first page', async () => {
  await open('/cases?page=3');
  expect(await main().findByText('12 cases, page 3 of 3')).toBeVisible();

  await userEvent.type(search(), 'ald');
  expect(await main().findByText('6 cases match, page 1 of 2')).toBeVisible();
  expect(address()).toBe('/cases?q=ald');
  act(() => window.history.back());
  expect(await main().findByText('12 cases, page 3 of 3')).toBeVisible();
  expect(address()).toBe('/cases?page=3');
  expect(search()).toHaveValue('');

  await userEvent.selectOptions(status(), 'Settled');
  expect(await main().findByText('6 cases match, page 1 of 2')).toBeVisible();
  expect(address()).toBe('/cases?status=SETTLED');
});

it('an approved case waits for the trade and its settlement', async () => {
  server.use(listOf([{ ...caseNumber(1), status: 'APPROVED' }]));
  await open('/cases');
  expect(await main().findByText('Waiting for the trade and its settlement')).toBeVisible();
});

it('a partly settled case waits for the team', async () => {
  server.use(listOf([{ ...caseNumber(1), status: 'PARTIALLY_SETTLED', settledAmount: '0.01' }]));
  await open('/cases');
  expect(await main().findByText('Waiting for the team to settle the rest')).toBeVisible();
});

const approvedBy = (...names: string[]): CaseSummary['approvals'] =>
  names.map((name) => ({ by: { id: name, name }, at: '2027-03-10T10:00:00.000Z' }));
/** A case of 2,000,000.00 EUR, which needs two approvals. */
const largeCase = (n: number, change: Partial<CaseSummary>): CaseSummary => ({
  ...caseNumber(n),
  amount: '2000000.00',
  approvalsNeeded: 2,
  settledAmount: '0.00',
  ...change,
});
const rowOf = (id: string) => main().findByRole('row', { name: new RegExp(id) });

it('a pending case says who has to act', async () => {
  server.use(
    listOf([
      largeCase(6, { approvals: approvedBy('Noah Vance') }),
      largeCase(4, {}),
      caseNumber(2),
    ]),
  );
  await open('/cases');
  const half = await rowOf('case-0006');
  expect(half).toHaveTextContent('Approved by Noah Vance (1 of 2)');
  expect(within(half).getByText('Waiting for 1 more approver of the team')).toBeVisible();
  for (const [id, words] of [
    ['case-0004', 'Waiting for 2 approvers of the team'],
    ['case-0002', 'Waiting for 1 approver of the team'],
  ] as const)
    expect(within(await rowOf(id)).getByText(words)).toBeVisible();
});

it('what is left comes first, then what is settled and who approved', async () => {
  const approvals = approvedBy('Nadia Berg', 'Noah Vance');
  const settledAmount = '250000.00';
  server.use(listOf([largeCase(1, { status: 'PARTIALLY_SETTLED', approvals, settledAmount })]));
  await open('/cases');
  expect(await rowOf('case-0001')).toHaveTextContent(
    /1,750,000\.00 EUR left\s*250,000\.00 of 2,000,000\.00 EUR settled\s*Approved by Nadia Berg and Noah Vance\s*Waiting for the team to settle the rest/,
  );
});

it('an older approved case misses nothing', async () => {
  server.use(listOf([largeCase(1, { status: 'APPROVED', approvals: approvedBy('Nadia Berg') })]));
  await open('/cases');
  const row = await rowOf('case-0001');
  expect(row).toHaveTextContent('Approved');
  expect(row).not.toHaveTextContent(/approver|\d of \d/);
});

it('a finished case misses nothing and has nothing left', async () => {
  const approvals = approvedBy('Nadia Berg');
  server.use(
    listOf([
      largeCase(3, { status: 'REJECTED', approvals }),
      largeCase(2, { status: 'CANCELLED', approvals }),
      largeCase(1, { status: 'SETTLED', approvals, settledAmount: '2000000.00' }),
    ]),
  );
  await open('/cases');
  for (const [id, words] of [
    ['case-0003', 'Rejected'],
    ['case-0002', 'Cancelled'],
    ['case-0001', 'Settled'],
  ] as const) {
    const row = await rowOf(id);
    expect(row).toHaveTextContent(words);
    expect(row).not.toHaveTextContent(/approver|left|\d of \d/);
  }
});

it('the list names everybody who has approved', async () => {
  const approvals = approvedBy('Nadia Berg', 'Noah Vance');
  server.use(
    listOf([
      largeCase(2, { status: 'APPROVED', approvals }),
      largeCase(1, { status: 'PARTIALLY_SETTLED', approvals, settledAmount: '250000.00' }),
    ]),
  );
  await open('/cases');
  for (const id of ['case-0002', 'case-0001'])
    expect(await rowOf(id)).toHaveTextContent('Approved by Nadia Berg and Noah Vance');
});

const niels = { id: 'user-niels', name: 'Niels Aro' };
const noraLind = { id: nora.id, name: nora.name };

it('the list says whose case it is', async () => {
  server.use(
    listOf([
      { ...caseNumber(3), owner: niels, previousOwners: [noraLind] },
      caseNumber(2),
      { ...caseNumber(1), previousOwners: [noraLind, niels] },
    ]),
  );
  await open('/cases');
  const given = await rowOf('case-0003');
  expect(within(given).getByText('Niels Aro')).toBeVisible();
  expect(within(given).getByText('created by Nora Lind')).toBeVisible();
  for (const id of ['case-0002', 'case-0001']) {
    const row = await rowOf(id);
    expect(row.textContent.match(/Nora Lind/g)).toHaveLength(1);
    expect(row).toHaveTextContent('created it');
    expect(row).not.toHaveTextContent(/created by|Niels/);
  }
  expect(main().getByRole('columnheader', { name: 'Owner' })).toBeVisible();
  expect(main().getByRole('columnheader', { name: 'Created' })).toBeVisible();
});

it('an administrator is not asked for own cases', async () => {
  const asked: string[] = [];
  server.use(
    sessionOf(adam),
    http.get('/api/cases', ({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(pageOf(casesUpTo(12), request.url));
    }),
  );
  const seen = vi.fn<() => void>();
  const watch = new MutationObserver(() => {
    if (/No case|None of your cases|no cases/.test(document.body.textContent)) seen();
  });
  watch.observe(document.body, { childList: true, characterData: true, subtree: true });
  window.history.replaceState(null, '', '/cases?mine=true&status=PENDING&page=2');
  const entries = window.history.length;
  await open('/cases?mine=true&status=PENDING&page=2');
  expect(await main().findByText('6 cases match, page 2 of 2')).toBeVisible();
  await waitFor(() => expect(address()).toBe('/cases?status=PENDING&page=2'));
  expect(window.history.length).toBe(entries);
  expect(ownOnly()).not.toBeInTheDocument();
  expect(asked).toEqual(['?status=PENDING&page=2']);
  watch.disconnect();
  expect(seen).not.toHaveBeenCalled();
});

it('the hint names what the file has', async () => {
  const hint =
    'For a spreadsheet (CSV): all pages of this list, with the fee, the settled amount and the last note of each case';
  await open('/cases');
  expect(await saveButton(/^Save/)).toHaveAccessibleDescription(hint);
  cleanup();
  server.use(sessionOf(adam));
  await open('/cases');
  expect(await saveButton(/^Save/)).toHaveAccessibleDescription(`${hint}, but without its team`);
});

it('leaving the search ends what Back takes away at once', async () => {
  await open('/cases');
  await userEvent.type(search(), '0');
  await userEvent.tab();
  await userEvent.type(search(), '07');
  expect(await main().findByText('1 case matches')).toBeVisible();
  act(() => window.history.back());
  await waitFor(() => expect(search()).toHaveValue('0'));
  expect(address()).toBe('/cases?q=0');
});

it('the last search wins', async () => {
  const slow = door();
  const asked: string[] = [];
  server.use(
    http.get('/api/cases', async ({ request }) => {
      const q = new URL(request.url).searchParams.get('q') ?? '';
      asked.push(q);
      if (q === '1') await slow.opened;
      return HttpResponse.json(pageOf(casesUpTo(12), request.url));
    }),
  );
  await open('/cases');
  await userEvent.type(search(), '1');
  await waitFor(() => expect(asked).toContain('1'));
  await userEvent.type(search(), '2');
  expect(await main().findByText('1 case matches')).toBeVisible();
  slow.open();
  await userEvent.click(search()); // whatever the late answer leads to has happened by then
  expect(main().getByText('1 case matches')).toBeVisible();
  expect(main().getAllByRole('link', { name: /^case-/ })).toHaveLength(1);
});

describe('a broken address is repaired', () => {
  it('wrong values and an unknown desk', async () => {
    const desks = door();
    server.use(
      http.get('/api/desks', async () => {
        await desks.opened;
        return HttpResponse.json([quarry, tidewater]);
      }),
    );
    const seen = vi.fn<() => void>();
    const watch = new MutationObserver(() => {
      if (document.body.textContent.includes('No case matches')) seen();
    });
    watch.observe(document.body, { childList: true, characterData: true, subtree: true });
    await open('/cases?status=NONE&page=-4&deskId=x');
    expect(await main().findByText('Loading the cases…')).toBeVisible();
    expect(main().queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
    desks.open();
    expect(await main().findByText('12 cases, page 1 of 3')).toBeVisible();
    expect(address()).toBe('/cases');
    expect(deskChoice()).toHaveDisplayValue('Every desk');
    expect(status()).toHaveDisplayValue('Every status');
    watch.disconnect();
    expect(seen).not.toHaveBeenCalled();
  });

  it('a choice that is neither yes nor no', async () => {
    const asked: string[] = [];
    server.use(
      http.get('/api/cases', ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(pageOf(casesUpTo(12), request.url));
      }),
    );
    await open('/cases?mine=yes');
    expect(await main().findByText('12 cases, page 1 of 3')).toBeVisible();
    await waitFor(() => expect(address()).toBe('/cases'));
    expect(ownOnly()).not.toBeChecked();
    expect(asked).toEqual(['']);
  });

  it('what is right in it stays', async () => {
    await open('/cases?status=PENDING&status=NONE&deskId=desk-quarry&q=%00alder&page=2');
    expect(await main().findByText('6 cases match, page 2 of 2')).toBeVisible();
    await waitFor(() =>
      expect(address()).toBe('/cases?status=PENDING&deskId=desk-quarry&q=alder&page=2'),
    );
    expect(search()).toHaveValue('alder');
  });
});

describe('an empty list says why', () => {
  it('no case at all', async () => {
    server.use(listOf([]));
    await open('/cases');
    expect(await main().findByText('There are no cases yet')).toBeVisible();
    expect(main().getByRole('link', { name: 'New request' })).toHaveAttribute('href', '/cases/new');
    expect(main().queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
  });

  it('no case at all, for an administrator', async () => {
    server.use(sessionOf(adam), listOf([]));
    await open('/cases');
    expect(await main().findByText('There are no cases yet')).toBeVisible();
    expect(main().getByText(/Traders and approvers create them/)).toBeVisible();
    expect(main().queryByRole('link', { name: 'New request' })).not.toBeInTheDocument();
  });

  it('no match', async () => {
    await open('/cases?q=nobody');
    expect(await main().findByText('No case matches')).toBeVisible();
    expect(main().getByRole('button', { name: 'Clear the filters' })).toBeVisible();
    expect(main().queryByText(/not Mueller/)).not.toBeInTheDocument();
  });

  it('no match for an umlaut written as two letters', async () => {
    await open('/cases?q=Mueller');
    expect(await main().findByText('No case matches')).toBeVisible();
    expect(main().getByText(/Müller or Muller, not Mueller/)).toBeVisible();
  });

  it('no own case is not no case', async () => {
    server.use(listOf(casesUpTo(12).map((one) => ({ ...one, owner: niels }))));
    await open('/cases?mine=true');
    expect(await main().findByText('No case belongs to you')).toBeVisible();
    expect(main().getByText(/Untick “Only my cases” to see every case of your team/)).toBeVisible();
    expect(main().getByText(/until it is handed over/)).toBeVisible();
    expect(ownOnly()).toHaveAccessibleDescription(/without those that you have handed over/);
    expect(main().queryByText(/There are no cases yet|No case matches/)).not.toBeInTheDocument();
    cleanup();

    // Of the even ones, which are pending, some are hers.
    server.use(listOf(casesUpTo(12).filter(({ status: is }) => is === 'PENDING')));
    for (const query of ['mine=true&status=SETTLED', 'mine=true&q=Mueller']) {
      await open(`/cases?${query}`);
      expect(await main().findByText('None of your cases matches')).toBeVisible();
      expect(main().getByText(/untick “Only my cases”/)).toBeVisible();
      expect(main().queryByText('No case belongs to you')).not.toBeInTheDocument();
      expect(main().queryAllByText(/Müller or Muller, not Mueller/)).toHaveLength(
        query.includes('Mueller') ? 1 : 0,
      );
      cleanup();
    }
  });

  it('a filter that fails twice keeps the button in use', async () => {
    await open('/cases');
    expect(await main().findByText('12 cases, page 1 of 3')).toBeVisible();
    server.use(http.get('/api/cases', () => refusal(500, 'INTERNAL_ERROR')));
    await userEvent.selectOptions(status(), 'Settled');
    const again = await main().findByRole('button', { name: 'Try again' });
    await userEvent.click(again);
    await waitFor(() => expect(again).toHaveTextContent('Try again'));
    expect(again).toHaveFocus();
  });

  it('an error', async () => {
    server.use(http.get('/api/cases', () => refusal(500, 'INTERNAL_ERROR', 'It is broken.')));
    await open('/cases');
    const alert = await main().findByRole('alert');
    expect(alert).toHaveTextContent('The cases could not be loaded');
    expect(alert).toHaveTextContent('It is broken.');
    const again = within(alert).getByRole('button', { name: 'Try again' });
    await userEvent.click(again);
    await waitFor(() => expect(again).toHaveTextContent('Try again'));
    expect(again).toHaveFocus();
    server.use(listOf(casesUpTo(2)));
    await userEvent.click(again);
    expect(await main().findByText('2 cases')).toBeVisible();
    expect(main().queryByRole('alert')).not.toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
  });
});

it('the fields follow the address', async () => {
  countSavedFiles();
  const exported: string[] = [];
  server.use(
    http.get('/api/cases/export', ({ request }) => {
      exported.push(new URL(request.url).search);
      return csv();
    }),
  );
  await open('/cases?q=alder&status=PENDING&deskId=desk-quarry');
  const expectNarrowed = async () => {
    expect(await main().findByText('6 cases match, page 1 of 2')).toBeVisible();
    expect(search()).toHaveValue('alder');
    expect(status()).toHaveDisplayValue('Waiting for approval');
    // The desks may arrive after the cases.
    await waitFor(() => expect(deskChoice()).toHaveDisplayValue('Quarry Lane Markets'));
  };
  const expectEverything = async () => {
    expect(await main().findByText('12 cases, page 1 of 3')).toBeVisible();
    expect(search()).toHaveValue('');
    expect(status()).toHaveDisplayValue('Every status');
    expect(deskChoice()).toHaveDisplayValue('Every desk');
  };
  await expectNarrowed();
  const navigation = within(screen.getByRole('navigation', { name: 'Main' }));
  await userEvent.click(navigation.getByRole('link', { name: 'Cases' }));
  await expectEverything();
  await userEvent.click(await saveButton('Save 12 cases as a file'));
  act(() => window.history.back());
  await expectNarrowed();
  await userEvent.click(await saveButton('Save 6 cases as a file'));
  act(() => window.history.forward());
  await expectEverything();
  expect(exported).toEqual(['', '?status=PENDING&deskId=desk-quarry&q=alder']);
});

it('a page past the end leads back', async () => {
  server.use(listOf(casesUpTo(8)));
  await open('/cases?page=9');
  expect(await main().findByText('There is no page 9')).toBeVisible();
  expect(main().queryByText('No case matches')).not.toBeInTheDocument();
  await userEvent.click(main().getByRole('link', { name: 'Go to the last page' }));
  expect(await main().findByText('8 cases, page 2 of 2')).toBeVisible();
  expect(address()).toBe('/cases?page=2');
});

it('the list works without the desks', async () => {
  server.use(http.get('/api/desks', () => refusal(500, 'INTERNAL_ERROR')));
  await open('/cases?deskId=desk-quarry');
  expect(await main().findByText('6 cases match, page 1 of 2')).toBeVisible();
  const alert = await main().findByRole('alert');
  expect(alert).toHaveTextContent('The names of the desks could not be loaded');
  expect(address()).toBe('/cases?deskId=desk-quarry');
  expect(deskChoice()).toHaveValue('desk-quarry');

  server.use(desksAre(quarry, tidewater));
  await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(alert).not.toBeInTheDocument());
  expect(deskChoice()).toHaveDisplayValue('Quarry Lane Markets');
  expect(within(deskChoice()).getByRole('option', { name: 'Tidewater Exchange' })).toBeVisible();
  expect(document.body).not.toHaveFocus();
});

describe('the button counts the list it saves', () => {
  it('never the one before', async () => {
    countSavedFiles();
    const settled = door();
    const exported: string[] = [];
    server.use(
      http.get('/api/cases', async ({ request }) => {
        if (request.url.includes('SETTLED')) await settled.opened;
        return HttpResponse.json(pageOf(casesUpTo(12), request.url));
      }),
      http.get('/api/cases/export', ({ request }) => {
        exported.push(new URL(request.url).search);
        return csv();
      }),
    );
    await open('/cases');
    expect(await saveButton('Save 12 cases as a file')).toBeVisible();
    await userEvent.selectOptions(status(), 'Settled');
    await userEvent.click(await saveButton('Save this list as a file'));
    expect(main().queryByRole('button', { name: /12/ })).not.toBeInTheDocument();
    expect(main().getAllByRole('link', { name: /^case-/ })).toHaveLength(PAGE_SIZE); // the list stays
    expect(main().getByText('Loading the cases…')).toBeVisible();
    // Its links would lead to pages of the next list, counted by the one before.
    expect(main().getByText('Next').closest('[inert]')).not.toBeNull();
    await waitFor(() => expect(exported).toEqual(['?status=SETTLED']));
    settled.open();
    expect(await saveButton('Save 6 cases as a file')).toBeVisible();
  });

  it('a second press fetches no second file', async () => {
    const files = countSavedFiles();
    const answer = door();
    let asked = 0;
    server.use(
      http.get('/api/cases/export', async () => {
        asked += 1;
        await answer.opened;
        return csv();
      }),
    );
    await open('/cases');
    await userEvent.dblClick(await saveButton('Save 12 cases as a file'));
    await userEvent.click(await saveButton('Saving…'));
    answer.open();
    expect(await main().findByText(/otc-cases-2027-03-10-\d{6}\.csv/)).toBeVisible();
    expect(asked).toBe(1);
    expect(files).toHaveBeenCalledTimes(1);
  });
});

it('a failed export saves nothing', async () => {
  const files = countSavedFiles();
  server.use(http.get('/api/cases/export', () => refusal(500, 'INTERNAL_ERROR', 'It is broken.')));
  await open('/cases');
  await userEvent.click(await saveButton('Save 12 cases as a file'));
  const alert = await main().findByRole('alert');
  expect(alert).toHaveTextContent('No file was saved');
  expect(alert).toHaveTextContent('It is broken.');
  expect(files).not.toHaveBeenCalled();
  expect(await saveButton('Save 12 cases as a file')).toHaveFocus();
});

it.each(['q=nobody&status=SETTLED', 'mine=true'])(
  'clearing the filters keeps the focus: %s',
  async (query) => {
    await open(`/cases?${query}`);
    await userEvent.click(await main().findByRole('button', { name: 'Clear the filters' }));
    expect(await main().findByText('12 cases, page 1 of 3')).toBeVisible();
    expect(address()).toBe('/cases');
    expect(search()).toHaveValue('');
    expect(ownOnly()).not.toBeChecked();
    expect(screen.getByRole('main')).toContainElement(document.activeElement as HTMLElement);
  },
);
