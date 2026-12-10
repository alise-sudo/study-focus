import { defineConfig, devices } from '@playwright/test';

const remote = process.env.SMOKE_URL;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  retries: 0,
  use: { ...devices['Desktop Chrome'], baseURL: remote || 'http://127.0.0.1:8788', trace: 'retain-on-failure' },
  webServer: remote ? undefined : {
    command: 'npx --no-install wrangler d1 migrations apply DB --local --persist-to .test-state && npx --no-install wrangler dev --ip 127.0.0.1 --port 8788 --persist-to .test-state',
    url: 'http://127.0.0.1:8788/api/health',
    env: { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
    timeout: 90_000,
  },
});
