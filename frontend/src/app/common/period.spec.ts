import { datesOf, isoDate, momentsOf, problemWith } from './period';

beforeAll(() => void vi.stubEnv('TZ', 'Europe/Amsterdam'));
afterAll(() => void vi.unstubAllEnvs());

const day = (text: string) => new Date(`${text}T12:00:00`);

describe('Periode', () => {
  it.each([
    ['1W', '2026-12-30', '2026-12-24'],
    ['2W', '2026-12-30', '2026-12-17'],
    ['1M', '2026-12-30', '2026-11-30'],
    ['1M', '2026-03-31', '2026-02-28'],
    ['1M', '2028-03-31', '2028-02-29'],
    ['1M', '2027-01-15', '2026-12-15'],
    ['3M', '2026-05-31', '2026-02-28'],
    ['1J', '2028-02-29', '2027-02-28'],
    ['2W', '2026-11-01', '2026-10-19'],
  ] as const)('%s op %s begint op %s', (period, today, from) => {
    expect(datesOf(period, day(today))).toEqual({ from, to: null });
  });

  it('heeft bij Alles geen grenzen', () => {
    expect(datesOf('ALLES', day('2026-12-30'))).toEqual({ from: null, to: null });
    expect(momentsOf({ from: null, to: null })).toEqual({ from: null, to: null });
  });

  it('rekent met de dag op de telefoon, ook net na middernacht', () => {
    const justAfter = new Date('2026-12-29T23:30:00Z');
    expect(isoDate(justAfter)).toBe('2026-12-30');
    expect(datesOf('1W', justAfter).from).toBe('2026-12-24');
  });

  it('loopt van middernacht tot de middernacht na de laatste dag', () => {
    expect(momentsOf({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      from: '2026-11-30T23:00:00.000Z',
      to: '2026-12-31T23:00:00.000Z',
    });
    // These days last 23 and 25 hours.
    expect(momentsOf({ from: '2027-03-28', to: '2027-03-28' })).toEqual({
      from: '2027-03-27T23:00:00.000Z',
      to: '2027-03-28T22:00:00.000Z',
    });
    expect(momentsOf({ from: '2026-10-25', to: '2026-10-25' })).toEqual({
      from: '2026-10-24T22:00:00.000Z',
      to: '2026-10-25T23:00:00.000Z',
    });
  });

  it.each([
    ['', '2026-12-30', 'ONTBREEKT'],
    ['2026-12-30', '', 'ONTBREEKT'],
    ['2026-12-30', '2026-12-29', 'OMGEKEERD'],
    ['2026-12-31', '2027-01-02', 'TOEKOMST'],
    ['2026-12-30', '2026-12-30', null],
    ['2026-12-30', '2027-01-30', null],
  ])('beoordeelt %s tot en met %s', (from, to, problem) => {
    expect(problemWith(from, to, day('2026-12-30'))).toBe(problem);
  });
});
