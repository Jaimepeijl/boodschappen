import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { SessionService } from '../account/session.service';
import { rememberStore, storedStore } from '../common/storage';

/** The supermarket this phone is in, for all grocery lists. It never changes someone else's list. */
@Injectable({ providedIn: 'root' })
export class StoreChoice {
  private readonly session = inject(SessionService);
  private readonly userId = computed(() => this.session.user()?.id);
  /** Logging out clears what the phone remembers. */
  private readonly _id = linkedSignal({ source: this.userId, computation: () => storedStore() });
  /** The store may be deleted in the meantime. */
  readonly id = this._id.asReadonly();

  choose(id: string | null): void {
    this._id.set(id);
    rememberStore(id);
  }
}
