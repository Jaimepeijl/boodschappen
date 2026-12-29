import { expect, test } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { add, createList, deleteLists, join, login, newLink, unique, waitForServiceWorker } from './helpers';

/** Keeps answering with its own error page when the home server is down, like the real one. */
async function startTunnel(baseURL: string, status: number) {
  const tunnel = {
    down: false,
    failedUpdateChecks: 0,
    url: '',
    disconnect: () => server.closeAllConnections(),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
  const server = http.createServer((request, response) => {
    if (tunnel.down) {
      if (request.url?.startsWith('/ngsw.json')) tunnel.failedUpdateChecks++;
      response.writeHead(status, { 'Content-Type': 'text/html' }).end('<h1>Tunnelfout</h1>');
      return;
    }
    const options = { method: request.method, headers: request.headers };
    const upstream = http.request(new URL(request.url!, baseURL), options, (r) => {
      response.writeHead(r.statusCode!, r.headers);
      r.pipe(response);
    });
    upstream.on('error', () => response.destroy());
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  tunnel.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  return tunnel;
}

for (const status of [404, 502, 530]) {
  test(`blijft openen als de tunnel ${status} geeft`, async ({ context, baseURL }, info) => {
    test.skip(info.project.name === 'iphone', 'Op een echte iPhone getest in taak 6');
    const tunnel = await startTunnel(baseURL!, status);
    try {
      const page = await context.newPage();
      await page.goto(tunnel.url);
      await waitForServiceWorker(page);

      tunnel.down = true;
      await page.reload();
      await expect(page.getByTestId('status')).toHaveText('Geen verbinding');
      await expect.poll(() => tunnel.failedUpdateChecks, { timeout: 15_000 }).toBeGreaterThan(0);
      await page.close();

      const reopened = await context.newPage();
      await reopened.waitForTimeout(500); // let the service worker process the failed check
      await reopened.goto(tunnel.url);
      await expect(reopened.getByRole('link', { name: 'WaterPeijl' })).toBeVisible();
    } finally {
      tunnel.close();
    }
  });
}

test.afterEach(deleteLists);

test('wijzigingen van anderen komen na een storing van de tunnel weer vanzelf binnen', async ({ page, browser, baseURL }) => {
  test.skip(!!process.env.BASE_URL, 'Maakt alleen lijsten op de lokale testserver');
  const tunnel = await startTunnel(baseURL!, 502);
  try {
    await login(page);
    await createList(page, unique('Tunnel'));
    await page.getByRole('button', { name: 'Lijst delen en instellen' }).tap();
    await page.getByRole('button', { name: 'Link om te bewerken' }).tap();
    const phone = await join(browser, tunnel.url + new URL(await newLink(page)).pathname, unique('gast'));
    await page.getByRole('button', { name: 'Sluiten' }).tap();
    await expect(phone.getByText('Je lijst is leeg.')).toBeVisible();
    await add(page, 'Melk');
    await expect(phone.getByRole('button', { name: 'Melk afvinken' })).toBeVisible({ timeout: 2_000 });

    tunnel.down = true;
    tunnel.disconnect();
    await add(page, 'Brood');
    await expect(phone.getByTestId('status')).toHaveText('Geen verbinding', { timeout: 20_000 });
    tunnel.down = false;
    await expect(phone.getByRole('button', { name: 'Brood afvinken' })).toBeVisible({ timeout: 20_000 });
    await add(page, 'Kaas');
    await expect(phone.getByRole('button', { name: 'Kaas afvinken' })).toBeVisible({ timeout: 2_000 });
  } finally {
    tunnel.close();
  }
});
