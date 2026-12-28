import { defineConfig, devices } from '@playwright/test';

// Needs the stack from `node scripts/dev.mjs --e2e` at the repository root.
export default defineConfig({
  testDir: 'e2e',
  // One browser at a time: the whole platform is already running beside it.
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: process.env.WORKSPACE_URL ?? 'http://localhost:3100', trace: 'retain-on-failure', actionTimeout: 15_000, ...devices['Desktop Chrome'] },
});
