import { defineConfig } from '@playwright/test';
import { DATABASE_URL } from './e2e/shop.ts';

export default defineConfig({
  testDir: 'e2e',
  // There is one shop, so the tests take turns.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4100',
    // On a computer with Chrome there is nothing to download. CI installs Chromium.
    ...(process.env.CI ? {} : { channel: 'chrome' }),
    launchOptions: { args: ['--host-resolver-rules=MAP shop.local 127.0.0.1'] },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'built', testIgnore: 'quick-start.spec.ts' },
    { name: 'development', testMatch: 'quick-start.spec.ts', use: { baseURL: 'http://localhost:5100' } },
  ],
  webServer: [
    { command: 'npm start', url: 'http://127.0.0.1:4100/api/shop', env: { MONGODB_URL: DATABASE_URL } },
    { command: 'npm run dev -w web', url: 'http://localhost:5100' },
  ],
});
