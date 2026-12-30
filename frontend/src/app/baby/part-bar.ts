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
      padding: 4px max(16px, env(safe-area-inset-right)) 0 max(16px, env(safe-area-inset-left));
      border-top: 1px solid var(--color-sage);
      background: var(--color-cream);
    }
    nav {
      display: flex;
      gap: 8px;
      max-width: 640px;
      margin: 0 auto;
    }
    a {
      flex: 1 1 0;
      min-width: max-content;
      display: grid;
      place-items: center;
      height: max(48px, 2.5rem);
      border: 2px solid transparent;
      border-radius: 12px;
      /* Both names keep fitting next to each other with very large text. */
      font-size: min(1rem, 8vw);
      text-decoration: none;
    }
    [aria-current] {
      border-color: var(--color-moss);
      background: var(--color-sage-soft);
      font-weight: 700;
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
