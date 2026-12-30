import { expect, type Page } from '@playwright/test';
import { add, chooseStore, createList, createStore, expectGoodPage, headings, invite, login, test, unique } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

const rows = (page: Page) => page.getByTestId('volgorde').locator('li .grow');

test('de lijst volgt de supermarkt waarin je bent', async ({ page }) => {
  await login(page);
  const name = unique('Dorpsstraat');
  await page.goto('/huishouden');
  await page.getByRole('link', { name: 'Supermarkten' }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Nieuwe supermarkt' }).tap();
  await page.getByLabel('Naam').fill(name);
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Supermarkt maken' }).tap();
  await expect(rows(page)).toHaveCount(16);
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Bakkerij wijzigen' }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Omhoog' }).tap();
  await expect(page.getByText('Bakkerij, plaats 1 van 16')).toBeVisible();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await expect(rows(page).first()).toHaveText('Bakkerij');
  await page.reload();
  await expect(rows(page).first()).toHaveText('Bakkerij');
  const store = page.url();

  await createList(page, unique('Week'));
  await add(page, 'Bananen');
  await add(page, 'Volkorenbrood');
  await expect(headings(page)).toHaveText(['Groente & fruit', 'Bakkerij']);
  await chooseStore(page, name);
  await expect(headings(page)).toHaveText(['Bakkerij', 'Groente & fruit'], { timeout: 500 });
  await expectGoodPage(page);
  await page.reload();
  await expect(headings(page)).toHaveText(['Bakkerij', 'Groente & fruit']);

  await page.goto(store);
  await page.getByRole('button', { name: 'Supermarkt verwijderen' }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Ja, verwijderen' }).tap();
  await expect(page.getByRole('heading', { name: 'Supermarkten' })).toBeVisible();
  await expect(page.getByRole('link', { name })).toBeHidden();
});

test('categorieën slepen', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone', 'De muis van Playwright mist zijn doel in WebKit op macOS');
  await login(page);
  const name = await createStore(page, 'Sleep');
  await page.goto('/supermarkten');
  await page.getByRole('link', { name }).tap();
  await expect(rows(page).first()).toHaveText('Groente & fruit');
  const from = (await page.locator('.handle').nth(0).boundingBox())!;
  const to = (await page.locator('.handle').nth(2).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 40, { steps: 4 });
  await page.mouse.move(to.x + 20, to.y + 30, { steps: 10 });
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT');
  await page.mouse.up();
  expect((await saved).status()).toBe(204);
  await expect(rows(page).nth(2)).toHaveText('Groente & fruit');
  await page.reload();
  await expect(rows(page).nth(2)).toHaveText('Groente & fruit');
});

test('een keuze voor één supermarkt geldt alleen daar, ook bij je gezin', async ({ page, browser }) => {
  await login(page);
  const anna = await invite(page, browser, unique('anna'));
  const village = await createStore(page, 'Dorp');
  const id = await createList(page, unique('Samen'));
  const product = unique('Zeldzaam');
  await add(page, product);
  await anna.goto(`/lijsten/${id}`);
  await chooseStore(anna, village);
  await chooseStore(page, village);
  await expect(headings(anna)).toHaveText(['Overig']);
  await anna.waitForTimeout(1_000); // the live connection opens

  await page.getByRole('button', { name: `Details van ${product}` }).tap();
  await page.getByRole('button', { name: 'Categorie Overig' }).tap();
  await page.getByLabel(`Alleen ${village}`).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Huisdier' }).tap();
  await expect(headings(anna)).toHaveText(['Huisdier'], { timeout: 2_000 });
  await expect(page.getByText(`In ${village} geldt een eigen keuze.`)).toBeVisible();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await chooseStore(anna, 'Andere supermarkt');
  await expect(headings(anna)).toHaveText(['Overig']);
});
