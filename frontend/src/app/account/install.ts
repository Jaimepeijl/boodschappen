import { Component, inject, Injectable, signal } from '@angular/core';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** How the app can be put on the home screen here. Created at startup, because Chrome offers it only once. */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private event: InstallPrompt | null = null;
  private readonly _way = signal<'knop' | 'iphone' | null>(null);
  readonly way = this._way.asReadonly();

  constructor() {
    const installed =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    if (!installed && /iPhone|iPad/.test(navigator.userAgent)) this._way.set('iphone');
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
}

@Component({
  selector: 'app-install-card',
  template: `
    @if (install.way(); as way) {
      <section>
        <h2>Op je beginscherm</h2>
        <p>Dan open je WaterPeijl net als een gewone app.</p>
        @if (way === 'knop') {
          <button type="button" (click)="install.install()">App installeren</button>
        } @else {
          <p>Tik in Safari op de deelknop en kies ‘Zet op beginscherm’.</p>
        }
      </section>
    }
  `,
})
export class InstallCard {
  protected readonly install = inject(InstallService);
}
