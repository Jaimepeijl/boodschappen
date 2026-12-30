import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { BabyStore } from './baby/baby.store';
import { LocalDb } from './common/local-db';
import { ChangeQueue } from './lists/change-queue';
import { anEntry, clearDatabases, EMMA } from './testing';

describe('App', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    // Other test files may have left a user with unsent changes.
    localStorage.clear();
    await clearDatabases();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideServiceWorker('sw.js', { enabled: false }),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('toont de naam van de app', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('header img')?.alt).toBe('WaterPeijl');
  });

  it('zegt niets zolang er verbinding is', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('/api/status').flush({ installedAt: '2027-01-01T00:00:00Z' });
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe('');
  });

  it('meldt dat er geen verbinding is', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe('Geen verbinding');
  });

  it('telt in de balk wat nog verstuurd moet worden', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    const queue = TestBed.inject(ChangeQueue);
    const add = (id: string) =>
      queue.add('7', { id, type: 'VERWIJDEREN', itemId: id, at: '2027-01-01T10:00:00Z' });
    add('a');
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe(
      'Geen verbinding. 1 wijziging wordt later verstuurd.',
    );
    const baby = TestBed.inject(BabyStore);
    baby.open('u1', { baby: EMMA, entries: [] }, []);
    baby.add(anEntry('b'));
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe(
      'Geen verbinding. 2 wijzigingen worden later verstuurd.',
    );
  });

  it('vraagt de app open te laten als de telefoon niets mag bewaren', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Geblokkeerd', 'SecurityError');
    });
    await TestBed.inject(LocalDb).open('u1');
    vi.restoreAllMocks();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe('Geen verbinding');
    TestBed.inject(ChangeQueue).add('7', {
      id: 'a',
      type: 'VERWIJDEREN',
      itemId: 'a',
      at: '2027-01-01T10:00:00Z',
    });
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe(
      'Geen verbinding. 1 wijziging wordt later verstuurd. Laat de app open.',
    );
  });

  function statusText(element: HTMLElement): string | undefined {
    return element
      .querySelector('[data-testid="status"]')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();
  }
});
