import { prepareTestDatabases } from '../../apps/api/test/support/test-database.js';

/** Playwright runs what this returns after the last test. */
export default function setup(): Promise<() => Promise<void>> {
  // Several suites share one database server, which allows 100 connections. The workers inherit it.
  process.env['DB_POOL_MAX'] = '5';
  return prepareTestDatabases('e2e');
}
