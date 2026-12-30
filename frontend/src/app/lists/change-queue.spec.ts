import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Dexie from 'dexie';
import { SessionService, User } from '../account/session.service';
import { apiInterceptor } from '../common/api.interceptor';
import { LocalDb } from '../common/local-db';
import { ANNA, clearDatabases, JAIME } from '../testing';
import { ChangeQueue, QueueListener } from './change-queue';
import { Item, Operation } from './list.models';

const wait = async () => {
  for (let i = 0; i < 12; i++) await new Promise((resolve) => setTimeout(resolve));
};
const url = '/api/lists/7/operations';
const change = (id: string, fields: Partial<Operation> = {}): Operation => ({
  id,
  type: 'VERWIJDEREN',
  itemId: 'melk',
  at: '2027-01-01T10:00:00Z',
  ...fields,
});
const milk = (fields: Partial<Item> = {}): Item => ({
  id: 'melk',
  name: 'Melk',
  quantity: null,
  note: null,
  status: 'OPEN',
  roundId: 'r1',
  addedAt: '2027-01-01T10:00:00Z',
  boughtAt: null,
  section: 'NU',
  category: null,
  icon: null,
  ...fields,
});

/** One tab, or the app after it was closed and opened again. */
class Phone {
  readonly db = TestBed.inject(LocalDb);
  readonly queue = TestBed.inject(ChangeQueue);
  readonly http = TestBed.inject(HttpTestingController);
  readonly listener = {
    confirmed: vi.fn<QueueListener['confirmed']>(),
    refused: vi.fn<QueueListener['refused']>(async () => undefined),
    finished: vi.fn<QueueListener['finished']>(),
  };

  static async open(owner: User): Promise<Phone> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const phone = new Phone();
    phone.queue.listener = phone.listener;
    phone.queue.restore(owner.id, (await phone.db.open(owner.id)).queue);
    return phone;
  }

  async login(user: User): Promise<void> {
    void TestBed.inject(SessionService).load();
    this.http.expectOne('/api/session').flush({ user });
    await wait();
    void this.queue.send();
    await wait();
  }

  async answer(body: object, status = 200): Promise<Operation> {
    const request = this.http.expectOne(url);
    request.flush(body, { status, statusText: 'x' });
    await wait();
    return request.request.body;
  }

  async stored(): Promise<string[]> {
    const db = new Dexie(`waterpeijl-${JAIME.id}`);
    await db.open();
    const rows = await db.table('queue').orderBy('order').toArray();
    db.close();
    return rows.map((row) => row.operation.id);
  }
}

describe('ChangeQueue', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearDatabases();
  });

  it('bewaart een wijziging voordat die wordt verstuurd', async () => {
    const phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    let saved!: () => void;
    vi.spyOn(phone.db, 'savePending').mockReturnValue(new Promise((resolve) => (saved = resolve)));
    phone.queue.add('7', change('a'));
    expect(phone.queue.pending().length).toBe(1);
    await wait();
    phone.http.expectNone(url);
    saved();
    await wait();
    await phone.answer({ revision: 2, item: milk(), deleted: true });
    expect(phone.queue.pending()).toEqual([]);
  });

  it('stuurt na opnieuw openen alles op volgorde, zodra vaststaat wie is ingelogd', async () => {
    let phone = await Phone.open(JAIME);
    for (const id of ['c', 'a', 'b']) phone.queue.add('7', change(id));
    await wait();
    phone = await Phone.open(JAIME);
    void phone.queue.send();
    await wait();
    phone.http.expectNone(url);
    await phone.login(JAIME);
    const sent = [];
    for (let i = 0; i < 3; i++) {
      sent.push((await phone.answer({ revision: 1, item: milk(), deleted: true })).id);
    }
    expect(sent).toEqual(['c', 'a', 'b']);
    expect(phone.listener.refused).not.toHaveBeenCalled();
    expect(await phone.stored()).toEqual([]);
  });

  it('zet nieuwe wijzigingen achter bewaarde wijzigingen', async () => {
    let phone = await Phone.open(JAIME);
    phone.queue.add('7', change('b'));
    await wait();
    phone = await Phone.open(JAIME);
    phone.queue.add('7', change('a'));
    await wait();
    expect(await phone.stored()).toEqual(['b', 'a']);
  });

  it('onthoudt ook na opnieuw openen onder welk nummer de server een product kent', async () => {
    let phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    phone.queue.add(
      '7',
      change('a', { type: 'TOEVOEGEN', itemId: 'x', roundId: 'rx', name: 'Melk' }),
    );
    phone.queue.add('7', change('b', { type: 'AFVINKEN', itemId: 'x', roundId: 'rx' }));
    await wait();
    await phone.answer({ revision: 2, item: milk(), deleted: false });
    phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    expect(await phone.answer({ revision: 3, item: milk(), deleted: false })).toMatchObject({
      id: 'b',
      itemId: 'melk',
      roundId: 'r1',
    });
  });

  it('bewaart alles als de sessie is verlopen en stuurt niets namens een ander', async () => {
    const phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    phone.queue.add('7', change('a'));
    await wait();
    await phone.answer({}, 401);
    expect(await phone.stored()).toEqual(['a']);
    await phone.login(ANNA);
    phone.http.expectNone(url);
    await phone.login(JAIME);
    expect((await phone.answer({ revision: 2, item: milk(), deleted: true })).id).toBe('a');
  });

  it('stuurt niets namens een ander als die in een ander tabblad heeft ingelogd', async () => {
    const phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    phone.queue.add('7', change('a'));
    await wait();
    const request = phone.http.expectOne(url);
    expect(request.request.headers.get('X-User')).toBe(JAIME.id);
    request.flush({ code: 'USER_CHANGED' }, { status: 409, statusText: 'x' });
    await wait();
    phone.http.expectOne('/api/session').flush({ user: ANNA });
    await wait();
    expect(phone.listener.refused).not.toHaveBeenCalled();
    expect(await phone.stored()).toEqual(['a']);
    phone.http.expectNone(url);
  });

  it('meldt een weigering en laat wijzigingen van een geweigerd nieuw product vallen', async () => {
    const phone = await Phone.open(JAIME);
    await phone.login(JAIME);
    phone.queue.add('7', change('a', { type: 'TOEVOEGEN', itemId: 'x', roundId: 'rx', name: 'M' }));
    phone.queue.add('7', change('b', { type: 'AFVINKEN', itemId: 'x', roundId: 'rx' }));
    await wait();
    await phone.answer({ code: 'ITEM_NAME_INVALID' }, 400);
    expect(phone.listener.refused).toHaveBeenCalledTimes(1);
    expect(phone.listener.finished).toHaveBeenCalled();
    expect(phone.queue.pending()).toEqual([]);
    expect(await phone.stored()).toEqual([]);
  });

  it('laat in twee tabbladen elkaars latere wijzigingen staan', async () => {
    const first = await Phone.open(JAIME);
    first.queue.add('7', change('a'));
    await wait();
    // The second tab knows change a; b is made in the first tab afterwards.
    const second = await Phone.open(JAIME);
    first.queue.add('7', change('b'));
    await wait();
    await second.login(JAIME);
    await second.answer({ revision: 2, item: milk(), deleted: true });
    expect(second.queue.pending()).toEqual([]);
    expect(await second.stored()).toEqual(['b']);
  });
});
