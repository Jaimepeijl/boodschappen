import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { forgetChoices, rememberUser, storedUser, USER_KEY } from '../common/storage';
import { StatusService } from '../status/status.service';

export interface User {
  id: string;
  username: string;
  displayName: string;
  household: { id: string; name: string; role: 'BEHEERDER' | 'LID' } | null;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly status = inject(StatusService);
  private readonly _user = signal<User | null | undefined>(storedUser());
  private readonly _confirmed = signal(false);
  private loading?: Promise<void>;

  /**
   * Starts with the last known user, so the app opens without a connection. Undefined when nobody
   * is known and the server has not answered yet.
   */
  readonly user = this._user.asReadonly();
  /** The server has said who is logged in. */
  readonly confirmed = this._confirmed.asReadonly();
  /** The only user in whose name something may be sent. */
  readonly confirmedId = computed(() => (this.confirmed() ? this.user()?.id : undefined));

  /** Of the own household. */
  readonly isManager = computed(() => this.user()?.household?.role === 'BEHEERDER');

  constructor() {
    this.status.onReconnect(() => {
      if (!this.confirmed()) this.loadQuietly();
    });
    // Another tab logged in or out; both share one cookie.
    fromEvent<StorageEvent>(window, 'storage')
      .pipe(takeUntilDestroyed())
      .subscribe(({ key }) => {
        if (key === USER_KEY) this.loadQuietly();
      });
  }

  /** Also refreshes the cookie that every change needs. */
  load(): Promise<void> {
    this.loading ??= firstValueFrom(this.http.get<{ user: User | null }>('/api/session'))
      .then(({ user }) => {
        this._confirmed.set(true);
        if (!user && this.user()) this.expired();
        else this.set(user);
      })
      .finally(() => (this.loading = undefined));
    return this.loading;
  }

  /** Only waits for the server when it is not known at all who is logged in. */
  async ensureLoaded(): Promise<void> {
    if (this.confirmed()) return;
    if (this.user()) this.loadQuietly();
    else await this.load();
  }

  async login(username: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/login', { username, password }));
    await this.load();
    // Asks the browser not to clear the lists when space runs out.
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/logout', null));
    forgetChoices();
    this.forget();
  }

  forget(): void {
    this.set(null);
  }

  /** To the login screen, and back to the same page afterwards. */
  expired(): void {
    this.forget();
    const url = (this.router.currentNavigation()?.finalUrl ?? this.router.url).toString();
    if (url.startsWith('/inloggen') || url.startsWith('/welkom')) return;
    void this.router.navigate(['/inloggen'], { queryParams: { terug: url } });
  }

  private set(user: User | null): void {
    this._user.set(user);
    rememberUser(user);
  }

  private loadQuietly(): void {
    this.load().catch(() => undefined);
  }
}
