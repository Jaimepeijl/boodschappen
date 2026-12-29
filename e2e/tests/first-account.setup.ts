import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { login, MANAGER, PASSWORD } from './helpers';

test('maakt het eerste account met de link uit het logboek', async ({ page }) => {
  test.skip(!!process.env.BASE_URL, 'Maakt alleen accounts op de lokale testserver');
  const log = execFileSync('docker', ['compose', 'logs', '--no-log-prefix', 'app'], { cwd: '..', encoding: 'utf8' });
  const path = [...log.matchAll(/Maak het eerste account.*(\/welkom\/\S+)/g)].at(-1)?.[1];
  if (path) {
    await page.goto(path);
    const household = page.getByLabel('Naam van je huishouden');
    await expect(household.or(page.getByRole('alert'))).toBeVisible();
    if (await household.isVisible()) {
      await household.fill('Testgezin');
      await page.getByLabel('Je naam').fill('Beheerder');
      await page.getByLabel(/^Gebruikersnaam/).fill(MANAGER);
      await page.getByLabel(/^Wachtwoord/).fill(PASSWORD);
      await page.getByRole('button', { name: 'Account maken' }).tap();
      await expect(page.getByRole('heading', { name: 'Lijsten' })).toBeVisible();
      return;
    }
  }
  // An earlier run already made the account.
  await login(page);
});
