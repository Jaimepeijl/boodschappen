import {
  Component,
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

/** Short message at the bottom of a page, if possible with an undo button. */
@Component({
  selector: 'app-toast',
  template: `
    <div role="status">
      @if (toasts.toast(); as toast) {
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
      inset: auto 16px max(16px, env(safe-area-inset-bottom));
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
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  constructor() {
    // Opening it again puts the message above a panel that was opened in the meantime.
    effect(() => {
      this.toasts.toast();
      const box = this.box()?.nativeElement;
      box?.hidePopover?.();
      box?.showPopover?.();
    });
  }
}
