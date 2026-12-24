import { defineConfig } from '@playwright/test';

/** Tests the app that already runs at this address, or builds on the preview server below. */
const running = process.env.BASE_URL;
const launchOptions = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};

export default defineConfig({
  testDir: 'e2e',
  // Many tests wait until the AI has read 22 hours of recording. A slow or busy computer takes half a minute for that.
  timeout: 90_000,
  expect: { timeout: 40_000 },
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: running ?? 'http://127.0.0.1:4317' },
  webServer: running
    ? undefined
    : {
        // A port of its own, and no lock: a preview that is already open for this folder does not stand in the way.
        command: 'npx vite preview --host 127.0.0.1 --port 4317 --strictPort --bypass-lock',
        url: 'http://127.0.0.1:4317',
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
  projects: [
    { name: 'laptop', grepInvert: /@phone/, use: { viewport: { width: 1440, height: 900 }, launchOptions } },
    {
      name: 'phone',
      grepInvert: /@laptop/,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, launchOptions },
    },
    // Safari's engine. The journeys a visitor takes, not every edge case again.
    {
      name: 'safari',
      grep: /button|decide|own file|heart/,
      grepInvert: /@phone/,
      use: { browserName: 'webkit', viewport: { width: 1280, height: 760 } },
    },
  ],
});
