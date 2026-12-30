import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { LocalDb } from './local-db';
import { Unsent } from './unsent';

const MINUTE_MS = 60_000;
const RELOADED_AT = 'herladen';

export const RELOAD = new InjectionToken<() => void>('RELOAD', {
  factory: () => {
    const { location } = inject(DOCUMENT);
    return () => location.reload();
  },
});

/**
 * Loads a new version when nobody notices: before the first touch after opening the app or
 * returning to it. A phone keeps an installed app open for weeks, so it would otherwise stay old.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly document = inject(DOCUMENT);
  private readonly updates = inject(SwUpdate);
  private readonly unsent = inject(Unsent);
  private readonly db = inject(LocalDb);
  private readonly reload = inject(RELOAD);
  private ready = false;
  private touched = false;
  private checkedAt = Date.now();

  constructor() {
    if (!this.updates.isEnabled) return;
    const document = this.document;
    const listening = new AbortController();
    inject(DestroyRef).onDestroy(() => listening.abort());
    for (const event of ['pointerdown', 'keydown', 'input']) {
      document.addEventListener(event, () => (this.touched = true), {
        capture: true,
        passive: true,
        signal: listening.signal,
      });
    }
    const returned = () => {
      if (!document.hidden) this.returned();
    };
    document.addEventListener('visibilitychange', returned, { signal: listening.signal });
    this.updates.versionUpdates.pipe(takeUntilDestroyed()).subscribe(({ type }) => {
      if (type !== 'VERSION_READY') return;
      this.ready = true;
      void this.reloadIfUntouched();
    });
    // The browser threw away part of this version, so the app may already be broken.
    this.updates.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => {
      void this.reloadSafely(() => true);
    });
  }

  private returned(): void {
    this.touched = false;
    if (this.ready) void this.reloadIfUntouched();
    else if (Date.now() - this.checkedAt >= MINUTE_MS) {
      this.checkedAt = Date.now();
      this.updates.checkForUpdate().catch(() => undefined);
    }
  }

  private reloadIfUntouched(): Promise<void> {
    return this.reloadSafely(() => !this.touched && !this.typing());
  }

  /** Half a word in a field is not saved anywhere yet. */
  private typing(): boolean {
    const field = this.document.activeElement;
    return (
      (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
      field.value !== ''
    );
  }

  private async reloadSafely(allowed: () => boolean): Promise<void> {
    await this.unsent.saved();
    const lost = !this.db.persistent() && this.unsent.count() > 0;
    if (allowed() && !lost && firstThisMinute()) this.reload();
  }
}

/** A version that stays broken must not reload forever. */
function firstThisMinute(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < MINUTE_MS) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
