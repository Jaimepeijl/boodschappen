import { Component, computed, DOCUMENT, inject, input, linkedSignal } from '@angular/core';

/** A new link to pass on. The server shows it only once. */
@Component({
  selector: 'app-share-link',
  template: `
    <p>{{ explanation() }}</p>
    <input readonly aria-label="Link" [value]="url()" (focus)="field.select()" #field />
    <div class="actions">
      @if (canShare) {
        <button type="button" class="primary" (click)="share()">Delen</button>
      }
      <button type="button" (click)="copy(field)">
        {{ copied() ? 'Gekopieerd' : 'Kopiëren' }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin: 12px 0;
      padding: 12px;
      border-radius: 12px;
      background: var(--color-sage-soft);
    }
    p {
      margin: 0 0 8px;
    }
  `,
})
export class ShareLink {
  readonly path = input.required<string>();
  readonly explanation = input.required<string>();
  private readonly window = inject(DOCUMENT).defaultView!;
  protected readonly url = computed(() => this.window.location.origin + this.path());
  protected readonly copied = linkedSignal({ source: this.path, computation: () => false });
  protected readonly canShare = !!this.window.navigator.share;

  protected share(): void {
    // Closing the share menu counts as an error; nothing needs to happen then.
    this.window.navigator.share({ title: 'WaterPeijl', url: this.url() }).catch(() => undefined);
  }

  protected copy(field: HTMLInputElement): void {
    const copied = this.window.navigator.clipboard?.writeText(this.url());
    if (copied) copied.then(() => this.copied.set(true)).catch(() => field.select());
    else field.select();
  }
}
