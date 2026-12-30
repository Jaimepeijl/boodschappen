import { Component, computed, inject, Injectable, signal } from '@angular/core';
import { Icon } from '../common/icon';
import { Sheet } from '../common/sheet';
import { installOfferClosed, rememberInstallOfferClosed } from '../common/storage';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** An iPad says it is a Mac, but a Mac has no touch screen. */
const isApple = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** How the app can be put on the home screen here. Created at startup, because Chrome offers it only once. */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private event: InstallPrompt | null = null;
  private readonly _way = signal<'knop' | 'iphone' | null>(null);
  readonly way = this._way.asReadonly();
  private readonly closed = signal(installOfferClosed());
  /** An iPhone never offers it by itself, so the lists do, until this phone closes the offer. */
  readonly offered = computed(() => this.way() === 'iphone' && !this.closed());

  constructor() {
    const installed =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    if (!installed && isApple()) this._way.set('iphone');
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.event = event as InstallPrompt;
      this._way.set('knop');
    });
    window.addEventListener('appinstalled', () => this._way.set(null));
  }

  async install(): Promise<void> {
    const event = this.event;
    this.event = null;
    this._way.set(null);
    await event?.prompt();
  }

  closeOffer(): void {
    this.closed.set(true);
    rememberInstallOfferClosed();
  }
}

/** The way through Safari, each step with the icon its button has there. */
@Component({
  selector: 'app-install-steps',
  imports: [Icon],
  template: `
    <ol>
      <li>
        <span>Tik onderin op <b>•••</b>. Zie je <b>Deel</b> al? Sla dit dan over.</span>
        <app-icon name="meer" />
      </li>
      <li>
        <span>Tik op <b>Deel</b>.</span>
        <app-icon name="deelKnop" />
      </li>
      <li>
        <span>Scroll naar beneden. Zie je <b>Toon meer</b>? Tik daar dan op.</span>
        <app-icon name="omlaag" />
      </li>
      <li>
        <span>Tik op <b>Zet op beginscherm</b>.</span>
        <app-icon name="beginscherm" />
      </li>
      <li>
        <span>Tik rechtsboven op <b>Voeg toe</b>.</span>
        <app-icon name="vink" />
      </li>
    </ol>
    <p>
      Open WaterPeijl daarna met het nieuwe icoon op je beginscherm. Misschien moet je daar nog één
      keer inloggen.
    </p>
    <p class="muted">Lukt het niet? Open deze pagina dan in Safari.</p>
  `,
  styles: `
    ol {
      margin: 12px 0;
      padding: 0;
      list-style: none;
      counter-reset: step;
    }
    li {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 48px;
      padding: 8px 0;
      counter-increment: step;
    }
    li + li {
      border-top: 1px solid var(--color-cream);
    }
    li::before {
      content: counter(step);
      flex: none;
      width: 2rem;
      border-radius: 1rem;
      background: var(--color-sage-soft);
      color: var(--color-moss);
      font-weight: 700;
      line-height: 2rem;
      text-align: center;
    }
    span {
      flex: 1;
      min-width: 0;
    }
    app-icon {
      color: var(--color-moss);
    }
  `,
})
export class InstallSteps {}

/** One line above the lists; the steps open in a panel, so the list stays where it is. */
@Component({
  selector: 'app-install-offer',
  imports: [Icon, InstallSteps, Sheet],
  template: `
    @if (install.offered()) {
      <div class="offer">
        <button type="button" class="open" (click)="open.set(true)">
          <app-icon name="beginscherm" />Zet WaterPeijl op je beginscherm
        </button>
        <button
          type="button"
          class="icon-button"
          aria-label="Niet meer tonen"
          (click)="install.closeOffer()"
        >
          <app-icon name="sluiten" />
        </button>
      </div>
    }
    @if (open()) {
      <app-sheet label="Zet WaterPeijl op je beginscherm" (closed)="open.set(false)">
        <p>Dan open je WaterPeijl net als een gewone app.</p>
        <app-install-steps />
      </app-sheet>
    }
  `,
  styles: `
    .offer {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 8px 0;
      border-radius: 12px;
      background: var(--color-sage-soft);
    }
    .open {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      padding: 8px 0 8px 12px;
      border: 0;
      text-align: left;
    }
  `,
})
export class InstallOffer {
  protected readonly install = inject(InstallService);
  protected readonly open = signal(false);
}

@Component({
  selector: 'app-install-card',
  imports: [InstallSteps],
  template: `
    @if (install.way(); as way) {
      <section>
        <h2>Op je beginscherm</h2>
        <p>Dan open je WaterPeijl net als een gewone app.</p>
        @if (way === 'knop') {
          <button type="button" (click)="install.install()">App installeren</button>
        } @else {
          <app-install-steps />
        }
      </section>
    }
  `,
})
export class InstallCard {
  protected readonly install = inject(InstallService);
}
