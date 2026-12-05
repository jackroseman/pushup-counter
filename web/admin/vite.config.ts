import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import projects from './projects.json' with { type: 'json' };

// Vercel sets VERCEL_ENV to "production" only for the main branch's deployment. Everything else
// (the dev branch alias, pull request previews, local builds, CI) is labeled STAGING, so the page
// never claims to be production unless the host says so.
const environment = process.env['VERCEL_ENV'] === 'production' ? 'production' : 'staging';

export default defineConfig(({ mode }) => {
  // The only backend values the page gets: the project URL and its anon (public) key. Both are
  // read from the build environment, set per Vercel environment. A secret key is never read.
  const env = loadEnv(mode, process.cwd(), 'SUPABASE_');
  const url = env['SUPABASE_URL']?.trim().replace(/\/+$/, '');
  const anonKey = env['SUPABASE_ANON_KEY']?.trim();
  if ((url && !anonKey) || (!url && anonKey)) {
    throw new Error('Set both SUPABASE_URL and SUPABASE_ANON_KEY, or neither.');
  }
  // A production page must read production, and every other deployment must read staging.
  // The Content-Security-Policy in vercel.json only allows these two projects.
  if (url && url !== projects[environment]) {
    throw new Error(`SUPABASE_URL must be the ${environment} project for a ${environment} build.`);
  }
  const backend = url && anonKey ? { url, anonKey } : null;

  return {
    base: '/admin/',
    plugins: [react()],
    define: { __ADMIN_ENV__: JSON.stringify(environment), __ADMIN_BACKEND__: JSON.stringify(backend) },
    build: { outDir: '../public/admin', emptyOutDir: true, sourcemap: false },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test-setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,mjs}'],
    },
  };
});
