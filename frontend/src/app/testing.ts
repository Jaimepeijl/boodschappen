import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import Dexie from 'dexie';
import { User } from './account/session.service';
import { routes } from './app.routes';
import { apiInterceptor } from './common/api.interceptor';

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

export async function clearDatabases(): Promise<void> {
  for (const name of await Dexie.getDatabaseNames()) await Dexie.delete(name);
}

/** Opens a page of the real app; only the server is replaced. */
export class TestApp {
  readonly http = TestBed.inject(HttpTestingController);

  private constructor(readonly harness: RouterTestingHarness) {}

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
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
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

  get page(): HTMLElement {
    return this.harness.fixture.nativeElement;
  }

  get text(): string {
    return (this.page.textContent ?? '').replace(/\s+/g, ' ');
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
