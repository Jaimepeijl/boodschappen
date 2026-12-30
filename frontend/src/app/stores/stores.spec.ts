import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { CatalogStore, inOrder } from '../catalog/catalog.store';
import { CATEGORIES } from '../catalog/categories';
import { CategoryOrder } from '../catalog/category-order';
import { LocalDb } from '../common/local-db';
import { ListStore } from '../lists/list.store';
import { aCatalog, aList, ANNA, anItem, aStore, GUEST, JAIME, TestApp } from '../testing';

const OPERATIONS = '/api/lists/7/operations';
const lists = () => TestBed.inject(ListStore);
const shown = () =>
  lists()
    .groups()
    .map(({ category, rows }) => [category?.name, ...rows.map((row) => row.item.name)]);

/** An order as the app saves it: every category, starting with these. */
const orderOf = (...first: string[]) => [
  ...first,
  ...CATEGORIES.map(({ id }) => id as string).filter((id) => !first.includes(id)),
];

const village = aStore('s1', 'Dorpsstraat', { categoryOrder: orderOf('dranken', 'bakkerij') });
const south = aStore('s2', 'Zuid', { categoryOrder: orderOf('bakkerij') });
const groceries = () =>
  aList('7', [anItem('a', 'Melk'), anItem('b', 'Brood'), anItem('c', 'Bier')]);
const picker = (app: TestApp) => app.page.querySelector<HTMLSelectElement>('select')!;
const options = (app: TestApp) => [...picker(app).options].map((option) => option.text);
const selected = (app: TestApp) => picker(app).selectedOptions[0].text;

async function choose(app: TestApp, name: string): Promise<void> {
  const select = picker(app);
  select.selectedIndex = [...select.options].findIndex((option) => option.text === name);
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await app.settle();
}

async function pick(app: TestApp, label: string): Promise<void> {
  const found = [...app.page.querySelectorAll('label')].find(
    (l) => l.textContent?.trim() === label,
  );
  found!.querySelector('input')!.click();
  await app.settle();
}

describe('Volgorde van categorieën', () => {
  const order = (saved: string[]) => inOrder([...CATEGORIES], saved).map(({ id }) => id);

  it('blijft standaard zonder eigen volgorde', () => {
    expect(order([])).toEqual(CATEGORIES.map(({ id }) => id));
  });

  it('volgt een volledige volgorde', () => {
    const reversed = CATEGORIES.map(({ id }) => id).reverse();
    expect(order(reversed)).toEqual(reversed);
  });

  it('zet een ontbrekende categorie na degene die er normaal voor staat', () => {
    const saved = CATEGORIES.map(({ id }) => id as string)
      .reverse()
      .filter((id) => id !== 'bakkerij' && id !== 'vlees-vis');
    const result = order([...saved, 'bestaat-niet']);
    expect(result).toHaveLength(16);
    expect(result.slice(-3)).toEqual(['groente-fruit', 'bakkerij', 'vlees-vis']);
  });

  it('zet de eerste categorie vooraan als die ontbreekt', () => {
    expect(order(['dranken', 'baby'])[0]).toBe('groente-fruit');
  });
});

describe('Supermarkt kiezen op de lijst', () => {
  it('verandert meteen de volgorde, zonder verbinding, tot het uitloggen', async () => {
    let app = await TestApp.openLists([groceries()], aCatalog({ stores: [village, south] }));
    expect(options(app)).toEqual(['Andere supermarkt', 'Dorpsstraat', 'Zuid']);
    expect(selected(app)).toBe('Andere supermarkt');
    const usual = ['Bakkerij', 'Zuivel & eieren', 'Dranken'];
    expect(shown().map(([name]) => name)).toEqual(usual);
    await choose(app, 'Dorpsstraat');
    expect(shown().map(([name]) => name)).toEqual(['Dranken', 'Bakkerij', 'Zuivel & eieren']);
    app.http.expectNone(() => true);

    app = await TestApp.open('/lijsten/7', 'offline', { keep: true });
    expect(selected(app)).toBe('Dorpsstraat');
    expect(shown()[0][0]).toBe('Dranken');
    await choose(app, 'Andere supermarkt');
    expect(shown().map(([name]) => name)).toEqual(usual);
    await choose(app, 'Zuid');
    void TestBed.inject(SessionService).logout();
    await app.answer('POST', '/api/logout');
    expect(localStorage.length).toBe(0);
  });

  it('volgt zonder eigen volgorde van de supermarkt die van het huishouden', async () => {
    const categoryOrder = orderOf('zuivel-eieren', 'dranken');
    const fresh = aStore('s3', 'Nieuw');
    const app = await TestApp.openLists(
      [{ ...groceries(), categoryOrder }],
      aCatalog({ stores: [village, fresh], orders: { BOODSCHAPPEN: categoryOrder } }),
    );
    const usual = ['Zuivel & eieren', 'Dranken', 'Bakkerij'];
    expect(shown().map(([name]) => name)).toEqual(usual);
    await choose(app, 'Nieuw');
    expect(shown().map(([name]) => name)).toEqual(usual);
    await choose(app, 'Dorpsstraat');
    expect(shown().map(([name]) => name)).toEqual(['Dranken', 'Bakkerij', 'Zuivel & eieren']);
  });

  it('is er niet op andere lijsten en niet voor een gast', async () => {
    localStorage.setItem('supermarkt', 's1');
    const app = await TestApp.openLists(
      [
        aList('7', [anItem('a', 'Melk')], { type: 'ALGEMEEN' }),
        aList('8', [], { ownHousehold: false }),
      ],
      aCatalog({ stores: [village] }),
    );
    expect(picker(app)).toBeNull();
    expect(app.text).not.toContain('Supermarkt toevoegen');
    await app.harness.navigateByUrl('/lijsten/8');
    await app.settle();
    expect(picker(app)).toBeNull();
    expect(app.text).not.toContain('Supermarkt toevoegen');
  });

  it('wijst zonder supermarkten de weg', async () => {
    const app = await TestApp.openLists([groceries()]);
    expect(picker(app)).toBeNull();
    const link = app.page.querySelector('a[href="/supermarkten"]');
    expect(link?.textContent?.trim()).toBe('Supermarkt toevoegen');
  });

  it('valt terug op geen supermarkt als de gekozen supermarkt weg is', async () => {
    const app = await TestApp.openLists([groceries()], aCatalog({ stores: [village, south] }));
    await choose(app, 'Dorpsstraat');
    void lists().sync();
    await app.settle();
    await app.answer('GET', '/api/lists', [{ ...groceries(), openCount: 3 }]);
    await app.answer('GET', '/api/catalog', aCatalog({ stores: [south] }));
    expect(selected(app)).toBe('Andere supermarkt');
    await app.click('Melk afvinken');
    expect(await app.answer('POST', OPERATIONS, null, 0)).not.toHaveProperty('storeId', 's1');
  });

  it('stuurt bij afvinken de supermarkt van dat moment mee, ook als het later verstuurd wordt', async () => {
    const app = await TestApp.openLists([groceries()], aCatalog({ stores: [village, south] }));
    await choose(app, 'Dorpsstraat');
    await app.click('Melk afvinken');
    await app.answer('POST', OPERATIONS, null, 0);
    await choose(app, 'Zuid');
    await app.answer('GET', '/api/status', {});
    for (const request of app.http.match('/api/session')) request.flush({ user: JAIME });
    await app.settle();
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({
      type: 'AFVINKEN',
      storeId: 's1',
    });
  });

  it('opent met wat een eerdere versie van de app bewaarde', async () => {
    await TestApp.openLists([groceries()]);
    const { stores, ...old } = aCatalog({
      products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: null }],
    });
    expect(stores).toEqual([]);
    await TestBed.inject(LocalDb).saveCatalog(old as never);
    const app = await TestApp.open('/lijsten/7', 'offline', { keep: true });
    expect(shown()).toContainEqual(['Baby', 'Melk']);
    expect(picker(app)).toBeNull();
  });
});

describe('Een eigen keuze voor één supermarkt', () => {
  const catalog = aCatalog({
    products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: 'jar' }],
    categories: [{ id: 'dranken', listType: 'BOODSCHAPPEN', name: 'Drank', icon: 'wine-glass' }],
    stores: [
      aStore('s1', 'Dorpsstraat', {
        categories: [{ id: 'dranken', name: 'Slijterij', icon: null }],
        products: [{ nameKey: 'melk', category: 'dranken', icon: null }],
      }),
      south,
    ],
  });
  const milk = () =>
    aList('7', [anItem('a', 'Melk', { category: 'huisdier' })], {
      categories: [{ id: 'dranken', name: 'Drank', icon: 'wine-glass' }],
    });

  it('gaat voor op wat overal geldt', async () => {
    const app = await TestApp.openLists([milk()], catalog);
    expect(shown()).toEqual([['Huisdier', 'Melk']]);
    await choose(app, 'Dorpsstraat');
    expect(shown()).toEqual([['Slijterij', 'Melk']]);
    const group = lists().groups()[0];
    expect(group.category?.icon).toBe('wine-glass');
    expect(group.rows[0].look).toMatchObject({
      icon: 'jar',
      storeCategory: true,
      storeIcon: false,
    });
    await choose(app, 'Zuid');
    expect(shown()).toEqual([['Huisdier', 'Melk']]);
  });

  it('houdt onbekende producten in Overig, ook als dat vooraan staat', async () => {
    const app = await TestApp.openLists(
      [
        aList('7', [
          anItem('a', 'Schroevendraaier'),
          anItem('b', 'Hond', { category: 'weg' }),
          anItem('c', 'Melk'),
        ]),
      ],
      aCatalog({ stores: [aStore('s1', 'Dorpsstraat', { categoryOrder: orderOf('overig') })] }),
    );
    await choose(app, 'Dorpsstraat');
    expect(shown()).toEqual([
      ['Overig', 'Schroevendraaier', 'Hond'],
      ['Zuivel & eieren', 'Melk'],
    ]);
  });

  it('kost een extra tik, en geldt offline op elke lijst maar niet in een andere supermarkt', async () => {
    let app = await TestApp.openLists(
      [aList('7', [anItem('a', 'Melk')]), aList('8', [anItem('d', 'melk')])],
      aCatalog({ stores: [village, south] }),
    );
    await choose(app, 'Dorpsstraat');
    await app.click('Details van Melk');
    await app.click('Categorie Zuivel & eieren');
    await pick(app, 'Alleen Dorpsstraat');
    await app.click('Baby');
    expect(shown()).toEqual([['Baby', 'Melk']]);
    expect(app.text).toContain('In Dorpsstraat geldt een eigen keuze.');
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({
      category: 'baby',
      storeId: 's1',
    });

    app = await TestApp.open('/lijsten/8', 'offline', { keep: true });
    expect(shown()).toEqual([['Baby', 'melk']]);
    await choose(app, 'Zuid');
    expect(shown()).toEqual([['Zuivel & eieren', 'melk']]);
  });

  it('blijft bekend na het antwoord van de server', async () => {
    const app = await TestApp.openLists(
      [aList('7', [anItem('a', 'Melk')])],
      aCatalog({ stores: [village] }),
    );
    await choose(app, 'Dorpsstraat');
    lists().change(lists().open()[0], { category: 'baby' }, 's1');
    await app.settle();
    await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: anItem('a', 'Melk'),
      deleted: false,
    });
    expect(shown()).toEqual([['Baby', 'Melk']]);
    expect(TestBed.inject(CatalogStore).stores()[0].products).toEqual([
      { nameKey: 'melk', category: 'baby', icon: null },
    ]);
  });

  it('kiest standaard voor alle supermarkten, zonder extra tik', async () => {
    const app = await TestApp.openLists(
      [aList('7', [anItem('a', 'Melk')])],
      aCatalog({ stores: [village] }),
    );
    await app.click('Details van Melk');
    await app.click('Categorie Zuivel & eieren');
    expect(app.text).not.toContain('Geldt voor');
    await app.click('Terug');
    app.page.querySelector('dialog')!.dispatchEvent(new Event('close'));
    await app.settle();
    await choose(app, 'Dorpsstraat');
    await app.click('Details van Melk');
    await app.click('Categorie Zuivel & eieren');
    expect(app.text).toContain('Geldt voor');
    await app.click('Baby');
    expect(await app.answer('POST', OPERATIONS, null, 0)).not.toHaveProperty('storeId');
  });

  it('staat aan als er al een uitzondering is, en is weg te halen', async () => {
    const app = await TestApp.openLists([milk()], catalog);
    await choose(app, 'Dorpsstraat');
    await app.click('Details van Melk');
    await app.click('Icoon Pot');
    expect(app.page.querySelector<HTMLInputElement>('input[type=radio]:checked')!.value).toBe(
      'all',
    );
    await app.click('Terug');
    await app.click('Categorie Slijterij');
    expect(app.page.querySelector<HTMLInputElement>('input[type=radio]:checked')!.value).toBe(
      'store',
    );
    await app.click('Gebruik algemene instelling');
    expect(shown()).toEqual([['Huisdier', 'Melk']]);
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({
      category: '',
      storeId: 's1',
    });
  });
});

describe('Pagina Supermarkten', () => {
  const answers = async (app: TestApp, ...stores: ReturnType<typeof aStore>[]) => {
    await app.answer('GET', '/api/catalog', aCatalog({ stores }));
  };
  async function openPage(path: string, stores = [village, south], user = JAIME): Promise<TestApp> {
    const app = await TestApp.open(path, user);
    await app.answer('GET', '/api/lists', []);
    await answers(app, ...stores);
    return app;
  }
  const rows = (app: TestApp) =>
    [...app.page.querySelectorAll('[data-testid="volgorde"] li .grow')].map((e) =>
      e.textContent?.trim(),
    );

  it('is te vinden vanuit het huishouden, maar niet voor een gast', async () => {
    let app = await TestApp.open('/huishouden', ANNA);
    await app.answer('GET', '/api/household', { name: 'Familie', members: [] });
    expect(app.page.querySelector('a[href="/supermarkten"]')).not.toBeNull();
    for (const path of ['/supermarkten', '/supermarkten/s1']) {
      app = await TestApp.open(path, GUEST, { keep: true });
      expect(app.text).toContain('Hiervoor moet je in een huishouden zitten.');
      expect(app.findButton('Nieuwe supermarkt')).toBeUndefined();
    }
  });

  it('maakt een supermarkt en opent die', async () => {
    const app = await openPage('/supermarkten', [village]);
    expect(app.page.querySelector('a[href="/supermarkten/s1"]')?.textContent).toContain(
      'Dorpsstraat',
    );
    await app.click('Nieuwe supermarkt');
    await app.submit({ storeName: 'dorpsstraat' });
    const [refused] = app.http.match(({ method }) => method === 'PUT');
    refused.flush({ code: 'STORE_EXISTS' }, { status: 409, statusText: 'x' });
    await app.settle();
    expect(app.text).toContain('Deze supermarkt bestaat al.');
    await app.submit({ storeName: ' Zuid ' });
    const [put] = app.http.match(({ method }) => method === 'PUT');
    expect(put.request.body).toEqual({ name: 'Zuid' });
    put.flush(null);
    await app.settle();
    expect(TestBed.inject(Router).url).toBe(
      put.request.url.replace('/api/stores', '/supermarkten'),
    );
    expect(app.input('storeName').value).toBe('Zuid');
    expect(rows(app)).toHaveLength(16);
  });

  it('verandert de naam, en verwijdert na een vraag', async () => {
    const app = await openPage('/supermarkten/s1');
    const field = app.input('storeName');
    field.value = 'Dorp';
    field.dispatchEvent(new Event('change'));
    await app.settle();
    expect(await app.answer('PUT', '/api/stores/s1', null, 0)).toEqual({ name: 'Dorp' });
    expect(app.text).toContain('Geen verbinding.');
    expect(field.value).toBe('Dorpsstraat');
    await app.click('Supermarkt verwijderen');
    expect(app.text).toContain(
      'Dorpsstraat verdwijnt uit de keuzelijst. Eerdere aankopen blijven bewaard.',
    );
    await app.click('Ja, verwijderen');
    await app.answer('DELETE', '/api/stores/s1');
    expect(TestBed.inject(Router).url).toBe('/supermarkten');
    expect(app.text).not.toContain('Dorpsstraat');
  });

  it('bewaart de volgorde na slepen, en herstelt die als dat mislukt', async () => {
    const app = await openPage('/supermarkten/s1');
    expect(rows(app).slice(0, 3)).toEqual(['Dranken', 'Bakkerij', 'Groente & fruit']);
    const page = app.harness.routeDebugElement!.query(By.directive(CategoryOrder))
      .componentInstance as CategoryOrder;
    page.dropped({ previousIndex: 0, currentIndex: 2 });
    await app.settle();
    expect(rows(app).slice(0, 3)).toEqual(['Bakkerij', 'Groente & fruit', 'Dranken']);
    const body = (await app.answer('PUT', '/api/stores/s1')) as { categoryOrder: string[] };
    expect(body.categoryOrder.slice(0, 3)).toEqual(['bakkerij', 'groente-fruit', 'dranken']);
    expect(body.categoryOrder).toHaveLength(16);
    expect(rows(app).slice(0, 3)).toEqual(['Bakkerij', 'Groente & fruit', 'Dranken']);
    page.dropped({ previousIndex: 0, currentIndex: 1 });
    await app.settle();
    await app.answer('PUT', '/api/stores/s1', null, 0);
    expect(rows(app).slice(0, 3)).toEqual(['Bakkerij', 'Groente & fruit', 'Dranken']);
    expect(app.text).toContain('Geen verbinding.');
  });

  it('verplaatst met knoppen, en stuurt snelle tikken na elkaar', async () => {
    const app = await openPage('/supermarkten/s1');
    await app.click('Dranken wijzigen');
    await app.click('Omlaag');
    await app.click('Omlaag');
    expect(app.text).toContain('Dranken, plaats 3 van 16');
    expect(rows(app)[2]).toBe('Dranken');
    // The second one waits for the first, so the newest order is always the last to arrive.
    const first = (await app.answer('PUT', '/api/stores/s1')) as { categoryOrder: string[] };
    expect(first.categoryOrder[1]).toBe('dranken');
    const second = (await app.answer('PUT', '/api/stores/s1')) as { categoryOrder: string[] };
    expect(second.categoryOrder[2]).toBe('dranken');
    await app.click('Omhoog');
    await app.click('Omhoog');
    expect(app.button('Omhoog').disabled).toBe(true);
  });

  it('verandert een categorie voor alle supermarkten of voor deze', async () => {
    const app = await openPage('/supermarkten/s1');
    await app.click('Dranken wijzigen');
    await pick(app, 'Alleen Dorpsstraat');
    await app.submit({ categoryName: 'Slijterij' });
    expect(await app.answer('PUT', '/api/stores/s1/categories/dranken')).toEqual({
      name: 'Slijterij',
      icon: 'cup-with-straw',
    });
    expect(app.input('categoryName')).toBeNull();
    expect(rows(app)[0]).toBe('Slijterij');
    await app.click('Slijterij wijzigen');
    await app.click('Gebruik algemene instelling');
    await app.answer('DELETE', '/api/stores/s1/categories/dranken');
    expect(rows(app)[0]).toBe('Dranken');
    await app.click('Dranken wijzigen');
    await app.submit({ categoryName: 'Drank' });
    expect(await app.answer('PUT', '/api/catalog/categories/dranken')).toMatchObject({
      name: 'Drank',
    });
  });

  it('toont de naam en het icoon waarvoor je keuze geldt, en houdt vast wat je al typte', async () => {
    const here = { id: 'dranken', name: 'Slijterij', icon: 'candle' };
    const app = await openPage('/supermarkten/s1', [{ ...village, categories: [here] }]);
    await app.click('Slijterij wijzigen');
    const field = app.input('categoryName');
    const chosen = () =>
      app.page.querySelector('.icons [aria-pressed="true"] use')?.getAttribute('href');
    expect([field.value, chosen()]).toEqual(['Slijterij', '/producten.svg#candle']);
    await pick(app, 'Alle supermarkten');
    expect([field.value, chosen()]).toEqual(['Dranken', '/producten.svg#cup-with-straw']);
    field.value = 'Drank';
    field.dispatchEvent(new Event('input'));
    await pick(app, 'Alleen Dorpsstraat');
    expect([field.value, chosen()]).toEqual(['Drank', '/producten.svg#candle']);
  });

  it('houdt een gekozen icoon vast als de categorie intussen verplaatst', async () => {
    const app = await openPage('/supermarkten/s1');
    await app.click('Dranken wijzigen');
    await app.click('T-shirt');
    await app.click('Omlaag');
    await app.answer('PUT', '/api/stores/s1');
    await app.submit({ categoryName: 'Dranken' });
    expect(await app.answer('PUT', '/api/catalog/categories/dranken')).toMatchObject({
      icon: 't-shirt',
    });
  });

  it('laat Overig alleen verplaatsen', async () => {
    const app = await openPage('/supermarkten/s1');
    await app.click('Overig wijzigen');
    expect(app.input('categoryName')).toBeNull();
    expect(app.button('Omhoog').disabled).toBe(false);
  });

  it('legt uit dat een supermarkt er niet meer is', async () => {
    const app = await openPage('/supermarkten/s9');
    expect(app.text).toContain('Deze supermarkt bestaat niet meer.');
  });
});
