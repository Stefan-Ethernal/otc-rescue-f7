import type { Case, CaseEvent, CaseEventType, CaseStatus, Client, Desk, User } from '@otc/contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

/** A case of the creator to which these things have happened since. */
function caseOf(creator: User, ...since: CaseEvent[]): Case {
  const created = event('CREATED', creator);
  const last = since.at(-1);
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
    events: [created, ...since],
  };
}

const PATH = '/api/cases/case-0001';
const answerCase = (c: Case) => http.get(PATH, () => HttpResponse.json(c));
const noCase = () => http.get(PATH, () => refusal(500, 'INTERNAL_ERROR', 'It broke.'));

/** The first test of the file also waits for the code of the page. */
const findHistory = () => screen.findByRole('list', { name: 'History' }, { timeout: 5_000 });

/** Opens the page of the case as this person and waits until it is there. */
async function open(person: User, c: Case): Promise<void> {
  server.use(
    sessionOf(person),
    answerCase(c),
    http.get('/api/desks', () => HttpResponse.json([quarry])),
    http.get('/api/clients', () => HttpResponse.json([copperfield])),
  );
  render(<App />);
  await findHistory();
}

const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('dialog');
const inDialog = () => within(dialog());
const history = () => screen.getByRole('list', { name: 'History' });
const main = () => within(screen.getByRole('main'));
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
  it('to an approver, a trader and somebody who did not create it', async () => {
    await open(nadia, caseOf(nora));
    expect(
      main()
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Approve', 'Reject', 'Cancel the case']);
  });

  it('to a trader of the team: who has to act instead', async () => {
    await open(niels, caseOf(nora));
    expect(main().queryByRole('button')).not.toBeInTheDocument();
    expect(main().getByText(/Only Nora Lind, who created it, or an approver/)).toBeVisible();
  });
});

it('an approver is told about their own case', async () => {
  await open(nadia, caseOf(nadia));
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  expect(main().getByText(/You created this case, so another approver/)).toBeVisible();
});

it('a partly settled case says who settles the rest', async () => {
  await open(nora, {
    ...caseOf(nora, event('APPROVED', nadia)),
    status: 'PARTIALLY_SETTLED',
    settledAmount: '100000.00',
  });
  expect(
    main().getByText('Next: team North settles the rest of the trade at Quarry Lane Markets'),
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
      main().getByText('Settles all that is left. You need its reference. This is final.'),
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
        'The trade is done, and you have the reference of its settlement. This is final.',
      ),
    ).toBeVisible();
    await userEvent.click(button('Settle'));
    expect(
      inDialog().getByText(
        'You record that the trade with Quarry Lane Markets is settled. This is final: afterwards nobody can change or cancel the case.',
      ),
    ).toBeVisible();
  });
});

it('an approver learns until when an approved case can be cancelled', async () => {
  await open(nadia, caseOf(nora));
  await userEvent.click(button('Approve'));
  expect(dialog()).toHaveTextContent(
    'You cannot take an approval back, but the case can be cancelled until its first settlement, even if that covers only a part of the amount.',
  );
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
    ['reject', nadia, caseOf(nora), 'Reject', 'Reject the case', /^Reason/, 'Enter the reason'],
    [
      'settle',
      nora,
      caseOf(nora, event('APPROVED', nadia)),
      'Settle',
      'Settle the case',
      /^Reference/,
      'Enter the reference',
    ],
  ])('%s', async (path, person, c, name, submit, label, missing) => {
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
    expect(await inDialog().findByRole('alert')).toHaveTextContent('OTC Rescue did not answer');
    expect(sent).toHaveBeenCalledTimes(1);
    expect(field()).toHaveValue('What I typed');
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

it('an action is sent once and the focus stays on the page', async () => {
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
