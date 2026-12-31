import type { CaseSummary, Desk, User } from '@otc/contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app';
import { nadia, nora, refusal, sessionOf, startTestServer } from '../test-server';

const server = startTestServer();

const quarry: Desk = {
  id: 'desk-quarry',
  name: 'Quarry Lane Markets',
  min: '100000.00',
  max: '4000000.00',
  currencies: ['EUR'],
  perimeter: ['FR'],
  feeTiers: [{ upTo: '4000000.00', feePct: '0.40' }],
  hasAgreement: true,
  timezone: 'Europe/Berlin',
  cutoff: '17:00',
  openLimit: '9000000.00',
};

beforeEach(() => {
  window.history.replaceState(null, '', '/approvals');
  server.use(http.get('/api/desks', () => HttpResponse.json([quarry])));
});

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
    owner: { id: creator.id, name: creator.name },
    previousOwners: [],
  };
}

const noah: User = { ...nadia, id: 'user-noah', name: 'Noah Vance' };

/** A case of 2,000,000.00 EUR, which needs two approvals. */
const large = (number: number, creator: User, ...approvers: User[]): CaseSummary => ({
  ...pending(number, creator),
  amount: '2000000.00',
  approvalsNeeded: 2,
  approvals: approvers.map(({ id, name }) => ({
    by: { id, name },
    at: '2027-03-10T10:00:00.000Z',
  })),
});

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

    const own = within(main().getByRole('list', { name: 'Owned by you now or before' }));
    expect(own.getAllByRole('link')).toHaveLength(1);
    expect(own.getByRole('link')).toHaveAttribute('href', '/cases/case-0002');
    expect(
      main().getByText(/No message is sent, so tell the other approvers of your team if/),
    ).toBeVisible();
  });

  it('until when the desk takes trades, on the cards to decide only', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => [pending(2, nadia), pending(1)]),
    );
    await openApprovals();
    const waiting = within(await main().findByRole('list', { name: 'Waiting for your decision' }));
    expect(await waiting.findByText('Takes trades')).toBeVisible();
    expect(waiting.getByText('Monday to Friday before 17:00, Berlin time')).toBeVisible();
    const own = within(main().getByRole('list', { name: 'Owned by you now or before' }));
    expect(own.queryByText('Takes trades')).not.toBeInTheDocument();
  });

  it('the cards stay without the hours when the desks cannot be loaded', async () => {
    const asked = vi.fn<() => void>();
    server.use(
      sessionOf(nadia),
      listOf(() => [pending(1)]),
      http.get('/api/desks', () => {
        asked();
        return refusal(500, 'INTERNAL_ERROR');
      }),
    );
    await openApprovals();
    expect(await main().findByRole('link', { name: 'Decide on case-0001' })).toBeVisible();
    await waitFor(() => expect(asked).toHaveBeenCalled());
    expect(main().queryByText('Takes trades')).not.toBeInTheDocument();
    expect(main().queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a case that is no longer pending is not called approved by her', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => [{ ...large(2, nora, noah), status: 'REJECTED' }, large(1, nora, nadia)]),
    );
    await openApprovals();
    await main().findByRole('list', { name: 'Approved by you' });
    expect(numbers()).toEqual(['case-0001']);
  });

  it('none left has its own text', async () => {
    server.use(sessionOf(nadia));
    await openApprovals();
    expect(await main().findByText('Nothing waits for your decision')).toBeVisible();
    expect(main().getByText(/^New cases that need an approval/)).toBeVisible();
  });
});

describe('a case that needs two approvals', () => {
  const itemOf = (id: string) =>
    main()
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes(id));

  it('only the last approval is called the last', async () => {
    server.use(
      sessionOf(noah),
      listOf(() => [large(3, nora, nadia), large(2, nora), pending(1)]),
    );
    await openApprovals();
    await main().findByRole('list', { name: 'Waiting for your decision' });
    expect(itemOf('case-0001')).toHaveTextContent('Your approval is enough');
    expect(itemOf('case-0002')).toHaveTextContent(
      'No approval yet. After yours, one more approver has to approve before the trade can go ahead.',
    );
    expect(itemOf('case-0002')).not.toHaveTextContent(/last|enough/);
    expect(itemOf('case-0003')).toHaveTextContent(
      'Approved by Nadia Berg (1 of 2). Yours is the last approval needed.',
    );
  });

  it('an approved case is no longer hers to decide', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => [large(1, nora, nadia)]),
    );
    await openApprovals();
    const nothing = await main().findByText('Nothing waits for your decision');
    const approved = main().getByRole('list', { name: 'Approved by you' });
    expect(nothing.compareDocumentPosition(approved)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(approved).getByRole('link')).toHaveAccessibleName('Open case-0001');
    expect(approved).toHaveTextContent(
      'Approved by you (1 of 2). One more approval is needed, from an approver other than you and Nora Lind, who created it.',
    );
    expect(screen.getByRole('link', { name: 'Approvals' })).toBeVisible();
  });

  it('each of her own cases says who is missing', async () => {
    server.use(
      sessionOf(nadia),
      listOf(() => [large(3, nadia, noah), large(2, nadia), pending(1, nadia)]),
    );
    await openApprovals();
    const own = within(await main().findByRole('list', { name: 'Owned by you now or before' }));
    const [one, two, half] = own.getAllByRole('listitem');
    expect(one).toHaveTextContent('Another approver of your team has to approve.');
    expect(two).toHaveTextContent(
      'This needs two approvers besides you, so at least three in your team. With fewer, the case waits.',
    );
    expect(half).toHaveTextContent(
      'Approved by Noah Vance (1 of 2). One more approval is needed, from an approver other than you and Noah Vance.',
    );
  });
});

/** The case after each of `receivers` has got it, one after the other. */
function handedOver(c: CaseSummary, ...receivers: User[]): CaseSummary {
  const owners = [c.owner, ...receivers.map(({ id, name }) => ({ id, name }))];
  return { ...c, owner: owners.at(-1)!, previousOwners: owners.slice(0, -1) };
}
const niels: User = { ...nora, id: 'user-niels', name: 'Niels Aro' };
const OWNED = 'Owned by you now or before';

it('approvals asks nobody who has owned the case', async () => {
  server.use(
    sessionOf(nadia),
    listOf(() => [
      handedOver(pending(6), niels),
      pending(5),
      handedOver(large(4, nora), nadia),
      handedOver(pending(3), nadia),
      handedOver(pending(2), nadia, niels),
      handedOver(pending(1, nadia), nora),
    ]),
  );
  await openApprovals();
  const waiting = await main().findByRole('list', { name: 'Waiting for your decision' });
  const [plain, given] = within(waiting).getAllByRole('listitem');
  expect(within(waiting).getAllByRole('listitem')).toHaveLength(2);
  expect(plain).toHaveTextContent(/case-0005/);
  expect(plain).toHaveTextContent(/Owner and creatorNora Lind/);
  expect(plain).not.toHaveTextContent('Created by');
  expect(given).toHaveTextContent(/case-0006/);
  expect(given).toHaveTextContent(/OwnerNiels Aro/);
  expect(given).toHaveTextContent(/Created byNora Lind/);
  expect(screen.getByRole('link', { name: 'Approvals 2 waiting for your decision' })).toBeVisible();

  const owned = main().getByRole('list', { name: OWNED });
  const items = within(owned).getAllByRole('listitem');
  expect(items.map((item) => /case-\d+/.exec(item.textContent)?.[0])).toEqual([
    'case-0001',
    'case-0002',
    'case-0003',
    'case-0004',
  ]);
  expect(owned).not.toHaveTextContent(/Your approval is enough|After yours|Decide on/);
  for (const [index, facts] of [
    /OwnerNora LindCreated byNadia Berg/,
    /OwnerNiels AroCreated byNora Lind/,
    /OwnerNadia BergCreated byNora Lind/,
    /OwnerNadia BergCreated byNora Lind/,
  ].entries())
    expect(items[index]).toHaveTextContent(facts);
});

describe('the second approver is somebody without a part in it', () => {
  const NEITHER = 'from an approver who has neither owned nor approved the case: not from';
  it.each<[string, User, CaseSummary, string]>([
    [
      'after her approval',
      nadia,
      handedOver(large(1, nora, nadia), niels),
      `Approved by you (1 of 2). One more approval is needed, ${NEITHER} you, Nora Lind or Niels Aro. If there is none, the case waits.`,
    ],
    [
      'when somebody else approved the case she received',
      nadia,
      handedOver(large(1, nora, noah), nadia),
      `Approved by Noah Vance (1 of 2). One more approval is needed, ${NEITHER} you, Nora Lind or Noah Vance. If there is none, the case waits.`,
    ],
    [
      'when the owner had it before',
      nadia,
      handedOver(large(1, nora, nadia), niels, nora),
      `One more approval is needed, ${NEITHER} you, Nora Lind or Niels Aro. If`,
    ],
    [
      'when she owned it twice',
      nadia,
      handedOver(large(1, nadia, noah), nora, nadia, niels),
      `One more approval is needed, ${NEITHER} you, Nora Lind, Niels Aro or Noah Vance. If`,
    ],
    [
      'of one, for the creator',
      nadia,
      handedOver(pending(1, nadia), noah),
      'One approval is needed, from an approver who has never owned the case: not from you or Noah Vance. If there is none, the case waits.',
    ],
    [
      'of one, for the owner',
      noah,
      handedOver(pending(1, nadia), noah),
      'One approval is needed, from an approver who has never owned the case: not from you or Nadia Berg. If there is none, the case waits.',
    ],
    [
      'of two, for the creator',
      nadia,
      handedOver(large(1, nadia), noah),
      'Two approvals are needed, from two approvers who have never owned the case: not from you or Noah Vance. With fewer, the case waits.',
    ],
    [
      'of two, for the owner',
      noah,
      handedOver(large(1, nadia), noah),
      'Two approvals are needed, from two approvers who have never owned the case: not from you or Nadia Berg. With fewer, the case waits.',
    ],
  ])('%s', async (_name, reader, c, words) => {
    server.use(
      sessionOf(reader),
      listOf(() => [c]),
    );
    await openApprovals();
    const item = await main().findByRole('listitem');
    expect(item).toHaveTextContent(words);
    expect(item).not.toHaveTextContent('at least three in your team');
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
