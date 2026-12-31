import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, DOCUMENT, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, Subscription } from 'rxjs';
import { SessionService } from '../account/session.service';
import { BackTitle } from '../common/back-title';
import { errorMessage } from '../common/errors';
import { isoDate } from '../common/period';

interface Summary {
  /** The amount adds up how many were bought; the times how often it was checked off. */
  products: { name: string; amount: number; times: number }[];
  trips: { together: number; alone: number; unknown: number };
  /** Without a name, no supermarket was selected during the whole trip. */
  stores: { name: string | null; trips: number }[];
}

const MONTH = new Intl.DateTimeFormat('nl', { month: 'long', year: 'numeric' });

/** What the household bought in a month, how often it went shopping and where. */
@Component({
  selector: 'app-statistics-page',
  imports: [BackTitle],
  templateUrl: './statistics-page.html',
  styleUrl: './statistics-page.scss',
})
export class StatisticsPage {
  private readonly http = inject(HttpClient);
  protected readonly session = inject(SessionService);
  private request?: Subscription;

  /** The first day of the month on the screen. */
  private readonly month = signal(thisMonth());
  /** Read again at every step and when the app returns: it can stay open until the next month. */
  private readonly newest = signal(thisMonth());
  protected readonly name = computed(() => MONTH.format(this.month()));
  protected readonly isNewest = computed(() => this.month() >= this.newest());
  protected readonly summary = signal<Summary | null>(null);
  protected readonly error = signal('');

  protected readonly trips = computed(() => {
    const { together = 0, alone = 0, unknown = 0 } = this.summary()?.trips ?? {};
    return together + alone + unknown;
  });
  protected readonly mostBought = computed(() =>
    Math.max(...(this.summary()?.products ?? []).map(({ amount }) => amount)),
  );
  protected readonly mostVisited = computed(() =>
    Math.max(...(this.summary()?.stores ?? []).map(({ trips }) => trips)),
  );

  constructor() {
    if (this.session.user()?.household) this.load();
    fromEvent(inject(DOCUMENT), 'visibilitychange')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.newest.set(thisMonth()));
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  protected step(months: number): void {
    const month = this.month();
    this.month.set(new Date(month.getFullYear(), month.getMonth() + months));
    this.newest.set(thisMonth());
    this.load();
  }

  /** Stops the request for another month, so that a late answer never ends up below this one. */
  protected load(): void {
    this.request?.unsubscribe();
    this.summary.set(null);
    this.error.set('');
    const month = isoDate(this.month()).slice(0, 7);
    this.request = this.http.get<Summary>(`/api/statistics?month=${month}`).subscribe({
      next: (summary) => this.summary.set(summary),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }
}

function thisMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth());
}
