import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import {
  aList,
  anItem as item,
  ANNA,
  clearDatabases,
  GUEST,
  JAIME,
  plain,
  TestApp,
} from '../testing';
import { Bars } from '../common/bars';
import { Keyboard } from '../common/keyboard';
import { LocalDb, Stored } from '../common/local-db';
import { ChangeQueue } from './change-queue';
import { amountText, Item, ShoppingList, splitAmount } from './list.models';
import { ListStore } from './list.store';

const url = () => TestBed.inject(Router).url;
const OPERATIONS = '/api/lists/7/operations';

const list = (items: Item[], change: Partial<ShoppingList> = {}) =>
  aList('7', items, { name: 'Week', ...change });

const summary = ({ items, ...list }: ShoppingList) => ({
  ...list,
  openCount: items.filter((item) => item.status === 'OPEN').length,
});

async function openList(content: ShoppingList, user = JAIME): Promise<TestApp> {
  const app = await TestApp.open('/lijsten/7', user);
  await app.answer('GET', '/api/lists/7', content);
  await app.answer('GET', '/api/lists', [summary(content)]);
  return app;
}

/** The app opened again on the same phone, without a connection. */
const reopenOffline = (path = '/lijsten/7') => TestApp.open(path, 'offline', { keep: true });

/** The connection returns: who is logged in, then the waiting changes. */
async function reconnect(app: TestApp, user = JAIME): Promise<void> {
  await app.answer('GET', '/api/status', {});
  await app.answer('GET', '/api/session', { user });
}

const open = (app: TestApp) =>
  [...app.page.querySelectorAll('[data-testid="open"] .name')].map((e) => e.textContent?.trim());

describe('Lijstenoverzicht', () => {
  it('maakt een lijst en opent die', async () => {
    const app = await TestApp.open('/lijsten', JAIME);
    await app.answer('GET', '/api/lists', []);
    await app.submit({ name: 'Weekend' });
    expect(await app.answer('POST', '/api/lists', { id: '7' }, 201)).toEqual({
      name: 'Weekend',
      type: 'BOODSCHAPPEN',
      sharedWithHousehold: true,
    });
    expect(url()).toBe('/lijsten/7');
  });

  it('toont de lijsten pas als ze er zijn, en laat staan wat je al typt', async () => {
    const app = await TestApp.open('/lijsten', JAIME);
    await app.answer('GET', '/api/lists', [summary(list([]))]);
    expect(app.text).not.toContain('Je hebt nog geen lijsten.');
    expect(app.input('name')).toBeNull();
    await app.answer('GET', '/api/lists/7', null, 500);
    app.input('name').value = 'Weekend';
    TestBed.inject(ListStore).changed('7', 1);
    await app.settle();
    await app.answer('GET', '/api/lists/7', list([]));
    expect(app.text).toContain('Week');
    expect(app.input('name').value).toBe('Weekend');
  });

  it('laat een gast geen lijst maken', async () => {
    const app = await TestApp.open('/lijsten', GUEST);
    const feest = list([], { name: 'Feest', role: 'BEKIJKEN' });
    await app.answer('GET', '/api/lists', [summary(feest)]);
    await app.answer('GET', '/api/lists/7', feest);
    expect(app.text).toContain('Feest');
    expect(app.input('name')).toBeNull();
  });

  it('opent de laatst gebruikte lijst bij het starten', async () => {
    const app = await openList(list([]));
    await app.harness.navigateByUrl('/');
    expect(url()).toBe('/lijsten/7');
  });
});

const headings = (app: TestApp) =>
  [...app.page.querySelectorAll('[data-testid="open"] h2')].map((e) => e.textContent?.trim());
const icons = (app: TestApp) =>
  [...app.page.querySelectorAll('[data-testid="open"] li use')].map((e) => e.getAttribute('href'));
const suggestions = (app: TestApp) =>
  [...app.page.querySelectorAll('.suggestions button')].map((e) => e.textContent?.trim());

async function type(app: TestApp, name: string, text: string): Promise<void> {
  const field = app.input(name);
  field.focus();
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await app.settle();
}

async function openSomeday(app: TestApp): Promise<void> {
  const details = app.page.querySelector<HTMLDetailsElement>('.someday')!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  await app.settle();
}

describe('Lijst met categorieën', () => {
  it('toont producten per categorie met hun icoon, ook aan een kijker', async () => {
    const app = await openList(
      list([item('a', 'Melk'), item('b', 'Appels'), item('c', 'Schroeven')], { role: 'BEKIJKEN' }),
      GUEST,
    );
    expect(headings(app)).toEqual(['Groente & fruit', 'Zuivel & eieren', 'Overig']);
    expect(open(app)).toEqual(['Appels', 'Melk', 'Schroeven']);
    expect(icons(app)).toEqual([
      '/producten.svg#red-apple',
      '/producten.svg#glass-of-milk',
      '/producten.svg#shopping-cart',
    ]);
  });

  it('toont op een andere lijst geen kopje en alleen gekozen iconen', async () => {
    const items = [item('a', 'Tent'), item('b', 'Kaars', { icon: 'candle' })];
    const app = await openList(list(items, { type: 'ALGEMEEN' }));
    expect(headings(app)).toEqual([]);
    expect(icons(app)).toEqual(['/producten.svg#candle']);
  });

  it('voegt een suggestie toe met één tik en houdt het veld klaar', async () => {
    const app = await openList(list([]));
    await type(app, 'name', '2 pakken me');
    expect(suggestions(app)[0]).toBe('Melk');
    expect(suggestions(app).length).toBe(5);
    expect(app.text).toContain('5 suggesties');
    await app.click('Melk');
    expect(open(app)).toEqual(['Melk']);
    expect(app.text).toContain('2 pakken');
    expect(app.input('name').value).toBe('');
    expect(app.page.ownerDocument.activeElement).toBe(app.input('name'));
    expect(suggestions(app)).toEqual([]);
  });

  it('sluit suggesties met Escape en na het toevoegen', async () => {
    const app = await openList(list([]));
    await type(app, 'name', 'me');
    app.input('name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.settle();
    expect(suggestions(app)).toEqual([]);
    await type(app, 'name', 'mel');
    expect(suggestions(app).length).toBe(5);
    app.input('name').form!.requestSubmit();
    await app.settle();
    expect(open(app)).toEqual(['mel']);
    expect(suggestions(app)).toEqual([]);
  });

  it('biedt op een lege lijst iets om mee te beginnen', async () => {
    const app = await openList(list([]));
    expect(app.text).toContain('Je lijst is leeg. Wat heb je nodig?');
    await app.click('Melk toevoegen');
    expect(open(app)).toEqual(['Melk']);
    expect(app.findButton('Brood toevoegen')).toBeUndefined();
  });

  it('verandert de categorie in drie tikken en onthoudt dat', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    expect(app.text).toContain('WaterPeijl onthoudt dit voor al jullie lijsten.');
    await app.click('Categorie Zuivel & eieren');
    expect(app.findButton('Automatisch kiezen')).toBeUndefined();
    await app.click('Baby');
    expect(headings(app)).toEqual(['Baby']);
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({
      type: 'WIJZIGEN',
      category: 'baby',
    });
    // Back at the details.
    await app.click('Categorie Baby');
    await app.click('Automatisch kiezen');
    expect(headings(app)).toEqual(['Zuivel & eieren']);
  });

  it('kiest een ander icoon', async () => {
    const app = await openList(list([item('a', 'Melk')], { ownHousehold: false }), GUEST);
    await app.click('Details van Melk');
    expect(app.text).toContain('Dit geldt alleen op deze lijst.');
    await app.click('Icoon Melk');
    await type(app, 'iconSearch', 'koff');
    expect(app.findButton('Melk')).toBeUndefined();
    await app.click('Koffie');
    expect(icons(app)).toEqual(['/producten.svg#hot-beverage']);
    await app.click('Icoon Koffie');
    await app.click('Automatisch kiezen');
    expect(icons(app)).toEqual(['/producten.svg#glass-of-milk']);
  });

  it('maakt een categorie voor een andere lijst, en legt uit dat dat verbinding vraagt', async () => {
    const general = list([item('a', 'Trui')], { type: 'ALGEMEEN' });
    const app = await openList(general);
    await app.click('Details van Trui');
    await app.click('Categorie Geen');
    await app.click('Nieuwe categorie');
    await app.submit({ categoryName: 'Kleding' });
    const [offline] = app.http.match(({ method }) => method === 'PUT');
    offline.error(new ProgressEvent('error'));
    await app.settle();
    expect(app.text).toContain('Geen verbinding. Probeer het zo nog eens.');
    await app.submit({ categoryName: 'Kleding' });
    const [request] = app.http.match(({ method }) => method === 'PUT');
    expect(request.request.body).toEqual({ listType: 'ALGEMEEN', name: 'Kleding', icon: null });
    const id = request.request.url.split('/').at(-1)!;
    request.flush(null);
    await app.settle();
    const made = { ...general, revision: 2, categories: [{ id, name: 'Kleding', icon: null }] };
    await app.answer('GET', '/api/lists', [summary(made)]);
    await app.answer('GET', '/api/lists/7', made);
    expect(headings(app)).toEqual(['Kleding']);
    expect(app.button('Categorie Kleding')).toBeDefined();
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({ category: id });
  });

  it('laat een gast geen categorie maken', async () => {
    const guests = list([item('a', 'Trui')], { type: 'ALGEMEEN', ownHousehold: false });
    const app = await openList(guests, GUEST);
    await app.click('Details van Trui');
    await app.click('Categorie Geen');
    expect(app.findButton('Nieuwe categorie')).toBeUndefined();
  });
});

describe('Weergave', () => {
  const milk = item('a', 'Melk', { quantity: '2 pakken', note: 'Halfvolle' });
  const cards = (app: TestApp) => app.page.querySelectorAll('li.card').length;
  const pressed = (app: TestApp) => app.button('Kaarten').getAttribute('aria-pressed');

  it('begint als lijst, wisselt met één tik en onthoudt dat tot het uitloggen', async () => {
    let app = await openList(list([milk, item('w', 'Wijn', { section: 'OOIT' })]));
    expect(cards(app)).toBe(0);
    expect(pressed(app)).toBe('false');
    await app.click('Kaarten');
    expect(cards(app)).toBe(2);
    expect(pressed(app)).toBe('true');
    app = await reopenOffline();
    expect(cards(app)).toBe(2);
    void TestBed.inject(SessionService).logout();
    await app.answer('POST', '/api/logout');
    expect(localStorage.length).toBe(0);
  });

  it('toont op een kaart alles, en vinkt af of opent de details', async () => {
    const app = await openList(list([milk]));
    await app.click('Kaarten');
    const text = plain(app.page.querySelector('li.card')!);
    for (const part of ['Melk', '2 pakken', 'Halfvolle']) expect(text).toContain(part);
    await app.click('Details van Melk');
    expect(app.page.querySelector('dialog')).not.toBeNull();
    await app.click('Melk, 2 pakken, Halfvolle afvinken');
    expect(open(app)).toEqual([]);
    expect(app.text).toContain('Melk gekocht');
  });

  it('markeert een kaart met een wijziging die wacht', async () => {
    const app = await openList(list([]));
    await app.click('Kaarten');
    await app.submit({ name: 'Brood' });
    await app.answer('POST', OPERATIONS, null, 0);
    expect(app.page.querySelectorAll('li.card .waiting').length).toBe(1);
  });

  it('laat een kijker wisselen, maar niets afvinken', async () => {
    const app = await openList(list([milk], { role: 'BEKIJKEN' }), GUEST);
    await app.click('Kaarten');
    expect(cards(app)).toBe(1);
    expect(app.page.querySelector('li.card button')).toBeNull();
    expect(app.input('name')).toBeNull();
  });
});

describe('Aantal', () => {
  const amountOf = (app: TestApp, name: string) =>
    [...app.page.querySelectorAll('button.amount')]
      .find((one) => one.getAttribute('aria-label')?.startsWith(`Hoeveelheid van ${name}: `))
      ?.textContent?.trim();
  const number = (app: TestApp) => app.page.querySelector('dialog output')?.textContent?.trim();
  const apples = (change: Partial<Item> = {}) => item('a', 'Appels', change);
  const later = (revision: number, change: Partial<Item>) => ({ revision, item: apples(change) });
  const fill = async (app: TestApp, value: string) => {
    const field = app.input('quantity');
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await app.settle();
  };

  it.each<[Partial<Item>, string]>([
    [{}, ''],
    [{ amount: 12 }, '×12'],
    [{ quantity: '500 kg' }, '500 kg'],
    [{ amount: 2, quantity: '500 kg' }, '2 × 500 kg'],
  ])('schrijft %j als "%s"', (change, text) => expect(amountText(apples(change))).toBe(text));

  it.each([
    ['1', 1],
    ['12', 12],
    [' 999 ', 999],
  ])('leest "%s" als aantal', (text, amount) =>
    expect(splitAmount(text)).toEqual({ amount, quantity: '' }),
  );

  it.each(['', '0', '012', '1000', '1,5', '2 pakken', '2 x 500 g', '½'])(
    'laat "%s" staan als tekst',
    (quantity) => expect(splitAmount(quantity)).toEqual({ quantity }),
  );

  it('telt met de knoppen in de details', async () => {
    const app = await openList(list([apples()]));
    expect(amountOf(app, 'Appels')).toBeUndefined();
    await app.click('Details van Appels');
    expect(number(app)).toBe('×1');
    expect(app.button('−1').disabled).toBe(true);
    let revision = 1;
    for (const [button, amount] of [
      ['+1', 2],
      ['+10', 12],
      ['−1', 11],
    ] as const) {
      await app.click(button);
      expect(number(app)).toBe(`×${amount}`);
      const sent = await app.answer('POST', OPERATIONS, later(++revision, { amount }));
      expect(sent).toMatchObject({ type: 'WIJZIGEN', itemId: 'a', amount });
      expect(sent).not.toHaveProperty('quantity');
    }
    expect(amountOf(app, 'Appels')).toBe('×11');
  });

  it('telt snelle tikken allemaal mee, ook voor de server antwoordt', async () => {
    const app = await openList(list([apples()]));
    await app.click('Details van Appels');
    const more = app.button('+1');
    for (let i = 0; i < 5; i++) more.click();
    await app.settle();
    expect(number(app)).toBe('×6');
    expect(amountOf(app, 'Appels')).toBe('×6');
    for (let amount = 2; amount <= 6; amount++) {
      const sent = await app.answer('POST', OPERATIONS, later(amount, { amount }));
      expect(sent).toMatchObject({ amount });
      expect(number(app)).toBe('×6');
    }
    expect(TestBed.inject(ChangeQueue).unsent()).toBe(0);
  });

  it('bewaart tikken zonder verbinding', async () => {
    await openList(list([apples()]));
    let app = await reopenOffline();
    await app.click('Details van Appels');
    await app.click('+10');
    await app.click('+1');
    app = await reopenOffline();
    expect(amountOf(app, 'Appels')).toBe('×12');
  });

  it('stopt bij 1 en 999', async () => {
    const app = await openList(list([apples({ amount: 995 })]));
    await app.click('Details van Appels');
    await app.click('+10');
    expect(number(app)).toBe('×999');
    expect(app.button('+1').disabled).toBe(true);
    expect(app.button('+10').disabled).toBe(true);
    expect(app.button('−1').disabled).toBe(false);
  });

  it('houdt aantal en hoeveelheid naast elkaar', async () => {
    const app = await openList(list([apples({ quantity: '500 kg' })]));
    expect(amountOf(app, 'Appels')).toBe('500 kg');
    await app.click('Details van Appels');
    await app.click('+1');
    expect(amountOf(app, 'Appels')).toBe('2 × 500 kg');
    expect(app.input('quantity').value).toBe('500 kg');
  });

  it('maakt van een getal in het veld het aantal', async () => {
    const app = await openList(list([apples()]));
    await app.click('Details van Appels');
    await fill(app, '12');
    expect(app.input('quantity').value).toBe('');
    expect(number(app)).toBe('×12');
    expect(await app.answer('POST', OPERATIONS, later(2, { amount: 12 }))).toMatchObject({
      amount: 12,
      quantity: '',
    });
  });

  it('begrijpt een getal bij het toevoegen', async () => {
    const app = await openList(list([]));
    await app.submit({ name: '12 appels' });
    expect(amountOf(app, 'appels')).toBe('×12');
    const sent = await app.answer('POST', OPERATIONS, later(2, { amount: 12 }));
    expect(sent).toMatchObject({ name: 'appels', amount: 12 });
    await app.submit({ name: '2 pakken melk' });
    const milk = item('m', 'melk', { quantity: '2 pakken' });
    const text = await app.answer('POST', OPERATIONS, { revision: 3, item: milk });
    expect(text).toMatchObject({ name: 'melk', quantity: '2 pakken' });
    expect(text).not.toHaveProperty('amount');
    await type(app, 'name', '3 karnem');
    await app.click('Karnemelk');
    expect(amountOf(app, 'Karnemelk')).toBe('×3');
  });

  it('houdt bij opnieuw toevoegen het hoogste aantal', async () => {
    const app = await openList(list([apples({ amount: 3 })]));
    for (const [typed, shown] of [
      ['appels', '×3'],
      ['2 appels', '×3'],
      ['5 appels', '×5'],
    ]) {
      await app.submit({ name: typed });
      expect(amountOf(app, 'Appels')).toBe(shown);
    }
  });

  it('begint weer bij 1 als iets opnieuw nodig is', async () => {
    const boughtAt = '2027-01-01T11:00:00Z';
    const app = await openList(list([apples({ amount: 12, status: 'GEKOCHT', boughtAt })]));
    await app.submit({ name: 'appels' });
    expect(open(app)).toEqual(['Appels']);
    expect(amountOf(app, 'Appels')).toBeUndefined();
  });

  it('opent met het aantal de details en vinkt niet af', async () => {
    const app = await openList(list([apples({ amount: 12 })]));
    for (const view of ['Lijst', 'Kaarten']) {
      await app.click(view);
      await app.click('Hoeveelheid van Appels: ×12');
      expect(app.page.querySelector('dialog')).not.toBeNull();
      expect(open(app)).toEqual(['Appels']);
      app.http.expectNone(OPERATIONS);
      app.page.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
      app.page.querySelector('dialog')!.dispatchEvent(new Event('close'));
      await app.settle();
    }
  });

  it('is alleen tekst als je alleen mag bekijken', async () => {
    const app = await openList(list([apples({ amount: 12 })], { role: 'BEKIJKEN' }), GUEST);
    expect(app.page.querySelector('button.amount')).toBeNull();
    expect(plain(app.page.querySelector('[data-testid="open"] li')!)).toContain('×12');
  });

  it('kent geen aantal in een lijst van een oudere versie', async () => {
    const { amount, ...old } = apples();
    expect(amount).toBe(1);
    const app = await openList(list([old as Item]));
    const again = await reopenOffline();
    expect(app.text).not.toContain('undefined');
    expect(amountOf(again, 'Appels')).toBeUndefined();
    await again.click('Details van Appels');
    await again.click('+1');
    expect(amountOf(again, 'Appels')).toBe('×2');
  });
});

describe('Menu inklappen', () => {
  const hidden = () => TestBed.inject(Bars).hidden();
  const milk = item('a', 'Melk');

  it('verbergt de balken, haalt ze terug en onthoudt dat tot het uitloggen', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    let app = await openList(list([milk]));
    expect(hidden()).toBe(false);
    await app.click('Menu inklappen');
    expect(hidden()).toBe(true);
    expect(app.page.querySelector('h1 a')).toBeNull();
    expect(app.input('name')).not.toBeNull();
    app = await reopenOffline();
    expect(hidden()).toBe(true);
    await app.click('Menu weer tonen');
    expect(hidden()).toBe(false);
    expect(scroll).toHaveBeenCalledWith(0, 0);
    expect(app.page.querySelector('h1 a')).not.toBeNull();
    await app.click('Menu inklappen');
    void TestBed.inject(SessionService).logout();
    await app.answer('POST', '/api/logout');
    expect(localStorage.length).toBe(0);
    void TestBed.inject(Router).navigateByUrl('/inloggen');
    await app.settle();
    for (const request of app.http.match('/api/session')) request.flush({ user: null });
    await app.settle();
    expect(url()).toBe('/inloggen');
    expect(hidden()).toBe(false);
    scroll.mockRestore();
  });

  it('werkt ook voor wie alleen kijkt', async () => {
    const app = await openList(list([milk], { role: 'BEKIJKEN' }), GUEST);
    await app.click('Menu inklappen');
    expect(hidden()).toBe(true);
    expect(app.button('Menu weer tonen')).toBeTruthy();
  });

  it('houdt de balken als de lijst niet geladen kan worden', async () => {
    let app = await openList(list([milk]));
    await app.click('Menu inklappen');
    app = await TestApp.open('/lijsten/9', JAIME, { keep: true });
    await app.answer('GET', '/api/lists/9', null, 0);
    expect(app.page.querySelector('[role=alert]')).not.toBeNull();
    expect(hidden()).toBe(false);
  });
});

describe('Invoer onderaan', () => {
  it('toont Toevoegen pas als er iets staat', async () => {
    const app = await openList(list([]));
    const add = () => app.input('name').form!.querySelector<HTMLElement>(':scope > button');
    expect(add()).toBeNull();
    await type(app, 'name', 'Melk');
    add()!.click();
    await app.settle();
    expect(open(app)).toEqual(['Melk']);
    expect(add()).toBeNull();
  });

  it('volgt het toetsenbord alleen tijdens het typen', async () => {
    const viewport = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      offsetTop: 0,
      scale: 1,
    });
    vi.stubGlobal('visualViewport', viewport);
    try {
      const app = await openList(list([item('a', 'Melk')]));
      const keyboard = TestBed.inject(Keyboard);
      const resize = (covered: number) => {
        viewport.height = window.innerHeight - covered;
        viewport.dispatchEvent(new Event('resize'));
      };
      resize(300);
      expect(keyboard.height()).toBe(0);
      app.input('name').focus();
      expect(keyboard.height()).toBe(300);
      resize(60);
      expect(keyboard.open()).toBe(false);
      resize(300);
      app.input('name').blur();
      expect([keyboard.open(), keyboard.height()]).toEqual([false, 0]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Ooit', () => {
  const wine = item('w', 'Wijn', { section: 'OOIT' });

  it('staat dichtgeklapt onder de lijst, met een eigen invoer', async () => {
    const app = await openList(list([item('a', 'Melk'), wine]));
    expect(open(app)).toEqual(['Melk']);
    const someday = app.page.querySelector<HTMLDetailsElement>('.someday')!;
    expect(someday.open).toBe(false);
    expect(someday.querySelector('summary')!.textContent).toMatch(/Ooit \/ in de aanbieding\s*1/);
    await openSomeday(app);
    await type(app, 'someday', 'Kaarsen');
    app.input('someday').form!.requestSubmit();
    await app.settle();
    expect(await app.answer('POST', OPERATIONS, null, 0)).toMatchObject({
      name: 'Kaarsen',
      section: 'OOIT',
    });
    expect(someday.textContent).toContain('Kaarsen');
    await app.click('Wijn afvinken');
    expect(someday.textContent).not.toContain('Wijn');
    expect(app.text).toContain('Wijn gekocht');
  });

  it('verplaatst een product vanuit de details, met ongedaan maken', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    expect(app.button('Nu nodig').getAttribute('aria-pressed')).toBe('true');
    await app.click('Ooit');
    expect(app.button('Ooit').getAttribute('aria-pressed')).toBe('true');
    expect(open(app)).toEqual([]);
    expect(app.text).toContain('Melk staat bij Ooit');
    await app.click('Ongedaan maken');
    expect(open(app)).toEqual(['Melk']);
  });

  it('blijft open na opnieuw openen, tot het uitloggen', async () => {
    let app = await openList(list([wine]));
    await openSomeday(app);
    app = await reopenOffline();
    expect(app.page.querySelector<HTMLDetailsElement>('.someday')!.open).toBe(true);
    void TestBed.inject(SessionService).logout();
    await app.answer('POST', '/api/logout');
    expect(localStorage.length).toBe(0);
  });

  it('is er voor een kijker alleen als er iets in staat', async () => {
    let app = await openList(list([], { role: 'BEKIJKEN' }), GUEST);
    expect(app.page.querySelector('.someday')).toBeNull();
    TestBed.resetTestingModule();
    app = await openList(list([wine], { role: 'BEKIJKEN' }), GUEST);
    expect(app.page.querySelector('.someday')).not.toBeNull();
    expect(app.input('someday')).toBeNull();
    expect(app.findButton('Wijn afvinken')).toBeUndefined();
  });
});

describe('Lijst', () => {
  it('voegt toe met Enter en houdt het veld klaar voor de volgende', async () => {
    const app = await openList(list([]));
    const field = app.input('name');
    field.focus();
    await app.submit({ name: 'Melk' });
    expect(open(app)).toEqual(['Melk']);
    expect(field.value).toBe('');
    expect(app.page.ownerDocument.activeElement).toBe(field);
    const sent = (await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('x', 'Melk'),
    })) as { type: string };
    expect(sent).toMatchObject({ type: 'TOEVOEGEN', name: 'Melk' });
    expect(open(app)).toEqual(['Melk']);
  });

  it('zegt dat een product er al staat, tot je verder typt', async () => {
    const app = await openList(list([item('a', 'Melk'), item('b', 'Wijn', { section: 'OOIT' })]));
    await app.submit({ name: 'melk' });
    expect(app.text).toContain('Melk staat al op de lijst');
    await type(app, 'name', 'k');
    expect(app.text).not.toContain('staat al');
    await app.submit({ someday: 'wijn' });
    expect(app.text).toContain('Wijn staat al bij Ooit');
    await app.submit({ name: 'wijn' });
    expect(app.text).not.toContain('Wijn staat al');
    expect(open(app).sort()).toEqual(['Melk', 'Wijn']);
  });

  describe('vasthouden', () => {
    const touch = (app: TestApp, type: string, x = 50, button = 'Melk afvinken') => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: 50,
      });
      Object.assign(event, { pointerType: 'touch' });
      app.button(button).dispatchEvent(event);
      return event;
    };
    const wait = async (app: TestApp) => {
      await new Promise((resolve) => setTimeout(resolve, 550));
      await app.settle();
    };

    // Safari on an iPhone never sends "contextmenu".
    it('opent de details, en loslaten vinkt dan niet af', async () => {
      const app = await openList(list([item('a', 'Melk')]));
      touch(app, 'pointerdown');
      await wait(app);
      expect(app.page.querySelector('dialog')).not.toBeNull();
      touch(app, 'pointerup');
      expect(touch(app, 'touchend').defaultPrevented).toBe(true);
    });

    it('werkt ook op de hoeveelheid', async () => {
      const app = await openList(list([item('a', 'Melk', { amount: 12 })]));
      const amount = 'Hoeveelheid van Melk: ×12';
      touch(app, 'pointerdown', 50, amount);
      await wait(app);
      expect(app.page.querySelector('dialog')).not.toBeNull();
      touch(app, 'pointerup', 50, amount);
      expect(touch(app, 'touchend', 50, amount).defaultPrevented).toBe(true);
      expect(open(app)).toEqual(['Melk']);
    });

    it('doet niets bij een tik of bij scrollen', async () => {
      const app = await openList(list([item('a', 'Melk')]));
      touch(app, 'pointerdown');
      touch(app, 'pointerup');
      expect(touch(app, 'touchend').defaultPrevented).toBe(false);
      await wait(app);
      expect(app.page.querySelector('dialog')).toBeNull();
      touch(app, 'pointerdown');
      touch(app, 'pointermove', 80);
      await wait(app);
      expect(app.page.querySelector('dialog')).toBeNull();
    });
  });

  it('sluit een paneel alleen als je ernaast begint', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    const dialog = app.page.querySelector('dialog')!;
    let closed = 0;
    dialog.close = () => closed++;
    const press = (target: Element) =>
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    // Selecting text and letting go outside the panel.
    press(app.input('itemName'));
    dialog.click();
    expect(closed).toBe(0);
    press(dialog);
    dialog.click();
    expect(closed).toBe(1);
  });

  it('vinkt af met één tik en kan dat ongedaan maken', async () => {
    const app = await openList(list([item('a', 'Melk'), item('b', 'Brood')]));
    await app.click('Melk afvinken');
    expect(open(app)).toEqual(['Brood']);
    expect(app.text).toContain('Melk gekocht');
    const sent = await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('a', 'Melk', { status: 'GEKOCHT', boughtAt: new Date().toISOString() }),
    });
    expect(sent).toMatchObject({ type: 'AFVINKEN', itemId: 'a', roundId: 'r-a' });
    await app.click('Ongedaan maken');
    expect(open(app)).toEqual(['Brood', 'Melk']);
    expect(
      await app.answer('POST', OPERATIONS, { revision: 3, item: item('a', 'Melk') }),
    ).toMatchObject({
      type: 'TERUGZETTEN',
      roundId: 'r-a',
    });
  });

  it('stuurt wijzigingen op volgorde', async () => {
    const app = await openList(list([]));
    await app.submit({ name: 'Melk' });
    await app.click('Melk afvinken');
    const added = (await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('x', 'Melk'),
    })) as { roundId: string };
    // The server already had this product under another ID.
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 3,
        item: item('x', 'Melk', { status: 'GEKOCHT' }),
      }),
    ).toMatchObject({
      type: 'AFVINKEN',
      itemId: 'x',
      roundId: 'r-x',
    });
    expect(added.roundId).not.toBe('r-x');
    expect(open(app)).toEqual([]);
  });

  it('haalt gemiste wijzigingen op nadat alles is verstuurd', async () => {
    const app = await openList(list([item('a', 'Melk'), item('b', 'Brood')]));
    await app.click('Melk afvinken');
    await app.click('Brood afvinken');
    await app.answer('POST', OPERATIONS, {
      revision: 5,
      item: item('a', 'Melk', { status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' }),
    });
    await app.answer('POST', OPERATIONS, {
      revision: 6,
      item: item('b', 'Brood', { status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' }),
    });
    await app.answer('GET', '/api/lists/7', list([item('c', 'Kaas')], { revision: 6 }));
    expect(open(app)).toEqual(['Kaas']);
  });

  it('laat ongedaan maken niet op een andere lijst werken', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    await app.click('Verwijderen');
    await app.answer('POST', OPERATIONS, { revision: 2, item: item('a', 'Melk') });
    void app.harness.navigateByUrl('/lijsten/8');
    await app.settle();
    await app.answer('GET', '/api/lists/8', list([], { id: '8' }));
    expect(app.findButton('Ongedaan maken')).toBeUndefined();
  });

  it('houdt details open als de server het product al onder een ander nummer kende', async () => {
    const app = await openList(list([]));
    await app.submit({ name: 'Melk' });
    await app.click('Details van Melk');
    const quantity = app.input('quantity');
    quantity.value = '2 pakken';
    await app.answer('POST', OPERATIONS, { revision: 2, item: item('oud', 'Melk') });
    expect(app.input('quantity')).toBe(quantity);
    quantity.dispatchEvent(new Event('change'));
    await app.settle();
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 3,
        item: item('oud', 'Melk', { quantity: '2 pakken' }),
      }),
    ).toMatchObject({
      type: 'WIJZIGEN',
      itemId: 'oud',
      quantity: '2 pakken',
    });
  });

  it('verstuurt een wachtende wijziging niet onder de naam van iemand anders', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Melk afvinken');
    await app.answer('POST', OPERATIONS, null, 0);
    void app.harness.navigateByUrl('/lijsten');
    await app.settle();
    const session = TestBed.inject(SessionService);
    session.forget();
    void session.load();
    await app.answer('GET', '/api/session', { user: ANNA });
    await app.answer('GET', '/api/status', {});
    app.http.expectNone(OPERATIONS);
  });

  it('toont na een mislukte wijziging hoe de lijst echt gedeeld is', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    const sharing = {
      sharedWithHousehold: true,
      household: ['Tom'],
      members: [{ id: 'u3', displayName: 'Gast', role: 'BEWERKEN' }],
      invitations: [],
    };
    await app.answer('GET', '/api/lists/7/members', sharing);
    app.input('shared').click();
    await app.settle();
    await app.answer('PATCH', '/api/lists/7', null, 500);
    expect(app.input('shared').checked).toBe(true);
    const name = app.input('listName');
    name.value = 'Anders';
    name.dispatchEvent(new Event('change'));
    await app.settle();
    await app.answer('PATCH', '/api/lists/7', null, 500);
    expect(name.value).toBe('Week');
    const role = app.page.querySelector('select')!;
    role.value = 'BEKIJKEN';
    role.dispatchEvent(new Event('change'));
    await app.settle();
    await app.answer('PATCH', '/api/lists/7/members/u3', null, 500);
    expect(role.value).toBe('BEWERKEN');
  });

  it('zet een geweigerde wijziging terug met uitleg', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Melk afvinken');
    await app.answer('POST', OPERATIONS, { code: 'NOT_ALLOWED' }, 403);
    expect(open(app)).toEqual(['Melk']);
    expect(app.text).toContain('Je mag deze lijst alleen bekijken.');
  });

  it('stuurt na een weggevallen verbinding precies dezelfde wijziging opnieuw', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Melk afvinken');
    const first = await app.answer('POST', OPERATIONS, null, 0);
    expect(open(app)).toEqual([]);
    expect(app.page.querySelector('[data-testid="open"]')).not.toBeNull();
    expect(TestBed.inject(ChangeQueue).unsent()).toBe(1);
    await app.answer('GET', '/api/status', { installedAt: '2027-01-01T00:00:00Z' });
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 2,
        item: item('a', 'Melk', { status: 'GEKOCHT' }),
      }),
    ).toEqual(first);
    expect(TestBed.inject(ChangeQueue).unsent()).toBe(0);
  });

  it('laat een kijker niets wijzigen', async () => {
    const app = await openList(list([item('a', 'Melk')], { role: 'BEKIJKEN' }), GUEST);
    expect(app.text).toContain('Alleen bekijken');
    expect(open(app)).toEqual(['Melk']);
    expect(app.input('name')).toBeNull();
    expect(app.findButton('Melk afvinken')).toBeUndefined();
    expect(app.findButton('Details van Melk')).toBeUndefined();
  });

  it('legt uit dat de toegang is ingetrokken', async () => {
    const app = await TestApp.open('/lijsten/7', GUEST);
    await app.answer('GET', '/api/lists/7', { code: 'NOT_FOUND' }, 404);
    expect(url()).toBe('/lijsten');
    expect(app.text).toContain('Je hebt geen toegang meer tot deze lijst.');
  });

  it('zet een pas gekocht product terug, en een ouder product opnieuw op de lijst', async () => {
    const bought = (id: string, name: string, minutes: number) =>
      item(id, name, {
        status: 'GEKOCHT',
        boughtAt: new Date(Date.now() - minutes * 60_000).toISOString(),
      });
    const app = await openList(list([bought('a', 'Melk', 2), bought('b', 'Brood', 60)]));
    expect(app.page.querySelector('details')?.open).toBe(false);
    await app.click('Melk weer op de lijst');
    expect(
      await app.answer('POST', OPERATIONS, { revision: 2, item: item('a', 'Melk') }),
    ).toMatchObject({ type: 'TERUGZETTEN' });
    await app.click('Brood weer op de lijst');
    expect(
      await app.answer('POST', OPERATIONS, { revision: 3, item: item('b', 'Brood') }),
    ).toMatchObject({
      type: 'TOEVOEGEN',
      name: 'Brood',
    });
    expect(open(app).sort()).toEqual(['Brood', 'Melk']);
  });

  it('bewaart details direct en kan verwijderen ongedaan maken', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    const quantity = app.input('quantity');
    quantity.value = '2 pakken';
    quantity.dispatchEvent(new Event('change'));
    await app.settle();
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 2,
        item: item('a', 'Melk', { quantity: '2 pakken' }),
      }),
    ).toMatchObject({
      type: 'WIJZIGEN',
      quantity: '2 pakken',
    });
    await app.click('Verwijderen');
    await app.answer('POST', OPERATIONS, { revision: 3, item: item('a', 'Melk'), deleted: true });
    expect(open(app)).toEqual([]);
    await app.click('Ongedaan maken');
    expect(open(app)).toEqual(['Melk']);
    expect(app.page.querySelector('dialog')).toBeNull();
    expect(
      await app.answer('POST', OPERATIONS, { revision: 4, item: item('a', 'Melk') }),
    ).toMatchObject({ type: 'HERSTELLEN' });
    expect(open(app)).toEqual(['Melk']);
  });

  it('toont met welke huisgenoten de lijst gedeeld is', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    const sharing = {
      sharedWithHousehold: true,
      household: ['Oma', 'Tom'],
      members: [],
      invitations: [],
    };
    const names = () =>
      [...app.page.querySelectorAll('[aria-label="Huisgenoten"] li')].map((row) => row.textContent);
    await app.answer('GET', '/api/lists/7/members', sharing);
    expect(names()).toEqual(['Oma', 'Tom']);
    app.input('shared').click();
    await app.settle();
    await app.answer('PATCH', '/api/lists/7', null, 204);
    await app.answer('GET', '/api/lists/7/members', {
      ...sharing,
      sharedWithHousehold: false,
      household: [],
    });
    expect(names()).toEqual([]);
    expect(app.text).not.toContain('Er zit nog niemand anders');
  });

  it('deelt een lijst met iemand buiten het gezin', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    await app.answer('GET', '/api/lists/7/members', {
      sharedWithHousehold: true,
      household: ['Tom'],
      members: [{ id: 'u3', displayName: 'Gast', role: 'BEKIJKEN' }],
      invitations: [],
    });
    await app.click('Link om te bekijken');
    expect(
      await app.answer('POST', '/api/lists/7/invitations', {
        path: '/welkom/xyz',
        expiresAt: '2027-01-08T12:00:00Z',
      }),
    ).toEqual({
      role: 'BEKIJKEN',
    });
    await app.answer('GET', '/api/lists/7/members', {
      sharedWithHousehold: true,
      household: ['Tom'],
      members: [],
      invitations: [],
    });
    expect(app.page.querySelector('app-share-link')).not.toBeNull();
  });

  it('verwijdert een lijst en gaat terug naar het overzicht', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    await app.click('Lijst verwijderen');
    await app.click('Ja, verwijderen');
    await app.answer('DELETE', '/api/lists/7', null, 204);
    expect(url()).toBe('/lijsten');
    expect(app.text).toContain('De lijst is verwijderd.');
  });

  it('toont een gezinslid geen instellingen', async () => {
    const app = await openList(list([], { role: 'BEWERKEN' }), ANNA);
    expect(app.findButton('Lijst delen en instellen')).toBeUndefined();
  });
});

describe('Zonder verbinding', () => {
  const melk = item('a', 'Melk');
  const brood = item('b', 'Brood');

  it('opent en wijzigt een bewaarde lijst, en telt goed in het overzicht', async () => {
    await openList(list([melk, brood]));
    let app = await reopenOffline();
    expect(open(app)).toEqual(['Brood', 'Melk']);
    await app.click('Melk afvinken');
    expect(open(app)).toEqual(['Brood']);
    app = await reopenOffline('/lijsten');
    expect(app.text).toContain('Week');
    expect(app.text).toContain('1 open');
    app = await reopenOffline();
    expect(open(app)).toEqual(['Brood']);
    await reconnect(app);
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 2,
        item: { ...melk, status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' },
        deleted: false,
      }),
    ).toMatchObject({ type: 'AFVINKEN', itemId: 'a' });
    expect(open(app)).toEqual(['Brood']);
  });

  it('bewaart ook lijsten die je nog nooit hebt geopend', async () => {
    let app = await TestApp.open('/lijsten', JAIME);
    await app.answer('GET', '/api/lists', [summary(list([melk]))]);
    await app.answer('GET', '/api/lists/7', list([melk]));
    app = await reopenOffline();
    expect(open(app)).toEqual(['Melk']);
  });

  it('legt uit dat een lijst nog niet op je telefoon staat', async () => {
    let app = await TestApp.open('/lijsten', JAIME);
    await app.answer('GET', '/api/lists', []);
    app = await reopenOffline();
    await app.answer('GET', '/api/lists/7', null, 0);
    expect(app.text).toContain(
      'Deze lijst staat nog niet op je telefoon. Open hem als er weer verbinding is.',
    );
  });

  it('toont zonder verbinding meteen beide hoeveelheden', async () => {
    const app = await openList(list([item('a', 'Melk', { quantity: '1 pak' })]));
    await app.submit({ name: '2 flessen melk' });
    await app.answer('POST', OPERATIONS, null, 0);
    const row = () =>
      app.page.querySelector('[data-testid="open"] li .amount')?.textContent?.trim();
    expect(row()).toBe('1 pak + 2 flessen');
    await app.submit({ name: '2 flessen melk' });
    expect(row()).toBe('1 pak + 2 flessen');
  });

  it('markeert alleen producten met een wijziging die wacht', async () => {
    const app = await openList(list([melk, brood]));
    await app.click('Details van Melk');
    const quantity = app.input('quantity');
    quantity.value = '2 pakken';
    quantity.dispatchEvent(new Event('change'));
    await app.settle();
    expect(app.text).not.toContain('nog niet verstuurd');
    await app.answer('POST', OPERATIONS, null, 0);
    const marked = [...app.page.querySelectorAll('[data-testid="open"] li')].map((row) =>
      row.textContent?.includes('nog niet verstuurd'),
    );
    expect(marked).toEqual([false, true]);
  });

  it('laat een intussen verwijderd product niet terugkomen', async () => {
    await openList(list([]));
    let app = await reopenOffline();
    await app.submit({ name: 'Melk' });
    app = await reopenOffline();
    await reconnect(app);
    // The server had already applied this change before someone else deleted the product.
    await app.answer('POST', OPERATIONS, { revision: 2, item: melk, deleted: true });
    expect(open(app)).toEqual([]);
  });
});

describe('Bijwerken', () => {
  it('haalt alleen lijsten op die veranderd zijn', async () => {
    const app = await openList(list([]));
    const other = list([], { id: '8', name: 'Ander' });
    void TestBed.inject(ListStore).sync();
    await app.settle();
    await app.answer('GET', '/api/lists', [summary(list([])), summary(other)]);
    app.http.expectNone('/api/lists/7');
    await app.answer('GET', '/api/lists/8', other);
    void TestBed.inject(ListStore).sync();
    await app.settle();
    await app.answer('GET', '/api/lists', [summary(list([], { name: 'Weekend' })), summary(other)]);
    app.http.expectNone('/api/lists/8');
    await app.answer('GET', '/api/lists/7', list([], { name: 'Weekend' }));
    expect(app.text).toContain('Weekend');
  });

  it('negeert een antwoord van voor je laatste wijziging', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    void TestBed.inject(ListStore).refresh('7');
    await app.settle();
    await app.click('Melk afvinken');
    await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('a', 'Melk', { status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' }),
      deleted: false,
    });
    await app.answer('GET', '/api/lists/7', list([item('a', 'Melk')]));
    expect(open(app)).toEqual([]);
    await app.answer('GET', '/api/lists/7', list([], { revision: 2 }));
    app.http.expectNone('/api/lists/7');
  });

  it('laat een laat antwoord geen nieuwere lijst overschrijven', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Details van Melk');
    const quantity = app.input('quantity');
    quantity.value = '2 pakken';
    quantity.dispatchEvent(new Event('change'));
    await app.settle();
    void TestBed.inject(ListStore).refresh('7');
    await app.settle();
    const bought = {
      quantity: '2 pakken',
      status: 'GEKOCHT',
      boughtAt: '2027-01-01T11:00:00Z',
    } as const;
    await app.answer('GET', '/api/lists/7', list([item('a', 'Melk', bought)], { revision: 3 }));
    await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('a', 'Melk', { quantity: '2 pakken' }),
      deleted: false,
    });
    expect(open(app)).toEqual([]);
  });

  it('raakt niets kwijt als de telefoon traag leest', async () => {
    let read!: (stored: Stored) => void;
    const reading = new Promise<Stored>((resolve) => (read = resolve));
    const slow = vi.spyOn(LocalDb.prototype, 'open').mockReturnValue(reading);
    const app = await TestApp.open('/lijsten/7', JAIME);
    const store = TestBed.inject(ListStore);
    // The live connection does not know that the phone is still reading.
    void store.sync();
    store.changed('7', 1);
    await app.settle();
    app.http.expectNone('/api/lists');
    app.http.expectNone('/api/lists/7');
    read({ lists: [], queue: [], outgoing: [] });
    slow.mockRestore();
    await app.settle();
    await app.answer('GET', '/api/lists/7', list([item('a', 'Melk')]));
    expect(open(app)).toEqual(['Melk']);
  });

  it('wacht even als de server wijzigingen steeds tegenhoudt', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Melk afvinken');
    await app.answer('POST', OPERATIONS, null, 403);
    await app.answer('GET', '/api/session', { user: { ...JAIME } });
    app.http.expectNone(OPERATIONS);
  });

  it('volgt een server die is teruggezet naar een oudere back-up', async () => {
    const app = await openList(list([item('a', 'Melk')], { revision: 9 }));
    void TestBed.inject(ListStore).refresh('7');
    await app.settle();
    await app.answer('GET', '/api/lists/7', list([item('b', 'Brood')], { revision: 4 }));
    expect(open(app)).toEqual(['Brood']);
    app.http.expectNone('/api/lists/7');
  });

  it('werkt een lijst bij als een ander die heeft veranderd', async () => {
    const app = await openList(list([]));
    const store = TestBed.inject(ListStore);
    store.changed('7', 1);
    await app.settle();
    app.http.expectNone('/api/lists/7');
    for (let revision = 2; revision <= 6; revision++) store.changed('7', revision);
    await app.settle();
    await app.answer('GET', '/api/lists/7', list([item('a', 'Melk')], { revision: 3 }));
    await app.answer('GET', '/api/lists/7', list([item('b', 'Brood')], { revision: 6 }));
    expect(open(app)).toEqual(['Brood']);
    app.http.expectNone('/api/lists/7');
  });

  it('haalt niets extra op voor je eigen wijziging', async () => {
    const app = await openList(list([item('a', 'Melk')]));
    await app.click('Melk afvinken');
    TestBed.inject(ListStore).changed('7', 2);
    await app.settle();
    app.http.expectNone('/api/lists/7');
    await app.answer('POST', OPERATIONS, {
      revision: 2,
      item: item('a', 'Melk', { status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' }),
      deleted: false,
    });
    app.http.expectNone('/api/lists/7');
  });
});

describe('Conflicten', () => {
  const items = [item('a', 'Melk'), item('b', 'Brood'), item('c', 'Kaas')];
  const names = ['Melk', 'Brood', 'Kaas'];
  const toast = (app: TestApp) => app.page.querySelector('.toast')?.textContent?.trim();

  /** Changes made without a connection, which the server refuses one by one. */
  async function checkedOffline(count: number): Promise<TestApp> {
    await openList(list(items));
    let app = await reopenOffline();
    for (const name of names.slice(0, count)) await app.click(`${name} afvinken`);
    app = await reopenOffline();
    await reconnect(app);
    return app;
  }

  it('meldt niets als je iets verwijdert dat al weg is', async () => {
    await openList(list(items));
    let app = await reopenOffline();
    await app.click('Details van Melk');
    await app.click('Verwijderen');
    app = await reopenOffline();
    await reconnect(app);
    await app.answer('POST', OPERATIONS, { code: 'ITEM_DELETED' }, 410);
    expect(toast(app)).toBeUndefined();
    expect(open(app)).toEqual(['Brood', 'Kaas']);
  });

  it('legt uit dat een ander het product heeft verwijderd', async () => {
    const app = await checkedOffline(1);
    await app.answer('POST', OPERATIONS, { code: 'ITEM_DELETED' }, 410);
    expect(toast(app)).toBe('Iemand anders heeft dit product verwijderd.');
    expect(open(app)).toEqual(['Brood', 'Kaas']);
    await app.answer('GET', '/api/lists/7', list(items.slice(1), { revision: 2 }));
    expect(open(app)).toEqual(['Brood', 'Kaas']);
  });

  it('vat meerdere weigeringen samen', async () => {
    const app = await checkedOffline(3);
    for (let i = 0; i < 3; i++) {
      await app.answer('POST', OPERATIONS, { code: 'ITEM_DELETED' }, 410);
    }
    expect(toast(app)).toBe(
      '3 wijzigingen konden niet worden doorgevoerd. De lijst is bijgewerkt.',
    );
  });

  it('laat na ingetrokken toegang alleen de wijzigingen van die lijst vallen', async () => {
    const other = list([item('d', 'Tent')], { id: '8', name: 'Vakantie' });
    let app = await openList(list(items));
    void TestBed.inject(ListStore).refresh('8');
    await app.settle();
    await app.answer('GET', '/api/lists/8', other);
    app = await reopenOffline();
    await app.click('Melk afvinken');
    await app.click('Brood afvinken');
    void app.harness.navigateByUrl('/lijsten/8');
    await app.settle();
    await app.click('Tent afvinken');
    app = await reopenOffline();
    await reconnect(app);
    await app.answer('POST', OPERATIONS, { code: 'NOT_FOUND' }, 404);
    await app.answer('GET', '/api/lists/7', { code: 'NOT_FOUND' }, 404);
    app.http.expectNone(OPERATIONS);
    await app.answer('POST', '/api/lists/8/operations', {
      revision: 2,
      item: item('d', 'Tent', { status: 'GEKOCHT', boughtAt: '2027-01-01T11:00:00Z' }),
      deleted: false,
    });
    expect(url()).toBe('/lijsten');
    expect(toast(app)).toBe('Je hebt geen toegang meer tot deze lijst.');
    expect(TestBed.inject(ChangeQueue).pending()).toEqual([]);
  });

  it('laat alles vallen als je nog alleen mag bekijken', async () => {
    const app = await checkedOffline(2);
    await app.answer('POST', OPERATIONS, { code: 'NOT_ALLOWED' }, 403);
    app.http.expectNone(OPERATIONS);
    expect(toast(app)).toBe('Je mag deze lijst alleen bekijken.');
    await app.answer('GET', '/api/lists/7', list(items, { role: 'BEKIJKEN' }));
    expect(open(app)).toEqual(['Brood', 'Melk', 'Kaas']);
    expect(app.text).toContain('Alleen bekijken');
  });
});
