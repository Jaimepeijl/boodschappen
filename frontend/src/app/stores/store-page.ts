import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../account/session.service';
import { CatalogStore, inOrder } from '../catalog/catalog.store';
import { Category } from '../catalog/categories';
import { CategoryPanel } from '../catalog/category-panel';
import { errorMessage } from '../common/errors';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { Toast, ToastService } from '../common/toast';
import { StoreEditor } from './store-editor';

/** One supermarket, with its categories in the order in which you walk past them. */
@Component({
  selector: 'app-store-page',
  imports: [
    CategoryPanel,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    Icon,
    ProductIcon,
    RouterLink,
    Toast,
  ],
  templateUrl: './store-page.html',
  styleUrl: './store-page.scss',
})
export class StorePage {
  readonly id = input.required<string>();
  protected readonly session = inject(SessionService);
  protected readonly catalog = inject(CatalogStore);
  private readonly editor = inject(StoreEditor);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  protected readonly store = computed(() =>
    this.catalog.stores().find((store) => store.id === this.id()),
  );
  /** The order on the screen, as long as the server has not confirmed it. */
  private readonly moved = signal<string[] | null>(null);
  protected readonly categories = computed<Category[]>(() => {
    const store = this.store();
    if (!store) return [];
    const categories = this.catalog.categoriesFor('BOODSCHAPPEN', store);
    return inOrder(categories, this.moved() ?? store.categoryOrder);
  });
  protected readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(() =>
    this.categories().find(({ id }) => id === this.editingId()),
  );
  protected readonly place = computed(() =>
    this.categories().findIndex(({ id }) => id === this.editingId()),
  );
  protected readonly confirming = signal(false);
  private sending = false;

  dropped({
    previousIndex,
    currentIndex,
  }: Pick<CdkDragDrop<unknown>, 'previousIndex' | 'currentIndex'>): void {
    if (previousIndex === currentIndex) return;
    const order = this.categories().map(({ id }) => id);
    moveItemInArray(order, previousIndex, currentIndex);
    this.moved.set(order);
    void this.sendOrder();
  }

  protected move(steps: number): void {
    this.dropped({ previousIndex: this.place(), currentIndex: this.place() + steps });
  }

  /** One at a time, so an older order never arrives after a newer one. */
  private async sendOrder(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      let sent: string[] | null = null;
      while (sent !== this.moved()) {
        sent = this.moved();
        await this.editor.save(this.id(), { categoryOrder: sent! });
      }
    } catch (error) {
      this.toasts.show(errorMessage(error));
    } finally {
      this.sending = false;
      this.moved.set(null);
    }
  }

  protected async rename(field: HTMLInputElement, current: string): Promise<void> {
    const name = field.value.trim();
    try {
      if (name && name !== current) await this.editor.save(this.id(), { name });
      else field.value = current;
    } catch (error) {
      field.value = current;
      this.toasts.show(errorMessage(error));
    }
  }

  protected async remove(): Promise<void> {
    try {
      await this.editor.remove(this.id());
      await this.router.navigateByUrl('/supermarkten', { replaceUrl: true });
    } catch (error) {
      this.toasts.show(errorMessage(error));
    }
  }
}
