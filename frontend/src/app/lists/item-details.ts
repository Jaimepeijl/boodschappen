import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { CatalogStore } from '../catalog/catalog.store';
import { IconPicker } from '../catalog/icon-picker';
import { ICONS } from '../catalog/icons';
import { errorMessage } from '../common/errors';
import { ProductIcon } from '../common/product-icon';
import { Sheet } from '../common/sheet';
import { Item, Section, ShoppingList } from './list.models';
import { ListStore } from './list.store';

type View = 'details' | 'category' | 'icon' | 'new-category';

@Component({
  selector: 'app-item-details',
  imports: [IconPicker, ProductIcon, Sheet],
  templateUrl: './item-details.html',
  styleUrl: './item-details.scss',
})
export class ItemDetails {
  readonly item = input.required<Item>();
  readonly list = input.required<ShoppingList>();
  readonly closed = output();
  protected readonly store = inject(ListStore);
  private readonly catalog = inject(CatalogStore);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly view = signal<View>('details');
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly look = computed(() => this.catalog.look(this.item(), this.list()));
  protected readonly categories = computed(() => this.catalog.categories(this.list()));
  protected readonly iconName = computed(() => ICONS[this.look().icon ?? ''] ?? 'Geen');

  protected open(view: View): void {
    this.view.set(view);
    this.error.set('');
    // The button that was tapped is gone; continue at the top of the new view.
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('[data-start]')?.focus(),
      { injector: this.injector },
    );
  }

  protected chooseCategory(category: string): void {
    this.store.change(this.item(), { category });
    this.open('details');
  }

  protected chooseIcon(icon: string): void {
    this.store.change(this.item(), { icon });
    this.open('details');
  }

  protected chooseSection(section: Section): void {
    if (section !== this.item().section) this.store.move(this.item(), section);
  }

  protected async addCategory(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = field.value.trim();
    if (!name || this.saving()) return;
    const id = crypto.randomUUID();
    this.saving.set(true);
    try {
      await this.store.saveCategory(this.list().type, { id, name, icon: null });
      this.chooseCategory(id);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
