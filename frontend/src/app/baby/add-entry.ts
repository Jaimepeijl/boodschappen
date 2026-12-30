import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SessionService } from '../account/session.service';
import { Sheet } from '../common/sheet';
import { amountProblem, Entry, KINDS, newEntry } from './baby.models';
import { BabyStore } from './baby.store';
import { localTime, timesProblem } from './entry-times';

/** For what somebody forgot, or had no hands free for. Saved only with "Toevoegen". */
@Component({
  selector: 'app-add-entry',
  imports: [Sheet],
  template: `
    <app-sheet label="Achteraf toevoegen" (closed)="closed.emit()">
      <form novalidate (submit)="add($event)">
        <div class="choices" role="group" aria-label="Soort">
          @for (one of kinds; track one.name) {
            <button type="button" [attr.aria-pressed]="one === kind()" (click)="kind.set(one)">
              {{ one.name }}
            </button>
          }
        </div>
        <label>
          {{ isSleep() ? 'Begin' : 'Tijd' }}
          <input #start name="startedAt" type="datetime-local" [value]="now" />
        </label>
        @if (isSleep()) {
          <label>
            Einde
            <input #end name="endedAt" type="datetime-local" [value]="now" />
          </label>
        }
        @if (kind()?.detail === 'FLES') {
          <label>
            Hoeveelheid in ml (mag leeg)
            <input #amount name="amountMl" inputmode="numeric" maxlength="3" autocomplete="off" />
          </label>
        }
        @if (problem()) {
          <p class="error" role="alert">{{ problem() }}</p>
        }
        <button class="primary wide">Toevoegen</button>
      </form>
    </app-sheet>
  `,
  styles: `
    .choices {
      margin-top: 8px;
    }
  `,
})
export class AddEntry {
  /** Already chosen when the panel opens. */
  readonly type = input<Entry['type'] | null>(null);
  /** Otherwise only what the phone keeps: the last 14 days. */
  readonly anyTime = input(false);
  readonly added = output<Entry>();
  readonly closed = output();
  private readonly store = inject(BabyStore);
  private readonly session = inject(SessionService);
  private readonly start = viewChild.required<ElementRef<HTMLInputElement>>('start');
  private readonly end = viewChild<ElementRef<HTMLInputElement>>('end');
  private readonly amount = viewChild<ElementRef<HTMLInputElement>>('amount');

  protected readonly kinds = KINDS;
  /** Fixed, or the fields would change while somebody fills them in. */
  protected readonly now = localTime(new Date().toISOString());
  /** Only when there is nothing left to choose; a guess would be saved by accident. */
  protected readonly kind = linkedSignal(() => {
    const fitting = KINDS.filter(({ type }) => type === this.type());
    return fitting.length === 1 ? fitting[0] : null;
  });
  protected readonly isSleep = computed(() => this.kind()?.type === 'SLAAP');
  protected readonly problem = signal('');

  protected add(event: Event): void {
    event.preventDefault();
    const kind = this.kind();
    const from = isoOf(this.start());
    const to = isoOf(this.end());
    const amount = this.amount()?.nativeElement.value.trim();
    this.problem.set(
      kind ? this.problemWith(from, to) || amountProblem(amount) : 'Kies eerst wat.',
    );
    if (this.problem() || !kind || !from) return;
    const entry: Entry = {
      ...newEntry(kind.type, kind.detail, this.session.user()?.displayName ?? ''),
      startedAt: from,
      endedAt: to,
      amountMl: amount ? Number(amount) : null,
    };
    this.store.add(entry);
    this.added.emit(entry);
  }

  /** Sleep that is still going on has its own button, so here it always has an end. */
  private problemWith(from: string | null, to: string | null): string {
    const problem = timesProblem(this.isSleep() && !to ? null : from, to, this.anyTime());
    if (problem || to !== from) return problem;
    return 'Vul in wanneer het slaapje begon en eindigde.';
  }
}

function isoOf(field?: ElementRef<HTMLInputElement>): string | null {
  const value = field?.nativeElement.value;
  return value ? new Date(value).toISOString() : null;
}
