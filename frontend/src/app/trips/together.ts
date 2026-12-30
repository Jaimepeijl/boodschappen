import { Component, computed, inject, input } from '@angular/core';
import { SessionService } from '../account/session.service';
import { Icon } from '../common/icon';
import { Person, Trip, TripStore } from './trip.store';

/** Who came along on a trip. Every tap is saved at once. */
@Component({
  selector: 'app-together',
  imports: [Icon],
  template: `
    @if (trip().buyers.length === 1) {
      <button
        type="button"
        [attr.aria-pressed]="trip().answered && !trip().companions.length"
        (click)="alone()"
      >
        Alleen
      </button>
    }
    @for (person of present(); track person.id) {
      <span class="chosen"><app-icon name="vink" />{{ person.name }}</span>
    }
    @for (person of trip().candidates; track person.id) {
      <button type="button" [attr.aria-pressed]="isChosen(person)" (click)="toggle(person)">
        {{ person.name }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    button,
    .chosen {
      min-height: 48px;
      border: 2px solid var(--color-border);
      border-radius: 24px;
      background: var(--color-surface);
      overflow-wrap: anywhere;
    }
    .chosen {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 16px 4px 12px;
      border-color: transparent;
      background: none;
      font-weight: 600;
    }
    button[aria-pressed='true'] {
      border-color: var(--color-moss);
      background: var(--color-moss);
      color: var(--color-page);
    }
  `,
})
export class Together {
  readonly trip = input.required<Trip>();
  /** After "Alleen" there is nothing left to choose. */
  readonly closeWhenAlone = input(false);
  private readonly store = inject(TripStore);
  private readonly session = inject(SessionService);

  /** They bought something, so there is no doubt. */
  protected readonly present = computed(() =>
    this.trip().buyers.filter(({ id }) => id !== this.session.user()?.id),
  );

  protected isChosen(person: Person): boolean {
    return this.trip().companions.some(({ id }) => id === person.id);
  }

  protected toggle(person: Person): void {
    const others = this.trip()
      .companions.map(({ id }) => id)
      .filter((id) => id !== person.id);
    void this.store.answer(this.trip(), this.isChosen(person) ? others : [...others, person.id]);
  }

  protected alone(): void {
    void this.store.answer(this.trip(), [], this.closeWhenAlone());
  }
}
