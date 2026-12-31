import type { User } from '../account/session.service';

const LAST_LIST = 'laatste-lijst';
const LAST_SCREEN = 'laatste-scherm';
const START_SCREEN = 'startscherm';
const STORE = 'supermarkt';
const DISMISSED_TRIP = 'samen-gesloten';
const SOMEDAY = 'ooit-open';
const VIEW = 'weergave';
const COMPACT = 'balken-ingeklapt';
/** Logging out clears all of these. */
const PERIOD_KEYS = ['baby-periode'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];
const INSTALL_OFFER = 'installeren-gesloten';
export const USER_KEY = 'gebruiker';

/** The phone may block storage; the app then simply starts without what it remembered. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Not important enough to bother anyone.
  }
}

export const lastList = () => read(LAST_LIST);
export const rememberLastList = (id: string | null) => write(LAST_LIST, id);

/** Whether the app starts with the baby. Set it only when somebody opens a page. */
export const isBabyOpen = () => read(LAST_SCREEN) === 'baby';
export const rememberBabyOpen = (open: boolean) => write(LAST_SCREEN, open ? 'baby' : null);

/** Where somebody wants this phone to start. Null: where they were last. */
export type StartScreen = 'baby' | 'tochten' | `lijst/${string}`;
export const startScreen = () => read(START_SCREEN) as StartScreen | null;
export const rememberStartScreen = (screen: StartScreen | null) => write(START_SCREEN, screen);
/** The list with which this phone always starts, if that was chosen. */
export const startList = (screen = startScreen()) =>
  screen?.startsWith('lijst/') ? screen.slice('lijst/'.length) : null;

export const storedStore = () => read(STORE);
export const rememberStore = (id: string | null) => write(STORE, id);

/** The trip about which this phone should not ask again. */
export const dismissedTrip = () => read(DISMISSED_TRIP);
export const rememberDismissedTrip = (id: string) => write(DISMISSED_TRIP, id);

export const isSomedayOpen = () => read(SOMEDAY) === 'ja';
export const rememberSomedayOpen = (open: boolean) => write(SOMEDAY, open ? 'ja' : null);

/** Whether lists show their products as cards instead of rows. */
export const isCardView = () => read(VIEW) === 'kaarten';
export const rememberCardView = (cards: boolean) => write(VIEW, cards ? 'kaarten' : null);

/** Whether lists hide the bars of the app, to show more products. */
export const isCompact = () => read(COMPACT) === 'ja';
export const rememberCompact = (compact: boolean) => write(COMPACT, compact ? 'ja' : null);

/** The period somebody looked at last, for every overview under its own key. */
export const storedPeriod = (key: PeriodKey) => read(key);
export const rememberPeriod = (key: PeriodKey, period: string | null) => write(key, period);

/** About this phone, not about the user: logging out does not bring the offer back. */
export const installOfferClosed = () => read(INSTALL_OFFER) === 'ja';
export const rememberInstallOfferClosed = () => write(INSTALL_OFFER, 'ja');

/** After logging out the next user starts without the choices of this one. */
export function forgetChoices(): void {
  const keys = [
    LAST_LIST,
    LAST_SCREEN,
    START_SCREEN,
    STORE,
    DISMISSED_TRIP,
    SOMEDAY,
    VIEW,
    COMPACT,
    ...PERIOD_KEYS,
  ];
  for (const key of keys) write(key, null);
}

/** Who used the app last, to open it without a connection. */
export function storedUser(): User | undefined {
  try {
    const user = JSON.parse(read(USER_KEY) ?? 'null') as User | null;
    return typeof user?.id === 'string' ? user : undefined;
  } catch {
    return undefined;
  }
}

export const rememberUser = (user: User | null) => write(USER_KEY, user && JSON.stringify(user));

/** The page with which the app starts, and to which the logo leads. */
export function startUrl(): string {
  const choice = startScreen();
  if (choice === 'baby') return '/baby';
  if (choice === 'tochten' && storedUser()?.household) return '/tochten';
  const list = startList(choice);
  if (list) return `/lijsten/${list}`;
  if (!choice && isBabyOpen()) return '/baby';
  return lastListUrl();
}

export function lastListUrl(): string {
  const id = lastList();
  return id ? `/lijsten/${id}` : '/lijsten';
}
