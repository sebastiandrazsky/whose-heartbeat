import { defineConfig } from '@playwright/test';

const launchOptions = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4317' },
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 4317 --strictPort', url: 'http://127.0.0.1:4317', reuseExistingServer: !process.env.CI, timeout: 60_000 },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 }, launchOptions } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, launchOptions } },
    // Safari's engine. The three journeys a visitor takes, not every edge case again.
    { name: 'safari', grep: /button|decide|own file/, use: { browserName: 'webkit', viewport: { width: 1280, height: 760 } } },
  ],
});
