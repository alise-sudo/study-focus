import { expect, test } from '@playwright/test';
import { dateKey } from '../shared/domain.js';
import { apiPath } from '../shared/api.js';

async function createFromDashboard(page, name) {
  await page.getByRole('button', { name: 'Добавить сессию' }).first().click();
  await page.getByLabel('Имя или псевдоним').fill(name);
  await page.getByRole('button', { name: 'Создать профиль', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ваш код входа' });
  await expect(dialog).toBeVisible();
  const key = await dialog.locator('code').textContent();
  await dialog.getByRole('button', { name: 'Продолжить' }).click();
  return key;
}

test('публичный экран открывается, показывает демо и работает на узком экране', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Учебный фокус' })).toBeVisible();
  await expect(page.getByText('Демо-режим')).toBeVisible();
  const category = page.getByRole('combobox', { name: 'Категория в журнале' });
  await category.selectOption('reading');
  await expect(page.getByText('Глава о когнитивных искажениях')).toBeVisible();
  await expect(page.getByText('Конспект по психологии')).toHaveCount(0);
  await page.getByRole('button', { name: 'Предыдущая неделя' }).click();
  await expect(page.getByText('В этой категории пока нет записей.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(errors).toEqual([]);
});

test('профиль, ошибка ввода, запись, перезагрузка, повторный вход и удаление', async ({ page }) => {
  await page.goto('/');
  const key = await createFromDashboard(page, 'Тестовый профиль');
  await page.getByLabel('Тема занятия').fill('Практика по статистике');
  await page.getByLabel('Длительность, мин').fill('0');
  await page.getByRole('button', { name: 'Сохранить сессию' }).click();
  await expect(page.getByText('Введите целое число от 1 до 720.')).toBeVisible();
  await page.getByLabel('Длительность, мин').fill('45');
  await page.getByRole('button', { name: 'Сохранить сессию' }).click();
  await expect(page.getByText('Практика по статистике', { exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Сессия сохранена.');
  await expect(page.locator('.stat').first()).toContainText('45 мин');
  await page.reload();
  await expect(page.getByText('Практика по статистике', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Выйти из профиля' }).click();
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByLabel('Код входа').fill('неверный код');
  await page.getByRole('dialog').getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Проверьте код входа и повторите попытку.');
  await page.getByLabel('Код входа').fill(key);
  await page.getByRole('dialog').getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByText('Практика по статистике', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Удалить: Практика по статистике' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByText('За эту неделю пока нет занятий.')).toBeVisible();
});

test('сервер изолирует записи двух профилей и проверяет длительность', async ({ playwright, baseURL }) => {
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  try {
    expect((await second.get(apiPath('entries'))).status()).toBe(401);
    for (const [client, name] of [[first, 'Профиль A'], [second, 'Профиль B']]) {
      expect((await client.post(apiPath('profiles'), { data: { name } })).status()).toBe(201);
    }
    const data = { title: 'Учебный пример', minutes: 25, category: 'reading', date: dateKey(new Date()) };
    const rejected = await first.post(apiPath('entries'), { data: { ...data, minutes: 721 } });
    expect(rejected.status()).toBe(422);
    const created = await first.post(apiPath('entries'), { data });
    expect(created.status()).toBe(201);
    const { entry } = await created.json();
    expect((await (await second.get(apiPath('entries'))).json()).entries).toEqual([]);
    const stored = await (await first.get(apiPath('entries'))).json();
    expect(stored.entries).toEqual([entry]);
    expect((await first.delete(apiPath('entries', entry.id))).status()).toBe(200);
  } finally {
    await first.dispose();
    await second.dispose();
  }
});
