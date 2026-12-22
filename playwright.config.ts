import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// A cloud container brings its own Chromium at a fixed path, for another Playwright version than ours
// (docs/testing.md). Elsewhere the path does not exist and Playwright uses the browser it installed.
const providedChromium = `${process.env.PLAYWRIGHT_BROWSERS_PATH ?? ''}/chromium`;
const launchOptions =
  process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(providedChromium) ? { executablePath: providedChromium } : {};

// E2E config. Playwright drives a real browser against the Vite dev server. Decision IDs: ADR-0001.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173/talos/',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/talos/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
