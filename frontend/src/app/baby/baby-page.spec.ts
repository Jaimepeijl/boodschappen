import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SessionService, User } from '../account/session.service';
import { App } from '../app';
import { lastList, rememberBabyOpen, rememberLastList } from '../common/storage';
import { ToastService } from '../common/toast';
import { ListSummary } from '../lists/list.models';
import { ListStore } from '../lists/list.store';
import {
  aList,
  anEntry,
  ANNA,
  clearDatabases,
  EMMA,
  GUEST,
  JAIME,
  TestApp,
  plain,
} from '../testing';
import { Baby, Entry } from './baby.models';
import { BabyStore } from './baby.store';
import { atClock } from './entry-times';

const MINUTE = 60_000;
const NOW = Date.parse('2027-01-10T14:00:00');
const at = (time: string) => new Date(time).toISOString();
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const url = () => TestBed.inject(Router).url;
const store = () => TestBed.inject(BabyStore);
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function open(
  entries: Entry[] = [],
  { user = JAIME as User, baby = EMMA as Baby | null, path = '/baby' } = {},
): Promise<TestApp> {
  const app = await TestApp.open(path, user);
  await app.answer('GET', '/api/baby', { baby, entries });
  await app.arrive();
  return app;
}

/** The app comes back to the front, so the times move on. */
async function comeBack(app: TestApp): Promise<void> {
  document.dispatchEvent(new Event('visibilitychange'));
  await app.settle();
}

const rows = (app: TestApp) => [...app.page.querySelectorAll('.rows .entry')].map(plain);
const recorded = (app: TestApp) => app.page.querySelector('.recorded');
const summary = (app: TestApp) =>
  [...app.page.querySelectorAll('.card .text')]
    .slice(0, 3)
    .map((card) => [...card.children].map(plain).filter(Boolean).join(': '));
const type = (app: TestApp, name: string, value: string, event = 'change') => {
  const field = app.input(name);
  field.value = value;
  if (event) field.dispatchEvent(new Event(event, { bubbles: true }));
  return app.settle();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Babyscherm', () => {
  it.each([
    ['Borst links', 'VOEDING', 'LINKS'],
    ['Borst rechts', 'VOEDING', 'RECHTS'],
    ['Fles', 'VOEDING', 'FLES'],
    ['Luier nat', 'LUIER', 'NAT'],
    ['Luier vies', 'LUIER', 'VIES'],
    ['Luier allebei', 'LUIER', 'ALLEBEI'],
    ['Slaapt', 'SLAAP', null],
  ])('bewaart %s met één tik', async (button, kind, detail) => {
    const app = await open();
    expect(app.text).toContain('Emma');
    expect(app.text).toContain('Nog niets bijgehouden');
    await app.click(button);
    expect(store().entries()).toEqual([
      {
        id: expect.any(String),
        type: kind,
        detail,
        amountMl: null,
        note: null,
        startedAt: new Date(NOW).toISOString(),
        endedAt: null,
        by: 'Jaime',
      },
    ]);
    expect(recorded(app)).not.toBeNull();
    expect(app.text).not.toContain('Nog niets bijgehouden');
  });

  it('laat zien wat er het laatst was, en hoe de dag was', async () => {
    const app = await open([
      anEntry('v', { type: 'VOEDING', detail: 'FLES', amountMl: 90, startedAt: ago(110) }),
      anEntry('l', { startedAt: ago(40) }),
      anEntry('s', {
        type: 'SLAAP',
        detail: null,
        startedAt: at('2027-01-10T09:00'),
        endedAt: at('2027-01-10T11:30'),
      }),
    ]);
    expect(summary(app)).toEqual([
      'Voeding 1 u 50 geleden: Fles, 90 ml · vandaag 1',
      'Luier 40 min geleden: Nat · vandaag 1',
      'Wakker sinds 11:30: vandaag 2 u 30',
    ]);
    pass(10 * MINUTE);
    await comeBack(app);
    expect(summary(app)[0]).toContain('2 u geleden');
  });

  it('toont op de kaart de laatste zeven dagen, en niets van daarvoor', async () => {
    const day = (id: string, date: string) => anEntry(id, { startedAt: at(`${date}T12:00`) });
    const app = await open([
      day('a', '2027-01-10'),
      day('b', '2027-01-09'),
      day('c', '2027-01-09'),
      day('d', '2027-01-03'),
      day('e', '2027-01-02'),
    ]);
    const bars = app.page.querySelectorAll('.week')[1].querySelectorAll<HTMLElement>('span');
    expect([...bars].map(({ style }) => style.height)).toEqual([
      '0%',
      '0%',
      '0%',
      '0%',
      '0%',
      '100%',
      '50%',
    ]);
  });

  it('negeert een dubbele tik, maar niet een tik op een andere knop', async () => {
    const app = await open();
    await app.click('Luier nat');
    pass(1_900);
    await app.click('Luier nat');
    expect(store().entries().length).toBe(1);
    await app.click('Luier vies');
    expect(store().entries().length).toBe(2);
    pass(2_000);
    await app.click('Luier vies');
    expect(store().entries().length).toBe(3);
  });

  it('valt niet meteen weer in slaap na een dubbele tik op Wakker', async () => {
    const app = await open([anEntry('s', { type: 'SLAAP', detail: null, startedAt: ago(60) })]);
    expect(summary(app)).toEqual(['Voeding', 'Luier', 'Slaapt sinds 13:00: vandaag 1 u']);
    await app.click('Wakker');
    await app.click('Slaapt');
    expect(store().entries().length).toBe(1);
    expect(summary(app)).toEqual(['Voeding', 'Luier', 'Wakker sinds 14:00: vandaag 1 u']);
  });

  it('zet de knoppen onder een kopje per soort', async () => {
    const app = await open();
    const groups = [...app.page.querySelectorAll('.record [role="group"]')].map((group) => [
      app.page.querySelector(`#${group.getAttribute('aria-labelledby')}`)?.textContent,
      ...[...group.querySelectorAll('button')].map(plain),
    ]);
    expect(groups).toEqual([
      ['Voeding', 'Links', 'Rechts', 'Fles'],
      ['Luier', 'Nat', 'Vies', 'Allebei'],
      ['Slaap', 'Slaapt'],
      ['Overig', 'Notitie'],
    ]);
  });

  it('zegt welke borst volgende is', async () => {
    const app = await open();
    expect(app.text).not.toContain('volgende');
    await app.click('Borst links');
    pass(1_000);
    await app.click('Borst rechts, volgende');
    expect(app.findButton('Borst links, volgende')).toBeDefined();
    expect(app.findButton('Borst rechts')).toBeDefined();
  });

  it('zet de tijd met één tik terug, ook twee keer', async () => {
    const app = await open();
    await app.click('Luier nat');
    await app.click('5 min eerder');
    await app.click('5 min eerder');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T13:50'));
    await app.click('15 min eerder');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T13:35'));
  });

  it('verandert de tijd van wat net is bijgehouden', async () => {
    const app = await open();
    await app.click('Borst links');
    expect(app.input('just-startedAt').value).toBe('14:00');
    await type(app, 'just-startedAt', '12:35');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:35'));
    await type(app, 'just-startedAt', '15:00');
    expect(app.text).toContain('Deze tijd moet nog komen.');
    await type(app, 'just-startedAt', '');
    expect(app.text).toContain('Vul een tijd in.');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:35'));
    await app.click('5 min eerder');
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:30'));
  });

  it('verandert begin en einde van een slaapje dat net klaar is', async () => {
    const app = await open([anEntry('s', { type: 'SLAAP', detail: null, startedAt: ago(60) })]);
    await app.click('Wakker');
    await type(app, 'just-endedAt', '12:00');
    expect(app.text).toContain('Het einde ligt voor het begin.');
    await type(app, 'just-startedAt', '12:20');
    await type(app, 'just-endedAt', '13:40');
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(store().entries()[0]).toMatchObject({
      startedAt: at('2027-01-10T12:20'),
      endedAt: at('2027-01-10T13:40'),
    });
  });

  it.each([
    ['net na middernacht is 23:50 gisteren', '00:05', '23:50', '2027-01-09T23:50'],
    ['lang geleden op dezelfde dag', '21:40', '08:00', '2027-01-10T08:00'],
    ['een paar minuten vooruit mag', '14:00', '14:04', '2027-01-10T14:04'],
    ['verder vooruit niet', '14:00', '14:30', null],
  ])('kiest de dag bij een tijd: %s', (_name, now, clock, expected) => {
    vi.setSystemTime(Date.parse(`2027-01-10T${now}`));
    expect(atClock(clock, new Date().toISOString())).toBe(expected && at(expected));
  });

  it('kiest de dag erna als het moment net voor middernacht stond', () => {
    vi.setSystemTime(Date.parse('2027-01-10T00:05'));
    expect(atClock('00:03', at('2027-01-09T23:50'))).toBe(at('2027-01-10T00:03'));
  });

  it('laat de snelle keuzes twee minuten staan', async () => {
    const app = await open();
    await app.click('Luier nat');
    pass(2 * MINUTE - 1);
    await comeBack(app);
    expect(recorded(app)).not.toBeNull();
    expect(rows(app)).toEqual([]);
    pass(1);
    await comeBack(app);
    expect(recorded(app)).toBeNull();
    expect(rows(app)).toEqual(['14:00 Luier, nat Jaime']);
  });

  it('vult de hoeveelheid van een eerdere fles met één tik in', async () => {
    const bottle = (id: string, amountMl: number, minutes: number) =>
      anEntry(id, { type: 'VOEDING', detail: 'FLES', amountMl, startedAt: ago(minutes) });
    const app = await open([bottle('a', 60, 200), bottle('b', 90, 400)]);
    await app.click('Fles');
    await app.click('90 ml');
    expect(store().entries()[0].amountMl).toBe(90);
    expect(app.button('90 ml').getAttribute('aria-pressed')).toBe('true');
    expect(app.findButton('60 ml')).toBeDefined();
    await app.click('Luier nat');
    expect(app.findButton('60 ml')).toBeUndefined();
  });

  it('maakt een tik ongedaan', async () => {
    const app = await open();
    await app.click('Luier nat');
    await app.click('Ongedaan maken');
    expect(store().entries()).toEqual([]);
    expect(recorded(app)).toBeNull();
    // Trying again at once is not a double tap.
    await app.click('Luier nat');
    expect(store().entries().length).toBe(1);
  });

  it('beëindigt met Wakker alles wat nog slaapt, en kan dat terugdraaien', async () => {
    const sleep = (id: string, minutes: number) =>
      anEntry(id, { type: 'SLAAP', detail: null, startedAt: ago(minutes) });
    const app = await open([sleep('a', 10), sleep('b', 60), sleep('oud', 15 * 60)]);
    const ends = () =>
      Object.fromEntries(
        store()
          .entries()
          .map((e) => [e.id, e.endedAt]),
      );
    await app.click('Wakker');
    const now = new Date(NOW).toISOString();
    expect(ends()).toEqual({ a: now, b: now, oud: null });
    await app.click('15 min eerder');
    // Never before the start.
    expect(ends()).toEqual({ a: ago(10), b: ago(15), oud: null });
    await app.click('Ongedaan maken');
    expect(ends()).toEqual({ a: null, b: null, oud: null });
    expect(app.findButton('Wakker')).toBeDefined();
    expect(app.text).toContain('Slaap, einde onbekend');
  });

  it('verdeelt over dagen en toont notities helemaal', async () => {
    const app = await open([
      anEntry('a', { startedAt: at('2027-01-10T08:00'), by: 'Anna' }),
      anEntry('b', { startedAt: at('2027-01-09T23:00'), note: 'Beetje rood' }),
      anEntry('c', { startedAt: at('2027-01-05T10:00'), detail: 'ALLEBEI' }),
    ]);
    expect([...app.page.querySelectorAll('h2:not(.record h2)')].map((h) => h.textContent)).toEqual([
      'Vandaag',
      'Gisteren',
    ]);
    expect(rows(app)).toEqual(['08:00 Luier, nat Anna', '23:00 Luier, nat Beetje rood Jaime']);
  });

  it('laat zien wat nog verstuurd moet worden', async () => {
    const app = await open([anEntry('oud', { startedAt: ago(60) })]);
    await app.click('Luier vies');
    expect(app.text).not.toContain('nog niet verstuurd');
    app.http.expectOne(({ method }) => method === 'PUT').error(new ProgressEvent('error'));
    await app.settle();
    expect(recorded(app)?.textContent).toContain('nog niet verstuurd');
    expect(rows(app)[0]).not.toContain('nog niet verstuurd');
  });

  it('gaat naar de lijsten als bijhouden intussen is uitgezet', async () => {
    const app = await open();
    expect(localStorage.getItem('laatste-scherm')).toBe('baby');
    void store().refresh();
    await app.answer('GET', '/api/baby', { baby: { ...EMMA, enabled: false }, entries: [] });
    expect(url()).toBe('/lijsten');
    expect(localStorage.getItem('laatste-scherm')).toBeNull();
  });
});

describe('Achteraf toevoegen', () => {
  const choose = async (app: TestApp, name: string) => {
    const panel = app.page.querySelector('app-add-entry')!;
    [...panel.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!.click();
    await app.settle();
  };

  it('voegt een vergeten slaapje toe met begin en einde', async () => {
    const app = await open();
    await app.click('Achteraf toevoegen');
    await choose(app, 'Slaap');
    await type(app, 'startedAt', '2027-01-09T22:30');
    await type(app, 'endedAt', '2027-01-10T01:15');
    expect(store().entries()).toEqual([]);
    await app.click('Toevoegen');
    expect(app.page.querySelector('app-add-entry')).toBeNull();
    expect(store().entries()).toEqual([
      expect.objectContaining({
        type: 'SLAAP',
        startedAt: at('2027-01-09T22:30'),
        endedAt: at('2027-01-10T01:15'),
        by: 'Jaime',
      }),
    ]);
    // In the same place as something that was just recorded.
    expect(recorded(app)?.textContent).toContain('Slaap tot 01:15, 2 u 45');
    await app.click('Ongedaan maken');
    expect(store().entries()).toEqual([]);
  });

  it('voegt een vergeten fles toe, ook zonder hoeveelheid', async () => {
    const app = await open();
    await app.click('Achteraf toevoegen');
    expect(app.input('startedAt').value).toBe('2027-01-10T14:00');
    await choose(app, 'Fles');
    await type(app, 'startedAt', '2027-01-10T11:20');
    await type(app, 'amountMl', '700');
    await app.click('Toevoegen');
    expect(app.text).toContain('Vul een getal in van 1 tot en met 500.');
    await type(app, 'amountMl', '80');
    await app.click('Toevoegen');
    expect(store().entries()[0]).toMatchObject({
      detail: 'FLES',
      amountMl: 80,
      startedAt: at('2027-01-10T11:20'),
      endedAt: null,
    });
  });

  it('bewaart niets wat niet kan', async () => {
    const app = await open();
    await app.click('Achteraf toevoegen');
    const refused = async (message: string) => {
      await app.click('Toevoegen');
      expect(app.page.querySelector('[role="alert"]')?.textContent).toBe(message);
      expect(store().entries()).toEqual([]);
    };
    await refused('Kies eerst wat.');
    await choose(app, 'Slaap');
    // Nobody filled in anything yet.
    await refused('Vul in wanneer het slaapje begon en eindigde.');
    await type(app, 'endedAt', '2027-01-10T13:00');
    await refused('Het einde ligt voor het begin.');
    await type(app, 'endedAt', '2027-01-10T16:00');
    await refused('Deze tijd moet nog komen.');
    await type(app, 'endedAt', '');
    await refused('Vul een datum en tijd in.');
    await choose(app, 'Borst links');
    await type(app, 'startedAt', '2026-12-01T13:00');
    await refused('Deze tijd is te lang geleden.');
  });
});

describe('Registratie wijzigen', () => {
  const nappy = () => anEntry('a', { startedAt: ago(30) });
  const openFirst = async (app: TestApp) => {
    app.page.querySelector<HTMLElement>('.rows .entry')!.click();
    await app.settle();
  };

  it('verandert soort, tijd en hoeveelheid meteen', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    expect(app.input('startedAt').value).toBe('2027-01-10T13:30');
    await type(app, 'startedAt', '2027-01-10T12:15');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:15'));
    expect(app.input('amountMl')).toBeNull();
    const panel = app.page.querySelector('app-entry-details')!;
    [...panel.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Fles')!.click();
    await app.settle();
    await type(app, 'amountMl', '70');
    expect(store().entries()[0]).toMatchObject({ type: 'VOEDING', detail: 'FLES', amountMl: 70 });
    await type(app, 'amountMl', '700');
    expect(app.text).toContain('Vul een getal in van 1 tot en met 500.');
    expect(store().entries()[0].amountMl).toBe(70);
    await type(app, 'amountMl', '');
    expect(store().entries()[0].amountMl).toBeNull();
  });

  it('stuurt geen hoeveelheid of einde mee die niet bij de nieuwe soort hoort', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    const kind = async (name: string) => {
      const panel = app.page.querySelector('app-entry-details')!;
      [...panel.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!.click();
      await app.settle();
    };
    const url = '/api/baby/' + EMMA.id + '/entries/a';
    await kind('Fles');
    await app.answer('PATCH', url, null, 0);
    // The rest is sent together later.
    await type(app, 'amountMl', '70');
    await kind('Slaap');
    await type(app, 'endedAt', '2027-01-10T13:50');
    await kind('Luier vies');
    expect(store().pending()[0].changes).toEqual({
      type: 'LUIER',
      detail: 'VIES',
      amountMl: null,
      endedAt: null,
    });
  });

  it('weigert een onmogelijke tijd', async () => {
    const sleep = { startedAt: ago(60), endedAt: ago(20) };
    const app = await open([anEntry('s', { type: 'SLAAP', detail: null, ...sleep })]);
    await openFirst(app);
    await type(app, 'endedAt', '2027-01-10T12:00');
    expect(app.text).toContain('Het einde ligt voor het begin.');
    await type(app, 'endedAt', '2027-01-10T15:00');
    expect(app.text).toContain('Deze tijd moet nog komen.');
    expect(store().entries()[0]).toMatchObject(sleep);
    await type(app, 'endedAt', '2027-01-10T13:50');
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(store().entries()[0].endedAt).toBe(at('2027-01-10T13:50'));
    await type(app, 'endedAt', '');
    expect(store().entries()[0].endedAt).toBeNull();
  });

  it('bewaart begin en einde samen zodra ze bij elkaar passen', async () => {
    const sleep = { startedAt: at('2027-01-10T10:00'), endedAt: at('2027-01-10T11:00') };
    const app = await open([anEntry('s', { type: 'SLAAP', detail: null, ...sleep })]);
    await openFirst(app);
    await type(app, 'startedAt', '2027-01-10T12:00');
    expect(app.text).toContain('Het einde ligt voor het begin.');
    expect(store().entries()[0]).toMatchObject(sleep);
    await type(app, 'endedAt', '2027-01-10T13:00');
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(store().entries()[0]).toMatchObject({
      startedAt: at('2027-01-10T12:00'),
      endedAt: at('2027-01-10T13:00'),
    });
  });

  it('laat een fout staan zolang het veld iets anders toont dan bewaard is', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    const panel = app.page.querySelector('app-entry-details')!;
    [...panel.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Fles')!.click();
    await app.settle();
    await type(app, 'amountMl', '700');
    await type(app, 'startedAt', '2027-01-10T12:15');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:15'));
    expect(app.text).toContain('Vul een getal in van 1 tot en met 500.');
    await type(app, 'startedAt', '');
    expect(app.text).toContain('Vul een datum en tijd in.');
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T12:15'));
  });

  it.each([
    ['luier', nappy],
    [
      'slaap',
      () => anEntry('s', { type: 'SLAAP', detail: null, startedAt: ago(90), endedAt: ago(20) }),
    ],
  ])('bewaart geen half getypt jaar bij een %s', async (_kind, entry) => {
    const app = await open([entry()]);
    await openFirst(app);
    // Chrome on a computer reports every digit.
    for (const year of ['0002', '0020', '0202', '2026']) {
      await type(app, 'startedAt', `${year}-01-10T13:00`);
      expect(app.text).toContain('Deze tijd is te lang geleden.');
      expect(store().pending()).toEqual([]);
    }
    await type(app, 'startedAt', '2027-01-10T13:00');
    expect(app.page.querySelector('[role="alert"]')).toBeNull();
    expect(store().entries()[0].startedAt).toBe(at('2027-01-10T13:00'));
  });

  it('accepteert een einde in dezelfde minuut als het begin', async () => {
    const startedAt = at('2027-01-10T13:00:30');
    const app = await open([anEntry('s', { type: 'SLAAP', detail: null, startedAt })]);
    await openFirst(app);
    await type(app, 'endedAt', '2027-01-10T13:00');
    expect(store().entries()[0]).toMatchObject({ startedAt, endedAt: startedAt });
  });

  it('verwijdert, en maakt dat ongedaan', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    await app.click('Verwijderen');
    expect(store().entries()).toEqual([]);
    expect(app.page.querySelector('app-entry-details')).toBeNull();
    expect(app.text).toContain('Luier, nat verwijderd');
    TestBed.inject(ToastService).undo();
    await app.settle();
    expect(store().entries().length).toBe(1);
    expect(app.page.querySelector('app-entry-details')).toBeNull();
  });

  it('opent vanaf de snelle keuzes met de cursor in de notitie', async () => {
    const app = await open();
    await app.click('Luier nat');
    await app.click('Notitie');
    expect(app.input('note').hasAttribute('autofocus')).toBe(true);
    await type(app, 'note', ' Beetje rood ');
    expect(store().entries()[0].note).toBe('Beetje rood');
  });

  it('bewaart een losse notitie alleen als er tekst in staat', async () => {
    const app = await open();
    await app.click('Notitie schrijven');
    app.page.querySelector('dialog')!.dispatchEvent(new Event('close'));
    await app.settle();
    expect(store().entries()).toEqual([]);
    await app.click('Notitie schrijven');
    await type(app, 'note', '   ');
    expect(store().entries()).toEqual([]);
    await type(app, 'note', 'Vraag over huid');
    await type(app, 'note', 'Vraag over huid en slaap');
    expect(store().entries().length).toBe(1);
    expect(store().entries()[0]).toMatchObject({
      type: 'NOTITIE',
      note: 'Vraag over huid en slaap',
    });
    // Emptying is not removing.
    await type(app, 'note', '');
    expect(app.input('note').value).toBe('Vraag over huid en slaap');
  });

  it('bewaart een half getypte notitie als de app naar de achtergrond gaat', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    await type(app, 'note', 'Beetje ro', '');
    expect(store().entries()[0].note).toBeNull();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await comeBack(app);
    expect(store().entries()[0].note).toBe('Beetje ro');
  });

  it('bewaart een half getypte notitie bij sluiten en bij weggaan', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    await type(app, 'note', 'Een', '');
    app.page.querySelector('dialog')!.dispatchEvent(new Event('close'));
    await app.settle();
    expect(store().entries()[0].note).toBe('Een');
    await openFirst(app);
    await type(app, 'note', 'Twee', '');
    await TestBed.inject(Router).navigateByUrl('/lijsten');
    expect(store().entries()[0].note).toBe('Twee');
  });

  it('gooit niet weg wat je typt als een ander de notitie verandert', async () => {
    const app = await open([nappy()]);
    await openFirst(app);
    const answer = async (note: string) => {
      void store().refresh();
      await app.answer('GET', '/api/baby', { baby: EMMA, entries: [{ ...nappy(), note }] });
    };
    await answer('Van Anna');
    expect(app.input('note').value).toBe('Van Anna');
    await type(app, 'note', 'Van Anna en m', '');
    await answer('Weer Anna');
    expect(app.input('note').value).toBe('Van Anna en m');
  });
});

describe('Beginscherm', () => {
  const lists = async () => {
    const app = await TestApp.openLists([aList('7', [])]);
    expect(lastList()).toBe('7');
    return app;
  };

  it('begint met de lijst als die het laatst open was', async () => {
    await lists();
    await TestApp.open('/', 'offline', { keep: true });
    expect(url()).toBe('/lijsten/7');
  });

  it('begint met de baby als die het laatst open was, ook zonder verbinding', async () => {
    await open([anEntry('a')]);
    const app = await TestApp.open('/', 'offline', { keep: true });
    await app.arrive();
    expect(url()).toBe('/baby');
    expect(rows(app)).toEqual(['14:00 Luier, nat Jaime']);
  });

  it('begint met de lijsten als de baby is uitgezet', async () => {
    await open([], { baby: { ...EMMA, enabled: false } });
    expect(url()).toBe('/lijsten');
    rememberBabyOpen(true);
    await TestApp.open('/', 'offline', { keep: true });
    expect(url()).toBe('/lijsten');
  });

  it('blijft bij de baby als een ander de laatste lijst verandert', async () => {
    const app = await lists();
    void store().refresh();
    await app.answer('GET', '/api/baby', { baby: EMMA, entries: [] });
    await TestBed.inject(Router).navigateByUrl('/baby');
    TestBed.inject(ListStore).changed('7', 5);
    await app.settle();
    await app.answer('GET', '/api/lists/7', aList('7', [], { revision: 5 }));
    expect(localStorage.getItem('laatste-scherm')).toBe('baby');
  });

  it('opent de lijsten als er geen baby is', async () => {
    await open([], { user: GUEST, baby: null });
    expect(url()).toBe('/lijsten');
  });
});

describe('Baby aan- en uitzetten', () => {
  const household = { name: 'Familie', members: [] };
  const openHousehold = async (user: User, baby: Baby | null) => {
    const app = await open([], { user, baby, path: '/huishouden' });
    await app.answer('GET', '/api/household', household);
    return app;
  };

  it('vraagt de eerste keer alleen een naam', async () => {
    const app = await openHousehold(JAIME, null);
    app.http.expectOne('/api/household/invitations').flush([]);
    await app.settle();
    app.input('babyEnabled').click();
    await app.settle();
    app.http.expectNone({ method: 'PUT', url: '/api/baby' });
    void app.submit({ babyName: ' Emma ' });
    await app.settle();
    expect(await app.answer('PUT', '/api/baby', null, 204)).toEqual({
      name: 'Emma',
      enabled: true,
    });
    await app.answer('GET', '/api/baby', { baby: EMMA, entries: [] });
    expect(app.input('babyEnabled').checked).toBe(true);
    expect(app.input('babyName').value).toBe('Emma');
  });

  it('zet uit en laat bij een fout zien hoe het echt is', async () => {
    const app = await openHousehold(JAIME, EMMA);
    app.http.expectOne('/api/household/invitations').flush([]);
    await app.settle();
    app.input('babyEnabled').click();
    await app.settle();
    await app.answer('PUT', '/api/baby', null, 0);
    expect(app.input('babyEnabled').checked).toBe(true);
    app.input('babyEnabled').click();
    await app.settle();
    expect(await app.answer('PUT', '/api/baby', null, 204)).toEqual({
      name: 'Emma',
      enabled: false,
    });
    await app.answer('GET', '/api/baby', { baby: { ...EMMA, enabled: false }, entries: [] });
    expect(app.input('babyEnabled').checked).toBe(false);
    expect(app.text).toContain('Alles wat is bijgehouden, blijft bewaard.');
  });

  const sitters = (change: object = {}) => ({ sitters: [], invitations: [], ...change });

  it('nodigt een oppas uit, trekt in en verwijdert', async () => {
    const app = await openHousehold(JAIME, EMMA);
    await app.answer('GET', '/api/household/invitations', []);
    await app.answer('GET', '/api/baby/sitters', sitters());
    await app.click('Oppas uitnodigen');
    await app.answer('POST', '/api/baby/invitations', { path: '/welkom/xyz', expiresAt: 'x' });
    await app.answer(
      'GET',
      '/api/baby/sitters',
      sitters({
        sitters: [{ id: 'u3', displayName: 'Oma' }],
        invitations: [{ id: 'i1', role: null, expiresAt: '2027-01-08T12:00:00Z' }],
      }),
    );
    expect(app.page.querySelector<HTMLInputElement>('app-share-link input')?.value).toBe(
      `${location.origin}/welkom/xyz`,
    );
    expect(app.text).toContain('Open link, tot 8');
    await app.click('Intrekken');
    await app.answer('DELETE', '/api/baby/invitations/i1', null, 204);
    await app.answer(
      'GET',
      '/api/baby/sitters',
      sitters({ sitters: [{ id: 'u3', displayName: 'Oma' }] }),
    );
    expect(app.page.querySelector('app-share-link')).toBeNull();
    await app.click('Oma verwijderen');
    await app.answer('DELETE', '/api/baby/sitters/u3', null, 204);
    await app.answer('GET', '/api/baby/sitters', sitters());
    expect(app.text).not.toContain('Oma');
  });

  it('toont geen oppassers zolang bijhouden uit staat', async () => {
    const app = await openHousehold(JAIME, { ...EMMA, enabled: false });
    await app.answer('GET', '/api/household/invitations', []);
    expect(app.input('babyEnabled').checked).toBe(false);
    expect(app.findButton('Oppas uitnodigen')).toBeUndefined();
    app.http.expectNone('/api/baby/sitters');
  });

  it('laat een beheerder die zelf oppast de eigen baby aanzetten, niet de andere', async () => {
    const app = await openHousehold(JAIME, { ...EMMA, sitter: true });
    await app.answer('GET', '/api/household/invitations', []);
    expect(app.input('babyEnabled').checked).toBe(false);
    expect(app.input('babyName')).toBeNull();
    app.http.expectNone('/api/baby/sitters');
    app.input('babyEnabled').click();
    await app.settle();
    void app.submit({ babyName: 'Noor' });
    await app.settle();
    expect(await app.answer('PUT', '/api/baby', null, 204)).toEqual({
      name: 'Noor',
      enabled: true,
    });
  });

  it('laat alleen een beheerder kiezen', async () => {
    const app = await openHousehold(ANNA, EMMA);
    expect(app.text).toContain('Familie');
    expect(app.input('babyEnabled')).toBeNull();
  });
});

describe('Wisselknop', () => {
  /** The whole app, because the bar is outside the pages. */
  async function openApp(
    path: string,
    baby: Baby | null = EMMA,
    { user = JAIME, lists }: { user?: User; lists?: ListSummary[] } = {},
  ) {
    localStorage.clear();
    await clearDatabases();
    TestApp.configure();
    const fixture = TestBed.createComponent(App);
    const settle = async () => {
      for (let i = 0; i < 15; i++) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
    };
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    void TestBed.inject(SessionService).load();
    http.expectOne('/api/session').flush({ user });
    await settle();
    if (lists) http.expectOne('/api/lists').flush(lists);
    http.expectOne('/api/baby').flush({ baby, entries: [] });
    await settle();
    const go = async (to: string) => {
      await router.navigateByUrl(to);
      await settle();
    };
    await go(path);
    const page: HTMLElement = fixture.nativeElement;
    const links = () =>
      [...page.querySelectorAll<HTMLAnchorElement>('app-part-bar a')].map((link) => ({
        name: link.textContent!.trim(),
        to: link.getAttribute('href'),
        current: link.hasAttribute('aria-current'),
      }));
    const menu = () =>
      [...page.querySelectorAll('header nav a')].map((link) => link.getAttribute('aria-label'));
    return { go, links, menu, settle };
  }

  beforeEach(() => {
    vi.stubGlobal(
      'EventSource',
      class extends EventTarget {
        close = () => undefined;
      },
    );
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('wisselt heen en terug naar de laatste lijst', async () => {
    const { go, links } = await openApp('/lijsten');
    expect(links()).toEqual([
      { name: 'Boodschappen', to: '/lijsten', current: true },
      { name: 'Baby', to: '/baby', current: false },
    ]);
    await go('/lijsten/7');
    expect(links()[0]).toEqual({ name: 'Boodschappen', to: '/lijsten/7', current: true });
    rememberLastList('7');
    await go('/baby');
    expect(links()).toEqual([
      { name: 'Boodschappen', to: '/lijsten/7', current: false },
      { name: 'Baby', to: '/baby', current: true },
    ]);
  });

  it.each([
    ['/supermarkten', [true, false]],
    ['/categorieen', [true, false]],
    ['/tochten', [true, false]],
    ['/huishouden', [false, false]],
  ])('markeert op %s de goede helft', async (path, current) => {
    const { links } = await openApp(path);
    expect(links().map((link) => link.current)).toEqual(current);
  });

  it.each([null, { ...EMMA, enabled: false }])('is er niet zonder baby', async (baby) => {
    const { links } = await openApp('/lijsten', baby);
    expect(links()).toEqual([]);
  });

  const sitting = { ...EMMA, sitter: true };

  it('is er niet voor een oppas zonder lijsten, die altijd bij de baby uitkomt', async () => {
    const { links, menu, settle, go } = await openApp('/', sitting, { user: GUEST, lists: [] });
    for (let i = 0; i < 40 && url() !== '/baby'; i++) await settle();
    expect(url()).toBe('/baby');
    expect(links()).toEqual([]);
    expect(menu()).toEqual(['Baby', 'Huishouden']);
    await go('/lijsten');
    expect(url()).toBe('/baby');
  });

  it('is er wel voor een oppas met wie een lijst is gedeeld', async () => {
    const list = { ...aList('7', []), openCount: 0 };
    const { links, menu, settle, go } = await openApp('/huishouden', sitting, {
      user: GUEST,
      lists: [list],
    });
    TestBed.inject(HttpTestingController).expectOne('/api/lists/7').flush(aList('7', []));
    await settle();
    await go('/lijsten');
    expect(url()).toBe('/lijsten');
    expect(links().map(({ name }) => name)).toEqual(['Boodschappen', 'Baby']);
    expect(menu()).toEqual(['Lijsten', 'Huishouden']);
  });
});
