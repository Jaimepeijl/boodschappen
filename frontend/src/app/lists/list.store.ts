import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../account/session.service';
import { errorCode, errorMessage, isConnectionError } from '../common/errors';
import { rememberLastList } from '../common/storage';
import { ToastService } from '../common/toast';
import { StatusService } from '../status/status.service';
import { applyOperation, Item, ItemFields, nameKey, Operation, ShoppingList } from './list.models';

const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;
const UNDO_BUYING_MS = 10 * 60_000;

interface Pending {
  listId: string;
  operation: Operation;
  /** Only for undoing a deletion: what to show until the server answers. */
  item?: Item;
}

/**
 * The open list. Changes show at once and are sent one by one, in order. A change stays in the
 * queue with the same ID until the server has answered, so it is never lost or applied twice.
 */
@Injectable({ providedIn: 'root' })
export class ListStore {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly status = inject(StatusService);
  private readonly toasts = inject(ToastService);

  /** The list as the server last sent it, without the changes in the queue. */
  private readonly server = signal<ShoppingList | null>(null);
  private readonly queue = signal<Pending[]>([]);
  private readonly failures = signal(0);
  private sending = false;
  private retry?: ReturnType<typeof setTimeout>;
  private userId?: string;
  private opened?: string;
  /** Others changed the list, and their changes are not in `server` yet. */
  private behind = false;
  /** Products the server turned out to know by another ID. */
  private readonly knownAs = signal<Record<string, string>>({});

  readonly error = signal('');
  readonly list = computed(() => {
    const list = this.server();
    if (!list) return null;
    const items = this.queue()
      .filter((pending) => pending.listId === list.id)
      .reduce((items, { operation, item }) => applyOperation(items, operation, item), list.items);
    return { ...list, items };
  });
  readonly open = computed(() =>
    (this.list()?.items ?? [])
      .filter((item) => item.status === 'OPEN')
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id)),
  );
  readonly bought = computed(() =>
    (this.list()?.items ?? [])
      .filter((item) => item.status === 'GEKOCHT')
      .sort((a, b) => b.boughtAt!.localeCompare(a.boughtAt!))
      .slice(0, 20),
  );
  /** Changes that could not be sent yet. */
  readonly unsent = computed(() => (this.failures() ? this.queue().length : 0));

  constructor() {
    // Changes of one person must never be sent in the name of another.
    effect(() => {
      const id = this.session.user()?.id;
      if (id && this.userId && id !== this.userId) untracked(() => this.reset());
      this.userId = id ?? this.userId;
    });
    this.status.onReconnect(() => this.sendIn(this.failures() <= 1 ? 0 : this.pause()));
  }

  async load(id: string): Promise<void> {
    if (this.server()?.id !== id) this.server.set(null);
    // "Ongedaan maken" belongs to the list that was open.
    if (this.opened && this.opened !== id) this.toasts.clear();
    this.error.set('');
    this.opened = id;
    try {
      const list = await firstValueFrom(this.http.get<ShoppingList>(`/api/lists/${id}`));
      if (this.opened !== id) return;
      const current = this.server();
      // An answer from before the last change would bring back an old state.
      this.behind = !!current && list.revision < current.revision;
      if (!this.behind) this.server.set(list);
      rememberLastList(id);
      await this.send();
      this.catchUp();
    } catch (error) {
      if (this.opened !== id) return;
      if (errorCode(error) === 'NOT_FOUND') this.leave(id);
      else if (isConnectionError(error)) this.status.reportFailure();
      if (!this.server()) this.error.set(errorMessage(error));
    }
  }

  /** The list is gone for this user. */
  leave(id: string, message = 'Je hebt geen toegang meer tot deze lijst.'): void {
    this.server.set(null);
    this.queue.update((queue) => queue.filter((pending) => pending.listId !== id));
    rememberLastList(null);
    this.toasts.show(message);
    if (this.router.url === `/lijsten/${id}`)
      void this.router.navigateByUrl('/lijsten', { replaceUrl: true });
  }

  private reset(): void {
    clearTimeout(this.retry);
    this.server.set(null);
    this.queue.set([]);
    this.failures.set(0);
    this.behind = false;
    this.toasts.clear();
  }

  /** Waits until the queue is empty, because each answer moves the list further. */
  private catchUp(): void {
    const id = this.server()?.id;
    if (this.behind && id && id === this.opened && !this.queue().length) void this.load(id);
  }

  /** The current ID of an item, also when the server replaced the one made here. */
  currentId(id: string): string {
    return this.knownAs()[id] ?? id;
  }

  /** The new name of the list; its items come from the server. */
  renamed(name: string): void {
    this.server.update((list) => list && { ...list, name });
  }

  add(name: string): void {
    this.apply('TOEVOEGEN', crypto.randomUUID(), { name, roundId: crypto.randomUUID() });
  }

  check(item: Item): void {
    this.apply('AFVINKEN', item.id, { roundId: item.roundId });
    this.toasts.show(`${item.name} gekocht`, () => this.uncheck(item.id));
  }

  /** Shortly after buying this corrects a mistake; later it means the item is needed again. */
  restore(item: Item): void {
    if (Date.now() - Date.parse(item.boughtAt!) < UNDO_BUYING_MS) this.uncheck(item.id);
    else this.add(item.name);
  }

  change(item: Item, fields: ItemFields): void {
    this.apply('WIJZIGEN', item.id, fields);
  }

  remove(item: Item): void {
    this.apply('VERWIJDEREN', item.id);
    this.toasts.show(`${item.name} verwijderd`, () => this.apply('HERSTELLEN', item.id, {}, item));
  }

  /** Looks the item up again, because the server may have given it another round. */
  private uncheck(checkedId: string): void {
    const id = this.currentId(checkedId);
    const item = this.list()?.items.find((item) => item.id === id);
    if (item?.status === 'GEKOCHT') this.apply('TERUGZETTEN', id, { roundId: item.roundId });
  }

  private apply(
    type: Operation['type'],
    itemId: string,
    fields: Partial<Operation> = {},
    item?: Item,
  ): void {
    const operation = {
      ...fields,
      id: crypto.randomUUID(),
      type,
      itemId: this.currentId(itemId),
      at: new Date().toISOString(),
    };
    this.queue.update((queue) => [...queue, { listId: this.server()!.id, operation, item }]);
    // While waiting for the connection, the retry sends this change too.
    if (!this.failures()) void this.send();
  }

  private async send(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    clearTimeout(this.retry);
    try {
      for (let next = this.queue()[0]; next; next = this.queue()[0]) {
        if (!(await this.sendOne(next))) break;
      }
    } finally {
      this.sending = false;
    }
  }

  private async sendOne(pending: Pending): Promise<boolean> {
    const { listId, operation } = pending;
    try {
      const result = await firstValueFrom(
        this.http.post<{ revision: number; item: Item }>(
          `/api/lists/${listId}/operations`,
          operation,
        ),
      );
      this.confirmed(pending, result.revision, result.item);
      this.failures.set(0);
      return true;
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      if (errorCode(error) || status === 400) {
        this.refused(pending, error);
        return true;
      }
      // Logged out: the queue continues when the list opens again after logging in.
      if (status === 401) return false;
      this.failures.update((count) => count + 1);
      if (isConnectionError(error)) this.status.reportFailure();
      else {
        // Without a code, 403 means that the cookie for changes is missing.
        if (status === 403) await this.session.load().catch(() => undefined);
        this.sendIn(this.pause());
      }
      return false;
    }
  }

  private confirmed(done: Pending, revision: number, item: Item): void {
    const { operation, listId } = done;
    // The server may know a new product by another ID, or put it back in another round.
    const translate = (pending: Pending): Pending => {
      if (operation.type !== 'TOEVOEGEN') return pending;
      const next = { ...pending.operation };
      if (next.itemId === operation.itemId) next.itemId = item.id;
      if (next.roundId === operation.roundId) {
        next.itemId = item.id;
        next.roundId = item.roundId;
      }
      return { ...pending, operation: next };
    };
    if (operation.type === 'TOEVOEGEN' && item.id !== operation.itemId) {
      this.knownAs.update((ids) => ({ ...ids, [operation.itemId]: item.id }));
    }
    this.server.update((list) => {
      if (list?.id !== listId) return list;
      if (revision > list.revision + 1) this.behind = true;
      // Names are unique, so an older product with this name has made room.
      const others = list.items.filter(
        (other) => other.id !== item.id && nameKey(other.name) !== nameKey(item.name),
      );
      const items =
        operation.type === 'VERWIJDEREN'
          ? list.items.filter((other) => other.id !== item.id)
          : [...others, item];
      return { ...list, items, revision: Math.max(list.revision, revision) };
    });
    this.queue.update((queue) => queue.filter((pending) => pending !== done).map(translate));
    this.catchUp();
  }

  private refused(refused: Pending, error: unknown): void {
    const id = refused.operation.itemId;
    this.queue.update((queue) =>
      queue.filter(
        (pending) =>
          pending !== refused &&
          (refused.operation.type !== 'TOEVOEGEN' || pending.operation.itemId !== id),
      ),
    );
    this.toasts.show(errorMessage(error));
    if (this.server()?.id === refused.listId) void this.load(refused.listId);
  }

  private pause(): number {
    return Math.min(FIRST_RETRY_MS * 2 ** (this.failures() - 1), MAX_RETRY_MS);
  }

  private sendIn(milliseconds: number): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.send(), milliseconds);
  }
}
