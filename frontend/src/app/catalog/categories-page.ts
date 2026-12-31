import { Component, computed, inject, signal } from '@angular/core';
import { SessionService } from '../account/session.service';
import { BackTitle } from '../common/back-title';
import { Toast } from '../common/toast';
import { CatalogStore } from './catalog.store';
import { Category } from './categories';
import { CategoryOrder } from './category-order';
import { CategoryPanel } from './category-panel';

/** Everybody in the household may change these; it counts for all their lists. */
@Component({
  selector: 'app-categories-page',
  imports: [BackTitle, CategoryOrder, CategoryPanel, Toast],
  templateUrl: './categories-page.html',
})
export class CategoriesPage {
  protected readonly session = inject(SessionService);
  private readonly catalog = inject(CatalogStore);

  protected readonly groceries = computed(() => this.catalog.categoriesFor('BOODSCHAPPEN'));
  protected readonly general = computed(() => this.catalog.categoriesFor('ALGEMEEN'));
  protected readonly adding = signal<Category | null>(null);

  protected add(): void {
    this.adding.set({ id: crypto.randomUUID(), name: '', icon: '' });
  }
}
