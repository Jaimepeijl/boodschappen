import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { errorMessage } from '../common/errors';
import { Sheet } from '../common/sheet';
import { ListType } from '../lists/list.models';
import { ListStore } from '../lists/list.store';
import { StoreEditor } from '../stores/store-editor';
import { CatalogStore, Store } from './catalog.store';
import { Category } from './categories';
import { IconPicker } from './icon-picker';
import { normalize } from './match';
import { Scope, ScopeChoice } from './scope-choice';

/** Changes the name and icon of a category, everywhere or in one supermarket only. */
@Component({
  selector: 'app-category-panel',
  imports: [IconPicker, ScopeChoice, Sheet],
  templateUrl: './category-panel.html',
})
export class CategoryPanel {
  readonly type = input.required<ListType>();
  readonly category = input.required<Category>();
  /** Not yet known to the server. */
  readonly isNew = input(false);
  /** The page of this supermarket is open. */
  readonly store = input<Store>();
  readonly closed = output();
  private readonly catalog = inject(CatalogStore);
  private readonly lists = inject(ListStore);
  private readonly stores = inject(StoreEditor);

  /** The same category arrives again with every change of the order or the catalogue. */
  private readonly id = computed(() => this.category().id);
  /** Products without a category end up here, so its name is fixed. */
  protected readonly editable = computed(() => this.id() !== 'overig');
  protected readonly confirming = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly changedHere = computed(
    () => !!this.store()?.categories.some(({ id }) => id === this.id()),
  );
  private readonly changedEverywhere = computed(() =>
    this.catalog.ofHousehold().some(({ id }) => id === this.id()),
  );
  protected readonly scope = linkedSignal<Scope>(() => (this.changedHere() ? 'store' : 'all'));
  protected readonly changed = computed(() =>
    this.scope() === 'store' ? this.changedHere() : this.changedEverywhere(),
  );

  /** What is saved now for the supermarkets that the change counts for. */
  private readonly current = computed(() => {
    const everywhere = this.store() && this.scope() === 'all';
    const general = everywhere ? this.catalog.categoriesFor(this.type()) : [];
    return general.find(({ id }) => id === this.id()) ?? this.category();
  });
  /** Null as long as nothing is typed or chosen here. */
  protected readonly typed = signal<string | null>(null);
  protected readonly picked = signal<string | null>(null);
  protected readonly name = computed(() => this.typed() ?? this.current().name);
  protected readonly icon = computed(() => this.picked() ?? this.current().icon);

  /** The only supermarket for which a change counts, if any. */
  private readonly target = computed(() => (this.scope() === 'store' ? this.store() : undefined));

  protected async save(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = field.value.trim();
    if (!name) return;
    const id = this.id();
    const icon = this.icon() || null;
    const type = this.type();
    const store = this.target();
    const exists = this.catalog
      .categoriesFor(type, store)
      .some((other) => other.id !== id && normalize(other.name) === normalize(name));
    if (exists) this.error.set('Deze categorie bestaat al.');
    else {
      await this.send(() =>
        store
          ? this.stores.saveCategory(store, { id, name, icon })
          : this.lists.saveCategory(type, { id, name, icon }),
      );
    }
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    const store = this.target();
    await this.send(() =>
      store ? this.stores.removeCategory(store, id) : this.lists.deleteCategory(id),
    );
  }

  private async send(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try {
      await action();
      this.closed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
