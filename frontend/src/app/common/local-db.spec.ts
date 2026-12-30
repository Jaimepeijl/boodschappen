import { TestBed } from '@angular/core/testing';
import Dexie from 'dexie';
import { Pending, ShoppingList } from '../lists/list.models';
import { clearDatabases } from '../testing';
import { LocalDb } from './local-db';

const list = (id: string): ShoppingList => ({
  id,
  name: 'Week',
  type: 'BOODSCHAPPEN',
  role: 'EIGENAAR',
  revision: 1,
  ownHousehold: true,
  categories: [],
  items: [],
});
const pending = (id: string, order: number, listId = '7'): Pending => ({
  order,
  listId,
  operation: { id, type: 'VERWIJDEREN', itemId: 'a', at: '2027-01-01T10:00:00Z' },
});

/** The app after it was closed and opened again. */
function restart(): LocalDb {
  TestBed.resetTestingModule();
  return TestBed.inject(LocalDb);
}

describe('LocalDb', () => {
  beforeEach(clearDatabases);
  afterEach(() => vi.restoreAllMocks());

  it('bewaart lijsten en wijzigingen op volgorde', async () => {
    const db = restart();
    expect(await db.open('u1')).toEqual({ lists: [], queue: [] });
    await db.saveList(list('7'));
    await db.savePending(pending('b', 1));
    await db.savePending(pending('a', 2));
    await db.savePending(pending('c', 3));
    await db.removePending('c');
    expect(await restart().open('u1')).toEqual({
      lists: [list('7')],
      queue: [pending('b', 1), pending('a', 2)],
    });
  });

  it('verwijdert een lijst met de wijzigingen daarvan', async () => {
    const db = restart();
    await db.open('u1');
    await db.saveList(list('7'));
    await db.savePending(pending('a', 1));
    await db.savePending(pending('b', 2, '8'));
    await db.removeList('7');
    expect(await restart().open('u1')).toEqual({ lists: [], queue: [pending('b', 2, '8')] });
  });

  it('houdt gegevens van gebruikers gescheiden en bewaart alleen wat nog verstuurd moet worden', async () => {
    let db = restart();
    await db.open('u1');
    await db.saveList(list('7'));
    await db.savePending(pending('a', 1));
    db = restart();
    expect(await db.open('u2')).toEqual({ lists: [], queue: [] });
    await db.saveList(list('8'));
    db = restart();
    expect((await db.open('u1')).queue).toEqual([pending('a', 1)]);
    await vi.waitFor(async () => expect(await Dexie.getDatabaseNames()).toEqual(['waterpeijl-u1']));
  });

  it('bewaart wat het huishouden onthoudt, ook als de vorige versie al gegevens had', async () => {
    const old = new Dexie('waterpeijl-u1');
    old.version(1).stores({ lists: 'id', queue: 'operation.id, order, listId' });
    await old.table('lists').put(list('7'));
    await old.table('queue').put(pending('a', 1));
    old.close();
    const catalog = {
      products: [{ listType: 'ALGEMEEN' as const, nameKey: 'trui', category: 'x', icon: null }],
      bought: [],
      categories: [],
    };
    const db = restart();
    expect(await db.open('u1')).toEqual({ lists: [list('7')], queue: [pending('a', 1)] });
    await db.saveCatalog(catalog);
    expect((await restart().open('u1')).catalog).toEqual(catalog);
  });

  it('wist alles bij het uitloggen', async () => {
    const db = restart();
    await db.open('u1');
    await db.savePending(pending('a', 1));
    await db.clear();
    expect(await Dexie.getDatabaseNames()).toEqual([]);
  });

  it('werkt door zonder opslag', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Geblokkeerd', 'SecurityError');
    });
    const db = restart();
    expect(await db.open('u1')).toEqual({ lists: [], queue: [] });
    expect(db.persistent()).toBe(false);
    await db.saveList(list('7'));
    await db.savePending(pending('a', 1));
    await db.removePending('a');
    await db.removeList('7');
    await db.clear();
  });

  it('wacht niet eeuwig op opslag die niet antwoordt', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest);
    vi.useFakeTimers();
    const opened = restart().open('u1');
    await vi.advanceTimersByTimeAsync(3_000);
    vi.useRealTimers();
    expect(await opened).toEqual({ lists: [], queue: [] });
  });
});
