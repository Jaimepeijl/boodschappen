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
