import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  // Some tests follow several phones through a whole evening of shopping.
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${process.env.APP_PORT ?? 8090}`,
    trace: 'retain-on-failure',
    // Panels appear at once: on a slow computer half visible text has too little contrast.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'eerste-account', testMatch: 'first-account.setup.ts', use: devices['Pixel 7'] },
    { name: 'android', use: { ...devices['Pixel 7'] }, dependencies: ['eerste-account'] },
    { name: 'iphone', use: { ...devices['iPhone 15'] }, dependencies: ['eerste-account'] },
  ],
});
