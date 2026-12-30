import { Component, inject, input, output } from '@angular/core';
import { Icon } from '../common/icon';
import { Entry } from './baby.models';
import { BabyStore } from './baby.store';
import { clock, describe } from './baby.texts';

/** One entry; a tap opens the panel to change it. */
@Component({
  selector: 'app-entry-row',
  imports: [Icon],
  template: `
    @let entry = this.entry();
    <button type="button" class="entry" (click)="opened.emit(entry.id)">
      <span class="time">{{ clock(entry.startedAt) }}</span>
      <span class="text">
        {{ describe(entry, now()) }}
        @if (entry.note) {
          <span class="note">{{ entry.note }}</span>
        }</span
      >&ngsp;
      @if (store.waiting().has(entry.id)) {
        <span class="waiting"
          ><app-icon name="klok" /><span class="hidden-text">nog niet verstuurd</span></span
        >
      }
      <small>{{ entry.by }}</small>
    </button>
  `,
  styles: `
    :host {
      display: block;
      flex: 1;
      min-width: 0;
    }
    .entry {
      width: 100%;
      min-height: 56px;
      display: flex;
      align-items: baseline;
      gap: 12px;
      padding: 16px 8px 16px 0;
      border: 0;
      color: inherit;
      font-weight: 400;
      text-align: left;
    }
    .time {
      font-weight: 600;
    }
    .text {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .note {
      display: block;
      font-size: 0.875rem;
      white-space: pre-line;
    }
    .waiting {
      color: var(--color-orange);
    }
  `,
})
export class EntryRow {
  readonly entry = input.required<Entry>();
  readonly now = input.required<Date>();
  readonly opened = output<string>();
  protected readonly store = inject(BabyStore);
  protected readonly clock = clock;
  protected readonly describe = describe;
}
