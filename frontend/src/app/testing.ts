import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideServiceWorker } from '@angular/service-worker';
import Dexie from 'dexie';
import { afterEach, beforeEach, vi } from 'vitest';
import { SessionService, User } from './account/session.service';
import { App } from './app';
import { routes } from './app.routes';
import { Baby, Entry } from './baby/baby.models';
import { Catalog, Store } from './catalog/catalog.store';
import { apiInterceptor } from './common/api.interceptor';
import { Item, ShoppingList } from './lists/list.models';
import { Trip } from './trips/trip.store';

export const JAIME: User = {
  id: 'u1',
  username: 'jaime',
  displayName: 'Jaime',
  household: { id: 'h1', name: 'Familie', role: 'BEHEERDER' },
};
export const ANNA: User = {
  id: 'u2',
  username: 'anna',
  displayName: 'Anna',
  household: { id: 'h1', name: 'Familie', role: 'LID' },
};
export const GUEST: User = { id: 'u3', username: 'gast', displayName: 'Gast', household: null };

export const EMMA: Baby = { id: 'b1', name: 'Emma', enabled: true };

/** A wet nappy, just now. */
export const anEntry = (id: string, change: Partial<Entry> = {}): Entry => ({
  id,
  type: 'LUIER',
  detail: 'NAT',
  amountMl: null,
  note: null,
  startedAt: new Date().toISOString(),
  endedAt: null,
  by: 'Jaime',
  ...change,
});

export const anItem = (id: string, name: string, change: Partial<Item> = {}): Item => ({
  id,
  name,
  quantity: null,
  amount: 1,
  note: null,
  status: 'OPEN',
  roundId: `r-${id}`,
  addedAt: '2027-01-01T10:00:00Z',
  boughtAt: null,
  section: 'NU',
  category: null,
  icon: null,
  ...change,
});

export const aList = (
  id: string,
  items: Item[],
  change: Partial<ShoppingList> = {},
): ShoppingList => ({
  id,
  name: `Lijst ${id}`,
  type: 'BOODSCHAPPEN',
  role: 'EIGENAAR',
  revision: 1,
  ownHousehold: true,
  categories: [],
  categoryOrder: [],
  items,
  ...change,
});

export const aStore = (id: string, name: string, change: Partial<Store> = {}): Store => ({
  id,
  name,
  categoryOrder: [],
  categories: [],
  products: [],
  ...change,
});

export const aTrip = (id: string, change: Partial<Trip> = {}): Trip => ({
  id,
  startedAt: new Date(Date.now() - 3_600_000).toISOString(),
  endedAt: new Date(Date.now() - 600_000).toISOString(),
  answered: false,
  products: 4,
  stores: ['Dorpsstraat'],
  unknownStore: false,
  buyers: [{ id: 'u1', name: 'Jaime' }],
  companions: [],
  candidates: [
    { id: 'u2', name: 'Anna' },
    { id: 'u4', name: 'Tom' },
  ],
  ...change,
});

export const aCatalog = (change: Partial<Catalog> = {}): Catalog => ({
  products: [],
  bought: [],
  categories: [],
  orders: {},
  stores: [],
  ...change,
});

/** The text as people see it. */
export const plain = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

export async function clearDatabases(): Promise<void> {
  for (const name of await Dexie.getDatabaseNames()) await Dexie.delete(name);
}

/** Opens a page of the real app; only the server is replaced. */
export class TestApp {
  readonly http = TestBed.inject(HttpTestingController);

  private constructor(readonly harness: RouterTestingHarness) {}

  /** The real pages; only the server and the service worker are replaced. */
  static configure(): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideServiceWorker('sw.js', { enabled: false }),
      ],
    });
  }

  /** With `keep` this is the app being opened again on the same phone. */
  static async open(
    url: string,
    user: User | null | 'offline',
    { keep = false } = {},
  ): Promise<TestApp> {
    if (keep) TestBed.resetTestingModule();
    else {
      localStorage.clear();
      await clearDatabases();
    }
    TestApp.configure();
    const app = new TestApp(await RouterTestingHarness.create());
    void app.harness.navigateByUrl(url);
    await app.settle();
    for (const request of app.http.match('/api/session')) {
      if (user === 'offline') request.error(new ProgressEvent('error'));
      else request.flush({ user });
    }
    await app.settle();
    return app;
  }

  /** Opens the first of these lists; afterwards the phone knows all of them. */
  static async openLists(lists: ShoppingList[], catalog = aCatalog(), user: User = JAIME) {
    const app = await TestApp.open(`/lijsten/${lists[0].id}`, user);
    await app.answer('GET', `/api/lists/${lists[0].id}`, lists[0]);
    await app.answer(
      'GET',
      '/api/lists',
      lists.map(({ items, ...one }) => ({ ...one, openCount: items.length })),
    );
    for (const other of lists.slice(1)) await app.answer('GET', `/api/lists/${other.id}`, other);
    await app.answer('GET', '/api/catalog', catalog);
    await app.answer('GET', '/api/baby', { baby: null, entries: [] });
    return app;
  }

  get page(): HTMLElement {
    return this.harness.fixture.nativeElement;
  }

  get text(): string {
    return (this.page.textContent ?? '').replace(/\s+/g, ' ');
  }

  /** Pages that are loaded separately take a moment. Leaves the clock alone. */
  async arrive(): Promise<void> {
    const router = TestBed.inject(Router);
    for (let i = 0; i < 40 && router.url === '/'; i++) await this.settle();
    if (router.url === '/') throw new Error('De pagina is niet geopend');
    await this.settle();
  }

  async settle(): Promise<void> {
    for (let i = 0; i < 12; i++) await this.tick();
  }

  private async tick(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    this.harness.fixture.detectChanges();
  }

  /** Answers the only open request to this address. */
  async answer(method: string, url: string, body: unknown = null, status = 200): Promise<unknown> {
    const request = this.http.expectOne({ method, url });
    if (status === 0) request.error(new ProgressEvent('error'));
    else request.flush(body as object, { status, statusText: 'x' });
    await this.settle();
    return request.request.body;
  }

  button(name: string): HTMLButtonElement {
    const found = this.findButton(name);
    if (!found) throw new Error(`Geen knop "${name}" in: ${this.text}`);
    return found;
  }

  findButton(name: string): HTMLButtonElement | undefined {
    return [...this.page.querySelectorAll('button')].find(
      (b) =>
        (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim() === name,
    );
  }

  async click(name: string): Promise<void> {
    this.button(name).click();
    await this.settle();
  }

  input(name: string): HTMLInputElement {
    return this.page.querySelector(`[name="${name}"]`)!;
  }

  async submit(values: Record<string, string>): Promise<void> {
    for (const [name, value] of Object.entries(values)) this.input(name).value = value;
    this.input(Object.keys(values)[0]).form!.requestSubmit();
    await this.settle();
  }
}

/** The app connects to the server for signals; tests do not have that connection. */
export function withoutSignals(): void {
  beforeEach(() => {
    vi.stubGlobal(
      'EventSource',
      class extends EventTarget {
        close = () => undefined;
      },
    );
  });
  afterEach(() => void vi.unstubAllGlobals());
}

/** The whole app, for what is outside the pages. No page is open yet. Needs `withoutSignals`. */
export async function openWholeApp(user: User) {
  localStorage.clear();
  await clearDatabases();
  TestApp.configure();
  const fixture = TestBed.createComponent(App);
  const settle = async () => {
    for (let i = 0; i < 15; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const http = TestBed.inject(HttpTestingController);
  void TestBed.inject(SessionService).load();
  http.expectOne('/api/session').flush({ user });
  await settle();
  const go = async (to: string) => {
    await TestBed.inject(Router).navigateByUrl(to);
    await settle();
  };
  return { page: fixture.nativeElement as HTMLElement, http, go, settle };
}
