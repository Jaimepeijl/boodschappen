import { TestBed } from '@angular/core/testing';
import { SessionService } from '../account/session.service';
import { aList, ANNA, anItem, aTrip, GUEST, JAIME, TestApp } from '../testing';
import { Trip, TripStore } from './trip.store';

const store = () => TestBed.inject(TripStore);
const QUESTION = 'Samen boodschappen gedaan?';
const pressed = (app: TestApp, name: string) => app.button(name).getAttribute('aria-pressed');
const anna = { id: 'u2', name: 'Anna' };
const tom = { id: 'u4', name: 'Tom' };

/** What the app does after a signal of the server. */
async function current(app: TestApp, trip: Trip | null): Promise<void> {
  void store().refresh();
  await app.settle();
  await app.answer('GET', '/api/trips/current', { trip });
}

async function openList(trip: Trip | null, change = {}): Promise<TestApp> {
  const app = await TestApp.openLists([
    aList('7', [anItem('a', 'Melk'), anItem('b', 'Wijn', { section: 'OOIT' })], change),
  ]);
  await current(app, trip);
  return app;
}

describe('Samen-balk', () => {
  it('staat onder de producten en boven Ooit', async () => {
    const app = await openList(aTrip('t1'));
    const bar = app.page.querySelector('.together')!;
    expect(bar.textContent).toContain(QUESTION);
    const after = Node.DOCUMENT_POSITION_FOLLOWING;
    const items = app.page.querySelector('[data-testid="open"]')!;
    expect(items.compareDocumentPosition(bar) & after).toBeTruthy();
    expect(bar.compareDocumentPosition(app.page.querySelector('.someday')!) & after).toBeTruthy();
  });

  it('bewaart met één tik wie er mee was, en laat je er nog iemand bij kiezen', async () => {
    const app = await openList(aTrip('t1'));
    await app.click('Anna');
    expect(pressed(app, 'Anna')).toBe('true');
    const url = '/api/trips/t1/companions';
    expect(await app.answer('PUT', url)).toEqual({ userIds: ['u2'] });
    await app.answer('GET', '/api/trips/current', {
      trip: aTrip('t1', { answered: true, companions: [anna] }),
    });
    await app.click('Tom');
    expect(await app.answer('PUT', url)).toEqual({ userIds: ['u2', 'u4'] });
    await app.answer('GET', '/api/trips/current', {
      trip: aTrip('t1', { answered: true, companions: [anna, tom] }),
    });
    await app.click('Anna');
    expect(pressed(app, 'Anna')).toBe('false');
    expect(await app.answer('PUT', url)).toEqual({ userIds: ['u4'] });
  });

  it('stuurt bij snelle tikken als laatste wat er op het scherm staat', async () => {
    const app = await openList(aTrip('t1'));
    await app.click('Anna');
    await app.click('Tom');
    expect(await app.answer('PUT', '/api/trips/t1/companions')).toEqual({ userIds: ['u2'] });
    expect(await app.answer('PUT', '/api/trips/t1/companions')).toEqual({ userIds: ['u2', 'u4'] });
    expect(pressed(app, 'Tom')).toBe('true');
  });

  it('verdwijnt na Alleen', async () => {
    const app = await openList(aTrip('t1'));
    await app.click('Alleen');
    expect(await app.answer('PUT', '/api/trips/t1/companions')).toEqual({ userIds: [] });
    expect(app.text).not.toContain(QUESTION);
  });

  it('toont wie er zeker bij was, en biedt dan geen Alleen', async () => {
    const buyers = [{ id: 'u1', name: 'Jaime' }, anna];
    const app = await openList(aTrip('t1', { buyers, candidates: [tom] }));
    expect(app.findButton('Alleen')).toBeUndefined();
    expect(app.findButton('Anna')).toBeUndefined();
    expect(app.page.querySelector('.together')!.textContent).toContain('Anna');
    expect(app.page.querySelector('.together')!.textContent).not.toContain('Jaime');
    expect(app.button('Tom')).toBeDefined();
  });

  it('vraagt niets als het niet meer hoeft', async () => {
    const app = await openList(null);
    expect(app.text).not.toContain(QUESTION);
    await current(app, aTrip('t1', { answered: true }));
    expect(app.text).not.toContain(QUESTION);
    await current(app, aTrip('t1', { candidates: [] }));
    expect(app.text).not.toContain(QUESTION);
    const old = new Date(Date.now() - 25 * 3_600_000).toISOString();
    await current(app, aTrip('t1', { startedAt: old, endedAt: old }));
    expect(app.text).not.toContain(QUESTION);
    await current(app, aTrip('t1'));
    expect(app.text).toContain(QUESTION);
    // The check-offs were undone.
    await current(app, null);
    expect(app.text).not.toContain(QUESTION);
  });

  it('is er niet op een andere lijst of als gast', async () => {
    expect((await openList(aTrip('t1'), { type: 'ALGEMEEN' })).text).not.toContain(QUESTION);
    TestBed.resetTestingModule();
    expect((await openList(aTrip('t1'), { ownHousehold: false })).text).not.toContain(QUESTION);
  });

  it('blijft weg na sluiten, ook na opnieuw openen, tot de volgende tocht', async () => {
    let app = await openList(aTrip('t1'));
    await app.click('Niet meer vragen');
    expect(app.text).not.toContain(QUESTION);
    app = await TestApp.open('/lijsten/7', JAIME, { keep: true });
    await current(app, aTrip('t1'));
    expect(app.text).not.toContain(QUESTION);
    await current(app, aTrip('t2'));
    expect(app.text).toContain(QUESTION);
    void TestBed.inject(SessionService).logout();
    await app.answer('POST', '/api/logout');
    expect(localStorage.length).toBe(0);
    expect(store().question()).toBeNull();
  });

  it('zet een keuze terug als bewaren niet lukt', async () => {
    const app = await openList(aTrip('t1'));
    await app.click('Anna');
    await app.answer('PUT', '/api/trips/t1/companions', null, 0);
    expect(pressed(app, 'Anna')).toBe('false');
    expect(app.text).toContain('Geen verbinding.');
    await app.click('Alleen');
    await app.answer('PUT', '/api/trips/t1/companions', { code: 'TRIP_GONE' }, 404);
    expect(app.text).toContain('Deze tocht is net veranderd. Kies nog eens.');
    await app.answer('GET', '/api/trips/current', { trip: aTrip('t2') });
    expect(app.text).toContain(QUESTION);
  });

  it('laat een antwoord van voor je keuze niet meer zien', async () => {
    const app = await openList(aTrip('t1'));
    void store().refresh();
    await app.settle();
    const [late] = app.http.match('/api/trips/current');
    await app.click('Anna');
    await app.answer('PUT', '/api/trips/t1/companions');
    late.flush({ trip: aTrip('t1') });
    await app.settle();
    expect(pressed(app, 'Anna')).toBe('true');
  });
});

describe('Boodschappentochten', () => {
  async function openPage(trips: Trip[], user = JAIME): Promise<TestApp> {
    const app = await TestApp.open('/tochten', user);
    await app.answer('GET', '/api/trips', trips);
    return app;
  }
  const at = (time: string) => new Date(`2027-01-02T${time}:00`).toISOString();

  it('is te vinden vanuit het huishouden, maar niet voor een gast', async () => {
    let app = await TestApp.open('/huishouden', ANNA);
    await app.answer('GET', '/api/household', { name: 'Familie', members: [] });
    expect(app.page.querySelector('a[href="/tochten"]')).not.toBeNull();
    TestBed.resetTestingModule();
    app = await TestApp.open('/tochten', GUEST);
    expect(app.text).toContain('Hiervoor moet je in een huishouden zitten.');
    app.http.expectNone('/api/trips');
  });

  it('toont wanneer, waar en met wie', async () => {
    const app = await openPage([
      aTrip('t1', {
        startedAt: at('10:00'),
        endedAt: at('10:45'),
        products: 12,
        stores: ['Dorpsstraat', 'Zuid'],
        companions: [anna],
      }),
      aTrip('t2', { answered: true, unknownStore: true }),
      aTrip('t3', { stores: [], unknownStore: true }),
    ]);
    const rows = [...app.page.querySelectorAll('.rows > li')].map((row) =>
      row.textContent!.replace(/\s+/g, ' '),
    );
    expect(rows[0]).toContain('zaterdag 2 januari, 10:00–10:45');
    expect(rows[0]).toContain('Dorpsstraat en Zuid · 12 producten');
    expect(rows[0]).toContain('Samen: Jaime en Anna');
    expect(rows[1]).toContain('Dorpsstraat en onbekende supermarkt · 4 producten');
    expect(rows[1]).toContain('Alleen: Jaime');
    expect(rows[2]).toContain('Onbekende supermarkt · 4 producten');
    expect(rows[2]).toContain('Jaime · onbekend of er iemand mee was');
  });

  it('verbetert wie er mee was', async () => {
    const trip = aTrip('t1', { startedAt: at('10:00'), endedAt: at('10:45') });
    const app = await openPage([trip]);
    await app.click('Tocht van 2 januari wijzigen');
    await app.click('Tom');
    expect(await app.answer('PUT', '/api/trips/t1/companions')).toEqual({ userIds: ['u4'] });
    expect(app.text).toContain('Samen: Jaime en Tom');
    await app.answer('GET', '/api/trips', [{ ...trip, answered: true, companions: [tom] }]);
    await app.click('Alleen');
    await app.answer('PUT', '/api/trips/t1/companions');
    expect(app.text).toContain('Alleen: Jaime');
  });

  it('verwijdert na een vraag', async () => {
    const app = await openPage([aTrip('t1', { startedAt: at('10:00') })]);
    await app.click('Tocht van 2 januari wijzigen');
    await app.click('Tocht verwijderen');
    expect(app.text).toContain('Je aankopen blijven bewaard.');
    app.http.expectNone('/api/trips/t1');
    await app.click('Ja, verwijderen');
    await app.answer('DELETE', '/api/trips/t1');
    expect(app.text).toContain('Nog geen tochten.');
  });

  it('volgt wat een gezinslid verandert', async () => {
    const app = await openPage([]);
    expect(app.text).toContain('minstens 4 boodschappen');
    void store().refresh();
    await app.settle();
    await app.answer('GET', '/api/trips', [aTrip('t1')]);
    expect(app.text).toContain('Dorpsstraat');
  });

  it('blijft niet leeg als er steeds iets verandert voordat er antwoord is', async () => {
    const app = await TestApp.open('/tochten', JAIME);
    for (let signal = 0; signal < 3; signal++) void store().refresh();
    await app.settle();
    await app.answer('GET', '/api/trips', [aTrip('t1')]);
    expect(app.text).toContain('4 producten');
    // One more time, for everything that changed during the first request.
    await app.answer('GET', '/api/trips', [aTrip('t1', { products: 5 })]);
    expect(app.text).toContain('5 producten');
    app.http.expectNone('/api/trips');
  });

  it('legt uit dat er geen verbinding is', async () => {
    const app = await TestApp.open('/tochten', JAIME);
    await app.answer('GET', '/api/trips', null, 0);
    expect(app.text).toContain('Geen verbinding.');
    expect(app.text).not.toContain('Nog geen tochten.');
    await app.click('Opnieuw proberen');
    await app.answer('GET', '/api/trips', [aTrip('t1')]);
    expect(app.text).toContain('Dorpsstraat');
  });
});
