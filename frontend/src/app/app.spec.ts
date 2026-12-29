import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('toont de naam van de app', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('h1 img')?.alt).toBe('WaterPeijl');
  });

  it('toont dat er verbinding is', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(statusText(fixture.nativeElement)).toBe('Verbinden…');
    http.expectOne('/api/status').flush({ installedAt: '2027-01-01T00:00:00Z' });
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe('Verbonden');
  });

  it('meldt dat er geen verbinding is', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement)).toBe('Geen verbinding');
  });

  function statusText(element: HTMLElement): string | undefined {
    return element.querySelector('[data-testid="status"]')?.textContent?.trim();
  }
});
