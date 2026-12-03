import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Vercel sets VERCEL_ENV to "production" only for the main branch's deployment. Everything else
// (the dev branch alias, pull request previews, local builds, CI) is labeled STAGING, so the page
// never claims to be production unless the host says so.
const environment = process.env['VERCEL_ENV'] === 'production' ? 'production' : 'staging';

export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  define: { __ADMIN_ENV__: JSON.stringify(environment) },
  build: {
    outDir: '../public/admin',
    emptyOutDir: true,
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,mjs}'],
  },
});
