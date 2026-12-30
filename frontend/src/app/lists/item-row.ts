import { Component, inject, input, output } from '@angular/core';
import { Row } from '../catalog/catalog.store';
import { Icon } from '../common/icon';
import { ProductIcon } from '../common/product-icon';
import { NgTemplateOutlet } from '@angular/common';
import { ListStore } from './list.store';

/** A product on the list: tap to check off, hold or "⋯" for the details. */
@Component({
  selector: 'li[appItemRow]',
  imports: [Icon, NgTemplateOutlet, ProductIcon],
  template: `
    @let item = row().item;
    @if (canEdit()) {
      <button
        type="button"
        class="item"
        [attr.aria-label]="item.name + (item.quantity ? ', ' + item.quantity : '') + ' afvinken'"
        (click)="store.check(item)"
        (contextmenu)="$event.preventDefault(); details.emit(item.id)"
      >
        <span class="circle" aria-hidden="true"></span>
        <ng-container [ngTemplateOutlet]="text" />
      </button>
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
        <span class="name">{{ item.name }}</span>
        @if (item.quantity) {
          <small>{{ item.quantity }}</small>
        }
        @if (item.note) {
          <small class="note">{{ item.note }}</small>
        }
      </span>
      @if (store.waiting().has(item.id)) {
        <span class="waiting"
          ><app-icon name="klok" /><span class="hidden-text">nog niet verstuurd</span></span
        >
      }
    </ng-template>
  `,
  styleUrl: './item-row.scss',
})
export class ItemRow {
  readonly row = input.required<Row>();
  readonly canEdit = input.required<boolean>();
  readonly details = output<string>();
  protected readonly store = inject(ListStore);
}
