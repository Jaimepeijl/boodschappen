import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../account/session.service';
import { errorCode, errorMessage } from '../common/errors';
import { dismissedTrip, rememberDismissedTrip } from '../common/storage';
import { ToastService } from '../common/toast';

export interface Person {
  id: string;
  name: string;
}

export interface Trip {
  id: string;
  startedAt: string;
  endedAt: string;
  /** Whether someone said who came along; nobody is an answer too. */
  answered: boolean;
  products: number;
  stores: string[];
  /** Something was checked off without a supermarket. */
  unknownStore: boolean;
  buyers: Person[];
  /** Chosen by someone; whoever bought something is in `buyers`. */
  companions: Person[];
  candidates: Person[];
}

interface Answer {
  tripId: string;
  userIds: string[];
}

const ASK_MS = 24 * 3_600_000;

/** Shopping trips. The server recognises them, so everything here needs a connection. */
@Injectable({ providedIn: 'root' })
export class TripStore {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly toasts = inject(ToastService);

  private readonly latest = signal<Trip | null>(null);
  private readonly overview = signal<Trip[] | null>(null);
  private readonly dismissed = signal(dismissedTrip());
  /** Answered since the app was opened. The question then stays, to choose someone else as well. */
  private readonly answeredHere = signal<string | null>(null);
  /** On the screen already, but not confirmed by the server. */
  private readonly answering = signal<Answer | null>(null);
  private sending = false;
  /** Goes up when answers that are still under way have become too old. */
  private version = 0;
  private showsOverview = false;

  readonly error = signal('');
  /** Newest first. Null until the server has answered. */
  readonly trips = computed(() => this.overview()?.map((trip) => this.withAnswer(trip)) ?? null);
  /** The trip of which we would like to know who came along. */
  readonly question = computed(() => {
    const trip = this.latest();
    if (!trip || !trip.candidates.length || trip.id === this.dismissed()) return null;
    if (trip.answered && trip.id !== this.answeredHere()) return null;
    if (Date.now() - Date.parse(trip.endedAt) > ASK_MS) return null;
    return this.withAnswer(trip);
  });

  constructor() {
    const userId = computed(() => this.session.user()?.id);
    effect(() => {
      userId();
      untracked(() => this.empty());
    });
  }

  private empty(): void {
    this.version++;
    this.latest.set(null);
    this.overview.set(null);
    this.answeredHere.set(null);
    this.answering.set(null);
    this.dismissed.set(dismissedTrip());
    this.error.set('');
  }

  /** As long as the page with all trips is open, it follows every change. */
  async open(): Promise<void> {
    this.showsOverview = true;
    await this.refresh();
  }

  close(): void {
    this.showsOverview = false;
  }

  async refresh(): Promise<void> {
    if (!this.session.user()?.household) return;
    const version = ++this.version;
    await Promise.all([
      this.load<{ trip: Trip | null }>('/api/trips/current', version, ({ trip }) =>
        this.latest.set(trip),
      ),
      this.showsOverview &&
        this.load<Trip[]>('/api/trips', version, (trips) => {
          this.overview.set(trips);
          this.error.set('');
        }).catch((error) => this.error.set(errorMessage(error))),
    ]).catch(() => undefined); // The question can wait until next time.
  }

  private async load<T>(url: string, version: number, show: (answer: T) => void): Promise<void> {
    const answer = await firstValueFrom(this.http.get<T>(url));
    if (version === this.version) show(answer);
  }

  /** Quick taps are sent one after the other, and the last one counts. */
  async answer(trip: Trip, userIds: string[], thenDismiss = false): Promise<void> {
    this.answering.set({ tripId: trip.id, userIds });
    if (this.sending) return;
    this.sending = true;
    try {
      let sent: Answer | null = null;
      while (sent !== this.answering()) {
        sent = this.answering()!;
        const { tripId, userIds } = sent;
        await firstValueFrom(this.http.put(`/api/trips/${tripId}/companions`, { userIds }));
        this.version++;
        this.answeredHere.set(tripId);
        const change = (trip: Trip) => answered(trip, sent!);
        this.latest.update((trip) => trip && change(trip));
        this.overview.update((trips) => trips && trips.map(change));
      }
      if (thenDismiss && !sent?.userIds.length) this.dismiss(trip);
      void this.refresh();
    } catch (error) {
      this.failed(error);
    } finally {
      this.sending = false;
      this.answering.set(null);
    }
  }

  dismiss(trip: Trip): void {
    this.dismissed.set(trip.id);
    rememberDismissedTrip(trip.id);
  }

  async remove(trip: Trip): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(`/api/trips/${trip.id}`));
      this.version++;
      this.latest.update((one) => (one?.id === trip.id ? null : one));
      this.overview.update((trips) => trips && trips.filter(({ id }) => id !== trip.id));
      void this.refresh();
    } catch (error) {
      this.failed(error);
    }
  }

  private failed(error: unknown): void {
    this.toasts.show(errorMessage(error));
    if (errorCode(error) === 'TRIP_GONE') void this.refresh();
  }

  private withAnswer(trip: Trip): Trip {
    const answer = this.answering();
    return answer ? answered(trip, answer) : trip;
  }
}

function answered(trip: Trip, { tripId, userIds }: Answer): Trip {
  if (trip.id !== tripId) return trip;
  const companions = trip.candidates.filter(({ id }) => userIds.includes(id));
  return { ...trip, answered: true, companions };
}
