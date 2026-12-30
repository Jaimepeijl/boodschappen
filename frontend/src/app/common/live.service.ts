import { DestroyRef, DOCUMENT, effect, inject, Injectable, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { SessionService } from '../account/session.service';
import { StatusService } from '../status/status.service';
import { retryPause } from './retry';

/** The server sends something at least every 20 seconds. */
const SILENCE_MS = 45_000;
// Without the bypass the connection would run through the service worker.
const URL = '/api/events?ngsw-bypass=true';

export interface LiveHandlers {
  /** The items of this list changed. */
  list(id: string, revision: number): void;
  /** Lists or access changed, or signals may have been missed. */
  lists(): void;
  /** A shopping trip of the household changed. */
  trips(): void;
  /** Something was recorded about the baby. */
  baby(): void;
}

/** Hears from the server that something changed, as long as the app is visible. */
@Injectable({ providedIn: 'root' })
export class LiveService {
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(SessionService);
  private readonly status = inject(StatusService);
  private handlers?: LiveHandlers;
  private source?: EventSource;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;

  constructor() {
    const restart = () => this.restart();
    effect(() => {
      this.session.confirmedId();
      untracked(restart);
    });
    this.status.onReconnect(restart);
    fromEvent(this.document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(restart);
    inject(DestroyRef).onDestroy(() => this.close());
  }

  start(handlers: LiveHandlers): void {
    this.handlers = handlers;
  }

  private restart(): void {
    this.failures = 0;
    this.connect();
  }

  private connect(): void {
    this.close();
    if (!this.session.confirmedId() || this.document.hidden) return;
    const source = new EventSource(URL);
    this.source = source;
    const on = (name: string, handle: (data: { id: string; revision: number }) => void) =>
      source.addEventListener(name, (event) => {
        this.expectMore();
        handle(JSON.parse((event as MessageEvent<string>).data));
      });
    on('verbonden', () => {
      this.failures = 0;
      this.handlers?.lists();
    });
    on('lijsten', () => this.handlers?.lists());
    on('lijst', ({ id, revision }) => this.handlers?.list(id, revision));
    on('tochten', () => this.handlers?.trips());
    on('baby', () => this.handlers?.baby());
    on('ping', () => undefined);
    // The browser gives up after an error page of the tunnel, so always make a new connection.
    source.addEventListener('error', () => {
      this.reconnect();
      this.status.check();
    });
    this.expectMore();
  }

  /** After changing networks a connection can look open while nothing arrives any more. */
  private expectMore(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), SILENCE_MS);
  }

  private reconnect(): void {
    this.close();
    this.failures++;
    this.timer = setTimeout(() => this.connect(), retryPause(this.failures));
  }

  private close(): void {
    clearTimeout(this.timer);
    this.source?.close();
    this.source = undefined;
  }
}
