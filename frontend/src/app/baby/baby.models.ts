import { Dates, isoDate, midnight, momentsOf } from '../common/period';

export interface Baby {
  id: string;
  name: string;
  enabled: boolean;
  /** Of another household. A copy from before babysitters does not have this. */
  sitter?: boolean;
}

export interface Entry {
  id: string;
  type: 'VOEDING' | 'LUIER' | 'SLAAP' | 'NOTITIE';
  detail: 'LINKS' | 'RECHTS' | 'FLES' | 'NAT' | 'VIES' | 'ALLEBEI' | null;
  amountMl: number | null;
  note: string | null;
  startedAt: string;
  endedAt: string | null;
  /** The name of who recorded it. */
  by: string;
}

/** Everything with a button, in the order of the screen. */
export const KINDS: {
  name: string;
  /** Under a heading that already says the rest. */
  short: string;
  type: Entry['type'];
  detail: Entry['detail'];
}[] = [
  { name: 'Borst links', short: 'Links', type: 'VOEDING', detail: 'LINKS' },
  { name: 'Borst rechts', short: 'Rechts', type: 'VOEDING', detail: 'RECHTS' },
  { name: 'Fles', short: 'Fles', type: 'VOEDING', detail: 'FLES' },
  { name: 'Luier nat', short: 'Nat', type: 'LUIER', detail: 'NAT' },
  { name: 'Luier vies', short: 'Vies', type: 'LUIER', detail: 'VIES' },
  { name: 'Luier allebei', short: 'Allebei', type: 'LUIER', detail: 'ALLEBEI' },
  { name: 'Slaap', short: 'Slaap', type: 'SLAAP', detail: null },
];

/** Something that starts now. */
export const newEntry = (type: Entry['type'], detail: Entry['detail'], by: string): Entry => ({
  id: crypto.randomUUID(),
  type,
  detail,
  amountMl: null,
  note: null,
  startedAt: new Date().toISOString(),
  endedAt: null,
  by,
});

/** The message for an amount in ml that is not possible. Empty is fine. */
export function amountProblem(amount = ''): string {
  const ml = Number(amount);
  const isPossible = !amount || (Number.isInteger(ml) && ml >= 1 && ml <= 500);
  return isPossible ? '' : 'Vul een getal in van 1 tot en met 500.';
}

export type EntryFields = Partial<Omit<Entry, 'id' | 'by'>>;
/** Only the fields that change. */
export type Changes = EntryFields & { deleted?: boolean };

/** The baby and its last 14 days, as the server last sent them. */
export interface BabyCopy {
  baby: Baby | null;
  entries: Entry[];
}

/** What still has to be sent about one entry. */
export interface Outgoing {
  id: string;
  babyId: string;
  /** As it was made, or as it was before the changes. */
  entry: Entry;
  /** The entry itself has to be sent first. */
  create: boolean;
  changes: Changes;
}

export interface Latest {
  feeding?: Entry;
  nappy?: Entry;
  asleep?: Entry;
  lastSleep?: Entry;
}

export interface Totals {
  feedings: number;
  nappies: number;
  sleepMs: number;
}
export type Kind = keyof Totals;

export interface Day extends Totals {
  /** yyyy-mm-dd */
  date: string;
  /** The part of the sleep between the hours of `DAYTIME`. */
  daytimeMs: number;
  /** Somebody forgot "Wakker", so part of the sleep on this day is missing. */
  sleepUnknown: boolean;
  entries: Entry[];
}

/** From and until which hour it is day. */
export const DAYTIME = [7, 19];

export interface Average {
  value: number;
  /** Over how many days. */
  days: number;
}
export type Averages = Partial<Record<keyof Totals, Average>>;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const SAME_FEEDING_MS = 30 * MINUTE_MS;
/** Somebody then forgot "Wakker", so nobody knows how long the sleep was. */
const LONGEST_SLEEP_MS = 14 * 60 * MINUTE_MS;
/** The phone keeps this much. */
export const KEPT_MS = 14 * DAY_MS;

type Times = Pick<Entry, 'startedAt' | 'endedAt'>;
const start = (entry: Times) => Date.parse(entry.startedAt);
const end = (entry: Times) => Date.parse(entry.endedAt!);

export const newestFirst = (a: Entry, b: Entry) => start(b) - start(a) || a.id.localeCompare(b.id);

/** Whether this phone keeps the entry, by the same rule as the server. */
export const isRecent = (entry: Times, now: Date) =>
  (entry.endedAt ? end(entry) : start(entry)) >= now.getTime() - KEPT_MS;

export const isAsleep = (entry: Entry, now: Date) =>
  entry.type === 'SLAAP' && !entry.endedAt && now.getTime() - start(entry) <= LONGEST_SLEEP_MS;

/** Another kind clears what no longer fits, as on the server. */
export function merge(entry: Entry, { deleted, ...fields }: Changes): Entry {
  const changed = { ...entry, ...fields };
  if (changed.type !== 'VOEDING' || changed.detail !== 'FLES') changed.amountMl = null;
  if (changed.type !== 'SLAAP') changed.endedAt = null;
  return changed;
}

export function latest(entries: Entry[], now: Date): Latest {
  const sorted = [...entries].sort(newestFirst);
  return {
    feeding: sorted.find((entry) => entry.type === 'VOEDING'),
    nappy: sorted.find((entry) => entry.type === 'LUIER'),
    asleep: sorted.find((entry) => isAsleep(entry, now)),
    lastSleep: sorted.filter((entry) => entry.endedAt).sort((a, b) => end(b) - end(a))[0],
  };
}

/** Since midnight on this phone. Someone who was asleep before counts only from midnight. */
export function today(entries: Entry[], now: Date): Totals {
  const dayStart = midnight(isoDate(now)).getTime();
  const sleep = sleeps(entries, now).map(([from, to]) => to - Math.max(from, dayStart));
  return {
    feedings: feedingStarts(entries).filter((time) => time >= dayStart).length,
    nappies: entries.filter((entry) => entry.type === 'LUIER' && start(entry) >= dayStart).length,
    sleepMs: sleep.reduce((total, ms) => total + Math.max(0, ms), 0),
  };
}

/** Both sides, or a bottle after the breast, are one feeding. */
function feedingStarts(entries: Entry[]): number[] {
  return entries
    .filter((entry) => entry.type === 'VOEDING')
    .map(start)
    .sort((a, b) => a - b)
    .filter((time, i, times) => !i || time - times[i - 1] > SAME_FEEDING_MS);
}

/** Two people may have recorded the same sleep, so overlapping parts become one. */
function sleeps(entries: Entry[], now: Date): [number, number][] {
  const merged: [number, number][] = [];
  entries
    .filter((entry) => entry.type === 'SLAAP' && (entry.endedAt || isAsleep(entry, now)))
    .map((entry): [number, number] => [
      start(entry),
      entry.endedAt ? Math.min(end(entry), now.getTime()) : now.getTime(),
    ])
    .sort(([a], [b]) => a - b)
    .forEach(([from, to]) => {
      const last = merged.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else merged.push([from, to]);
    });
  return merged;
}

function limits(dates: Dates): [number, number] {
  const { from, to } = momentsOf(dates);
  return [from ? Date.parse(from) : -Infinity, to ? Date.parse(to) : Infinity];
}

/** Whether an entry falls in the period, by the same rule as the server. */
export function isIn(dates: Dates): (entry: Entry) => boolean {
  const [from, to] = limits(dates);
  return (entry) =>
    start(entry) < to && (start(entry) >= from || (!!entry.endedAt && end(entry) > from));
}

/** Only what falls in the period, newest first, without the days on which nothing happened. */
export function days(all: Entry[], dates: Dates, now: Date): Day[] {
  const entries = all.filter(isIn(dates));
  const found = new Map<string, Day>();
  const dayOf = (time: number) => {
    const own = isoDate(new Date(time));
    // Sleep that was already going on belongs to the first day.
    const date = dates.from && own < dates.from ? dates.from : own;
    let day = found.get(date);
    if (!day) {
      day = {
        date,
        feedings: 0,
        nappies: 0,
        sleepMs: 0,
        daytimeMs: 0,
        sleepUnknown: false,
        entries: [],
      };
      found.set(date, day);
    }
    return day;
  };
  for (const entry of [...entries].sort(newestFirst)) {
    const day = dayOf(start(entry));
    day.entries.push(entry);
    if (entry.type === 'LUIER') day.nappies++;
  }
  for (const time of feedingStarts(entries)) dayOf(time).feedings++;
  const [first, last] = limits(dates);
  const known = sleeps(entries, now);
  for (const [from, to] of known) {
    const until = Math.min(to, last);
    for (let time = Math.max(from, first); time < until;) {
      const next = Math.min(midnight(isoDate(new Date(time)), 1).getTime(), until);
      const day = dayOf(time);
      const [morning, evening] = DAYTIME.map((hour) => new Date(time).setHours(hour, 0, 0, 0));
      day.sleepMs += next - time;
      day.daytimeMs += Math.max(0, Math.min(next, evening) - Math.max(time, morning));
      time = next;
    }
  }
  for (const entry of entries) {
    if (entry.type !== 'SLAAP' || entry.endedAt || isAsleep(entry, now)) continue;
    const from = start(entry);
    // Somebody else may have recorded the same sleep with an end.
    if (known.some(([begin, until]) => begin <= from && from < until)) continue;
    for (const time of [from, from + LONGEST_SLEEP_MS]) {
      const day = found.get(isoDate(new Date(time)));
      if (day) day.sleepUnknown = true;
    }
  }
  return [...found.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Whether a day counts in the average: today is not over yet, and nothing means forgotten. */
const isCounted = (kind: Kind, now: Date) => (day: Day) =>
  day.date !== isoDate(now) && !(kind === 'sleepMs' && day.sleepUnknown) && day[kind] > 0;

/** Per kind over the days on which it was recorded: a forgotten day is not a day without. */
export function averages(days: Day[], now: Date): Averages {
  const average = (kind: keyof Totals): Average | undefined => {
    const values = days.filter(isCounted(kind, now)).map((day) => day[kind]);
    if (!values.length) return undefined;
    return { value: values.reduce((a, b) => a + b) / values.length, days: values.length };
  };
  return {
    feedings: average('feedings'),
    nappies: average('nappies'),
    sleepMs: average('sleepMs'),
  };
}

export const TYPES = { feedings: 'VOEDING', nappies: 'LUIER', sleepMs: 'SLAAP' } as const;

/** Only one kind of what happened, without the days on which it did not. */
export function onlyKind(days: Day[], kind: Kind): Day[] {
  return days
    .map((day) => ({
      ...day,
      feedings: 0,
      nappies: 0,
      sleepMs: 0,
      [kind]: day[kind],
      entries: day.entries.filter(({ type }) => type === TYPES[kind]),
    }))
    .filter((day) => day[kind] || day.entries.length);
}

export type Unit = 'dag' | 'week' | 'maand' | 'jaar';
export interface Bar {
  /** yyyy-mm-dd */
  from: string;
  /** Of that day, or the average per day. Null when nothing is known. */
  value: number | null;
  isToday: boolean;
}

/** At most 14 bars next to each other stay readable on a phone. */
const MOST_BARS = 14;

/** The first day of every bar. */
function barStarts(from: string, last: string): [Unit, string[]] {
  const starts = (count: number, start: (i: number) => string) =>
    Array.from({ length: Math.max(0, count) }, (_, i) => start(i));
  const length = Math.round((midnight(last).getTime() - midnight(from).getTime()) / DAY_MS) + 1;
  if (length <= MOST_BARS) return ['dag', starts(length, (i) => isoDate(midnight(from, i)))];
  const weeks = Math.ceil(length / 7);
  if (weeks <= MOST_BARS) return ['week', starts(weeks, (i) => isoDate(midnight(from, 7 * i)))];
  const [year, month] = from.split('-').map(Number);
  const [lastYear, lastMonth] = last.split('-').map(Number);
  const months = (lastYear - year) * 12 + lastMonth - month + 1;
  if (months <= MOST_BARS) {
    return ['maand', starts(months, (i) => isoDate(new Date(year, month - 1 + i, 1)))];
  }
  return ['jaar', starts(lastYear - year + 1, (i) => `${year + i}-01-01`)];
}

/** From the first until the last day, also the days on which nothing was recorded. */
export function bars(
  days: Day[],
  kind: Kind,
  from: string,
  to: string,
  now: Date,
): { unit: Unit; bars: Bar[] } {
  const today = isoDate(now);
  const [unit, starts] = barStarts(from, to > today ? today : to);
  return {
    unit,
    bars: starts.map((start, i) => {
      const within = days.filter(({ date }) => date >= start && !(date >= starts[i + 1]));
      const value =
        unit === 'dag' ? within[0]?.[kind] || null : (averages(within, now)[kind]?.value ?? null);
      return { from: start, value, isToday: unit === 'dag' && start === today };
    }),
  };
}

/** What a kind was made up of. Sleep is an average per day, by the same days as its average. */
export function parts(days: Day[], kind: Kind, now: Date): { name: string; value: number }[] {
  if (kind === 'sleepMs') {
    const whole = days.filter(isCounted(kind, now));
    if (!whole.length) return [];
    const average = (of: (day: Day) => number) =>
      whole.reduce((total, day) => total + of(day), 0) / whole.length;
    return [
      { name: 'Overdag', value: average((day) => day.daytimeMs) },
      { name: 'Nacht', value: average((day) => day.sleepMs - day.daytimeMs) },
    ];
  }
  const entries = days.flatMap((day) => day.entries);
  return KINDS.filter(({ type }) => type === TYPES[kind]).map(({ short, detail }) => ({
    name: short,
    value: entries.filter((entry) => entry.detail === detail).length,
  }));
}

/** The breast that was not last. */
export function nextSide(entries: Entry[]): 'LINKS' | 'RECHTS' | null {
  const last = [...entries]
    .sort(newestFirst)
    .find((entry) => entry.detail === 'LINKS' || entry.detail === 'RECHTS');
  if (!last) return null;
  return last.detail === 'LINKS' ? 'RECHTS' : 'LINKS';
}

/** At most 3 different ones, newest first. */
export function recentAmounts(entries: Entry[]): number[] {
  const amounts = [...entries].sort(newestFirst).flatMap((entry) => entry.amountMl ?? []);
  return [...new Set(amounts)].slice(0, 3);
}
