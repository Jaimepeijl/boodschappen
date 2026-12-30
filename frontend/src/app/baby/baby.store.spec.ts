import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionService, User } from '../account/session.service';
import { apiInterceptor } from '../common/api.interceptor';
import { ToastService } from '../common/toast';
import { ListStore } from '../lists/list.store';
import { anEntry, ANNA, clearDatabases, EMMA, JAIME } from '../testing';
import { Baby, Entry } from './baby.models';
import { BabyStore } from './baby.store';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const DAY = 24 * 60;
const url = (id: string) => `/api/baby/${EMMA.id}/entries/${id}`;

/** The app on one phone. Opening it again keeps what the phone stored. */
class Phone {
  readonly store = TestBed.inject(BabyStore);
  readonly http = TestBed.inject(HttpTestingController);
  readonly toasts = TestBed.inject(ToastService);

  static async open(user: User | 'offline'): Promise<Phone> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const phone = new Phone();
    TestBed.inject(ListStore);
    await phone.settle();
    void TestBed.inject(SessionService)
      .load()
      .catch(() => undefined);
    const request = phone.http.expectOne('/api/session');
    if (user === 'offline') request.error(new ProgressEvent('error'));
    else request.flush({ user });
    await phone.settle();
    return phone;
  }

  /** Opened, and the server has said what it knows. */
  static async ready(entries: Entry[] = [], user = JAIME): Promise<Phone> {
    const phone = await Phone.open(user);
    await phone.overview(entries);
    return phone;
  }

  async settle(): Promise<void> {
    for (let i = 0; i < 15; i++) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  async overview(entries: Entry[], baby: Baby | null = EMMA): Promise<void> {
    this.http.expectOne('/api/baby').flush({ baby, entries });
    await this.settle();
  }

  /** Answers the only open request for this entry and returns what was sent. */
  async answer(method: string, id: string, body: object | null, status = 200): Promise<object> {
    const request = this.http.expectOne({ method, url: url(id) });
    if (status) request.flush(body, { status, statusText: 'x' });
    else request.error(new ProgressEvent('error'));
    await this.settle();
    return request.request.body;
  }

  async reconnect(): Promise<void> {
    for (const request of this.http.match('/api/status')) if (!request.cancelled) request.flush({});
    await this.settle();
  }

  get ids(): string[] {
    return this.store.entries().map(({ id }) => id);
  }
}

describe('BabyStore', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearDatabases();
  });
  afterEach(() => TestBed.resetTestingModule());

  it('toont wat de server weet, het nieuwste bovenaan', async () => {
    const phone = await Phone.ready([
      anEntry('a', { startedAt: ago(20) }),
      anEntry('b', { startedAt: ago(5) }),
    ]);
    expect(phone.store.baby()).toEqual(EMMA);
    expect(phone.ids).toEqual(['b', 'a']);
  });

  it('toont een registratie meteen en stuurt die één keer', async () => {
    const phone = await Phone.ready();
    const entry = anEntry('a', { note: 'Rood' });
    phone.store.add(entry);
    expect(phone.ids).toEqual(['a']);
    await phone.settle();
    const { id, by, ...fields } = entry;
    expect(await phone.answer('PUT', 'a', { entry, deleted: false })).toEqual(fields);
    expect(phone.store.pending()).toEqual([]);
    expect(phone.ids).toEqual(['a']);
    phone.http.expectNone({ url: url('a') });
  });

  it('bewaart een registratie zonder verbinding, ook na opnieuw openen', async () => {
    await Phone.ready([anEntry('oud', { startedAt: ago(60) })]);
    let phone = await Phone.open('offline');
    const entry = anEntry('a');
    phone.store.add(entry);
    phone.store.change(entry, { detail: 'VIES' });
    await phone.settle();
    phone = await Phone.open('offline');
    expect(phone.store.baby()).toEqual(EMMA);
    expect(phone.ids).toEqual(['a', 'oud']);
    expect(phone.store.entries()[0].detail).toBe('VIES');
    phone = await Phone.open(JAIME);
    expect(await phone.answer('PUT', 'a', { entry, deleted: false })).toMatchObject({
      detail: 'NAT',
      startedAt: entry.startedAt,
    });
    const changed = { ...entry, detail: 'VIES' };
    expect(await phone.answer('PATCH', 'a', { entry: changed, deleted: false })).toEqual({
      detail: 'VIES',
    });
    expect(phone.store.pending()).toEqual([]);
    expect((await Phone.open('offline')).store.pending()).toEqual([]);
  });

  it('stuurt na een verloren antwoord dezelfde registratie opnieuw', async () => {
    const phone = await Phone.ready();
    const entry = anEntry('a');
    phone.store.add(entry);
    await phone.settle();
    const first = await phone.answer('PUT', 'a', null, 0);
    expect(phone.store.unsent()).toBe(1);
    expect(phone.ids).toEqual(['a']);
    await phone.reconnect();
    // Anna changed it meanwhile; the server returns it as it is now.
    const now = { ...entry, detail: 'ALLEBEI' };
    expect(await phone.answer('PUT', 'a', { entry: now, deleted: false })).toEqual(first);
    expect(phone.store.unsent()).toBe(0);
    expect(phone.store.entries()).toEqual([now]);
  });

  it('stuurt alleen de velden die veranderden', async () => {
    const entry = anEntry('a', { type: 'SLAAP', detail: null, startedAt: ago(60) });
    const phone = await Phone.ready([entry]);
    phone.store.change(entry, { note: 'Onrustig' });
    await phone.settle();
    const ended = { ...entry, note: 'Onrustig', endedAt: ago(5) };
    expect(await phone.answer('PATCH', 'a', { entry: ended, deleted: false })).toEqual({
      note: 'Onrustig',
    });
    expect(phone.store.entries()).toEqual([ended]);
  });

  it('verliest niets als je wijzigt terwijl er wordt verstuurd', async () => {
    const phone = await Phone.ready();
    const entry = anEntry('a');
    phone.store.add(entry);
    await phone.settle();
    phone.store.change(entry, { detail: 'VIES' });
    await phone.answer('PUT', 'a', { entry, deleted: false });
    expect(phone.store.entries()[0].detail).toBe('VIES');
    phone.store.change(entry, { detail: 'ALLEBEI', note: 'Rood' });
    await phone.settle();
    const dirty = { ...entry, detail: 'VIES' };
    expect(await phone.answer('PATCH', 'a', { entry: dirty, deleted: false })).toEqual({
      detail: 'VIES',
    });
    expect(phone.store.entries()[0]).toMatchObject({ detail: 'ALLEBEI', note: 'Rood' });
    const both = { ...entry, detail: 'ALLEBEI', note: 'Rood' };
    expect(await phone.answer('PATCH', 'a', { entry: both, deleted: false })).toEqual({
      detail: 'ALLEBEI',
      note: 'Rood',
    });
    expect(phone.store.pending()).toEqual([]);
    expect(phone.store.entries()).toEqual([both]);
  });

  it('verbergt een registratie niet door een antwoord van daarvoor', async () => {
    const phone = await Phone.ready();
    void phone.store.refresh();
    await phone.settle();
    const entry = anEntry('a');
    phone.store.add(entry);
    await phone.settle();
    await phone.answer('PUT', 'a', { entry, deleted: false });
    await phone.overview([]);
    expect(phone.ids).toEqual(['a']);
    await phone.overview([entry]);
    expect(phone.ids).toEqual(['a']);
    phone.http.expectNone('/api/baby');
  });

  it('haalt alles opnieuw op als er tijdens het versturen iets nieuws binnenkwam', async () => {
    const entry = anEntry('a');
    const phone = await Phone.ready([entry]);
    void phone.store.refresh();
    phone.store.change(entry, { note: 'Rood' });
    await phone.settle();
    const newest = { ...entry, note: 'Rood', detail: 'VIES' as const };
    await phone.overview([newest]);
    // Made before Anna's change, but arrives later.
    await phone.answer('PATCH', 'a', { entry: { ...entry, note: 'Rood' }, deleted: false });
    await phone.overview([newest]);
    expect(phone.store.entries()).toEqual([newest]);
  });

  it('haalt pas na het versturen alles op, en dan één keer', async () => {
    const phone = await Phone.ready();
    const entries = ['a', 'b', 'c'].map((id) => anEntry(id));
    for (const entry of entries) phone.store.add(entry);
    await phone.settle();
    for (const entry of entries) {
      // The server also tells the sender that something changed.
      void phone.store.refresh();
      await phone.settle();
      phone.http.expectNone('/api/baby');
      await phone.answer('PUT', entry.id, { entry, deleted: false });
    }
    await phone.overview(entries);
    expect(phone.ids.length).toBe(3);
    phone.http.expectNone('/api/baby');
  });

  it('gaat na een geweigerde registratie door met de volgende', async () => {
    const phone = await Phone.ready();
    const good = anEntry('b');
    phone.store.add(anEntry('a'));
    phone.store.add(good);
    await phone.settle();
    await phone.answer('PUT', 'a', { code: 'ENTRY_INVALID' }, 400);
    await phone.answer('PUT', 'b', { entry: good, deleted: false });
    expect(phone.store.pending()).toEqual([]);
    expect(phone.ids).toEqual(['b']);
    expect(phone.toasts.toast()?.text).toBe(
      'Dit kon niet worden opgeslagen. Controleer de tijden.',
    );
    await phone.overview([good]);
  });

  it('vergeet de baby als bijhouden is uitgezet', async () => {
    const phone = await Phone.ready([anEntry('oud')]);
    for (const id of ['a', 'b']) phone.store.add(anEntry(id));
    await phone.settle();
    const show = vi.spyOn(phone.toasts, 'show');
    await phone.answer('PUT', 'a', { code: 'NOT_FOUND' }, 404);
    await phone.answer('PUT', 'b', { code: 'NOT_FOUND' }, 404);
    expect(phone.store.baby()).toBeNull();
    expect(phone.ids).toEqual([]);
    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toContain('De baby is niet meer beschikbaar.');
    await phone.overview([], { ...EMMA, enabled: false });
    expect(phone.store.baby()?.enabled).toBe(false);
    expect((await Phone.open('offline')).ids).toEqual([]);
  });

  it('zegt dat een onverstuurde registratie weg is als de oppas is verwijderd', async () => {
    const sitting = { ...EMMA, sitter: true };
    const phone = await Phone.open(JAIME);
    await phone.overview([anEntry('oud')], sitting);
    phone.store.add(anEntry('a'));
    await phone.settle();
    await phone.answer('PUT', 'a', null, 0);
    const later = await Phone.open(JAIME);
    const show = vi.spyOn(later.toasts, 'show');
    expect(later.ids).toEqual(['a', 'oud']);
    await later.answer('PUT', 'a', { code: 'NOT_FOUND' }, 404);
    for (const request of later.http.match('/api/baby')) request.flush({ baby: null, entries: [] });
    await later.settle();
    expect(show.mock.calls[0][0]).toContain('Wat nog niet verstuurd was, is niet bewaard.');
    expect(later.store.baby()).toBeNull();
    expect(later.store.pending()).toEqual([]);
  });

  it('verwijdert en herstelt zonder verbinding', async () => {
    const entry = anEntry('a');
    await Phone.ready([entry]);
    let phone = await Phone.open('offline');
    phone.store.remove(entry);
    expect(phone.ids).toEqual([]);
    await phone.settle();
    phone = await Phone.open('offline');
    expect(phone.ids).toEqual([]);
    phone.store.restore(entry);
    expect(phone.ids).toEqual(['a']);
    await phone.settle();
    phone = await Phone.open(JAIME);
    expect(await phone.answer('PATCH', 'a', { entry, deleted: false })).toEqual({ deleted: false });
    expect(phone.ids).toEqual(['a']);
  });

  it('toont een herstelde registratie meteen, ook als het verwijderen al was verstuurd', async () => {
    const entry = anEntry('a');
    const phone = await Phone.ready([entry]);
    phone.store.remove(entry);
    await phone.settle();
    expect(await phone.answer('PATCH', 'a', { entry, deleted: true })).toEqual({ deleted: true });
    expect(phone.ids).toEqual([]);
    phone.store.restore(entry);
    expect(phone.ids).toEqual(['a']);
  });

  it('wijzigt ook een oude registratie, die niet bij de laatste 14 dagen komt', async () => {
    const phone = await Phone.ready([anEntry('nieuw')]);
    const old = anEntry('oud', { startedAt: ago(30 * DAY) });
    phone.store.change(old, { note: 'Later bedacht' });
    expect(phone.ids).toEqual(['nieuw']);
    await phone.settle();
    const changed = { ...old, note: 'Later bedacht' };
    expect(await phone.answer('PATCH', 'oud', { entry: changed, deleted: false })).toEqual({
      note: 'Later bedacht',
    });
    expect(phone.ids).toEqual(['nieuw']);
  });

  it('laat een andere gebruiker niets zien en verstuurt niets op diens naam', async () => {
    await Phone.ready([anEntry('oud')]);
    let phone = await Phone.open('offline');
    phone.store.add(anEntry('a'));
    await phone.settle();
    phone = await Phone.open(ANNA);
    expect(phone.ids).toEqual([]);
    expect(phone.store.pending()).toEqual([]);
    await phone.overview([]);
    phone.http.expectNone({ url: url('a') });
    phone = await Phone.open(JAIME);
    const sent = phone.http.expectOne({ method: 'PUT', url: url('a') });
    expect(sent.request.headers.get('X-User')).toBe(JAIME.id);
  });

  it('bewaart onverstuurde registraties als je bent uitgelogd', async () => {
    const phone = await Phone.ready();
    phone.store.add(anEntry('a'));
    await phone.settle();
    await phone.answer('PUT', 'a', null, 401);
    expect((await Phone.open(JAIME)).store.pending().length).toBe(1);
  });

  it('probeert het later opnieuw als de server een fout geeft', async () => {
    const phone = await Phone.ready();
    vi.useFakeTimers();
    try {
      phone.store.add(anEntry('a'));
      await vi.advanceTimersByTimeAsync(100);
      phone.http.expectOne(url('a')).flush(null, { status: 500, statusText: 'x' });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(phone.store.unsent()).toBe(1);
      phone.http.expectNone(url('a'));
      await vi.advanceTimersByTimeAsync(2_000);
      phone.http.expectOne(url('a'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('wacht niet op de lijsten', async () => {
    const phone = await Phone.open(JAIME);
    phone.http.expectOne('/api/lists');
    await phone.overview([anEntry('a')]);
    expect(phone.ids).toEqual(['a']);
  });

  it('wist alles bij het uitloggen', async () => {
    const phone = await Phone.ready([anEntry('a')]);
    phone.store.add(anEntry('b'));
    await TestBed.inject(ListStore).forget();
    expect(phone.store.baby()).toBeNull();
    expect(phone.ids).toEqual([]);
    expect(phone.store.pending()).toEqual([]);
  });
});
