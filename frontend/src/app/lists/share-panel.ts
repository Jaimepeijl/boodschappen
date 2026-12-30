import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Invitation, NewLink } from '../account/household';
import { errorMessage } from '../common/errors';
import { ShareLink } from '../common/share-link';
import { ShoppingList } from './list.models';
import { ListStore } from './list.store';

type GuestRole = 'BEWERKEN' | 'BEKIJKEN';

interface Guest {
  id: string;
  displayName: string;
  role: GuestRole;
}

interface Sharing {
  sharedWithHousehold: boolean;
  /** Names of the others in the household who can use the list. */
  household: string[];
  members: Guest[];
  invitations: Invitation[];
}

@Component({
  selector: 'app-share-panel',
  imports: [DatePipe, ShareLink],
  template: `
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    <label
      >Naam
      <input #name name="listName" maxlength="60" [value]="list().name" (change)="rename(name)"
    /></label>
    @if (sharing(); as sharing) {
      <label class="check"
        ><input
          #shared
          name="shared"
          type="checkbox"
          [checked]="sharing.sharedWithHousehold"
          (change)="share(shared)"
        />
        Delen met je huishouden</label
      >
      @if (sharing.sharedWithHousehold) {
        @if (sharing.household.length) {
          <ul class="rows" aria-label="Huisgenoten">
            @for (name of sharing.household; track $index) {
              <li>{{ name }}</li>
            }
          </ul>
        } @else {
          <p class="muted">Er zit nog niemand anders in je huishouden.</p>
        }
      }
      <h3>Buiten je huishouden</h3>
      <ul class="rows">
        @for (member of sharing.members; track member.id) {
          <li>
            <span class="grow">{{ member.displayName }}</span>
            <select
              #role
              [attr.aria-label]="'Rechten van ' + member.displayName"
              (change)="changeRole(member, role)"
            >
              <option value="BEWERKEN" [selected]="member.role === 'BEWERKEN'">Bewerken</option>
              <option value="BEKIJKEN" [selected]="member.role === 'BEKIJKEN'">Bekijken</option>
            </select>
            <button
              type="button"
              [attr.aria-label]="member.displayName + ' verwijderen'"
              (click)="remove(member.id)"
            >
              Verwijderen
            </button>
          </li>
        }
        @for (invitation of sharing.invitations; track invitation.id) {
          <li>
            <span class="grow"
              >Open link om te {{ invitation.role === 'BEWERKEN' ? 'bewerken' : 'bekijken' }}, tot
              {{ invitation.expiresAt | date: 'd MMMM' }}</span
            >
            <button type="button" (click)="withdraw(invitation.id)">Intrekken</button>
          </li>
        }
      </ul>
      @if (newLink(); as path) {
        <app-share-link
          [path]="path"
          explanation="Stuur deze link naar één persoon. Hij werkt één keer, 7 dagen lang."
        />
      }
      <div class="actions">
        <button type="button" (click)="invite('BEWERKEN')">Link om te bewerken</button>
        <button type="button" (click)="invite('BEKIJKEN')">Link om te bekijken</button>
      </div>
    }
    <hr />
    @if (confirming()) {
      <p>De lijst verdwijnt voor iedereen. Dit kun je niet ongedaan maken.</p>
      <button type="button" class="danger" (click)="deleteList()">Ja, verwijderen</button>
    } @else {
      <button type="button" (click)="confirming.set(true)">Lijst verwijderen</button>
    }
  `,
})
export class SharePanel implements OnInit {
  readonly list = input.required<ShoppingList>();
  private readonly http = inject(HttpClient);
  private readonly store = inject(ListStore);
  protected readonly sharing = signal<Sharing | null>(null);
  protected readonly newLink = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly error = signal('');

  ngOnInit(): void {
    void this.attempt(() => this.load());
  }

  private get url(): string {
    return `/api/lists/${this.list().id}`;
  }

  private async load(): Promise<void> {
    this.sharing.set(await firstValueFrom(this.http.get<Sharing>(`${this.url}/members`)));
  }

  protected rename(field: HTMLInputElement): void {
    void this.attempt(async () => {
      await this.save(this.url, { name: field.value }, () => (field.value = this.list().name));
      this.store.renamed(field.value.trim());
    });
  }

  protected share(box: HTMLInputElement): void {
    void this.attempt(async () => {
      await this.save(
        this.url,
        { sharedWithHousehold: box.checked },
        () => (box.checked = !box.checked),
      );
      await this.load();
    });
  }

  /** After a failure the control shows again what is really saved. */
  private async save(url: string, change: object, restore: () => void): Promise<void> {
    try {
      await firstValueFrom(this.http.patch(url, change));
    } catch (error) {
      restore();
      throw error;
    }
  }

  protected invite(role: GuestRole): void {
    void this.attempt(async () => {
      this.newLink.set(
        (await firstValueFrom(this.http.post<NewLink>(`${this.url}/invitations`, { role }))).path,
      );
      await this.load();
    });
  }

  protected withdraw(id: string): void {
    void this.attempt(async () => {
      await firstValueFrom(this.http.delete(`${this.url}/invitations/${id}`));
      this.newLink.set(null);
      await this.load();
    });
  }

  protected changeRole(member: Guest, choice: HTMLSelectElement): void {
    void this.attempt(async () => {
      await this.save(
        `${this.url}/members/${member.id}`,
        { role: choice.value },
        () => (choice.value = member.role),
      );
      await this.load();
    });
  }

  protected remove(id: string): void {
    void this.attempt(async () => {
      await firstValueFrom(this.http.delete(`${this.url}/members/${id}`));
      await this.load();
    });
  }

  protected deleteList(): void {
    void this.attempt(async () => {
      await firstValueFrom(this.http.delete(this.url));
      this.store.leave(this.list().id, 'De lijst is verwijderd.');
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
