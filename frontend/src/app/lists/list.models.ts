export type ListType = 'BOODSCHAPPEN' | 'ALGEMEEN';
export type ListRole = 'BEKIJKEN' | 'BEWERKEN' | 'EIGENAAR';

/** Needed now, or whenever it is on offer. */
export type Section = 'NU' | 'OOIT';

export interface ListSummary {
  id: string;
  name: string;
  type: ListType;
  role: ListRole;
  revision: number;
  ownHousehold: boolean;
  /** Without what waits in "Ooit". */
  openCount: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  type: ListType;
  role: ListRole;
  revision: number;
  /** Whether choices on this list are remembered for the household of this user. */
  ownHousehold: boolean;
  /** Own categories, and changes to the built-in ones. */
  categories: { id: string; name: string; icon: string | null }[];
  /** The usual order of the household; empty as long as nobody has changed it. */
  categoryOrder: string[];
  items: Item[];
}

export interface Item {
  id: string;
  name: string;
  /** Free text, such as "500 kg". The app never calculates with it. */
  quantity: string | null;
  /** How many: 2 with "500 kg" is two packs of 500 kg. */
  amount: number;
  note: string | null;
  status: 'OPEN' | 'GEKOCHT';
  /** Changes each time the item is put on the list again. */
  roundId: string;
  addedAt: string;
  boughtAt: string | null;
  section: Section;
  /** Null means that nobody has chosen one for this product. */
  category: string | null;
  icon: string | null;
}

/** An empty text clears a field. */
export type ItemFields = Partial<
  Record<'name' | 'quantity' | 'note' | 'category' | 'icon', string> & {
    section: Section;
    amount: number;
  }
>;

export interface Operation extends ItemFields {
  id: string;
  type: 'TOEVOEGEN' | 'WIJZIGEN' | 'AFVINKEN' | 'TERUGZETTEN' | 'VERWIJDEREN' | 'HERSTELLEN';
  itemId: string;
  roundId?: string;
  at: string;
  /** Only for AFVINKEN: the category as shown at that moment. */
  categoryName?: string;
  /** Where someone is shopping, or the only store for which a category or icon is chosen. */
  storeId?: string;
}

/** A change the server has not confirmed yet. */
export interface Pending {
  /** Changes are sent from low to high. */
  order: number;
  listId: string;
  operation: Operation;
  /** Only for undoing a deletion: what to show until the server answers. */
  item?: Item;
  /** The household remembers this choice for the product, on all lists of this kind or in one store. */
  remember?: { listType: ListType; nameKey: string };
}

export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Applies the choice of a category or icon. A choice for one store is not part of the item. */
export const choose = (item: Item, operation: Operation): Item =>
  operation.storeId ? item : { ...item, ...chosen(item, operation) };

export const chosen = (
  before: { category: string | null; icon: string | null },
  { category, icon }: Pick<Operation, 'category' | 'icon'>,
) => ({
  category: category === undefined ? before.category : category || null,
  icon: icon === undefined ? before.icon : icon || null,
});

/** Lists that an earlier version of the app kept on this phone miss the newer fields. */
export const complete = (list: ShoppingList): ShoppingList => ({
  ...list,
  categories: list.categories ?? [],
  categoryOrder: list.categoryOrder ?? [],
  items: list.items.map((item) => ({
    ...item,
    amount: item.amount ?? 1,
    section: item.section ?? 'NU',
    category: item.category ?? null,
    icon: item.icon ?? null,
  })),
});

const MAX_QUANTITY = 50;
export const MAX_AMOUNT = 999;

/** As shown on the list. Empty for one, without a text. */
export function amountText({ amount, quantity }: Item): string {
  if (!quantity) return amount > 1 ? `×${amount}` : '';
  return amount > 1 ? `${amount} × ${quantity}` : quantity;
}

/** Only a number is how many; any other text stays as it is. */
export function splitAmount(quantity: string): { amount?: number; quantity: string } {
  const text = quantity.trim();
  return /^[1-9]\d{0,2}$/.test(text) ? { amount: Number(text), quantity: '' } : { quantity: text };
}

/** The same rule as on the server: whoever wants another quantity still sees both. */
function combine(current: string | null, added: string | null): string | null {
  if (!current || !added) return added ?? current;
  if (current.split(' + ').includes(added)) return current;
  const both = `${current} + ${added}`;
  return both.length <= MAX_QUANTITY ? both : added;
}

/** Shows a change before the server has confirmed it. The server's answer replaces this result. */
export function applyOperation(items: Item[], operation: Operation, deleted?: Item): Item[] {
  const update = (change: (item: Item) => Item) =>
    items.map((item) => (item.id === operation.itemId ? change(item) : item));
  switch (operation.type) {
    case 'TOEVOEGEN': {
      const added: Item = {
        id: operation.itemId,
        name: operation.name!,
        quantity: operation.quantity || null,
        amount: operation.amount ?? 1,
        note: operation.note || null,
        status: 'OPEN',
        roundId: operation.roundId!,
        addedAt: operation.at,
        boughtAt: null,
        section: operation.section ?? 'NU',
        category: null,
        icon: null,
      };
      const existing = items.find((item) => nameKey(item.name) === nameKey(added.name));
      if (!existing) return [...items, added];
      // The server may have applied this change already, and even later ones.
      if (existing.roundId === added.roundId) return items;
      const { id, name, note, category, icon } = existing;
      const again =
        existing.status === 'GEKOCHT'
          ? { ...added, id, name, note, category, icon }
          : {
              ...existing,
              quantity: combine(existing.quantity, added.quantity),
              amount: Math.max(existing.amount, added.amount),
              note: added.note ?? note,
              section: added.section === 'NU' ? added.section : existing.section,
            };
      return items.map((item) => (item === existing ? again : item));
    }
    case 'WIJZIGEN':
      return update((item) => ({
        ...choose(
          // Another product; its own category is looked up again.
          nameKey(operation.name ?? item.name) === nameKey(item.name)
            ? item
            : { ...item, category: null, icon: null },
          operation,
        ),
        name: operation.name ?? item.name,
        section: operation.section ?? item.section,
        quantity: operation.quantity === undefined ? item.quantity : operation.quantity || null,
        amount: operation.amount ?? item.amount,
        note: operation.note === undefined ? item.note : operation.note || null,
      }));
    case 'AFVINKEN':
      return update((item) => ({ ...item, status: 'GEKOCHT', boughtAt: operation.at }));
    case 'TERUGZETTEN':
      return update((item) => ({ ...item, status: 'OPEN', boughtAt: null }));
    case 'VERWIJDEREN':
      return items.filter((item) => item.id !== operation.itemId);
    case 'HERSTELLEN':
      return deleted && !items.some((item) => item.id === operation.itemId)
        ? [...items, { ...deleted, id: operation.itemId }]
        : items;
  }
}
