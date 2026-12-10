import { mkdir, unlink } from 'node:fs/promises';
import { chromium } from 'playwright';

const baseURL = process.env.SMOKE_URL || 'http://127.0.0.1:8787';
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch();
try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, baseURL });
  const page = await desktop.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Добавить сессию' }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'artifacts/focus-desktop.png', fullPage: true });
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL, isMobile: true, hasTouch: true });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto('/');
  await mobilePage.evaluate(() => document.fonts.ready);
  await mobilePage.screenshot({ path: 'artifacts/focus-mobile.png', fullPage: true });
  await mobile.close();

  const demo = await browser.newContext({
    viewport: { width: 1280, height: 864 }, baseURL, recordVideo: { dir: 'artifacts', size: { width: 1280, height: 864 } },
  });
  const recording = await demo.newPage();
  const video = recording.video();
  // The actual profile credential must never appear in the video.
  await demo.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '.access-code code{visibility:hidden}.access-code::before{content:"Код скрыт в записи"}';
      document.head.append(style);
    });
  });
  await recording.goto('/');
  await recording.waitForTimeout(3000);
  await recording.getByRole('button', { name: 'Добавить сессию' }).first().click();
  await recording.getByLabel('Имя или псевдоним').pressSequentially('Демо', { delay: 120 });
  await recording.waitForTimeout(1100);
  await recording.getByRole('button', { name: 'Создать профиль', exact: true }).click();
  await recording.getByRole('dialog', { name: 'Ваш код входа' }).waitFor();
  await recording.waitForTimeout(2100);
  await recording.getByRole('button', { name: 'Продолжить' }).click();
  await recording.getByLabel('Тема занятия').fill('Подготовка к семинару');
  await recording.getByRole('dialog').getByRole('combobox').selectOption('practice');
  await recording.getByLabel('Длительность, мин').fill('45');
  await recording.waitForTimeout(2100);
  await recording.getByRole('button', { name: 'Сохранить сессию' }).click();
  await recording.getByText('Сессия сохранена.', { exact: true }).waitFor();
  await recording.waitForTimeout(2600);
  await recording.reload();
  await recording.getByText('Подготовка к семинару', { exact: true }).waitFor();
  await recording.waitForTimeout(3000);
  await demo.close();
  await video.saveAs('artifacts/focus-local-demo.webm');
  await unlink(await video.path());
} finally {
  await browser.close();
}
