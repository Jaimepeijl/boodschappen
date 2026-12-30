import { Component, input } from '@angular/core';

/** The picture of a product or category. Only decoration: the name is always next to it. */
@Component({
  selector: 'app-product-icon',
  template: `<svg aria-hidden="true"><use [attr.href]="'/producten.svg#' + name()" /></svg>`,
  styles: `
    :host {
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--color-sage-soft);
    }
    :host(.small) {
      width: 24px;
      height: 24px;
      background: none;
    }
    svg {
      width: 32px;
      height: 32px;
    }
    :host(.small) svg {
      width: 24px;
      height: 24px;
    }
  `,
})
export class ProductIcon {
  readonly name = input.required<string>();
}
