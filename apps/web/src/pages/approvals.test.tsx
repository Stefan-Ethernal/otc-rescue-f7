import type { CaseSummary, User } from '@otc/contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app';
import { nadia, nora, refusal, sessionOf, startTestServer } from '../test-server';

const server = startTestServer();

beforeEach(() => window.history.replaceState(null, '', '/approvals'));

function pending(number: number, creator: User = nora): CaseSummary {
  return {
    id: `case-${String(number).padStart(4, '0')}`,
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
    createdBy: { id: creator.id, name: creator.name },
  };
}

/** Lists the cases as the API does, page by page. What is `current` can change between the pages. */
function listOf(current: () => readonly CaseSummary[]) {
  return http.get('/api/cases', ({ request }) => {
    const query = new URL(request.url).searchParams;
    expect(query.get('status')).toBe('PENDING');
    const page = Number(query.get('page') ?? 1);
    const pageSize = Number(query.get('pageSize') ?? 20);
    const all = current();
    const items = all.slice((page - 1) * pageSize, page * pageSize);
    return HttpResponse.json({ items, total: all.length, page, pageSize });
  });
}

const main = () => within(screen.getByRole('main'));
/** The first test of the file also waits for the code of the page. */
async function openApprovals(): Promise<void> {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Approvals' }, { timeout: 5_000 });
}
const numbers = () =>
  main()
    .getAllByRole('link')
    .map((link) => /case-\d+/.exec(link.textContent)?.[0]);
/** Newest first: 101, 100, … 1. */
const many = Array.from({ length: 101 }, (_, index) => pending(101 - index));

describe('approvals shows what waits', () => {
  it('the oldest first, her own apart', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => [pending(3), pending(2, nadia), pending(1)]),
    );
    await openApprovals();
    const waiting = within(await main().findByRole('list', { name: 'Waiting for your decision' }));
    const [oldest, newest] = waiting.getAllByRole('listitem');
    for (const words of [
      '600,000.00 EUR',
      'Copperfield Assets',
      'Quarry Lane Markets',
      '2,400.00 EUR',
      'Nora Lind',
      'Waiting since',
      '10 Mar 2027',
    ])
      expect(oldest).toHaveTextContent(words);
    expect(within(oldest!).getByRole('link')).toHaveAttribute('href', '/cases/case-0001');
    expect(within(newest!).getByRole('link')).toHaveAttribute('href', '/cases/case-0003');

    const own = within(main().getByRole('list', { name: 'Created by you' }));
    expect(own.getAllByRole('link')).toHaveLength(1);
    expect(own.getByRole('link')).toHaveAttribute('href', '/cases/case-0002');
  });

  it('none left has its own text', async () => {
    server.use(sessionOf(nadia));
    await openApprovals();
    expect(await main().findByText('Nothing waits for your decision')).toBeVisible();
    expect(main().getByText(/^New cases that need an approval/)).toBeVisible();
  });
});

describe('approvals reads every page', () => {
  it('the oldest is on top and the navigation counts all', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => many),
    );
    await openApprovals();
    await main().findByRole('list', { name: 'Waiting for your decision' });
    expect(numbers()).toEqual(many.map(({ id }) => id).toReversed());
    expect(screen.getByRole('link', { name: /^Approvals 101 / })).toBeVisible();
  });

  it.each([
    ['one was decided', many.slice(1)],
    ['one was added', [pending(102), ...many]],
  ])('nothing is missing or listed twice when between two pages %s', async (_name, after) => {
    let asked = 0;
    server.use(
      sessionOf(nadia),
      listOf(() => (++asked > 1 ? after : many)),
    );
    await openApprovals();
    await main().findByRole('list', { name: 'Waiting for your decision' });
    expect(numbers()).toEqual(after.map(({ id }) => id).toReversed());
  });
});

describe('a page that cannot load says so', () => {
  it('never that nothing waits, and a failed reload keeps the list', async () => {
    const broken = http.get('/api/cases', () => refusal(500, 'INTERNAL_ERROR', 'It broke.'));
    server.use(sessionOf(nadia), broken);
    await openApprovals();
    expect(await main().findByRole('alert')).toHaveTextContent('cannot be loaded');
    expect(screen.queryByText('Nothing waits for your decision')).not.toBeInTheDocument();

    server.use(listOf(() => [pending(1)]));
    await userEvent.click(main().getByRole('button', { name: 'Try again' }));
    expect(await main().findByRole('link', { name: /case-0001/ })).toBeVisible();

    server.use(broken);
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await main().findByRole('alert')).toHaveTextContent('may be out of date');
    expect(main().getByRole('link', { name: /case-0001/ })).toBeVisible();

    server.use(listOf(() => []));
    await userEvent.click(main().getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(main().queryByRole('alert')).not.toBeInTheDocument());
    expect(main().getByText('Nothing waits for your decision')).toBeVisible();
  });
});
