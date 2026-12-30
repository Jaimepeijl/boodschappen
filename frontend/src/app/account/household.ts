import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorCode, errorMessage } from '../common/errors';
import { Icon } from '../common/icon';
import { ShareLink } from '../common/share-link';
import { Sheet } from '../common/sheet';
import { Toast, ToastService } from '../common/toast';
import { ChangeQueue } from '../lists/change-queue';
import { ListStore } from '../lists/list.store';
import { StatusService } from '../status/status.service';
import { InstallCard } from './install';
import { SessionService } from './session.service';

interface Member {
  id: string;
  username: string;
  displayName: string;
  role: 'BEHEERDER' | 'LID';
}
interface Household {
  name: string;
  members: Member[];
}
export interface Invitation {
  id: string;
  role: 'BEWERKEN' | 'BEKIJKEN' | null;
  expiresAt: string;
}
export interface NewLink {
  path: string;
  expiresAt: string;
}

@Component({
  selector: 'app-household',
  imports: [DatePipe, Icon, InstallCard, RouterLink, ShareLink, Sheet, Toast],
  templateUrl: './household.html',
})
export class HouseholdPage {
  protected readonly session = inject(SessionService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly lists = inject(ListStore);
  private readonly queue = inject(ChangeQueue);
  protected readonly household = signal<Household | null>(null);
  protected readonly invitations = signal<Invitation[]>([]);
  protected readonly newLink = signal<string | null>(null);
  protected readonly managed = signal<Member | null>(null);
  protected readonly resetLink = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly loggingOut = signal(false);
  protected readonly unsent = computed(() => this.queue.pending().length);
  protected readonly error = signal('');
  protected readonly savingPassword = signal(false);
  protected readonly passwordError = signal('');
  protected readonly isManager = computed(
    () => this.session.user()?.household?.role === 'BEHEERDER',
  );

  constructor() {
    void this.load();
    inject(StatusService).onReconnect(() => void this.load());
  }

  protected async load(): Promise<void> {
    this.error.set('');
    try {
      await this.session.ensureLoaded();
      if (!this.session.user()?.household) return;
      const [household] = await Promise.all([
        firstValueFrom(this.http.get<Household>('/api/household')),
        this.isManager() ? this.loadInvitations() : undefined,
      ]);
      this.household.set(household);
    } catch (error) {
      if (errorCode(error) === 'NOT_FOUND') {
        // Removed from the household: only the account is left.
        this.household.set(null);
        await this.session.load().catch(() => undefined);
        return;
      }
      this.error.set(errorMessage(error));
    }
  }

  private async loadInvitations(): Promise<void> {
    this.invitations.set(
      await firstValueFrom(this.http.get<Invitation[]>('/api/household/invitations')),
    );
  }

  /** After a failure the field shows again what is really saved. */
  protected rename(field: HTMLInputElement, current: string): Promise<void> {
    const name = field.value.trim();
    field.value = name || current;
    if (!name || name === current) return Promise.resolve();
    return this.attempt(async () => {
      try {
        await firstValueFrom(this.http.patch('/api/household', { name }));
      } catch (error) {
        field.value = current;
        throw error;
      }
      await this.load();
    });
  }

  protected invite(): Promise<void> {
    return this.attempt(async () => {
      this.newLink.set(
        (await firstValueFrom(this.http.post<NewLink>('/api/household/invitations', null))).path,
      );
      await this.loadInvitations();
    });
  }

  protected withdraw(id: string): Promise<void> {
    return this.attempt(async () => {
      await firstValueFrom(this.http.delete(`/api/household/invitations/${id}`));
      this.newLink.set(null);
      await this.loadInvitations();
    });
  }

  protected manage(member: Member | null): void {
    this.managed.set(member);
    this.resetLink.set(null);
    this.confirming.set(false);
  }

  protected createResetLink(member: Member): Promise<void> {
    return this.attempt(async () => {
      const link = await firstValueFrom(
        this.http.post<NewLink>(`/api/household/members/${member.id}/reset-link`, null),
      );
      this.resetLink.set(link.path);
    });
  }

  protected remove(member: Member): Promise<void> {
    return this.attempt(async () => {
      await firstValueFrom(this.http.delete(`/api/household/members/${member.id}`));
      this.manage(null);
      await this.load();
    });
  }

  protected async changePassword(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (this.savingPassword()) return;
    this.passwordError.set('');
    this.savingPassword.set(true);
    try {
      await firstValueFrom(
        this.http.post('/api/account/password', Object.fromEntries(new FormData(form))),
      );
      form.reset();
      this.toasts.show('Je wachtwoord is veranderd. Andere apparaten zijn uitgelogd.');
    } catch (error) {
      this.passwordError.set(errorMessage(error));
    } finally {
      this.savingPassword.set(false);
    }
  }

  /** Asks first when changes would be lost. */
  protected logout(sure = false): Promise<void> {
    this.loggingOut.set(!sure && this.unsent() > 0);
    if (this.loggingOut()) return Promise.resolve();
    return this.attempt(async () => {
      await this.session.logout();
      await this.lists.forget();
      await this.router.navigateByUrl('/inloggen');
    });
  }

  private async attempt(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.toasts.show(errorMessage(error));
    }
  }
}
