import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StatusService } from './status.service';

describe('StatusService', () => {
  let service: StatusService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.useRealTimers());

  it('is verbonden als de server antwoordt', () => {
    service.check();
    http.expectOne('/api/status').flush({ installedAt: '2027-01-01T00:00:00Z' });
    expect(service.state()).toBe('verbonden');
  });

  it('is offline zonder netwerk', () => {
    service.check();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    expect(service.state()).toBe('offline');
  });

  it('is offline als de server of tunnel een fout geeft', () => {
    service.check();
    http.expectOne('/api/status').flush('', { status: 502, statusText: 'Bad Gateway' });
    expect(service.state()).toBe('offline');
  });

  it('is offline als de server na 5 seconden niet antwoordt', () => {
    service.check();
    http.expectOne('/api/status');
    vi.advanceTimersByTime(5000);
    expect(service.state()).toBe('offline');
  });

  it('controleert opnieuw als de verbinding terugkomt', () => {
    window.dispatchEvent(new Event('online'));
    http.expectOne('/api/status');
  });

  it('controleert opnieuw als de app weer zichtbaar wordt', () => {
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne('/api/status');
  });

  it('controleert opnieuw als het netwerk wegvalt', () => {
    window.dispatchEvent(new Event('offline'));
    http.expectOne('/api/status');
  });

  it('merkt vanzelf dat de server terug is', () => {
    service.check();
    http.expectOne('/api/status').error(new ProgressEvent('error'));
    vi.advanceTimersByTime(15_000);
    http.expectOne('/api/status').flush({ installedAt: '2027-01-01T00:00:00Z' });
    expect(service.state()).toBe('verbonden');
  });

  it('controleert niet op de achtergrond', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(60_000);
    http.expectNone('/api/status');
    hidden.mockRestore();
  });

  it('controleert bij aanhoudende fouten niet steeds meteen opnieuw', () => {
    // The status address works, but other requests keep failing.
    service.reportFailure();
    http.expectOne('/api/status').flush({});
    expect(service.state()).toBe('verbonden');
    service.reportFailure();
    service.reportFailure();
    expect(service.state()).toBe('offline');
    http.expectNone('/api/status');
    vi.advanceTimersByTime(15_000);
    http.expectOne('/api/status').flush({});
    expect(service.state()).toBe('verbonden');
  });

  it('gebruikt alleen het antwoord op de laatste controle', () => {
    service.check();
    const first = http.expectOne('/api/status');
    service.check();
    expect(first.cancelled).toBe(true);
    http.expectOne('/api/status').flush({ installedAt: '2027-01-01T00:00:00Z' });
    expect(service.state()).toBe('verbonden');
  });
});
