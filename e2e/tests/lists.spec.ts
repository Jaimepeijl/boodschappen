import { expect, test } from '@playwright/test';
import { add, createList, expectGoodPage, join, login, newLink, PASSWORD, unique, waitForServiceWorker } from './helpers';

test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts en lijsten op de lokale testserver');

test('een gezin gebruikt samen een lijst', async ({ page, browser }) => {
  await login(page);
  const list = unique('Week');
  await createList(page, list);
  await add(page, 'Melk');
  await add(page, 'Brood');
  await expect(page.getByLabel('Wat heb je nodig?')).toBeFocused();
  await expectGoodPage(page);

  await page.getByRole('link', { name: 'Huishouden' }).tap();
  await page.getByRole('button', { name: 'Uitnodigen' }).tap();
  await expectGoodPage(page);
  const anna = await join(browser, await newLink(page), unique('anna'));

  await anna.getByRole('link', { name: list }).tap();
  await anna.getByRole('button', { name: 'Melk afvinken' }).tap();
  await expect(anna.getByText('Melk gekocht')).toBeVisible();
  await expect(anna.getByRole('button', { name: 'Melk afvinken' })).toBeHidden();
  await expectGoodPage(anna);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: list })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Brood afvinken' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Melk afvinken' })).toBeHidden();
  await page.getByText('Recent gekocht').tap();
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Melk weer op de lijst' }).tap();
  await expect(page.getByRole('button', { name: 'Melk afvinken' })).toBeVisible();
});

test('details worden bewaard zonder opslaan', async ({ page }) => {
  await login(page);
  await createList(page, unique('Details'));
  await add(page, 'Melk');
  await page.getByRole('button', { name: 'Details van Melk' }).tap();
  await page.getByLabel('Hoeveelheid').fill('2 pakken');
  await page.getByLabel('Notitie').tap();
  await page.keyboard.type('Halfvol');
  await expectGoodPage(page);
  const saved = page.waitForResponse((r) => r.url().endsWith('/operations') && r.request().postData()!.includes('Halfvol'));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await saved;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Melk, 2 pakken afvinken' })).toContainText('Halfvol');

  await page.getByRole('button', { name: 'Details van Melk' }).tap();
  await page.getByRole('button', { name: 'Verwijderen' }).tap();
  await expect(page.getByText('Je lijst is leeg.')).toBeVisible();
  await page.getByRole('button', { name: 'Ongedaan maken' }).tap();
  await expect(page.getByRole('button', { name: 'Melk, 2 pakken afvinken' })).toBeVisible();
});

test('een kijker ziet één lijst en kan niets wijzigen', async ({ page, browser }) => {
  await login(page);
  const list = unique('Feest');
  await createList(page, list, false);
  await add(page, 'Slingers');
  await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
  await page.getByRole('button', { name: 'Link om te bekijken' }).tap();
  await expect(page.getByLabel('Link', { exact: true })).toBeVisible();
  await expectGoodPage(page);
  const link = await newLink(page);

  const name = unique('gast');
  const guest = await join(browser, link, name);
  await expect(guest.getByRole('heading', { name: list })).toBeVisible();
  await expect(guest.getByText('Alleen bekijken')).toBeVisible();
  await expect(guest.getByText('Slingers')).toBeVisible();
  await expect(guest.getByLabel('Wat heb je nodig?')).toBeHidden();
  await expectGoodPage(guest);
  await guest.goto('/lijsten');
  await expect(guest.getByRole('main').getByRole('listitem')).toHaveCount(1);

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByText('Deze link is al gebruikt.')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
  await page.getByRole('button', { name: `${name} verwijderen` }).tap();
  await expect(page.getByRole('button', { name: `${name} verwijderen` })).toBeHidden();
  await guest.getByRole('link', { name: list }).tap();
  await expect(guest.getByText('Je hebt geen toegang meer tot deze lijst.')).toBeVisible();
});

test('de beheerder helpt met een nieuw wachtwoord', async ({ page, browser }) => {
  await login(page);
  await page.goto('/huishouden');
  await page.getByRole('button', { name: 'Uitnodigen' }).tap();
  const name = unique('tom');
  const tom = await join(browser, await newLink(page), name);
  await page.reload();
  await page.getByRole('button', { name: `${name} beheren` }).tap();
  await page.getByRole('button', { name: 'Link voor nieuw wachtwoord' }).tap();
  const link = await newLink(page);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await phone.getByLabel(/^Wachtwoord/).fill('nieuw-om-te-testen');
  await phone.getByRole('button', { name: 'Wachtwoord opslaan' }).tap();
  await expect(phone.getByRole('navigation')).toBeVisible();

  await tom.goto('/huishouden');
  await expect(tom.getByRole('heading', { name: 'Inloggen' })).toBeVisible();
  await tom.getByLabel('Gebruikersnaam').fill(name);
  await tom.getByLabel('Wachtwoord').fill(PASSWORD);
  await tom.getByRole('button', { name: 'Inloggen' }).tap();
  await expect(tom.getByText('Naam of wachtwoord klopt niet.')).toBeVisible();
});

test('een wijziging zonder verbinding wordt later verstuurd', async ({ page, context }) => {
  await login(page);
  await createList(page, unique('Kelder'));
  await add(page, 'Melk');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Melk afvinken' }).tap();
  await expect(page.getByRole('button', { name: 'Melk afvinken' })).toBeHidden();
  await expect(page.getByText('1 wijziging wordt verstuurd')).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Geen verbinding');
  await expectGoodPage(page);
  await context.setOffline(false);
  await expect(page.getByText('1 wijziging wordt verstuurd')).toBeHidden({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByText('Je lijst is leeg.')).toBeVisible();
});

test('vraagt zonder verbinding niet om opnieuw in te loggen', async ({ page, context }, info) => {
  test.skip(info.project.name === 'iphone', 'De nagebootste iPhone kan niet offline herladen');
  await login(page);
  await page.goto('/lijsten');
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Geen verbinding');
  await expect(page.getByRole('heading', { name: 'Lijsten' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Nieuwe lijst' })).toBeVisible({ timeout: 20_000 });
});
