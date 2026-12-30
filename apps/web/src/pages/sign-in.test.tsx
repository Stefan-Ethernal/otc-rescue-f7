import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app';
import { nora, refusal, sessionOf, startTestServer } from '../test-server';

const server = startTestServer();

beforeEach(() => {
  window.history.replaceState(null, '', '/sign-in');
  server.use(sessionOf(null));
});

const address = () => screen.getByLabelText('E-mail address');
const password = () => screen.getByLabelText('Password');
const submit = () => screen.getByRole('button', { name: 'Sign in' });

async function openSignIn(): Promise<void> {
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
}

describe('a failed sign-in says what to do', () => {
  const wrong = 'The e-mail address or the password is wrong.';
  const locked = /^This address is locked.*15 minutes, counted from the fifth.*right password/;
  it.each([
    ['a wrong password', () => refusal(401, 'WRONG_CREDENTIALS', wrong), wrong],
    ['a locked address', () => refusal(429, 'TOO_MANY_ATTEMPTS'), locked],
    ['a dead network', () => HttpResponse.error(), 'Check your connection'],
  ])('%s', async (_name, answer, words) => {
    server.use(http.post('/api/session', answer));
    await openSignIn();
    await userEvent.type(address(), 'nora.lind@otc.example');
    await userEvent.type(password(), 'nora-demo{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(address()).toHaveValue('nora.lind@otc.example');
    expect(password()).toHaveFocus();
    expect(screen.queryByText('Your session has ended.')).not.toBeInTheDocument();
  });
});

it('an empty field is named before sending', async () => {
  // There is no handler for POST, so a request would show another message.
  await openSignIn();
  await userEvent.click(submit());
  expect(address()).toHaveFocus();
  expect(address()).toHaveAccessibleDescription('Enter your e-mail address.');
  expect(password()).toHaveAccessibleDescription('Enter your password.');

  await userEvent.type(address(), 'n');
  expect(address()).not.toHaveAttribute('aria-invalid');
  expect(password()).toBeInvalid();
  await userEvent.click(submit());
  expect(password()).toHaveFocus();
  expect(password()).toBeInvalid();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('signing in is sent once, however often the button is pressed', async () => {
  let sent = 0;
  let answer: () => void = () => undefined;
  const pressed = new Promise<void>((resolve) => (answer = resolve));
  server.use(
    http.post('/api/session', async () => {
      sent += 1;
      await pressed;
      return HttpResponse.json(nora);
    }),
  );
  await openSignIn();
  await userEvent.type(address(), 'nora.lind@otc.example');
  await userEvent.type(password(), 'nora-demo');
  await userEvent.dblClick(submit());
  const busy = await screen.findByRole('button', { name: 'Signing in…' });
  expect(busy).toHaveAttribute('aria-disabled', 'true');
  await userEvent.type(password(), '{Enter}');
  server.use(sessionOf(nora));
  answer();
  expect(await screen.findByText('Nora Lind')).toBeVisible();
  expect(sent).toBe(1);
});

it('the password can be shown and is hidden again when it is sent', async () => {
  server.use(http.post('/api/session', () => refusal(401, 'WRONG_CREDENTIALS')));
  await openSignIn();
  const show = screen.getByRole('button', { name: 'Show password' });
  expect(password()).toHaveAttribute('type', 'password');
  expect(show).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(show);
  expect(password()).toHaveAttribute('type', 'text');
  expect(show).toHaveAttribute('aria-pressed', 'true');

  await userEvent.type(address(), 'nora.lind@otc.example');
  await userEvent.type(password(), 'nora-dema{Enter}');
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(password()).toHaveAttribute('type', 'password');
});

it.each([
  ['/sign-in?returnTo=%2Fcases%2Fcase-0007', true],
  ['/sign-in?returnTo=%2Fcases', false],
  ['/sign-in?returnTo=%2F%2Fevil.example', false],
])('%s says whether a page is waiting', async (path, isWaiting) => {
  window.history.replaceState(null, '', path);
  await openSignIn();
  const words = isWaiting ? 'Sign in to open the page you were sent.' : '';
  expect(screen.getByRole('status').textContent).toBe(words);
  expect(screen.getByText(/^Forgot your password or need an account\?/)).toBeVisible();
});
