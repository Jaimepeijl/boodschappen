import { Component, input, model } from '@angular/core';

export type Scope = 'all' | 'store';

/** Whether a choice counts in every supermarket, or only in this one. */
@Component({
  selector: 'app-scope-choice',
  template: `
    <fieldset>
      <legend>Geldt voor</legend>
      <label class="check">
        <input
          type="radio"
          name="scope"
          value="all"
          [checked]="scope() === 'all'"
          (change)="scope.set('all')"
        />
        Alle supermarkten
      </label>
      <label class="check">
        <input
          type="radio"
          name="scope"
          value="store"
          [checked]="scope() === 'store'"
          (change)="scope.set('store')"
        />
        Alleen {{ store() }}
      </label>
    </fieldset>
  `,
  styles: `
    fieldset {
      min-width: 0;
      margin: 12px 0;
      padding: 0;
      border: 0;
    }
    label {
      margin: 0;
      overflow-wrap: anywhere;
    }
    input {
      flex: none;
      width: 24px;
      min-height: 24px;
    }
  `,
})
export class ScopeChoice {
  readonly store = input.required<string>();
  readonly scope = model.required<Scope>();
}
