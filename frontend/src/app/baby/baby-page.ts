import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { Icon } from '../common/icon';
import { rememberBabyOpen } from '../common/storage';
import { Toast } from '../common/toast';
import { Entry, isAsleep, latest, nextSide, recentAmounts, today } from './baby.models';
import { BabyStore } from './baby.store';
import { clock, dayName, describe, summary, totals } from './baby.texts';
import { EntryDetails } from './entry-details';

const TICK_MS = 15_000;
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
  imports: [EntryDetails, Icon, NgTemplateOutlet, Toast],
  templateUrl: './baby-page.html',
  styleUrl: './baby-page.scss',
})
export class BabyPage {
  protected readonly store = inject(BabyStore);
  private readonly session = inject(SessionService);

  private readonly tick = signal(0);
  private readonly just = signal<Just | null>(null);
  private readonly recordedRow = viewChild<ElementRef<HTMLElement>>('recordedRow');
  private readonly injector = inject(Injector);
  private lastTap = { button: '', at: 0 };

  protected readonly feedings = [
    { name: 'Links', full: 'Borst links', detail: 'LINKS' },
    { name: 'Rechts', full: 'Borst rechts', detail: 'RECHTS' },
    { name: 'Fles', full: 'Fles', detail: 'FLES' },
  ] as const;
  protected readonly nappies = [
    { name: 'Nat', full: 'Luier nat', detail: 'NAT' },
    { name: 'Vies', full: 'Luier vies', detail: 'VIES' },
    { name: 'Allebei', full: 'Luier allebei', detail: 'ALLEBEI' },
  ] as const;

  /** Moves on by itself, and with every entry. */
  protected readonly now = computed(() => {
    this.tick();
    this.store.entries();
    return new Date();
  });
  protected readonly summary = computed(() =>
    summary(latest(this.store.entries(), this.now()), this.now()),
  );
  protected readonly totals = computed(() => totals(today(this.store.entries(), this.now())));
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
  /** What was just recorded is above the days. */
  protected readonly days = computed(() => {
    const days: { name: string; entries: Entry[] }[] = [];
    for (const entry of this.store.entries()) {
      if (entry.id === this.recorded()?.id) continue;
      const name = dayName(entry.startedAt, this.now());
      if (days.at(-1)?.name === name) days.at(-1)!.entries.push(entry);
      else days.push({ name, entries: [entry] });
    }
    return days;
  });
  protected readonly waiting = computed(
    () => new Set(this.store.unsent() ? this.store.pending().map(({ id }) => id) : []),
  );

  private readonly opened = signal<{ id: string; writing: boolean; draft?: Entry } | null>(null);
  protected readonly details = computed(() => {
    const opened = this.opened();
    if (!opened) return null;
    const known = this.store.entries().find(({ id }) => id === opened.id);
    const entry = known ?? opened.draft;
    return entry ? { entry, isNew: !known, writing: opened.writing } : null;
  });

  constructor() {
    rememberBabyOpen(true);
    const router = inject(Router);
    effect(() => {
      // Turned off, or no access any more.
      if (this.store.baby()?.enabled) return;
      rememberBabyOpen(false);
      void router.navigateByUrl('/lijsten', { replaceUrl: true });
    });
    const document = inject(DOCUMENT);
    const listening = new AbortController();
    const moveOn = () => this.tick.update((tick) => tick + 1);
    document.addEventListener('visibilitychange', moveOn, { signal: listening.signal });
    const timer = setInterval(moveOn, TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      clearInterval(timer);
    });
  }

  protected record(type: Entry['type'], detail: Entry['detail']): void {
    if (this.isDoubleTap(`${type} ${detail}`)) return;
    const entry = this.make(type, detail);
    this.store.add(entry);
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
    return {
      id: crypto.randomUUID(),
      type,
      detail,
      amountMl: null,
      note: null,
      startedAt: new Date().toISOString(),
      endedAt: null,
      by: this.session.user()?.displayName ?? '',
    };
  }

  private justRecorded(): Entry[] {
    const ids = this.just()?.ids ?? [];
    return this.store.entries().filter(({ id }) => ids.includes(id));
  }

  protected earlier(minutes: number): void {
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

  protected readonly clock = clock;
  protected describe(entry: Entry): string {
    return describe(entry, this.now());
  }
  /** Templates do not know the types of what they are given. */
  protected readonly asEntry = (entry: Entry) => entry;
}

function notBefore(start: string, time: number): string {
  return new Date(Math.max(Date.parse(start), time)).toISOString();
}
