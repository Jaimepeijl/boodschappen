import { type Browser, expect, type Page } from '@playwright/test';
import { add, chooseStore, createList, createStore, currentTrip, deleteCurrentTrip, expectGoodPage, headings, invite, login, test, unique, waitForServiceWorker } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

const QUESTION = 'Samen boodschappen gedaan?';
const phones: Page[] = [];
test.afterEach(async () => {
  for (const phone of phones.splice(0)) await deleteCurrentTrip(phone);
});

/**
 * New members of the one household that all tests share. Everything checked off at the same time
 * becomes one trip, so tests that run at the same time each have their own four days in the past.
 */
async function family(page: Page, browser: Browser, ...names: string[]): Promise<{ name: string; phone: Page }[]> {
  // Several people make an account first, which takes long on a busy computer.
  test.setTimeout(120_000);
  await login(page);
  const days = 2 + (test.info().parallelIndex % 6) * 4;
  const minutes = days * 24 * 60 + Math.floor(Math.random() * (4 * 24 - 2) * 60);
  const moment = new Date(Date.now() - minutes * 60_000);
  const members = [];
  for (const start of names) {
    const name = unique(start);
    const phone = await invite(page, browser, name);
    await phone.clock.setSystemTime(moment);
    phones.push(phone);
    members.push({ name, phone });
  }
  return members;
}

async function buy(page: Page, ...products: string[]): Promise<void> {
  for (const product of products) await page.getByRole('button', { name: `${product} afvinken` }).tap();
}

/** The newest trips of the household include those of other tests. */
const tripOf = (page: Page, name: string) => page.locator('.rows > li', { hasText: name });

test('twee mensen, twee lijsten en twee supermarkten zijn één tocht', async ({ page, browser }) => {
  const [{ phone }, { name: tom, phone: other }, { name: mila }] = await family(page, browser, 'anna', 'tom', 'mila');
  const village = await createStore(phone, 'Dorp');
  const south = await createStore(phone, 'Zuid');
  const party = await createList(phone, unique('Feest'));
  await add(phone, 'Kaas');
  await createList(phone, unique('Week'));
  for (const product of ['Melk', 'Brood', 'Thee', 'Appels']) await add(phone, product);
  await chooseStore(phone, village);
  await buy(phone, 'Melk', 'Brood', 'Thee');
  await other.goto(`/lijsten/${party}`);
  await chooseStore(other, south);
  await expect(phone.getByText(QUESTION)).toBeHidden();
  await buy(other, 'Kaas');

  const bar = phone.locator('.together');
  await expect(bar).toBeVisible();
  await expect(bar.getByText(tom)).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Alleen' })).toBeHidden();
  await expectGoodPage(phone);
  await bar.getByRole('button', { name: mila }).tap();
  await expect(bar.getByRole('button', { name: mila })).toHaveAttribute('aria-pressed', 'true');
  // Somebody has answered, so nobody else has to.
  await expect(other.locator('.together')).toBeHidden();

  await phone.getByRole('link', { name: 'Huishouden' }).tap();
  await phone.getByRole('link', { name: 'Boodschappentochten' }).tap();
  await expect(async () => {
    const trip = await currentTrip(phone);
    expect(trip.stores.sort()).toEqual([village, south].sort());
    expect(trip.products).toBe(4);
    expect(trip.companions.map((p: { name: string }) => p.name)).toEqual([mila]);
  }).toPass();
});

test('een hele tocht zonder verbinding telt mee zodra er weer verbinding is', async ({ page, browser }, info) => {
  // Not the products to which the random test gives other categories.
  const [{ name: anna, phone }, { name: tom }] = await family(page, browser, 'anna', 'tom');
  const village = await createStore(phone, 'Dorp', ['dranken', 'bakkerij']);
  await createList(phone, unique('Offline'));
  for (const product of ['Yoghurt', 'Croissants', 'Cola', 'Bananen']) await add(phone, product);
  await expect(phone.getByLabel('Supermarkt').getByRole('option', { name: village })).toBeAttached();
  await waitForServiceWorker(phone);

  await phone.context().setOffline(true);
  await chooseStore(phone, village);
  const order = ['Groente & fruit', 'Dranken', 'Bakkerij', 'Zuivel & eieren'];
  await expect(headings(phone)).toHaveText(order);
  await buy(phone, 'Cola', 'Croissants');
  // The simulated iPhone cannot reload without a connection.
  if (info.project.name !== 'iphone') {
    await phone.waitForTimeout(300); // storing the last tap takes a few milliseconds
    await phone.reload();
    await expect(phone.getByLabel('Supermarkt').locator('option:checked')).toHaveText(village);
  }
  await buy(phone, 'Yoghurt', 'Bananen');
  await expect(phone.getByText(QUESTION)).toBeHidden();
  await phone.context().setOffline(false);
  await expect(phone.getByText(QUESTION)).toBeVisible({ timeout: 40_000 });
  await phone.locator('.together').getByRole('button', { name: 'Alleen' }).tap();
  await expect(phone.getByText(QUESTION)).toBeHidden();
  const trip = await currentTrip(phone);
  expect(trip).toMatchObject({ answered: true, products: 4, stores: [village], unknownStore: false, companions: [] });

  // The overview, with a correction.
  await phone.goto('/tochten');
  await expect(tripOf(phone, anna)).toContainText(`Alleen: ${anna}`);
  await expectGoodPage(phone);
  await tripOf(phone, anna).getByRole('button').tap();
  await expectGoodPage(phone);
  await phone.getByRole('dialog').getByRole('button', { name: tom }).tap();
  await expect(tripOf(phone, anna)).toContainText(`Samen: ${anna} en ${tom}`);
  await phone.getByRole('button', { name: 'Tocht verwijderen' }).tap();
  await phone.getByRole('button', { name: 'Ja, verwijderen' }).tap();
  await expect(tripOf(phone, anna)).toBeHidden();
});

test('drie producten zijn geen tocht, en ongedaan maken haalt de vraag weg', async ({ page, browser }) => {
  const [{ phone }] = await family(page, browser, 'anna');
  await createList(phone, unique('Klein'));
  for (const product of ['Melk', 'Brood', 'Thee', 'Appels']) await add(phone, product);
  await buy(phone, 'Melk', 'Brood', 'Thee');
  await phone.waitForTimeout(1_000);
  await expect(phone.getByText(QUESTION)).toBeHidden();
  await buy(phone, 'Appels');
  await expect(phone.getByText(QUESTION)).toBeVisible();
  await phone.getByRole('button', { name: 'Ongedaan maken' }).tap();
  await expect(phone.getByText(QUESTION)).toBeHidden();
  // Loose purchases would end up in a trip of a later run; those of a deleted trip never do.
  await buy(phone, 'Appels');
  await expect(phone.getByText(QUESTION)).toBeVisible();
});
