import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from './app';

it('the page names the product', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: 'OTC Rescue' })).toBeVisible();
});
