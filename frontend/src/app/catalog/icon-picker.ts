import { Component, computed, input, output, signal } from '@angular/core';
import { ProductIcon } from '../common/product-icon';
import { ICONS } from './icons';
import { normalize } from './match';

const ALL = Object.entries(ICONS).map(([id, name]) => ({ id, name, search: normalize(name) }));

@Component({
  selector: 'app-icon-picker',
  imports: [ProductIcon],
  template: `
    <label>
      Zoek een icoon
      <input
        #field
        name="iconSearch"
        autocomplete="off"
        maxlength="40"
        (input)="search.set(field.value)"
        (keydown.enter)="$event.preventDefault()"
      />
    </label>
    <div class="icons">
      @for (icon of icons(); track icon.id) {
        <button
          type="button"
          [attr.aria-label]="icon.name"
          [attr.aria-pressed]="icon.id === chosen()"
          (click)="choose.emit(icon.id)"
        >
          <app-product-icon [name]="icon.id" />
        </button>
      } @empty {
        <p class="muted">Geen icoon gevonden.</p>
      }
    </div>
  `,
  styles: `
    .icons {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
      gap: 8px;
    }
    button {
      display: grid;
      place-items: center;
      padding: 2px;
      border: 2px solid transparent;
    }
    button[aria-pressed='true'] {
      border-color: var(--color-moss);
    }
    p {
      grid-column: 1 / -1;
    }
  `,
})
export class IconPicker {
  readonly chosen = input<string | null>(null);
  readonly choose = output<string>();
  protected readonly search = signal('');
  protected readonly icons = computed(() => {
    const search = normalize(this.search());
    return ALL.filter((icon) => icon.search.includes(search));
  });
}
