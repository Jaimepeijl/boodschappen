import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { anEntry, EMMA, JAIME, plain, TestApp } from '../testing';
import { averages, bars, days, Entry, parts } from './baby.models';
import { BabyStore } from './baby.store';

const MINUTE = 60_000;
const NOW = Date.parse('2027-01-20T14:00:00');
const at = (time: string) => new Date(time).toISOString();
const feeding = (id: string, startedAt: string) =>
  anEntry(id, { type: 'VOEDING', detail: 'LINKS', startedAt: at(startedAt) });
const nappy = (id: string, startedAt: string, change: Partial<Entry> = {}) =>
  anEntry(id, { startedAt: at(startedAt), ...change });
const sleep = (id: string, startedAt: string, endedAt: string | null) =>
  anEntry(id, {
    type: 'SLAAP',
    detail: null,
    startedAt: at(startedAt),
    endedAt: endedAt && at(endedAt),
  });
const store = () => TestBed.inject(BabyStore);
const url = () => TestBed.inject(Router).url;

const LONGER = `/api/baby/${EMMA.id}/entries`;
/** The only open request for a longer period. */
const asked = (app: TestApp) => app.http.expectOne(({ url }) => url === LONGER);
const noRequest = (app: TestApp) => app.http.expectNone(({ url }) => url === LONGER);

async function open(entries: Entry[] = [], path = '/baby/overzicht'): Promise<TestApp> {
  const app = await TestApp.open(path, JAIME);
  await app.answer('GET', '/api/baby', { baby: EMMA, entries });
  await app.arrive();
  return app;
}

const shownDays = (app: TestApp) => [...app.page.querySelectorAll('.day h2')].map(plain);
const rows = (app: TestApp) => [...app.page.querySelectorAll('.entry')].map(plain);
const notes = (app: TestApp) => [...app.page.querySelectorAll('.notes li')].map(plain);
const chosen = (app: TestApp) =>
  app.page.querySelector('.periods [aria-pressed="true"]')?.textContent?.trim();
const openDay = async (app: TestApp, index = 0) => {
  app.page.querySelectorAll<HTMLElement>('.day h2 button')[index].click();
  await app.settle();
};
const type = async (app: TestApp, name: string, value: string) => {
  const field = app.input(name);
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
  await app.settle();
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

describe('Dagen en gemiddelden', () => {
  const now = new Date(NOW);
  const all = { from: null, to: null };

  it('telt per dag en verdeelt slaap over middernacht', () => {
    const entries = [
      feeding('a', '2027-01-19T08:00'),
      feeding('b', '2027-01-19T08:20'),
      nappy('c', '2027-01-19T09:00'),
      sleep('d', '2027-01-18T22:00', '2027-01-19T06:00'),
      sleep('e', '2027-01-19T05:00', '2027-01-19T07:00'),
      sleep('f', '2027-01-10T05:00', null),
    ];
    const found = days(entries, all, now);
    expect(
      found.map(({ date, feedings, nappies, sleepMs }) => [
        date,
        feedings,
        nappies,
        sleepMs / MINUTE,
      ]),
    ).toEqual([
      ['2027-01-19', 1, 1, 420],
      ['2027-01-18', 0, 0, 120],
      ['2027-01-10', 0, 0, 0],
    ]);
    expect(found[0].entries.map(({ id }) => id)).toEqual(['c', 'b', 'a', 'e']);
  });

  it('telt alleen wat in de periode valt', () => {
    const found = days(
      [
        sleep('d', '2027-01-17T22:00', '2027-01-18T06:00'),
        sleep('e', '2027-01-18T23:00', '2027-01-19T07:00'),
      ],
      { from: '2027-01-18', to: '2027-01-18' },
      now,
    );
    expect(found.length).toBe(1);
    expect(found[0].sleepMs / MINUTE).toBe(420);
    // The sleep that was already going on belongs to the first day.
    expect(found[0].entries.map(({ id }) => id)).toEqual(['e', 'd']);
  });

  it('laat vandaag en vergeten dagen niet meetellen in het gemiddelde', () => {
    const entries = [
      nappy('a', '2027-01-20T08:00'),
      nappy('b', '2027-01-19T08:00'),
      nappy('c', '2027-01-19T10:00'),
      nappy('d', '2027-01-17T08:00'),
      nappy('e', '2027-01-17T10:00'),
      nappy('f', '2027-01-17T12:00'),
      nappy('g', '2027-01-17T14:00'),
      sleep('h', '2027-01-17T10:00', '2027-01-17T12:00'),
    ];
    expect(averages(days(entries, all, now), now)).toEqual({
      nappies: { value: 3, days: 2 },
      sleepMs: { value: 120 * MINUTE, days: 1 },
    });
  });

  it('laat dagen met een vergeten Wakker niet meetellen in het gemiddelde van slaap', () => {
    const entries = [
      sleep('a', '2027-01-15T00:00', '2027-01-15T14:00'),
      sleep('dutje', '2027-01-16T12:00', '2027-01-16T13:00'),
      nappy('b', '2027-01-16T14:00'),
      // Its end is unknown, so the next morning is missing too.
      sleep('vergeten', '2027-01-16T20:00', null),
      sleep('c', '2027-01-17T12:00', '2027-01-17T13:00'),
      sleep('d', '2027-01-18T00:00', '2027-01-18T10:00'),
    ];
    const found = averages(days(entries, all, now), now);
    expect(found.sleepMs).toEqual({ value: 12 * 60 * MINUTE, days: 2 });
    expect(found.nappies).toEqual({ value: 1, days: 1 });
    // Somebody else did record that night.
    const both = [...entries, sleep('ander', '2027-01-16T19:55', '2027-01-17T06:00')];
    expect(averages(days(both, all, now), now).sleepMs?.days).toBe(4);
  });
});

describe('Staven', () => {
  const now = new Date(NOW);
  const all = { from: null, to: null };
  const starts = (from: string, to: string) => {
    const found = bars([], 'nappies', from, to, now);
    return [found.unit, found.bars.length, found.bars[0].from, found.bars.at(-1)!.from];
  };

  it('past de staven aan de lengte van de periode aan', () => {
    expect(starts('2027-01-07', '2027-01-20')).toEqual(['dag', 14, '2027-01-07', '2027-01-20']);
    expect(starts('2027-01-06', '2027-01-20')).toEqual(['week', 3, '2027-01-06', '2027-01-20']);
    expect(starts('2026-10-20', '2027-01-20')).toEqual(['week', 14, '2026-10-20', '2027-01-19']);
    expect(starts('2026-01-20', '2027-01-20')).toEqual(['maand', 13, '2026-01-01', '2027-01-01']);
    expect(starts('2025-06-01', '2027-01-20')).toEqual(['jaar', 3, '2025-01-01', '2027-01-01']);
    // The days that still have to come have no bar.
    expect(starts('2027-01-18', '2027-02-20')).toEqual(['dag', 3, '2027-01-18', '2027-01-20']);
    // With a clock change in between.
    expect(bars([], 'nappies', '2026-03-23', '2026-04-05', now).bars.length).toBe(14);
  });

  it('toont per week het gemiddelde van de dagen waarop iets is bijgehouden', () => {
    const entries = [
      nappy('a', '2027-01-01T08:00'),
      nappy('b', '2027-01-01T10:00'),
      nappy('c', '2027-01-01T12:00'),
      nappy('d', '2027-01-03T12:00'),
      nappy('e', '2027-01-20T12:00'),
    ];
    const found = bars(days(entries, all, now), 'nappies', '2027-01-01', '2027-01-20', now);
    // Today is not over yet.
    expect(found.bars.map(({ value }) => value)).toEqual([2, null, null]);
  });

  it('verdeelt slaap over overdag en nacht', () => {
    const entries = [
      sleep('a', '2027-01-18T18:00', '2027-01-19T08:00'),
      sleep('b', '2027-01-19T12:00', '2027-01-19T14:00'),
      sleep('c', '2027-01-20T08:00', '2027-01-20T12:00'),
    ];
    expect(
      parts(days(entries, all, now), 'sleepMs', now).map(({ name, value }) => [
        name,
        value / MINUTE,
      ]),
    ).toEqual([
      ['Overdag', 120],
      ['Nacht', 360],
    ]);
  });
});

describe('Overzicht', () => {
  const pressed = (app: TestApp) =>
    app.page.querySelector('[aria-label="Soort"] [aria-pressed="true"]')?.textContent?.trim();
  const chart = (app: TestApp) =>
    [...app.page.querySelectorAll('app-baby-chart li .hidden-text')].map(plain);

  it('toont vanaf een kaart alleen die soort, met een grafiek en de verdeling', async () => {
    const app = await open(
      [
        feeding('a', '2027-01-20T08:00'),
        feeding('b', '2027-01-19T08:00'),
        feeding('c', '2027-01-19T12:00'),
        nappy('d', '2027-01-19T09:00', { note: 'Rood' }),
        nappy('e', '2027-01-18T09:00'),
      ],
      '/baby',
    );
    app.page.querySelector<HTMLElement>('.card a')!.click();
    await app.settle();
    await app.settle();
    expect(url()).toBe('/baby/overzicht?soort=voeding');
    expect(pressed(app)).toBe('Voeding');
    expect(shownDays(app)).toEqual(['wo 20 jan 1 voeding', 'di 19 jan 2 voedingen']);
    expect(notes(app)).toEqual([]);
    expect(chart(app).length).toBe(14);
    expect(chart(app).slice(-3)).toEqual([
      'ma 18 jan: niets bijgehouden',
      'di 19 jan: 2',
      'wo 20 jan: 1',
    ]);
    expect([...app.page.querySelectorAll('app-baby-chart dl div')].map(plain)).toEqual([
      'Links3×',
      'Rechts0×',
      'Fles0×',
    ]);
    await app.click('Alles');
    expect(url()).toBe('/baby/overzicht');
    expect(shownDays(app).length).toBe(3);
    expect(app.page.querySelector('app-baby-chart')).toBeNull();
  });

  it('volgt in de grafiek de gekozen periode, ook met eigen datums', async () => {
    const app = await open([nappy('a', '2027-01-19T08:00')], '/baby/overzicht?soort=luier');
    await app.click('1W (1 week)');
    expect(chart(app).length).toBe(7);
    await app.click('1M (1 maand)');
    asked(app).flush([nappy('oud', '2026-12-31T08:00')]);
    await app.settle();
    expect(chart(app)).toEqual([
      'week vanaf 20 dec 2026: niets bijgehouden',
      'week vanaf 27 dec 2026: 1',
      'week vanaf 3 jan: niets bijgehouden',
      'week vanaf 10 jan: niets bijgehouden',
      'week vanaf 17 jan: niets bijgehouden',
    ]);
    await app.click('Aangepast');
    await type(app, 'from', '2027-01-18');
    await type(app, 'to', '2027-01-19');
    app.input('from').form!.requestSubmit();
    await app.settle();
    expect(chart(app)).toEqual(['ma 18 jan: niets bijgehouden', 'di 19 jan: 1']);
  });

  it('voegt ook iets van langer geleden toe', async () => {
    const app = await open([], '/baby/overzicht?soort=slaap');
    await app.click('Achteraf toevoegen');
    // The only kind of sleep there is, so it is already chosen.
    await type(app, 'startedAt', '2026-12-01T13:00');
    await type(app, 'endedAt', '2026-12-01T14:30');
    await app.click('Toevoegen');
    expect(store().pending()[0].entry).toMatchObject({
      type: 'SLAAP',
      startedAt: at('2026-12-01T13:00'),
      endedAt: at('2026-12-01T14:30'),
    });
    // Not in the period on the screen, but the message says that it worked.
    expect(app.text).toContain('Slaap tot 14:30, 1 u 30 toegevoegd');
  });

  it('begint met twee weken uit de telefoon, nieuwste dag eerst en dicht', async () => {
    const app = await open([
      nappy('a', '2027-01-20T08:00'),
      nappy('b', '2027-01-07T10:00', { note: 'Beetje rood' }),
      nappy('c', '2027-01-06T20:00'),
    ]);
    expect(chosen(app)).toBe('2W');
    noRequest(app);
    expect(shownDays(app)).toEqual(['wo 20 jan 1 luier', 'do 7 jan 1 luier']);
    expect(rows(app)).toEqual([]);
    expect(notes(app)).toEqual(['10:00 Beetje rood']);
    expect(app.text).toContain('Gemiddeld per dag');
    await openDay(app, 1);
    expect(rows(app)).toEqual(['10:00 Luier, nat Beetje rood Jaime']);
    // Not twice.
    expect(notes(app)).toEqual([]);
  });

  it('opent vanaf het babyscherm, dat zelf alleen vandaag en gisteren toont', async () => {
    const app = await open(
      [
        nappy('a', '2027-01-20T08:00'),
        nappy('b', '2027-01-19T08:00'),
        nappy('c', '2027-01-18T08:00'),
      ],
      '/baby',
    );
    expect([...app.page.querySelectorAll('h2:not(.record h2)')].map(plain)).toEqual([
      'Vandaag',
      'Gisteren',
    ]);
    app.page.querySelector<HTMLElement>('a[href="/baby/overzicht"]')!.click();
    await app.settle();
    await app.settle();
    expect(url()).toBe('/baby/overzicht');
    expect(shownDays(app).length).toBe(3);
  });

  it('haalt een langere periode op en toont intussen geen andere cijfers', async () => {
    const app = await open([nappy('a', '2027-01-20T08:00')]);
    await app.click('1M (1 maand)');
    expect(shownDays(app)).toEqual([]);
    expect(app.text).toContain('Laden');
    const request = asked(app);
    expect(request.request.params.get('from')).toBe(at('2026-12-20T00:00'));
    expect(request.request.params.has('to')).toBe(false);
    request.flush([nappy('a', '2027-01-20T08:00'), nappy('oud', '2026-12-31T08:00')]);
    await app.settle();
    expect(shownDays(app)).toEqual(['wo 20 jan 1 luier', 'do 31 dec 2026 1 luier']);
  });

  it('negeert een laat antwoord voor een eerdere keuze', async () => {
    const app = await open();
    await app.click('1M (1 maand)');
    const month = asked(app);
    await app.click('1J (1 jaar)');
    const year = app.http.match(({ url }) => url === LONGER).at(-1)!;
    year.flush([nappy('jaar', '2026-05-01T08:00')]);
    await app.settle();
    if (!month.cancelled) month.flush([nappy('maand', '2027-01-01T08:00')]);
    await app.settle();
    expect(shownDays(app)).toEqual(['vr 1 mei 2026 1 luier']);
  });

  it('past eigen datums pas toe na Toepassen', async () => {
    const app = await open([nappy('a', '2027-01-20T08:00')]);
    await app.click('Aangepast');
    expect(app.input('from').value).toBe('2027-01-07');
    expect(app.input('to').value).toBe('2027-01-20');
    await type(app, 'from', '2026-06-01');
    await type(app, 'to', '2026-05-01');
    expect(app.text).toContain('De begindatum ligt na de einddatum.');
    app.input('from').form!.requestSubmit();
    await app.settle();
    noRequest(app);
    await type(app, 'to', '');
    expect(app.text).toContain('Kies twee datums.');
    await type(app, 'from', '2027-01-21');
    await type(app, 'to', '2027-01-22');
    expect(app.text).toContain('De begindatum ligt in de toekomst.');
    await type(app, 'from', '2026-06-01');
    await type(app, 'to', '2026-06-30');
    noRequest(app);
    // What is on the screen says which period it is about.
    expect(plain(app.page.querySelector('.about')!)).toBe('7 jan t/m 20 jan');
    expect(app.text).toContain('Nog niet toegepast.');
    app.input('from').form!.requestSubmit();
    await app.settle();
    const request = asked(app);
    expect(request.request.params.get('from')).toBe(at('2026-06-01T00:00'));
    expect(request.request.params.get('to')).toBe(at('2026-07-01T00:00'));
    request.flush([nappy('juni', '2026-06-30T23:30')]);
    await app.settle();
    expect(shownDays(app)).toEqual(['di 30 jun 2026 1 luier']);
    expect(app.text).not.toContain('Nog niet toegepast.');
  });

  it('onthoudt de keuze, maar eigen datums niet, en vergeet alles bij uitloggen', async () => {
    let app = await open();
    await app.click('1W (1 week)');
    expect(localStorage.getItem('baby-periode')).toBe('1W');
    app = await TestApp.open('/baby/overzicht', JAIME, { keep: true });
    await app.arrive();
    expect(chosen(app)).toBe('1W');
    await app.click('Aangepast');
    app = await TestApp.open('/baby/overzicht', JAIME, { keep: true });
    await app.arrive();
    expect(chosen(app)).toBe('2W');
    await app.click('1W (1 week)');
    const leaving = TestBed.inject(SessionService).logout();
    app.http.expectOne('/api/logout').flush(null);
    await leaving;
    expect(localStorage.getItem('baby-periode')).toBeNull();
  });

  it('noemt het aantal dagen bij het gemiddelde als dat verschilt', async () => {
    const app = await open([
      nappy('a', '2027-01-19T08:00'),
      nappy('b', '2027-01-18T08:00'),
      nappy('c', '2027-01-18T10:00'),
      nappy('d', '2027-01-18T12:00'),
      feeding('e', '2027-01-18T12:00'),
    ]);
    expect(plain(app.page.querySelector('.averages')!)).toBe(
      'Gemiddeld per dag 1 voeding (1 dag) 2 luiers (2 dagen)',
    );
  });

  it('legt zonder verbinding uit wat er wel kan', async () => {
    const app = await open([nappy('a', '2027-01-20T08:00')]);
    await app.click('1M (1 maand)');
    asked(app).error(new ProgressEvent('error'));
    await app.settle();
    expect(app.text).toContain('Voor een langere periode heb je verbinding nodig.');
    await app.click('Opnieuw proberen');
    asked(app).error(new ProgressEvent('error'));
    await app.settle();
    await app.click('Toon 2W');
    expect(chosen(app)).toBe('2W');
    expect(shownDays(app)).toEqual(['wo 20 jan 1 luier']);
    expect(app.text).not.toContain('verbinding nodig');
  });

  it('opent zonder verbinding na een herstart, en haalt een langere periode later alsnog op', async () => {
    await open([nappy('a', '2027-01-20T08:00')]);
    localStorage.setItem('baby-periode', '1M');
    const app = await TestApp.open('/baby/overzicht', 'offline', { keep: true });
    await app.arrive();
    for (const request of app.http.match('/api/session')) {
      request.error(new ProgressEvent('error'));
    }
    await app.settle();
    expect(app.text).toContain('Voor een langere periode heb je verbinding nodig.');
    void TestBed.inject(SessionService).load();
    app.http.expectOne('/api/session').flush({ user: JAIME });
    await app.settle();
    asked(app).flush([nappy('oud', '2026-12-31T08:00')]);
    await app.settle();
    expect(shownDays(app)).toEqual(['do 31 dec 2026 1 luier']);
  });

  it('ververst na een wijziging van een ander zonder dagen te sluiten', async () => {
    const app = await open();
    await app.click('1M (1 maand)');
    asked(app).flush([nappy('oud', '2026-12-31T08:00')]);
    await app.settle();
    await openDay(app);
    void store().refresh();
    await app.settle();
    // Meanwhile the old figures stay.
    expect(rows(app).length).toBe(1);
    asked(app).flush([nappy('oud', '2026-12-31T08:00'), nappy('nieuw', '2026-12-31T09:00')]);
    await app.answer('GET', '/api/baby', { baby: EMMA, entries: [] });
    expect(rows(app)).toEqual(['09:00 Luier, nat Jaime', '08:00 Luier, nat Jaime']);
  });

  it('wijzigt een oude registratie zonder die bij de laatste 14 dagen te zetten', async () => {
    const app = await open();
    await app.click('1M (1 maand)');
    const old = nappy('oud', '2026-12-31T08:00');
    asked(app).flush([old]);
    await app.settle();
    await openDay(app);
    app.page.querySelector<HTMLElement>('.entry')!.click();
    await app.settle();
    await type(app, 'note', 'Rood');
    expect(rows(app)).toEqual(['08:00 Luier, nat Rood Jaime']);
    await app.answer('PATCH', `${LONGER}/oud`, { entry: { ...old, note: 'Rood' }, deleted: false });
    expect(rows(app)).toEqual(['08:00 Luier, nat Rood Jaime']);
    expect(store().entries()).toEqual([]);
    await app.click('Verwijderen');
    expect(app.text).toContain('Niets bijgehouden in deze periode.');
    expect(app.text).toContain('verwijderd');
  });

  it('houdt het paneel open als de tijd even buiten de periode valt', async () => {
    const app = await open([nappy('a', '2027-01-19T08:00')]);
    await openDay(app);
    app.page.querySelector<HTMLElement>('.entry')!.click();
    await app.settle();
    await type(app, 'startedAt', '0002-01-19T08:00');
    expect(app.text).toContain('Deze tijd is te lang geleden.');
    expect(store().pending()).toEqual([]);
    // Typing 18 on a computer first reports 1.
    await type(app, 'startedAt', '2027-01-01T08:00');
    expect(app.page.querySelector('app-entry-details')).not.toBeNull();
    await type(app, 'startedAt', '2027-01-18T08:00');
    expect(shownDays(app)).toEqual(['ma 18 jan 1 luier']);
    await type(app, 'startedAt', '2027-01-01T08:00');
    app.page.querySelector('dialog')!.dispatchEvent(new Event('close'));
    await app.settle();
    expect(shownDays(app)).toEqual([]);
    expect(app.text).toContain('Deze registratie staat niet meer in deze periode.');
  });

  it('schuift om middernacht mee', async () => {
    const app = await open([nappy('a', '2027-01-20T08:00'), nappy('b', '2027-01-07T10:00')]);
    expect(shownDays(app).length).toBe(2);
    vi.setSystemTime(Date.parse('2027-01-21T07:00'));
    document.dispatchEvent(new Event('visibilitychange'));
    await app.settle();
    expect(shownDays(app)).toEqual(['wo 20 jan 1 luier']);
  });

  it('haalt eigen datums op zodra de telefoon ze niet meer helemaal heeft', async () => {
    const early = nappy('vroeg', '2027-01-07T10:00');
    const late = nappy('laat', '2027-01-07T20:00');
    const app = await open([late, early]);
    await app.click('Aangepast');
    expect(shownDays(app)).toEqual(['do 7 jan 2 luiers']);
    vi.setSystemTime(Date.parse('2027-01-21T14:00'));
    document.dispatchEvent(new Event('visibilitychange'));
    await app.settle();
    const request = asked(app);
    expect(request.request.params.get('from')).toBe(at('2027-01-07T00:00'));
    // The server only sends the last 14 days by itself.
    await app.answer('GET', '/api/baby', { baby: EMMA, entries: [late] });
    expect(shownDays(app)).toEqual([]);
    request.flush([late, early]);
    await app.settle();
    expect(shownDays(app)).toEqual(['do 7 jan 2 luiers']);
  });

  it('gaat naar de lijsten als bijhouden wordt uitgezet', async () => {
    const app = await open();
    void store().refresh();
    await app.answer('GET', '/api/baby', { baby: { ...EMMA, enabled: false }, entries: [] });
    expect(url()).toBe('/lijsten');
  });
});
