import { expect, test } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

// A tunnel keeps answering with its own error page when the home server is down.
for (const status of [404, 502, 530]) {
  test(`blijft openen als de tunnel ${status} geeft`, async ({ context, baseURL }, info) => {
    test.skip(info.project.name === 'iphone', 'Op een echte iPhone getest in taak 6');
    let down = false;
    let failedUpdateChecks = 0;
    const tunnel = http.createServer((request, response) => {
      if (down) {
        if (request.url?.startsWith('/ngsw.json')) failedUpdateChecks++;
        response.writeHead(status, { 'Content-Type': 'text/html' }).end('<h1>Tunnelfout</h1>');
        return;
      }
      const upstream = http.request(new URL(request.url!, baseURL), { method: request.method }, (r) => {
        response.writeHead(r.statusCode!, r.headers);
        r.pipe(response);
      });
      upstream.on('error', () => response.destroy());
      request.pipe(upstream);
    });
    await new Promise<void>((resolve) => tunnel.listen(0, resolve));
    try {
      const url = `http://localhost:${(tunnel.address() as AddressInfo).port}/`;
      const page = await context.newPage();
      await page.goto(url);
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await page.reload();
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

      down = true;
      await page.reload();
      await expect(page.getByTestId('status')).toHaveText('Geen verbinding');
      await expect.poll(() => failedUpdateChecks, { timeout: 15_000 }).toBeGreaterThan(0);
      await page.close();

      const reopened = await context.newPage();
      await reopened.waitForTimeout(500); // let the service worker process the failed check
      await reopened.goto(url);
      await expect(reopened.getByRole('heading', { name: 'WaterPeijl' })).toBeVisible();
    } finally {
      tunnel.closeAllConnections();
      tunnel.close();
    }
  });
}
