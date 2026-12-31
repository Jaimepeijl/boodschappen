import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  lastList,
  rememberBabyOpen,
  rememberLastList,
  rememberStartScreen,
  startScreen,
} from '../common/storage';
import { ListStore } from '../lists/list.store';
import {
  aList,
  ANNA,
  EMMA,
  GUEST,
  JAIME,
  openWholeApp,
  plain,
  TestApp,
  withoutSignals,
} from '../testing';
import { User } from './session.service';

const url = () => TestBed.inject(Router).url;

describe('Naamknop en onderwerpen', () => {
  /** The whole app, because the header is outside the pages. */
  async function openApp(path: string, user: User) {
    const { page, go, settle } = await openWholeApp(user);
    await go(path);
    const name = () => page.querySelector<HTMLAnchorElement>('header .name')!;
    const tabs = () => [...page.querySelectorAll('app-settings-tabs a')];
    const tap = async (link: HTMLAnchorElement) => {
      link.click();
      await settle();
    };
    return {
      go,
      name,
      tap,
      tabs: () => tabs().map(plain),
      current: () =>
        tabs()
          .filter((tab) => tab.hasAttribute('aria-current'))
          .map(plain),
    };
  }

  withoutSignals();

  it('klapt open vanuit je naam en gaat terug naar waar je was', async () => {
    const { name, tabs, tap, go } = await openApp('/tochten', JAIME);
    expect(plain(name())).toContain('Jaime');
    expect(tabs()).toEqual([]);
    await tap(name());
    expect(url()).toBe('/instellingen');
    expect(tabs()).toEqual(['Ik', 'Huishouden', 'Winkelen', 'Baby']);
    expect(plain(name())).toContain('Jaime, instellingen sluiten');
    await go('/supermarkten');
    await tap(name());
    expect(url()).toBe('/tochten');
  });

  it.each([
    ['/instellingen', ['Ik']],
    ['/huishouden', ['Huishouden']],
    ['/winkelen', ['Winkelen']],
    ['/winkelen/tochten', ['Winkelen']],
    ['/winkelen/statistieken', ['Winkelen']],
    ['/categorieen', ['Winkelen']],
    ['/supermarkten/s1', ['Winkelen']],
    ['/baby-instellingen', ['Baby']],
    ['/tochten', []],
    ['/lijsten', []],
  ])('kiest op %s het goede onderwerp', async (path, current) => {
    expect((await openApp(path, JAIME)).current()).toEqual(current);
  });

  it.each([
    ['een gewoon lid', ANNA, ['Ik', 'Huishouden', 'Winkelen']],
    ['een gast', GUEST, ['Ik']],
  ])('toont %s alleen wat kan', async (_, user, expected) => {
    expect((await openApp('/instellingen', user)).tabs()).toEqual(expected);
  });
});

describe('Startscherm', () => {
  const LISTS = [aList('7', []), aList('8', [])];

  /** With both lists on the phone, and the last one open. */
  async function openSettings(baby: object | null = EMMA) {
    await TestApp.openLists(LISTS);
    expect(lastList()).toBe('7');
    const app = await TestApp.open('/instellingen', JAIME, { keep: true });
    await app.answer('GET', '/api/baby', { baby, entries: [] });
    return app;
  }
  const radio = (app: TestApp, value: string) =>
    app.page.querySelector<HTMLInputElement>(`input[name="start"][value="${value}"]`);
  const chosen = (app: TestApp) =>
    app.page.querySelector<HTMLInputElement>('input[name="start"]:checked')?.value;
  const pick = async (app: TestApp, value: string) => {
    radio(app, value)!.click();
    await app.settle();
  };
  const start = async () => {
    const app = await TestApp.open('/', 'offline', { keep: true });
    await app.arrive();
    return url();
  };

  it('begint waar je gebleven was, tot je iets anders kiest', async () => {
    const app = await openSettings();
    expect(chosen(app)).toBe('laatst');
    await pick(app, 'tochten');
    expect(await start()).toBe('/tochten');
  });

  it('begint met een vaste lijst, ook als je daarna een andere opent', async () => {
    const app = await openSettings();
    await pick(app, 'lijst');
    expect(startScreen()).toBe('lijst/7');
    const select = app.page.querySelector<HTMLSelectElement>('select')!;
    select.value = '8';
    select.dispatchEvent(new Event('change'));
    await app.settle();
    rememberLastList('7');
    rememberBabyOpen(true);
    expect(await start()).toBe('/lijsten/8');
  });

  it('begint met de baby, en zonder baby waar je was', async () => {
    const app = await openSettings();
    await pick(app, 'baby');
    expect(await start()).toBe('/baby');
    TestBed.resetTestingModule();
    const off = await openSettings({ ...EMMA, enabled: false });
    rememberStartScreen('baby');
    expect(radio(off, 'baby')).toBeNull();
    expect(await start()).toBe('/lijsten/7');
  });

  it('gaat terug naar de gewone start als de vaste lijst weg is', async () => {
    await openSettings();
    rememberStartScreen('lijst/8');
    TestBed.inject(ListStore).leave('8');
    expect(startScreen()).toBeNull();
    expect(await start()).toBe('/lijsten/7');
  });

  it('biedt een gast zonder lijsten geen tochten of lijst aan', async () => {
    const app = await TestApp.open('/instellingen', GUEST);
    expect(radio(app, 'laatst')).not.toBeNull();
    for (const id of ['lijst', 'tochten', 'baby']) expect(radio(app, id)).toBeNull();
  });

  it('vergeet de keuze bij het uitloggen', async () => {
    const app = await openSettings();
    await pick(app, 'tochten');
    await app.click('Uitloggen');
    await app.answer('POST', '/api/logout', null, 204);
    expect(startScreen()).toBeNull();
  });
});
