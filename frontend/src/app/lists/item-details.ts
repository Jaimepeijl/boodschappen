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
import { Scope, ScopeChoice } from '../catalog/scope-choice';
import { ICONS } from '../catalog/icons';
import { errorMessage } from '../common/errors';
import { ProductIcon } from '../common/product-icon';
import { Sheet } from '../common/sheet';
import { Item, MAX_AMOUNT, Section, ShoppingList, splitAmount } from './list.models';
import { ListStore } from './list.store';

type View = 'details' | 'category' | 'icon' | 'new-category';

@Component({
  selector: 'app-item-details',
  imports: [IconPicker, ProductIcon, ScopeChoice, Sheet],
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

  protected readonly max = MAX_AMOUNT;
  protected readonly view = signal<View>('details');
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly look = computed(() => this.catalog.look(this.item(), this.list()));
  /** The supermarket this phone is in. */
  protected readonly shop = computed(() => this.catalog.storeFor(this.list()));
  protected readonly scope = signal<Scope>('all');
  /** What is chosen now for the supermarkets that the next choice counts for. */
  protected readonly current = computed(() =>
    this.scope() === 'store' ? this.look() : this.catalog.look(this.item(), this.list(), null),
  );
  protected readonly categories = computed(() => this.catalog.categories(this.list()));
  protected readonly iconName = computed(() => ICONS[this.look().icon ?? ''] ?? 'Geen');

  protected open(view: View): void {
    this.view.set(view);
    // Start with what is on the screen; otherwise a choice would seem to do nothing.
    if (view === 'category') this.scope.set(this.look().storeCategory ? 'store' : 'all');
    if (view === 'icon') this.scope.set(this.look().storeIcon ? 'store' : 'all');
    this.error.set('');
    // The button that was tapped is gone; continue at the top of the new view.
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('[data-start]')?.focus(),
      { injector: this.injector },
    );
  }

  protected chooseCategory(category: string): void {
    this.store.change(this.item(), { category }, this.chosenShop());
    this.open('details');
  }

  protected chooseIcon(icon: string): void {
    this.store.change(this.item(), { icon }, this.chosenShop());
    this.open('details');
  }

  private chosenShop(): string | undefined {
    return this.scope() === 'store' ? this.shop()?.id : undefined;
  }

  /** The field shows the text that is left, also when that was empty already. */
  protected chooseQuantity(field: HTMLInputElement): void {
    const fields = splitAmount(field.value);
    field.value = fields.quantity;
    this.store.change(this.item(), fields);
  }

  protected chooseSection(section: Section): void {
    if (section !== this.item().section) this.store.move(this.item(), section);
  }

  /** Closing first, so that undoing does not open the panel again. */
  protected remove(): void {
    this.closed.emit();
    this.store.remove(this.item());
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
