import { Component, computed, inject, signal } from '@angular/core';
import { SessionService } from '../account/session.service';
import { errorMessage } from '../common/errors';
import { Toast, ToastService } from '../common/toast';
import { ListStore } from '../lists/list.store';
import { BabySitters } from './baby-sitters';
import { BabyStore } from './baby.store';

/** Turns the feature on or off for the whole household. Only for a manager. */
@Component({
  selector: 'app-baby-settings',
  imports: [BabySitters, Toast],
  template: `
    <h1>Baby</h1>
    @if (isManager()) {
      <label class="check">
        <input
          #box
          type="checkbox"
          name="babyEnabled"
          [checked]="own()?.enabled ?? naming()"
          [disabled]="saving()"
          (change)="toggle(box)"
        />
        Baby bijhouden
      </label>
      @if (own(); as baby) {
        @if (baby.enabled) {
          <label>
            Naam van de baby
            <input
              #name
              name="babyName"
              maxlength="40"
              autocomplete="off"
              [value]="baby.name"
              (change)="rename(name, baby.name)"
            />
          </label>
        }
      } @else if (naming()) {
        <form (submit)="start($event, newName.value)">
          <label>
            Naam van de baby
            <input #newName name="babyName" maxlength="40" autocomplete="off" required />
          </label>
          <button class="primary" [disabled]="saving()">Beginnen</button>
        </form>
      }
      <p class="muted">Uitzetten verbergt de baby. Alles wat is bijgehouden, blijft bewaard.</p>
      @if (own()?.enabled) {
        <app-baby-sitters />
      }
    } @else {
      <p>Alleen een beheerder van een huishouden kan dit instellen.</p>
    }
    <app-toast />
  `,
})
export class BabySettings {
  private readonly store = inject(BabyStore);
  protected readonly isManager = inject(SessionService).isManager;
  /** Not the baby of another household that this manager sits for. */
  protected readonly own = computed(() => {
    const baby = this.store.baby();
    return baby?.sitter ? null : baby;
  });
  private readonly toasts = inject(ToastService);
  /** The first time only the name is missing. */
  protected readonly naming = signal(false);
  protected readonly saving = signal(false);

  constructor() {
    // Opens the storage of the user, also for the baby.
    inject(ListStore);
  }

  protected async toggle(box: HTMLInputElement): Promise<void> {
    const baby = this.own();
    if (!baby) this.naming.set(box.checked);
    else if (!(await this.save(baby.name, box.checked))) box.checked = baby.enabled;
  }

  protected async start(event: Event, name: string): Promise<void> {
    event.preventDefault();
    if (name.trim() && (await this.save(name.trim(), true))) this.naming.set(false);
  }

  /** After a failure the field shows again what is really saved. */
  protected async rename(field: HTMLInputElement, current: string): Promise<void> {
    const name = field.value.trim();
    field.value = name || current;
    if (!name || name === current) return;
    if (!(await this.save(name, true))) field.value = current;
  }

  private async save(name: string, enabled: boolean): Promise<boolean> {
    if (this.saving()) return false;
    this.saving.set(true);
    try {
      await this.store.configure(name, enabled);
      return true;
    } catch (error) {
      this.toasts.show(errorMessage(error));
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
