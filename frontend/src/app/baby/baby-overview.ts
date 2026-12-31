import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { BackTitle } from '../common/back-title';
import { errorMessage, isConnectionError } from '../common/errors';
import { Dates, isoDate } from '../common/period';
import { PeriodChoice } from '../common/period-choice';
import { Toast, ToastService } from '../common/toast';
import { AddEntry } from './add-entry';
import { averages, Day, days, Entry, Kind, onlyKind, TYPES } from './baby.models';
import { BabyChart } from './baby-chart';
import { babyScreen } from './baby-screen';
import { BabyStore } from './baby.store';
import { averageLines, clock, describe, shortDate, shortDay, totals } from './baby.texts';
import { EntryDetails } from './entry-details';
import { EntryRow } from './entry-row';

interface Choice {
  name: string;
  /** In the address, so that a card of the baby screen can open its own kind. */
  key: string | null;
  kind: Kind | null;
}
const CHOICES: Choice[] = [
  { name: 'Alles', key: null, kind: null },
  { name: 'Voeding', key: 'voeding', kind: 'feedings' },
  { name: 'Luier', key: 'luier', kind: 'nappies' },
  { name: 'Slaap', key: 'slaap', kind: 'sleepMs' },
];

/** Totals, averages and notes of a period; the days open to see and change what is in them. */
@Component({
  selector: 'app-baby-overview',
  imports: [AddEntry, BabyChart, BackTitle, EntryDetails, EntryRow, PeriodChoice, Toast],
  templateUrl: './baby-overview.html',
  styleUrl: './baby-overview.scss',
})
export class BabyOverview {
  protected readonly store = inject(BabyStore);
  private readonly toasts = inject(ToastService);
  protected readonly now = babyScreen(() => this.store.period());
  private readonly today = computed(() => isoDate(this.now()));

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly choices = CHOICES;
  protected readonly chosen = signal(
    CHOICES.find(({ key }) => key && key === this.route.snapshot.queryParamMap.get('soort')) ??
      CHOICES[0],
  );
  protected readonly adding = signal(false);
  protected readonly type = computed(() => {
    const { kind } = this.chosen();
    return kind && TYPES[kind];
  });

  private readonly allDays = computed(() => {
    const period = this.store.period();
    return period && days(period.entries, period.dates, this.now());
  });
  protected readonly days = computed(() => {
    const all = this.allDays();
    const { kind } = this.chosen();
    return all && kind ? onlyKind(all, kind) : all;
  });
  protected readonly averages = computed(() =>
    averageLines(averages(this.days() ?? [], this.now())),
  );
  /** Without limits it runs from the first day with something in it until today. */
  protected readonly shown = computed(() => {
    const dates = this.store.dates();
    return {
      from: dates?.from ?? this.days()?.at(-1)?.date ?? this.today(),
      to: dates?.to ?? this.today(),
    };
  });
  protected readonly about = computed(() => {
    const { from, to } = this.shown();
    const [first, last] = [shortDate(from, this.now()), shortDate(to, this.now())];
    return first === last ? first : `${first} t/m ${last}`;
  });
  protected readonly error = computed(() => {
    const error = this.store.periodError();
    if (!error) return '';
    return isConnectionError(error)
      ? 'Voor een langere periode heb je verbinding nodig.'
      : errorMessage(error);
  });

  protected readonly openDays = signal<ReadonlySet<string>>(new Set());

  private readonly openedId = signal<string | null>(null);
  private readonly inPeriod = computed(() =>
    this.store.period()?.entries.find(({ id }) => id === this.openedId()),
  );
  /** While somebody types a date it can be outside the period for a moment; the panel stays. */
  protected readonly details = linkedSignal<
    { id: string | null; entry: Entry | undefined },
    Entry | null
  >({
    source: () => {
      const id = this.openedId();
      return { id, entry: this.inPeriod() ?? (id ? this.store.known(id) : undefined) };
    },
    computation: ({ id, entry }, previous) =>
      entry ?? (id && previous?.source.id === id ? previous.value : null),
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.store.leavePeriod());
  }

  protected load(dates: Dates): void {
    this.openDays.set(new Set());
    void this.store.load(dates);
  }

  protected choose(choice: Choice): void {
    this.chosen.set(choice);
    void this.router.navigate([], { queryParams: { soort: choice.key }, replaceUrl: true });
  }

  /** It can be outside the period on the screen, so the message always says that it worked. */
  protected added(entry: Entry): void {
    this.adding.set(false);
    const text = `${describe(entry, new Date())} toegevoegd`;
    this.toasts.show(text, () => this.store.remove(entry));
  }

  protected retry(): void {
    const dates = this.store.dates();
    if (dates) void this.store.load(dates);
  }

  protected toggle(date: string): void {
    this.openDays.update((open) => {
      const changed = new Set(open);
      if (!changed.delete(date)) changed.add(date);
      return changed;
    });
  }

  protected open(id: string): void {
    this.openedId.set(id);
  }

  protected close(): void {
    if (!this.inPeriod()) this.toasts.show('Deze registratie staat niet meer in deze periode.');
    this.openedId.set(null);
  }

  protected notesOf(day: Day): Entry[] {
    return day.entries.filter(({ note }) => note);
  }

  protected readonly clock = clock;
  protected readonly totals = totals;
  protected dayName(date: string): string {
    return shortDay(date, this.now());
  }
}
