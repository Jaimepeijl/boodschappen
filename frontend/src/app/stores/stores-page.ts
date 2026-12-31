import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../account/session.service';
import { CatalogStore } from '../catalog/catalog.store';
import { BackTitle } from '../common/back-title';
import { errorMessage } from '../common/errors';
import { Sheet } from '../common/sheet';
import { StoreEditor } from './store-editor';

/** The supermarkets of the household. */
@Component({
  selector: 'app-stores-page',
  imports: [BackTitle, RouterLink, Sheet],
  template: `
    <app-back-title title="Supermarkten" to="/winkelen" parent="Winkelen" />
    @if (session.user()?.household) {
      <p class="muted">
        Zet per supermarkt de categorieën in de volgorde waarin je ze tegenkomt. Je lijst staat dan
        in die volgorde.
      </p>
      @if (catalog.stores().length) {
        <ul class="rows">
          @for (store of catalog.stores(); track store.id) {
            <li>
              <a class="grow" [routerLink]="['/supermarkten', store.id]">{{ store.name }}</a>
            </li>
          }
        </ul>
      }
      <button type="button" class="primary" (click)="open(true)">Nieuwe supermarkt</button>
    } @else {
      <p>Hiervoor moet je in een huishouden zitten.</p>
    }
    @if (adding()) {
      <app-sheet label="Nieuwe supermarkt" (closed)="open(false)">
        <form (submit)="add($event, name)">
          <label>
            Naam
            <input
              #name
              name="storeName"
              maxlength="40"
              autocomplete="off"
              placeholder="Bijvoorbeeld de straat"
            />
          </label>
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
          <button class="primary" [disabled]="busy()">Supermarkt maken</button>
        </form>
      </app-sheet>
    }
  `,
})
export class StoresPage {
  protected readonly session = inject(SessionService);
  protected readonly catalog = inject(CatalogStore);
  private readonly editor = inject(StoreEditor);
  private readonly router = inject(Router);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected open(open: boolean): void {
    this.adding.set(open);
    this.error.set('');
  }

  protected async add(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = field.value.trim();
    if (!name || this.busy()) return;
    const id = crypto.randomUUID();
    this.error.set('');
    this.busy.set(true);
    try {
      await this.editor.save(id, { name });
      await this.router.navigate(['/supermarkten', id]);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
