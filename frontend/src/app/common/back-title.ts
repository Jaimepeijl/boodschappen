import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The title of a page, which goes back to the page above it. */
@Component({
  selector: 'app-back-title',
  imports: [RouterLink],
  template: `
    <h1>
      <a [routerLink]="to()" [attr.aria-label]="title() + ', terug naar ' + parent()">
        <span class="arrow back" aria-hidden="true"></span>{{ title() }}
      </a>
    </h1>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class BackTitle {
  readonly title = input.required<string>();
  readonly to = input.required<string>();
  /** The name of the page above it, as in "terug naar …". */
  readonly parent = input.required<string>();
}
