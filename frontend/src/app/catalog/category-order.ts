import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { Component, computed, inject, input, signal } from '@angular/core';
import { errorMessage } from '../common/errors';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { ToastService } from '../common/toast';
import { ListType } from '../lists/list.models';
import { ListStore } from '../lists/list.store';
import { StoreEditor } from '../stores/store-editor';
import { listedFirst, Store } from './catalog.store';
import { Category } from './categories';
import { CategoryPanel } from './category-panel';

/** Categories to drag into order and to change, for the household or for one supermarket. */
@Component({
  selector: 'app-category-order',
  imports: [CategoryPanel, CdkDrag, CdkDragHandle, CdkDropList, Icon, ProductIcon],
  templateUrl: './category-order.html',
  styleUrl: './category-order.scss',
})
export class CategoryOrder {
  readonly type = input.required<ListType>();
  /** In the saved order. */
  readonly categories = input.required<Category[]>();
  /** Without one, the order is the usual one of the household. */
  readonly store = input<Store>();
  private readonly lists = inject(ListStore);
  private readonly stores = inject(StoreEditor);
  private readonly toasts = inject(ToastService);

  /** The order on the screen, as long as the server has not confirmed it. */
  private readonly moved = signal<string[] | null>(null);
  protected readonly shown = computed(() => listedFirst(this.categories(), this.moved() ?? []));
  protected readonly editingId = signal<string | null>(null);
  protected readonly place = computed(() =>
    this.shown().findIndex(({ id }) => id === this.editingId()),
  );
  protected readonly editing = computed<Category | undefined>(() => this.shown()[this.place()]);
  private sending = false;

  dropped({
    previousIndex,
    currentIndex,
  }: Pick<CdkDragDrop<unknown>, 'previousIndex' | 'currentIndex'>): void {
    if (previousIndex === currentIndex) return;
    const order = this.shown().map(({ id }) => id);
    moveItemInArray(order, previousIndex, currentIndex);
    this.moved.set(order);
    void this.sendOrder();
  }

  protected move(steps: number): void {
    this.dropped({ previousIndex: this.place(), currentIndex: this.place() + steps });
  }

  private save(categoryOrder: string[]): Promise<void> {
    const store = this.store();
    return store
      ? this.stores.save(store.id, { categoryOrder })
      : this.lists.saveOrder(this.type(), categoryOrder);
  }

  /** One at a time, so an older order never arrives after a newer one. */
  private async sendOrder(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      let sent: string[] | null = null;
      while (sent !== this.moved()) {
        sent = this.moved();
        await this.save(sent!);
      }
    } catch (error) {
      this.toasts.show(errorMessage(error));
    } finally {
      this.sending = false;
      this.moved.set(null);
    }
  }
}
