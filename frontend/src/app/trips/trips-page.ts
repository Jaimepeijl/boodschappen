import { Component, computed, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { SessionService } from '../account/session.service';
import { BackTitle } from '../common/back-title';
import { PageData } from '../common/current-page';
import { Icon } from '../common/icon';
import { Sheet } from '../common/sheet';
import { Toast } from '../common/toast';
import { Together } from './together';
import { Trip, TripStore } from './trip.store';

const DAY = new Intl.DateTimeFormat('nl', { day: 'numeric', month: 'long' });
const WEEKDAY = new Intl.DateTimeFormat('nl', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME = new Intl.DateTimeFormat('nl', { hour: '2-digit', minute: '2-digit' });
const NAMES = new Intl.ListFormat('nl');

/** The recognised shopping trips of the household. */
@Component({
  selector: 'app-trips-page',
  imports: [BackTitle, Icon, Sheet, Toast, Together],
  templateUrl: './trips-page.html',
})
export class TripsPage implements OnInit, OnDestroy {
  /** From the route: only set when reached through the settings. */
  readonly topic = input<PageData['topic']>();
  protected readonly session = inject(SessionService);
  protected readonly store = inject(TripStore);
  protected readonly editingId = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly editing = computed(() =>
    this.store.trips()?.find(({ id }) => id === this.editingId()),
  );

  ngOnInit(): void {
    void this.store.open();
  }

  ngOnDestroy(): void {
    this.store.close();
  }

  protected edit(trip: Trip | null): void {
    this.editingId.set(trip?.id ?? null);
    this.confirming.set(false);
  }

  protected day(trip: Trip): string {
    return DAY.format(new Date(trip.startedAt));
  }

  protected when({ startedAt, endedAt }: Trip): string {
    const start = new Date(startedAt);
    const [from, to] = [TIME.format(start), TIME.format(new Date(endedAt))];
    return `${WEEKDAY.format(start)}, ${from === to ? from : `${from}–${to}`}`;
  }

  protected where({ stores, unknownStore }: Trip): string {
    const text = NAMES.format(unknownStore ? [...stores, 'onbekende supermarkt'] : stores);
    return stores.length ? text : text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** Nobody can tell whether someone was alone, unless they say so. */
  protected who({ buyers, companions, answered }: Trip): string {
    const names = NAMES.format([...buyers, ...companions].map(({ name }) => name));
    if (buyers.length + companions.length > 1) return `Samen: ${names}`;
    return answered ? `Alleen: ${names}` : `${names} · onbekend of er iemand mee was`;
  }
}
