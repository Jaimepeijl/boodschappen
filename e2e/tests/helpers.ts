import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page } from '@playwright/test';

export const MANAGER = 'beheerder';
export const PASSWORD = 'alleen-om-te-testen';

// Tests tap instead of click, like a phone. (Playwright's mouse misses its target in WebKit on macOS.)

/** Tests run at the same time on one server, so every name is used once. */
export const unique = (name: string) => `${name}-${Math.random().toString(36).slice(2, 8)}`;

export async function login(page: Page, username = MANAGER, password = PASSWORD): Promise<void> {
  await page.goto('/inloggen');
  await page.getByLabel('Gebruikersnaam').fill(username);
  await page.getByLabel('Wachtwoord').fill(password);
  await page.getByRole('button', { name: 'Inloggen' }).tap();
  await expect(page.getByRole('navigation')).toBeVisible();
}

/** Someone else with their own phone, who opens a link and makes an account. */
export async function join(browser: Browser, link: string, username: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await page.getByLabel('Je naam').fill(username);
  await page.getByLabel(/^Gebruikersnaam/).fill(username);
  await page.getByLabel(/^Wachtwoord/).fill(PASSWORD);
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Account maken' }).tap();
  await expect(page.getByRole('navigation')).toBeVisible();
  return page;
}

/** Returns the ID of the list. */
export async function createList(page: Page, name: string, shared = true): Promise<string> {
  await page.goto('/lijsten');
  await page.getByLabel('Naam').fill(name);
  if (!shared) await page.getByLabel('Delen met je huishouden').tap();
  // Other tests add lists at the same time, which moves the button away from under a tap.
  await page.getByLabel('Naam').press('Enter');
  await expect(page.getByRole('heading', { name })).toBeVisible();
  const id = page.url().split('/').pop()!;
  created.push({ page, id });
  return id;
}

const created: { page: Page; id: string }[] = [];

/** Call this after each test: phones fetch every list, so old ones make each next run slower. */
export async function deleteLists(): Promise<void> {
  for (const { page, id } of created.splice(0)) {
    const token = (await page.context().cookies()).find((cookie) => cookie.name === 'XSRF-TOKEN')?.value ?? '';
    await page.context().request.delete(`/api/lists/${id}`, { headers: { 'X-XSRF-TOKEN': token } });
  }
}

export async function add(page: Page, product: string): Promise<void> {
  await page.getByLabel('Wat heb je nodig?').fill(product);
  await page.getByLabel('Wat heb je nodig?').press('Enter');
  await expect(page.getByRole('button', { name: `${product} afvinken` })).toBeVisible();
}

/** The link that was just made. */
export const newLink = (page: Page) => page.getByLabel('Link', { exact: true }).inputValue();

/** From then on the app opens without a connection. */
export async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** No accessibility errors, and nothing falls off the smallest phone. */
export async function expectGoodPage(page: Page): Promise<void> {
  await page.waitForTimeout(250); // panels slide in
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize(size);
}
