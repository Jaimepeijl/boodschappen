import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Settings } from './settings';

/** The topics of the settings. They unfold from the name in the header, and stay in sight. */
@Component({
  selector: 'app-settings-tabs',
  imports: [RouterLink],
  template: `
    <nav aria-label="Instellingen">
      @for (tab of settings.tabs(); track tab.topic) {
        <a [routerLink]="tab.path" [attr.aria-current]="tab.topic === settings.topic() || null">{{
          tab.name
        }}</a>
      }
    </nav>
  `,
  styles: `
    :host {
      display: block;
      position: sticky;
      z-index: 2;
      top: env(safe-area-inset-top, 0px);
      padding: 0 max(8px, env(safe-area-inset-right)) 0 max(8px, env(safe-area-inset-left));
      border: solid var(--color-sage);
      border-width: 1px 0;
      background: var(--color-cream);
    }
    /* Keeps the notch clear once the header has scrolled away. */
    :host::before {
      content: '';
      position: absolute;
      inset: auto 0 100%;
      height: env(safe-area-inset-top, 0px);
      background: var(--color-cream);
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      max-width: 656px;
      margin: 0 auto;
    }
    a {
      flex: 1 1 auto;
      display: grid;
      place-items: center;
      min-height: 48px;
      padding: 4px 8px 0;
      border-bottom: 4px solid transparent;
      font-weight: 600;
      text-decoration: none;
    }
    a:focus-visible {
      outline-offset: -4px;
    }
    [aria-current] {
      border-color: var(--color-moss);
      color: var(--color-text);
    }
  `,
})
export class SettingsTabs {
  protected readonly settings = inject(Settings);
}
