import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogStore, Store } from '../catalog/catalog.store';
import { ListStore } from '../lists/list.store';

type StoreCategory = Store['categories'][number];

/** Changes the supermarkets of the household. This needs a connection. */
@Injectable({ providedIn: 'root' })
export class StoreEditor {
  private readonly http = inject(HttpClient);
  private readonly catalog = inject(CatalogStore);
  private readonly lists = inject(ListStore);

  async save(id: string, change: { name?: string; categoryOrder?: string[] }): Promise<void> {
    await firstValueFrom(this.http.put(`/api/stores/${id}`, change));
    const known = this.catalog.stores().find((store) => store.id === id);
    const store = known ?? { id, name: '', categoryOrder: [], categories: [], products: [] };
    this.show(id, { ...store, ...change });
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/stores/${id}`));
    this.show(id);
  }

  async saveCategory(store: Store, category: StoreCategory): Promise<void> {
    const { id, name, icon } = category;
    await firstValueFrom(this.http.put(`/api/stores/${store.id}/categories/${id}`, { name, icon }));
    this.showCategories(store.id, id, category);
  }

  async removeCategory(store: Store, id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/stores/${store.id}/categories/${id}`));
    this.showCategories(store.id, id);
  }

  private showCategories(storeId: string, id: string, category?: StoreCategory): void {
    const store = this.catalog.stores().find((one) => one.id === storeId);
    if (!store) return;
    const others = store.categories.filter((one) => one.id !== id);
    this.show(storeId, { ...store, categories: category ? [...others, category] : others });
  }

  /** At once, and then with what others may have changed. */
  private show(id: string, store?: Store): void {
    this.catalog.learnStore(id, store);
    this.lists.refreshCatalog();
  }
}
