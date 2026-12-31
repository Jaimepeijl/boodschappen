import { expect } from '@playwright/test';
import { createHousehold, createList, expectGoodPage, login, openSettings, sql, test, unique } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

test('statistieken tonen wat je deze maand kocht', async ({ page, context }, info) => {
  await login(page, createHousehold());
  const id = await createList(page, unique('Week'));
  for (const product of ['12 appels', 'Melk', 'Brood', 'Kaas']) {
    await page.getByLabel('Wat heb je nodig?').fill(product);
    await page.getByLabel('Wat heb je nodig?').press('Enter');
  }
  for (const name of ['appels, ×12', 'Melk', 'Brood', 'Kaas']) {
    await page.getByRole('button', { name: `${name} afvinken`, exact: true }).tap();
  }
  await expect(page.getByTestId('open').getByRole('button')).toHaveCount(0);
  // The page counts what the server knows.
  await expect.poll(() => sql(`select count(*) from purchase where list_id = '${id}'`)).toBe('4');

  await openSettings(page, 'Winkelen');
  await page.getByRole('link', { name: 'Statistieken' }).tap();
  await expect(page.getByRole('heading', { name: 'Meest gekocht: appels (12)' })).toBeVisible();
  for (const name of ['appels', 'Melk', 'Brood', 'Kaas']) {
    await expect(page.locator('.products').getByText(name, { exact: true })).toBeVisible();
  }
  await expect(page.getByText('1 keer boodschappen gedaan')).toBeVisible();
  await expect(page.getByText('Samen 0 · Alleen 0 · Onbekend 1')).toBeVisible();
  await expectGoodPage(page);
  const row = page.locator('.products li').last();
  const [text, bar] = [await row.locator('.name').boundingBox(), await row.locator('.bar').boundingBox()];
  expect(bar!.y).toBeGreaterThanOrEqual(text!.y + text!.height);
  await page.screenshot({ path: `test-results/statistieken-${info.project.name}.png` });
  if (info.project.name === 'android') {
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await expectGoodPage(page);
  }
  await page.getByRole('button', { name: 'Vorige maand' }).tap();
  await expect(page.getByText('Niets gekocht in deze maand.')).toBeVisible();
});
