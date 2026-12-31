import { HttpClient } from '@angular/common/http';
import { computed, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { SessionService } from '../account/session.service';
import { BabyStore } from '../baby/baby.store';
import { CatalogStore, Group } from '../catalog/catalog.store';
import { parse, Typed } from '../catalog/match';
import { errorCode, errorMessage, isConnectionError } from '../common/errors';
import { LocalDb } from '../common/local-db';
import { Runs } from '../common/runs';
import { lastList, rememberLastList, rememberStartScreen, startList } from '../common/storage';
import { ToastService } from '../common/toast';
import { StatusService } from '../status/status.service';
import { Answer, ChangeQueue, QueueListener } from './change-queue';
import {
  applyOperation,
  choose,
  complete,
  Item,
  ItemFields,
  ListSummary,
  ListType,
  MAX_AMOUNT,
  nameKey,
  Operation,
  Pending,
  Section,
  ShoppingList,
  splitAmount,
} from './list.models';

const UNDO_BUYING_MS = 10 * 60_000;
const NO_ACCESS = 'Je hebt geen toegang meer tot deze lijst.';

/**
 * All lists of the user. The phone keeps a copy of each list as the server last sent it, and the
 * screen shows that copy with the unsent changes on top. Everything therefore works without a
 * connection and shows at once.
 */
@Injectable({ providedIn: 'root' })
export class ListStore implements QueueListener {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly db = inject(LocalDb);
  private readonly queue = inject(ChangeQueue);
  private readonly session = inject(SessionService);
  private readonly status = inject(StatusService);
  private readonly toasts = inject(ToastService);
  private readonly catalog = inject(CatalogStore);
  private readonly baby = inject(BabyStore);

  private readonly copies = signal<ReadonlyMap<string, ShoppingList>>(new Map());
  private readonly synced = signal(false);
  private readonly opened = signal<string | null>(null);
  /** Products the server turned out to know by another ID. */
  private readonly knownAs = signal<Record<string, string>>({});
  private owner?: string;
  /** Resolves when the copies on this phone are read. */
  private ready: Promise<void> = Promise.resolve();
  /** The revision of the last own change that was confirmed. */
  private readonly ownRevision = new Map<string, number>();
  /** The highest revision that is known to exist. A copy with a lower one misses changes. */
  private readonly newest = new Map<string, number>();
  /** Requests that are busy, by list or 'sync'. */
  private readonly runs = new Runs();
  private refusals: string[] = [];
  private readonly outdated = new Set<string>();

  /** Why the opened list cannot be shown. */
  readonly error = signal('');
  readonly syncError = signal('');
  readonly list = computed(() => {
    const list = this.copies().get(this.opened() ?? '');
    return list ? this.withChanges(list) : null;
  });
  readonly open = computed(() =>
    (this.list()?.items ?? [])
      .filter((item) => item.status === 'OPEN')
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id)),
  );
  /** What is needed now, by category. */
  readonly groups = computed(() => this.grouped('NU'));
  /** What can wait until it is on offer. */
  readonly someday = computed(() => this.grouped('OOIT'));
  readonly bought = computed(() =>
    (this.list()?.items ?? [])
      .filter((item) => item.status === 'GEKOCHT')
      .sort((a, b) => b.boughtAt!.localeCompare(a.boughtAt!))
      .slice(0, 20),
  );
  /** Products with a change that waits for the connection. */
  readonly waiting = computed(
    () =>
      new Set(
        this.queue.unsent() ? this.queue.pending().map((pending) => pending.operation.itemId) : [],
      ),
  );
  /** Null as long as nothing is known: no copies, and no answer from the server. */
  readonly lists = computed<ListSummary[] | null>(() => {
    if (!this.copies().size && !this.synced()) return null;
    return [...this.copies().values()]
      .map((copy) => {
        const { items, ...list } = this.withChanges(copy);
        const open = items.filter((item) => item.status === 'OPEN' && item.section === 'NU');
        return { ...list, openCount: open.length };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'nl') || a.id.localeCompare(b.id));
  });

  /** For a babysitter with whom no list is shared, the app is about the baby only. */
  readonly onlyBaby = computed(
    () => !!this.baby.baby()?.enabled && !this.session.user()?.household && !this.lists()?.length,
  );

  constructor() {
    this.queue.listener = this;
    // Only another user counts; the same one arrives again with every check of the session.
    const userId = computed(() => this.session.user()?.id);
    effect(() => {
      const id = userId();
      this.session.confirmed();
      if (id) untracked(() => void this.start(id));
    });
    const document = inject(DOCUMENT);
    const catchUp = () => {
      if (this.owner && !document.hidden) void this.start(this.owner);
    };
    this.status.onReconnect(catchUp);
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(catchUp);
  }

  /** First what this phone knows, then sending, then the changes of others. */
  private async start(userId: string): Promise<void> {
    if (userId !== this.owner) {
      this.empty();
      this.owner = userId;
      this.queue.restore(userId, []);
      this.ready = this.read(userId);
    }
    await this.ready;
    // The baby and the lists do not wait for each other.
    void this.baby.catchUp();
    await this.queue.send();
    if (this.mayAsk(userId)) await this.sync();
  }

  private mayAsk(userId: string): boolean {
    return userId === this.owner && this.session.confirmedId() === userId;
  }

  private async read(userId: string): Promise<void> {
    const { lists, queue, catalog, baby, outgoing } = await this.db.open(userId);
    if (userId !== this.owner) return;
    this.copies.set(new Map(lists.map((list) => [list.id, complete(list)])));
    this.queue.restore(userId, queue);
    this.catalog.restore(catalog);
    this.baby.open(userId, baby, outgoing);
  }

  private empty(): void {
    this.copies.set(new Map());
    this.catalog.restore();
    this.baby.close();
    this.synced.set(false);
    this.knownAs.set({});
    this.ownRevision.clear();
    this.newest.clear();
    this.runs.clear();
    this.outdated.clear();
    this.refusals = [];
    this.toasts.clear();
  }

  /** After logging out nothing stays on this phone. */
  async forget(): Promise<void> {
    this.owner = undefined;
    this.queue.restore('', []);
    this.empty();
    await this.db.clear();
  }

  private withChanges(list: ShoppingList): ShoppingList {
    const items = this.queue.pending().reduce((items, { listId, operation, item, remember }) => {
      if (listId === list.id) return applyOperation(items, operation, item);
      // A choice for a product counts on every list of the household.
      if (!remember || !list.ownHousehold || remember.listType !== list.type) return items;
      return items.map((other) =>
        nameKey(other.name) === remember.nameKey ? choose(other, operation) : other,
      );
    }, list.items);
    return { ...list, items };
  }

  private grouped(section: Section): Group[] {
    const list = this.list();
    const items = this.open().filter((item) => item.section === section);
    return list ? this.catalog.group(items, list) : [];
  }

  /** Shows a list; without a copy it is fetched first. */
  async show(id: string): Promise<void> {
    // "Ongedaan maken" belongs to the list that was open.
    if (this.opened() && this.opened() !== id) this.toasts.clear();
    this.opened.set(id);
    this.error.set('');
    const user = this.session.user();
    if (user && user.id !== this.owner) void this.start(user.id);
    await this.ready;
    if (this.copies().has(id)) rememberLastList(id);
    else await this.refresh(id);
  }

  /** Fetches every list that changed, also the ones that were never opened. */
  sync(): Promise<void> {
    return this.runs.once('sync', () => this.syncOnce());
  }

  private async syncOnce(): Promise<void> {
    // Otherwise reading the phone would later overwrite what the server says.
    await this.ready;
    const owner = this.owner;
    this.refreshCatalog();
    const before = new Map([...this.copies().values()].map((copy) => [copy.id, copy.revision]));
    try {
      const lists = await firstValueFrom(this.http.get<ListSummary[]>('/api/lists'));
      if (owner !== this.owner) return;
      this.syncError.set('');
      // A list that was made during this request is not in the answer.
      const gone = [...before.keys()].filter((id) => !lists.some((list) => list.id === id));
      gone.forEach((id) => this.leave(id));
      await Promise.all(lists.map((list) => this.refreshIfChanged(list, before.get(list.id))));
      if (owner === this.owner) this.synced.set(true);
    } catch (error) {
      if (owner !== this.owner) return;
      this.syncError.set(errorMessage(error));
    }
  }

  private async refreshIfChanged(list: ListSummary, before?: number): Promise<void> {
    await this.runs.finished(list.id);
    const copy = this.copies().get(list.id);
    if (
      !copy ||
      copy.name !== list.name ||
      copy.role !== list.role ||
      copy.ownHousehold !== list.ownHousehold ||
      copy.revision < list.revision ||
      // Lower without own changes in between: the server went back to a backup.
      (copy.revision > list.revision && copy.revision === before)
    ) {
      await this.refresh(list.id);
    }
  }

  refresh(id: string): Promise<void> {
    return this.runs.once(id, () => this.refreshOnce(id));
  }

  private async refreshOnce(id: string): Promise<void> {
    await this.ready;
    const owner = this.owner;
    const newest = this.newest.get(id);
    const own = this.ownRevision.get(id);
    try {
      const list = await firstValueFrom(this.http.get<ShoppingList>(`/api/lists/${id}`));
      if (owner !== this.owner) return;
      const ownNow = this.ownRevision.get(id) ?? -1;
      if (ownNow !== (own ?? -1) && list.revision < ownNow) {
        // An answer from before the last own change would bring back an old state.
        if (!this.hasPending(id)) void this.refresh(id);
        return;
      }
      if (this.newest.get(id) === newest) this.newest.set(id, list.revision);
      this.keep(list);
      if (this.opened() === id) rememberLastList(id);
    } catch (error) {
      if (owner !== this.owner) return;
      if (errorCode(error) === 'NOT_FOUND') this.leave(id);
      else {
        if (this.opened() !== id) return;
        this.error.set(
          isConnectionError(error)
            ? 'Deze lijst staat nog niet op je telefoon. Open hem als er weer verbinding is.'
            : errorMessage(error),
        );
      }
    }
  }

  /** The server says that a list has this revision now. */
  changed(id: string, revision: number): void {
    this.newest.set(id, Math.max(revision, this.newest.get(id) ?? 0));
    this.catchUp(id);
  }

  /** Waits for own changes, because each answer moves the list further. */
  private catchUp(id: string): void {
    if (this.hasPending(id) && !this.queue.unsent()) return;
    const revision = this.copies().get(id)?.revision ?? -1;
    if (revision >= (this.newest.get(id) ?? -1)) return;
    void this.refresh(id);
    // Somebody may have changed or removed a choice that this phone remembers too.
    if (this.copies().get(id)?.ownHousehold) this.refreshCatalog();
  }

  refreshCatalog(): void {
    void this.runs.once('catalog', () => this.catalog.refresh());
  }

  private hasPending(id: string): boolean {
    return this.queue.pending().some((pending) => pending.listId === id);
  }

  private keep(list: ShoppingList): void {
    this.copies.update((copies) => new Map(copies).set(list.id, list));
    void this.db.saveList(list);
  }

  /** The list is gone for this user. */
  leave(id: string, message = NO_ACCESS): void {
    const pending = this.hasPending(id);
    this.copies.update((copies) => new Map([...copies].filter(([other]) => other !== id)));
    this.queue.removeList(id);
    this.ownRevision.delete(id);
    this.newest.delete(id);
    this.outdated.delete(id);
    void this.db.removeList(id);
    if (lastList() === id) rememberLastList(null);
    if (startList() === id) rememberStartScreen(null);
    if (this.opened() === id || pending) this.toasts.show(message);
    if (this.opened() === id) this.opened.set(null);
    if (this.router.url === `/lijsten/${id}`)
      void this.router.navigateByUrl('/lijsten', { replaceUrl: true });
  }

  /** The current ID of an item, also when the server replaced the one made here. */
  currentId(id: string): string {
    return this.knownAs()[id] ?? id;
  }

  /** The new name of the list; its items come from the server. */
  renamed(name: string): void {
    const list = this.copies().get(this.opened() ?? '');
    if (list) this.keep({ ...list, name });
  }

  /**
   * The text may start with a quantity: "2 pakken melk" or "12 appels". Returns the product that was there already,
   * when it stays where it is.
   */
  add(typed: string | Typed, section: Section = 'NU'): Item | undefined {
    const { name, quantity } = typeof typed === 'string' ? parse(typed) : typed;
    const product = { name, ...(quantity && splitAmount(quantity)) };
    const known = this.open().find((item) => nameKey(item.name) === nameKey(product.name));
    const roundId = crypto.randomUUID();
    this.apply('TOEVOEGEN', crypto.randomUUID(), { ...product, section, roundId });
    return known && (section === 'OOIT' || known.section === 'NU') ? known : undefined;
  }

  /** Needs a connection. Everybody in the household sees it on all lists. */
  async saveCategory(
    listType: ListType,
    { id, name, icon }: { id: string; name: string; icon: string | null },
  ): Promise<void> {
    await firstValueFrom(this.http.put(`/api/catalog/categories/${id}`, { listType, name, icon }));
    await this.sync();
  }

  async deleteCategory(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/catalog/categories/${id}`));
    await this.sync();
  }

  /** Shows at once; the lists follow, for guests as well. */
  async saveOrder(listType: ListType, categoryOrder: string[]): Promise<void> {
    await firstValueFrom(this.http.put('/api/catalog/order', { listType, categoryOrder }));
    this.catalog.learnOrder(listType, categoryOrder);
    void this.sync();
  }

  move(item: Item, section: Section): void {
    this.change(item, { section });
    const place = section === 'OOIT' ? 'bij Ooit' : 'weer op de lijst';
    this.toasts.show(`${item.name} staat ${place}`, () =>
      this.change(item, { section: item.section }),
    );
  }

  check(item: Item): void {
    const list = this.list();
    const categoryName = list ? this.catalog.look(item, list).category?.name : undefined;
    const storeId = list ? this.catalog.storeFor(list)?.id : undefined;
    this.apply('AFVINKEN', item.id, {
      roundId: item.roundId,
      categoryName,
      ...(storeId && { storeId }),
    });
    this.toasts.show(`${item.name} gekocht`, () => this.uncheck(item.id));
  }

  /** Shortly after buying this corrects a mistake; later it means the item is needed again. */
  restore(item: Item): void {
    if (Date.now() - Date.parse(item.boughtAt!) < UNDO_BUYING_MS) this.uncheck(item.id);
    else
      this.apply('TOEVOEGEN', crypto.randomUUID(), {
        name: item.name,
        roundId: crypto.randomUUID(),
      });
  }

  /** With a store, the category or icon counts only there. */
  change(item: Item, fields: ItemFields, storeId?: string): void {
    const list = this.list();
    const store = storeId ? { storeId } : {};
    const chosen = fields.category !== undefined || fields.icon !== undefined;
    const remember =
      list?.ownHousehold && chosen
        ? { listType: list.type, nameKey: nameKey(fields.name ?? item.name) }
        : undefined;
    this.apply('WIJZIGEN', item.id, { ...fields, ...store }, { ...(remember && { remember }) });
  }

  /** Counts on from what is on the screen, so that quick taps all count. */
  count({ id }: Item, more: number): void {
    const item = this.list()?.items.find((item) => item.id === this.currentId(id));
    if (!item) return;
    const amount = Math.min(MAX_AMOUNT, Math.max(1, item.amount + more));
    if (amount !== item.amount) this.change(item, { amount });
  }

  remove(item: Item): void {
    this.apply('VERWIJDEREN', item.id);
    this.toasts.show(`${item.name} verwijderd`, () =>
      this.apply('HERSTELLEN', item.id, {}, { item }),
    );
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
    extra: Pick<Pending, 'item' | 'remember'> = {},
  ): void {
    const operation: Operation = {
      ...fields,
      id: crypto.randomUUID(),
      type,
      itemId: this.currentId(itemId),
      at: new Date().toISOString(),
    };
    const listId = this.opened();
    if (listId) this.queue.add(listId, operation, extra);
  }

  confirmed(pending: Pending, { revision, item, deleted }: Answer): void {
    const { operation, listId } = pending;
    this.catalog.learn(pending);
    if (operation.type === 'TOEVOEGEN' && item.id !== operation.itemId) {
      this.knownAs.update((ids) => ({ ...ids, [operation.itemId]: item.id }));
    }
    const list = this.copies().get(listId);
    if (!list) return;
    if (revision <= list.revision && !deleted) return; // The copy has this change, and later ones.
    this.ownRevision.set(listId, revision);
    this.newest.set(listId, Math.max(revision, this.newest.get(listId) ?? 0));
    const others = list.items.filter(
      (other) =>
        other.id !== item.id &&
        // Names are unique, so an older product with this name has made room.
        (deleted || nameKey(other.name) !== nameKey(item.name)),
    );
    this.keep({
      ...list,
      items: deleted ? others : [...others, item],
      // After a gap the copy misses changes of others, so it keeps its old revision.
      revision: revision === list.revision + 1 ? revision : list.revision,
    });
  }

  async refused({ operation, listId }: Pending, error: unknown): Promise<void> {
    const code = errorCode(error);
    if (code === 'NOT_FOUND') {
      // Either the list is gone, which `leave` explains, or only this product.
      await this.refresh(listId);
      if (!this.copies().has(listId)) return;
    }
    this.outdated.add(listId);
    if (code === 'NOT_ALLOWED') this.queue.removeList(listId);
    if (code === 'ITEM_DELETED') {
      const list = this.copies().get(listId);
      if (list) {
        this.keep({ ...list, items: list.items.filter((item) => item.id !== operation.itemId) });
      }
      // It is gone, which is what the user wanted.
      if (operation.type === 'VERWIJDEREN') return;
    }
    this.refusals.push(errorMessage(error));
  }

  finished(): void {
    const refusals = this.refusals;
    this.refusals = [];
    if (refusals.length === 1) this.toasts.show(refusals[0]);
    if (refusals.length > 1) {
      this.toasts.show(
        `${refusals.length} wijzigingen konden niet worden doorgevoerd. De lijst is bijgewerkt.`,
      );
    }
    for (const id of this.outdated) void this.refresh(id);
    this.outdated.clear();
    for (const id of this.copies().keys()) this.catchUp(id);
  }
}
