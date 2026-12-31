import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from './session.service';

/** What the household has set up for shopping. */
@Component({
  selector: 'app-shopping-page',
  imports: [RouterLink],
  template: `
    <h1>Winkelen</h1>
    @if (session.user()?.household) {
      <ul class="rows">
        @for (page of pages; track page.path) {
          <li>
            <a class="grow" [routerLink]="page.path">
              <span>
                <span class="name">{{ page.name }}</span>
                <small>{{ page.text }}</small>
              </span>
              <span class="arrow" aria-hidden="true"></span>
            </a>
          </li>
        }
      </ul>
    } @else {
      <p>Hiervoor moet je in een huishouden zitten.</p>
    }
  `,
  styles: `
    a {
      gap: 12px;
      padding-block: 8px;
    }
    small {
      display: block;
      margin: 0;
    }
    .arrow {
      transform: rotate(-45deg);
    }
  `,
})
export class ShoppingPage {
  protected readonly session = inject(SessionService);
  protected readonly pages = [
    { path: '/supermarkten', name: 'Supermarkten', text: 'De looproute per winkel' },
    { path: '/categorieen', name: 'Categorieën', text: 'Namen, pictogrammen en volgorde' },
    { path: '/winkelen/tochten', name: 'Boodschappentochten', text: 'Wanneer, waar en met wie' },
    { path: '/winkelen/statistieken', name: 'Statistieken', text: 'Wat, hoe vaak en waar' },
  ];
}
