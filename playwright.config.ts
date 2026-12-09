import { defineConfig, devices } from '@playwright/test';
import { env } from './framework/config/env';
import { authStatePath } from './framework/fixtures/auth-state';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  // One retry in CI. A test that passes on retry is a flake and gets reported, not ignored.
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  // Locally: a readable list, an HTML report, and JSON for `npm run coverage:risk`. In CI: each
  // shard writes a blob report to blob-report/, and the workflow merges the 4 blobs into one HTML
  // report and one JSON file (npm run report:merge).
  reporter: isCI
    ? [['list'], ['blob']]
    : [
        ['list'],
        ['html', { outputFolder: 'reports/html', open: 'never' }],
        ['json', { outputFile: 'reports/results.json' }],
      ],
  outputDir: 'reports/artifacts',
  use: {
    baseURL: env.baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Checks each user's token and saves their auth state to .auth/ before any test runs.
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      // API tests use the `request` fixture only, so no browser is launched.
      name: 'api',
      testDir: './tests/api',
      dependencies: ['setup'],
    },
    {
      // Database assertions: API calls, then SQL checks on what was actually stored.
      name: 'db',
      testDir: './tests/db',
      dependencies: ['setup'],
    },
    {
      name: 'ui',
      testDir: './tests/ui',
      dependencies: ['setup'],
      // Signed in as user A: the setup project saved the pf_token cookie to this file.
      use: { ...devices['Desktop Chrome'], storageState: authStatePath(env.users.a) },
    },
  ],
});
