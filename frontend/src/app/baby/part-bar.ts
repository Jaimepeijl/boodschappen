import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { lastList } from '../common/storage';

/** Switches between the two parts of the app, at the bottom of every screen. */
@Component({
  selector: 'app-part-bar',
  imports: [RouterLink],
  template: `
    <nav aria-label="Onderdeel">
      <a [routerLink]="groceries()" [attr.aria-current]="part() === 'boodschappen' ? 'true' : null"
        >Boodschappen</a
      >
      <a routerLink="/baby" [attr.aria-current]="part() === 'baby' ? 'true' : null">Baby</a>
    </nav>
  `,
  styles: `
    :host {
      position: fixed;
      z-index: 2;
      inset: auto 0 0;
      height: var(--bars);
      border-top: 1px solid var(--color-sage);
      background: var(--color-cream);
    }
    nav {
      display: flex;
      height: 100%;
    }
    /* Two halves, up to the edges of the screen. */
    a {
      flex: 1 1 0;
      min-width: max-content;
      display: grid;
      place-items: center;
      padding-bottom: env(safe-area-inset-bottom);
      /* Both names keep fitting next to each other with very large text. */
      font-size: min(1rem, 8vw);
      text-decoration: none;
    }
    a:focus-visible {
      outline-offset: -5px;
    }
    [aria-current] {
      background: var(--color-moss);
      color: var(--color-page);
      font-weight: 700;
    }
    [aria-current]:focus-visible {
      outline-color: var(--color-cream);
    }
  `,
})
export class PartBar {
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** Household and account belong to both parts. */
  protected readonly part = computed(() => {
    const [, page] = this.url().split(/[/?#]/);
    if (page === 'baby') return 'baby';
    const groceries = ['lijsten', 'supermarkten', 'categorieen', 'tochten'];
    return groceries.includes(page) ? 'boodschappen' : null;
  });
  protected readonly groceries = computed(() => {
    const url = this.url();
    // The list that is open is only remembered once it has loaded.
    if (/^\/lijsten\/[^/?#]+$/.test(url)) return url;
    const id = lastList();
    return id ? `/lijsten/${id}` : '/lijsten';
  });
}
