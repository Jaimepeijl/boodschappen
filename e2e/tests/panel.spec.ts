import { expect } from '@playwright/test';
import { add, createList, createStore, login, test, unique } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen lijsten op de lokale testserver');

test.beforeEach(async ({ page }) => {
  await login(page);
  await createList(page, unique('Paneel'));
  await add(page, 'Wijn');
});

test('ongedaan maken werkt ook terwijl een paneel open is', async ({ page }) => {
  await page.getByRole('button', { name: 'Details van Wijn' }).tap();
  await page.getByRole('button', { name: 'Ooit', exact: true }).tap();
  await page.getByRole('button', { name: 'Ongedaan maken' }).tap({ timeout: 4_000 });
  await expect(page.getByRole('button', { name: 'Nu nodig' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Verwijderen' }).tap();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Ongedaan maken' }).tap();
  await expect(page.getByRole('button', { name: 'Wijn afvinken' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('vasthouden opent de details zonder af te vinken', async ({ page }) => {
  // An iPhone sends these events, but no "contextmenu".
  const send = (type: string) =>
    page.getByRole('button', { name: 'Wijn afvinken', includeHidden: true }).dispatchEvent(type, { pointerType: 'touch' });
  await send('pointerdown');
  await expect(page.getByRole('dialog', { name: 'Wijn' })).toBeVisible();
  await send('pointerup');
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await expect(page.getByRole('button', { name: 'Wijn afvinken' })).toBeVisible();
});

test('de supermarkt is groot genoeg om op te tikken', async ({ page }) => {
  await createStore(page, 'Dorpsstraat');
  await page.reload();
  const size = await page.getByLabel('Supermarkt').boundingBox();
  expect(size!.height).toBeGreaterThanOrEqual(48);
});
