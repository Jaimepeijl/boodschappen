import { HttpClient } from '@angular/common/http';
import { DestroyRef, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Subscription, timeout } from 'rxjs';

const TIMEOUT_MS = 5_000;
const CHECK_INTERVAL_MS = 15_000;

/** Tracks whether the server can be reached. */
@Injectable({ providedIn: 'root' })
export class StatusService {
  private readonly http = inject(HttpClient);
  private readonly _state = signal<'laden' | 'verbonden' | 'offline'>('laden');
  private request?: Subscription;
  private reportedAt = -Infinity;

  readonly state = this._state.asReadonly();

  constructor() {
    const document = inject(DOCUMENT);
    const window = document.defaultView;
    const checkIfVisible = () => {
      if (!document.hidden) this.check();
    };
    window?.addEventListener('online', checkIfVisible);
    window?.addEventListener('offline', checkIfVisible);
    document.addEventListener('visibilitychange', checkIfVisible);
    // A server that stops or returns does not trigger any browser event.
    const timer = setInterval(checkIfVisible, CHECK_INTERVAL_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window?.removeEventListener('online', checkIfVisible);
      window?.removeEventListener('offline', checkIfVisible);
      document.removeEventListener('visibilitychange', checkIfVisible);
      this.request?.unsubscribe();
    });
  }

  /**
   * Another request failed: assume there is no connection until a check succeeds. When requests
   * keep failing the timer does the checking; otherwise the app would try again without a pause.
   */
  reportFailure(): void {
    this._state.set('offline');
    if (Date.now() - this.reportedAt < CHECK_INTERVAL_MS) return;
    this.reportedAt = Date.now();
    this.check();
  }

  /** Runs when the connection comes back. Call it where `inject` is allowed. */
  onReconnect(run: () => void): void {
    let previous = untracked(this.state);
    effect(() => {
      const state = this.state();
      if (state === 'verbonden' && previous === 'offline') untracked(run);
      previous = state;
    });
  }

  check(): void {
    this.request?.unsubscribe();
    this.request = this.http
      .get('/api/status')
      .pipe(timeout(TIMEOUT_MS))
      .subscribe({
        next: () => this._state.set('verbonden'),
        error: () => this._state.set('offline'),
      });
  }
}
