import { afterNextRender, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';
import { Toast } from './toast';

/** A panel from the bottom of the screen. The browser takes care of focus, Escape and the background. */
@Component({
  selector: 'app-sheet',
  imports: [Icon, Toast],
  template: `
    <dialog
      #dialog
      [attr.aria-label]="label()"
      (cancel)="saveInput()"
      (close)="closed.emit()"
      (pointerdown)="pressed = $event.target"
      (click)="closeOutside($event)"
    >
      <div class="content">
        <header>
          <h2>{{ label() }}</h2>
          <button type="button" class="icon-button" aria-label="Sluiten" (click)="dialog.close()">
            <app-icon name="sluiten" />
          </button>
        </header>
        <ng-content />
      </div>
      <app-toast />
    </dialog>
  `,
  styles: `
    dialog {
      /* A panel covers the bars of the page. */
      --bars: 0px;
      --dock: 0px;
      width: 100%;
      max-width: 640px;
      max-height: 90dvh;
      margin: auto auto 0;
      padding: 0;
      border: 0;
      border-radius: 12px 12px 0 0;
      background: var(--color-page);
      color: inherit;
      box-shadow: 0 -4px 24px rgb(from var(--color-text) r g b / 0.2);
    }
    dialog::backdrop {
      background: rgb(from var(--color-text) r g b / 0.4);
    }
    dialog[open] {
      animation: up 0.18s ease-out;
    }
    @keyframes up {
      from {
        transform: translateY(24px);
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      dialog[open] {
        animation: none;
      }
    }
    .content {
      padding: 8px 16px max(24px, env(safe-area-inset-bottom));
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    h2 {
      margin: 0;
      font-size: 1.25rem;
      overflow-wrap: anywhere;
    }
  `,
})
export class Sheet {
  readonly label = input.required<string>();
  readonly closed = output();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal?.());
  }

  /** Safari forgets the change event of the current field when Escape closes the panel. */
  protected saveInput(): void {
    (this.dialog().nativeElement.querySelector(':focus') as HTMLElement | null)?.blur();
  }

  protected pressed: EventTarget | null = null;

  /** Selecting text and letting go outside the panel is not a reason to close it. */
  protected closeOutside(event: Event): void {
    const dialog = this.dialog().nativeElement;
    if (event.target === dialog && this.pressed === dialog) dialog.close();
  }
}
