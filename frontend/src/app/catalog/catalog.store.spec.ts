import { TestBed } from '@angular/core/testing';
import Dexie from 'dexie';
import { User } from '../account/session.service';
import { LocalDb } from '../common/local-db';
import { Item, ListType, ShoppingList } from '../lists/list.models';
import { ListStore } from '../lists/list.store';
import { ANNA, GUEST, JAIME, TestApp } from '../testing';
import { Catalog, CatalogStore } from './catalog.store';

function item(id: string, name: string, change: Partial<Item> = {}): Item {
  return {
    id,
    name,
    quantity: null,
    note: null,
    status: 'OPEN',
    roundId: `r-${id}`,
    addedAt: '2027-01-01T10:00:00Z',
    boughtAt: null,
    section: 'NU',
    category: null,
    icon: null,
    ...change,
  };
}

function list(id: string, items: Item[], change: Partial<ShoppingList> = {}): ShoppingList {
  return {
    id,
    name: `Lijst ${id}`,
    type: 'BOODSCHAPPEN',
    role: 'EIGENAAR',
    revision: 1,
    ownHousehold: true,
    categories: [],
    items,
    ...change,
  };
}

const EMPTY: Catalog = { products: [], bought: [], categories: [] };
const bought = (name: string, count: number, listType: ListType = 'BOODSCHAPPEN') => ({
  listType,
  name,
  count,
});
const store = () => TestBed.inject(ListStore);
const catalog = () => TestBed.inject(CatalogStore);

/** Opens the first list; the phone knows all of them. */
async function openLists(lists: ShoppingList[], remembered = EMPTY, user: User = JAIME) {
  const app = await TestApp.open(`/lijsten/${lists[0].id}`, user);
  await app.answer('GET', `/api/lists/${lists[0].id}`, lists[0]);
  await app.answer(
    'GET',
    '/api/lists',
    lists.map(({ items, ...one }) => ({ ...one, openCount: items.length })),
  );
  for (const other of lists.slice(1)) await app.answer('GET', `/api/lists/${other.id}`, other);
  await app.answer('GET', '/api/catalog', remembered);
  return app;
}

const shown = (groups = store().groups()) =>
  groups.map(({ category, rows }) => [category?.name ?? null, ...rows.map((r) => r.item.name)]);

describe('Categorie en icoon van een product', () => {
  it('kiest eerst wat bij het product staat, dan wat onthouden is, dan de catalogus', async () => {
    await openLists(
      [
        list('7', [
          item('a', 'Melk', { category: 'baby' }),
          item('b', 'Karnemelk'),
          item('c', 'Yoghurt', { icon: 'pie' }),
          item('d', 'Schroevendraaier'),
        ]),
      ],
      {
        ...EMPTY,
        products: [
          { listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'dranken', icon: null },
          { listType: 'BOODSCHAPPEN', nameKey: 'karnemelk', category: 'dranken', icon: 'jar' },
          { listType: 'ALGEMEEN', nameKey: 'yoghurt', category: 'dranken', icon: null },
        ],
      },
    );
    expect(shown()).toEqual([
      ['Zuivel & eieren', 'Yoghurt'],
      ['Dranken', 'Karnemelk'],
      ['Baby', 'Melk'],
      ['Overig', 'Schroevendraaier'],
    ]);
    const icons = store()
      .groups()
      .flatMap(({ rows }) => rows.map(({ look }) => look.icon));
    expect(icons).toEqual(['pie', 'jar', 'glass-of-milk', 'shopping-cart']);
  });

  it('toont een onbekende categorie als Overig en een veranderde naam overal', async () => {
    const own = [{ id: 'zuivel-eieren', name: 'Koeling', icon: 'ice' }];
    await openLists([
      list('7', [item('a', 'Melk'), item('b', 'Brood', { category: 'weg' })], { categories: own }),
    ]);
    expect(shown()).toEqual([
      ['Koeling', 'Melk'],
      ['Overig', 'Brood'],
    ]);
    expect(store().groups()[0].category?.icon).toBe('ice');
  });

  it('deelt een andere lijst alleen in met eigen categorieën', async () => {
    const type = 'ALGEMEEN' as const;
    const app = await openLists([
      list('7', [item('a', 'Melk'), item('b', 'Trui')], {
        type,
        categories: [
          { id: 'u2', name: 'Schoenen', icon: null },
          { id: 'u1', name: 'Kleding', icon: 't-shirt' },
        ],
      }),
    ]);
    expect(shown()).toEqual([[null, 'Melk', 'Trui']]);
    expect(store().groups()[0].rows[0].look.icon).toBeNull();
    store().change(store().open()[1], { category: 'u1' });
    await app.settle();
    expect(shown()).toEqual([
      ['Kleding', 'Trui'],
      ['Overig', 'Melk'],
    ]);
    expect(store().groups()[0].rows[0].look.icon).toBe('t-shirt');
    expect(
      catalog()
        .categories(store().list()!)
        .map(({ name }) => name),
    ).toEqual(['Kleding', 'Schoenen']);
  });
});

describe('Onthouden', () => {
  const two = () => [
    list('7', [item('a', 'Melk'), item('b', 'Brood')]),
    list('8', [item('c', 'melk')]),
    list('9', [item('d', 'Melk')], { type: 'ALGEMEEN' }),
  ];

  it('geldt meteen op alle lijsten, ook zonder verbinding en na opnieuw openen', async () => {
    let app = await openLists(two());
    store().change(store().open()[0], { category: 'baby', icon: 'jar' });
    await app.settle();
    await app.answer('POST', '/api/lists/7/operations', null, 0);

    app = await TestApp.open('/lijsten/8', 'offline', { keep: true });
    expect(shown()).toEqual([['Baby', 'melk']]);
    await store().show('9');
    expect(shown()).toEqual([[null, 'Melk']]);
    expect(store().groups()[0].rows[0].look.icon).toBeNull();
    store().remove(store().open()[0]);
    await store().show('8');
    store().remove(store().open()[0]);
    store().add('Melk');
    await app.settle();
    expect(shown()).toEqual([['Baby', 'Melk']]);
  });

  it('blijft na het antwoord van de server bekend, ook als een ouder antwoord later komt', async () => {
    const app = await openLists(two());
    void catalog().refresh();
    const [late] = app.http.match('/api/catalog');
    store().change(store().open()[0], { category: 'baby' });
    await app.settle();
    await app.answer('POST', '/api/lists/7/operations', {
      revision: 2,
      item: item('a', 'Melk', { category: 'baby' }),
      deleted: false,
    });
    late.flush(EMPTY);
    await app.settle();
    await app.answer('GET', '/api/catalog', {
      ...EMPTY,
      products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: null }],
    });
    store().remove(
      store()
        .open()
        .find(({ name }) => name === 'Melk')!,
    );
    store().add('melk');
    await app.settle();
    expect(shown()).toContainEqual(['Baby', 'melk']);
  });

  it('volgt een gezinslid dat een keuze weghaalt', async () => {
    const app = await openLists([list('7', [item('a', 'Melk', { category: 'baby' })])], {
      ...EMPTY,
      products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: null }],
    });
    store().changed('7', 2);
    await app.settle();
    await app.answer('GET', '/api/lists/7', list('7', [item('a', 'Melk')], { revision: 2 }));
    await app.answer('GET', '/api/catalog', EMPTY);
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
  });

  it('kan een keuze weer weghalen', async () => {
    const app = await openLists([list('7', [item('a', 'Melk', { category: 'baby' })])], {
      ...EMPTY,
      products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: null }],
    });
    store().change(store().open()[0], { category: '' });
    await app.settle();
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
  });

  it('geeft een andere naam de categorie die daarbij hoort', async () => {
    const app = await openLists([list('7', [item('a', 'Mlk', { category: 'baby' })])]);
    store().change(store().open()[0], { name: 'Melk' });
    await app.settle();
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
  });

  it('geldt voor een gast alleen voor dat ene product', async () => {
    const guest = { role: 'BEWERKEN', ownHousehold: false } as const;
    const app = await openLists(
      [list('7', [item('a', 'Melk')], guest), list('8', [item('c', 'Melk')], guest)],
      EMPTY,
      GUEST,
    );
    store().change(store().open()[0], { category: 'baby' });
    await app.settle();
    expect(shown()).toEqual([['Baby', 'Melk']]);
    await store().show('8');
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
  });

  it('houdt lijsten van het eigen huishouden en van een ander uit elkaar', async () => {
    const app = await openLists([
      list('7', [item('a', 'Melk'), item('b', 'Brood')]),
      list('8', [item('c', 'Melk'), item('d', 'Brood')], { ownHousehold: false }),
    ]);
    store().change(store().open()[0], { category: 'baby' });
    await app.settle();
    await store().show('8');
    expect(shown()).toEqual([
      ['Bakkerij', 'Brood'],
      ['Zuivel & eieren', 'Melk'],
    ]);
    store().change(store().open()[1], { category: 'baby' });
    await store().show('7');
    expect(shown()).toEqual([
      ['Bakkerij', 'Brood'],
      ['Baby', 'Melk'],
    ]);
  });

  it('gebruikt het eigen huishouden niet op een lijst van een ander', async () => {
    await openLists([list('7', [item('a', 'Melk')], { ownHousehold: false })], {
      ...EMPTY,
      products: [{ listType: 'BOODSCHAPPEN', nameKey: 'melk', category: 'baby', icon: null }],
    });
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
  });

  it('stuurt bij het afvinken de categorie mee zoals die op het scherm staat', async () => {
    const app = await openLists([list('7', [item('a', 'Melk')])]);
    store().check(store().open()[0]);
    await app.settle();
    const { request } = app.http.expectOne('/api/lists/7/operations');
    expect(request.body).toMatchObject({ type: 'AFVINKEN', categoryName: 'Zuivel & eieren' });
  });

  it('wist het bij uitloggen en toont het nooit aan een ander', async () => {
    const remembered = { ...EMPTY, bought: [bought('Geheim', 9)] };
    await openLists([list('7', [])], remembered);
    expect(catalog().favourites(store().list()!)).toContain('Geheim');
    await TestApp.open('/lijsten', ANNA, { keep: true });
    expect(catalog().suggestions('geh', list('7', []))).not.toContain('Geheim');
    TestBed.inject(CatalogStore).restore(remembered);
    await store().forget();
    expect(catalog().suggestions('geh', list('7', []))).not.toContain('Geheim');
    expect(await Dexie.getDatabaseNames()).toEqual([]);
  });

  it('opent lijsten die de vorige versie van de app heeft bewaard', async () => {
    const { categories, ownHousehold, ...old } = list('7', [item('a', 'Melk')]);
    const { section, category, icon, ...milk } = old.items[0];
    expect([categories, ownHousehold, section, category, icon]).toBeDefined();
    await openLists([list('7', [])]);
    await TestBed.inject(LocalDb).saveList({ ...old, items: [milk] } as unknown as ShoppingList);
    const app = await TestApp.open('/lijsten/7', JAIME, { keep: true });
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
    // The new fields are fetched, although the revision is the same.
    await app.answer('GET', '/api/lists', [{ ...list('7', []), openCount: 1 }]);
    await app.answer('GET', '/api/lists/7', list('7', [item('a', 'Melk')]));
    expect(store().list()?.ownHousehold).toBe(true);
  });
});

describe('Suggesties', () => {
  const remembered: Catalog = {
    ...EMPTY,
    bought: [
      bought('Karnemelk', 9),
      bought('melk', 5),
      bought('Melkbrood', 2),
      bought('Tentharing', 3, 'ALGEMEEN'),
    ],
  };

  it('zet vaak gekochte producten voorop en noemt niets dubbel', async () => {
    await openLists([list('7', [])], remembered);
    const found = catalog().suggestions('melk', store().list()!);
    expect(found.slice(0, 3)).toEqual(['melk', 'Melkbrood', 'Melkchocolade']);
    expect(found.length).toBe(5);
    expect(catalog().suggestions('  ', store().list()!)).toEqual([]);
    expect(catalog().suggestions('karne', store().list()!)).toEqual(['Karnemelk']);
  });

  it('kijkt voorbij de hoeveelheid, die bij het toevoegen blijft', async () => {
    const app = await openLists([list('7', [])]);
    expect(catalog().suggestions('2 pakken me', store().list()!)[0]).toBe('Melk');
    store().add('2 pakken melk');
    await app.settle();
    const { request } = app.http.expectOne('/api/lists/7/operations');
    expect(request.body).toMatchObject({ name: 'melk', quantity: '2 pakken' });
  });

  it('stelt niet voor wat al open staat, behalve om het uit Ooit te halen', async () => {
    const milk = item('a', 'Melk');
    await openLists([list('7', [milk, item('b', 'Meloen', { section: 'OOIT' })])]);
    const current = store().list()!;
    expect(catalog().suggestions('melk', current)).not.toContain('Melk');
    expect(catalog().suggestions('meloen', current)).toContain('Meloen');
    expect(catalog().suggestions('meloen', current, 'OOIT')).not.toContain('Meloen');
  });

  it('gebruikt op een andere lijst alleen wat daar eerder is gekocht', async () => {
    await openLists([list('7', [], { type: 'ALGEMEEN' })], remembered);
    expect(catalog().suggestions('te', store().list()!)).toEqual(['Tentharing']);
    expect(catalog().suggestions('me', store().list()!)).toEqual([]);
    expect(catalog().favourites(store().list()!)).toEqual(['Tentharing']);
  });

  it('vult de favorieten aan met gewone boodschappen', async () => {
    await openLists([list('7', [])], remembered);
    const favourites = catalog().favourites(store().list()!);
    expect(favourites.slice(0, 3)).toEqual(['Karnemelk', 'melk', 'Melkbrood']);
    expect(favourites.slice(3)).toEqual(['Aardappelen', 'Brood', 'Gehakt', 'Kaas', 'Pindakaas']);
  });
});

describe('Ooit', () => {
  it('houdt Ooit apart, telt het niet mee en verplaatst met ongedaan maken', async () => {
    const app = await openLists([
      list('7', [item('a', 'Melk'), item('b', 'Wijn', { section: 'OOIT' })]),
    ]);
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
    expect(shown(store().someday())).toEqual([['Dranken', 'Wijn']]);
    expect(store().lists()?.[0].openCount).toBe(1);
    store().move(store().open()[0], 'OOIT');
    await app.settle();
    expect(shown()).toEqual([]);
    expect(app.text).toContain('Melk staat bij Ooit');
    await app.click('Ongedaan maken');
    expect(shown()).toEqual([['Zuivel & eieren', 'Melk']]);
    store().add('Wijn');
    await app.settle();
    expect(shown(store().someday())).toEqual([]);
    store().add('Kaarsen', 'OOIT');
    await app.settle();
    expect(shown(store().someday())).toEqual([['Huishouden', 'Kaarsen']]);
  });
});
