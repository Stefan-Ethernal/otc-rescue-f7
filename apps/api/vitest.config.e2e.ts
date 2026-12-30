import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.e2e-spec.ts'],
    exclude: [...configDefaults.exclude, 'dist/**'],
    globalSetup: ['test/support/global-setup.ts'],
    // Several suites share one server, which allows 100 connections.
    env: { DB_POOL_MAX: '5' },
    maxWorkers: 2,
    restoreMocks: true,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
