import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{api,web}/test/**/*.test.ts'],
    // Each test file has its own database, and the files share one MongoDB.
    maxWorkers: 2,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // The shop's days must not depend on the time zone of the computer that runs the app.
    env: { TZ: 'America/Los_Angeles' },
  },
});
