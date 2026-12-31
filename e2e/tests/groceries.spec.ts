import { expect, type Page } from '@playwright/test';
import { add, chooseStore, createHousehold, createList, createStore, expectGoodPage, invite, join, login, newLink, openSettings, request, test, unique, waitForServiceWorker } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

// The household remembers categories, so every test uses its own product names.

/** The heading above a product. */
const headingOf = (page: Page, product: string) =>
  page.locator('ul', { has: page.getByRole('button', { name: `Details van ${product}` }) }).locator('xpath=preceding-sibling::h2[1]');

/** Whether the pictures are really drawn, instead of only asked for. */
const drawn = (page: Page) =>
  page.locator('li use').evaluateAll((uses) => uses.map((use) => (use as SVGGraphicsElement).getBBox().width > 0));

test('een product krijgt een categorie en een icoon, en een andere keuze wordt onthouden', async ({ page }) => {
  await login(page);
  const other = await createList(page, unique('Andere'));
  const list = await createList(page, unique('Week'));
  const product = unique('Zelfgemaakt');
  await add(page, 'Halfvolle melk');
  await add(page, 'Volkorenbrood');
  await add(page, product);
  await expect(headingOf(page, 'Halfvolle melk')).toHaveText('Zuivel & eieren');
  await expect(headingOf(page, 'Volkorenbrood')).toHaveText('Bakkerij');
  await expect(headingOf(page, product)).toHaveText('Overig');
  await expect.poll(() => drawn(page)).toEqual([true, true, true]);
  await expectGoodPage(page);

  // Three taps.
  await page.getByRole('button', { name: `Details van ${product}` }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Categorie Overig' }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Diepvries' }).tap();

  await page.getByRole('button', { name: 'Icoon Winkelwagen' }).or(page.getByRole('button', { name: 'Icoon Diepvries' })).tap();
  await expectGoodPage(page);
  await page.getByLabel('Zoek een icoon').fill('taart');
  await page.getByRole('button', { name: 'Taart', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Icoon Taart' })).toBeVisible();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await expect(headingOf(page, product)).toHaveText('Diepvries');

  await page.goto(`/lijsten/${other}`);
  await add(page, product);
  await expect(headingOf(page, product)).toHaveText('Diepvries');
  await expect(page.locator('li use').first()).toHaveAttribute('href', '/producten.svg#pie');
  await page.goto(`/lijsten/${list}`);
  await expect(headingOf(page, product)).toHaveText('Diepvries');
});

test('een keuze zonder verbinding werkt meteen en komt daarna bij je gezin', async ({ page, browser }) => {
  await login(page);
  await openSettings(page, 'Huishouden');
  await page.getByRole('button', { name: 'Uitnodigen' }).tap();
  const anna = await join(browser, await newLink(page), unique('anna'));
  const id = await createList(page, unique('Samen'));
  const product = unique('Geheim');
  await add(page, product);
  await anna.goto(`/lijsten/${id}`);
  await expect(headingOf(anna, product)).toHaveText('Overig');
  await waitForServiceWorker(page);

  await page.context().setOffline(true);
  await page.getByRole('button', { name: `Details van ${product}` }).tap();
  await page.getByRole('button', { name: 'Categorie Overig' }).tap();
  await page.getByRole('button', { name: 'Huisdier' }).tap();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await add(page, 'Melk');
  await expect(headingOf(page, product)).toHaveText('Huisdier');
  await page.reload();
  await expect(headingOf(page, product)).toHaveText('Huisdier');
  await expect.poll(() => drawn(page)).toEqual([true, true]);
  await page.context().setOffline(false);
  await expect(page.getByTestId('status')).toHaveText('', { timeout: 40_000 });
  await expect(headingOf(anna, product)).toHaveText('Huisdier');
});

test('een suggestie toevoegen kost één tik, met de hoeveelheid erbij', async ({ page }) => {
  await login(page);
  await createList(page, unique('Snel'));
  await expect(page.getByText('Je lijst is leeg. Wat heb je nodig?')).toBeVisible();
  await expectGoodPage(page);
  const field = page.getByLabel('Wat heb je nodig?');
  await field.tap();
  await page.keyboard.type('2 pakken karnem');
  await expect(page.locator('.suggestions')).toBeVisible();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Karnemelk', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Karnemelk, 2 pakken afvinken' })).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page.locator('.suggestions')).toBeHidden();
});

test('kaarten tonen hetzelfde als de lijst, met het invoerveld onderaan', async ({ page }) => {
  await login(page);
  await createList(page, unique('Kaarten'));
  const products = ['Bananen', 'Volkorenbrood', 'Melk', 'Eieren', 'Spaghetti', 'Wc-papier', 'Kaas', 'Koffie'];
  for (const product of products) await add(page, product);
  await page.getByRole('button', { name: 'Details van Melk' }).tap();
  await page.getByLabel('Notitie').fill('Liefst halfvolle, van het huismerk');
  await page.getByLabel('Notitie').blur();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await page.getByRole('button', { name: 'Kaarten', exact: true }).tap();
  await expect(page.locator('li.card')).toHaveCount(products.length);
  await expect(page.locator('li.card').filter({ hasText: 'Melk' })).toContainText('Liefst halfvolle');
  await expectGoodPage(page);

  const right = (box: { x: number; width: number }) => box.x + box.width;
  const views = (await page.getByRole('group', { name: 'Weergave' }).boundingBox())!;
  expect(right((await page.getByLabel('Wat heb je nodig?').boundingBox())!)).toBeCloseTo(right(views), 0);

  // The last product can be scrolled clear of the field, which stays where it is.
  const field = page.getByLabel('Wat heb je nodig?');
  const before = (await field.boundingBox())!;
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.locator('li.card').last().boundingBox())!;
  const after = (await field.boundingBox())!;
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(last.y + last.height).toBeLessThanOrEqual(after.y);
  expect(after.y + after.height).toBeLessThanOrEqual(page.viewportSize()!.height);

  // The best suggestion is the closest to the field.
  await field.fill('karnem');
  const best = (await page.locator('.suggestions li').first().boundingBox())!;
  expect(best.y + best.height).toBeLessThanOrEqual(after.y);
  await expectGoodPage(page);
  await field.fill('');

  await page.reload();
  await page.getByRole('button', { name: 'Bananen afvinken' }).tap();
  await expect(page.getByText('Bananen gekocht')).toBeVisible();
  const toast = (await page.locator('.toast').boundingBox())!;
  expect(toast.y + toast.height).toBeLessThanOrEqual((await field.boundingBox())!.y);
  await expect(page.locator('li.card')).toHaveCount(products.length - 1);
  await page.getByRole('button', { name: 'Lijst', exact: true }).tap();
  await expect(page.locator('li.card')).toHaveCount(0);
});

test('het menu inklappen geeft meer ruimte en één knop haalt alles terug', async ({ page }) => {
  await login(page, createHousehold());
  await request(page, 'PUT', '/api/baby', { name: 'Emma', enabled: true });
  const store = await createStore(page, 'Een supermarkt met een lange naam');
  await createList(page, unique('Winkelen'));
  for (const product of ['Bananen', 'Melk', 'Brood', 'Kaas', 'Appels', 'Eieren', 'Koffie', 'Rijst', 'Boter', 'Thee', 'Pasta', 'Vis']) await add(page, product);
  await chooseStore(page, store);
  const header = page.getByRole('navigation', { name: 'Hoofdmenu' });
  const parts = page.getByRole('navigation', { name: 'Onderdeel' });
  await expect(parts).toBeVisible();
  await expectGoodPage(page);

  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('button', { name: 'Menu inklappen' }).tap();
  await expect(header).toBeHidden();
  await expect(parts).toBeHidden();
  await expectGoodPage(page);

  // The button is left of the switch, and stays in sight.
  const back = page.getByRole('button', { name: 'Menu weer tonen' });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const button = (await back.boundingBox())!;
  const views = (await page.getByRole('group', { name: 'Weergave' }).boundingBox())!;
  expect(button.y).toBeCloseTo(4, 0);
  expect(button.x + button.width).toBeLessThanOrEqual(views.x);

  await page.reload();
  await expect(back).toBeVisible();
  await expect(header).toBeHidden();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await back.tap();
  await expect(header).toBeInViewport();
  await expect(parts).toBeVisible();

  // Other pages keep their bars.
  await page.getByRole('button', { name: 'Menu inklappen' }).tap();
  await page.goto('/huishouden');
  await expect(header).toBeVisible();
  await expect(parts).toBeVisible();
});

test('Ooit blijft apart tot je het nodig hebt', async ({ page }) => {
  await login(page);
  await createList(page, unique('Ooit'));
  await add(page, 'Wijn');
  await page.getByRole('button', { name: 'Details van Wijn' }).tap();
  await page.getByRole('button', { name: 'Ooit', exact: true }).tap();
  await expect(page.getByText('Wijn staat bij Ooit')).toBeVisible();
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await expect(page.getByRole('button', { name: 'Wijn afvinken' })).toBeHidden();
  await page.getByText('Ooit / in de aanbieding').tap();
  await expect(page.getByRole('button', { name: 'Wijn afvinken' })).toBeVisible();
  await page.getByLabel('Iets voor ooit?').fill('Kaarsen');
  await page.getByLabel('Iets voor ooit?').press('Enter');
  await expect(page.getByRole('button', { name: 'Kaarsen afvinken' })).toBeVisible();
  await expectGoodPage(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Kaarsen afvinken' })).toBeVisible();
  // Needed now after all.
  await page.getByLabel('Wat heb je nodig?').fill('wijn');
  await page.getByLabel('Wat heb je nodig?').press('Enter');
  await expect(page.getByTestId('open').getByRole('button', { name: 'Wijn afvinken' })).toBeVisible();
  await page.getByRole('button', { name: 'Kaarsen afvinken' }).tap();
  await expect(page.getByText('Kaarsen gekocht')).toBeVisible();
});

test('een eigen categorie maken en weer verwijderen', async ({ page }) => {
  await login(page);
  const category = unique('Kleding');
  await openSettings(page, 'Winkelen');
  await page.getByRole('link', { name: 'Categorieën' }).tap();
  await expect(page.getByRole('button', { name: 'Bakkerij wijzigen' })).toBeVisible();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Nieuwe categorie' }).tap();
  await page.getByLabel('Naam').fill(category);
  await page.getByRole('button', { name: 'T-shirt' }).tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Opslaan' }).tap();
  await page.getByRole('button', { name: `${category} wijzigen` }).tap();
  await page.getByRole('button', { name: 'Verwijderen' }).tap();
  await expect(page.getByText(`Producten in ${category} komen onder Overig te staan.`)).toBeVisible();
  await page.getByRole('button', { name: 'Ja, verwijderen' }).tap();
  await expect(page.getByRole('button', { name: `${category} wijzigen` })).toBeHidden();
});

test('een keuze is binnen 2 seconden te zien op een andere lijst van je gezin, maar die van een gast niet', async ({ page, browser }) => {
  await login(page);
  const anna = await invite(page, browser, unique('anna'));
  const product = unique('Zeldzaam');
  const other = await createList(page, unique('Andere'));
  await add(page, product);
  const shared = await createList(page, unique('Feest'));
  await add(page, product);
  await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
  await page.getByRole('button', { name: 'Link om te bewerken' }).tap();
  const guest = await join(browser, await newLink(page), unique('gast'));
  await page.getByRole('button', { name: 'Sluiten' }).tap();
  await guest.goto(`/lijsten/${shared}`);
  await anna.goto(`/lijsten/${other}`);
  await expect(headingOf(anna, product)).toHaveText('Overig');
  await anna.waitForTimeout(1_000); // the live connection opens

  const choose = async (phone: Page, from: string, to: string) => {
    await phone.getByRole('button', { name: `Details van ${product}` }).tap();
    await phone.getByRole('button', { name: `Categorie ${from}` }).tap();
    await phone.getByRole('button', { name: to, exact: true }).tap();
    await phone.getByRole('button', { name: 'Sluiten' }).tap();
  };
  await choose(page, 'Overig', 'Huisdier');
  await expect(headingOf(anna, product)).toHaveText('Huisdier', { timeout: 2_000 });
  await expect(headingOf(guest, product)).toHaveText('Huisdier');

  await choose(guest, 'Huisdier', 'Dranken');
  await expect(headingOf(page, product)).toHaveText('Dranken');
  await page.goto(`/lijsten/${other}`);
  await expect(headingOf(page, product)).toHaveText('Huisdier');
  await expect(headingOf(anna, product)).toHaveText('Huisdier');
});

test('de app start waar je dat wilt', async ({ page }) => {
  await login(page);
  const name = unique('Vast');
  const id = await createList(page, name);
  await openSettings(page);
  await expectGoodPage(page);
  await page.getByRole('radio', { name: /^Een vaste lijst/ }).tap();
  await page.getByLabel('Welke lijst').selectOption({ label: name });
  await expectGoodPage(page);
  await page.goto('/tochten');
  await page.getByRole('link', { name: 'WaterPeijl' }).tap();
  await expect(page).toHaveURL(new RegExp(`/lijsten/${id}$`));
  await openSettings(page, 'Winkelen');
  await expectGoodPage(page);
  // The name closes the settings again.
  await page.getByRole('link', { name: /, instellingen sluiten$/ }).tap();
  await expect(page).toHaveURL(new RegExp(`/lijsten/${id}$`));
});
