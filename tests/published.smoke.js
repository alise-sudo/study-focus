import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiPath } from '../shared/api.js';

test('после деплоя тестовый профиль сохраняет сессию и видит её после обновления', async ({ page, baseURL }) => {
  await page.goto('/');
  expect(new URL(page.url()).origin).toBe(baseURL);
  await expect(page.getByRole('heading', { name: 'Учебный фокус' })).toBeVisible();
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  const login = page.getByRole('dialog', { name: 'Вход в профиль' });
  await login.getByLabel('Код входа').fill(process.env.SMOKE_PROFILE_CODE);
  await login.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Выйти из профиля' })).toBeVisible();

  const title = `Проверка CI ${randomUUID()}`;
  const record = page.getByText(title, { exact: true });
  let entryId;
  try {
    await page.getByRole('button', { name: 'Добавить сессию' }).first().click();
    const form = page.getByRole('dialog', { name: 'Добавить сессию' });
    await form.getByLabel('Тема занятия').fill(title);
    await form.getByLabel('Длительность, мин').fill('45');

    const endpoint = new URL(apiPath('entries'), baseURL).href;
    const [saved] = await Promise.all([
      page.waitForResponse(response => response.url() === endpoint && response.request().method() === 'POST'),
      form.getByRole('button', { name: 'Сохранить сессию' }).click(),
    ]);
    expect(saved.status()).toBe(201);
    entryId = (await saved.json()).entry.id;
    expect(entryId).toBeTruthy();

    await expect(record).toBeVisible();
    await page.reload();
    await expect(record).toBeVisible();
  } finally {
    if (entryId) {
      const deleted = await page.request.delete(apiPath('entries', entryId));
      expect.soft(deleted.status(), 'удалена запись, добавленная smoke-тестом').toBe(200);
    }
    const logout = await page.request.post(apiPath('logout'));
    expect.soft(logout.status(), 'закрыта тестовая сессия').toBe(200);
  }
});
