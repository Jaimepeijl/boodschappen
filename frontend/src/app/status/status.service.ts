import { HttpClient } from '@angular/common/http';
import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { Subscription, timeout } from 'rxjs';

interface StatusResponse {
  version: string;
  installedAt: string;
}

const TIMEOUT_MS = 5_000;
const CHECK_INTERVAL_MS = 15_000;

/** Tracks whether the server can be reached. */
@Injectable({ providedIn: 'root' })
export class StatusService {
  private readonly http = inject(HttpClient);
  private readonly _state = signal<'laden' | 'verbonden' | 'offline'>('laden');
  private readonly _version = signal<string | null>(null);
  private request?: Subscription;

  readonly state = this._state.asReadonly();
  readonly version = this._version.asReadonly();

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

  check(): void {
    this.request?.unsubscribe();
    this.request = this.http
      .get<StatusResponse>('/api/status')
      .pipe(timeout(TIMEOUT_MS))
      .subscribe({
        next: ({ version }) => {
          this._version.set(version);
          this._state.set('verbonden');
        },
        error: () => this._state.set('offline'),
      });
  }
}
