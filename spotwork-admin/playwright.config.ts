import { defineConfig, devices } from '@playwright/test';

// Needs the stack from `node scripts/dev.mjs --e2e` at the repository root.
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: process.env.ADMIN_URL ?? 'http://localhost:3101', trace: 'retain-on-failure', actionTimeout: 15_000, ...devices['Desktop Chrome'] },
});
