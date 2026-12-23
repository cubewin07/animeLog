import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (e2e/). They start their own Django on a throwaway database in
 * Backend/.e2e (config.e2e_settings) and their own Vite, so your journal is never touched.
 *
 *   npm run e2e            the flows: add, watch, rank, undo, backup, keyboard, accessibility
 *   npm run e2e:visual     screenshots compared with e2e/visual.e2e.ts-snapshots (this Mac only)
 */
// Other ports (with ANIMELOG_E2E_DIR and --output) let parts of the suite run side by side.
const API_PORT = Number(process.env.ANIMELOG_E2E_API_PORT ?? 8010);
const WEB_PORT = Number(process.env.ANIMELOG_E2E_WEB_PORT ?? 5183);
const CI = !!process.env.CI;
const python = process.env.ANIMELOG_PYTHON ?? (CI ? 'python' : '.venv/bin/python');
// Locally the installed Chrome, so nothing needs downloading; CI installs Playwright's Chromium.
const channel = CI ? undefined : 'chrome';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // One journal is shared, and every test empties it first: one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    channel,
  },
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  projects: [
    {
      name: 'flows',
      testIgnore: '**/visual.e2e.ts',
      use: { ...devices['Desktop Chrome'], channel },
    },
    {
      // Baselines depend on the machine's fonts, so they're kept for macOS and not run in CI.
      name: 'visual',
      testMatch: '**/visual.e2e.ts',
      use: { ...devices['Desktop Chrome'], channel },
    },
  ],
  webServer: [
    {
      command: `${python} -m config.e2e_reset && ${python} manage.py runserver 127.0.0.1:${API_PORT} --noreload`,
      cwd: '../Backend',
      env: { DJANGO_SETTINGS_MODULE: 'config.e2e_settings' },
      url: `http://127.0.0.1:${API_PORT}/api/genres/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      env: { ANIMELOG_API: `http://127.0.0.1:${API_PORT}` },
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
