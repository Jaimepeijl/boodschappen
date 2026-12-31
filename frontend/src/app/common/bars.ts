import { Injectable, signal } from '@angular/core';

/** Whether the open page hides the bars around it. That page then has the button to bring them back. */
@Injectable({ providedIn: 'root' })
export class Bars {
  readonly hidden = signal(false);
}
