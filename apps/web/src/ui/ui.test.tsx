import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { Button } from './button';
import { Dialog } from './dialog';
import { Facts } from './facts';
import { Field, TextArea } from './field';
import { Notice } from './notice';
import { Pagination } from './pagination';
import { Select } from './select';
import { StatusBadge } from './status-badge';

it('a busy button says so, keeps the focus and cannot be pressed', async () => {
  const onClick = vi.fn<() => void>();
  render(
    <Button busy busyText="Saving…" onClick={onClick}>
      Save
    </Button>,
  );
  const button = screen.getByRole('button', { name: 'Saving…' });
  await userEvent.click(button);
  expect(button).toHaveFocus();
  expect(onClick).not.toHaveBeenCalled();
});

it('a control is tied to its label, its hint and its error', () => {
  render(
    <>
      <Field label="Amount" hint="Up to two decimals." error="Enter an amount." />
      <TextArea label="Reason" hint="The trader reads it." />
      <Select label="Side" error="Choose a side.">
        <option>Buy</option>
      </Select>
    </>,
  );
  const amount = screen.getByLabelText('Amount');
  expect(amount).toBeInvalid();
  expect(amount).toHaveAccessibleDescription('Up to two decimals. Enter an amount.');
  expect(screen.getByLabelText('Reason')).toHaveAccessibleDescription('The trader reads it.');
  expect(screen.getByLabelText('Side')).toHaveAccessibleDescription('Choose a side.');
});

it('a notice is announced: a problem at once, the rest when there is time', () => {
  render(
    <>
      <Notice kind="danger">It failed.</Notice>
      <Notice kind="success">It worked.</Notice>
    </>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('It failed.');
  expect(screen.getByRole('status')).toHaveTextContent('It worked.');
});

it('a status is a word, not only a colour', () => {
  render(<StatusBadge status="PENDING" />);
  expect(screen.getByText('Waiting for approval')).toBeVisible();
});

it('facts are pairs of a name and a value', () => {
  render(<Facts items={[{ label: 'Client', value: 'Alder Quay Group' }]} />);
  expect(screen.getByRole('term')).toHaveTextContent('Client');
  expect(screen.getByRole('definition')).toHaveTextContent('Alder Quay Group');
});

function renderPagination(page: number, total: number): void {
  render(
    <MemoryRouter>
      <Pagination page={page} pageSize={20} total={total} hrefOf={(to) => `/cases?page=${to}`} />
    </MemoryRouter>,
  );
}

it('pages say where one is and lead to their neighbours', () => {
  renderPagination(2, 57);
  expect(screen.getByText('21 to 40 of 57')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
    'href',
    '/cases?page=1',
  );
  expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/cases?page=3');
});

it('the last page leads back only, and a page after it leads to the last one', () => {
  renderPagination(3, 57);
  expect(screen.getByText('41 to 57 of 57')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
  renderPagination(9, 57);
  expect(screen.getByRole('link', { name: 'Go to the last page' })).toHaveAttribute(
    'href',
    '/cases?page=3',
  );
});

beforeEach(() => {
  // jsdom has the element, but not these methods.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});

it('a dialog is named by its title, and Escape asks to close it', async () => {
  const onClose = vi.fn<() => void>();
  const { rerender } = render(
    <Dialog open title="Reject case-0007" onClose={onClose}>
      <p>Why?</p>
    </Dialog>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Reject case-0007' });
  expect(dialog).toHaveTextContent('Why?');
  const escape = new Event('cancel', { cancelable: true });
  dialog.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);

  rerender(
    <Dialog open={false} title="Reject case-0007" onClose={onClose}>
      <p>Why?</p>
    </Dialog>,
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await Promise.resolve(); // for the event of closing
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a dialog that is busy stays open', () => {
  const onClose = vi.fn<() => void>();
  render(
    <Dialog open busy title="Reject case-0007" onClose={onClose}>
      <p>Why?</p>
    </Dialog>,
  );
  screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
  expect(onClose).not.toHaveBeenCalled();
});
