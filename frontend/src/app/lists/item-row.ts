import { Component, computed, DestroyRef, inject, input, output } from '@angular/core';
import { Row } from '../catalog/catalog.store';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { NgTemplateOutlet } from '@angular/common';
import { amountText } from './list.models';
import { ListStore } from './list.store';

const HOLD_MS = 500;
/** A finger never stays perfectly still. */
const MAX_MOVE_PX = 10;

/** A product on the list, as a row or a card: tap to check off, hold or "⋯" for the details. */
@Component({
  selector: 'li[appItemRow]',
  host: { '[class.card]': 'card()', '[class.view-only]': '!canEdit()' },
  imports: [Icon, NgTemplateOutlet, ProductIcon],
  template: `
    @let item = row().item;
    @if (canEdit()) {
      <button
        type="button"
        class="item"
        [attr.aria-label]="spoken() + ' afvinken'"
        (click)="store.check(item)"
        (contextmenu)="$event.preventDefault(); details.emit(item.id)"
        (pointerdown)="press($event)"
        (pointermove)="moved($event)"
        (pointerup)="release()"
        (pointercancel)="release()"
        (touchend)="lift($event)"
      >
        @if (!card()) {
          <span class="circle" aria-hidden="true"></span>
        }
        <ng-container [ngTemplateOutlet]="text" />
      </button>
      @if (amount(); as amount) {
        <button
          type="button"
          class="amount"
          [attr.aria-label]="'Hoeveelheid van ' + item.name + ': ' + amount"
          (click)="details.emit(item.id)"
          (contextmenu)="$event.preventDefault(); details.emit(item.id)"
          (pointerdown)="press($event)"
          (pointermove)="moved($event)"
          (pointerup)="release()"
          (pointercancel)="release()"
          (touchend)="lift($event)"
        >
          {{ amount }}
        </button>
      }
      <button
        type="button"
        class="icon-button"
        [attr.aria-label]="'Details van ' + item.name"
        (click)="details.emit(item.id)"
      >
        <app-icon name="meer" />
      </button>
    } @else {
      <ng-container [ngTemplateOutlet]="text" />
    }
    <ng-template #text>
      @if (row().look.icon; as icon) {
        <app-product-icon [name]="icon" />
      }
      <span class="text">
        <span class="name">{{ item.name }}</span>&ngsp;
        @if (card() && store.waiting().has(item.id)) {
          <ng-container [ngTemplateOutlet]="waiting" />
        }
        @if (!canEdit() && amount()) {
          <span class="amount">{{ amount() }}</span>
        }
        @if (item.note) {
          &ngsp;<small class="note">{{ item.note }}</small>
        }
      </span>
      @if (!card() && store.waiting().has(item.id)) {
        <ng-container [ngTemplateOutlet]="waiting" />
      }
    </ng-template>
    <ng-template #waiting>
      <span class="waiting"
        ><app-icon name="klok" /><span class="hidden-text">nog niet verstuurd</span></span
      >
    </ng-template>
  `,
  styleUrl: './item-row.scss',
})
export class ItemRow {
  readonly row = input.required<Row>();
  readonly canEdit = input.required<boolean>();
  readonly card = input(false);
  readonly details = output<string>();
  protected readonly store = inject(ListStore);
  protected readonly amount = computed(() => amountText(this.row().item));
  /** Everything that is visible, also for screen readers. */
  protected readonly spoken = computed(() => {
    const { name, note } = this.row().item;
    return [name, this.amount(), note].filter(Boolean).join(', ');
  });
  private timer?: ReturnType<typeof setTimeout>;
  private start = { x: 0, y: 0 };
  private held = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
  }

  /** Safari on an iPhone has no "contextmenu" event, so holding is measured here. */
  protected press({ pointerType, clientX: x, clientY: y }: PointerEvent): void {
    this.release();
    this.held = false;
    if (pointerType === 'mouse') return;
    this.start = { x, y };
    this.timer = setTimeout(() => {
      this.held = true;
      this.details.emit(this.row().item.id);
    }, HOLD_MS);
  }

  protected moved({ clientX, clientY }: PointerEvent): void {
    if (Math.hypot(clientX - this.start.x, clientY - this.start.y) > MAX_MOVE_PX) this.release();
  }

  protected release(): void {
    clearTimeout(this.timer);
  }

  /** Letting go after holding must not check the product off, or tap something in the panel. */
  protected lift(event: Event): void {
    if (this.held) event.preventDefault();
    this.held = false;
  }
}
