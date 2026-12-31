import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Invitation, NewLink } from '../account/household';
import { errorMessage } from '../common/errors';
import { ShareLink } from '../common/share-link';
import { StatusService } from '../status/status.service';

interface Sitting {
  sitters: { id: string; displayName: string }[];
  invitations: Invitation[];
}

/** Who else may use the baby. Only for a manager, and only while the feature is on. */
@Component({
  selector: 'app-baby-sitters',
  imports: [DatePipe, ShareLink],
  template: `
    <h2>Oppas</h2>
    <p class="muted">
      Een oppas ziet en wijzigt alles van de baby, ook notities, en niets van jullie lijsten.
    </p>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    @if (sitting(); as sitting) {
      <ul class="rows">
        @for (sitter of sitting.sitters; track sitter.id) {
          <li>
            <span class="grow">{{ sitter.displayName }}</span>
            <button
              type="button"
              [attr.aria-label]="sitter.displayName + ' verwijderen'"
              (click)="remove(sitter.id)"
            >
              Verwijderen
            </button>
          </li>
        }
        @for (invitation of sitting.invitations; track invitation.id) {
          <li>
            <span class="grow">Open link, tot {{ invitation.expiresAt | date: 'd MMMM' }}</span>
            <button type="button" (click)="withdraw(invitation.id)">Intrekken</button>
          </li>
        }
      </ul>
    }
    @if (newLink(); as path) {
      <app-share-link
        [path]="path"
        explanation="Stuur deze link naar je oppas. Hij werkt één keer, 7 dagen lang."
      />
    }
    <button type="button" (click)="invite()">Oppas uitnodigen</button>
  `,
})
export class BabySitters {
  private readonly http = inject(HttpClient);
  protected readonly sitting = signal<Sitting | null>(null);
  protected readonly newLink = signal<string | null>(null);
  protected readonly error = signal('');

  constructor() {
    const load = () => void this.attempt(() => this.load());
    load();
    inject(StatusService).onReconnect(load);
  }

  private async load(): Promise<void> {
    this.sitting.set(await firstValueFrom(this.http.get<Sitting>('/api/baby/sitters')));
  }

  protected invite(): void {
    void this.attempt(async () => {
      const link = await firstValueFrom(this.http.post<NewLink>('/api/baby/invitations', null));
      this.newLink.set(link.path);
      await this.load();
    });
  }

  protected withdraw(id: string): void {
    void this.attempt(async () => {
      await firstValueFrom(this.http.delete(`/api/baby/invitations/${id}`));
      this.newLink.set(null);
      await this.load();
    });
  }

  protected remove(id: string): void {
    void this.attempt(async () => {
      await firstValueFrom(this.http.delete(`/api/baby/sitters/${id}`));
      await this.load();
    });
  }

  private async attempt(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
