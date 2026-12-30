import type { User } from '../account/session.service';

const LAST_LIST = 'laatste-lijst';

/** The phone may block storage; the app then simply starts with the overview. */
export function lastList(): string | null {
  try {
    return localStorage.getItem(LAST_LIST);
  } catch {
    return null;
  }
}

export function rememberLastList(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_LIST, id);
    else localStorage.removeItem(LAST_LIST);
  } catch {
    // Not important enough to bother anyone.
  }
}

const SOMEDAY = 'ooit-open';

export function isSomedayOpen(): boolean {
  try {
    return localStorage.getItem(SOMEDAY) === 'ja';
  } catch {
    return false;
  }
}

export function rememberSomedayOpen(open: boolean): void {
  try {
    if (open) localStorage.setItem(SOMEDAY, 'ja');
    else localStorage.removeItem(SOMEDAY);
  } catch {
    // It then starts closed.
  }
}

export const USER_KEY = 'gebruiker';

/** Who used the app last, to open it without a connection. */
export function storedUser(): User | undefined {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as User | null;
    return typeof user?.id === 'string' ? user : undefined;
  } catch {
    return undefined;
  }
}

export function rememberUser(user: User | null): void {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // The app then only opens with a connection.
  }
}
