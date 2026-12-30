import { isoDate, midnight } from '../common/period';
import { isRecent } from './baby.models';

const MAX_AHEAD_MS = 5 * 60_000;
export const STILL_TO_COME = 'Deze tijd moet nog komen.';
const HALF_DAY_MS = 12 * 60 * 60_000;

/** In the time zone of this phone, as a field for a date and time wants it. */
export function localTime(time: string | null): string {
  if (!time) return '';
  const date = new Date(time);
  return `${isoDate(date)}T${date.toTimeString().slice(0, 5)}`;
}

const isAhead = (time: string) => Date.parse(time) > Date.now() + MAX_AHEAD_MS;

/** A half typed year is not a time yet; the server also starts at 2000. */
function isAllowed(from: string, anyTime: boolean): boolean {
  if (anyTime) return from >= '2000-01-02';
  return isRecent({ startedAt: from, endedAt: null }, new Date());
}

/** The message for times that are not possible. Without `anyTime` only what the phone keeps. */
export function timesProblem(from: string | null, to: string | null, anyTime: boolean): string {
  if (!from) return 'Vul een datum en tijd in.';
  if (!isAllowed(from, anyTime)) return 'Deze tijd is te lang geleden.';
  if (to && to < from) return 'Het einde ligt voor het begin.';
  return isAhead(to ?? from) ? STILL_TO_COME : '';
}

/**
 * A field for only the time does not say which day. That is the one closest to what was there, so
 * just after midnight 23:50 is yesterday. Null when the time still has to come.
 */
export function atClock(clock: string, current: string): string | null {
  const day = isoDate(new Date(current));
  const [hours, minutes] = clock.split(':').map(Number);
  const away = (time: Date) => Math.abs(time.getTime() - Date.parse(current));
  const [closest] = [0, -1, 1]
    .map((later) => {
      const time = midnight(day, later);
      time.setHours(hours, minutes);
      return time;
    })
    .filter((time) => !isAhead(time.toISOString()))
    .sort((a, b) => away(a) - away(b));
  if (!closest || (isoDate(closest) !== day && away(closest) > HALF_DAY_MS)) return null;
  return closest.toISOString();
}
