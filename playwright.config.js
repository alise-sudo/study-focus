import { defineConfig, devices } from '@playwright/test';
import { apiPath } from './shared/api.js';

const remote = process.env.SMOKE_URL;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  retries: 0,
  use: { ...devices['Desktop Chrome'], baseURL: remote || 'http://127.0.0.1:8788', trace: 'retain-on-failure' },
  webServer: remote ? undefined : {
    command: 'node scripts/serve-php.mjs 8788',
    url: 'http://127.0.0.1:8788' + apiPath('health'),
    timeout: 90_000,
  },
});
