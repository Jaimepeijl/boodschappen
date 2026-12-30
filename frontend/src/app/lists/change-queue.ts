import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../account/session.service';
import { errorCode, isConnectionError } from '../common/errors';
import { LocalDb } from '../common/local-db';
import { retryPause } from '../common/retry';
import { StatusService } from '../status/status.service';
import { Item, Operation, Pending } from './list.models';

export interface Answer {
  revision: number;
  item: Item;
  deleted: boolean;
}

export interface QueueListener {
  confirmed(pending: Pending, answer: Answer): void;
  /** Sending continues afterwards. */
  refused(pending: Pending, error: unknown): Promise<void>;
  /** Everything is sent, or the connection was lost. */
  finished(): void;
}

/**
 * Changes that the server has not confirmed yet. They are kept on the phone and sent one by one,
 * in order. A change keeps the same ID until the server has answered, so it is never lost or
 * applied twice, also when the app closes or is open in two tabs.
 */
@Injectable({ providedIn: 'root' })
export class ChangeQueue {
  private readonly http = inject(HttpClient);
  private readonly db = inject(LocalDb);
  private readonly session = inject(SessionService);
  private readonly status = inject(StatusService);

  private readonly _pending = signal<Pending[]>([]);
  private readonly failures = signal(0);
  private owner = '';
  private sending = false;
  private saving: Promise<void> = Promise.resolve();
  private retry?: ReturnType<typeof setTimeout>;

  listener?: QueueListener;
  readonly pending = this._pending.asReadonly();
  /** Changes that are waiting for the connection; normally sending takes only a moment. */
  readonly unsent = computed(() =>
    this.failures() || this.status.state() === 'offline' ? this._pending().length : 0,
  );

  /** Changes of one person are never sent in the name of another. */
  restore(owner: string, queue: Pending[]): void {
    clearTimeout(this.retry);
    this.owner = owner;
    this.failures.set(0);
    this._pending.set(queue);
  }

  add(listId: string, operation: Operation, extra: Pick<Pending, 'item' | 'remember'> = {}): void {
    const order = (this._pending().at(-1)?.order ?? 0) + 1;
    const pending: Pending = { order, listId, operation, ...extra };
    this._pending.update((queue) => [...queue, pending]);
    this.save([pending]);
    // While waiting for the connection, the retry sends this change too.
    if (!this.failures()) void this.send();
  }

  removeList(listId: string): void {
    this.drop((pending) => pending.listId === listId);
  }

  /** Resolves when every change so far is on this phone. */
  async saved(): Promise<void> {
    await this.saving;
  }

  async send(): Promise<void> {
    if (this.sending || !this._pending().length || !this.mayBeSent()) return;
    this.sending = true;
    clearTimeout(this.retry);
    try {
      for (;;) {
        await this.saving;
        const next = this._pending()[0];
        if (!next || !this.mayBeSent() || !(await this.sendOne(next))) break;
      }
    } finally {
      this.sending = false;
    }
    this.listener?.finished();
  }

  private mayBeSent(): boolean {
    return this.session.confirmedId() === this.owner;
  }

  private async sendOne(pending: Pending): Promise<boolean> {
    const owner = this.owner;
    try {
      const answer = await firstValueFrom(
        this.http.post<Answer>(`/api/lists/${pending.listId}/operations`, pending.operation),
      );
      this.failures.set(0);
      if (owner !== this.owner) return true;
      this.listener?.confirmed(pending, answer);
      this.confirm(pending, answer.item);
      return true;
    } catch (error) {
      if (owner !== this.owner) return true;
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      // Kept for when the owner logs in again.
      if (errorCode(error) === 'USER_CHANGED') return false;
      if (errorCode(error) || status === 400) {
        this.refuse(pending);
        await this.listener?.refused(pending, error);
        return true;
      }
      // Logged out: the queue continues after logging in again.
      if (status === 401) return false;
      this.failures.update((count) => count + 1);
      // Without a connection, ListStore sends again as soon as it returns.
      if (!isConnectionError(error)) {
        // Without a code, 403 means that the cookie for changes is missing.
        if (status === 403) await this.session.load().catch(() => undefined);
        this.sendLater();
      }
      return false;
    }
  }

  private confirm(done: Pending, item: Item): void {
    const translated: Pending[] = [];
    this._pending.update((queue) =>
      queue
        .filter((pending) => pending.operation.id !== done.operation.id)
        .map((pending) => {
          const next = this.translate(pending, done.operation, item);
          if (next !== pending) translated.push(next);
          return next;
        }),
    );
    this.save(translated, [done]);
  }

  /** The server may know a new product by another ID, or put it back in another round. */
  private translate(pending: Pending, done: Operation, item: Item): Pending {
    if (done.type !== 'TOEVOEGEN') return pending;
    const { itemId, roundId } = pending.operation;
    const sameRound = roundId !== undefined && roundId === done.roundId;
    if (itemId !== done.itemId && !sameRound) return pending;
    if (item.id === itemId && (!sameRound || item.roundId === roundId)) return pending;
    return {
      ...pending,
      operation: {
        ...pending.operation,
        itemId: item.id,
        ...(sameRound && { roundId: item.roundId }),
      },
    };
  }

  /** Changes to a product that was never added make no sense either. */
  private refuse(refused: Pending): void {
    const { id, type, itemId } = refused.operation;
    this.drop(
      ({ operation }) =>
        operation.id === id || (type === 'TOEVOEGEN' && operation.itemId === itemId),
    );
  }

  private drop(which: (pending: Pending) => boolean): void {
    const dropped = this._pending().filter(which);
    this._pending.update((queue) => queue.filter((pending) => !dropped.includes(pending)));
    this.save([], dropped);
  }

  private save(changed: Pending[], removed: Pending[] = []): void {
    this.saving = Promise.all([
      this.saving,
      ...changed.map((pending) => this.db.savePending(pending)),
      ...removed.map((pending) => this.db.removePending(pending.operation.id)),
    ]).then(() => undefined);
  }

  private sendLater(): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.send(), retryPause(this.failures()));
  }
}
