import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { nora, refusal, startTestServer } from '../test-server';
import {
  api,
  ApiFailure,
  deskReasons,
  download,
  importErrors,
  isRefusal,
  NetworkFailure,
  onNotSignedIn,
} from './api';
import { userShape } from './shapes';
import { failureWords } from './words';

const server = startTestServer();

async function failureOf(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    () => {
      throw new Error('It did not fail');
    },
    (error: unknown) => error,
  );
}

describe('an answer of another shape is a failure', () => {
  const proxyPage = '<!doctype html><title>Bad gateway</title>';

  it.each([
    ['text that is not JSON', () => new HttpResponse('{"id":', { status: 200 })],
    ['a missing field', () => HttpResponse.json({ ...nora, name: undefined })],
    ['a page of a proxy', () => HttpResponse.html(proxyPage)],
    ['an error page of a proxy', () => HttpResponse.html(proxyPage, { status: 502 })],
    ['an error without a code', () => HttpResponse.json({ error: 'x' }, { status: 500 })],
    ['nothing at all', () => new HttpResponse(null, { status: 204 })],
  ])('%s', async (_name, answer) => {
    server.use(http.get('/api/session', answer));
    const failure = await failureOf(api('/api/session', userShape));
    expect(failure).toBeInstanceOf(ApiFailure);
    expect(failureWords(failure)).toMatch(/^OTC Rescue .+ again/);
  });

  it('a page of a proxy is not saved as a file', async () => {
    server.use(http.get('/api/cases/export', () => HttpResponse.html(proxyPage)));
    expect(await failureOf(download('/api/cases/export'))).toBeInstanceOf(ApiFailure);
  });

  it('a page of a proxy does not count as signed out', async () => {
    server.use(http.delete('/api/session', () => HttpResponse.html(proxyPage)));
    const signingOut = api('/api/session', z.undefined(), { method: 'DELETE' });
    expect(await failureOf(signingOut)).toBeInstanceOf(ApiFailure);
  });

  it('a 204 to signing out is a success', async () => {
    server.use(http.delete('/api/session', () => new HttpResponse(null, { status: 204 })));
    expect(await api('/api/session', z.undefined(), { method: 'DELETE' })).toBeUndefined();
  });
});

it('an error of the API keeps its status, code, message and details', async () => {
  server.use(http.get('/api/session', () => refusal(500, 'INTERNAL_ERROR', 'Try again.')));
  expect(await failureOf(api('/api/session', userShape))).toMatchObject({
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Try again.',
  });
});

it('no answer is a failure of the network', async () => {
  server.use(http.get('/api/session', () => HttpResponse.error()));
  const failure = await failureOf(api('/api/session', userShape));
  expect(failure).toBeInstanceOf(NetworkFailure);
  expect(failureWords(failure)).toContain('Check your connection');
});

it('a body is sent as JSON or as CSV', async () => {
  const received: unknown[] = [];
  server.use(
    http.post('/api/echo', async ({ request }) => {
      received.push([request.headers.get('content-type'), await request.text()]);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  await api('/api/echo', z.undefined(), { method: 'POST', json: { a: 1 } });
  const csv = new Blob(['id,name']);
  await api('/api/echo', z.undefined(), { method: 'POST', csv });
  expect(received).toEqual([
    ['application/json', '{"a":1}'],
    ['text/csv', 'id,name'],
  ]);
});

it('a file that was edited after it was chosen is not a dead network', async () => {
  const csv = new Blob(['id,name']);
  vi.spyOn(csv, 'arrayBuffer').mockRejectedValue(new DOMException('changed', 'NotReadableError'));
  const failure = await failureOf(api('/api/clients/import', z.unknown(), { method: 'POST', csv }));
  expect(failureWords(failure)).toContain('Choose it again');
});

it('only a missing session is reported as one', async () => {
  const listener = vi.fn<() => void>();
  const stop = onNotSignedIn(listener);
  server.use(http.get('/api/desks', () => refusal(401, 'WRONG_CREDENTIALS')));
  await failureOf(api('/api/desks', z.unknown()));
  expect(listener).not.toHaveBeenCalled();
  server.use(http.get('/api/desks', () => refusal(401, 'NOT_SIGNED_IN')));
  await failureOf(api('/api/desks', z.unknown()));
  await failureOf(download('/api/desks'));
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
});

it('a download has the bytes and the name of the file', async () => {
  server.use(
    http.get('/api/cases/export', () =>
      HttpResponse.text('id\n', {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="cases.csv"',
        },
      }),
    ),
  );
  const file = await download('/api/cases/export');
  expect(file.fileName).toBe('cases.csv');
  expect(new TextDecoder().decode(file.bytes)).toBe('id\n');
});

it('the details of a refusal are read, and those of another failure are empty', () => {
  const errors = [{ line: 3, message: 'The name is blank.' }];
  expect(importErrors(new ApiFailure(422, 'IMPORT_INVALID', 'x', { errors }))).toEqual(errors);
  const reasons = ['PAST_CUTOFF'];
  expect(deskReasons(new ApiFailure(422, 'DESK_INELIGIBLE', 'x', { reasons }))).toEqual(reasons);
  for (const other of [
    new ApiFailure(422, 'IMPORT_INVALID', 'x', 'broken'),
    new ApiFailure(422, 'DESK_INELIGIBLE', 'x', { reasons: 'broken' }),
    new ApiFailure(400, 'VALIDATION_ERROR', 'x', { errors, reasons }),
    new NetworkFailure(),
    'text',
  ]) {
    expect(importErrors(other)).toEqual([]);
    expect(deskReasons(other)).toEqual([]);
  }
});

it('only an error of the API itself is a refusal', async () => {
  const outcomes: [() => Response, boolean][] = [
    [() => refusal(422, 'CONSENT_EXPIRED'), true],
    [() => refusal(401, 'NOT_SIGNED_IN'), false],
    [() => refusal(500, 'INTERNAL_ERROR'), false],
    [() => HttpResponse.html('<title>Not found</title>', { status: 404 }), false],
    [() => HttpResponse.json({ error: 'x' }, { status: 400 }), false],
    [() => HttpResponse.error(), false],
  ];
  for (const [answer, expected] of outcomes) {
    server.use(http.get('/api/desks', answer));
    expect(isRefusal(await failureOf(api('/api/desks', z.unknown())))).toBe(expected);
  }
  expect(isRefusal(new ApiFailure(0, 'UNREADABLE_FILE', 'x'))).toBe(false);
  expect(isRefusal('text')).toBe(false);
});
