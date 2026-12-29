import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { rememberLastList } from '../common/storage';

export interface User {
  id: string;
  username: string;
  displayName: string;
  household: { id: string; name: string; role: 'BEHEERDER' | 'LID' } | null;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly _user = signal<User | null | undefined>(undefined);
  private loading?: Promise<void>;

  /** Undefined as long as the server has not answered, for example without a connection. */
  readonly user = this._user.asReadonly();

  /** Also refreshes the cookie that every change needs. */
  load(): Promise<void> {
    this.loading ??= firstValueFrom(this.http.get<{ user: User | null }>('/api/session'))
      .then(({ user }) => this._user.set(user))
      .finally(() => (this.loading = undefined));
    return this.loading;
  }

  /** Only asks the server when it is not known yet who is logged in. */
  async ensureLoaded(): Promise<void> {
    if (this.user() === undefined) await this.load();
  }

  async login(username: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/login', { username, password }));
    await this.load();
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/logout', null));
    rememberLastList(null);
    this.forget();
  }

  forget(): void {
    this._user.set(null);
  }
}
