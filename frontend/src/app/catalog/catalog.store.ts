import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalDb } from '../common/local-db';
import { ChangeQueue } from '../lists/change-queue';
import { StoreChoice } from '../stores/store-choice';
import {
  chosen,
  Item,
  ListType,
  nameKey,
  Pending,
  Section,
  ShoppingList,
} from '../lists/list.models';
import { CATEGORIES, Category } from './categories';
import { ICONS } from './icons';
import { allProducts, categorize, matches, normalize, parse, productName, rank } from './match';

export interface Remembered {
  listType: ListType;
  nameKey: string;
  category: string | null;
  icon: string | null;
}

export interface Bought {
  listType: ListType;
  name: string;
  count: number;
}

export interface HouseholdCategory {
  id: string;
  listType: ListType;
  name: string;
  icon: string | null;
}

/** A supermarket, with only what is different there. */
export interface Store {
  id: string;
  name: string;
  categoryOrder: string[];
  categories: { id: string; name: string; icon: string | null }[];
  products: { nameKey: string; category: string | null; icon: string | null }[];
}

/** What the server remembers for this user. */
export interface Catalog {
  products: Remembered[];
  /** Most bought first. */
  bought: Bought[];
  categories: HouseholdCategory[];
  /** The usual order, for the kinds of lists where the household has changed it. */
  orders: Partial<Record<ListType, string[]>>;
  stores: Store[];
}

export interface Look {
  /** Null on a general list, for a product without a category. */
  category: Category | null;
  icon: string | null;
  /** Whether somebody chose it, instead of the app. */
  ownCategory: boolean;
  ownIcon: boolean;
  /** Whether it was chosen for the current supermarket only. */
  storeCategory: boolean;
  storeIcon: boolean;
}

export interface Row {
  item: Item;
  look: Look;
}

export interface Group {
  /** Null when there is nothing to divide. */
  category: Category | null;
  rows: Row[];
}

const EMPTY: Catalog = { products: [], bought: [], categories: [], orders: {}, stores: [] };
const OTHER = CATEGORIES.find(({ id }) => id === 'overig')!;
const MAX_SUGGESTIONS = 5;
const MAX_FAVOURITES = 8;
const key = (listType: ListType, name: string) => `${listType} ${name}`;

/** Categories, icons and suggestions. Everything also works without a connection. */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly http = inject(HttpClient);
  private readonly db = inject(LocalDb);
  private readonly queue = inject(ChangeQueue);
  private readonly choice = inject(StoreChoice);

  private readonly catalog = signal(EMPTY);
  /** Goes up when an answer that is still under way has become too old. */
  private version = 0;

  /** Including own choices that the server has not confirmed yet. */
  private readonly remembered = computed(() => {
    const products = new Map(this.catalog().products.map((p) => [key(p.listType, p.nameKey), p]));
    for (const pending of this.queue.pending()) applyChoice(products, pending);
    return products;
  });

  /** The supermarkets of the household, also with own choices that are not confirmed yet. */
  readonly stores = computed(() =>
    this.queue.pending().reduce<Store[]>(applyStoreChoice, this.catalog().stores),
  );
  /** False until something is known, from this phone or from the server. */
  readonly known = computed(() => this.catalog() !== EMPTY);

  readonly ofHousehold = computed(() => this.catalog().categories);

  /** The categories in the order in which the household sees them, without looking at one list. */
  categoriesFor(type: ListType, store?: Store): Category[] {
    const own = this.ofHousehold().filter(({ listType }) => listType === type);
    return categoriesOf(type, own, this.catalog().orders[type] ?? [], store);
  }

  /** What this phone knew for the user; nothing after switching user or logging out. */
  restore(catalog?: Catalog): void {
    this.version++;
    // An earlier version of the app did not know supermarkets or the usual order.
    this.catalog.set(catalog ? { ...EMPTY, ...catalog } : EMPTY);
  }

  async refresh(): Promise<void> {
    const version = this.version;
    try {
      const catalog = await firstValueFrom(this.http.get<Catalog>('/api/catalog'));
      if (version === this.version) this.keep(catalog);
      else if (this.learnedSince(version)) await this.refresh();
    } catch {
      // What the phone already knows stays useful.
    }
  }

  private learned = -1;
  /** Not after another user logged in: that starts a refresh of its own. */
  private readonly learnedSince = (version: number) => this.learned > version;

  /** The server has confirmed a change; it may be a while until the next refresh. */
  learn(pending: Pending): void {
    if (!pending.remember) return;
    this.learned = ++this.version;
    const products = new Map(this.catalog().products.map((p) => [key(p.listType, p.nameKey), p]));
    applyChoice(products, pending);
    const stores = applyStoreChoice(this.catalog().stores, pending);
    this.keep({ ...this.catalog(), products: [...products.values()], stores });
  }

  /** The server has confirmed that this supermarket was changed, or deleted. */
  learnStore(id: string, store?: Store): void {
    this.learned = ++this.version;
    const others = this.catalog().stores.filter((one) => one.id !== id);
    const stores = (store ? [...others, store] : others).sort((a, b) =>
      a.name.localeCompare(b.name, 'nl'),
    );
    this.keep({ ...this.catalog(), stores });
  }

  /** The server has confirmed a new usual order. */
  learnOrder(type: ListType, order: string[]): void {
    this.learned = ++this.version;
    this.keep({ ...this.catalog(), orders: { ...this.catalog().orders, [type]: order } });
  }

  private keep(catalog: Catalog): void {
    this.catalog.set(catalog);
    void this.db.saveCatalog(catalog);
  }

  /** The chosen supermarket. Supermarkets belong to the household and only sort groceries. */
  storeFor(list: ShoppingList): Store | null {
    if (list.type !== 'BOODSCHAPPEN' || !list.ownHousehold) return null;
    return this.stores().find((store) => store.id === this.choice.id()) ?? null;
  }

  /** The categories to choose from, in the order in which they are shown. */
  categories(list: ShoppingList, store = this.storeFor(list)): Category[] {
    return categoriesOf(list.type, list.categories, list.categoryOrder, store ?? undefined);
  }

  look(
    item: Item,
    list: ShoppingList,
    store = this.storeFor(list),
    categories = this.categories(list, store),
  ): Look {
    const name = nameKey(item.name);
    const here = store?.products.find((product) => product.nameKey === name);
    const remembered = list.ownHousehold ? this.remembered().get(key(list.type, name)) : undefined;
    const found = list.type === 'BOODSCHAPPEN' ? categorize(item.name) : undefined;
    const id = here?.category ?? item.category ?? remembered?.category ?? found?.category;
    const category =
      categories.find((one) => one.id === id) ??
      (list.type === 'BOODSCHAPPEN' ? categories.find((one) => one.id === OTHER.id)! : null);
    const ownIcon = item.icon ?? remembered?.icon;
    // Another phone may already have a newer app with more icons.
    const icon = [here?.icon, ownIcon, found?.icon, category?.icon].find(
      (one) => one && Object.hasOwn(ICONS, one),
    );
    return {
      category,
      icon: icon ?? null,
      ownCategory: !!(item.category ?? remembered?.category),
      ownIcon: !!ownIcon,
      storeCategory: !!here?.category,
      storeIcon: !!here?.icon,
    };
  }

  group(items: Item[], list: ShoppingList): Group[] {
    const store = this.storeFor(list);
    const categories = this.categories(list, store);
    const rows = items.map((item) => ({ item, look: this.look(item, list, store, categories) }));
    const groups: Group[] = categories.map((category) => ({
      category,
      rows: rows.filter(({ look }) => look.category?.id === category.id),
    }));
    const others = rows.filter(({ look }) => !look.category);
    const divided = others.length < rows.length;
    return [...groups, { category: divided ? OTHER : null, rows: others }].filter(
      (group) => group.rows.length,
    );
  }

  /** Names that fit what is typed: bought most often first, then the catalogue. */
  suggestions(text: string, list: ShoppingList, section: Section = 'NU'): string[] {
    const typed = normalize(parse(text).name);
    if (!typed) return [];
    const bought = this.boughtOn(list.type)
      .map((name) => ({ name, rank: rank(name, typed) }))
      .filter((found) => found.rank < 2);
    const catalogue = list.type === 'BOODSCHAPPEN' ? matches(typed) : [];
    const all = [...bought.sort((a, b) => a.rank - b.rank).map(({ name }) => name), ...catalogue];
    return this.withoutOpen(all, list, section).slice(0, MAX_SUGGESTIONS);
  }

  /** To start an empty list with. */
  favourites(list: ShoppingList): string[] {
    const usual =
      list.type === 'BOODSCHAPPEN'
        ? CATEGORIES.flatMap(({ id }) => {
            const product = allProducts().find((one) => one.popular && one.category === id);
            return product?.names[0] ?? [];
          })
        : [];
    const all = [...this.boughtOn(list.type), ...usual];
    return this.withoutOpen(all, list, 'NU').slice(0, MAX_FAVOURITES);
  }

  private boughtOn(type: ListType): string[] {
    return this.catalog()
      .bought.filter((one) => one.listType === type)
      .map((one) => one.name);
  }

  /** Each product once, however it is written. What waits in "Ooit" may still be needed now. */
  private withoutOpen(names: string[], list: ShoppingList, section: Section): string[] {
    const seen = new Set(
      list.items
        .filter((item) => item.status === 'OPEN' && (section === 'OOIT' || item.section === 'NU'))
        .map((item) => productName(item.name)),
    );
    return names.filter((name) => {
      const product = productName(name);
      return !seen.has(product) && seen.add(product);
    });
  }
}

/**
 * Built-in categories with the changes of the household and the store, or only its own ones.
 * In the order of the store, or else the usual order of the household.
 */
function categoriesOf(
  type: ListType,
  own: readonly { id: string; name: string; icon: string | null }[],
  order: readonly string[],
  store?: Store,
): Category[] {
  if (type === 'ALGEMEEN') {
    const alphabetical = own
      .map((category) => ({ ...category, icon: category.icon ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
    return listedFirst(alphabetical, order);
  }
  const categories = CATEGORIES.map((category) => {
    const changed = own.find(({ id }) => id === category.id);
    const here = store?.categories.find(({ id }) => id === category.id);
    return {
      id: category.id,
      name: here?.name ?? changed?.name ?? category.name,
      icon: here?.icon ?? changed?.icon ?? category.icon,
    };
  });
  return inOrder(inOrder(categories, order), store?.categoryOrder ?? []);
}

/** In this order; missing categories stay as they were, at the end. */
export function listedFirst(categories: Category[], order: readonly string[]): Category[] {
  const place = ({ id }: Category) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...categories].sort((a, b) => place(a) - place(b));
}

/** Missing categories go right after the one that normally precedes them. */
export function inOrder(categories: Category[], order: readonly string[]): Category[] {
  const result = order.flatMap((id) => categories.find((category) => category.id === id) ?? []);
  categories.forEach((category, i) => {
    if (result.includes(category)) return;
    result.splice(i ? result.indexOf(categories[i - 1]) + 1 : 0, 0, category);
  });
  return result;
}

function applyStoreChoice(stores: Store[], { operation, remember }: Pending): Store[] {
  const { storeId } = operation;
  if (!remember || !storeId) return stores;
  const { nameKey } = remember;
  return stores.map((store) => {
    if (store.id !== storeId) return store;
    const before = store.products.find((product) => product.nameKey === nameKey);
    const choice = chosen(before ?? { category: null, icon: null }, operation);
    const others = store.products.filter((product) => product !== before);
    const empty = !choice.category && !choice.icon;
    return { ...store, products: empty ? others : [...others, { nameKey, ...choice }] };
  });
}

function applyChoice(products: Map<string, Remembered>, { operation, remember }: Pending): void {
  if (!remember || operation.storeId) return;
  const id = key(remember.listType, remember.nameKey);
  const before = products.get(id) ?? { ...remember, category: null, icon: null };
  products.set(id, { ...before, ...chosen(before, operation) });
}
