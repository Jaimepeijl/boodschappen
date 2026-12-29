import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { ANNA, GUEST, JAIME, TestApp } from '../testing';
import { Item, ShoppingList } from './list.models';

const url = () => TestBed.inject(Router).url;
const OPERATIONS = '/api/lists/7/operations';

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
    ...change,
  };
}

function list(items: Item[], change: Partial<ShoppingList> = {}): ShoppingList {
  return {
    id: '7',
    name: 'Week',
    type: 'BOODSCHAPPEN',
    role: 'EIGENAAR',
    revision: 1,
    items,
    ...change,
  };
}

async function openList(content: ShoppingList, user = JAIME): Promise<TestApp> {
  const app = await TestApp.open('/lijsten/7', user);
  await app.answer('GET', '/api/lists/7', content);
  return app;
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

  it('laat een gast geen lijst maken', async () => {
    const app = await TestApp.open('/lijsten', GUEST);
    await app.answer('GET', '/api/lists', [
      { id: '7', name: 'Feest', type: 'ALGEMEEN', role: 'BEKIJKEN', openCount: 2 },
    ]);
    expect(app.text).toContain('Feest');
    expect(app.input('name')).toBeNull();
  });

  it('opent de laatst gebruikte lijst bij het starten', async () => {
    const app = await openList(list([]));
    await app.harness.navigateByUrl('/');
    expect(url()).toBe('/lijsten/7');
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
    expect(open(app)).toEqual(['Melk', 'Brood']);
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
    quantity.value = '2';
    await app.answer('POST', OPERATIONS, { revision: 2, item: item('oud', 'Melk') });
    expect(app.input('quantity')).toBe(quantity);
    quantity.dispatchEvent(new Event('change'));
    await app.settle();
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 3,
        item: item('oud', 'Melk', { quantity: '2' }),
      }),
    ).toMatchObject({
      type: 'WIJZIGEN',
      itemId: 'oud',
      quantity: '2',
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
    await app.answer('GET', '/api/status', { installedAt: '2027-01-01T00:00:00Z' });
    app.http.expectNone(OPERATIONS);
  });

  it('toont na een mislukte wijziging hoe de lijst echt gedeeld is', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    const sharing = {
      sharedWithHousehold: true,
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
    expect(app.text).toContain(
      '1 wijziging wordt verstuurd zodra er weer verbinding is. Laat de app open.',
    );
    await app.answer('GET', '/api/status', { installedAt: '2027-01-01T00:00:00Z' });
    expect(
      await app.answer('POST', OPERATIONS, {
        revision: 2,
        item: item('a', 'Melk', { status: 'GEKOCHT' }),
      }),
    ).toEqual(first);
    expect(app.text).not.toContain('wijziging wordt verstuurd');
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
    await app.answer('POST', OPERATIONS, { revision: 3, item: item('a', 'Melk') });
    expect(open(app)).toEqual([]);
    await app.click('Ongedaan maken');
    expect(open(app)).toEqual(['Melk']);
    expect(
      await app.answer('POST', OPERATIONS, { revision: 4, item: item('a', 'Melk') }),
    ).toMatchObject({ type: 'HERSTELLEN' });
    expect(open(app)).toEqual(['Melk']);
  });

  it('deelt een lijst met iemand buiten het gezin', async () => {
    const app = await openList(list([]));
    await app.click('Lijst delen en instellen');
    await app.answer('GET', '/api/lists/7/members', {
      sharedWithHousehold: true,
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
