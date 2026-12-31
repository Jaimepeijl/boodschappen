import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import Dexie from 'dexie';
import { BabyStore } from '../baby/baby.store';
import { ChangeQueue } from '../lists/change-queue';
import { anEntry, ANNA, EMMA, GUEST, JAIME, TestApp } from '../testing';
import { SessionService } from './session.service';

const url = () => TestBed.inject(Router).url;

describe('Inloggen', () => {
  const login = { username: 'jaime', password: 'geheim-genoeg' };

  it('gaat na het inloggen terug naar dezelfde lijst', async () => {
    const app = await TestApp.open('/lijsten/12', null);
    expect(url()).toBe('/inloggen?terug=%2Flijsten%2F12');
    await app.submit(login);
    expect(await app.answer('POST', '/api/login', null, 204)).toEqual(login);
    await app.answer('GET', '/api/session', { user: JAIME });
    expect(url()).toBe('/lijsten/12');
  });

  it.each([
    [401, 'WRONG_CREDENTIALS', 'Naam of wachtwoord klopt niet.'],
    [429, 'TOO_MANY_ATTEMPTS', 'Te vaak geprobeerd. Wacht een kwartier.'],
    [0, '', 'Geen verbinding. Probeer het zo nog eens.'],
    [502, '', 'Geen verbinding. Probeer het zo nog eens.'],
  ])('legt fout %i uit en bewaart wat je typte', async (status, code, message) => {
    const app = await TestApp.open('/inloggen', null);
    await app.submit(login);
    await app.answer('POST', '/api/login', { code }, status);
    expect(app.page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(message);
    expect(app.input('username').value).toBe('jaime');
    expect(app.input('password').value).toBe('geheim-genoeg');
  });

  it('gaat naar het inlogscherm als de sessie is verlopen', async () => {
    const app = await TestApp.open('/huishouden', JAIME);
    await app.answer('GET', '/api/household', null, 401);
    expect(url()).toBe('/inloggen?terug=%2Fhuishouden');
  });

  it('stuurt je zonder verbinding niet naar het inlogscherm', async () => {
    const app = await TestApp.open('/lijsten', 'offline');
    expect(url()).toBe('/lijsten');
    expect(app.text).toContain('Geen verbinding. Probeer het zo nog eens.');
  });

  it('kent je nog zonder verbinding, en vraagt het na zodra die er weer is', async () => {
    await TestApp.open('/instellingen', GUEST);
    const app = await TestApp.open('/instellingen', 'offline', { keep: true });
    const session = TestBed.inject(SessionService);
    expect(session.user()).toEqual(GUEST);
    expect(session.confirmed()).toBe(false);
    await app.answer('GET', '/api/status', {});
    await app.answer('GET', '/api/session', { user: GUEST });
    expect(session.confirmed()).toBe(true);
  });

  it('vraagt opnieuw om in te loggen als de sessie intussen is verlopen', async () => {
    await TestApp.open('/instellingen', GUEST);
    await TestApp.open('/instellingen', null, { keep: true });
    expect(url()).toBe('/inloggen?terug=%2Finstellingen');
    expect(localStorage.getItem('gebruiker')).toBeNull();
    expect(await Dexie.getDatabaseNames()).toEqual(['waterpeijl-u3']);
  });

  it('merkt dat in een ander tabblad iemand anders inlogt', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    dispatchEvent(new StorageEvent('storage', { key: 'gebruiker', newValue: '{}' }));
    await app.answer('GET', '/api/session', { user: { ...GUEST, id: 'u4', displayName: 'Tom' } });
    expect(app.text).toContain('Ingelogd als Tom');
  });
});

describe('Welkom', () => {
  it('laat iemand met een verlopen sessie een nieuw wachtwoord kiezen', async () => {
    await TestApp.open('/instellingen', GUEST);
    const app = await TestApp.open('/welkom/abc', null, { keep: true });
    await app.answer('GET', '/api/links/abc', {
      purpose: 'WACHTWOORD',
      name: 'gast',
      invitedBy: 'Jaime',
    });
    expect(url()).toBe('/welkom/abc');
    expect(app.input('password')).not.toBeNull();
  });

  it('maakt het eerste account met een huishouden', async () => {
    const app = await TestApp.open('/welkom/abc', null);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'EERSTE_ACCOUNT',
      name: null,
      invitedBy: null,
    });
    const account = {
      householdName: 'Familie',
      displayName: 'Jaime',
      username: 'jaime',
      password: 'geheim-genoeg',
    };
    await app.submit(account);
    expect(await app.answer('POST', '/api/links/abc/accept', { listId: null })).toEqual(account);
    await app.answer('GET', '/api/session', { user: JAIME });
    expect(url()).toBe('/lijsten');
  });

  it('nodigt een gezinslid uit en legt een bezette naam uit', async () => {
    const app = await TestApp.open('/welkom/abc', null);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'HUISHOUDEN',
      name: 'Familie',
      invitedBy: 'Jaime',
    });
    expect(app.text).toContain('Jaime nodigt je uit voor Familie');
    expect(app.input('householdName')).toBeNull();
    await app.submit({ displayName: 'Anna', username: 'jaime', password: 'geheim-genoeg' });
    await app.answer('POST', '/api/links/abc/accept', { code: 'USERNAME_TAKEN' }, 409);
    expect(app.text).toContain('Deze gebruikersnaam is al bezet. Kies een andere.');
  });

  it('laat een ingelogde gebruiker meedoen met één knop', async () => {
    const app = await TestApp.open('/welkom/abc', ANNA);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'LIJST',
      name: 'Feest',
      invitedBy: 'Buur',
    });
    expect(app.page.querySelector('input')).toBeNull();
    await app.click('Meedoen');
    await app.answer('POST', '/api/links/abc/accept', { listId: '7' });
    await app.answer('GET', '/api/session', { user: ANNA });
    expect(url()).toBe('/lijsten/7');
  });

  it('maakt een account voor een oppas en opent meteen de baby', async () => {
    const app = await TestApp.open('/welkom/abc', null);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'BABY',
      name: 'Emma',
      invitedBy: 'Jaime',
    });
    expect(app.text).toContain('Jaime nodigt je uit als oppas van Emma.');
    await app.submit({ displayName: 'Gast', username: 'gast', password: 'geheim-genoeg' });
    await app.answer('POST', '/api/links/abc/accept', { listId: null });
    await app.answer('GET', '/api/session', { user: GUEST });
    await app.answer('GET', '/api/baby', { baby: { ...EMMA, sitter: true }, entries: [] });
    await app.arrive();
    expect(url()).toBe('/baby');
  });

  it('opent de baby ook voor een oppas die al was ingelogd', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    await app.answer('GET', '/api/baby', { baby: null, entries: [] });
    await TestBed.inject(Router).navigateByUrl('/welkom/abc');
    await app.settle();
    await app.answer('GET', '/api/links/abc', {
      purpose: 'BABY',
      name: 'Emma',
      invitedBy: 'Jaime',
    });
    await app.click('Meedoen');
    await app.answer('POST', '/api/links/abc/accept', { listId: null });
    await app.answer('GET', '/api/session', { user: GUEST });
    await app.answer('GET', '/api/baby', { baby: { ...EMMA, sitter: true }, entries: [] });
    for (let i = 0; i < 40 && url() !== '/baby'; i++) await app.settle();
    expect(url()).toBe('/baby');
  });

  it('legt uit dat iemand al een andere baby bijhoudt', async () => {
    const app = await TestApp.open('/welkom/abc', GUEST);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'BABY',
      name: 'Emma',
      invitedBy: 'Jaime',
    });
    await app.click('Meedoen');
    await app.answer('POST', '/api/links/abc/accept', { code: 'HAS_BABY' }, 409);
    expect(app.text).toContain('Je houdt al een andere baby bij.');
  });

  it('vraagt bij een nieuw wachtwoord alleen om het wachtwoord', async () => {
    const app = await TestApp.open('/welkom/abc', null);
    await app.answer('GET', '/api/links/abc', {
      purpose: 'WACHTWOORD',
      name: 'anna',
      invitedBy: 'Jaime',
    });
    await app.submit({ password: 'heel-nieuw-woord' });
    expect(await app.answer('POST', '/api/links/abc/accept', { listId: null })).toEqual({
      password: 'heel-nieuw-woord',
    });
  });

  it.each([
    [
      'LINK_USED',
      'Deze link is al gebruikt. Heb je al een account? Log dan in. Vraag anders een nieuwe link.',
    ],
    ['LINK_EXPIRED', 'Deze link is verlopen. Vraag een nieuwe.'],
    ['LINK_REVOKED', 'Deze link is ingetrokken. Vraag een nieuwe.'],
    ['LINK_UNKNOWN', 'Deze link klopt niet. Kopieer hem opnieuw of vraag een nieuwe.'],
  ])('legt uit waarom een link niet werkt: %s', async (code, message) => {
    const app = await TestApp.open('/welkom/abc', null);
    await app.answer('GET', '/api/links/abc', { code }, 410);
    expect(app.text).toContain(message);
  });
});

describe('Huishouden', () => {
  const household = {
    name: 'Familie',
    members: [
      { id: 'u2', username: 'anna', displayName: 'Anna', role: 'LID' },
      { id: 'u1', username: 'jaime', displayName: 'Jaime', role: 'BEHEERDER' },
    ],
  };

  it('maakt een uitnodiging die je kunt delen en intrekken', async () => {
    const app = await TestApp.open('/huishouden', JAIME);
    await app.answer('GET', '/api/household', household);
    await app.answer('GET', '/api/household/invitations', []);
    await app.click('Uitnodigen');
    await app.answer('POST', '/api/household/invitations', {
      path: '/welkom/xyz',
      expiresAt: '2027-01-08T12:00:00Z',
    });
    await app.answer('GET', '/api/household/invitations', [
      { id: 'i1', role: null, expiresAt: '2027-01-08T12:00:00Z' },
    ]);
    expect(app.page.querySelector<HTMLInputElement>('app-share-link input')?.value).toBe(
      `${location.origin}/welkom/xyz`,
    );
    await app.click('Intrekken');
    await app.answer('DELETE', '/api/household/invitations/i1', null, 204);
    await app.answer('GET', '/api/household/invitations', []);
    expect(app.findButton('Intrekken')).toBeUndefined();
    expect(app.page.querySelector('app-share-link')).toBeNull();
  });

  it('toont na een mislukte wijziging weer de echte naam', async () => {
    const app = await TestApp.open('/huishouden', JAIME);
    await app.answer('GET', '/api/household', household);
    await app.answer('GET', '/api/household/invitations', []);
    const field = app.input('householdName');
    field.value = 'Peijl';
    field.dispatchEvent(new Event('change'));
    await app.answer('PATCH', '/api/household', { code: 'HOUSEHOLD_NAME_INVALID' }, 400);
    expect(app.text).toContain('Vul een naam in');
    expect(field.value).toBe('Familie');
    field.value = ' ';
    field.dispatchEvent(new Event('change'));
    app.http.expectNone('/api/household');
    expect(field.value).toBe('Familie');
  });

  it('verstuurt een nieuw wachtwoord maar één keer', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    await app.submit({ current: 'oud-wachtwoord', next: 'nieuw-wachtwoord' });
    expect(app.button('Wachtwoord opslaan').disabled).toBe(true);
    await app.answer('POST', '/api/account/password', null, 204);
    expect(app.button('Wachtwoord opslaan').disabled).toBe(false);
  });

  it('verwijdert een lid pas na bevestiging', async () => {
    const app = await TestApp.open('/huishouden', JAIME);
    await app.answer('GET', '/api/household', household);
    await app.answer('GET', '/api/household/invitations', []);
    expect(app.findButton('Jaime beheren')).toBeUndefined();
    await app.click('Anna beheren');
    await app.click('Verwijderen uit huishouden');
    app.http.expectNone('/api/household/members/u2');
    await app.click('Ja, verwijderen');
    await app.answer('DELETE', '/api/household/members/u2', null, 204);
  });

  it('toont een gewoon lid geen beheer', async () => {
    const app = await TestApp.open('/huishouden', ANNA);
    await app.answer('GET', '/api/household', household);
    expect(app.text).toContain('Jaime');
    expect(app.findButton('Uitnodigen')).toBeUndefined();
    expect(app.findButton('Anna beheren')).toBeUndefined();
    app.http.expectNone('/api/household/invitations');
  });

  it('merkt dat je uit het huishouden bent verwijderd', async () => {
    const app = await TestApp.open('/huishouden', ANNA);
    await app.answer('GET', '/api/household', { code: 'NOT_FOUND' }, 404);
    await app.answer('GET', '/api/session', { user: { ...ANNA, household: null } });
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(app.text).toContain('Hiervoor moet je in een huishouden zitten.');
  });

  it('toont een gast alleen het eigen account', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    app.http.expectNone('/api/household');
    expect(app.findButton('Uitloggen')).toBeDefined();
    expect(app.page.querySelector('a[href="/licenties.txt"]')).not.toBeNull();
  });

  it('logt uit en wist alles op deze telefoon', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    await app.click('Uitloggen');
    await app.answer('POST', '/api/logout', null, 204);
    expect(url()).toBe('/inloggen');
    expect(localStorage.length).toBe(0);
    expect(await Dexie.getDatabaseNames()).toEqual([]);
  });

  it('waarschuwt bij het uitloggen voor wijzigingen die nog niet verstuurd zijn', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    const queue = TestBed.inject(ChangeQueue);
    for (const id of ['a', 'b']) {
      queue.add('7', { id, type: 'VERWIJDEREN', itemId: id, at: '2027-01-01T10:00:00Z' });
    }
    await app.answer('GET', '/api/baby', { baby: EMMA, entries: [] });
    TestBed.inject(BabyStore).add(anEntry('c'));
    await app.settle();
    await app.click('Uitloggen');
    app.http.expectNone('/api/logout');
    expect(app.text).toContain(
      'Je hebt 3 wijzigingen die nog niet verstuurd zijn. Als je uitlogt, ben je ze kwijt.',
    );
    await app.click('Annuleren');
    expect(app.findButton('Toch uitloggen')).toBeUndefined();
    await app.click('Uitloggen');
    await app.click('Toch uitloggen');
    await app.answer('POST', '/api/logout', null, 204);
    expect(await Dexie.getDatabaseNames()).toEqual([]);
  });
});
