import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injectable,
  signal,
  viewChild,
} from '@angular/core';

const VISIBLE_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly _toast = signal<{ text: string; undo?: () => void } | null>(null);
  private timer?: ReturnType<typeof setTimeout>;
  readonly toast = this._toast.asReadonly();
  /** Places that can show the message. Only the last one does: an open panel blocks everything outside it. */
  private readonly places = signal<readonly object[]>([]);
  readonly place = computed(() => this.places().at(-1));

  enter(place: object): void {
    this.places.update((places) => [...places, place]);
  }

  leave(place: object): void {
    this.places.update((places) => places.filter((one) => one !== place));
  }

  show(text: string, undo?: () => void): void {
    clearTimeout(this.timer);
    this._toast.set({ text, undo });
    this.timer = setTimeout(() => this._toast.set(null), VISIBLE_MS);
  }

  clear(): void {
    this._toast.set(null);
  }

  undo(): void {
    const undo = this._toast()?.undo;
    this.clear();
    undo?.();
  }
}

/** Short message at the bottom of a page or panel, if possible with an undo button. */
@Component({
  selector: 'app-toast',
  template: `
    <div role="status">
      @if (toast(); as toast) {
        <div #box class="toast" popover="manual">
          <span>{{ toast.text }}</span>
          @if (toast.undo) {
            <button type="button" (click)="toasts.undo()">Ongedaan maken</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .toast {
      position: fixed;
      inset: auto 16px max(16px + var(--bars, 0px) + var(--above, 0px), env(safe-area-inset-bottom));
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      max-width: 640px;
      min-height: 56px;
      width: auto;
      margin: 0 auto;
      border: 0;
      padding: 4px 4px 4px 16px;
      border-radius: 12px;
      background: var(--color-text);
      color: var(--color-page);
    }
    span {
      overflow-wrap: anywhere;
      min-width: 0;
    }
    button {
      flex: none;
      border: 0;
      color: inherit;
      text-decoration: underline;
    }
    button:focus-visible {
      outline-color: var(--color-cream);
    }
  `,
})
export class Toast {
  protected readonly toasts = inject(ToastService);
  protected readonly toast = computed(() =>
    this.toasts.place() === this ? this.toasts.toast() : null,
  );
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  constructor() {
    afterNextRender(() => this.toasts.enter(this));
    inject(DestroyRef).onDestroy(() => this.toasts.leave(this));
    effect(() => {
      this.toast();
      const box = this.box()?.nativeElement;
      box?.hidePopover?.();
      box?.showPopover?.();
    });
  }
}
