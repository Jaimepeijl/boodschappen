import AxeBuilder from '@axe-core/playwright';
import { test as base, type Browser, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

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
  await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
}

/** Through the name in the header, as people do. */
export async function openSettings(page: Page, topic: 'Ik' | 'Huishouden' | 'Winkelen' | 'Baby' = 'Ik'): Promise<void> {
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: /, instellingen$/ }).tap();
  await page.getByRole('navigation', { name: 'Instellingen' }).getByRole('link', { name: topic, exact: true }).tap();
}

export const sql = (query: string) =>
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'boodschappen', '-qAtc', query], { cwd: '..' })
    .toString()
    .trim();

/** A manager of a new household, for what would be in the way of the other tests. Returns the username. */
export function createHousehold(): string {
  const username = unique('ouder');
  sql(`with home as (insert into household (id, name) values (gen_random_uuid(), 'Babygezin') returning id),
    person as (insert into app_user (id, username, display_name, password_hash)
      select gen_random_uuid(), '${username}', 'Jaime', password_hash from app_user where username = '${MANAGER}' returning id)
    insert into household_member (user_id, household_id, role) select person.id, home.id, 'BEHEERDER' from person, home`);
  return username;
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
  await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
  joined.push(page);
  return page;
}

const joined: Page[] = [];

/** Otherwise the household of all tests keeps growing. */
async function leaveHousehold(): Promise<void> {
  for (const page of joined.splice(0)) {
    const { user } = await (await page.context().request.get('/api/session')).json();
    if (user?.household) await request(page, 'DELETE', `/api/household/members/${user.id}`);
  }
}

/** A new member of the household of this manager, with their own phone. */
export async function invite(page: Page, browser: Browser, username: string): Promise<Page> {
  await page.goto('/huishouden');
  await page.getByRole('button', { name: 'Uitnodigen', exact: true }).tap();
  return join(browser, await newLink(page), username);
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

export async function request(page: Page, method: string, path: string, data?: object): Promise<void> {
  const token = (await page.context().cookies()).find((cookie) => cookie.name === 'XSRF-TOKEN')?.value ?? '';
  await page.context().request.fetch(path, { method, data, headers: { 'X-XSRF-TOKEN': token } });
}

const stores: { page: Page; id: string }[] = [];

/** A supermarket of the household. Returns its name. */
export async function createStore(page: Page, start: string, categoryOrder: string[] = []): Promise<string> {
  const id = crypto.randomUUID();
  const name = unique(start);
  await request(page, 'PUT', `/api/stores/${id}`, { name, categoryOrder });
  stores.push({ page, id });
  return name;
}

/** Every phone of the household would keep seeing them. */
async function deleteStores(): Promise<void> {
  for (const { page, id } of stores.splice(0)) await request(page, 'DELETE', `/api/stores/${id}`);
}

/** The newest trip of this person, as the server knows it. */
export async function currentTrip(page: Page) {
  return (await (await page.context().request.get('/api/trips/current')).json()).trip;
}

/** Purchases of a deleted trip never form a trip again, so the next run starts clean. */
export async function deleteCurrentTrip(page: Page): Promise<void> {
  const trip = await currentTrip(page);
  if (trip) await request(page, 'DELETE', `/api/trips/${trip.id}`);
}

/** Phones fetch every list, so old ones make each next run slower. */
async function deleteLists(): Promise<void> {
  for (const { page, id } of created.splice(0)) await request(page, 'DELETE', `/api/lists/${id}`);
}

export async function add(page: Page, product: string): Promise<void> {
  await page.getByLabel('Wat heb je nodig?').fill(product);
  await page.getByLabel('Wat heb je nodig?').press('Enter');
  await expect(page.getByRole('button', { name: `${product} afvinken` })).toBeVisible();
}

export const chooseStore = (page: Page, label: string) => page.getByLabel('Supermarkt').selectOption({ label });

/** The categories on the list, from top to bottom. */
export const headings = (page: Page) => page.getByTestId('open').getByRole('heading');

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

/** Every test removes what it made. Needs the page, because that is closed after this. */
export const test = base.extend<{ cleanUp: void }>({
  cleanUp: [
    async ({ page, browser }, use) => {
      await use();
      await deleteLists();
      await deleteStores();
      await leaveHousehold();
      // Phones of others stay open until the browser closes, and make each next test slower.
      for (const context of browser.contexts()) if (context !== page.context()) await context.close();
    },
    { auto: true },
  ],
});
