import { Injectable, signal } from '@angular/core';
import Dexie, { Table } from 'dexie';
import { firstValueFrom, from, timeout } from 'rxjs';
import type { Catalog } from '../catalog/catalog.store';
import { Pending, ShoppingList } from '../lists/list.models';

const PREFIX = 'waterpeijl-';
const CATALOG = 'huishouden';
const TIMEOUT_MS = 3_000;

export interface Stored {
  lists: ShoppingList[];
  queue: Pending[];
  catalog?: Catalog;
}

class UserDb extends Dexie {
  readonly lists!: Table<ShoppingList, string>;
  readonly queue!: Table<Pending, string>;
  /** One row. */
  readonly catalog!: Table<Catalog, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ lists: 'id', queue: 'operation.id, order, listId' });
    this.version(2).stores({ catalog: '' });
  }
}

/**
 * What this phone remembers: a database per user, so nobody sees or sends the changes of someone
 * else. The browser may block storage; the app then works from memory and nothing here fails.
 */
@Injectable({ providedIn: 'root' })
export class LocalDb {
  private readonly _persistent = signal(true);
  private db?: UserDb;

  /** False when changes are lost once the app closes. */
  readonly persistent = this._persistent.asReadonly();

  async open(userId: string): Promise<Stored> {
    this.db?.close();
    const db = (this.db = new UserDb(PREFIX + userId));
    this._persistent.set(true);
    const stored = await this.attempt(async () => ({
      lists: await db.lists.toArray(),
      queue: await db.queue.orderBy('order').toArray(),
      catalog: await db.catalog.get(CATALOG),
    }));
    if (stored) void this.deleteOthers(db.name).catch(() => undefined);
    return stored ?? { lists: [], queue: [] };
  }

  async saveList(list: ShoppingList): Promise<void> {
    await this.attempt((db) => db.lists.put(list));
  }

  /** Also removes the changes that can no longer be sent to it. */
  async removeList(id: string): Promise<void> {
    await this.attempt((db) =>
      db.transaction('rw', db.lists, db.queue, async () => {
        await db.lists.delete(id);
        await db.queue.where('listId').equals(id).delete();
      }),
    );
  }

  async saveCatalog(catalog: Catalog): Promise<void> {
    await this.attempt((db) => db.catalog.put(catalog, CATALOG));
  }

  async savePending(pending: Pending): Promise<void> {
    await this.attempt((db) => db.queue.put(pending));
  }

  async removePending(operationId: string): Promise<void> {
    await this.attempt((db) => db.queue.delete(operationId));
  }

  async clear(): Promise<void> {
    await this.attempt((db) => db.delete());
    this.db = undefined;
  }

  /** Someone who used this device before keeps only changes that still have to be sent. */
  private async deleteOthers(own: string): Promise<void> {
    for (const name of await Dexie.getDatabaseNames()) {
      if (!name.startsWith(PREFIX) || name === own) continue;
      const other = new UserDb(name);
      if (await other.queue.count()) other.close();
      else await other.delete();
    }
  }

  private async attempt<T>(action: (db: UserDb) => PromiseLike<T>): Promise<T | undefined> {
    const db = this.db;
    if (!db) return undefined;
    try {
      // Some browsers never answer when their storage is broken.
      return await firstValueFrom(from(action(db)).pipe(timeout(TIMEOUT_MS)));
    } catch {
      if (this.db === db) {
        this._persistent.set(false);
        this.db = undefined;
      }
      return undefined;
    }
  }
}
