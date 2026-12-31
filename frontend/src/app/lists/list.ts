import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InstallOffer } from '../account/install';
import { CatalogStore, Group } from '../catalog/catalog.store';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { Sheet } from '../common/sheet';
import {
  isCardView,
  isSomedayOpen,
  rememberBabyOpen,
  rememberCardView,
  rememberSomedayOpen,
} from '../common/storage';
import { Toast } from '../common/toast';
import { AddField } from './add-field';
import { ItemDetails } from './item-details';
import { ItemRow } from './item-row';
import { ListStore } from './list.store';
import { StoreChoice } from '../stores/store-choice';
import { Together } from '../trips/together';
import { TripStore } from '../trips/trip.store';
import { SharePanel } from './share-panel';

@Component({
  selector: 'app-list',
  host: { '[class.has-dock]': 'list() && canEdit()' },
  imports: [
    AddField,
    Icon,
    InstallOffer,
    ItemDetails,
    ItemRow,
    NgTemplateOutlet,
    ProductIcon,
    RouterLink,
    SharePanel,
    Sheet,
    Toast,
    Together,
  ],
  templateUrl: './list.html',
  styleUrl: './list.scss',
})
export class ListPage {
  readonly id = input.required<string>();
  protected readonly store = inject(ListStore);
  protected readonly catalog = inject(CatalogStore);
  protected readonly trips = inject(TripStore);
  protected readonly choice = inject(StoreChoice);
  /** Only the list of this address, also while the next one is loading. */
  protected readonly list = computed(() => {
    const list = this.store.list();
    return list?.id === this.id() ? list : null;
  });
  protected readonly canEdit = computed(() => this.list()?.role !== 'BEKIJKEN');
  /** Supermarkets and trips belong to the household, and only to groceries. */
  protected readonly isGroceries = computed(
    () => this.list()?.type === 'BOODSCHAPPEN' && this.list()?.ownHousehold,
  );
  protected readonly currentStore = computed(() => {
    const list = this.list();
    return list ? this.catalog.storeFor(list) : null;
  });
  protected readonly favourites = computed(() => {
    const list = this.list();
    return list ? this.catalog.favourites(list) : [];
  });
  protected readonly cards = signal(isCardView());
  protected readonly somedayOpen = signal(isSomedayOpen());
  protected readonly somedayCount = computed(() =>
    this.store.someday().reduce((count, group) => count + group.rows.length, 0),
  );
  protected readonly sharing = signal(false);
  protected readonly detailsId = signal<string | null>(null);
  protected readonly details = computed(() => {
    const id = this.store.currentId(this.detailsId() ?? '');
    return this.list()?.items.find((item) => item.id === id) ?? null;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      rememberBabyOpen(false);
      untracked(() => void this.store.show(id));
    });
  }

  protected showCards(cards: boolean): void {
    this.cards.set(cards);
    rememberCardView(cards);
  }

  protected openSomeday(open: boolean): void {
    this.somedayOpen.set(open);
    rememberSomedayOpen(open);
  }

  /** Templates do not know the types of what they are given. */
  protected readonly asGroups = (groups: Group[]) => groups;
}
