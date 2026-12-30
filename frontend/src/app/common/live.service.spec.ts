import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionService, User } from '../account/session.service';
import { JAIME } from '../testing';
import { LiveService } from './live.service';

/** The browser's side of the connection, controlled by the test. */
class FakeEventSource extends EventTarget {
  static all: FakeEventSource[] = [];
  closed = false;
  constructor(readonly url: string) {
    super();
    FakeEventSource.all.push(this);
  }
  close(): void {
    this.closed = true;
  }
  receive(name: string, data: object = {}): void {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
  }
  static get open(): FakeEventSource[] {
    return this.all.filter((source) => !source.closed);
  }
}

describe('LiveService', () => {
  const handlers = { list: vi.fn(), lists: vi.fn(), trips: vi.fn(), baby: vi.fn() };
  let hidden = false;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    FakeEventSource.all = [];
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    handlers.list.mockClear();
    handlers.lists.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(LiveService).start(handlers);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function login(user: User | null): Promise<void> {
    void TestBed.inject(SessionService).load();
    TestBed.inject(HttpTestingController).expectOne('/api/session').flush({ user });
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  }

  function show(visible: boolean): void {
    hidden = !visible;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('hoort dat er een tocht veranderde', async () => {
    await login(JAIME);
    handlers.trips.mockClear();
    FakeEventSource.open[0].receive('tochten');
    expect(handlers.trips).toHaveBeenCalledTimes(1);
  });

  it('hoort dat er iets over de baby is bijgehouden', async () => {
    await login(JAIME);
    FakeEventSource.open[0].receive('baby');
    expect(handlers.baby).toHaveBeenCalledTimes(1);
  });

  it('is alleen verbonden als iemand is ingelogd en de app zichtbaar is', async () => {
    TestBed.tick();
    expect(FakeEventSource.all.length).toBe(0);
    await login(JAIME);
    expect(FakeEventSource.open.map((source) => source.url)).toEqual([
      '/api/events?ngsw-bypass=true',
    ]);
    show(false);
    expect(FakeEventSource.open.length).toBe(0);
    show(true);
    expect(FakeEventSource.open.length).toBe(1);
    TestBed.inject(SessionService).forget();
    TestBed.tick();
    expect(FakeEventSource.open.length).toBe(0);
    show(true);
    expect(FakeEventSource.open.length).toBe(0);
  });

  it('geeft door wat er is veranderd', async () => {
    await login(JAIME);
    const [source] = FakeEventSource.open;
    source.receive('verbonden');
    expect(handlers.lists).toHaveBeenCalledTimes(1);
    source.receive('lijsten');
    expect(handlers.lists).toHaveBeenCalledTimes(2);
    source.receive('lijst', { id: '7', revision: 4 });
    expect(handlers.list).toHaveBeenCalledExactlyOnceWith('7', 4);
    source.receive('ping');
    expect(handlers.lists).toHaveBeenCalledTimes(2);
  });

  it('vervangt een verbinding waar 45 seconden niets uit komt', async () => {
    await login(JAIME);
    const [source] = FakeEventSource.open;
    source.receive('verbonden');
    vi.advanceTimersByTime(40_000);
    source.receive('ping');
    vi.advanceTimersByTime(42_000);
    expect(FakeEventSource.open).toEqual([source]);
    vi.advanceTimersByTime(3_000);
    expect(source.closed).toBe(true);
    expect(FakeEventSource.open.length).toBe(1);
  });

  it('verbindt na een fout opnieuw, met steeds langere pauzes', async () => {
    await login(JAIME);
    for (const pause of [2, 4, 8, 16, 30, 30]) {
      const [source] = FakeEventSource.open;
      source.dispatchEvent(new Event('error'));
      expect(source.closed).toBe(true);
      vi.advanceTimersByTime(pause * 1_000 - 1);
      expect(FakeEventSource.open.length).toBe(0);
      vi.advanceTimersByTime(1);
      expect(FakeEventSource.open.length).toBe(1);
    }
    FakeEventSource.open[0].receive('verbonden');
    FakeEventSource.open[0].dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(2_000);
    expect(FakeEventSource.open.length).toBe(1);
  });

  it('controleert na een fout meteen of de server nog bereikbaar is', async () => {
    await login(JAIME);
    const http = TestBed.inject(HttpTestingController);
    http.expectNone('/api/status');
    FakeEventSource.open[0].dispatchEvent(new Event('error'));
    http.expectOne('/api/status');
  });

  it('verbindt meteen als je terugkomt in de app', async () => {
    await login(JAIME);
    for (let i = 0; i < 4; i++) {
      FakeEventSource.open[0].dispatchEvent(new Event('error'));
      vi.advanceTimersByTime(30_000);
    }
    FakeEventSource.open[0].dispatchEvent(new Event('error'));
    show(false);
    show(true);
    expect(FakeEventSource.open.length).toBe(1);
  });
});
