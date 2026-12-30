import { anEntry } from '../testing';
import { Entry, latest, merge, nextSide, recentAmounts, today } from './baby.models';

const at = (time: string) => new Date(time).toISOString();
const feeding = (time: string, detail: Entry['detail'] = 'LINKS', change: Partial<Entry> = {}) =>
  anEntry(`v-${time}-${detail}`, { type: 'VOEDING', detail, startedAt: at(time), ...change });
const sleep = (start: string, end?: string) =>
  anEntry(`s-${start}`, {
    type: 'SLAAP',
    detail: null,
    startedAt: at(start),
    endedAt: end ? at(end) : null,
  });
const nappy = (time: string) => anEntry(`l-${time}`, { startedAt: at(time) });
const HOUR = 3_600_000;

describe('baby.models', () => {
  beforeAll(() => void vi.stubEnv('TZ', 'Europe/Amsterdam'));
  afterAll(() => void vi.unstubAllEnvs());

  const now = () => new Date('2027-01-10T15:00');

  it('werkt zonder registraties', () => {
    expect(latest([], now())).toEqual({});
    expect(today([], now())).toEqual({ feedings: 0, nappies: 0, sleepMs: 0 });
    expect(nextSide([])).toBeNull();
    expect(recentAmounts([])).toEqual([]);
  });

  it('telt links en rechts binnen een half uur als één voeding', () => {
    const count = (...times: string[]) =>
      today(
        times.map((time, i) => feeding(`2027-01-10T${time}`, i % 2 ? 'RECHTS' : 'LINKS')),
        now(),
      ).feedings;
    expect(count('10:00', '10:10')).toBe(1);
    expect(count('10:10', '10:00')).toBe(1);
    expect(count('10:00', '10:30')).toBe(1);
    expect(count('10:00', '10:31')).toBe(2);
    expect(count('10:00', '10:20', '10:40')).toBe(1);
  });

  it('telt alleen vandaag, en een voeding rond middernacht één keer', () => {
    const entries = [
      nappy('2027-01-09T23:59'),
      nappy('2027-01-10T00:00'),
      feeding('2027-01-09T23:50'),
      feeding('2027-01-10T00:10', 'RECHTS'),
      feeding('2027-01-10T04:00'),
    ];
    expect(today(entries, now())).toMatchObject({ feedings: 1, nappies: 1 });
  });

  it('telt van slaap alleen het deel van vandaag', () => {
    expect(today([sleep('2027-01-09T22:00', '2027-01-10T03:00')], now()).sleepMs).toBe(3 * HOUR);
    expect(today([sleep('2027-01-09T20:00', '2027-01-09T23:00')], now()).sleepMs).toBe(0);
  });

  it('telt overlappende slaap één keer', () => {
    const entries = [
      sleep('2027-01-10T10:00', '2027-01-10T12:00'),
      sleep('2027-01-10T11:00', '2027-01-10T13:00'),
      sleep('2027-01-10T10:30', '2027-01-10T11:00'),
      sleep('2027-01-10T14:00', '2027-01-10T14:30'),
    ];
    expect(today(entries, now()).sleepMs).toBe(3.5 * HOUR);
  });

  it('telt slaap zonder einde tot nu, maar na 14 uur niet meer', () => {
    const open = [sleep('2027-01-10T01:00')];
    expect(today(open, now()).sleepMs).toBe(14 * HOUR);
    expect(latest(open, now()).asleep).toBe(open[0]);
    const forgotten = [sleep('2027-01-10T00:59')];
    expect(today(forgotten, now()).sleepMs).toBe(0);
    expect(latest(forgotten, now())).toEqual({});
  });

  it('klopt op dagen waarop de klok verandert', () => {
    // Guards the time zone of the test itself.
    expect(new Date('2027-03-28T12:00').getTimezoneOffset()).toBe(-120);
    const spring = [sleep('2027-03-28T00:00', '2027-03-28T06:00')];
    expect(today(spring, new Date('2027-03-28T12:00')).sleepMs).toBe(5 * HOUR);
    const autumn = [sleep('2027-10-31T00:00', '2027-10-31T06:00')];
    expect(today(autumn, new Date('2027-10-31T12:00')).sleepMs).toBe(7 * HOUR);
  });

  it('vindt het laatste van elke soort, in welke volgorde dan ook', () => {
    const last = feeding('2027-01-10T12:00', 'FLES');
    const changed = nappy('2027-01-10T11:00');
    const slept = sleep('2027-01-10T08:00', '2027-01-10T10:00');
    const entries = [
      feeding('2027-01-10T09:00'),
      last,
      changed,
      nappy('2027-01-10T07:00'),
      sleep('2027-01-10T08:30', '2027-01-10T09:00'),
      slept,
    ];
    expect(latest(entries, now())).toEqual({ feeding: last, nappy: changed, lastSleep: slept });
  });

  it('weet welke borst aan de beurt is, ook na een fles', () => {
    expect(nextSide([feeding('2027-01-10T09:00', 'LINKS')])).toBe('RECHTS');
    const entries = [
      feeding('2027-01-10T09:00', 'LINKS'),
      feeding('2027-01-10T10:00', 'RECHTS'),
      feeding('2027-01-10T12:00', 'FLES'),
    ];
    expect(nextSide(entries)).toBe('LINKS');
    expect(nextSide([entries[2]])).toBeNull();
  });

  it('onthoudt de laatste drie verschillende hoeveelheden', () => {
    const bottles = [60, 90, 90, null, 120, 60, 30].map((amountMl, hour) =>
      feeding(`2027-01-10T0${hour}:00`, 'FLES', { amountMl }),
    );
    expect(recentAmounts(bottles)).toEqual([30, 60, 120]);
  });

  it('laat weg wat niet meer past als de soort verandert', () => {
    const bottle = feeding('2027-01-10T09:00', 'FLES', { amountMl: 90, note: 'x' });
    expect(merge(bottle, { detail: 'LINKS' })).toMatchObject({ amountMl: null, note: 'x' });
    const slept = sleep('2027-01-10T08:00', '2027-01-10T10:00');
    expect(merge(slept, { type: 'LUIER', detail: 'NAT' }).endedAt).toBeNull();
    expect(merge(slept, { note: 'x' }).endedAt).toBe(slept.endedAt);
  });
});
