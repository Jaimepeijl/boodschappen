import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Sheet } from '../common/sheet';
import { ToastService } from '../common/toast';
import { Changes, Entry, isRecent } from './baby.models';
import { BabyStore } from './baby.store';
import { describe } from './baby.texts';

const KINDS: { name: string; type: Entry['type']; detail: Entry['detail'] }[] = [
  { name: 'Borst links', type: 'VOEDING', detail: 'LINKS' },
  { name: 'Borst rechts', type: 'VOEDING', detail: 'RECHTS' },
  { name: 'Fles', type: 'VOEDING', detail: 'FLES' },
  { name: 'Luier nat', type: 'LUIER', detail: 'NAT' },
  { name: 'Luier vies', type: 'LUIER', detail: 'VIES' },
  { name: 'Luier allebei', type: 'LUIER', detail: 'ALLEBEI' },
  { name: 'Slaap', type: 'SLAAP', detail: null },
];
const MAX_AHEAD_MS = 5 * 60_000;

/** A panel to correct one entry or write a note. Everything is saved at once. */
@Component({
  selector: 'app-entry-details',
  imports: [Sheet],
  template: `
    <app-sheet [label]="title()" (closed)="close()">
      @if (!isNew()) {
        <label>
          {{ entry().type === 'SLAAP' ? 'Begin' : 'Tijd' }}
          <input
            #start
            name="startedAt"
            type="datetime-local"
            [value]="local(entry().startedAt)"
            (change)="saveTimes()"
          />
        </label>
        @if (entry().type === 'SLAAP') {
          <label>
            Einde
            <input
              #end
              name="endedAt"
              type="datetime-local"
              [value]="local(entry().endedAt)"
              (change)="saveTimes()"
            />
          </label>
        }
        @if (entry().type !== 'NOTITIE') {
          <div class="kinds" role="group" aria-label="Soort">
            @for (kind of kinds; track kind.name) {
              <button
                type="button"
                [attr.aria-pressed]="kind.type === entry().type && kind.detail === entry().detail"
                (click)="changeKind(kind)"
              >
                {{ kind.name }}
              </button>
            }
          </div>
        }
        @if (entry().detail === 'FLES') {
          <label>
            Hoeveelheid in ml
            <input
              #amount
              name="amountMl"
              inputmode="numeric"
              maxlength="3"
              autocomplete="off"
              [value]="entry().amountMl ?? ''"
              (change)="changeAmount(amount.value.trim())"
            />
          </label>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      }
      <label>
        Notitie
        <textarea
          #note
          name="note"
          maxlength="500"
          rows="4"
          [attr.autofocus]="writing() ? '' : null"
          (change)="saveNote()"
        ></textarea>
      </label>
      @if (!isNew()) {
        <button type="button" class="danger" (click)="remove()">Verwijderen</button>
      }
    </app-sheet>
  `,
  styles: `
    .kinds {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    [aria-pressed='true'] {
      border: 2px solid var(--color-moss);
      background: var(--color-sage-soft);
    }
  `,
})
export class EntryDetails {
  readonly entry = input.required<Entry>();
  /** A separate note exists only once there is text in it. */
  readonly isNew = input(false);
  /** Starts with the cursor in the note. */
  readonly writing = input(false);
  readonly closed = output();
  private readonly store = inject(BabyStore);
  private readonly toasts = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly note = viewChild.required<ElementRef<HTMLTextAreaElement>>('note');
  private readonly start = viewChild<ElementRef<HTMLInputElement>>('start');
  private readonly end = viewChild<ElementRef<HTMLInputElement>>('end');
  private field?: HTMLTextAreaElement;
  /** The text as it was put in the field; anything else was typed here. */
  private shown = '';
  private removed = false;

  protected readonly kinds = KINDS;
  private readonly timeError = signal('');
  private readonly amountError = signal('');
  /** Stays as long as a field shows something that is not saved. */
  protected readonly error = computed(() => this.timeError() || this.amountError());
  protected readonly title = computed(() => describe(this.entry(), new Date()));

  constructor() {
    afterRenderEffect(() => {
      const text = this.entry().note ?? '';
      const field = (this.field = this.note().nativeElement);
      // Someone else's change never replaces what is being typed.
      if (field.value !== this.shown) return;
      field.value = this.shown = text;
    });
    const listening = new AbortController();
    const hidden = () => {
      if (this.document.hidden) this.saveNote();
    };
    this.document.addEventListener('visibilitychange', hidden, { signal: listening.signal });
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      this.saveNote();
    });
  }

  protected close(): void {
    this.saveNote();
    this.closed.emit();
  }

  protected saveNote(): void {
    const field = this.field;
    if (!field || this.removed || field.value === this.shown) return;
    const note = field.value.trim() || null;
    if (!note && this.entry().type === 'NOTITIE') {
      // Without text it is not a note; "Verwijderen" removes it.
      field.value = this.shown;
      return;
    }
    this.shown = field.value;
    if (this.isNew()) this.store.add({ ...this.entry(), note });
    else this.store.change(this.entry(), { note });
  }

  /** The server refuses an amount or an end that does not fit, also one that is still unsent. */
  protected changeKind({ type, detail }: Pick<Entry, 'type' | 'detail'>): void {
    if (detail !== 'FLES') this.amountError.set('');
    this.store.change(this.entry(), {
      type,
      detail,
      ...(detail !== 'FLES' && { amountMl: null }),
      ...(type !== 'SLAAP' && { endedAt: null }),
    });
    this.saveTimes(type);
  }

  /**
   * Checks what both fields show, because moving a sleep takes two steps that only fit together.
   * As long as they do not, nothing is saved and the message stays.
   */
  protected saveTimes(type = this.entry().type): void {
    const { startedAt, endedAt } = this.entry();
    const start = this.start()!.nativeElement;
    // Without an end the baby is still asleep.
    const end = type === 'SLAAP' ? this.end()?.nativeElement : undefined;
    const from = this.timeIn(start, startedAt);
    let to = end ? this.timeIn(end, endedAt) : null;
    // The fields do not show seconds.
    if (from && to && to < from && end!.value === start.value) to = from;
    const last = to ?? from;
    const problem =
      !from || end?.validity.badInput
        ? 'Vul een datum en tijd in.'
        : from !== startedAt &&
            !isRecent({ ...this.entry(), startedAt: from, endedAt: null }, new Date())
          ? 'Deze tijd is te lang geleden.'
          : to && to < from
            ? 'Het einde ligt voor het begin.'
            : Date.parse(last!) > Date.now() + MAX_AHEAD_MS
              ? 'Deze tijd moet nog komen.'
              : '';
    this.timeError.set(problem);
    if (problem || !from) return;
    const changes: Changes = {
      ...(from !== startedAt && { startedAt: from }),
      ...(end && to !== endedAt && { endedAt: to }),
    };
    if (Object.keys(changes).length) this.store.change(this.entry(), changes);
  }

  /** The time in a field, or the saved one with its seconds if the field still shows that. */
  private timeIn(field: HTMLInputElement, saved: string | null): string | null {
    if (field.value === this.local(saved)) return saved;
    return field.value ? new Date(field.value).toISOString() : null;
  }

  protected changeAmount(value: string): void {
    const amountMl = value ? Number(value) : null;
    const isPossible =
      amountMl === null || (Number.isInteger(amountMl) && amountMl >= 1 && amountMl <= 500);
    this.amountError.set(isPossible ? '' : 'Vul een getal in van 1 tot en met 500.');
    if (isPossible) this.store.change(this.entry(), { amountMl });
  }

  /** Closing first, so that undoing does not open the panel again. */
  protected remove(): void {
    const entry = this.entry();
    this.saveNote();
    this.removed = true;
    this.closed.emit();
    this.store.remove(entry);
    this.toasts.show(`${describe(entry, new Date())} verwijderd`, () => this.store.restore(entry));
  }

  /** In the time zone of this phone, as the field wants it. */
  protected local(time: string | null): string {
    if (!time) return '';
    const date = new Date(time);
    const two = (value: number) => String(value).padStart(2, '0');
    const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
    return `${day}T${two(date.getHours())}:${two(date.getMinutes())}`;
  }
}
