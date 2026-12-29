const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;

/** 2, 4, 8 … at most 30 seconds. */
export function retryPause(failures: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), MAX_RETRY_MS);
}
