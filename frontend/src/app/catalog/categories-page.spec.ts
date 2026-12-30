import { TestBed } from '@angular/core/testing';
import { ListStore } from '../lists/list.store';
import { aCatalog, ANNA, GUEST, JAIME, TestApp } from '../testing';
import { HouseholdCategory } from './catalog.store';

const URL = '/api/catalog/categories/';
const own = (change: Partial<HouseholdCategory>): HouseholdCategory => ({
  id: 'u1',
  listType: 'ALGEMEEN',
  name: 'Kleding',
  icon: 't-shirt',
  ...change,
});
async function openPage(categories: HouseholdCategory[] = [], user = JAIME): Promise<TestApp> {
  const app = await TestApp.open('/categorieen', user);
  // The app itself starts this with every page.
  TestBed.inject(ListStore);
  await app.settle();
  await app.answer('GET', '/api/lists', []);
  await app.answer('GET', '/api/catalog', aCatalog({ categories }));
  return app;
}

const names = (app: TestApp, testId: string) =>
  [...app.page.querySelectorAll(`[data-testid="${testId}"] li .grow`)].map((row) =>
    row.textContent?.trim(),
  );

/** After saving, the app asks for the new situation. */
async function refreshed(app: TestApp, ...categories: HouseholdCategory[]): Promise<void> {
  await app.answer('GET', '/api/lists', []);
  await app.answer('GET', '/api/catalog', aCatalog({ categories }));
}

describe('Categorieën', () => {
  it('is te vinden vanuit het huishouden, ook voor een gewoon lid, maar niet voor een gast', async () => {
    let app = await TestApp.open('/huishouden', ANNA);
    for (const request of app.http.match('/api/household')) {
      request.flush({ id: 'h1', name: 'Familie', members: [] });
    }
    await app.settle();
    expect(app.page.querySelector('a[href="/categorieen"]')).not.toBeNull();
    app = await TestApp.open('/categorieen', GUEST, { keep: true });
    expect(app.text).toContain('Hiervoor moet je in een huishouden zitten.');
    expect(app.findButton('Nieuwe categorie')).toBeUndefined();
  });

  it('verandert een vaste categorie en zet de oorspronkelijke terug', async () => {
    const app = await openPage();
    expect(app.page.querySelectorAll('[data-testid="boodschappen"] li').length).toBe(16);
    await app.click('Zuivel & eieren wijzigen');
    expect(app.findButton('Oorspronkelijke naam terugzetten')).toBeUndefined();
    await app.click('IJsblokje');
    await app.submit({ categoryName: ' Koeling ' });
    expect(await app.answer('PUT', `${URL}zuivel-eieren`)).toEqual({
      listType: 'BOODSCHAPPEN',
      name: 'Koeling',
      icon: 'ice',
    });
    const changed = own({ id: 'zuivel-eieren', listType: 'BOODSCHAPPEN', name: 'Koeling' });
    await refreshed(app, changed);
    expect(app.input('categoryName')).toBeNull();
    await app.click('Koeling wijzigen');
    await app.click('Oorspronkelijke naam terugzetten');
    await app.answer('DELETE', `${URL}zuivel-eieren`);
    await refreshed(app);
    expect(app.button('Zuivel & eieren wijzigen')).toBeDefined();
  });

  it('verplaatst categorieën voor het hele huishouden', async () => {
    const app = await openPage();
    await app.click('Bakkerij wijzigen');
    await app.click('Omhoog');
    expect(app.text).toContain('Bakkerij, plaats 1 van 16');
    const sent = (await app.answer('PUT', '/api/catalog/order')) as { categoryOrder: string[] };
    expect(sent).toMatchObject({ listType: 'BOODSCHAPPEN' });
    expect(sent.categoryOrder.slice(0, 3)).toEqual(['bakkerij', 'groente-fruit', 'vlees-vis']);
    expect(sent.categoryOrder).toHaveLength(16);
    // Before the server has sent the catalogue again.
    expect(names(app, 'boodschappen').slice(0, 2)).toEqual(['Bakkerij', 'Groente & fruit']);
    await app.answer('GET', '/api/lists', []);
    const orders = { BOODSCHAPPEN: sent.categoryOrder };
    await app.answer('GET', '/api/catalog', aCatalog({ orders }));
    await app.click('Omlaag');
    await app.answer('PUT', '/api/catalog/order', null, 0);
    expect(names(app, 'boodschappen')[0]).toBe('Bakkerij');
    expect(app.text).toContain('Geen verbinding.');
  });

  it('laat Overig alleen verplaatsen', async () => {
    const app = await openPage();
    await app.click('Overig wijzigen');
    expect(app.input('categoryName')).toBeNull();
    expect(app.button('Omhoog').disabled).toBe(false);
  });

  it('zet eigen categorieën op alfabet, en na verplaatsen nieuwe onderaan', async () => {
    const app = await openPage([
      own({ id: 'u1', name: 'Schoenen' }),
      own({ id: 'u2', name: 'Kleding' }),
    ]);
    expect(names(app, 'andere')).toEqual(['Kleding', 'Schoenen']);
    await app.click('Schoenen wijzigen');
    await app.click('Omhoog');
    expect(await app.answer('PUT', '/api/catalog/order')).toEqual({
      listType: 'ALGEMEEN',
      categoryOrder: ['u1', 'u2'],
    });
    await app.answer('GET', '/api/lists', []);
    const categories = [
      own({ id: 'u1', name: 'Schoenen' }),
      own({ id: 'u2', name: 'Kleding' }),
      own({ id: 'u3', name: 'Boeken' }),
    ];
    const orders = { ALGEMEEN: ['u1', 'u2'] };
    await app.answer('GET', '/api/catalog', aCatalog({ categories, orders }));
    expect(names(app, 'andere')).toEqual(['Schoenen', 'Kleding', 'Boeken']);
  });

  it('maakt, wijzigt en verwijdert een eigen categorie', async () => {
    const app = await openPage([own({})]);
    await app.click('Nieuwe categorie');
    await app.submit({ categoryName: 'Schoenen' });
    const [put] = app.http.match(({ method }) => method === 'PUT');
    expect(put.request.body).toEqual({ listType: 'ALGEMEEN', name: 'Schoenen', icon: null });
    put.flush(null);
    await app.settle();
    const shoes = own({ id: 'u2', name: 'Schoenen', icon: null });
    await refreshed(app, own({}), shoes);
    await app.click('Kleding wijzigen');
    await app.click('Verwijderen');
    expect(app.text).toContain('Producten in Kleding komen onder Overig te staan.');
    app.http.expectNone(`${URL}u1`);
    await app.click('Ja, verwijderen');
    await app.answer('DELETE', `${URL}u1`);
    await refreshed(app, shoes);
    expect(app.findButton('Kleding wijzigen')).toBeUndefined();
    expect(app.button('Schoenen wijzigen')).toBeDefined();
  });

  it('legt een bestaande naam en een weggevallen verbinding uit, en bewaart wat je typte', async () => {
    const app = await openPage([own({})]);
    await app.click('Bakkerij wijzigen');
    await app.submit({ categoryName: 'dranken' });
    expect(app.text).toContain('Deze categorie bestaat al.');
    app.http.expectNone(`${URL}bakkerij`);
    await app.submit({ categoryName: 'Brood' });
    await app.answer('PUT', `${URL}bakkerij`, null, 0);
    expect(app.text).toContain('Geen verbinding. Probeer het zo nog eens.');
    expect(app.input('categoryName').value).toBe('Brood');
    await app.submit({ categoryName: 'Brood' });
    await app.answer('PUT', `${URL}bakkerij`, { code: 'CATEGORY_EXISTS' }, 409);
    expect(app.text).toContain('Deze categorie bestaat al.');
  });
});
