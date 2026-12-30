import { type Browser, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { add, chooseStore, createList, createStore, expectGoodPage, invite, join, login, newLink, test, unique, waitForServiceWorker } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

const FIELD = 'Wat heb je nodig?';

/** Everyone looks at the same new list, which starts with these products. */
async function shareList(page: Page, browser: Browser, products: string[], names: string[]): Promise<{ id: string; phones: Page[] }> {
  await login(page);
  const phones = [page];
  for (const name of names) phones.push(await invite(page, browser, unique(name)));
  const id = await createList(page, unique('Samen'));
  for (const product of products) await add(page, product);
  for (const phone of phones.slice(1)) {
    await phone.goto(`/lijsten/${id}`);
    for (const product of products) await expect(phone.getByRole('button', { name: `${product} afvinken` })).toBeVisible();
  }
  return { id, phones };
}

const shown = (page: Page) =>
  page.evaluate(() => {
    const texts = (selector: string) =>
      [...document.querySelectorAll(selector)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
    const rows = (selector: string) =>
      [...document.querySelectorAll(selector)].map((row) => [...row.children].map((e) => e.textContent!.trim()).join(' '));
    return { open: rows('[data-testid="open"] .text').sort(), someday: rows('.someday .text').sort(), bought: texts('.bought .name') };
  });

/** Headings, products and icons from top to bottom. */
const layout = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="open"] :is(h2, .name, use), .someday :is(h2, .name, use)')].map(
      (e) => e.getAttribute('href') ?? e.textContent!.trim(),
    ),
  );

async function onServer(page: Page, id: string) {
  const list = await (await page.request.get(`/api/lists/${id}`)).json();
  type Item = { id: string; name: string; quantity: string | null; note: string | null; status: string; section: string; boughtAt: string };
  const items = list.items as Item[];
  const rows = (section: string) =>
    items
      .filter((i) => i.status === 'OPEN' && i.section === section)
      .map((i) => [i.name, i.quantity, i.note].filter(Boolean).join(' '))
      .sort();
  return {
    open: rows('NU'),
    someday: rows('OOIT'),
    bought: items
      .filter((i) => i.status === 'GEKOCHT')
      .sort((a, b) => b.boughtAt.localeCompare(a.boughtAt))
      .map((i) => i.name),
  };
}

/** Changes the phone still has to send; the status bar only counts them without a connection. */
const waiting = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    let count = 0;
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith('waterpeijl-')) continue;
      const db = await done(indexedDB.open(name));
      count += await done(db.transaction('queue').objectStore('queue').count());
      db.close();
    }
    return count;
  });

async function expectSame(phones: Page[], id: string): Promise<void> {
  for (const phone of phones) await expect(phone.getByTestId('status')).toHaveText('', { timeout: 40_000 });
  for (const phone of phones) await expect.poll(() => waiting(phone), { timeout: 20_000 }).toBe(0);
  await expect(async () => {
    const server = await onServer(phones[0], id);
    const first = await layout(phones[0]);
    for (const phone of phones) {
      expect(await shown(phone)).toEqual(server);
      expect(await layout(phone)).toEqual(first);
    }
  }).toPass({ timeout: 10_000 });
}

const sql = (query: string) =>
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'boodschappen', '-Atc', query], { cwd: '..' })
    .toString()
    .trim();

async function setDetail(page: Page, product: string, field: string, value: string): Promise<void> {
  await page.getByRole('button', { name: `Details van ${product}` }).tap();
  await page.getByLabel(field).fill(value);
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('een wijziging van een ander verschijnt vanzelf', async ({ page, browser }) => {
  const { phones: [, anna] } = await shareList(page, browser, ['Melk'], ['anna']);
  await add(anna, 'Kaas');
  await expect(page.getByRole('button', { name: 'Kaas afvinken' })).toBeVisible({ timeout: 2_000 });
  await page.getByRole('button', { name: 'Melk afvinken' }).tap();
  await expect(anna.getByRole('button', { name: 'Melk afvinken' })).toBeHidden({ timeout: 2_000 });
});

test('twee telefoons zonder verbinding komen op dezelfde lijst uit', async ({ page, browser }) => {
  const { id, phones } = await shareList(page, browser, ['Melk', 'Brood'], ['anna']);
  const anna = phones[1];
  for (const phone of phones) await phone.context().setOffline(true);
  await page.getByRole('button', { name: 'Melk afvinken' }).tap();
  await add(page, 'Kaas');
  await expect(page.getByTestId('status')).toHaveText('Geen verbinding. 2 wijzigingen worden later verstuurd.');
  await expect(page.getByText('nog niet verstuurd')).toHaveCount(1);
  await expectGoodPage(page);

  await anna.getByRole('button', { name: 'Melk afvinken' }).tap();
  await setDetail(anna, 'Brood', 'Notitie', 'Volkoren');
  await add(anna, 'Kaas');
  await setDetail(anna, 'Kaas', 'Hoeveelheid', '2 stuks');

  for (const phone of phones) await phone.context().setOffline(false);
  await expectSame(phones, id);
  expect((await shown(page)).open).toEqual(['Brood Volkoren', 'Kaas 2 stuks']);
  expect(sql(`select count(*) from purchase where list_id = '${id}' and voided_at is null`)).toBe('1');
});

test('wijzigingen overleven het sluiten van de app', async ({ page, context }, info) => {
  test.skip(info.project.name === 'iphone', 'De nagebootste iPhone kan niet offline herladen');
  await login(page);
  const id = await createList(page, unique('Kelder'));
  await add(page, 'Melk');
  await add(page, 'Brood');
  const url = page.url();
  await expect.poll(async () => (await onServer(page, id)).open).toEqual(['Brood', 'Melk']);
  await waitForServiceWorker(page);
  await expectSame([page], id);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Melk afvinken' }).tap();
  await add(page, 'Kaas');
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.getByRole('button', { name: 'Kaas afvinken' })).toBeVisible();
  await expect(reopened.getByRole('button', { name: 'Melk afvinken' })).toBeHidden();
  expect(reopened.url()).toBe(url);
  await expect(reopened.getByTestId('status')).toHaveText('Geen verbinding. 2 wijzigingen worden later verstuurd.');
  await context.setOffline(false);
  await expectSame([reopened], id);
  expect((await shown(reopened)).open).toEqual(['Brood', 'Kaas']);
});

test('waarschuwt bij uitloggen en wist daarna alles', async ({ page, browser, context }) => {
  const { phones: [, anna] } = await shareList(page, browser, ['Melk'], ['anna']);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Melk afvinken' }).tap();
  await expect(page.getByTestId('status')).toContainText('1 wijziging wordt later verstuurd.');
  await page.getByRole('link', { name: 'Huishouden' }).tap();
  await page.getByRole('button', { name: 'Uitloggen' }).tap();
  await expect(page.getByText('Je hebt 1 wijziging die nog niet verstuurd is.')).toBeVisible();
  await expectGoodPage(page);
  await anna.goto('/huishouden');
  await anna.getByRole('button', { name: 'Uitloggen' }).tap();
  await expect(anna.getByRole('heading', { name: 'Inloggen' })).toBeVisible();
  // Another request may show the login screen just before everything is cleared.
  await expect
    .poll(() => anna.evaluate(async () => [localStorage.length, (await indexedDB.databases()).length]))
    .toEqual([0, 0]);
});

test('ingetrokken toegang wordt zonder verbinding pas later duidelijk', async ({ page, browser }) => {
  await login(page);
  const list = unique('Feest');
  await createList(page, list, false);
  await add(page, 'Slingers');
  await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
  await page.getByRole('button', { name: 'Link om te bewerken' }).tap();
  const name = unique('gast');
  const guest = await join(browser, await newLink(page), name);
  await expect(guest.getByRole('button', { name: 'Slingers afvinken' })).toBeVisible();
  await guest.context().setOffline(true);
  await guest.getByRole('button', { name: 'Slingers afvinken' }).tap();
  await add(guest, 'Taart');
  await page.reload();
  await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
  await page.getByRole('button', { name: `${name} verwijderen` }).tap();
  await expect(page.getByRole('button', { name: `${name} verwijderen` })).toBeHidden();
  await guest.context().setOffline(false);
  await expect(guest.getByText('Je hebt geen toegang meer tot deze lijst.')).toBeVisible({ timeout: 20_000 });
  await expect(guest.getByRole('link', { name: list })).toBeHidden();
  // The app checks its connection every 15 seconds.
  await expect(guest.getByTestId('status')).toHaveText('', { timeout: 20_000 });
});

test('willekeurige wijzigingen op drie telefoons eindigen gelijk', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 1e6));
  console.log(`SEED=${seed}`);
  let state = seed;
  const random = () => {
    // Park-Miller, so a failure can be repeated with the same seed.
    state = (state * 48271 + 11) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(values: T[]) => values[Math.floor(random() * values.length)];
  const products = ['Melk', 'Brood', 'Kaas', 'Appels', 'Rijst', 'Thee'];
  const { id, phones } = await shareList(page, browser, products.slice(0, 3), ['anna', 'tom']);
  const stores = [await createStore(page, 'Dorp', ['dranken', 'overig']), await createStore(page, 'Zuid', ['bakkerij', 'dranken'])];
  for (const phone of phones) await expect(phone.getByLabel('Supermarkt').getByRole('option', { name: stores[1] })).toBeAttached();
  for (const phone of phones) await phone.getByText('Recent gekocht').tap({ timeout: 300 }).catch(() => undefined);

  // The list can change just before a tap, exactly as in real life; that tap is then skipped.
  const quickly = { timeout: 400 };
  const categories = ['Bakkerij', 'Dranken', /^(Automatisch kiezen|Gebruik algemene instelling)$/];
  for (let step = 0; step < 15; step++) {
    for (const phone of phones) {
      const product = pick(products);
      const action = random();
      if (random() < 0.25) await phone.context().setOffline(random() < 0.6);
      const attempt = async () => {
        if (random() < 0.15) await phone.getByLabel('Supermarkt').selectOption({ label: pick(['Andere supermarkt', ...stores]) }, quickly);
        if (action < 0.3) {
          await phone.getByLabel(FIELD).fill(product, quickly);
          await phone.getByLabel(FIELD).press('Enter', quickly);
        } else if (action < 0.55) {
          await phone.getByRole('button', { name: new RegExp(`^${product}.* afvinken$`) }).tap(quickly);
        } else if (action < 0.65) {
          await phone.getByRole('button', { name: `Details van ${product}` }).tap(quickly);
          await phone.getByRole('button', { name: pick(['Nu nodig', 'Ooit']), exact: true }).tap(quickly);
        } else if (action < 0.8) {
          await phone.getByRole('button', { name: `Details van ${product}` }).tap(quickly);
          await phone.getByRole('button', { name: /^Categorie / }).tap(quickly);
          // Only there when this phone has chosen a supermarket.
          if (random() < 0.5) await phone.getByLabel(/^Alleen /).tap(quickly).catch(() => undefined);
          await phone.getByRole('button', { name: pick(categories), exact: true }).tap(quickly);
        } else if (action < 0.9) {
          await phone.locator('details:has(.bought)').evaluate((e: HTMLDetailsElement) => (e.open = true), undefined, quickly);
          await phone.getByRole('button', { name: `${product} weer op de lijst` }).tap(quickly);
        } else {
          await phone.getByRole('button', { name: `Details van ${product}` }).tap(quickly);
          await phone.getByRole('button', { name: 'Verwijderen' }).tap(quickly);
        }
      };
      await attempt().catch(() => undefined);
      if (await phone.getByRole('dialog').isVisible()) await phone.keyboard.press('Escape');
    }
  }
  for (const phone of phones) await phone.context().setOffline(false);
  for (const label of ['Andere supermarkt', ...stores]) {
    for (const phone of phones) await chooseStore(phone, label);
    await expectSame(phones, id);
  }
});
