import type { Client, ImportLineError, User } from '@otc/contract';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app';
import { adam, refusal, sessionOf, startTestServer } from '../test-server';

const HEADER = 'id,name,jurisdiction,consentExpiresOn,teamId';
const LINE = 'client-90,Marlow Trading,DE,2028-12-31,team-north';

const server = startTestServer();

beforeEach(() => {
  window.history.replaceState(null, '', '/import');
  server.use(
    sessionOf(adam),
    http.get('/api/clients', () => HttpResponse.json([])),
  );
  // jsdom has the element, but not these methods.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

const main = () => within(screen.getByRole('main'));
const field = () => screen.getByLabelText(/^CSV file/);
const importButton = () => screen.getByRole('button', { name: 'Import' });
const csv = (name = 'clients.csv', text = `${HEADER}\n${LINE}\n`) =>
  new File([text], name, { type: 'text/csv' });

async function openImport(): Promise<void> {
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Import clients' })).toBeVisible();
}

async function choose(...files: File[]): Promise<void> {
  // A browser lets a person choose any file, whatever the field prefers.
  await userEvent.upload(field(), files, { applyAccept: false });
}

const confirmButton = () => screen.findByRole('button', { name: 'Import these clients' });

/** Imports a file that has a preview. */
async function importFile(file = csv()): Promise<void> {
  await choose(file);
  await userEvent.click(importButton());
  await userEvent.click(await confirmButton());
}

/** Imports a file that the page cannot read, or without clients: there is nothing to preview. */
async function importWithoutPreview(file: File): Promise<void> {
  await choose(file);
  await userEvent.click(importButton());
}

/** The name of a file as a sentence shows it, kept apart from the direction of the text around it. */
const quoted = (name: string) => `“\u2068${name}\u2069”`;

const answerWith = (answer: () => Response | Promise<Response>) =>
  server.use(http.post('/api/clients/import', answer));

const imported = (created: number, updated: number) => () =>
  HttpResponse.json({ created, updated });

const refused = (message: string, errors: ImportLineError[]) => () =>
  HttpResponse.json({ code: 'IMPORT_INVALID', message, details: { errors } }, { status: 422 });

/** An answer that comes when `give` is called. */
function heldAnswer(answer: () => Response) {
  let give: () => void = () => undefined;
  const given = new Promise<void>((resolve) => (give = resolve));
  let requests = 0;
  answerWith(async () => {
    requests += 1;
    await given;
    return answer();
  });
  return { give: () => give(), requests: () => requests };
}

const marlow: Client = {
  id: 'client-90',
  name: 'Marlow Trading',
  jurisdiction: 'DE',
  consentExpiresOn: '2028-12-31',
  teamId: 'team-north',
  consentValid: true,
};

/** Clients that are there, until `add` is called, without the new one. */
function clientList() {
  const clients = [{ ...marlow, id: 'client-01', name: 'Alder Quay Group' }];
  server.use(http.get('/api/clients', () => HttpResponse.json(clients)));
  return { add: () => clients.push(marlow) };
}

const goTo = (place: string) =>
  userEvent.click(
    within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: place }),
  );

describe('a file that cannot be read is explained', () => {
  // Without a handler for the import, a request would show another message.
  it('no file', async () => {
    await openImport();
    await userEvent.click(importButton());
    expect(field()).toHaveAccessibleDescription(/Choose a file first/);
    expect(field()).toBeInvalid();
    expect(field()).toHaveFocus();
    await choose(csv());
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it('an empty one', async () => {
    await openImport();
    await choose(csv('nothing.csv', ''));
    expect(field()).toHaveAccessibleDescription(/“\u2068nothing\.csv\u2069” is empty/);
    expect(main().queryByText('nothing.csv')).not.toBeInTheDocument();
  });

  it('a picture', async () => {
    const message = '1 line is wrong, so nothing was imported.';
    const error = {
      line: 1,
      message: `the first line has to be ${HEADER}, separated only by commas or only by semicolons`,
    };
    answerWith(refused(message, [error]));
    await openImport();
    await importWithoutPreview(new File(['\u0089PNG'], 'photo.png', { type: 'image/png' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveTextContent('CSV UTF-8');
    expect(alert).not.toHaveTextContent(/comma/);
    expect(alert).toHaveTextContent('template');
    expect(alert).toHaveTextContent('The other lines were not checked yet');
  });

  it('a refusal of another kind', async () => {
    answerWith(() => refusal(400, 'VALIDATION_ERROR', 'The body is not right.'));
    await openImport();
    await importFile();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`${quoted('clients.csv')} was not imported`);
    expect(alert).toHaveTextContent('The body is not right.');
  });
});

describe('an import without an answer is not called failed', () => {
  it.each([
    ['a lost connection', () => HttpResponse.error()],
    ['a page of a proxy', () => HttpResponse.html('<p>Bad gateway</p>', { status: 502 })],
    ['a failure of the server', () => refusal(500, 'INTERNAL_ERROR')],
  ])('%s', async (_name, answer) => {
    const clients = clientList();
    await openImport();
    await goTo('Clients');
    expect(await screen.findByText('Alder Quay Group')).toBeVisible();
    await goTo('Import clients');
    answerWith(() => {
      clients.add();
      return answer();
    });
    await importFile();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('It is not known whether the clients were imported');
    expect(alert).toHaveTextContent('importing the same file twice does no harm');
    expect(alert).toHaveTextContent('The file is still chosen');
    expect(alert).toHaveTextContent('then already as in the file');
    expect(screen.getByRole('main')).not.toHaveTextContent(/nothing was imported|not imported/i);
    expect(main().getByText('clients.csv')).toBeVisible();

    answerWith(imported(0, 1));
    await userEvent.click(importButton());
    await userEvent.click(await confirmButton());
    expect(await main().findByText('The clients were imported')).toBeVisible();
    await goTo('Clients');
    expect(await screen.findByText('Marlow Trading')).toBeVisible();
  });
});

it('an import runs once and refreshes the clients', async () => {
  const clients = clientList();
  const answer = heldAnswer(imported(1, 0));
  await openImport();
  await goTo('Clients');
  expect(await screen.findByText('Alder Quay Group')).toBeVisible();
  await goTo('Import clients');
  await choose(csv());
  await userEvent.dblClick(importButton());
  await userEvent.dblClick(await confirmButton());
  const busy = await screen.findByRole('button', { name: 'Importing…' });
  expect(busy).toHaveAttribute('aria-disabled', 'true');
  expect(field()).toBeDisabled();
  await userEvent.click(busy);

  // The page may be left and opened again meanwhile.
  await goTo('Clients');
  expect(await screen.findByText('Alder Quay Group')).toBeVisible();
  await goTo('Import clients');
  await userEvent.click(await screen.findByRole('button', { name: 'Importing…' }));

  clients.add();
  answer.give();
  expect(await main().findByText('The clients were imported')).toBeVisible();
  expect(
    main().getByText(/1 new client was added\. No existing client was updated\./),
  ).toBeVisible();
  expect(answer.requests()).toBe(1);
  expect(main().queryByText('clients.csv')).not.toBeInTheDocument();
  await userEvent.click(main().getByRole('link', { name: 'See the clients' }));
  expect(await screen.findByText('Marlow Trading')).toBeVisible();
});

it('an import that ends on another page refreshes the clients', async () => {
  const clients = clientList();
  const answer = heldAnswer(imported(1, 0));
  await openImport();
  await importFile();
  await goTo('Clients');
  expect(await screen.findByText('Alder Quay Group')).toBeVisible();
  expect(screen.queryByText('Marlow Trading')).not.toBeInTheDocument();
  clients.add();
  answer.give();
  expect(await screen.findByText('Marlow Trading')).toBeVisible();
});

it('an import whose answer is lost refreshes a list that is open', async () => {
  const clients = clientList();
  const answer = heldAnswer(() => HttpResponse.error());
  await openImport();
  await importFile();
  await goTo('Clients');
  expect(await screen.findByText('Alder Quay Group')).toBeVisible();
  clients.add();
  answer.give();
  expect(await screen.findByText('Marlow Trading')).toBeVisible();
});

it('the notice of an unknown outcome follows the choice', async () => {
  answerWith(() => HttpResponse.error());
  await openImport();
  await importFile();
  expect(await screen.findByRole('alert')).toHaveTextContent('The file is still chosen');
  await choose(csv('other.csv'));
  expect(screen.getByRole('alert')).not.toHaveTextContent('still chosen');
  expect(screen.getByRole('alert')).toHaveTextContent(`choose ${quoted('clients.csv')} again`);
});

it('a file edited after it was chosen has to be chosen again', async () => {
  const file = csv();
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new DOMException('changed', 'NotReadableError'));
  await openImport();
  await importWithoutPreview(file);
  await waitFor(() => expect(field()).toHaveAccessibleDescription(/not sent.*Choose it again/));
  expect(main().queryByText('clients.csv')).not.toBeInTheDocument();
  expect(main().queryByText(/not known/)).not.toBeInTheDocument();
  expect(field()).toHaveFocus();
  await userEvent.click(importButton());
  expect(field()).toHaveAccessibleDescription(/Choose a file first/);
});

it('what is sent is what was shown, also when the file changes meanwhile', async () => {
  const sent: string[] = [];
  server.use(
    http.post('/api/clients/import', async ({ request }) => {
      sent.push(await request.text());
      return HttpResponse.json({ created: 1, updated: 0 });
    }),
  );
  const file = csv();
  const content = await file.arrayBuffer();
  vi.spyOn(file, 'arrayBuffer')
    .mockResolvedValueOnce(content)
    .mockRejectedValue(new DOMException('changed', 'NotReadableError'));
  await openImport();
  await importFile(file);
  expect(await main().findByText('The clients were imported')).toBeVisible();
  expect(sent).toEqual([`${HEADER}\n${LINE}\n`]);
});

it('an id with an invisible character does not pass for another', async () => {
  await openImport();
  await choose(csv('clients.csv', `${HEADER}\n${LINE.replace('90', '06\u200E')}\n`));
  await userEvent.click(importButton());
  expect(await screen.findByRole('dialog')).toHaveTextContent('client-06[U+200E]');
});

it('a result does not wait for the list of clients', async () => {
  answerWith(imported(1, 0));
  await openImport();
  await choose(csv());
  await userEvent.click(importButton());
  await confirmButton();
  server.use(http.get('/api/clients', () => new Promise<never>(() => undefined)));
  await userEvent.click(await confirmButton());
  expect(await main().findByText('The clients were imported')).toBeVisible();
});

describe('the template does no harm', () => {
  it('saved, it is only the header, and the page explains the rest', async () => {
    await openImport();
    const template = screen.getByRole('link', { name: 'Save an empty template' });
    expect(template).toHaveAttribute('download', 'clients-template.csv');
    const saved = await fetch(template.getAttribute('href')!);
    expect(await saved.text()).toBe(`${HEADER}\n`);
    for (const words of ['team-north', 'team-south', '2028-12-31']) {
      expect(screen.getByRole('main')).toHaveTextContent(words);
    }
  });

  it('imported as it is, it has no clients', async () => {
    answerWith(imported(0, 0));
    await openImport();
    await importWithoutPreview(csv('clients-template.csv', `${HEADER}\n`));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`${quoted('clients-template.csv')} has no clients`);
    expect(main().queryByText('The clients were imported')).not.toBeInTheDocument();
  });
});

it('a second import replaces the result of the first', async () => {
  answerWith(
    refused('2 lines are wrong.', [
      { line: 7, message: 'name is empty' },
      { line: 2, message: 'id is empty' },
    ]),
  );
  await openImport();
  await importFile();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['2', '7']);

  answerWith(refused('1 line is wrong.', [{ line: 3, message: 'teamId is empty' }]));
  await importFile();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('1 line is wrong.'));
  expect(screen.getByRole('alert')).toHaveFocus();
  expect(screen.queryByText('name is empty')).not.toBeInTheDocument();

  answerWith(imported(2, 1));
  await importFile();
  expect(await main().findByText('The clients were imported')).toBeVisible();
  expect(
    main().getByText(/2 new clients were added\. 1 existing client was updated\./),
  ).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('a file that is too large is not sent', async () => {
  const limit = 5 * 1024 * 1024;
  await openImport();
  await choose(csv('huge.csv', 'x'.repeat(limit + 1)));
  expect(field()).toHaveAccessibleDescription(/“\u2068huge\.csv\u2069” is larger than 5 MB/);
  await userEvent.click(importButton()); // there is no handler for a request
  expect(field()).toHaveAccessibleDescription(/Choose a file first/);

  await choose(csv('large.csv', 'x'.repeat(limit)));
  expect(main().getByText('large.csv')).toBeVisible();
  expect(field()).not.toHaveAttribute('aria-invalid');
});

it('a file can be dropped', async () => {
  answerWith(imported(1, 0));
  await openImport();
  fireEvent.drop(field(), { dataTransfer: { files: [csv('a.csv'), csv('b.csv')] } });
  expect(field()).toHaveAccessibleDescription(/You dropped 2 files\. Drop only one\./);
  expect(main().queryByText('a.csv')).not.toBeInTheDocument();

  fireEvent.drop(field(), { dataTransfer: { files: [csv('a.csv')] } });
  expect(main().getByText('a.csv')).toBeVisible();
  expect(field()).not.toHaveAttribute('aria-invalid');
  await userEvent.click(importButton());
  await userEvent.click(await confirmButton());
  expect(await main().findByText('The clients were imported')).toBeVisible();
});

it('a cut list says how many lines are wrong', async () => {
  const message =
    '12,000 lines are wrong, so nothing was imported. The list has only the first 10,000.';
  const errors = Array.from({ length: 10_000 }, (_, index) => ({
    line: index + 2,
    message: 'id is empty',
  }));
  answerWith(refused(message, errors));
  await openImport();
  await importFile();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(message);
  const table = document.querySelector('table')!;
  expect(table.tBodies[0]!.rows).toHaveLength(10_000);
  expect(alert.compareDocumentPosition(table)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
}, 20_000);

const foxglove: Client = {
  id: 'client-06',
  name: 'Foxglove Industries',
  jurisdiction: 'GB',
  consentExpiresOn: '2026-06-30',
  teamId: 'team-south',
  consentValid: false,
};
const FOXGLOVE_RENEWED = 'client-06,Foxglove Industries,GB,2029-06-30,team-south';

const existing = (...clients: Client[]) =>
  server.use(http.get('/api/clients', () => HttpResponse.json(clients)));

it('nothing is sent before the preview is confirmed', async () => {
  existing(foxglove);
  const answer = heldAnswer(imported(1, 1));
  answer.give();
  await openImport();
  await choose(csv('march.csv', `${HEADER}\n${LINE}\n${FOXGLOVE_RENEWED}\n`));
  await userEvent.click(importButton());
  const dialog = await screen.findByRole('dialog', { name: 'Check what will change' });
  expect(dialog).toHaveTextContent('An added client cannot be deleted');
  const [added, changed] = within(dialog).getAllByRole('listitem');
  expect(added).toHaveTextContent('Marlow Trading (client-90)');
  expect(added).toHaveTextContent('31 Dec 2028');
  expect(changed).toHaveTextContent('Foxglove Industries (client-06)');
  expect(changed).toHaveTextContent('Last day of consent: 30 Jun 2026 → 30 Jun 2029');
  expect(changed).not.toHaveTextContent('Name:');

  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(main().getByText('march.csv')).toBeVisible();
  expect(answer.requests()).toBe(0);

  await userEvent.click(importButton());
  await userEvent.click(await confirmButton());
  expect(await main().findByText('The clients were imported')).toBeVisible();
  expect(answer.requests()).toBe(1);
});

it('a long preview names every client', async () => {
  const lines = Array.from({ length: 1_000 }, (_, index) => LINE.replace('90', `${index + 100}`));
  await openImport();
  await choose(csv('many.csv', [HEADER, ...lines].join('\n')));
  await userEvent.click(importButton());
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('1,000 new clients');
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1_000);
});

describe('the preview never guesses', () => {
  it('about a file with more clients than the API takes', async () => {
    const lines = Array.from({ length: 1_001 }, (_, index) => LINE.replace('90', `${index}`));
    const error = { line: 1_002, message: 'a file can have at most 1,000 clients' };
    answerWith(refused('1 line is wrong, so nothing was imported.', [error]));
    await openImport();
    await importWithoutPreview(csv('many.csv', [HEADER, ...lines].join('\n')));
    expect(await screen.findByText(error.message)).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('about a file that it cannot read', async () => {
    const error = { line: 2, message: 'a quote (") is opened and never closed' };
    answerWith(refused('1 line is wrong, so nothing was imported.', [error]));
    await openImport();
    await importWithoutPreview(csv('clients.csv', `${HEADER}\n"${LINE}\n`));
    expect(await screen.findByRole('rowheader', { name: '2' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('about a value that is wrong', async () => {
    await openImport();
    await choose(
      csv('clients.csv', `${HEADER}\nclient-90,Marlow,Germany,31.12.2028,constructor\n`),
    );
    await userEvent.click(importButton());
    const added = within(await screen.findByRole('dialog')).getByRole('listitem');
    for (const value of ['Germany', '31.12.2028', 'constructor']) {
      expect(added).toHaveTextContent(value);
    }
  });

  it('about clients that did not load, also when it had them before', async () => {
    existing(foxglove);
    await openImport();
    expect(await screen.findByRole('link', { name: /current clients/ })).toBeVisible();
    server.use(
      http.get('/api/clients', () => refusal(500, 'INTERNAL_ERROR', 'The server failed.')),
    );
    await choose(csv('clients.csv', `${HEADER}\n${FOXGLOVE_RENEWED}\n`));
    await userEvent.click(importButton()); // there is no handler for the import
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('cannot tell which clients');
    expect(dialog).toHaveTextContent('The server failed.');
    expect(screen.queryByRole('button', { name: 'Import these clients' })).not.toBeInTheDocument();

    existing(foxglove);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await confirmButton();
    expect(screen.getByRole('dialog')).toHaveTextContent('1 changed client');
  });
});

describe('the result names the clients', () => {
  const file = () => csv('march.csv', `${HEADER}\n${LINE}\n${FOXGLOVE_RENEWED}\n`);

  it('that were added and changed', async () => {
    existing(foxglove);
    answerWith(imported(1, 1));
    await openImport();
    await importFile(file());
    expect(await main().findByText('The clients were imported')).toBeVisible();
    const [added, changed] = main().getAllByRole('listitem');
    expect(added).toHaveTextContent('Marlow Trading (client-90)');
    expect(changed).toHaveTextContent('Foxglove Industries (client-06)');
  });

  it('but not when somebody else changed them meanwhile', async () => {
    existing(foxglove);
    answerWith(imported(0, 2));
    await openImport();
    await importFile(file());
    expect(await main().findByText(/2 existing clients were updated\./)).toBeVisible();
    expect(screen.getByRole('main')).toHaveTextContent('Someone else imported');
    expect(main().queryAllByRole('listitem')).toHaveLength(0);
  });
});

it('the current clients can be saved, edited and imported', async () => {
  const clients = [foxglove, { ...marlow, name: 'Marlow, "M" & Söhne' }];
  existing(...clients);
  await openImport();
  const link = await screen.findByRole('link', { name: 'Save the current clients as a file' });
  expect(link).toHaveAttribute('download', 'clients.csv');
  const saved = await (await fetch(link.getAttribute('href')!)).text();
  expect(saved).toContain('client-90,"Marlow, ""M"" & Söhne",DE,2028-12-31,team-north\n');

  await choose(csv('clients.csv', saved));
  await userEvent.click(importButton());
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Nothing will change');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

  await choose(csv('clients.csv', saved.replace('2026-06-30', '2029-06-30')));
  await userEvent.click(importButton());
  const changed = within(await screen.findByRole('dialog')).getAllByRole('listitem');
  expect(changed.map(({ textContent }) => textContent)).toEqual([
    expect.stringContaining('30\u00A0Jun\u00A02029'),
  ]);
});

describe('an import belongs to one person', () => {
  const eve: User = { ...adam, id: 'user-eve', name: 'Eve Holm', email: 'eve.holm@otc.example' };
  const wrongLine = refused('1 line is wrong.', [{ line: 2, message: 'Marlow is wrong' }]);

  async function changePerson(): Promise<void> {
    server.use(
      sessionOf(null),
      http.delete('/api/session', () => new HttpResponse(null, { status: 204 })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
    server.use(
      http.post('/api/session', () => {
        server.use(sessionOf(eve));
        return HttpResponse.json(eve);
      }),
    );
    await userEvent.type(screen.getByLabelText('E-mail address'), eve.email);
    await userEvent.type(screen.getByLabelText('Password'), 'eve-demo{Enter}');
    expect(await screen.findByText('Eve Holm')).toBeVisible();
    await goTo('Import clients');
    expect(await screen.findByRole('heading', { level: 1, name: 'Import clients' })).toBeVisible();
  }

  async function expectNothingLeft(): Promise<void> {
    expect(screen.getByRole('main')).not.toHaveTextContent(/secret\.csv|Marlow is wrong/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(importButton());
    expect(field()).toHaveAccessibleDescription(/Choose a file first/);
  }

  it.each([
    ['a refused one', wrongLine],
    ['one without an answer', () => HttpResponse.error()],
  ])('%s', async (_name, answer) => {
    answerWith(answer);
    await openImport();
    await importFile(csv('secret.csv'));
    expect(await screen.findByRole('alert')).toHaveTextContent('secret.csv');
    await changePerson();
    await expectNothingLeft();
  });

  it('one still running, whose answer comes later', async () => {
    const answer = heldAnswer(wrongLine);
    await openImport();
    await importFile(csv('secret.csv'));
    await waitFor(() => expect(answer.requests()).toBe(1));
    await changePerson();
    answer.give();
    // Time for the answer to arrive, and for the page to be drawn anew.
    await goTo('Clients');
    expect(await screen.findByText('There are no clients yet')).toBeVisible();
    await goTo('Import clients');
    await expectNothingLeft();
  });
});

it('a hostile file name stays in its place', async () => {
  const name = '<img src=x onerror=alert(1)>\u202Egnp.csv';
  const harmless = '<img src=x onerror=alert(1)>[U+202E]gnp.csv';
  answerWith(refused('1 line is wrong.', [{ line: 2, message: 'name "\u202Exyz" is wrong' }]));
  await openImport();
  await choose(csv(name, ''));
  expect(field().getAttribute('aria-describedby')).not.toBeNull();
  expect(screen.getByRole('main')).toHaveTextContent(`${quoted(harmless)} is empty`);
  await choose(csv(name));
  expect(main().getByText(harmless)).toBeVisible();
  await userEvent.click(importButton());
  expect(await screen.findByRole('dialog')).toHaveTextContent(quoted(harmless));
  await userEvent.click(await confirmButton());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    `${quoted(harmless)} was not imported`,
  );
  expect(screen.getByRole('main').textContent).not.toContain('\u202E');
  expect(main().queryByRole('img')).not.toBeInTheDocument();
});

it('an old result is called the previous import once a new file is chosen', async () => {
  answerWith(refused('1 line is wrong.', [{ line: 2, message: 'id is empty' }]));
  await openImport();
  await importFile();
  await screen.findByRole('alert');
  expect(main().queryByText(/Previous import/)).not.toBeInTheDocument();
  await choose(csv('repaired.csv'));
  expect(main().getByRole('heading', { name: 'Previous import' })).toBeVisible();
  expect(main().getByText(/The file you chose now has not been sent yet/)).toBeVisible();
});

it('an error about a date repeats how to keep a spreadsheet from changing it', async () => {
  const advice = /the date format yyyy-mm-dd/;
  const message = 'consentExpiresOn "31.12.2028" is not a date like 2027-12-31';
  answerWith(refused('1 line is wrong.', [{ line: 2, message: `name is empty; ${message}` }]));
  await openImport();
  expect(screen.getByRole('main')).toHaveTextContent(advice);
  await importFile();
  expect(await screen.findByRole('alert')).toHaveTextContent(advice);
});

it('text that is not UTF-8 is refused with the way out', async () => {
  const advice = /save it once as “CSV UTF-8”/;
  const message = 'name "Z\uFFFDrich" has unreadable characters, save the file as UTF-8';
  answerWith(
    refused('2 lines are wrong.', [
      { line: 2, message },
      { line: 3, message: `id is empty; ${message}` },
    ]),
  );
  await openImport();
  await importFile();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(advice);
  expect(screen.getAllByText(advice)).toHaveLength(1);

  answerWith(refused('1 line is wrong.', [{ line: 2, message: 'id is empty' }]));
  await importFile();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('1 line is wrong.'));
  expect(screen.queryByText(advice)).not.toBeInTheDocument();
});

describe('letters that cannot be read stop a file before it is sent', () => {
  const zurich = (name = 'zurich.csv') => {
    const text = `${HEADER}\n${LINE.replace('Marlow', 'Zürich')}\n`;
    return new File([Uint8Array.from(text, (letter) => letter.charCodeAt(0))], name);
  };

  it('with the way to save it, and no preview', async () => {
    // Without a handler for the import, a request would show another message.
    await openImport();
    await importWithoutPreview(zurich());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`${quoted('zurich.csv')} was not imported`);
    expect(alert).toHaveTextContent('Nothing was imported');
    expect(alert).toHaveTextContent('save it once as “CSV UTF-8”');
    expect(alert).toHaveTextContent('Open the file as you received it');
    expect(alert).toHaveTextContent('ask whoever sent it');
    expect(alert).toHaveTextContent('the date format yyyy-mm-dd');
    expect(alert).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(importButton()).toBeEnabled();

    await userEvent.click(importButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());

    await choose(csv());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(importButton());
    expect(await confirmButton()).toBeVisible();
  });

  it('beside the result of the import before it', async () => {
    answerWith(imported(1, 0));
    await openImport();
    await importFile();
    expect(await main().findByText('The clients were imported')).toBeVisible();
    await importWithoutPreview(zurich());
    expect(await screen.findByRole('alert')).toHaveTextContent('zurich.csv');
    expect(main().getByRole('heading', { name: 'Previous import' })).toBeVisible();
  });
});

it.each([
  [
    'unreadable letters',
    { line: 2, message: 'name "Z\uFFFDrich" has unreadable characters, save the file as UTF-8' },
  ],
  ['a wrong header', { line: 1, message: `column 2 is wrong: the first line has to be ${HEADER}` }],
])('%s: the notice says which file to save again and warns about dates', async (_name, error) => {
  answerWith(refused('1 line is wrong. Please correct it.', [error]));
  await openImport();
  await importFile();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Open the file as you received it');
  expect(alert).toHaveTextContent('ask whoever sent it');
  expect(alert).toHaveTextContent('A spreadsheet may rewrite dates');
  expect(alert).toHaveTextContent('the date format yyyy-mm-dd');
  expect(alert).not.toHaveTextContent('do not have to correct');
});

it('the date advice stands once in a notice', async () => {
  answerWith(
    refused('2 lines are wrong.', [
      { line: 2, message: 'name "Z\uFFFDrich" has unreadable characters, save the file as UTF-8' },
      { line: 3, message: 'consentExpiresOn "31.12.2028" is not a date like 2027-12-31' },
    ]),
  );
  await openImport();
  await importFile();
  const alert = await screen.findByRole('alert');
  expect(alert.textContent.split('yyyy-mm-dd')).toHaveLength(2);
});

it('a name in a wrong header is shown with its invisible characters', async () => {
  const message = `column 2 has to be name, but is "na\u202Eme": the first line has to be ${HEADER}`;
  answerWith(refused('1 line is wrong.', [{ line: 1, message }]));
  await openImport();
  await importFile();
  expect(await screen.findByRole('row', { name: /^1/ })).toHaveTextContent('"na[U+202E]me"');
  expect(screen.getByRole('row', { name: /^1/ })).toHaveTextContent(HEADER);
});

describe('the preview says when a change applies and how to go back', () => {
  const open = async (line: string) => {
    existing(foxglove);
    await openImport();
    await choose(csv('march.csv', `${HEADER}\n${line}\n`));
    await userEvent.click(importButton());
    return screen.findByRole('dialog');
  };
  const NOW = 'The changes apply at once, for both teams.';
  const BACK = 'To go back, import the old values again.';

  it('for a changed client, with the file to keep', async () => {
    const dialog = await open(FOXGLOVE_RENEWED);
    expect(dialog).toHaveTextContent(`${NOW} ${BACK}`);
    const link = within(dialog).getByRole('link', { name: 'Save the current clients as a file' });
    expect(await (await fetch(link.getAttribute('href')!)).text()).toContain('2026-06-30');
  });

  it('for a new client, which cannot be taken back', async () => {
    const dialog = await open(LINE);
    expect(dialog).toHaveTextContent(NOW);
    expect(dialog).not.toHaveTextContent(BACK);
  });

  it('but not when nothing changes', async () => {
    const dialog = await open(FOXGLOVE_RENEWED.replace('2029', '2026'));
    expect(dialog).toHaveTextContent('Nothing will change');
    expect(dialog).not.toHaveTextContent(NOW);
  });
});

it('a file from another spreadsheet is previewed as text', async () => {
  const names = ['=1+1', '<b>Bold</b>', '..;'];
  const lines = names.map((name, index) => `client-9${index};"${name}";CH;2028-12-31;team-south`);
  await openImport();
  await choose(csv('zurich.csv', [HEADER.replaceAll(',', ';'), ...lines].join('\r\n')));
  await userEvent.click(importButton());
  const dialog = await screen.findByRole('dialog');
  const items = within(dialog).getAllByRole('listitem');
  expect(items).toHaveLength(names.length);
  for (const [index, name] of names.entries()) {
    expect(items[index]).toHaveTextContent(`${name} (client-9${index})`);
  }
  expect(dialog.querySelector('b')).toBeNull();
});

it('the rules allow commas and semicolons', async () => {
  await openImport();
  expect(screen.getByRole('main')).toHaveTextContent(/separated by commas.* or by semicolons/);
  expect(screen.getByRole('main')).not.toHaveTextContent('with commas');
});

it('the problem of a refused choice is announced', async () => {
  await openImport();
  const region = document.querySelector('main [aria-live="assertive"]');
  expect(region).toBeEmptyDOMElement();
  await choose(csv('nothing.csv', ''));
  expect(region).toHaveTextContent('is empty. Choose a file with clients in it.');
});
