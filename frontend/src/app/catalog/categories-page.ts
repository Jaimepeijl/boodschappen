import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from '../account/session.service';
import { errorMessage } from '../common/errors';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { Sheet } from '../common/sheet';
import { ListType } from '../lists/list.models';
import { ListStore } from '../lists/list.store';
import { CatalogStore, categoriesOf } from './catalog.store';
import { Category } from './categories';
import { IconPicker } from './icon-picker';
import { normalize } from './match';

interface Editing {
  id: string;
  type: ListType;
  name: string;
  icon: string;
  /** Not yet known to the server. */
  isNew: boolean;
}

/** Everybody in the household may change these; it counts for all their lists. */
@Component({
  selector: 'app-categories-page',
  imports: [Icon, IconPicker, ProductIcon, RouterLink, Sheet],
  templateUrl: './categories-page.html',
})
export class CategoriesPage {
  protected readonly session = inject(SessionService);
  private readonly catalog = inject(CatalogStore);
  private readonly lists = inject(ListStore);

  protected readonly groceries = computed(() => this.categories('BOODSCHAPPEN'));
  protected readonly general = computed(() => this.categories('ALGEMEEN'));
  protected readonly editing = signal<Editing | null>(null);
  protected readonly confirming = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly changed = computed(() =>
    this.catalog.ofHousehold().some(({ id }) => id === this.editing()?.id),
  );

  private categories(type: ListType): Category[] {
    const own = this.catalog.ofHousehold().filter((category) => category.listType === type);
    return categoriesOf(type, own);
  }

  protected edit(type: ListType, category?: Category): void {
    const { id, name, icon } = category ?? { id: crypto.randomUUID(), name: '', icon: '' };
    this.error.set('');
    this.confirming.set(false);
    this.editing.set({ id, type, name, icon, isNew: !category });
  }

  protected chooseIcon(icon: string): void {
    this.editing.update((editing) => editing && { ...editing, icon });
  }

  protected async save(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const { id, type, icon } = this.editing()!;
    const name = field.value.trim();
    if (!name) return;
    const exists = this.categories(type).some(
      (other) => other.id !== id && normalize(other.name) === normalize(name),
    );
    if (exists) this.error.set('Deze categorie bestaat al.');
    else await this.send(() => this.lists.saveCategory(type, { id, name, icon: icon || null }));
  }

  protected async remove(id: string): Promise<void> {
    await this.send(() => this.lists.deleteCategory(id));
  }

  private async send(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try {
      await action();
      this.editing.set(null);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
