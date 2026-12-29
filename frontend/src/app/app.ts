import { Component, effect, inject, untracked } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { InstallService } from './account/install';
import { SessionService } from './account/session.service';
import { Icon } from './common/icon';
import { StatusService } from './status/status.service';

@Component({
  imports: [Icon, RouterLink, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly status = inject(StatusService);
  protected readonly session = inject(SessionService);

  constructor() {
    this.status.check();
    inject(InstallService);
    // Started without a connection: find out who is logged in once there is one.
    effect(() => {
      if (this.status.state() === 'verbonden' && this.session.user() === undefined) {
        untracked(() => this.session.load().catch(() => undefined));
      }
    });
  }
}
