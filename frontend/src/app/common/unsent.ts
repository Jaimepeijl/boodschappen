import { computed, inject, Injectable } from '@angular/core';
import { BabyStore } from '../baby/baby.store';
import { ChangeQueue } from '../lists/change-queue';

/** Everything on this phone that the server does not have yet, of the lists and the baby together. */
@Injectable({ providedIn: 'root' })
export class Unsent {
  private readonly queue = inject(ChangeQueue);
  private readonly baby = inject(BabyStore);

  /** All of it, also what is being sent right now. */
  readonly count = computed(() => this.queue.pending().length + this.baby.pending().length);
  /** Only what waits for the connection. */
  readonly waiting = computed(() => this.queue.unsent() + this.baby.unsent());

  /** Resolves when all of it is stored on this phone. */
  async saved(): Promise<void> {
    await Promise.all([this.queue.saved(), this.baby.saved()]);
  }
}
