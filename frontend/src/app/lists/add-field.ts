import { Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { CatalogStore } from '../catalog/catalog.store';
import { parse } from '../catalog/match';
import { Item, Section, ShoppingList } from './list.models';
import { ListStore } from './list.store';

/** Adds products, with suggestions directly below the field. */
@Component({
  selector: 'app-add-field',
  template: `
    <form (submit)="add($event)" (keydown.escape)="typed.set('')" (focusout)="leave($event)">
      <input
        #field
        [attr.name]="section() === 'NU' ? 'name' : 'someday'"
        [attr.aria-label]="question()"
        [placeholder]="question()"
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="done"
        maxlength="100"
        (input)="typed.set(field.value); known.set(undefined)"
        (focus)="typed.set(field.value)"
      />
      <button [class.primary]="section() === 'NU'">Toevoegen</button>
      @if (suggestions().length) {
        <!-- Keeps the keyboard open while tapping. -->
        <ul class="suggestions" (mousedown)="$event.preventDefault()">
          @for (name of suggestions(); track name) {
            <li>
              <button type="button" (click)="choose(name)">{{ name }}</button>
            </li>
          }
        </ul>
      }
      <div role="status">
        <span class="hidden-text">{{ count() }}</span>
        @if (known(); as item) {
          <p>{{ item.name }} staat al {{ item.section === 'NU' ? 'op de lijst' : 'bij Ooit' }}</p>
        }
      </div>
    </form>
  `,
  styles: `
    form {
      position: relative;
      display: flex;
      /* Large text puts the button below the field. */
      flex-wrap: wrap;
      gap: 8px;
      margin: 0;
      padding: 8px 0;
    }
    input {
      flex: 1 1 8rem;
      width: 8rem;
      min-width: 0;
      margin: 0;
      font-size: 1.125rem;
      font-weight: 500;
    }
    .suggestions,
    p {
      position: absolute;
      z-index: 1;
      inset: 100% 0 auto;
      margin: 0;
      padding: 0;
      list-style: none;
      border-radius: 12px;
      background: var(--color-surface);
      box-shadow: 0 4px 24px rgb(from var(--color-text) r g b / 0.2);
    }
    p {
      padding: 12px 16px;
      overflow-wrap: anywhere;
    }
    li + li {
      border-top: 1px solid var(--color-cream);
    }
    li button {
      width: 100%;
      border: 0;
      color: inherit;
      font-size: 1.125rem;
      font-weight: 500;
      text-align: left;
      overflow-wrap: anywhere;
    }
  `,
})
export class AddField {
  readonly list = input.required<ShoppingList>();
  readonly section = input<Section>('NU');
  private readonly store = inject(ListStore);
  private readonly catalog = inject(CatalogStore);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected readonly typed = signal('');
  /** What was just added, but was there already. Otherwise nothing seems to happen. */
  protected readonly known = signal<Item | undefined>(undefined);
  protected readonly question = computed(() =>
    this.section() === 'NU' ? 'Wat heb je nodig?' : 'Iets voor ooit?',
  );
  protected readonly suggestions = computed(() =>
    this.catalog.suggestions(this.typed(), this.list(), this.section()),
  );
  protected readonly count = computed(() => {
    const count = this.suggestions().length;
    if (!count) return '';
    return count === 1 ? '1 suggestie' : `${count} suggesties`;
  });

  protected add(event: Event): void {
    event.preventDefault();
    const text = this.field().nativeElement.value.trim();
    this.known.set(text ? this.store.add(text, this.section()) : undefined);
    this.clear();
  }

  protected choose(name: string): void {
    this.known.set(
      this.store.add({ name, quantity: parse(this.typed()).quantity }, this.section()),
    );
    this.clear();
  }

  protected leave({ relatedTarget, currentTarget }: FocusEvent): void {
    const inside = (currentTarget as HTMLElement).contains(relatedTarget as Node | null);
    if (inside) return;
    this.typed.set('');
    this.known.set(undefined);
  }

  private clear(): void {
    this.typed.set('');
    this.field().nativeElement.value = '';
    this.field().nativeElement.focus();
  }
}
