import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The content security policy allows 'self' only, so nothing is inlined as a data: address.
  build: { assetsInlineLimit: 0 },
  // The API compares Origin with Host, so the proxy keeps the host that the browser asked for.
  server: { proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: [...configDefaults.exclude, 'dist/**'],
    setupFiles: ['src/test-setup.ts'],
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.{ts,tsx}'], // also the files that no test loads
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test-*.ts'],
      reporter: ['text-summary'],
      thresholds: { statements: 92, branches: 88, functions: 92, lines: 93 },
    },
    testTimeout: 20_000, // a machine that runs every suite at once needs longer than 5 seconds
  },
});
