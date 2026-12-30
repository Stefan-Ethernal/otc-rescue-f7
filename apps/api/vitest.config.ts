import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    exclude: [...configDefaults.exclude, 'dist/**'],
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.ts'], // also the files that no test loads
      exclude: ['src/**/*.spec.ts', 'src/prisma/**'],
      reporter: ['text-summary'],
      // Low, because the modules around the rules are tested over HTTP (`pnpm test:api`).
      thresholds: { statements: 24, branches: 33, functions: 23, lines: 24 },
    },
  },
});
