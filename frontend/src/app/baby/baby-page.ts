import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SessionService } from '../account/session.service';
import { isoDate, midnight } from '../common/period';
import { Toast } from '../common/toast';
import {
  bars,
  days,
  Entry,
  isAsleep,
  Kind,
  KINDS,
  latest,
  newEntry,
  nextSide,
  recentAmounts,
  today,
} from './baby.models';
import { babyScreen } from './baby-screen';
import { BabyStore } from './baby.store';
import { clock, dayName, describe, summary } from './baby.texts';
import { AddEntry } from './add-entry';
import { atClock, STILL_TO_COME, timesProblem } from './entry-times';
import { EntryDetails } from './entry-details';
import { EntryRow } from './entry-row';

/** Afterwards nobody corrects the time with one tap any more. */
const JUST_MS = 2 * 60_000;
const DOUBLE_TAP_MS = 2_000;

/** What was recorded last. "Wakker" can end several sleeps at once, and is about their end. */
interface Just {
  ids: string[];
  field: 'startedAt' | 'endedAt';
  at: number;
}

/** One tap records what happened now; everything else is optional and can be done afterwards. */
@Component({
  selector: 'app-baby',
  imports: [AddEntry, EntryDetails, EntryRow, NgTemplateOutlet, RouterLink, Toast],
  templateUrl: './baby-page.html',
  styleUrl: './baby-page.scss',
})
export class BabyPage {
  protected readonly store = inject(BabyStore);
  private readonly session = inject(SessionService);

  private readonly just = signal<Just | null>(null);
  private readonly recordedRow = viewChild<ElementRef<HTMLElement>>('recordedRow');
  private readonly injector = inject(Injector);
  private lastTap = { button: '', at: 0 };

  protected readonly now = babyScreen(() => this.store.entries());
  protected readonly summary = computed(() =>
    summary(
      latest(this.store.entries(), this.now()),
      today(this.store.entries(), this.now()),
      this.now(),
    ),
  );
  private readonly today = computed(() => isoDate(this.now()));
  /** The height of a bar for each of the last 7 days. Only another day or entry changes them. */
  private readonly week = computed(() => {
    const last = this.today();
    const from = isoDate(midnight(last, -6));
    const found = days(this.store.entries(), { from, to: null }, midnight(last));
    const heights = (kind: Kind) => {
      const values = bars(found, kind, from, last, midnight(last)).bars.map(
        ({ value }) => value ?? 0,
      );
      return values.map((value) => (100 * value) / Math.max(...values, 1));
    };
    return { feedings: heights('feedings'), nappies: heights('nappies') };
  });
  /** Sleep has its own card, because its button depends on whether the baby is asleep. */
  protected readonly cards = computed(() => [
    {
      ...this.summary().feeding,
      key: 'voeding',
      week: this.week().feedings,
      buttons: KINDS.filter(({ type }) => type === 'VOEDING'),
    },
    {
      ...this.summary().nappy,
      key: 'luier',
      week: this.week().nappies,
      buttons: KINDS.filter(({ type }) => type === 'LUIER'),
    },
  ]);
  protected readonly sleep = computed(() => ({ ...this.summary().sleep, key: 'slaap' }));
  protected readonly next = computed(() => nextSide(this.store.entries()));
  protected readonly sleeping = computed(() =>
    this.store.entries().filter((entry) => isAsleep(entry, this.now())),
  );
  protected readonly recorded = computed(() => {
    const just = this.just();
    if (!just || this.now().getTime() - just.at >= JUST_MS) return null;
    return this.store.entries().find(({ id }) => id === just.ids[0]) ?? null;
  });
  protected readonly amounts = computed(() => {
    const entry = this.recorded();
    if (entry?.detail !== 'FLES') return [];
    return recentAmounts(this.store.entries().filter(({ id }) => id !== entry.id));
  });
  /** To correct what was just recorded, without opening a panel. */
  protected readonly times = computed(() => {
    const entry = this.recorded();
    if (!entry) return [];
    const { startedAt, endedAt } = entry;
    const start = { field: 'startedAt' as const, value: clock(startedAt) };
    if (entry.type !== 'SLAAP') return [{ ...start, name: 'Tijd' }];
    const end = endedAt && { field: 'endedAt' as const, value: clock(endedAt), name: 'Einde' };
    // Several sleeps that ended together each keep their own start.
    const begin = this.just()!.ids.length === 1 && { ...start, name: 'Begin' };
    return [begin, end].flatMap((time) => time || []);
  });
  protected readonly timeProblem = signal('');
  protected readonly adding = signal(false);

  /** Today and yesterday; the rest is in the overview. What was just recorded is above them. */
  protected readonly days = computed(() => {
    const today = isoDate(this.now());
    const shown = [today, isoDate(midnight(today, -1))];
    const days: { name: string; entries: Entry[] }[] = [];
    for (const entry of this.store.entries()) {
      if (entry.id === this.recorded()?.id) continue;
      if (!shown.includes(isoDate(new Date(entry.startedAt)))) continue;
      const name = dayName(entry.startedAt, this.now());
      if (days.at(-1)?.name === name) days.at(-1)!.entries.push(entry);
      else days.push({ name, entries: [entry] });
    }
    return days;
  });

  private readonly opened = signal<{ id: string; writing: boolean; draft?: Entry } | null>(null);
  protected readonly details = computed(() => {
    const opened = this.opened();
    if (!opened) return null;
    const known = this.store.entries().find(({ id }) => id === opened.id);
    const entry = known ?? opened.draft;
    return entry ? { entry, isNew: !known, writing: opened.writing } : null;
  });

  protected record(type: Entry['type'], detail: Entry['detail']): void {
    if (this.isDoubleTap(`${type} ${detail}`)) return;
    const entry = this.make(type, detail);
    this.store.add(entry);
    this.show({ ids: [entry.id], field: 'startedAt', at: Date.now() });
  }

  /** Shown like any other, so it can be corrected or undone in the same way. */
  protected addedLater(entry: Entry): void {
    this.adding.set(false);
    this.show({ ids: [entry.id], field: 'startedAt', at: Date.now() });
  }

  /** One button, so nobody has to think about which of the two it should be. */
  protected sleepOrWake(): void {
    const sleeping = this.sleeping();
    if (!sleeping.length) return this.record('SLAAP', null);
    if (this.isDoubleTap('SLAAP null')) return;
    for (const entry of sleeping) {
      this.store.change(entry, { endedAt: notBefore(entry.startedAt, Date.now()) });
    }
    this.show({ ids: sleeping.map(({ id }) => id), field: 'endedAt', at: Date.now() });
  }

  /** Whoever scrolled down must also see that the tap worked, or taps again. */
  private show(just: Just): void {
    this.timeProblem.set('');
    this.just.set(just);
    afterNextRender(
      () => {
        const row = this.recordedRow()?.nativeElement;
        if (row && row.getBoundingClientRect().top < 0) row.scrollIntoView({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  private isDoubleTap(button: string): boolean {
    const { button: last, at } = this.lastTap;
    if (button === last && Date.now() - at < DOUBLE_TAP_MS) return true;
    this.lastTap = { button, at: Date.now() };
    return false;
  }

  private make(type: Entry['type'], detail: Entry['detail']): Entry {
    return newEntry(type, detail, this.session.user()?.displayName ?? '');
  }

  private justRecorded(): Entry[] {
    const ids = this.just()?.ids ?? [];
    return this.store.entries().filter(({ id }) => ids.includes(id));
  }

  /** Nothing is saved as long as the time is not possible; the field keeps what was typed. */
  protected changeTime(field: Just['field'], value: string): void {
    const changed = this.justRecorded().map((entry) => ({
      entry,
      time: value ? atClock(value, entry[field] ?? entry.startedAt) : null,
    }));
    const problemOf = ({ entry, time }: (typeof changed)[number]) => {
      if (!time) return value ? STILL_TO_COME : 'Vul een tijd in.';
      const changed = { ...entry, [field]: time };
      return timesProblem(changed.startedAt, changed.endedAt, true);
    };
    this.timeProblem.set(changed.map(problemOf).find(Boolean) ?? '');
    if (this.timeProblem()) return;
    for (const { entry, time } of changed) this.store.change(entry, { [field]: time });
  }

  protected earlier(minutes: number): void {
    this.timeProblem.set('');
    const field = this.just()?.field ?? 'startedAt';
    for (const entry of this.justRecorded()) {
      const current = entry[field];
      if (!current) continue;
      const time = Date.parse(current) - minutes * 60_000;
      this.store.change(
        entry,
        field === 'endedAt'
          ? { endedAt: notBefore(entry.startedAt, time) }
          : { startedAt: new Date(time).toISOString() },
      );
    }
  }

  protected undo(): void {
    for (const entry of this.justRecorded()) {
      if (this.just()?.field === 'endedAt') this.store.change(entry, { endedAt: null });
      else this.store.remove(entry);
    }
    this.just.set(null);
    this.lastTap = { button: '', at: 0 };
  }

  protected open(id: string, writing = false): void {
    this.opened.set({ id, writing });
  }

  protected writeNote(): void {
    const draft = this.make('NOTITIE', null);
    this.opened.set({ id: draft.id, writing: true, draft });
  }

  protected closeDetails(): void {
    this.opened.set(null);
  }

  protected describe(entry: Entry): string {
    return describe(entry, this.now());
  }
}

function notBefore(start: string, time: number): string {
  return new Date(Math.max(Date.parse(start), time)).toISOString();
}
