import {
  Component,
  computed,
  effect,
  input,
  OnInit,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Dates, datesOf, isoDate, Period, PeriodProblem, problemWith } from './period';
import { PeriodKey, rememberPeriod, storedPeriod } from './storage';

const NAMES: Record<Period, { short: string; long?: string }> = {
  '1W': { short: '1W', long: '1 week' },
  '2W': { short: '2W', long: '2 weken' },
  '1M': { short: '1M', long: '1 maand' },
  '3M': { short: '3M', long: '3 maanden' },
  '1J': { short: '1J', long: '1 jaar' },
  ALLES: { short: 'Alles' },
  AANGEPAST: { short: 'Aangepast' },
};

const PROBLEMS: Record<PeriodProblem, string> = {
  ONTBREEKT: 'Kies twee datums.',
  OMGEKEERD: 'De begindatum ligt na de einddatum.',
  TOEKOMST: 'De begindatum ligt in de toekomst.',
};

/** A tap on a period applies at once; own dates only after "Toepassen". */
@Component({
  selector: 'app-period-choice',
  template: `
    <div class="periods choices" role="group" aria-label="Periode">
      @for (period of periods(); track period) {
        <button
          type="button"
          [attr.aria-label]="spokenName(period)"
          [attr.aria-pressed]="period === choice()"
          (click)="pick(period)"
        >
          {{ names[period].short }}
        </button>
      }
    </div>
    @if (choice() === 'AANGEPAST') {
      <form (submit)="apply($event)">
        <label>
          Van
          <input
            #fromField
            type="date"
            name="from"
            max="9999-12-31"
            [value]="from()"
            (input)="from.set(fromField.value)"
          />
        </label>
        <label>
          Tot en met
          <input
            #toField
            type="date"
            name="to"
            max="9999-12-31"
            [value]="to()"
            (input)="to.set(toField.value)"
          />
        </label>
        <button class="primary">Toepassen</button>
        <p class="message" role="status" [class.problem]="problem()">{{ message() }}</p>
      </form>
    }
  `,
  styles: `
    .periods {
      margin: 8px 0;
    }
    form {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 0 12px;
    }
    label {
      flex: 1 1 9rem;
      min-width: 0;
    }
    .primary {
      margin: 12px 0;
    }
    /* Always there, so a message never moves the button. */
    .message {
      flex-basis: 100%;
      min-height: 1.25rem;
      margin: 0;
      font-size: 0.875rem;
      color: var(--color-text-muted);
    }
    .problem {
      color: var(--color-maple);
    }
  `,
})
export class PeriodChoice implements OnInit {
  readonly periods = input<Period[]>(['1W', '2W', '1M', '3M', '1J', 'ALLES', 'AANGEPAST']);
  /** Where the choice is remembered on this phone. */
  readonly storageKey = input.required<PeriodKey>();
  readonly now = input.required<Date>();
  /** The first and last day that are on the screen now. */
  readonly shown = input.required<{ from: string; to: string }>();
  readonly chosen = output<Dates>();

  protected readonly names = NAMES;
  protected readonly choice = signal<Period>('2W');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly problem = computed(() => problemWith(this.from(), this.to(), this.now()));
  protected readonly message = computed(() => {
    const problem = this.problem();
    if (problem) return PROBLEMS[problem];
    const { from, to } = this.shown();
    return from === this.from() && to === this.to() ? '' : 'Nog niet toegepast.';
  });

  constructor() {
    let day = '';
    effect(() => {
      const today = isoDate(this.now());
      // The same choice is now about other dates.
      if (day && day !== today) untracked(() => this.emit());
      day = today;
    });
  }

  ngOnInit(): void {
    const stored = storedPeriod(this.storageKey()) as Period | null;
    const known = stored && stored !== 'AANGEPAST' && this.periods().includes(stored);
    this.pick(known ? stored : '2W');
  }

  /** Own dates start with what is on the screen, and are not remembered. */
  pick(period: Period): void {
    const own = period === 'AANGEPAST';
    if (own && this.choice() !== period) {
      const { from, to } = this.shown();
      this.from.set(from);
      this.to.set(to);
    }
    rememberPeriod(this.storageKey(), own ? null : period);
    this.choice.set(period);
    this.emit();
  }

  /** Own dates wait for "Toepassen". */
  private emit(): void {
    const period = this.choice();
    if (period !== 'AANGEPAST') this.chosen.emit(datesOf(period, this.now()));
  }

  protected apply(event: Event): void {
    event.preventDefault();
    if (!this.problem()) this.chosen.emit({ from: this.from(), to: this.to() });
  }

  protected spokenName(period: Period): string {
    const { short, long } = NAMES[period];
    return long ? `${short} (${long})` : short;
  }
}
