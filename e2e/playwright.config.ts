import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:8090',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'eerste-account', testMatch: 'first-account.setup.ts', use: devices['Pixel 7'] },
    { name: 'android', use: { ...devices['Pixel 7'] }, dependencies: ['eerste-account'] },
    { name: 'iphone', use: { ...devices['iPhone 15'] }, dependencies: ['eerste-account'] },
  ],
});
