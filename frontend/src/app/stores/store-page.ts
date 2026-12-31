import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { CatalogStore } from '../catalog/catalog.store';
import { CategoryOrder } from '../catalog/category-order';
import { BackTitle } from '../common/back-title';
import { errorMessage } from '../common/errors';
import { Toast, ToastService } from '../common/toast';
import { StoreEditor } from './store-editor';

/** One supermarket, with its categories in the order in which you walk past them. */
@Component({
  selector: 'app-store-page',
  imports: [BackTitle, CategoryOrder, Toast],
  templateUrl: './store-page.html',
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
  protected readonly categories = computed(() =>
    this.catalog.categoriesFor('BOODSCHAPPEN', this.store()),
  );
  protected readonly confirming = signal(false);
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
