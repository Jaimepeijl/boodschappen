import { midnight } from '../common/period';
import { Averages, Entry, isAsleep, Kind, Latest, Totals, Unit } from './baby.models';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const CLOCK = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });

const DETAILS: Record<NonNullable<Entry['detail']>, string> = {
  LINKS: 'Borst links',
  RECHTS: 'Borst rechts',
  FLES: 'Fles',
  NAT: 'nat',
  VIES: 'vies',
  ALLEBEI: 'nat en vies',
};

export const clock = (time: string) => CLOCK.format(new Date(time));

/** "40 min", "3 u" or "9 u 20". */
export function duration(ms: number): string {
  const minutes = Math.floor(ms / MINUTE_MS);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} u${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`;
}

export function ago(time: string, now: Date): string {
  const passed = now.getTime() - Date.parse(time);
  if (passed < MINUTE_MS) return 'net';
  if (passed < DAY_MS) return `${duration(passed)} geleden`;
  const days = Math.floor(passed / DAY_MS);
  return `${days} ${days === 1 ? 'dag' : 'dagen'} geleden`;
}

/** The name of a day as a heading. */
export function dayName(time: string, now: Date): string {
  const date = new Date(time);
  const day = (back: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).toDateString();
  if (date.toDateString() === day(0)) return 'Vandaag';
  if (date.toDateString() === day(1)) return 'Gisteren';
  const name = DAY.format(date);
  return name[0].toUpperCase() + name.slice(1);
}

function since(time: string, now: Date): string {
  const day = dayName(time, now);
  return `sinds ${day === 'Vandaag' ? '' : `${day.toLowerCase()} `}${clock(time)}`;
}

/** What was recorded, without the time and the note. */
export function describe(entry: Entry, now: Date): string {
  if (entry.type === 'NOTITIE') return 'Notitie';
  if (entry.type === 'SLAAP') {
    if (entry.endedAt) {
      const slept = Date.parse(entry.endedAt) - Date.parse(entry.startedAt);
      return `Slaap tot ${clock(entry.endedAt)}, ${duration(slept)}`;
    }
    return isAsleep(entry, now) ? 'Slaapt' : 'Slaap, einde onbekend';
  }
  const text = DETAILS[entry.detail!];
  if (entry.type === 'LUIER') return `Luier, ${text}`;
  return entry.amountMl ? `${text}, ${entry.amountMl} ml` : text;
}

/** What the cards say: how long ago it was, what it was, and how the day is going. */
export function summary(
  { feeding, nappy, asleep, lastSleep }: Latest,
  { feedings, nappies, sleepMs }: Totals,
  now: Date,
) {
  const line = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
  const upperFirst = (text: string) => text[0].toUpperCase() + text.slice(1);
  return {
    feeding: {
      name: 'Voeding',
      last: feeding ? ago(feeding.startedAt, now) : '',
      more: line(feeding && describe(feeding, now), !!feedings && `vandaag ${feedings}`),
    },
    nappy: {
      name: 'Luier',
      last: nappy ? ago(nappy.startedAt, now) : '',
      more: line(nappy && upperFirst(DETAILS[nappy.detail!]), !!nappies && `vandaag ${nappies}`),
    },
    sleep: {
      name: asleep ? 'Slaapt' : lastSleep ? 'Wakker' : 'Slaap',
      last: asleep ? since(asleep.startedAt, now) : lastSleep ? since(lastSleep.endedAt!, now) : '',
      more: sleepMs >= MINUTE_MS ? `vandaag ${duration(sleepMs)}` : '',
    },
  };
}

/** Leaves out what was not recorded, because nobody knows whether it did not happen. */
export function totals({ feedings, nappies, sleepMs }: Totals): string {
  return [
    feedings && `${feedings} ${feedings === 1 ? 'voeding' : 'voedingen'}`,
    nappies && `${nappies} ${nappies === 1 ? 'luier' : 'luiers'}`,
    sleepMs >= MINUTE_MS && `${duration(sleepMs)} slaap`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** With the year only when it is another one. */
function shortFormat(options: Intl.DateTimeFormatOptions) {
  const base = { day: 'numeric', month: 'short', ...options } as const;
  const thisYear = new Intl.DateTimeFormat('nl-NL', base);
  const otherYear = new Intl.DateTimeFormat('nl-NL', { ...base, year: 'numeric' });
  return (date: string, now: Date) => {
    const day = midnight(date);
    return (day.getFullYear() === now.getFullYear() ? thisYear : otherYear).format(day);
  };
}

/** "wo 20 jan" */
export const shortDay = shortFormat({ weekday: 'short' });
/** "20 jan" */
export const shortDate = shortFormat({});

/** The number of days is only mentioned when it is not the same for every kind. */
export function averageLines(averages: Averages): { text: string; days: string }[] {
  const nothing: Totals = { feedings: 0, nappies: 0, sleepMs: 0 };
  const found = (['feedings', 'nappies', 'sleepMs'] as const).flatMap((kind) => {
    const average = averages[kind];
    if (!average) return [];
    const value = kind === 'sleepMs' ? average.value : Math.round(average.value);
    return { text: totals({ ...nothing, [kind]: value }), days: average.days };
  });
  const differ = new Set(found.map(({ days }) => days)).size > 1;
  return found.map(({ text, days }) => ({
    text,
    days: differ ? `${days} ${days === 1 ? 'dag' : 'dagen'}` : '',
  }));
}

const WEEKDAY = new Intl.DateTimeFormat('nl-NL', { weekday: 'short' });
const MONTH = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric' });
const MONTH_LETTER = new Intl.DateTimeFormat('nl-NL', { month: 'narrow' });

/** What fits below a bar. Dates of weeks do not, so only the first and last have one. */
export function barLabel(from: string, unit: Unit, isEnd: boolean): string {
  const day = midnight(from);
  if (unit === 'dag') return WEEKDAY.format(day);
  if (unit === 'maand') return MONTH_LETTER.format(day);
  if (unit === 'jaar') return from.slice(0, 4);
  return isEnd ? `${day.getDate()}/${day.getMonth() + 1}` : '\u00a0';
}

export function barName(from: string, unit: Unit, now: Date): string {
  if (unit === 'jaar') return from.slice(0, 4);
  if (unit === 'maand') return MONTH.format(midnight(from));
  return unit === 'week' ? `week vanaf ${shortDate(from, now)}` : shortDay(from, now);
}

/** Above a bar there is only room for a number. */
export function barValue(value: number | null, kind: Kind): string {
  if (!value) return '\u00a0';
  const rounded = Math.round(kind === 'sleepMs' ? value / HOUR_MS : value);
  return rounded ? String(rounded) : '<1';
}

export function partValue(value: number, kind: Kind): string {
  if (!value) return 'niets bijgehouden';
  return kind === 'sleepMs' ? duration(value) : String(Math.round(value));
}
