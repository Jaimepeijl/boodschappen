/** Dates are yyyy-mm-dd in the time of this phone, and both ends count. */
export type Period = '1W' | '2W' | '1M' | '3M' | '1J' | 'ALLES' | 'AANGEPAST';

/** Null means no limit. */
export interface Dates {
  from: string | null;
  to: string | null;
}

export type PeriodProblem = 'ONTBREEKT' | 'OMGEKEERD' | 'TOEKOMST';

export function datesOf(period: Exclude<Period, 'AANGEPAST'>, today: Date): Dates {
  const from = {
    '1W': () => daysBack(today, 6),
    '2W': () => daysBack(today, 13),
    '1M': () => monthsBack(today, 1),
    '3M': () => monthsBack(today, 3),
    '1J': () => monthsBack(today, 12),
    ALLES: () => null,
  }[period]();
  return { from: from && isoDate(from), to: null };
}

/** `toISOString()` is about UTC, where it is still yesterday just after midnight. */
export function isoDate(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const year = String(date.getFullYear()).padStart(4, '0');
  return `${year}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The start of a day, or of a day some days later. Days with a clock change are not 24 hours. */
export function midnight(date: string, later = 0): Date {
  const start = new Date(`${date}T00:00:00`);
  start.setDate(start.getDate() + later);
  return start;
}

export function problemWith(from: string, to: string, today: Date): PeriodProblem | null {
  if (!from || !to) return 'ONTBREEKT';
  if (from > isoDate(today)) return 'TOEKOMST';
  return from > to ? 'OMGEKEERD' : null;
}

/** From the first midnight until the one after the last day, which itself does not count. */
export function momentsOf({ from, to }: Dates): Dates {
  return {
    from: from && midnight(from).toISOString(),
    to: to && midnight(to, 1).toISOString(),
  };
}

const daysBack = (today: Date, days: number) => midnight(isoDate(today), -days);

/** The same day, or the last one of a shorter month: 31 March becomes 28 February. */
function monthsBack(today: Date, months: number): Date {
  const [year, month] = [today.getFullYear(), today.getMonth() - months];
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(today.getDate(), lastDay));
}
