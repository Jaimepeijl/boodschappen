import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalDb } from '../common/local-db';
import { ChangeQueue } from '../lists/change-queue';
import { Item, ListType, nameKey, Pending, Section, ShoppingList } from '../lists/list.models';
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

/** What the server remembers for this user. */
export interface Catalog {
  products: Remembered[];
  /** Most bought first. */
  bought: Bought[];
  categories: HouseholdCategory[];
}

export interface Look {
  /** Null on a general list, for a product without a category. */
  category: Category | null;
  icon: string | null;
  /** Whether somebody chose it, instead of the app. */
  ownCategory: boolean;
  ownIcon: boolean;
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

const EMPTY: Catalog = { products: [], bought: [], categories: [] };
const OTHER = CATEGORIES.at(-1)!;
const MAX_SUGGESTIONS = 5;
const MAX_FAVOURITES = 8;
const key = (listType: ListType, name: string) => `${listType} ${name}`;

/** Categories, icons and suggestions. Everything also works without a connection. */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly http = inject(HttpClient);
  private readonly db = inject(LocalDb);
  private readonly queue = inject(ChangeQueue);

  private readonly catalog = signal(EMPTY);
  /** Goes up when an answer that is still under way has become too old. */
  private version = 0;

  /** Including own choices that the server has not confirmed yet. */
  private readonly remembered = computed(() => {
    const products = new Map(this.catalog().products.map((p) => [key(p.listType, p.nameKey), p]));
    for (const pending of this.queue.pending()) applyChoice(products, pending);
    return products;
  });

  readonly ofHousehold = computed(() => this.catalog().categories);

  /** What this phone knew for the user; nothing after switching user or logging out. */
  restore(catalog = EMPTY): void {
    this.version++;
    this.catalog.set(catalog);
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
    this.keep({ ...this.catalog(), products: [...products.values()] });
  }

  private keep(catalog: Catalog): void {
    this.catalog.set(catalog);
    void this.db.saveCatalog(catalog);
  }

  /** The categories to choose from, in the order in which they are shown. */
  categories(list: ShoppingList): Category[] {
    return categoriesOf(list.type, list.categories);
  }

  look(item: Item, list: ShoppingList): Look {
    const remembered = list.ownHousehold
      ? this.remembered().get(key(list.type, nameKey(item.name)))
      : undefined;
    const found = list.type === 'BOODSCHAPPEN' ? categorize(item.name) : undefined;
    const id = item.category ?? remembered?.category ?? found?.category;
    const categories = this.categories(list);
    const category =
      categories.find((one) => one.id === id) ??
      (list.type === 'BOODSCHAPPEN' ? categories.at(-1)! : null);
    const ownIcon = item.icon ?? remembered?.icon;
    // Another phone may already have a newer app with more icons.
    const icon = [ownIcon, found?.icon, category?.icon].find(
      (one) => one && Object.hasOwn(ICONS, one),
    );
    return {
      category,
      icon: icon ?? null,
      ownCategory: !!(item.category ?? remembered?.category),
      ownIcon: !!ownIcon,
    };
  }

  group(items: Item[], list: ShoppingList): Group[] {
    const rows = items.map((item) => ({ item, look: this.look(item, list) }));
    const groups: Group[] = this.categories(list).map((category) => ({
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

/** Built-in categories with the changes of the household, or only its own ones. */
export function categoriesOf(
  type: ListType,
  own: readonly { id: string; name: string; icon: string | null }[],
): Category[] {
  if (type === 'ALGEMEEN') {
    return own
      .map((category) => ({ ...category, icon: category.icon ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }
  return CATEGORIES.map((category) => {
    const changed = own.find(({ id }) => id === category.id);
    return changed
      ? { id: category.id, name: changed.name, icon: changed.icon ?? category.icon }
      : category;
  });
}

function applyChoice(products: Map<string, Remembered>, { operation, remember }: Pending): void {
  if (!remember) return;
  const id = key(remember.listType, remember.nameKey);
  const before = products.get(id) ?? { ...remember, category: null, icon: null };
  const { category = before.category, icon = before.icon } = operation;
  products.set(id, { ...before, category: category || null, icon: icon || null });
}
