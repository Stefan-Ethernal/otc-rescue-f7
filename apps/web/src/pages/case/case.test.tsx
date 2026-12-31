import type {
  Case,
  CaseEvent,
  CaseEventType,
  CaseStatus,
  Client,
  Desk,
  Person,
  TeamMember,
  User,
} from '@otc/contract';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoment } from '../../lib/format';
import { App } from '../../app';
import { adam, nadia, nora, refusal, sessionOf, startTestServer } from '../../test-server';

const server = startTestServer();

const niels: User = { ...nora, id: 'user-niels', name: 'Niels Aro' };
const noah: User = { ...nadia, id: 'user-noah', name: 'Noah Vance' };

const copperfield: Client = {
  id: 'client-03',
  name: 'Copperfield Assets',
  jurisdiction: 'FR',
  consentExpiresOn: '2028-06-30',
  teamId: 'team-north',
  consentValid: true,
};
const quarry: Desk = {
  id: 'desk-quarry',
  name: 'Quarry Lane Markets',
  min: '100000.00',
  max: '4000000.00',
  currencies: ['EUR', 'USD', 'CHF'],
  perimeter: ['DE', 'FR', 'NL', 'CH'],
  feeTiers: [{ upTo: '4000000.00', feePct: '0.40' }],
  hasAgreement: true,
  timezone: 'Europe/Berlin',
  cutoff: '17:00',
  openLimit: '500000000.00',
};

function event(type: CaseEventType, by: User, note: string | null = null, hour = 9): CaseEvent {
  const at = `2027-03-10T${String(hour).padStart(2, '0')}:00:00.000Z`;
  return { type, at, by: { id: by.id, name: by.name }, note };
}

/** A handover also has a receiver, which the API tells only by the owners of the case. */
interface HandoverEvent extends CaseEvent {
  to: Person;
}
function handover(by: User, to: User, note: string | null = null, hour = 11): HandoverEvent {
  return { ...event('HANDED_OVER', by, note, hour), to: { id: to.id, name: to.name } };
}
const isHandover = (e: CaseEvent): e is HandoverEvent => 'to' in e;

/** A case of the creator to which these things have happened since. */
function caseOf(creator: User, ...since: CaseEvent[]): Case {
  const created = event('CREATED', creator);
  const last = since.findLast((e) => !isHandover(e));
  const previousOwners = [created.by, ...since.filter(isHandover).map(({ to }) => to)];
  const owner = previousOwners.pop()!;
  return {
    id: 'case-0001',
    status: (last?.type as CaseStatus | undefined) ?? 'PENDING',
    teamId: 'team-north',
    clientId: 'client-03',
    clientName: 'Copperfield Assets',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000.00',
    approvalsNeeded: 1,
    approvals: since.filter(({ type }) => type === 'APPROVED').map(({ by, at }) => ({ by, at })),
    settledAmount: last?.type === 'SETTLED' ? '600000.00' : '0.00',
    settlements: since
      .filter(({ type }) => type === 'SETTLED')
      .map(({ at, by, note }) => ({ amount: '600000.00', reference: note ?? '', at, by })),
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets',
    feePct: '0.40',
    feeAmount: '2400.00',
    createdAt: created.at,
    createdBy: created.by,
    owner,
    previousOwners,
    events: [created, ...since],
  };
}

/** Something that has happened to a case; a settlement has an amount. */
interface Deed {
  event: CaseEvent;
  amount?: string;
}

const approvedBy = (by: User, hour = 10): Deed => ({ event: event('APPROVED', by, null, hour) });
const settledBy = (by: User, amount: string, reference: string, hour = 12): Deed => ({
  event: event('SETTLED', by, reference, hour),
  amount,
});

/** Nora's case of this amount, as the API would answer it after these deeds. */
function caseWith(amount: string, ...deeds: Deed[]): Case {
  const cents = (money: string) => Number(money.replace('.', ''));
  const settlements = deeds.flatMap(({ event: { at, by, note }, amount: part }) =>
    part === undefined ? [] : [{ amount: part, reference: note ?? '', at, by }],
  );
  const settled = settlements.reduce((sum, part) => sum + cents(part.amount), 0);
  const base = caseOf(nora, ...deeds.map((deed) => deed.event));
  const approvalsNeeded = cents(amount) > 150_000_000 ? 2 : cents(amount) > 50_000_000 ? 1 : 0;
  const statusOf = (): CaseStatus => {
    const end = base.events.find(({ type }) => type === 'REJECTED' || type === 'CANCELLED');
    if (end) return end.type as CaseStatus;
    if (settled > 0) return settled === cents(amount) ? 'SETTLED' : 'PARTIALLY_SETTLED';
    return base.approvals.length < approvalsNeeded ? 'PENDING' : 'APPROVED';
  };
  return {
    ...base,
    status: statusOf(),
    amount,
    approvalsNeeded,
    settledAmount: (settled / 100).toFixed(2),
    settlements,
  };
}

const PATH = '/api/cases/case-0001';
const answerCase = (c: Case) => http.get(PATH, () => HttpResponse.json(c));
const noCase = () => http.get(PATH, () => refusal(500, 'INTERNAL_ERROR', 'It broke.'));

/** For an approver who may also take the case over. */
const TAKE = 'Hand over or take over';

const team: TeamMember[] = [nadia, niels, noah, nora].map(({ id, name, role }) => ({
  id,
  name,
  role,
}));
const answerTeam = (members: TeamMember[] = team) =>
  http.get('/api/team', () => HttpResponse.json(members));

/** The first test of the file also waits for the code of the page. */
const findHistory = () => screen.findByRole('list', { name: 'History' }, { timeout: 5_000 });

/** Opens the page of the case as this person and waits until it is there. */
async function open(person: User, c: Case): Promise<void> {
  server.use(
    sessionOf(person),
    answerCase(c),
    http.get('/api/desks', () => HttpResponse.json([quarry])),
    http.get('/api/clients', () => HttpResponse.json([copperfield])),
    answerTeam(),
  );
  render(<App />);
  await findHistory();
}

const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('dialog');
const inDialog = () => within(dialog());
const history = () => screen.getByRole('list', { name: 'History' });
const main = () => within(screen.getByRole('main'));
const settlements = () => within(screen.getByRole('list', { name: 'Settlements' }));
const comeBack = () => act(() => void window.dispatchEvent(new Event('focus')));

async function paste(label: RegExp, text: string): Promise<void> {
  await userEvent.click(inDialog().getByLabelText(label));
  await userEvent.paste(text);
}

beforeEach(() => {
  window.history.replaceState(null, '', '/cases/case-0001');
  // jsdom has the element, but not these methods.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

describe('the history is complete', () => {
  it.each([
    [
      'settled',
      [event('APPROVED', nadia, null, 10), event('SETTLED', niels, 'REF 1\nsecond line', 11)],
      [/Nora Lind created/, /Nadia Berg approved/, /Niels Aro settled.*REF 1\nsecond line/s],
    ],
    [
      'rejected',
      [event('REJECTED', nadia, 'Too large.', 10)],
      [/Nora Lind created/, /Nadia Berg rejected.*Too large\./s],
    ],
    [
      'cancelled',
      [event('APPROVED', nadia, null, 10), event('CANCELLED', nora, null, 11)],
      [/Nora Lind created/, /Nadia Berg approved/, /Nora Lind cancelled/],
    ],
  ])('%s', async (_name, since, expected) => {
    await open(nora, caseOf(nora, ...since));
    const entries = within(history()).getAllByRole('listitem');
    expect(entries).toHaveLength(expected.length);
    entries.forEach((entry, index) => {
      expect(entry.textContent).toMatch(expected[index]!);
      expect(entry.textContent).toMatch(/10 Mar 2027/);
    });
    expect(main().queryByRole('button')).not.toBeInTheDocument();
  });

  it('with both approvals, each once', async () => {
    const complain = vi.spyOn(console, 'error');
    const approvals = [event('APPROVED', nadia, null, 10), event('APPROVED', noah, null, 11)];
    await open(nora, { ...caseOf(nora, ...approvals), approvalsNeeded: 2 });
    expect(
      within(history())
        .getAllByRole('listitem')
        .map((entry) => entry.querySelector('p')?.textContent),
    ).toEqual([
      'Nora Lind created the case',
      'Nadia Berg gave the first of two approvals',
      'Noah Vance gave the second of two approvals',
    ]);
    expect(complain).not.toHaveBeenCalled(); // React complains about two entries with one key
  });

  it('with both approvals and three settlements, each with its amount and reference', async () => {
    const complain = vi.spyOn(console, 'error');
    await open(
      nora,
      caseWith(
        '2000000.00',
        approvedBy(nadia, 10),
        approvedBy(noah, 11),
        settledBy(niels, '150000.00', 'REF-1', 12),
        settledBy(niels, '150000.00', 'REF-1', 13),
        settledBy(nora, '1700000.00', 'REF-3', 14),
      ),
    );
    const entries = within(history()).getAllByRole('listitem');
    expect(entries.map((entry) => entry.querySelector('p')?.textContent)).toEqual([
      'Nora Lind created the case',
      'Nadia Berg gave the first of two approvals',
      'Noah Vance gave the second of two approvals',
      'Niels Aro settled 150,000.00 EUR of the case',
      'Niels Aro settled 150,000.00 EUR of the case',
      'Nora Lind settled the rest of the case, 1,700,000.00 EUR',
    ]);
    expect(entries[3]).toHaveTextContent('Reference: REF-1');
    expect(entries[5]).toHaveTextContent('Reference: REF-3');
    expect(screen.getAllByRole('list', { name: 'Settlements' })).toHaveLength(1);
    expect(settlements().getAllByRole('listitem')).toHaveLength(3);
    expect(complain).not.toHaveBeenCalled();
  });

  it('a handover in the history can be read', async () => {
    await open(nora, caseWith('600000.00', { event: handover(nora, niels, 'Back on Monday') }));
    const entry = within(history()).getAllByRole('listitem')[1]!;
    expect(
      within(entry).getByText('Nora Lind handed the case over to Niels Aro', { exact: true }),
    ).toBeVisible();
    expect(entry).toHaveTextContent('Note: Back on Monday');
    expect(entry).not.toHaveTextContent('Reason');
  });

  it('with handovers between approvals and parts, there and back again', async () => {
    const c = caseWith(
      '2000000.00',
      approvedBy(nadia, 9),
      { event: handover(nora, niels, 'On holiday', 10) },
      approvedBy(noah, 10),
      { event: handover(niels, nora, null, 11) },
      settledBy(niels, '150000.00', 'REF-1', 12),
      { event: handover(nadia, niels, null, 13) },
      { event: handover(nadia, nadia, null, 14) },
    );
    expect(c.status).toBe('PARTIALLY_SETTLED');
    await open(adam, c);
    const entries = within(history()).getAllByRole('listitem');
    expect(entries.map((entry) => entry.querySelector('p')?.textContent)).toEqual([
      'Nora Lind created the case',
      'Nadia Berg gave the first of two approvals',
      'Nora Lind handed the case over to Niels Aro',
      'Noah Vance gave the second of two approvals',
      'Niels Aro handed the case over to Nora Lind',
      'Niels Aro settled 150,000.00 EUR of the case',
      'Nadia Berg handed the case over from Nora Lind to Niels Aro',
      'Nadia Berg took the case over from Niels Aro',
    ]);
    expect(entries[2]).toHaveTextContent('Note: On holiday');
    expect(entries[5]).toHaveTextContent('Reference: REF-1');
  });

  it.each<[string, 0 | 1 | 2, CaseStatus, CaseEvent[], string]>([
    ['one is needed', 1, 'APPROVED', [], 'approved the case'],
    ['the second is missing', 2, 'PENDING', [], 'gave the first of two approvals'],
    [
      // Only a pending case can be rejected, so this one was never approved with one approval.
      'rejected before the second',
      2,
      'REJECTED',
      [event('REJECTED', noah, 'Too large.', 11)],
      'gave the first of two approvals',
    ],
    ['older, approved with one', 2, 'APPROVED', [], 'approved the case'],
    [
      'older, partly settled',
      2,
      'PARTIALLY_SETTLED',
      [event('SETTLED', niels, 'REF 1', 11)],
      'approved the case',
    ],
    ['older, settled', 2, 'SETTLED', [event('SETTLED', niels, 'REF 1', 11)], 'approved the case'],
    [
      'cancelled, older or before the second',
      2,
      'CANCELLED',
      [event('CANCELLED', nora, null, 11)],
      'gave one approval',
    ],
  ])('one approval, %s', async (_name, approvalsNeeded, status, since, words) => {
    const approval = event('APPROVED', nadia, null, 10);
    await open(nora, { ...caseOf(nora, approval, ...since), status, approvalsNeeded });
    const entry = within(history()).getAllByRole('listitem')[1]!;
    expect(within(entry).getByText(`Nadia Berg ${words}`)).toBeVisible();
  });
});

describe('only possible actions are offered', () => {
  it('to an approver who does not own it', async () => {
    await open(nadia, caseOf(nora));
    expect(
      main()
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Approve', 'Reject', 'Cancel the case', TAKE]);
  });

  it('to a trader of the team: who has to act instead', async () => {
    await open(niels, caseOf(nora));
    expect(main().queryByRole('button')).not.toBeInTheDocument();
    expect(main().getByText(/Only Nora Lind, who owns it, or an approver/)).toBeVisible();
  });

  it('for a partly settled case: nobody can cancel it any more', async () => {
    await open(nadia, caseWith('400000.00', settledBy(niels, '150000.00', 'REF-1')));
    expect(
      main()
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Settle', TAKE]);
    expect(main().getByText(/nobody can cancel this case any more/)).toBeVisible();
    expect(main().queryByText(/only be settled further/)).not.toBeInTheDocument();
  });

  it('for a case that was handed over: its old owner reads who acts now', async () => {
    await open(nora, caseOf(nora, event('APPROVED', nadia, null, 10), handover(nora, niels)));
    expect(
      main()
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Settle']);
    expect(main().getByText(/Only Niels Aro, who owns it, or an approver/)).toBeVisible();
    expect(main().getByText('Owner').parentElement).toHaveTextContent('Niels Aro');
    expect(main().getByText('Created by').parentElement).toHaveTextContent('Nora Lind');
  });
});

describe('an approver is told about their own case', () => {
  it('that needs one approval', async () => {
    await open(nadia, caseOf(nadia));
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    expect(main().getByText(/You own this case, so another approver/)).toBeVisible();
  });

  it('that has one of two approvals, and waits until the team has another approver', async () => {
    const own = { id: nadia.id, name: nadia.name };
    await open(nadia, { ...caseWith('2000000.00', approvedBy(noah)), createdBy: own, owner: own });
    expect(
      main().getByRole('heading', { name: 'Next: another approver of team North decides' }),
    ).toBeVisible();
    expect(main().getByText(/the case waits until it has one/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });
});

it('a partly settled case says who settles the rest', async () => {
  await open(nora, {
    ...caseOf(nora, event('APPROVED', nadia)),
    status: 'PARTIALLY_SETTLED',
    settledAmount: '100000.00',
  });
  expect(
    main().getByText(
      'Next: team North settles the rest, 500,000.00 EUR, with Quarry Lane Markets and records it here',
    ),
  ).toBeVisible();
});

describe('settling says what it settles', () => {
  it('all that is left of a partly settled case, and how much that is', async () => {
    await open(nora, {
      ...caseOf(nora, event('APPROVED', nadia)),
      status: 'PARTIALLY_SETTLED',
      settledAmount: '150000.50',
    });
    expect(
      main().getByText(
        'Choose this when the desk has settled all or a part of the rest, 449,999.50 EUR, and you have its reference. This only records it: no money is moved here.',
      ),
    ).toBeVisible();
    await userEvent.click(button('Settle'));
    expect(
      inDialog().getByText(
        'You record that all that is left, 449,999.50 EUR, is settled. This is final: afterwards nobody can change or cancel the case.',
      ),
    ).toBeVisible();
  });

  it('the trade of an approved case', async () => {
    await open(nora, caseOf(nora, event('APPROVED', nadia)));
    expect(
      main().getByText(
        'Choose this when the desk has settled all or a part of the trade and you have its reference. This only records it: no money is moved here.',
      ),
    ).toBeVisible();
    await userEvent.click(button('Settle'));
    expect(
      inDialog().getByText(
        'You record that the whole trade with Quarry Lane Markets, 600,000.00 EUR, is settled. This is final: afterwards nobody can change or cancel the case.',
      ),
    ).toBeVisible();
  });
});

it('an approver learns until when an approved case can be cancelled', async () => {
  await open(nadia, caseOf(nora));
  await userEvent.click(button('Approve'));
  expect(dialog()).toHaveTextContent(
    'You cannot take your approval back. Until something is settled, you, another approver or Nora Lind, who owns it, can still cancel the case.',
  );
});

it('the hours and the limit of the desk are there to decide by', async () => {
  await open(nadia, caseOf(nora));
  await main().findByText('France');
  expect(main().getByText('Limit for open cases').parentElement).toHaveTextContent(
    '500,000,000.00 EUR, both teams together',
  );
  await userEvent.click(button('Approve'));
  expect(inDialog().getByText('Takes trades').parentElement).toHaveTextContent(
    'Monday to Friday before 17:00, Berlin time',
  );
});

describe('the words beside a button say what it does', () => {
  it.each<[string, User, Case, string, string]>([
    ['the only approval', nadia, caseOf(nora), 'Approve', 'After it, the trade may go ahead.'],
    [
      'the first of two',
      nadia,
      caseWith('2000000.00'),
      'Approve',
      'Yours is the first of two approvals. After it, the trade still waits for another approver.',
    ],
    [
      'the last of two',
      noah,
      caseWith('2000000.00', approvedBy(nadia)),
      'Approve',
      'Yours is the last of two approvals. After it, the trade may go ahead.',
    ],
    [
      'a rejection',
      nadia,
      caseOf(nora),
      'Reject',
      'Choose this if the trade must not go ahead. You give a reason. It ends the case for good.',
    ],
    [
      'a cancellation',
      nora,
      caseOf(nora),
      'Cancel the case',
      'Choose this if the trade is no longer wanted. It ends the case for good.',
    ],
  ])('%s', async (_name, person, c, name, words) => {
    await open(person, c);
    expect(button(name).parentElement).toHaveTextContent(`${name}${words}`);
  });
});

it('an administrator only looks', async () => {
  await open(adam, caseOf(nora));
  expect(main().queryByRole('button')).not.toBeInTheDocument();
  expect(main().getByText(/As an administrator you can only look/)).toBeVisible();
  await waitFor(() => expect(main().getByText('France')).toBeVisible());
});

describe('an approval that is not possible says why', () => {
  it('every reason in words, and the case is still pending', async () => {
    await open(nadia, caseOf(nora));
    await main().findByText('France');
    expect(main().getByText('Monday to Friday before 17:00, Berlin time')).toBeVisible();
    const details = { reasons: ['PAST_CUTOFF', 'OPEN_LIMIT_REACHED'] };
    server.use(
      http.post(`${PATH}/approve`, () =>
        HttpResponse.json(
          { code: 'DESK_INELIGIBLE', message: 'The desk cannot.', details },
          { status: 422 },
        ),
      ),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    const alert = await inDialog().findByRole('alert');
    expect(alert).toHaveTextContent('Not approved');
    expect(alert).toHaveTextContent(/before 17:00, Berlin time/);
    expect(alert).toHaveTextContent(/exceed its limit of 500,000,000\.00 EUR/);
    expect(alert).toHaveTextContent('still waiting for approval');

    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button('Approve')).toBeVisible();
  });
});

describe('a case works without clients and desks', () => {
  it('the missing facts are named, and the refusal shows the message of the API', async () => {
    server.use(
      sessionOf(nadia),
      answerCase(caseOf(nora)),
      http.get('/api/desks', () => refusal(500, 'INTERNAL_ERROR')),
      http.get('/api/clients', () => refusal(500, 'INTERNAL_ERROR')),
      http.post(`${PATH}/approve`, () =>
        HttpResponse.json(
          {
            code: 'DESK_INELIGIBLE',
            message: 'Quarry Lane Markets cannot take this trade now.',
            details: { reasons: ['PAST_CUTOFF'] },
          },
          { status: 422 },
        ),
      ),
    );
    render(<App />);
    await findHistory();
    expect(await main().findByText(/consent.*could not be loaded/i)).toBeVisible();
    expect(main().getByText(/hours.*could not be loaded/i)).toBeVisible();
    expect(within(history()).getByText(/Nora Lind created/)).toBeVisible();
    await userEvent.click(button('Approve'));
    expect(inDialog().getByText('Consent to trade').parentElement).toHaveTextContent(
      'Not known now',
    );
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    expect(await inDialog().findByRole('alert')).toHaveTextContent(
      'Quarry Lane Markets cannot take this trade now.',
    );
  });
});

describe('what was typed is not lost', () => {
  it.each([
    [
      'reject',
      nadia,
      caseOf(nora),
      'Reject',
      'Reject the case',
      /^Reason/,
      'Enter the reason',
      async () => {
        expect(await inDialog().findByRole('alert')).toHaveTextContent('OTC Rescue did not answer');
        expect(inDialog().getByLabelText(/^Reason/)).toHaveValue('What I typed');
      },
    ],
    [
      'settle',
      nora,
      caseOf(nora, event('APPROVED', nadia)),
      'Settle',
      'Settle the case: 600,000.00 EUR',
      /^Reference/,
      'Enter the reference',
      // A settlement is not offered again before the case has been looked at.
      async () => {
        const title = await main().findByText('Your settlement is not in the case so far');
        const notice = title.closest('[role=alert]');
        expect(notice).toHaveTextContent('600,000.00 EUR');
        expect(notice).toHaveTextContent('What I typed');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      },
    ],
  ])('%s', async (path, person, c, name, submit, label, missing, expectKept) => {
    const sent = vi.fn<(body: unknown) => void>();
    await open(person, c);
    server.use(
      http.post(`${PATH}/${path}`, async ({ request }) => {
        sent(await request.json());
        return HttpResponse.error();
      }),
    );
    await userEvent.click(button(name));
    const send = () => userEvent.click(inDialog().getByRole('button', { name: submit }));
    const field = () => inDialog().getByLabelText(label);
    await send();
    expect(field()).toHaveAccessibleDescription(new RegExp(missing));
    expect(field()).toHaveFocus();
    await userEvent.type(field(), '   ');
    await send();
    expect(field()).toHaveValue('   ');
    expect(field()).toBeInvalid();

    await userEvent.clear(field());
    await paste(label, 'x'.repeat(503));
    await send();
    expect(field()).toHaveAccessibleDescription(/3 characters too many/);
    expect(field()).toHaveValue('x'.repeat(503));
    expect(sent).not.toHaveBeenCalled();

    await userEvent.clear(field());
    await paste(label, 'What I typed');
    await send();
    await expectKept();
    expect(sent).toHaveBeenCalledTimes(1);
  });
});

it('the counter counts like the API', async () => {
  const text = '🙂'.repeat(500);
  const sent = vi.fn<(body: unknown) => void>();
  await open(nadia, caseOf(nora));
  server.use(
    http.post(`${PATH}/reject`, async ({ request }) => {
      sent(await request.json());
      return HttpResponse.json(caseOf(nora, event('REJECTED', nadia, text)));
    }),
  );
  await userEvent.click(button('Reject'));
  await paste(/^Reason/, `${text}🙂`);
  await userEvent.click(inDialog().getByRole('button', { name: 'Reject the case' }));
  expect(inDialog().getByLabelText(/^Reason/)).toBeInvalid();
  expect(sent).not.toHaveBeenCalled();

  await userEvent.clear(inDialog().getByLabelText(/^Reason/));
  await paste(/^Reason/, text);
  expect(inDialog().getByText(/500 of 500 characters/)).toBeVisible();
  await userEvent.click(inDialog().getByRole('button', { name: 'Reject the case' }));
  expect(await main().findByText('You rejected the case')).toBeVisible();
  expect(sent).toHaveBeenCalledExactlyOnceWith({ reason: text });
});

describe('a lost answer to an action shows the truth', () => {
  it('when it is repeated', async () => {
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, () => HttpResponse.error()),
      noCase(),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    expect(await inDialog().findByRole('alert')).toHaveTextContent('may have been approved');

    server.use(
      http.post(`${PATH}/approve`, () => refusal(409, 'INVALID_STATE', 'Already approved.')),
      answerCase(caseOf(nora, event('APPROVED', nadia))),
    );
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    expect(await main().findByText('You approved the case')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(history()).getByText(/Nadia Berg approved/)).toBeVisible();
    expect(button('Settle')).toBeVisible();
  });

  it('at once, when the case can be loaded', async () => {
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, () => HttpResponse.error()),
      answerCase(caseOf(nora, event('APPROVED', nadia))),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    expect(await main().findByText('You approved the case')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('an unclear action is not shown as undone', () => {
  it('the dialog is closed instead of repeated', async () => {
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, () => HttpResponse.error()),
      noCase(),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    await inDialog().findByRole('alert');
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    expect(
      await main().findByText('It is not certain whether the case was approved'),
    ).toBeVisible();

    server.use(answerCase(caseOf(nora, event('APPROVED', nadia))));
    await userEvent.click(button('Try again'));
    expect(await main().findByText('You approved the case')).toBeVisible();
  });

  it('the case is as it was: she is told that nothing has arrived', async () => {
    await open(nadia, caseOf(nora));
    server.use(http.post(`${PATH}/approve`, () => HttpResponse.error()));
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    await inDialog().findByRole('alert');
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    expect(await main().findByText('The case has not been approved so far')).toBeVisible();
    expect(button('Approve')).toBeVisible();
  });

  it('loading the case after a 409 fails too', async () => {
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, () => refusal(409, 'INVALID_STATE', 'Already rejected.')),
      noCase(),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    expect(await main().findByText('The case has changed, but cannot be loaded')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    server.use(answerCase(caseOf(nora, event('REJECTED', noah, 'No.'))));
    await userEvent.click(button('Try again'));
    expect(await main().findByText('You did not approve the case')).toBeVisible();
    expect(main().getByRole('alert')).toHaveTextContent('Noah Vance rejected it');
  });
});

describe('news does not hide an unclear action', () => {
  const approval = event('APPROVED', nadia);

  it.each([
    [
      'the answer is lost',
      () => HttpResponse.error(),
      'It is not certain whether the case was cancelled',
    ],
    [
      'the answer is a 409',
      () => refusal(409, 'INVALID_STATE', 'It has changed.'),
      'The case has changed, but cannot be loaded',
    ],
  ])('%s', async (_name, answer, title) => {
    await open(nora, caseOf(nora));
    await userEvent.click(button('Cancel the case'));
    server.use(answerCase(caseOf(nora, approval)));
    comeBack();
    await inDialog().findByText(/Nadia Berg approved it in the meantime/);
    server.use(http.post(`${PATH}/cancel`, answer), noCase());
    await userEvent.click(inDialog().getByRole('button', { name: 'Cancel the case' }));
    if (title.startsWith('It is not certain')) {
      await inDialog().findByText(/may have been cancelled/);
      await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    }

    const notice = (await main().findByText(title)).closest('[role=alert]');
    expect(notice).toHaveTextContent('not certain');
    expect(notice).toHaveTextContent('Nadia Berg approved it');
    expect(main().getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(/You did not cancel|has not been cancelled/)).not.toBeInTheDocument();

    server.use(answerCase(caseOf(nora, approval, event('CANCELLED', nora))));
    await userEvent.click(button('Try again'));
    expect(await main().findByText('You cancelled the case')).toBeVisible();
  });
});

describe('text in the address is not shown', () => {
  it.each([
    ['not found', () => refusal(404, 'NOT_FOUND'), 'Case not found'],
    ['not loaded', () => refusal(500, 'INTERNAL_ERROR'), 'Case'],
  ])('%s', async (_name, answer, title) => {
    window.history.replaceState(null, '', '/cases/Your%20access%20is%20locked');
    server.use(sessionOf(nora), http.get('/api/cases/:id', answer));
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    if (title === 'Case') await main().findByRole('alert');
    expect(document.body).not.toHaveTextContent('locked');
    expect(document.title).toBe(`${title} · OTC Rescue`);
  });
});

describe('a refusal names the next step', () => {
  it.each([
    [
      'DESK_INELIGIBLE',
      ['PAST_CUTOFF', 'OPEN_LIMIT_REACHED'],
      'after the desk opens again and once enough of another open case there is settled, or one is cancelled or rejected.',
    ],
    ['CONSENT_EXPIRED', undefined, 'once the consent is renewed.'],
  ])('%s', async (code, reasons, step) => {
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, () =>
        HttpResponse.json({ code, message: 'No.', details: { reasons } }, { status: 422 }),
      ),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    const alert = await inDialog().findByRole('alert');
    expect(alert).toHaveTextContent(`You can try again ${step} You can also reject it.`);
  });

  it('a trader is not told to reject', async () => {
    await open(nora, caseOf(nora));
    server.use(http.post(`${PATH}/cancel`, () => refusal(400, 'VALIDATION_ERROR', 'No.')));
    await userEvent.click(button('Cancel the case'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Cancel the case' }));
    const alert = await inDialog().findByRole('alert');
    expect(alert).toHaveTextContent('The case is still “Waiting for approval”.');
    expect(alert).not.toHaveTextContent('reject');
  });
});

describe('a finished case shows its end on top', () => {
  const approval = event('APPROVED', nadia);
  it.each([
    ['settled', nora, event('SETTLED', niels, 'REF 1'), 'Reference: REF 1', false],
    ['cancelled', nora, event('CANCELLED', nora, 'Not needed'), 'Reason: Not needed', true],
    ['cancelled, for the administrator', adam, event('CANCELLED', nora, 'No'), 'Reason: No', false],
  ])('%s', async (_name, person, end, words, leadsOn) => {
    await open(person, caseOf(nora, approval, end));
    const top = main().getByRole('heading', { name: / this case$/ }).parentElement!;
    expect(top).toHaveTextContent(words);
    expect(within(top).queryAllByRole('link', { name: 'New request' })).toHaveLength(
      leadsOn ? 1 : 0,
    );
  });
});

it('a decision leads to what still waits', async () => {
  const decided = caseOf(nora, event('REJECTED', nadia, 'No.'));
  const { events: _events, ...summary } = caseOf(nora);
  const items = [{ ...summary, id: 'case-0002' }, summary];
  await open(nadia, caseOf(nora));
  server.use(
    http.get('/api/cases', () => HttpResponse.json({ items, total: 2, page: 1, pageSize: 100 })),
    http.post(`${PATH}/reject`, () => HttpResponse.json(decided)),
  );
  await userEvent.click(button('Reject'));
  await paste(/^Reason/, 'No.');
  await userEvent.click(inDialog().getByRole('button', { name: 'Reject the case' }));
  const link = await main().findByRole('link', { name: 'Next: 1 case waits for your decision' });
  expect(link).toHaveAttribute('href', '/approvals');
  expect(
    main().getByText(/Nora Lind sees this when opening the case\. No message is sent\./),
  ).toBeVisible();
});

describe('coming back to an open dialog keeps the text', () => {
  const approved = caseOf(nora, event('APPROVED', nadia));

  async function halfTyped(): Promise<void> {
    await open(niels, approved);
    await userEvent.click(button('Settle'));
    await userEvent.type(inDialog().getByLabelText(/^Reference/), 'REF-12');
  }

  it('the case is as it was', async () => {
    await halfTyped();
    const asked = vi.fn<() => void>();
    server.use(
      http.get(PATH, () => {
        asked();
        return HttpResponse.json(approved);
      }),
    );
    comeBack();
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await userEvent.type(inDialog().getByLabelText(/^Reference/), '34');
    expect(inDialog().getByLabelText(/^Reference/)).toHaveValue('REF-1234');
    expect(inDialog().queryByRole('alert')).not.toBeInTheDocument();
  });

  it('the case has changed: he sees the new state and what he had typed', async () => {
    await halfTyped();
    server.use(answerCase(caseOf(nora, ...approved.events.slice(1), event('CANCELLED', nora))));
    comeBack();
    const alert = await main().findByRole('alert');
    expect(alert).toHaveTextContent('You did not settle the case');
    expect(alert).toHaveTextContent('Nora Lind cancelled it');
    expect(alert).toHaveTextContent('REF-12');
    expect(alert).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(main().getAllByText('Cancelled').length).toBeGreaterThan(0);
  });

  it('the case has changed, but the action is still possible', async () => {
    await open(nora, caseOf(nora));
    await userEvent.click(button('Cancel the case'));
    await paste(/^Reason/, 'No longer needed');
    server.use(answerCase(approved));
    comeBack();
    expect(await inDialog().findByRole('alert')).toHaveTextContent(
      'Nadia Berg approved it in the meantime',
    );
    expect(inDialog().getByLabelText(/^Reason/)).toHaveValue('No longer needed');
  });
});

describe('a page that cannot load says so', () => {
  it.each([
    ['no answer', () => HttpResponse.error()],
    ['a failure', () => refusal(500, 'INTERNAL_ERROR', 'It broke.')],
  ])(
    '%s',
    async (_name, answer) => {
      server.use(
        sessionOf(nora),
        http.get(PATH, answer),
        http.get('/api/desks', () => HttpResponse.json([quarry])),
        http.get('/api/clients', () => HttpResponse.json([copperfield])),
      );
      render(<App />);
      const alert = await screen.findByRole('alert', {}, { timeout: 6_000 });
      expect(alert).toHaveTextContent('The case cannot be loaded');
      expect(screen.getByRole('heading', { level: 1, name: 'case-0001' })).toBeVisible();
      server.use(answerCase(caseOf(nora)));
      await userEvent.click(button('Try again'));
      expect(await screen.findByRole('list', { name: 'History' })).toBeVisible();
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    },
    10_000,
  );

  it('a failed reload keeps what is shown', async () => {
    await open(nora, caseOf(nora));
    server.use(noCase());
    comeBack();
    expect(await main().findByRole('alert')).toHaveTextContent('may be out of date');
    expect(history()).toBeVisible();
    server.use(answerCase(caseOf(nora)));
    await userEvent.click(button('Try again'));
    await waitFor(() => expect(main().queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe('a new case is confirmed once', () => {
  const arriveWith = (state: unknown) =>
    window.history.replaceState({ usr: state, key: 'k', idx: 0 }, '', '/cases/case-0001');

  it.each([
    ['waiting', caseOf(nora), /approver of team North has to decide/],
    ['approved', { ...caseOf(nora), status: 'APPROVED' as const }, /No approval was needed/],
  ])('%s', async (_name, c, words) => {
    arriveWith({ justCreated: true });
    await open(nora, c);
    const notice = main().getByText('The case is created').parentElement;
    expect(notice).toHaveTextContent(words);
    expect((window.history.state as { usr: unknown }).usr ?? null).toBeNull();
  });

  it('someone who goes back at once stays there', async () => {
    arriveWith({ justCreated: true });
    const opened = open(nora, caseOf(nora));
    window.history.replaceState(null, '', '/cases/new'); // the page has not followed yet
    await opened;
    expect(window.location.pathname).toBe('/cases/new');
  });

  it.each([null, 'justCreated', { justCreated: 'perhaps' }, { other: 1 }])(
    'not with the state %j',
    async (state) => {
      arriveWith(state);
      await open(nora, caseOf(nora));
      expect(screen.queryByText('The case is created')).not.toBeInTheDocument();
    },
  );
});

describe('an action is sent once and the focus stays on the page', () => {
  it('an approval', async () => {
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const sent = vi.fn<() => void>();
    await open(nadia, caseOf(nora));
    server.use(
      http.post(`${PATH}/approve`, async () => {
        sent();
        await answered;
        return HttpResponse.json(caseOf(nora, event('APPROVED', nadia)));
      }),
    );
    await userEvent.click(button('Approve'));
    await userEvent.dblClick(inDialog().getByRole('button', { name: 'Approve the case' }));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approving…' }));
    act(() => void dialog().dispatchEvent(new Event('cancel', { cancelable: true })));
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    expect(dialog()).toBeVisible();
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    answer();
    const title = await main().findByText('You approved the case');
    expect(sent).toHaveBeenCalledTimes(1);
    expect(title.closest('[tabindex]')).toHaveFocus();
  });

  it('a settlement, also while the case is still being loaded', async () => {
    const approved = caseWith(four);
    await open(niels, approved);
    const { posted } = settlingApi(approved, () =>
      HttpResponse.json(caseWith(four, settledBy(niels, four, 'REF-1'))),
    );
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get(PATH, async () => {
        await released;
        return HttpResponse.json(approved);
      }),
    );
    await fillIn(null, 'REF-1');
    await userEvent.dblClick(submitButton());
    await userEvent.click(inDialog().getByRole('button', { name: 'Settling…' }));
    act(() => void dialog().dispatchEvent(new Event('cancel', { cancelable: true })));
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    expect(dialog()).toBeVisible();
    expect(posted).not.toHaveBeenCalled();
    release();
    const title = await main().findByText('You settled the case');
    expect(title.closest('[tabindex]')).toHaveFocus();
    expect(posted).toHaveBeenCalledTimes(1);
  });
});

it('a cancellation after an approval shows both', async () => {
  await open(nora, caseOf(nora));
  const both = caseOf(nora, event('APPROVED', nadia), event('CANCELLED', nora));
  server.use(http.post(`${PATH}/cancel`, () => HttpResponse.json(both)));
  await userEvent.click(button('Cancel the case'));
  await userEvent.click(inDialog().getByRole('button', { name: 'Cancel the case' }));
  expect(await main().findByText('You cancelled the case')).toBeVisible();
  expect(main().getByText(/Nadia Berg approved it before that/)).toBeVisible();
  expect(within(history()).getByText(/Nadia Berg approved/)).toBeVisible();
  expect(within(history()).getByText(/Nora Lind cancelled/)).toBeVisible();
});

describe('a case is cancelled with or without a reason', () => {
  it.each([
    ['', {}],
    ['   ', {}],
    ['Not needed', { reason: 'Not needed' }],
  ])('%j', async (typed, body) => {
    const sent = vi.fn<(body: unknown) => void>();
    await open(nora, caseOf(nora));
    server.use(
      http.post(`${PATH}/cancel`, async ({ request }) => {
        sent(await request.json());
        return HttpResponse.json(caseOf(nora, event('CANCELLED', nora)));
      }),
    );
    await userEvent.click(button('Cancel the case'));
    if (typed) await userEvent.type(inDialog().getByLabelText(/^Reason/), typed);
    await userEvent.click(inDialog().getByRole('button', { name: 'Cancel the case' }));
    expect(await main().findByText('You cancelled the case')).toBeVisible();
    expect(sent).toHaveBeenCalledExactlyOnceWith(body);
  });
});

/** The API for a case that may change; `answer` says what becomes of a settlement. */
function settlingApi(first: Case, answer: () => Response | Promise<Response>) {
  const state = { c: first };
  const posted = vi.fn<(body: unknown) => void>();
  server.use(
    answerWith(() => HttpResponse.json(state.c)),
    http.post(`${PATH}/settle`, async ({ request }) => {
      posted(await request.json());
      return answer();
    }),
  );
  return { state, posted };
}
const answerWith = (answer: () => Response) => http.get(PATH, answer);

const amountField = () => inDialog().getByLabelText('Amount in EUR');
const referenceField = () => inDialog().getByLabelText(/^Reference/);

async function fillIn(amount: string | null, reference: string): Promise<void> {
  await userEvent.click(button('Settle'));
  if (amount !== null) {
    await userEvent.clear(amountField());
    await userEvent.type(amountField(), amount);
  }
  await userEvent.type(referenceField(), reference);
}

const submitButton = () => inDialog().getByRole('button', { name: /^Settle/ });
const pressSettle = () => userEvent.click(submitButton());
const four = '400000.00';
const loadButton = () => screen.findByRole('button', { name: 'Load the case again' });

describe('the amount of a settlement is checked while typing', () => {
  const partly = caseWith(four, settledBy(nora, '150000.00', 'REF-1'));

  it.each([
    ['250,000.01', /Only 250,000\.00 EUR is left/],
    [null, /Enter the amount/],
    ['0', /more than zero/],
    ['12.345', /at most two digits/],
    ['abc', /Write only digits/],
  ])('%j is refused', async (typed, problem) => {
    await open(niels, partly);
    const { posted } = settlingApi(partly, () => HttpResponse.error());
    await userEvent.click(button('Settle'));
    expect(amountField()).toHaveValue('250,000.00');
    await userEvent.clear(amountField());
    if (typed !== null) await userEvent.type(amountField(), typed);
    await userEvent.tab();
    expect(amountField()).toBeInvalid();
    expect(amountField()).toHaveAccessibleDescription(problem);
    expect(dialog()).not.toHaveTextContent('will be left');
    await userEvent.type(referenceField(), 'REF-2');
    await pressSettle();
    expect(amountField()).toHaveFocus();
    expect(posted).not.toHaveBeenCalled();
  });

  it('what is not finished is not called wrong', async () => {
    await open(niels, partly);
    await userEvent.click(button('Settle'));
    const isAsked = (title: string, submit: string) => {
      expect(screen.getByRole('dialog', { name: title })).toBeVisible();
      expect(submitButton()).toHaveTextContent(submit);
    };
    const rest = ['Settle the rest of case-0001?', 'Settle 250,000.00 EUR, the rest'] as const;
    isAsked(...rest);
    await userEvent.clear(amountField());
    expect(amountField()).toBeValid();
    isAsked(...rest);
    await userEvent.type(amountField(), '100,');
    expect(amountField()).toBeValid();
    isAsked('Settle a part of case-0001?', 'Settle 100.00 EUR');
    await userEvent.tab();
    expect(amountField()).toHaveAccessibleDescription(/This amount is not clear/);
    isAsked('Settle case-0001?', 'Settle');
    await userEvent.type(amountField(), '000');
    expect(amountField()).toBeValid();
    isAsked('Settle a part of case-0001?', 'Settle 100,000.00 EUR');

    await userEvent.type(amountField(), '0');
    expect(amountField()).toBeValid();
    await pressSettle();
    expect(amountField()).toBeInvalid();
    expect(amountField()).toHaveFocus();
  });

  it('more than is left is said at once, and only once', async () => {
    await open(niels, partly);
    await userEvent.click(button('Settle'));
    await userEvent.clear(amountField());
    await userEvent.type(amountField(), '250000.01');
    expect(amountField()).toHaveFocus();
    expect(amountField()).toHaveAccessibleDescription(
      'Only 250,000.00 EUR is left. Enter that or less.',
    );
    expect(submitButton()).toHaveTextContent(/^Settle$/);
  });

  it.each(['250 000', '250,000.00'])('%j is taken', async (typed) => {
    await open(niels, partly);
    const { posted } = settlingApi(partly, () =>
      HttpResponse.json(
        caseWith(four, settledBy(nora, '150000.00', 'REF-1'), settledBy(niels, '250000.00', 'R')),
      ),
    );
    await fillIn(typed, 'R');
    expect(amountField()).toBeValid();
    await pressSettle();
    expect(
      await main().findByText('You settled the rest of this case, 250,000.00 EUR'),
    ).toBeVisible();
    expect(posted).toHaveBeenCalledExactlyOnceWith({ amount: '250000.00', reference: 'R' });
  });
});

it('a part is not told as the end', async () => {
  const approved = caseWith(four);
  const part = settledBy(niels, '150000.00', 'REF-1');
  await open(niels, approved);
  const api = settlingApi(approved, () => HttpResponse.json(caseWith(four, part)));
  await userEvent.click(button('Settle'));
  expect(amountField()).toHaveValue('400,000.00');
  expect(screen.getByRole('dialog', { name: 'Settle case-0001?' })).toBeVisible();
  expect(submitButton()).toHaveTextContent(/^Settle the case: 400,000\.00 EUR$/);
  await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));

  await fillIn('150000', 'REF-1');
  expect(screen.getByRole('dialog', { name: 'Settle a part of case-0001?' })).toBeVisible();
  expect(amountField()).toHaveAccessibleDescription(/250,000\.00 EUR will be left/);
  expect(dialog()).toHaveTextContent('You record that 150,000.00 EUR of the trade');
  await userEvent.click(inDialog().getByRole('button', { name: 'Settle 150,000.00 EUR' }));
  const notice = (await main().findByText('You settled 150,000.00 EUR of this case')).parentElement;
  expect(notice).toHaveTextContent(
    '250,000.00 EUR is left. The case stays open until it is settled.',
  );
  expect(main().queryByText(/Nothing more has to be done/)).not.toBeInTheDocument();
  expect(api.posted).toHaveBeenLastCalledWith({ amount: '150000.00', reference: 'REF-1' });
  expect(main().getByRole('progressbar', { name: 'Settled so far' })).toHaveValue(150_000);

  api.state.c = caseWith(four, part);
  server.use(
    http.post(`${PATH}/settle`, () =>
      HttpResponse.json(caseWith(four, part, settledBy(niels, '250000.00', 'REF-2', 13))),
    ),
  );
  await fillIn(null, 'REF-2');
  expect(screen.getByRole('dialog', { name: 'Settle the rest of case-0001?' })).toBeVisible();
  await userEvent.click(
    inDialog().getByRole('button', { name: 'Settle 250,000.00 EUR, the rest' }),
  );
  expect(
    await main().findByText('You settled the rest of this case, 250,000.00 EUR'),
  ).toBeVisible();
  expect(main().getByText(/Nothing more has to be done/)).toBeVisible();
});

it('a lost answer never settles twice', async () => {
  const approved = caseWith(four);
  await open(niels, approved);
  const { state, posted } = settlingApi(approved, () => {
    state.c = caseWith(four, settledBy(niels, '150000.00', 'REF-1'));
    return HttpResponse.error();
  });
  await fillIn('150000', 'REF-1');
  await pressSettle();
  const title = await main().findByText('You settled 150,000.00 EUR of this case');
  expect(title.parentElement).toHaveTextContent('No answer came, but the settlement is recorded.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText(/again is safe/)).not.toBeInTheDocument();
  expect(main().queryByRole('button', { name: /again/ })).not.toBeInTheDocument();
  expect(posted).toHaveBeenCalledTimes(1);
});

describe('a settlement without an answer is looked up first', () => {
  const approved = caseWith(four);

  it('when it is not in the case, a new one starts from the case as loaded', async () => {
    await open(niels, approved);
    const { state, posted } = settlingApi(approved, () => HttpResponse.error());
    await fillIn('150000', 'REF-1');
    await pressSettle();
    const title = await main().findByText('Your settlement is not in the case so far');
    const notice = title.closest('[role=alert]')!;
    expect(notice).toHaveTextContent('It may still arrive');
    expect(notice).toHaveTextContent('150000 EUR');
    expect(notice).toHaveTextContent('REF-1');
    expect(notice).not.toHaveTextContent('again is safe');
    expect(
      within(notice as HTMLElement)
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Load the case again']);
    expect(button('Settle')).toBeVisible();

    // It arrives after all.
    state.c = caseWith(four, settledBy(niels, '150000.00', 'REF-1'));
    await userEvent.click(await loadButton());
    expect(await main().findByText('You settled 150,000.00 EUR of this case')).toBeVisible();
    await userEvent.click(button('Settle'));
    expect(amountField()).toHaveValue('250,000.00');
    expect(referenceField()).toHaveValue('');
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('while the case is loaded, and when it cannot be, nothing can be settled', async () => {
    await open(nadia, approved);
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    settlingApi(approved, () => {
      server.use(
        http.get(PATH, async () => {
          await released;
          return refusal(500, 'INTERNAL_ERROR', 'It broke.');
        }),
      );
      return HttpResponse.error();
    });
    await fillIn('150000', 'REF-1');
    await pressSettle();
    expect(await main().findByText('Checking whether your settlement is recorded…')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Settle|Cancel/ })).not.toBeInTheDocument();

    release();
    const title = await main().findByText('It is not certain whether your settlement is recorded');
    expect(title.closest('[role=alert]')).toHaveTextContent('It may still arrive');
    expect(main().getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Settle|Cancel/ })).not.toBeInTheDocument();

    server.use(answerCase(approved));
    await userEvent.click(await loadButton());
    expect(await main().findByText('Your settlement is not in the case so far')).toBeVisible();
    expect(button('Settle')).toBeVisible();
  });

  it.each<[string, User, string, string, RegExp]>([
    ['an equal part of a colleague', nora, '150000.00', 'REF-1', /Nora Lind settled 150,000\.00/],
    ['another amount', niels, '100000.00', 'REF-1', /You yourself settled 100,000\.00/],
    ['another reference', niels, '150000.00', 'REF-2', /You yourself settled 150,000\.00/],
  ])('%s does not count as the lost one', async (_name, by, amount, reference, known) => {
    await open(niels, approved);
    const { state } = settlingApi(approved, () => {
      state.c = caseWith(four, settledBy(by, amount, reference));
      return HttpResponse.error();
    });
    await fillIn('150000', 'REF-1');
    await pressSettle();
    const title = await main().findByText('Your settlement is not in the case so far');
    expect(title.closest('[role=alert]')).toHaveTextContent(known);
    expect(main().queryByText(/^You settled/)).not.toBeInTheDocument();
  });

  it.each([
    ['a failure', () => refusal(500, 'INTERNAL_ERROR', 'It broke. Please try again.')],
    ['an answer that cannot be read', () => HttpResponse.text('<h1>Hello</h1>')],
  ])('%s is not told as no answer', async (_name, answer) => {
    await open(niels, approved);
    const { state } = settlingApi(approved, answer);
    await fillIn('150000', 'REF-1');
    await pressSettle();
    const title = await main().findByText('Your settlement is not in the case so far');
    const notice = title.closest('[role=alert]');
    expect(notice).toHaveTextContent('it is not known whether it counted');
    expect(notice).not.toHaveTextContent('try again');
    expect(main().queryByText(/No answer came/)).not.toBeInTheDocument();

    state.c = caseWith(four, settledBy(niels, '150000.00', 'REF-1'));
    await userEvent.click(await loadButton());
    const found = await main().findByText('You settled 150,000.00 EUR of this case');
    expect(found.parentElement).toHaveTextContent('the settlement is recorded');
    expect(main().queryByText(/No answer came/)).not.toBeInTheDocument();
  });
});

it('a settlement that was answered is never told as lost', async () => {
  const approved = caseWith(four);
  await open(niels, approved);
  // The answer is the truth, also where it writes the reference in another way.
  settlingApi(approved, () =>
    HttpResponse.json(caseWith(four, settledBy(niels, '150000.00', 'REF-1'))),
  );
  await fillIn('150000', 'REF-1 ');
  await pressSettle();
  expect(await main().findByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  comeBack(); // a load that does not have it yet
  await waitFor(() => expect(within(history()).getAllByRole('listitem')).toHaveLength(1));
  expect(main().getByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  expect(main().queryByText(/not in the case|No answer came/)).not.toBeInTheDocument();
});

describe('the dialog shows what is recorded before more is settled', () => {
  const recorded = () => inDialog().getByRole('list', { name: /^Earlier settlements/ });

  it('each settlement, and a warning about a reference that is used again', async () => {
    const partly = caseWith(
      '2000000.00',
      approvedBy(nadia, 10),
      approvedBy(noah, 11),
      settledBy(nora, '250000.00', 'SET-1'),
    );
    const again = caseWith(
      '2000000.00',
      approvedBy(nadia, 10),
      approvedBy(noah, 11),
      settledBy(nora, '250000.00', 'SET-1'),
      settledBy(niels, '1750000.00', 'SET-1', 13),
    );
    await open(niels, partly);
    const { posted } = settlingApi(partly, () => HttpResponse.json(again));
    await fillIn(null, 'SET-');
    expect(recorded()).toHaveTextContent(
      /250,000\.00 EUR.*Reference: SET-1.*Nora Lind, 10 Mar 2027, \d\d:00/,
    );
    expect(inDialog().queryByText(/listed on the page/)).not.toBeInTheDocument();
    expect(dialog()).not.toHaveTextContent('already recorded');
    await userEvent.type(referenceField(), '1');
    expect(referenceField()).toHaveAccessibleDescription(
      /SET-1 is already recorded: 250,000\.00 EUR by Nora Lind\./,
    );
    expect(referenceField()).toBeValid();
    await userEvent.click(
      inDialog().getByRole('button', { name: 'Settle 1,750,000.00 EUR, the rest' }),
    );
    expect(
      await main().findByText('You settled the rest of this case, 1,750,000.00 EUR'),
    ).toBeVisible();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it.each([
    [5, null],
    [6, 'and 1 earlier one, listed on the page'],
    [7, 'and 2 earlier ones, listed on the page'],
  ])('at most the last five of %i', async (count, more) => {
    const parts = Array.from({ length: count }, (_, index) =>
      settledBy(nora, '10000.00', `SET-${index + 1}`, 12 + index),
    );
    await open(niels, caseWith(four, ...parts));
    await userEvent.click(button('Settle'));
    const rows = within(recorded()).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent(`SET-${count}`);
    expect(rows[4]).toHaveTextContent(`SET-${count - 4}`);
    expect(inDialog().queryByText(/listed on the page/)?.textContent ?? null).toBe(more);
  });

  it('nothing before the first one', async () => {
    await open(niels, caseWith(four));
    await userEvent.click(button('Settle'));
    expect(inDialog().queryByRole('list')).not.toBeInTheDocument();
  });
});

it('an equal part from another tab is not taken for this one', async () => {
  const approved = caseWith(four);
  await open(niels, approved);
  const { state, posted } = settlingApi(approved, () => HttpResponse.error());
  await fillIn('150000', 'REF-1');
  state.c = caseWith(four, settledBy(niels, '150000.00', 'REF-1'));
  await pressSettle();
  expect(
    await inDialog().findByText(/You yourself settled 150,000\.00 EUR of it in the meantime/),
  ).toBeVisible();
  expect(posted).not.toHaveBeenCalled();
  expect(amountField()).toHaveValue('150000');
  expect(referenceField()).toHaveValue('REF-1');

  await pressSettle();
  expect(await main().findByText('Your settlement is not in the case so far')).toBeVisible();
  expect(posted).toHaveBeenCalledTimes(1);

  const twice = [
    settledBy(niels, '150000.00', 'REF-1'),
    settledBy(niels, '150000.00', 'REF-1', 13),
  ];
  state.c = caseWith(four, ...twice);
  await userEvent.click(await loadButton());
  expect(await main().findByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  expect(main().getByText(/100,000\.00 EUR is left\. The case stays open/)).toBeVisible();
});

describe('news that was shown does not ask twice', () => {
  const approved = caseWith(four);
  const byNora = settledBy(nora, '150000.00', 'REF-N');
  const changed = caseWith(four, byNora);
  const both = caseWith(four, byNora, settledBy(niels, '100000.00', 'REF-1', 13));

  it('after coming back to the window', async () => {
    await open(niels, approved);
    const { state, posted } = settlingApi(approved, () => HttpResponse.json(both));
    await fillIn('100000', 'REF-1');
    state.c = changed;
    comeBack();
    await inDialog().findByText(/Nora Lind settled 150,000\.00 EUR of it in the meantime/);
    await pressSettle();
    expect(await main().findByText('You settled 100,000.00 EUR of this case')).toBeVisible();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('after being asked again, unless there is something newer', async () => {
    await open(niels, approved);
    const { state, posted } = settlingApi(approved, () => HttpResponse.json(both));
    await fillIn('100000', 'REF-1');
    state.c = changed;
    await pressSettle();
    expect(await inDialog().findByText('Nothing has been settled yet')).toBeVisible();
    expect(dialog()).toHaveTextContent('250,000.00 EUR is left');
    state.c = caseWith(four, byNora, settledBy(nora, '50000.00', 'REF-O', 13));
    await pressSettle();
    expect(await inDialog().findByText(/Nora Lind settled 50,000\.00 EUR of it/)).toBeVisible();
    expect(posted).not.toHaveBeenCalled();
    await pressSettle();
    await waitFor(() => expect(posted).toHaveBeenCalledTimes(1));
  });
});

describe('a case that ended is not settled', () => {
  it.each([
    ['settled in full', settledBy(nora, four, 'REF-N'), /Nora Lind settled it/],
    ['cancelled', { event: event('CANCELLED', nora, null, 12) }, /Nora Lind cancelled it/],
  ])('%s', async (_name, end, words) => {
    const approved = caseWith(four);
    await open(niels, approved);
    const { state, posted } = settlingApi(approved, () => HttpResponse.error());
    await fillIn('150000', 'REF-1');
    state.c = caseWith(four, end);
    await pressSettle();
    const alert = await main().findByRole('alert');
    expect(alert).toHaveTextContent('You did not settle the case');
    expect(alert).toHaveTextContent(words);
    expect(alert).toHaveTextContent('150000 EUR');
    expect(alert).toHaveTextContent('REF-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posted).not.toHaveBeenCalled();
  });
});

describe('a settlement refused in the last moment keeps what was typed', () => {
  it.each([
    ['INVALID_STATE', 409],
    ['SETTLEMENT_TOO_LARGE', 422],
  ] as const)('%s', async (code, status) => {
    const approved = caseWith(four);
    await open(niels, approved);
    const { state, posted } = settlingApi(approved, () => {
      state.c = caseWith(four, settledBy(nora, '300000.00', 'REF-N'));
      return refusal(status, code, 'Refused.');
    });
    await fillIn('150000', 'REF-1');
    await pressSettle();
    expect(await inDialog().findByText('Nothing was settled')).toBeVisible();
    expect(dialog()).toHaveTextContent('Nora Lind settled 300,000.00 EUR of it in the meantime');
    expect(amountField()).toHaveAccessibleDescription(/Only 100,000\.00 EUR is left/);
    expect(amountField()).toHaveValue('150000');
    expect(referenceField()).toHaveValue('REF-1');
    expect(posted).toHaveBeenCalledTimes(1);
  });
});

it('without a look nothing is settled', async () => {
  const approved = caseWith(four);
  const done = caseWith(four, settledBy(niels, '150000.00', 'REF-1'));
  await open(niels, approved);
  const { posted } = settlingApi(approved, () => HttpResponse.json(done));
  server.use(noCase());
  await fillIn('150000', 'REF-1');
  await pressSettle();
  const title = await inDialog().findByText('Nothing was sent');
  expect(title.closest('[role=alert]')).toHaveTextContent('could not be loaded');
  expect(dialog()).not.toHaveTextContent('may have been');
  expect(amountField()).toHaveValue('150000');
  expect(referenceField()).toHaveValue('REF-1');
  expect(posted).not.toHaveBeenCalled();

  server.use(answerCase(approved));
  await pressSettle();
  expect(await main().findByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  expect(posted).toHaveBeenCalledTimes(1);
});

describe('a repeated approval is told as counted', () => {
  const large = caseWith('2000000.00');

  async function approveTwice(): Promise<void> {
    await open(nadia, large);
    server.use(
      http.post(`${PATH}/approve`, () => HttpResponse.error()),
      noCase(),
    );
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    await inDialog().findByText(/may have been approved/);
    server.use(http.post(`${PATH}/approve`, () => refusal(409, 'ALREADY_APPROVED', 'Again.')));
  }
  const repeat = () =>
    userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));

  it('and what is missing', async () => {
    await approveTwice();
    server.use(answerCase(caseWith('2000000.00', approvedBy(nadia))));
    await repeat();
    const title = await main().findByText('You approved the case');
    expect(title.parentElement).toHaveTextContent('One more approval is needed');
    expect(title.parentElement).not.toHaveTextContent('can go ahead');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('when the case cannot be loaded, only its present state is unknown', async () => {
    await approveTwice();
    await repeat();
    const title = await main().findByText('Your approval has counted');
    const notice = title.closest('[role=alert]');
    expect(notice).toHaveTextContent('It is not certain where the case stands now');
    expect(notice).not.toHaveTextContent('whether');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();

    server.use(answerCase(caseWith('2000000.00', approvedBy(nadia))));
    await userEvent.click(await loadButton());
    expect(await main().findByText('You approved the case')).toBeVisible();
  });
});

describe('an older approved case misses nothing', () => {
  const large = '2000000.00';
  it.each([
    ['approved', [], 'APPROVED'],
    ['settled', [settledBy(niels, large, 'REF-1')], 'SETTLED'],
    ['cancelled', [{ event: event('CANCELLED', nora, null, 12) }], 'CANCELLED'],
  ] as const)('%s', async (_name, since, status) => {
    await open(nora, { ...caseWith(large, approvedBy(nadia), ...since), status });
    const approvals = screen.getByRole('list', { name: 'Approvals' });
    expect(approvals).toHaveTextContent(/^Nadia Berg.*10 Mar 2027/);
    expect(main().queryByText(/1 of 2|more approval|is needed|missing/)).not.toBeInTheDocument();
    expect(main().queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('an ended case misses nothing', () => {
  const approval = approvedBy(nadia);
  it.each([
    ['rejected', caseWith('2000000.00', approval, { event: event('REJECTED', noah, 'No.', 11) })],
    ['cancelled', caseWith('2000000.00', approval, { event: event('CANCELLED', nora, null, 11) })],
  ])('%s', async (_name, c) => {
    await open(nora, c);
    expect(screen.getByRole('list', { name: 'Approvals' })).toHaveTextContent('Nadia Berg');
    expect(main().queryByText(/1 of 2|more approval|is needed/)).not.toBeInTheDocument();
    expect(main().queryByText(/Left/)).not.toBeInTheDocument();
    expect(main().queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('a pending one offers no amount to settle yet', async () => {
    await open(nora, caseWith('2000000.00', approval));
    expect(main().getByText('1 of 2')).toBeVisible();
    expect(main().getByText('One more approval is needed.')).toBeVisible();
    expect(main().queryByText(/Left/)).not.toBeInTheDocument();
    expect(main().queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

it('a case one has approved is not the next one', async () => {
  const large = caseWith('2000000.00');
  const { events: _events, ...approved } = caseWith('2000000.00', approvedBy(nadia));
  const { events: _none, ...waiting } = large;
  const items = [
    { ...approved, id: 'case-0002' },
    { ...waiting, id: 'case-0003' },
  ];
  await open(nadia, large);
  server.use(
    http.get('/api/cases', () => HttpResponse.json({ items, total: 2, page: 1, pageSize: 100 })),
    http.post(`${PATH}/approve`, () =>
      HttpResponse.json(caseWith('2000000.00', approvedBy(nadia))),
    ),
  );
  await userEvent.click(button('Approve'));
  await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
  expect(await main().findByText('You approved the case')).toBeVisible();
  expect(
    await main().findByRole('link', { name: 'Next: 1 case waits for your decision' }),
  ).toBeVisible();
});

describe('a new large case says who has to agree', () => {
  it.each([
    ['a trader', nora, 'Two approvers of team North have to agree'],
    ['an approver', nadia, 'Two other approvers of team North have to agree'],
  ])('%s', async (_name, person, words) => {
    window.history.replaceState(
      { usr: { justCreated: true }, key: 'k', idx: 0 },
      '',
      '/cases/case-0001',
    );
    const by = { id: person.id, name: person.name };
    await open(person, { ...caseWith('2000000.00'), createdBy: by, owner: by });
    expect(main().getByText('The case is created').parentElement).toHaveTextContent(words);
  });
});

it('the dialog says whether an approval is the last one', async () => {
  await open(nadia, caseWith('2000000.00'));
  await userEvent.click(button('Approve'));
  expect(dialog()).toHaveTextContent('One more approval is needed after yours');
  expect(dialog()).toHaveTextContent('You can still reject the case while it waits');
  cleanup();

  await open(noah, caseWith('2000000.00', approvedBy(nadia)));
  await userEvent.click(button('Approve'));
  expect(inDialog().getByText('Approved so far').parentElement).toHaveTextContent(
    /Nadia Berg, 10 Mar 2027, \d\d:00/,
  );
  expect(dialog()).toHaveTextContent('Yours is the last approval that is needed');
  expect(dialog()).not.toHaveTextContent('after yours');
});

describe('a rejection says whose approval it overrules', () => {
  it.each([
    ['the one who approved', nadia, /This ends the case, although you have approved it\./],
    ['the other approver', noah, /This ends the case, although Nadia Berg has approved it\./],
  ])('%s', async (_name, person, words) => {
    await open(person, caseWith('2000000.00', approvedBy(nadia)));
    expect(main().getByText(words)).toBeVisible();
    await userEvent.click(button('Reject'));
    expect(inDialog().getByText(words)).toBeVisible();
  });
});

const HOURS =
  'Approvals count only while Quarry Lane Markets takes trades: Monday to Friday before 17:00, Berlin time.';
const twoMillion = '2000000.00';
const createdBy = ({ id, name }: User) => ({
  createdBy: { id, name },
  owner: { id, name },
});
/** The part of the page that says where the case stands. */
const standing = () => main().getAllByRole('heading', { level: 2 })[0]!.parentElement!;

describe('a pending case says who decides next', () => {
  it.each<[string, User, Case, string]>([
    ['one, for a trader', nora, caseOf(nora), 'Next: an approver of team North decides'],
    [
      'one, for the approver who owns it',
      nadia,
      caseOf(nadia),
      'Next: another approver of team North decides',
    ],
    ['two, for a trader', nora, caseWith(twoMillion), 'Next: two approvers of team North decide'],
    [
      'two, for an administrator',
      adam,
      caseWith(twoMillion),
      'Next: two approvers of team North decide',
    ],
    [
      'two, for the approver who owns it',
      nadia,
      { ...caseWith(twoMillion), ...createdBy(nadia) },
      'Next: two other approvers of team North decide',
    ],
    [
      'the second, for a trader',
      nora,
      caseWith(twoMillion, approvedBy(nadia)),
      'Next: another approver of team North decides',
    ],
    [
      'the second, for the first approver',
      nadia,
      caseWith(twoMillion, approvedBy(nadia)),
      'Next: another approver of team North decides',
    ],
    [
      'one, for an approver who owned it before',
      nadia,
      caseOf(nora, handover(nora, nadia, null, 10), handover(nadia, niels)),
      'Next: another approver of team North decides',
    ],
    [
      'two, for an approver who owned it before',
      nadia,
      caseWith(
        twoMillion,
        { event: handover(nora, nadia, null, 10) },
        { event: handover(nadia, niels) },
      ),
      'Next: two other approvers of team North decide',
    ],
    [
      'an approver who can',
      noah,
      caseWith(twoMillion, approvedBy(nadia)),
      'Your decision is needed: approve or reject',
    ],
  ])('%s, and when approvals count', async (_name, person, c, headline) => {
    await open(person, c);
    expect(main().getByRole('heading', { name: headline })).toBeVisible();
    await waitFor(() => expect(standing()).toHaveTextContent(HOURS));
    expect(standing().textContent.match(/Approvals count/g)).toHaveLength(1);
  });

  it('without the desks, only that the desk must take trades', async () => {
    server.use(
      sessionOf(nora),
      answerCase(caseOf(nora)),
      http.get('/api/desks', () => refusal(500, 'INTERNAL_ERROR')),
      http.get('/api/clients', () => HttpResponse.json([copperfield])),
    );
    render(<App />);
    await findHistory();
    expect(standing()).toHaveTextContent(
      'Approvals count only while Quarry Lane Markets takes trades.',
    );
  });

  it('an approved case no longer says when approvals count', async () => {
    await open(nora, caseOf(nora, event('APPROVED', nadia)));
    await main().findByText('Monday to Friday before 17:00, Berlin time');
    expect(main().queryByText(/Approvals count/)).not.toBeInTheDocument();
  });
});

describe('the notice about a new case says whom to tell and when approvals count', () => {
  it.each<[string, User, string, string]>([
    ['one approval, a trader', nora, '600000.00', 'tell the approvers of your team'],
    ['one approval, an approver', nadia, '600000.00', 'tell the other approvers of your team'],
    ['two approvals, a trader', nora, twoMillion, 'tell the approvers of your team'],
    ['two approvals, an approver', nadia, twoMillion, 'tell the other approvers of your team'],
  ])('%s', async (_name, person, amount, whom) => {
    const state = { usr: { justCreated: true }, key: 'k', idx: 0 };
    window.history.replaceState(state, '', '/cases/case-0001');
    await open(person, { ...caseWith(amount), ...createdBy(person) });
    const notice = main().getByText('The case is created').parentElement;
    await waitFor(() => expect(notice).toHaveTextContent(HOURS));
    expect(notice).toHaveTextContent(`No message is sent, so ${whom} if it is urgent.`);
  });
});

describe('the notice about an approval says what to do next', () => {
  async function approveAs(person: User, before: Case, after: Case): Promise<HTMLElement> {
    await open(person, before);
    server.use(http.post(`${PATH}/approve`, () => HttpResponse.json(after)));
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    return (await main().findByText('You approved the case')).parentElement!;
  }

  it('after the first of two, when the next one counts', async () => {
    const notice = await approveAs(
      nadia,
      caseWith(twoMillion),
      caseWith(twoMillion, approvedBy(nadia)),
    );
    await waitFor(() => expect(notice).toHaveTextContent(HOURS));
    expect(notice).not.toHaveTextContent('Tell Nora Lind');
  });

  it.each<[string, User, Case, Case]>([
    ['the only one', nadia, caseOf(nora), caseOf(nora, event('APPROVED', nadia))],
    [
      'the last of two',
      noah,
      caseWith(twoMillion, approvedBy(nadia)),
      caseWith(twoMillion, approvedBy(nadia), approvedBy(noah, 11)),
    ],
  ])('after %s, to tell the owner', async (_name, person, before, after) => {
    const notice = await approveAs(person, before, after);
    expect(notice).toHaveTextContent(
      'No message is sent. Tell Nora Lind that the trade can go ahead.',
    );
    expect(notice).not.toHaveTextContent('Approvals count');
  });
});

it.each([
  ['a trader', nora],
  ['an approver', nadia],
  ['an administrator', adam],
])(
  'an approved case tells %s who looks after it and that the team agrees who trades',
  async (_name, person) => {
    await open(person, caseOf(nora, event('APPROVED', nadia)));
    expect(standing()).toHaveTextContent(
      person.id === nora.id
        ? 'You look after the case as its owner.'
        : 'Nora Lind looks after the case as its owner.',
    );
    expect(standing()).toHaveTextContent(
      'The team agrees who makes the trade: this page does not show whether somebody has started.',
    );
  },
);

describe('the approval dialog says who can still cancel', () => {
  it.each<[string, User, Case]>([
    ['the first of two', nadia, caseWith(twoMillion)],
    ['the last of two', noah, caseWith(twoMillion, approvedBy(nadia))],
  ])('%s', async (_name, person, c) => {
    await open(person, c);
    await userEvent.click(button('Approve'));
    expect(dialog()).toHaveTextContent(
      'Until something is settled, you, another approver or Nora Lind, who owns it, can still cancel the case.',
    );
  });
});

it('settling the rest is confirmed with its reference, and the case is no longer settled so far', async () => {
  const partly = caseWith(four, settledBy(nora, '150000.00', 'REF-1'));
  await open(niels, partly);
  expect(main().getByRole('region', { name: 'Settled so far' })).toBeVisible();
  settlingApi(partly, () =>
    HttpResponse.json(
      caseWith(four, settledBy(nora, '150000.00', 'REF-1'), settledBy(niels, '250000.00', 'REF-2')),
    ),
  );
  await fillIn(null, 'REF-2');
  await pressSettle();
  const title = await main().findByText('You settled the rest of this case, 250,000.00 EUR');
  expect(title.parentElement).toHaveTextContent(
    'It is listed under “Settlements” with the reference REF-2. Nothing more has to be done.',
  );
  expect(title.parentElement).not.toHaveTextContent('history');
  expect(main().getByRole('region', { name: 'Settled' })).toBeVisible();
  expect(main().getByRole('progressbar', { name: 'Settled' })).toHaveValue(400_000);
  expect(main().queryByText('Settled so far')).not.toBeInTheDocument();
});

it('a refusal in a long dialog is brought into view', async () => {
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
  await open(nadia, caseOf(nora));
  server.use(http.post(`${PATH}/approve`, () => refusal(422, 'CONSENT_EXPIRED', 'No.')));
  await userEvent.click(button('Approve'));
  expect(scrolled).not.toHaveBeenCalled();
  await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
  const alert = await inDialog().findByRole('alert');
  expect(scrolled.mock.contexts.some((element) => (element as Element).contains(alert))).toBe(true);
});

const newOwner = () => inDialog().getByLabelText('New owner');
const optionNames = () =>
  within(newOwner())
    .getAllByRole('option')
    .map(({ textContent }) => textContent);
const offersPerson = (name: string) => inDialog().findByRole('option', { name });
const pressHandOver = () =>
  userEvent.click(
    inDialog().getByRole('button', { name: /^(Hand (the case over|over to)|Take the case over)/ }),
  );
const buttonNames = () =>
  main()
    .queryAllByRole('button')
    .map(({ textContent }) => textContent);

/** Opens the dialog and chooses, as `Niels Aro (Trader)`. */
async function chooseReceiver(option: string, note = ''): Promise<void> {
  await userEvent.click(main().getByRole('button', { name: /^Hand over/ }));
  await offersPerson(option);
  await userEvent.selectOptions(newOwner(), option);
  if (note) await paste(/^Note/, note);
}

/** The API for a case that may change; `answer` says what becomes of an action. */
function actingApi(path: string, first: Case, answer: () => Response | Promise<Response>) {
  const state = { c: first };
  const posted = vi.fn<(body: unknown) => void>();
  server.use(
    answerWith(() => HttpResponse.json(state.c)),
    http.post(`${PATH}/${path}`, async ({ request }) => {
      posted(await request.json());
      return answer();
    }),
  );
  return { state, posted };
}

const NIELS = 'Niels Aro (Trader)';
const NOAH = 'Noah Vance (Approver)';

describe('a handover counts', () => {
  it('to a colleague: who owns it now, and the way back to the list', async () => {
    await open(nora, caseOf(nora));
    const after = caseOf(nora, handover(nora, niels, 'On holiday'));
    const { posted } = actingApi('handover', after, () => HttpResponse.json(after));
    await chooseReceiver(NIELS, 'On holiday');
    await pressHandOver();
    const title = await main().findByText('You handed the case over to Niels Aro');
    expect(title.parentElement).toHaveTextContent(
      'Niels Aro owns the case now. No message is sent, so tell Niels Aro.',
    );
    expect(title.closest('[tabindex]')).toHaveFocus();
    expect(main().getByRole('link', { name: 'Go to the cases' })).toHaveAttribute('href', '/cases');
    expect(posted).toHaveBeenCalledExactlyOnceWith({ userId: niels.id, note: 'On holiday' });
    expect(buttonNames()).toEqual([]);
  });

  it('to the person who does it', async () => {
    await open(nadia, caseOf(nora));
    const after = caseOf(nora, handover(nadia, nadia));
    actingApi('handover', after, () => HttpResponse.json(after));
    await chooseReceiver('You (Approver)');
    await userEvent.click(inDialog().getByRole('button', { name: 'Take the case over' }));
    const title = await main().findByText('You took the case over');
    expect(title.parentElement).toHaveTextContent(
      'You own the case now. No message is sent, so tell Nora Lind.',
    );
    expect(title.parentElement).not.toHaveTextContent('tell Nadia');
    expect(
      within(history()).getByText('Nadia Berg took the case over from Nora Lind'),
    ).toBeVisible();
    expect(buttonNames()).toEqual(['Cancel the case', 'Hand over']);
  });
});

describe('the dialog offers only who can receive the case', () => {
  const large = caseWith(twoMillion);
  const approved = caseWith(twoMillion, approvedBy(nadia));

  it('not the owner, and not who has approved it, which it says', async () => {
    await open(nora, approved);
    await userEvent.click(button('Hand over'));
    await offersPerson(NIELS);
    expect(optionNames()).toEqual(['Choose a person', NIELS, NOAH]);
    expect(newOwner()).toHaveValue('');
    expect(newOwner()).toHaveAccessibleDescription(
      'Not in the list: Nadia Berg. Whoever has approved a case cannot become its owner.',
    );
    expect(inDialog().getByText('Owner').parentElement).toHaveTextContent('Nora Lind');
    expect(inDialog().getByLabelText('Note (optional)')).toHaveAccessibleDescription(
      /No message is sent/,
    );
    expect(dialog()).not.toHaveTextContent('still settle it');
  });

  it.each<[string, User, Case, string]>([
    [
      'their owner, a trader',
      nora,
      large,
      'can cancel it or hand it over. You no longer can. You cannot take it back yourself: only the new owner or an approver can hand it back.',
    ],
    ['an approver, of a trader', noah, large, 'hand it over. Nora Lind no longer can.'],
    [
      'an approver, of an approved case',
      nadia,
      caseOf(nora, event('APPROVED', noah)),
      'Nora Lind no longer can. Every trader and approver of the team can still settle it. The approval by Noah Vance stays.',
    ],
    [
      'an approver, of their own',
      nadia,
      caseOf(nadia),
      'hand it over. You still can, because you are an approver.',
    ],
    [
      'an approver, of another approver',
      noah,
      caseOf(nadia),
      'hand it over. Nadia Berg still can, as an approver.',
    ],
    [
      'the owner, partly settled',
      nora,
      caseWith(four, settledBy(niels, '150000.00', 'REF-1')),
      'looks after the case from now on, and can hand it over. You no longer can. You cannot take it back yourself: only the new owner or an approver can hand it back. Every trader and approver of the team can still settle it.',
    ],
  ])('says what changes, to %s', async (_name, person, c, words) => {
    await open(person, c);
    await userEvent.click(main().getByRole('button', { name: /^Hand over/ }));
    await waitFor(() => expect(dialog()).toHaveTextContent(words));
  });

  it('somebody who approves meanwhile can no longer be chosen, after coming back', async () => {
    await open(nora, large);
    const { state, posted } = actingApi('handover', large, () => HttpResponse.error());
    await chooseReceiver('Nadia Berg (Approver)', 'On holiday');
    state.c = approved;
    comeBack();
    await inDialog().findByText(/Nadia Berg approved it in the meantime/);
    expect(optionNames()).toEqual(['Choose a person', NIELS, NOAH]);
    expect(newOwner()).toHaveValue('');
    expect(inDialog().getByLabelText(/^Note/)).toHaveValue('On holiday');
    await pressHandOver();
    expect(newOwner()).toHaveAccessibleDescription(/Choose who takes the case over/);
    expect(newOwner()).toHaveFocus();
    expect(posted).not.toHaveBeenCalled();

    server.use(
      http.post(`${PATH}/handover`, async ({ request }) => {
        posted(await request.json());
        return HttpResponse.json(
          caseWith(twoMillion, approvedBy(nadia), { event: handover(nora, niels, 'On holiday') }),
        );
      }),
    );
    await userEvent.selectOptions(newOwner(), NIELS);
    await pressHandOver();
    expect(await main().findByText('You handed the case over to Niels Aro')).toBeVisible();
    expect(posted).toHaveBeenCalledExactlyOnceWith({ userId: niels.id, note: 'On holiday' });
  });

  it('nor when the API says it first', async () => {
    await open(nora, large);
    const { state } = actingApi('handover', large, () => {
      state.c = approved;
      return refusal(422, 'HAS_APPROVED', 'Nadia Berg has approved this case.');
    });
    await chooseReceiver('Nadia Berg (Approver)', 'On holiday');
    await pressHandOver();
    await inDialog().findByText(/Nadia Berg approved it in the meantime/);
    expect(inDialog().getByText('Not handed over').closest('[role=alert]')).toHaveTextContent(
      'Nadia Berg has approved this case.',
    );
    expect(optionNames()).toEqual(['Choose a person', NIELS, NOAH]);
    expect(newOwner()).toHaveValue('');
    expect(inDialog().getByLabelText(/^Note/)).toHaveValue('On holiday');
  });

  it('nor is the case called unchanged when it cannot be loaded again', async () => {
    await open(nora, large);
    server.use(
      http.post(`${PATH}/handover`, () => refusal(422, 'HAS_APPROVED', 'Nadia has approved.')),
      noCase(),
    );
    await chooseReceiver('Nadia Berg (Approver)');
    await pressHandOver();
    const alert = (await inDialog().findByText('Not handed over')).closest('[role=alert]');
    expect(alert).toHaveTextContent('what you see may be out of date');
    expect(alert).not.toHaveTextContent('The case is still');
  });
});

describe('giving a case to an approver has a price', () => {
  const never = /can then never approve or reject this case/;

  it('that is said before, and only where the case waits', async () => {
    await open(nora, caseOf(nora));
    await chooseReceiver(NOAH);
    expect(inDialog().getByRole('alert')).toHaveTextContent(
      'Noah Vance can then never approve or reject this case. After this, only Nadia Berg can approve or reject it.',
    );
    await userEvent.selectOptions(newOwner(), NIELS);
    expect(dialog()).not.toHaveTextContent(never);
    cleanup();

    await open(nora, caseOf(nora, event('APPROVED', nadia)));
    await chooseReceiver(NOAH);
    expect(dialog()).not.toHaveTextContent(never);
  });

  it('for the reader too', async () => {
    await open(nadia, caseOf(nora));
    await chooseReceiver('You (Approver)');
    expect(inDialog().getByRole('alert')).toHaveTextContent(
      'You can then never approve or reject this case. After this, only Noah Vance can approve or reject it.',
    );
    expect(inDialog().getByRole('alert')).toHaveTextContent(
      'You can already cancel it or hand it over without owning it, because you are an approver.',
    );
    cleanup();

    await open(nadia, caseOf(nora, event('APPROVED', noah)));
    await chooseReceiver('You (Approver)');
    expect(dialog()).not.toHaveTextContent('You can already cancel it');
  });

  const olga: TeamMember = { id: 'user-olga', name: 'Olga Reyes', role: 'APPROVER' };
  const pat: TeamMember = { id: 'user-pat', name: 'Pat Sorel', role: 'APPROVER' };
  it.each<[string, User, Case, TeamMember[], string, string]>([
    [
      'two are left for one approval',
      nora,
      caseOf(nora),
      [...team, olga],
      NOAH,
      'After this, Nadia Berg or Olga Reyes can approve or reject it.',
    ],
    [
      'the reader is left',
      nadia,
      caseOf(nora),
      team,
      NOAH,
      'After this, only you can approve or reject it.',
    ],
    [
      'nobody is left',
      nora,
      caseOf(nora, handover(nora, nadia, null, 10), handover(nadia, nora)),
      team,
      NOAH,
      'After this, nobody else in your team can approve or reject it. Your team then has too few approvers for this case. It waits until the team has another one.',
    ],
    [
      'one is left for two approvals',
      nora,
      caseWith(twoMillion),
      team,
      NOAH,
      'After this, only Nadia Berg can approve or reject it. Your team then has too few approvers for this case. It waits until the team has another one.',
    ],
    [
      'nobody is left for two approvals',
      nora,
      caseWith(twoMillion),
      team.filter(({ id }) => id !== nadia.id),
      NOAH,
      'After this, nobody else in your team can approve or reject it. Your team then has too few approvers for this case. It waits until the team has two more.',
    ],
    [
      'two are left for two approvals',
      nora,
      caseWith(twoMillion),
      [...team, olga],
      NOAH,
      'After this, Nadia Berg or Olga Reyes can approve or reject it. Both have to approve it.',
    ],
    [
      'three are left for two approvals',
      nora,
      caseWith(twoMillion),
      [...team, olga, pat],
      NOAH,
      'After this, Nadia Berg, Olga Reyes or Pat Sorel can approve or reject it. Two of them have to approve it.',
    ],
    [
      'the first approval is there',
      nora,
      caseWith(twoMillion, approvedBy(nadia)),
      [...team, olga],
      NOAH,
      'After this, only Olga Reyes can approve it.',
    ],
  ])('and names who can still decide: %s', async (_name, person, c, members, option, words) => {
    await open(person, c);
    server.use(answerTeam(members));
    await chooseReceiver(option);
    const alert = inDialog().getByRole('alert');
    expect(alert).toHaveTextContent(words);
    expect(alert.textContent.includes('too few')).toBe(words.includes('too few'));
  });

  it.each<[string, User, string, string]>([
    [
      'a colleague',
      nora,
      NOAH,
      'Noah Vance has owned this case before, and so cannot approve or reject it anyway.',
    ],
    [
      'the reader',
      noah,
      'You (Approver)',
      'You have owned this case before, and so cannot approve or reject it anyway.',
    ],
  ])('that is not new for a former owner: %s', async (_name, person, option, words) => {
    await open(person, caseOf(nora, handover(nora, noah, null, 10), handover(noah, nora)));
    await chooseReceiver(option);
    expect(dialog()).toHaveTextContent(words);
    expect(dialog()).not.toHaveTextContent(never);
    expect(inDialog().queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('a handover is checked while typing', () => {
  it('without a person, and with a note that is too long', async () => {
    await open(nora, caseOf(nora));
    const { posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    await userEvent.click(button('Hand over'));
    await offersPerson(NIELS);
    await pressHandOver();
    expect(newOwner()).toBeInvalid();
    expect(newOwner()).toHaveFocus();
    expect(newOwner()).toHaveAccessibleDescription(/Choose who takes the case over/);
    await userEvent.selectOptions(newOwner(), NIELS);
    expect(newOwner()).toBeValid();
    await paste(/^Note/, 'x'.repeat(501));
    const note = inDialog().getByLabelText(/^Note/);
    expect(note).toHaveAccessibleDescription(/1 character too many/);
    await pressHandOver();
    expect(note).toHaveFocus();
    expect(posted).not.toHaveBeenCalled();
  });

  it('a note of spaces is none', async () => {
    await open(nora, caseOf(nora));
    const after = caseOf(nora, handover(nora, niels));
    const { posted } = actingApi('handover', after, () => HttpResponse.json(after));
    await chooseReceiver(NIELS, '   ');
    await pressHandOver();
    await main().findByText('You handed the case over to Niels Aro');
    expect(posted).toHaveBeenCalledExactlyOnceWith({ userId: niels.id });
  });
});

describe('without the team nobody can be chosen', () => {
  it('while it is loading, and when it cannot be loaded', async () => {
    await open(nora, caseOf(nora));
    const { posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get('/api/team', async () => {
        await released;
        return refusal(500, 'INTERNAL_ERROR', 'It broke.');
      }),
    );
    await userEvent.click(button('Hand over'));
    expect(optionNames()).toEqual(['Loading your team…']);
    await pressHandOver();
    expect(newOwner()).toHaveAccessibleDescription(/still being loaded/);

    release();
    const title = await inDialog().findByText('Your team could not be loaded');
    expect(title.closest('[role=alert]')).toHaveTextContent('It broke.');
    await pressHandOver();
    expect(newOwner()).toHaveAccessibleDescription(/Load your team again first/);
    expect(posted).not.toHaveBeenCalled();

    server.use(answerTeam());
    await userEvent.click(inDialog().getByRole('button', { name: 'Try again' }));
    expect(await offersPerson(NIELS)).toBeInTheDocument();
    expect(inDialog().queryByText('Your team could not be loaded')).not.toBeInTheDocument();
    expect(newOwner()).toHaveFocus();
  });

  it('nor when the second try finds nobody, which takes the focus', async () => {
    await open(nora, caseOf(nora));
    server.use(http.get('/api/team', () => refusal(500, 'INTERNAL_ERROR', 'It broke.')));
    await userEvent.click(button('Hand over'));
    await inDialog().findByText('Your team could not be loaded');
    server.use(answerTeam(team.filter(({ id }) => id === nora.id)));
    await userEvent.click(inDialog().getByRole('button', { name: 'Try again' }));
    const title = await inDialog().findByText('Nobody can take this case over now');
    expect(title.closest('[role=alert]')).toHaveFocus();
  });

  it.each<[string, TeamMember[], Case, string]>([
    [
      'alone in the team',
      team.filter(({ id }) => id === nora.id),
      caseOf(nora),
      'Your team has no other trader or approver.',
    ],
    [
      'the only other one has approved it',
      team.filter(({ id }) => id === nora.id || id === nadia.id),
      caseWith(twoMillion, approvedBy(nadia)),
      'Nadia Berg cannot, because whoever has approved a case cannot become its owner. Your team has nobody else.',
    ],
  ])('%s', async (_name, members, c, why) => {
    await open(nora, c);
    server.use(answerTeam(members));
    await userEvent.click(button('Hand over'));
    const title = await inDialog().findByText('Nobody can take this case over now');
    expect(title.closest('[role=alert]')).toHaveTextContent(why);
    expect(
      inDialog()
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Go back']);
  });
});

describe('a lost handover is looked up', () => {
  const counted = (by: User, ...later: CaseEvent[]) =>
    caseOf(nora, handover(by, niels, 'On holiday'), ...later);

  it.each([
    ['the owner', nora],
    ['an approver', nadia],
  ])('at once, for %s', async (_name, person) => {
    await open(person, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => {
      state.c = counted(person);
      return HttpResponse.error();
    });
    await chooseReceiver(NIELS, 'On holiday');
    await pressHandOver();
    expect(await main().findByText('You handed the case over to Niels Aro')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('again is safe');
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('and who owns it by now', async () => {
    await open(nadia, caseOf(nora));
    const { state } = actingApi('handover', caseOf(nora), () => {
      state.c = counted(nadia, handover(niels, noah, null, 12));
      return HttpResponse.error();
    });
    await chooseReceiver(NIELS);
    await pressHandOver();
    const title = await main().findByText('You handed the case over to Niels Aro');
    expect(title.parentElement).toHaveTextContent('By now Noah Vance owns the case.');
    expect(title.parentElement).not.toHaveTextContent('Niels Aro owns the case');
  });

  it('before it is sent again, so that no later handover is undone', async () => {
    await open(nadia, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    server.use(noCase());
    await chooseReceiver(NIELS, 'On holiday');
    await pressHandOver();
    await inDialog().findByText('The case may have been handed over, or not');
    expect(document.body).not.toHaveTextContent('again is safe');

    await pressHandOver();
    expect(await inDialog().findByText('Nothing was sent again')).toBeVisible();
    expect(inDialog().getByLabelText(/^Note/)).toHaveValue('On holiday');
    expect(newOwner()).toHaveDisplayValue(NIELS);

    state.c = counted(nadia, handover(niels, noah, null, 12));
    server.use(answerWith(() => HttpResponse.json(state.c)));
    await pressHandOver();
    expect(await main().findByText('You handed the case over to Niels Aro')).toBeVisible();
    expect(main().getByText(/By now Noah Vance owns the case/)).toBeVisible();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('and is asked about anew when something else has happened', async () => {
    await open(nadia, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    server.use(noCase());
    await chooseReceiver(NIELS);
    await pressHandOver();
    await inDialog().findByText('The case may have been handed over, or not');
    state.c = caseOf(nora, handover(nora, noah));
    server.use(answerWith(() => HttpResponse.json(state.c)));
    await pressHandOver();
    expect(await inDialog().findByText(/Nora Lind handed it over to Noah Vance/)).toBeVisible();
    expect(inDialog().getByText('Nothing was sent again')).toBeVisible();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, 'FORBIDDEN'],
    [409, 'ALREADY_OWNER'],
  ] as const)('when it is repeated and answered %i', async (status, code) => {
    await open(nora, caseOf(nora));
    let sent = 0;
    const { state } = actingApi('handover', caseOf(nora), () => {
      sent += 1;
      if (sent === 1) return HttpResponse.error();
      state.c = counted(nora); // the first one has arrived after the look
      return refusal(status, code, 'No.');
    });
    await chooseReceiver(NIELS, 'On holiday');
    await pressHandOver();
    await inDialog().findByText('The case may have been handed over, or not');
    await pressHandOver();
    expect(await main().findByText('You handed the case over to Niels Aro')).toBeVisible();
    expect(sent).toBe(2);
  });

  it('when the dialog is left, and nothing is offered until the case is loaded', async () => {
    await open(nadia, caseOf(nora));
    actingApi('handover', caseOf(nora), () => HttpResponse.error());
    server.use(noCase());
    await chooseReceiver(NIELS, 'On holiday');
    await pressHandOver();
    await inDialog().findByText('The case may have been handed over, or not');
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    const title = await main().findByText('It is not certain whether the case was handed over');
    expect(title.closest('[role=alert]')).toHaveTextContent(
      'You had chosen Niels Aro, with the note On holiday',
    );
    expect(buttonNames()).toEqual(['Load the case again']);

    server.use(answerCase(caseOf(nora)));
    await userEvent.click(await loadButton());
    expect(await main().findByText('The case has not been handed over so far')).toBeVisible();
    expect(main().getByText(/still want to hand it over, do it once more/)).toBeVisible();
    expect(button(TAKE)).toBeVisible();
  });
});

describe('a lost handover goes by who was sent, not by who is chosen now', () => {
  const people: [string, User][] = [
    ['the owner', nora],
    ['an approver', nadia],
  ];
  const mayHaveCounted = () => inDialog().findByText('The case may have been handed over, or not');
  const expectSentToNiels = async () => {
    const title = await main().findByText('You handed the case over to Niels Aro');
    expect(title.closest('[tabindex]')).toHaveTextContent('Niels Aro owns the case now.');
    expect(main().queryByText(/You did not/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  };

  it.each(people)('loaded before the second press, for %s', async (_name, person) => {
    await open(person, caseOf(nora));
    const { posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    server.use(noCase());
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.selectOptions(newOwner(), NOAH);
    server.use(answerCase(caseOf(nora, handover(person, niels))));
    comeBack();
    await expectSentToNiels();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it.each(people)('loaded by the second press, for %s', async (_name, person) => {
    await open(person, caseOf(nora));
    const { posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    server.use(noCase());
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.selectOptions(newOwner(), NOAH);
    server.use(answerCase(caseOf(nora, handover(person, niels))));
    await pressHandOver();
    await expectSentToNiels();
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('the first arrives before the second, which is refused', async () => {
    await open(nora, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => {
      if (posted.mock.calls.length === 1) return HttpResponse.error();
      state.c = caseOf(nora, handover(nora, niels));
      return refusal(403, 'FORBIDDEN', 'No.');
    });
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.selectOptions(newOwner(), NOAH);
    await pressHandOver();
    await expectSentToNiels();
    expect(posted).toHaveBeenLastCalledWith({ userId: noah.id });
  });

  it('the first arrives after the second to somebody else', async () => {
    await open(nadia, caseOf(nora));
    const second = caseOf(nora, handover(nadia, noah));
    const { state, posted } = actingApi('handover', caseOf(nora), () => {
      if (posted.mock.calls.length === 1) return HttpResponse.error();
      state.c = second;
      return HttpResponse.json(second);
    });
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.selectOptions(newOwner(), NOAH);
    await pressHandOver();
    await main().findByText('You handed the case over to Noah Vance');
    state.c = caseOf(nora, handover(nadia, noah), handover(nadia, niels, null, 12));
    comeBack();
    await expectSentToNiels();
    expect(
      main().getByText('You yourself handed it over to Noah Vance before that.'),
    ).toBeVisible();
  });

  it.each([
    ['somebody else is chosen', NOAH, ' You had chosen Noah Vance, with the note On holiday'],
    ['nobody is chosen any more', 'Choose a person', ' You had typed: On holiday'],
  ])(
    'when it is left and not certain, it names who was sent: %s',
    async (_name, choice, chosen) => {
      await open(nadia, caseOf(nora));
      actingApi('handover', caseOf(nora), () => HttpResponse.error());
      server.use(noCase());
      await chooseReceiver(NIELS);
      await userEvent.type(inDialog().getByLabelText('Note (optional)'), 'On holiday');
      await pressHandOver();
      await mayHaveCounted();
      await userEvent.selectOptions(newOwner(), choice);
      await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
      const title = await main().findByText('It is not certain whether the case was handed over');
      expect(title.closest('[role=alert]')).toHaveTextContent(
        `You had sent it to Niels Aro, without a clear answer.${chosen}`,
      );
    },
  );

  it.each([
    ['only the first', [niels]],
    ['only the second', [noah]],
    ['the first, then the second', [niels, noah]],
    ['the second, then the first', [noah, niels]],
  ])('of two without an answer, %s arrives', async (_name, arrived) => {
    await open(nadia, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.selectOptions(newOwner(), NOAH);
    await pressHandOver();
    await mayHaveCounted();
    expect(posted.mock.calls).toEqual([[{ userId: niels.id }], [{ userId: noah.id }]]);

    state.c = caseOf(nora, ...arrived.map((to, index) => handover(nadia, to, null, 11 + index)));
    comeBack();
    const last = arrived.at(-1)!.name;
    const title = await main().findByText(`You handed the case over to ${last}`);
    expect(title.closest('[tabindex]')).toHaveTextContent(`${last} owns the case now.`);
    const before = main().queryAllByText(/before that\.$/);
    expect(before.map(({ textContent }) => textContent)).toEqual(
      arrived.slice(0, -1).map(({ name }) => `You yourself handed it over to ${name} before that.`),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starting again looks first, also after another dialog', async () => {
    await open(nadia, caseOf(nora));
    const { state, posted } = actingApi('handover', caseOf(nora), () => HttpResponse.error());
    await chooseReceiver(NIELS);
    await pressHandOver();
    await mayHaveCounted();
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    await main().findByText('The case has not been handed over so far');
    await userEvent.click(button('Cancel the case'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));

    await chooseReceiver(NOAH);
    server.use(noCase());
    await pressHandOver();
    expect(await inDialog().findByText('Nothing was sent again')).toBeVisible();
    state.c = caseOf(nora, handover(nadia, niels));
    server.use(answerWith(() => HttpResponse.json(state.c)));
    await pressHandOver();
    await expectSentToNiels();
    expect(posted).toHaveBeenCalledTimes(1);
  });
});

it('a dialog that went away does not come back by itself', async () => {
  await open(nora, caseOf(nora));
  await chooseReceiver(NOAH, 'On holiday');
  server.use(answerCase(caseOf(nora, handover(nadia, niels))));
  comeBack();
  expect(await main().findByText('You did not hand the case over')).toBeVisible();
  server.use(answerCase(caseOf(nora, handover(nadia, niels), handover(niels, nora, null, 12))));
  comeBack();
  const again = await main().findByText('You can still hand it over, if that is right now.');
  expect(again.closest('[role=alert]')).toHaveTextContent(
    'You had chosen Noah Vance, with the note On holiday',
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(buttonNames()).toEqual(['Cancel the case', 'Hand over']);
});

describe('the notice about a handover says what followed', () => {
  it.each<[string, Case, string, RegExp]>([
    [
      'cancelled by now',
      caseWith(
        twoMillion,
        approvedBy(nadia),
        { event: handover(nora, niels) },
        { event: event('CANCELLED', niels, null, 12) },
      ),
      'By now the case is cancelled. The history shows what has happened since.',
      /owns the case now|tell Niels|approval by/,
    ],
    [
      'approved by now',
      caseWith(
        twoMillion,
        approvedBy(nadia),
        { event: handover(nora, niels) },
        approvedBy(noah, 12),
      ),
      'Niels Aro owns the case now. The history shows what has happened since. No message is sent, so tell Niels Aro. The approvals by Nadia Berg and Noah Vance stay.',
      /By now/,
    ],
  ])('%s', async (_name, after, words, never) => {
    const before = caseWith(twoMillion, approvedBy(nadia));
    await open(nora, before);
    const { state } = actingApi('handover', before, () => {
      state.c = after;
      return HttpResponse.error();
    });
    await chooseReceiver(NIELS);
    await pressHandOver();
    const title = await main().findByText('You handed the case over to Niels Aro');
    expect(title.parentElement).toHaveTextContent(words);
    expect(title.parentElement).not.toHaveTextContent(never);
  });
});

describe('an act on a case that changed hands is explained', () => {
  interface Meeting {
    person: User;
    before: Case;
    act: () => Promise<void>;
    path: string;
    after: Case;
    words: string[];
    /** What the person had entered. */
    kept: string[];
    left: string[];
  }
  const APPROVED = event('APPROVED', nadia, null, 10);
  const cancelIt = async () => {
    await userEvent.click(button('Cancel the case'));
    await paste(/^Reason/, 'What I typed');
    await userEvent.click(inDialog().getByRole('button', { name: 'Cancel the case' }));
  };
  const handItOver = async () => {
    await chooseReceiver(NOAH, 'What I typed');
    await pressHandOver();
  };
  const meetings: [string, Meeting][] = [
    [
      'a handover by the old owner',
      {
        person: nora,
        before: caseOf(nora),
        act: handItOver,
        path: 'handover',
        after: caseOf(nora, handover(nadia, niels)),
        words: [
          'You did not hand the case over',
          'Nadia Berg handed it over to Niels Aro',
          'You had chosen Noah Vance, with the note What I typed',
        ],
        kept: ['Noah Vance', 'What I typed'],
        left: [],
      },
    ],
    [
      'a cancellation by the old owner',
      {
        person: nora,
        before: caseOf(nora, APPROVED),
        act: cancelIt,
        path: 'cancel',
        after: caseOf(nora, APPROVED, handover(nadia, nadia)),
        words: ['You did not cancel the case', 'Nadia Berg took it over', 'What I typed'],
        kept: ['What I typed'],
        left: ['Settle'],
      },
    ],
    [
      'an approval by the new owner',
      {
        person: noah,
        before: caseOf(nora),
        act: async () => {
          await userEvent.click(button('Approve'));
          await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
        },
        path: 'approve',
        after: caseOf(nora, handover(nadia, noah)),
        words: ['You did not approve the case', 'Nadia Berg handed it over to you'],
        kept: [],
        left: ['Cancel the case', 'Hand over'],
      },
    ],
    [
      'a handover by an approver',
      {
        person: nadia,
        before: caseOf(nora),
        act: handItOver,
        path: 'handover',
        after: caseOf(nora, handover(nora, niels)),
        words: [
          'You did not hand the case over',
          'Nora Lind handed it over to Niels Aro',
          'You can still hand it over, if that is right now.',
        ],
        kept: ['Noah Vance', 'What I typed'],
        left: ['Approve', 'Reject', 'Cancel the case', TAKE],
      },
    ],
  ];
  const answers = [
    [403, 'FORBIDDEN'],
    [409, 'INVALID_STATE'],
  ] as const;

  for (const [status, code] of answers) {
    it.each(meetings)(`${status}: %s`, async (_name, meeting) => {
      await open(meeting.person, meeting.before);
      const { state } = actingApi(meeting.path, meeting.before, () => {
        state.c = meeting.after;
        return refusal(status, code, 'No.');
      });
      await meeting.act();
      const title = await main().findByText(meeting.words[0]!);
      const notice = title.closest('[role=alert]');
      for (const words of meeting.words) expect(notice).toHaveTextContent(words);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(buttonNames()).toEqual(meeting.left);
    });
  }

  it.each(meetings)('403 and no case: %s', async (_name, meeting) => {
    await open(meeting.person, meeting.before);
    server.use(
      http.post(`${PATH}/${meeting.path}`, () => refusal(403, 'FORBIDDEN', 'No.')),
      noCase(),
    );
    await meeting.act();
    const title = await main().findByText('The case has changed, but cannot be loaded');
    const notice = title.closest('[role=alert]');
    expect(notice).toHaveTextContent('It is not certain where the case stands now');
    for (const words of meeting.kept) expect(notice).toHaveTextContent(words);
    expect(document.body).not.toHaveTextContent(/Not handed over|The case is still/);
    expect(buttonNames()).toEqual(['Load the case again']);

    server.use(answerCase(meeting.after));
    await userEvent.click(await loadButton());
    const after = await main().findByText(meeting.words[0]!);
    expect(after).toBeVisible();
    expect(after.closest('[role=alert]')).toHaveFocus();
    expect(buttonNames()).toEqual(meeting.left);
  });

  it('a repeated handover answered 403, without the case: the history decides later', async () => {
    await open(nora, caseOf(nora));
    let sent = 0;
    actingApi('handover', caseOf(nora), () => {
      sent += 1;
      if (sent === 1) return HttpResponse.error();
      server.use(noCase());
      return refusal(403, 'FORBIDDEN', 'No.');
    });
    await handItOver();
    await inDialog().findByText('The case may have been handed over, or not');
    await pressHandOver();
    const title = await main().findByText('The case has changed, but cannot be loaded');
    expect(title.closest('[role=alert]')).toHaveTextContent(
      'You had chosen Noah Vance, with the note What I typed',
    );
    server.use(answerCase(caseOf(nora, handover(nora, noah, 'What I typed'))));
    await userEvent.click(await loadButton());
    expect(await main().findByText('You handed the case over to Noah Vance')).toBeVisible();
  });

  it('a cancelled case', async () => {
    await open(nora, caseOf(nora));
    const { state } = actingApi('handover', caseOf(nora), () => {
      state.c = caseOf(nora, event('CANCELLED', nadia, null, 11));
      return refusal(409, 'INVALID_STATE', 'No.');
    });
    await handItOver();
    const title = await main().findByText('You did not hand the case over');
    expect(title.closest('[role=alert]')).toHaveTextContent('Nadia Berg cancelled it');
    expect(buttonNames()).toEqual([]);
  });

  it.each([
    ['to a colleague', nadia, niels, 'Nadia Berg handed it over to Niels Aro in the meantime.'],
    ['to the reader', nadia, noah, 'Nadia Berg handed it over to you in the meantime.'],
    ['by an approver to themselves', nadia, nadia, 'Nadia Berg took it over in the meantime.'],
    ['by the reader', noah, noah, 'You yourself took it over in the meantime.'],
  ])('news in the open dialog: %s', async (_name, by, to, words) => {
    await open(noah, caseOf(nora));
    await userEvent.click(button('Cancel the case'));
    server.use(answerCase(caseOf(nora, handover(by, to))));
    comeBack();
    expect(await inDialog().findByText(words)).toBeVisible();
  });
});

describe('the words follow the owner', () => {
  const given = handover(nora, niels, null, 10);

  it('beside the buttons and in the dialogs', async () => {
    await open(nadia, caseOf(nora, given));
    expect(button(TAKE).parentElement).toHaveTextContent('while Niels Aro is away');
    await userEvent.click(button('Approve'));
    expect(dialog()).toHaveTextContent(
      'another approver or Niels Aro, who owns it, can still cancel',
    );
    expect(inDialog().getByText('Owner').parentElement).toHaveTextContent('Niels Aro');
    expect(inDialog().getByText('Created by').parentElement).toHaveTextContent('Nora Lind');
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    await userEvent.click(button('Reject'));
    expect(dialog()).toHaveTextContent(
      'Niels Aro, your team and the administrators can read it in the history.',
    );
  });

  it('after a rejection', async () => {
    await open(nadia, caseOf(nora, given));
    const after = caseOf(nora, given, event('REJECTED', nadia, 'No.', 11));
    actingApi('reject', after, () => HttpResponse.json(after));
    await userEvent.click(button('Reject'));
    await paste(/^Reason/, 'No.');
    await userEvent.click(inDialog().getByRole('button', { name: 'Reject the case' }));
    const title = await main().findByText('You rejected the case');
    expect(title.parentElement).toHaveTextContent('Niels Aro sees this when opening the case.');
  });

  it('after an approval that has not seen the handover', async () => {
    await open(nadia, caseOf(nora));
    const after = caseOf(nora, given, event('APPROVED', nadia, null, 11));
    actingApi('approve', after, () => HttpResponse.json(after));
    await userEvent.click(button('Approve'));
    await userEvent.click(inDialog().getByRole('button', { name: 'Approve the case' }));
    const title = await main().findByText('You approved the case');
    expect(title.parentElement).toHaveTextContent(
      'Nora Lind handed it over to Niels Aro before that.',
    );
    expect(title.parentElement).toHaveTextContent('Tell Niels Aro that the trade can go ahead.');
  });

  it('after a handover that has not seen the one before', async () => {
    await open(nadia, caseOf(nora));
    const after = caseOf(nora, given, handover(nadia, noah));
    actingApi('handover', after, () => HttpResponse.json(after));
    await chooseReceiver(NOAH);
    await pressHandOver();
    const title = await main().findByText('You handed the case over to Noah Vance');
    expect(title.parentElement).toHaveTextContent(
      'Nora Lind handed it over to Niels Aro before that.',
    );
    expect(title.parentElement).toHaveTextContent(
      'Noah Vance owns the case now. No message is sent, so tell Noah Vance and Niels Aro.',
    );
  });
});

describe('taking a case over is called so', () => {
  it('from the button to its progress', async () => {
    await open(nadia, caseOf(nora));
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    const after = caseOf(nora, handover(nadia, nadia));
    actingApi('handover', caseOf(nora), async () => {
      await released;
      return HttpResponse.json(after);
    });
    await userEvent.click(button(TAKE));
    expect(inDialog().getByRole('heading', { name: 'Hand over case-0001?' })).toBeVisible();
    expect(inDialog().getByRole('button', { name: 'Hand the case over' })).toBeVisible();
    await offersPerson(NIELS);
    await userEvent.selectOptions(newOwner(), NIELS);
    expect(inDialog().getByRole('button', { name: 'Hand over to Niels Aro' })).toBeVisible();
    await userEvent.selectOptions(newOwner(), 'You (Approver)');
    expect(inDialog().getByRole('heading', { name: 'Take over case-0001?' })).toBeVisible();
    await pressHandOver();
    expect(inDialog().getByRole('button', { name: 'Taking over…' })).toBeVisible();
    release();
    expect(await main().findByText('You took the case over')).toBeVisible();
  });

  it('after a lost answer, also when somebody else is chosen since', async () => {
    await open(nadia, caseOf(nora));
    actingApi('handover', caseOf(nora), () => HttpResponse.error());
    await chooseReceiver('You (Approver)');
    await pressHandOver();
    await userEvent.selectOptions(newOwner(), NIELS);
    expect(await inDialog().findByText('The case may have been taken over, or not')).toBeVisible();
    await userEvent.selectOptions(newOwner(), 'You (Approver)');
    await userEvent.click(inDialog().getByRole('button', { name: 'Go back' }));
    const title = await main().findByText('The case has not been taken over so far');
    expect(title.closest('[role=alert]')).toHaveTextContent(
      /If you still want to take it over, do it once more\.\s*You had chosen yourself/,
    );
  });

  it('after a refusal', async () => {
    await open(nadia, caseOf(nora));
    const { state } = actingApi('handover', caseOf(nora), () => {
      state.c = caseOf(nora, handover(nora, niels));
      return refusal(409, 'INVALID_STATE', 'No.');
    });
    await chooseReceiver('You (Approver)');
    await pressHandOver();
    const title = await main().findByText('You did not take the case over');
    expect(title.closest('[role=alert]')).toHaveTextContent('You can still take it over');
  });
});

describe('the top card says whose case it is', () => {
  const top = () => main().getByText(/^Owner: /).parentElement;
  const handedAt = formatMoment('2027-03-10T11:00:00.000Z'); // in the zone of this computer

  it.each<[string, User, Case, string]>([
    ['without a handover', niels, caseOf(nora), 'Owner: Nora Lind'],
    ['to its owner', nora, caseOf(nora), 'Owner: you'],
    [
      'with the note, to the new owner',
      niels,
      caseOf(nora, handover(nora, niels, 'Call the client')),
      `Owner: youNora Lind handed it over on ${handedAt}.Note: Call the client`,
    ],
    [
      'to an administrator, with the last of two handovers',
      adam,
      caseOf(nora, handover(nora, niels, 'Old', 10), handover(nadia, nadia)),
      `Owner: Nadia BergNadia Berg took it over from Niels Aro on ${handedAt}.`,
    ],
    [
      'to whoever took it over',
      nadia,
      caseOf(nora, handover(nadia, nadia)),
      `Owner: youYou took it over from Nora Lind on ${handedAt}.`,
    ],
    [
      'and only that once it is final',
      nora,
      caseOf(nora, handover(nora, niels, 'Old', 10), event('CANCELLED', niels, null, 12)),
      'Owner: Niels Aro',
    ],
  ])('%s', async (_name, person, c, words) => {
    await open(person, c);
    expect(top()?.textContent).toBe(words);
  });
});

it.each<[string, User, string]>([
  ['a trader', nora, 'Next: an approver of team North decides, but not Nadia Berg'],
  ['the owner', nadia, 'Next: another approver of team North decides'],
])('an approver who took the case over does not decide: %s', async (_name, person, headline) => {
  await open(person, caseOf(nora, handover(nadia, nadia)));
  expect(main().getByRole('heading', { name: headline })).toBeVisible();
});

describe('an approval from before a handover still counts', () => {
  const before = caseWith(twoMillion, approvedBy(nadia));
  const after = caseWith(twoMillion, approvedBy(nadia), { event: handover(nora, niels) });

  it('which the dialog and the notice say', async () => {
    await open(nora, before);
    actingApi('handover', after, () => HttpResponse.json(after));
    await chooseReceiver(NIELS);
    expect(dialog()).toHaveTextContent('The approval by Nadia Berg stays.');
    await pressHandOver();
    const title = await main().findByText('You handed the case over to Niels Aro');
    expect(title.parentElement).toHaveTextContent('The approval by Nadia Berg stays.');
    expect(main().getByText('1 of 2')).toBeVisible();
  });

  it('for the one who gave it', async () => {
    await open(nadia, after);
    expect(buttonNames()).toEqual(['Reject', 'Cancel the case', 'Hand over']);
    expect(
      main().getByText(/Nobody who owns or has owned it can approve or reject it/),
    ).toBeVisible();
    expect(button('Hand over').parentElement).not.toHaveTextContent('take it over yourself');
  });

  it('for the other one', async () => {
    await open(noah, after);
    expect(button('Approve').parentElement).toHaveTextContent(
      'Yours is the last of two approvals.',
    );
  });
});
