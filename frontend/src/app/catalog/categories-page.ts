import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from '../account/session.service';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { ListType } from '../lists/list.models';
import { CatalogStore } from './catalog.store';
import { Category } from './categories';
import { CategoryPanel } from './category-panel';

interface Editing {
  type: ListType;
  category: Category;
  isNew: boolean;
}

/** Everybody in the household may change these; it counts for all their lists. */
@Component({
  selector: 'app-categories-page',
  imports: [CategoryPanel, Icon, ProductIcon, RouterLink],
  templateUrl: './categories-page.html',
})
export class CategoriesPage {
  protected readonly session = inject(SessionService);
  private readonly catalog = inject(CatalogStore);

  protected readonly groceries = computed(() => this.catalog.categoriesFor('BOODSCHAPPEN'));
  protected readonly general = computed(() => this.catalog.categoriesFor('ALGEMEEN'));
  protected readonly editing = signal<Editing | null>(null);

  protected edit(type: ListType, category?: Category): void {
    this.editing.set({
      type,
      category: category ?? { id: crypto.randomUUID(), name: '', icon: '' },
      isNew: !category,
    });
  }

  protected close(): void {
    this.editing.set(null);
  }
}
