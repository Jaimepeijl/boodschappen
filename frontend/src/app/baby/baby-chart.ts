import { Component, computed, input } from '@angular/core';
import { bars, Day, DAYTIME, Kind, parts } from './baby.models';
import { barLabel, barName, barValue, partValue } from './baby.texts';

/** One kind over a period: a bar per day, week, month or year, and what it was made up of. */
@Component({
  selector: 'app-baby-chart',
  template: `
    <ol class="bars">
      @for (bar of bars(); track bar.from) {
        <li>
          <span class="hidden-text">{{ bar.name }}: {{ bar.full }}</span>
          <span aria-hidden="true">{{ bar.value }}</span>
          <span class="bar" [class.today]="bar.isToday" [style.height.%]="bar.height"></span>
          <span class="muted" aria-hidden="true">{{ bar.label }}</span>
        </li>
      }
    </ol>
    <p class="muted">{{ about() }}</p>
    <dl>
      @for (part of parts(); track part.name) {
        <div>
          <dt>{{ part.name }}</dt>
          <dd class="track" aria-hidden="true"><span [style.width.%]="part.width"></span></dd>
          <dd>{{ part.value }}</dd>
        </div>
      }
    </dl>
  `,
  styles: `
    :host {
      display: block;
      margin: 8px 0 16px;
      padding: 12px;
      border-radius: 12px;
      background: var(--color-surface);
      font-size: 0.875rem;
    }
    .bars {
      display: flex;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
      /* Fourteen numbers keep fitting next to each other with very large text. */
      font-size: min(0.875rem, 4.4vw);
    }
    li {
      position: relative;
      flex: 1 1 0;
      min-width: 0;
      /* The height of a bar is a share of the middle row. */
      display: grid;
      grid-template-rows: auto 7rem auto;
      justify-items: center;
      white-space: nowrap;
    }
    .bar {
      align-self: end;
      width: min(28px, calc(100% - 2px));
      border-radius: 4px 4px 0 0;
      background: var(--color-moss);
    }
    .today {
      background: var(--color-sage);
    }
    p {
      margin: 8px 0;
    }
    dl,
    dd {
      margin: 0;
    }
    dl div {
      display: grid;
      grid-template-columns: minmax(4.5rem, max-content) minmax(0, 1fr) minmax(3.5rem, max-content);
      align-items: center;
      gap: 8px;
      min-height: 28px;
    }
    .track span {
      display: block;
      height: 12px;
      border-radius: 4px;
      background: var(--color-moss);
    }
    dd:last-child {
      font-weight: 600;
      text-align: right;
    }
  `,
})
export class BabyChart {
  readonly days = input.required<Day[]>();
  readonly kind = input.required<Kind>();
  /** The first and last day of the period. */
  readonly shown = input.required<{ from: string; to: string }>();
  readonly now = input.required<Date>();

  private readonly found = computed(() => {
    const { from, to } = this.shown();
    return bars(this.days(), this.kind(), from, to, this.now());
  });
  protected readonly bars = computed(() => {
    const { unit, bars } = this.found();
    const highest = Math.max(...bars.map(({ value }) => value ?? 0), 1);
    return bars.map((bar, i) => ({
      ...bar,
      name: barName(bar.from, unit, this.now()),
      label: barLabel(bar.from, unit, i === 0 || i === bars.length - 1),
      value: barValue(bar.value, this.kind()),
      full: partValue(bar.value ?? 0, this.kind()),
      height: (100 * (bar.value ?? 0)) / highest,
    }));
  });
  protected readonly about = computed(() => {
    const unit = {
      dag: 'per dag',
      week: 'gemiddeld per dag, een staaf per week',
      maand: 'gemiddeld per dag, een staaf per maand',
      jaar: 'gemiddeld per dag, een staaf per jaar',
    }[this.found().unit];
    const what = { feedings: 'Voedingen', nappies: 'Luiers', sleepMs: 'Uren slaap' }[this.kind()];
    const daytime =
      this.kind() === 'sleepMs' ? ` Overdag is van ${DAYTIME.join(' tot ')} uur.` : '';
    return `${what} ${unit}.${daytime}`;
  });
  protected readonly parts = computed(() => {
    const found = parts(this.days(), this.kind(), this.now());
    const most = Math.max(...found.map(({ value }) => value), 1);
    return found.map(({ name, value }) => ({
      name,
      value: this.kind() === 'sleepMs' ? partValue(value, 'sleepMs') : `${value}×`,
      width: (100 * value) / most,
    }));
  });
}
