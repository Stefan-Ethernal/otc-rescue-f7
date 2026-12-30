import { prepareTestDatabases } from './test-database.js';

/** Vitest runs what this returns after the last test. */
export default function setup(): Promise<() => Promise<void>> {
  return prepareTestDatabases('api');
}
