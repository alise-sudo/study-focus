import { defineConfig, devices } from '@playwright/test';

const url = new URL(process.env.SMOKE_URL || 'file:///');
if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
  throw new Error('Для smoke-теста укажите корневой HTTPS-адрес в SMOKE_URL.');
}
if (!/^[\da-f]{4}(?:-[\da-f]{4}){7}$/i.test(process.env.SMOKE_PROFILE_CODE ?? '')) {
  throw new Error('Для smoke-теста нужен код выделенного профиля в SMOKE_PROFILE_CODE.');
}

export default defineConfig({
  testDir: './tests',
  testMatch: '**/published.smoke.js',
  timeout: 45_000,
  use: { ...devices['Desktop Chrome'], baseURL: url.origin, trace: 'off' },
});
