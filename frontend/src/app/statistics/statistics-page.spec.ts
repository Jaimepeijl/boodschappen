import { afterEach, beforeEach, vi } from 'vitest';
import { ANNA, GUEST, JAIME, plain, TestApp } from '../testing';

const NOTHING = { products: [], trips: { together: 0, alone: 0, unknown: 0 }, stores: [] };
const MARCH = {
  products: [
    { name: 'Melk', amount: 18, times: 9 },
    { name: 'Appels', amount: 12, times: 1 },
  ],
  trips: { together: 3, alone: 4, unknown: 1 },
  stores: [
    { name: 'Dorpsstraat', trips: 6 },
    { name: null, trips: 2 },
  ],
};
const of = (month: string) => `/api/statistics?month=${month}`;
const content = (app: TestApp) => plain(app.page);

async function open(): Promise<TestApp> {
  const app = await TestApp.open('/winkelen/statistieken', JAIME);
  await app.arrive();
  return app;
}

describe('Statistieken', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-15T12:00:00') });
  });
  afterEach(() => void vi.useRealTimers());

  it('is te vinden bij Winkelen', async () => {
    const app = await TestApp.open('/winkelen', ANNA);
    expect(app.page.querySelector('a[href="/winkelen/statistieken"]')).not.toBeNull();
  });

  it('is er niet voor een gast', async () => {
    const app = await TestApp.open('/winkelen/statistieken', GUEST);
    await app.arrive();
    expect(app.text).toContain('Hiervoor moet je in een huishouden zitten.');
    app.http.expectNone(of('2027-03'));
  });

  it('toont wat, hoe vaak en waar', async () => {
    const app = await open();
    await app.answer('GET', of('2027-03'), MARCH);
    for (const part of [
      'maart 2027',
      'Meest gekocht: Melk (18)',
      '18 · 9 keer gekocht',
      '12 · 1 keer gekocht',
      '8 keer boodschappen gedaan',
      'Samen 3 · Alleen 4 · Onbekend 1',
    ])
      expect(content(app)).toContain(part);
    expect([...app.page.querySelectorAll('.stores li')].map(plain)).toEqual([
      'Dorpsstraat 6×',
      'Onbekend 2×',
    ]);
  });

  it('gaat een maand terug en niet verder dan nu', async () => {
    const app = await open();
    await app.answer('GET', of('2027-03'), MARCH);
    expect(app.button('Volgende maand').disabled).toBe(true);
    for (const month of ['2027-02', '2027-01', '2026-12', '2026-11']) {
      await app.click('Vorige maand');
      await app.answer('GET', of(month), NOTHING);
    }
    expect(content(app)).toContain('november 2026');
    await app.click('Volgende maand');
    await app.answer('GET', of('2026-12'), NOTHING);
    expect(content(app)).toContain('december 2026');
  });

  it('kan verder als er intussen een nieuwe maand is', async () => {
    vi.setSystemTime(new Date('2027-03-31T23:59:00'));
    const app = await open();
    await app.answer('GET', of('2027-03'), MARCH);
    vi.setSystemTime(new Date('2027-04-01T08:00:00'));
    await app.click('Vorige maand');
    await app.answer('GET', of('2027-02'), NOTHING);
    await app.click('Volgende maand');
    await app.answer('GET', of('2027-03'), MARCH);
    await app.click('Volgende maand');
    await app.answer('GET', of('2027-04'), NOTHING);
    expect(app.button('Volgende maand').disabled).toBe(true);
  });

  it('kan ook meteen verder als de app openstond op de laatste dag', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00'));
    const app = await open();
    await app.answer('GET', of('2026-12'), MARCH);
    vi.setSystemTime(new Date('2027-01-01T08:00:00'));
    document.dispatchEvent(new Event('visibilitychange'));
    await app.settle();
    await app.click('Volgende maand');
    await app.answer('GET', of('2027-01'), NOTHING);
    expect(content(app)).toContain('januari 2027');
  });

  it('toont nooit het antwoord van een andere maand', async () => {
    const app = await open();
    const march = app.http.expectOne(of('2027-03'));
    await app.click('Vorige maand');
    const february = app.http.expectOne(of('2027-02'));
    await app.click('Vorige maand');
    expect([march.cancelled, february.cancelled]).toEqual([true, true]);
    await app.answer('GET', of('2027-01'), NOTHING);
    expect(content(app)).toContain('januari 2027');
    expect(content(app)).toContain('Niets gekocht in deze maand.');
  });

  it('toont tochten zonder producten', async () => {
    const app = await open();
    await app.answer('GET', of('2027-03'), {
      ...NOTHING,
      trips: { together: 0, alone: 0, unknown: 1 },
      stores: [{ name: null, trips: 1 }],
    });
    expect(content(app)).toContain('1 keer boodschappen gedaan');
    expect(content(app)).not.toContain('Meest gekocht');
    expect(content(app)).not.toContain('Niets gekocht');
  });

  it('toont producten zonder tochten', async () => {
    const app = await open();
    await app.answer('GET', of('2027-03'), { ...NOTHING, products: MARCH.products });
    expect(content(app)).toContain('Geen boodschappentochten');
    expect(content(app)).not.toContain('Waar');
    expect(content(app)).not.toContain('Samen');
  });

  it('kan het opnieuw proberen', async () => {
    const app = await open();
    await app.answer('GET', of('2027-03'), null, 0);
    const alert = () => app.page.querySelector('[role="alert"]')?.textContent?.trim();
    expect(alert()).toBe('Geen verbinding. Probeer het zo nog eens.');
    await app.click('Opnieuw proberen');
    await app.answer('GET', of('2027-03'), MARCH);
    expect(alert()).toBeUndefined();
    expect(content(app)).toContain('Meest gekocht: Melk (18)');
  });
});
