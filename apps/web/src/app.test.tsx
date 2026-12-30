import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { nora, refusal, sessionOf, startTestServer } from './test-server';

const server = startTestServer();

beforeEach(() => window.history.replaceState(null, '', '/clients?x=1'));

describe('an unreachable server is not a missing session', () => {
  it.each([
    ['no answer', () => HttpResponse.error()],
    ['a failure', () => refusal(500, 'INTERNAL_ERROR')],
  ])('%s', async (_name, answer) => {
    server.use(http.get('/api/session', answer));
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'OTC Rescue cannot be reached' }),
    ).toBeVisible();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(window.location.href).toMatch(/\/clients\?x=1$/);

    server.use(
      sessionOf(nora),
      http.get('/api/clients', () => HttpResponse.json([])),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
    expect(window.location.href).toMatch(/\/clients\?x=1$/);
  });
});
