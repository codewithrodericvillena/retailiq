import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The demo is served from the repository's GitHub Pages address.
  base: mode === 'demo' ? '/retailiq/' : '/',
  server: {
    // `python -m retailiq serve` provides the API during development.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    // Page tests passed the 5 s default on a busy low-power machine.
    testTimeout: 20_000,
  },
}));
