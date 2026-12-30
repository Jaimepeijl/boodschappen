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

export interface Day extends Totals {
  /** yyyy-mm-dd */
  date: string;
  /** Somebody forgot "Wakker", so part of the sleep on this day is missing. */
  sleepUnknown: boolean;
  entries: Entry[];
}

export interface Average {
  value: number;
  /** Over how many days. */
  days: number;
}
export type Averages = Partial<Record<keyof Totals, Average>>;

const MINUTE_MS = 60_000;
const SAME_FEEDING_MS = 30 * MINUTE_MS;
/** Somebody then forgot "Wakker", so nobody knows how long the sleep was. */
const LONGEST_SLEEP_MS = 14 * 60 * MINUTE_MS;
/** The phone keeps this much. */
export const KEPT_MS = 14 * 24 * 60 * MINUTE_MS;

const start = (entry: Entry) => Date.parse(entry.startedAt);
const end = (entry: Entry) => Date.parse(entry.endedAt!);

export const newestFirst = (a: Entry, b: Entry) => start(b) - start(a) || a.id.localeCompare(b.id);

/** Whether this phone keeps the entry, by the same rule as the server. */
export const isRecent = (entry: Entry, now: Date) =>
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

/** Newest first, without the days on which nothing happened. */
export function days(entries: Entry[], dates: Dates, now: Date): Day[] {
  const found = new Map<string, Day>();
  const dayOf = (time: number) => {
    const own = isoDate(new Date(time));
    // Sleep that was already going on belongs to the first day.
    const date = dates.from && own < dates.from ? dates.from : own;
    let day = found.get(date);
    if (!day) {
      day = { date, feedings: 0, nappies: 0, sleepMs: 0, sleepUnknown: false, entries: [] };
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
      dayOf(time).sleepMs += next - time;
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

/** Per kind over the days on which it was recorded: a forgotten day is not a day without. */
export function averages(days: Day[], now: Date): Averages {
  const today = isoDate(now);
  const average = (kind: keyof Totals): Average | undefined => {
    const values = days
      .filter(({ date, sleepUnknown }) => date !== today && !(kind === 'sleepMs' && sleepUnknown))
      .flatMap((day) => day[kind] || []);
    if (!values.length) return undefined;
    return { value: values.reduce((a, b) => a + b) / values.length, days: values.length };
  };
  return {
    feedings: average('feedings'),
    nappies: average('nappies'),
    sleepMs: average('sleepMs'),
  };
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
