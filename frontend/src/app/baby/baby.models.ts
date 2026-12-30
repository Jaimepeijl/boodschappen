export interface Baby {
  id: string;
  name: string;
  enabled: boolean;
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

const MINUTE_MS = 60_000;
const SAME_FEEDING_MS = 30 * MINUTE_MS;
/** Somebody then forgot "Wakker", so nobody knows how long the sleep was. */
const LONGEST_SLEEP_MS = 14 * 60 * MINUTE_MS;
const KEPT_MS = 14 * 24 * 60 * MINUTE_MS;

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
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return {
    feedings: feedingStarts(entries).filter((time) => time >= midnight).length,
    nappies: entries.filter((entry) => entry.type === 'LUIER' && start(entry) >= midnight).length,
    sleepMs: sleepBetween(entries, midnight, now.getTime(), now),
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

/** Two people may have recorded the same sleep, so overlapping parts count once. */
function sleepBetween(entries: Entry[], from: number, to: number, now: Date): number {
  const periods = entries
    .filter((entry) => entry.type === 'SLAAP' && (entry.endedAt || isAsleep(entry, now)))
    .map((entry) => [start(entry), entry.endedAt ? end(entry) : now.getTime()])
    .sort(([a], [b]) => a - b);
  let total = 0;
  let counted = from;
  for (const [begin, finish] of periods) {
    const until = Math.min(finish, to);
    total += Math.max(0, until - Math.max(begin, counted));
    counted = Math.max(counted, until);
  }
  return total;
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
