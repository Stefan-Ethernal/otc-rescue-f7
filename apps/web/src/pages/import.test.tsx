import type { Client, ImportLineError } from '@otc/contract';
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
  server.use(sessionOf(adam));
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

async function importFile(file = csv()): Promise<void> {
  await choose(file);
  await userEvent.click(importButton());
}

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
    expect(field()).toHaveAccessibleDescription(/“nothing\.csv” is empty/);
    expect(main().queryByText('nothing.csv')).not.toBeInTheDocument();
  });

  it('a picture', async () => {
    const message = '1 line is wrong, so nothing was imported.';
    const error = { line: 1, message: `the first line has to be ${HEADER}, separated by commas` };
    answerWith(refused(message, [error]));
    await openImport();
    await importFile(new File(['\u0089PNG'], 'photo.png', { type: 'image/png' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveTextContent('CSV UTF-8');
    expect(alert).toHaveTextContent('template');
  });

  it('a refusal of another kind', async () => {
    answerWith(() => refusal(400, 'VALIDATION_ERROR', 'The body is not right.'));
    await openImport();
    await importFile();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('“clients.csv” was not imported');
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
    expect(screen.getByRole('main')).not.toHaveTextContent(/nothing was imported|not imported/i);
    expect(main().getByText('clients.csv')).toBeVisible();

    answerWith(imported(0, 1));
    await userEvent.click(importButton());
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

it('a file edited after it was chosen has to be chosen again', async () => {
  const file = csv();
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new DOMException('changed', 'NotReadableError'));
  await openImport();
  await importFile(file);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Choose it again');
  expect(alert).not.toHaveTextContent('not known');
  expect(main().queryByText('clients.csv')).not.toBeInTheDocument();
  await userEvent.click(importButton());
  expect(field()).toHaveAccessibleDescription(/Choose a file first/);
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
    await importFile(csv('clients-template.csv', `${HEADER}\n`));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('“clients-template.csv” has no clients');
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
  expect(field()).toHaveAccessibleDescription(/“huge\.csv” is larger than 5 MB/);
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
