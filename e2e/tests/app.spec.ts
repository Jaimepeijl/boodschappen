import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('opent en is verbonden', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'WaterPeijl' })).toBeVisible();
  await expect(page.getByTestId('status')).toContainText('Verbonden');
});
test('opent ook op een diepe link', async ({ page }) => {
  await page.goto('/lijsten/12');
  await expect(page.getByRole('heading', { name: 'WaterPeijl' })).toBeVisible();
});
test('is toegankelijk en gebruikt de juiste achtergrond', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('status')).toContainText('Verbonden');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 246, 239)');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
test('opent zonder verbinding', async ({ page, context }, info) => {
  test.skip(info.project.name === 'iphone', 'Op een echte iPhone getest in taak 6');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'WaterPeijl' })).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Geen verbinding');
});
