export type ListType = 'BOODSCHAPPEN' | 'ALGEMEEN';
export type ListRole = 'BEKIJKEN' | 'BEWERKEN' | 'EIGENAAR';

export interface ListSummary {
  id: string;
  name: string;
  type: ListType;
  role: ListRole;
  revision: number;
  openCount: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  type: ListType;
  role: ListRole;
  revision: number;
  items: Item[];
}

export interface Item {
  id: string;
  name: string;
  quantity: string | null;
  note: string | null;
  status: 'OPEN' | 'GEKOCHT';
  /** Changes each time the item is put on the list again. */
  roundId: string;
  addedAt: string;
  boughtAt: string | null;
}

export type ItemFields = Partial<Record<'name' | 'quantity' | 'note', string>>;

export interface Operation extends ItemFields {
  id: string;
  type: 'TOEVOEGEN' | 'WIJZIGEN' | 'AFVINKEN' | 'TERUGZETTEN' | 'VERWIJDEREN' | 'HERSTELLEN';
  itemId: string;
  roundId?: string;
  at: string;
}

/** A change the server has not confirmed yet. */
export interface Pending {
  /** Changes are sent from low to high. */
  order: number;
  listId: string;
  operation: Operation;
  /** Only for undoing a deletion: what to show until the server answers. */
  item?: Item;
}

export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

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
        note: operation.note || null,
        status: 'OPEN',
        roundId: operation.roundId!,
        addedAt: operation.at,
        boughtAt: null,
      };
      const existing = items.find((item) => nameKey(item.name) === nameKey(added.name));
      if (!existing) return [...items, added];
      // The server may have applied this change already, and even later ones.
      if (existing.status === 'OPEN' || existing.roundId === added.roundId) return items;
      return items.map((item) =>
        item === existing
          ? { ...added, id: existing.id, name: existing.name, note: existing.note }
          : item,
      );
    }
    case 'WIJZIGEN':
      return update((item) => ({
        ...item,
        name: operation.name ?? item.name,
        quantity: operation.quantity === undefined ? item.quantity : operation.quantity || null,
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
