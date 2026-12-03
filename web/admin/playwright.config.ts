import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  reporter: [['list']],
  forbidOnly: !!process.env['CI'],
  retries: 0,
  use: { baseURL: 'http://localhost:4173' },
  // Serves the built bundle exactly as Vercel will: under /admin/.
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/admin/', reuseExistingServer: !process.env['CI'] },
  projects: [
    { name: 'phone-390x844', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
    { name: 'desktop-1280x800', use: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  ],
});
