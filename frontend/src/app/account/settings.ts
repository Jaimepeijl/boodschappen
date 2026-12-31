import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CurrentPage } from '../common/current-page';
import { SessionService } from './session.service';

/** Where somebody is in the settings, and how to get out of them. Created at startup. */
@Injectable({ providedIn: 'root' })
export class Settings {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly page = inject(CurrentPage);
  private readonly before = signal('/');

  /** Undefined outside the settings. */
  readonly topic = this.page.topic;
  /** The last page outside the settings. */
  readonly back = computed(() => this.router.parseUrl(this.before()));
  readonly tabs = computed(() => {
    const household = this.session.user()?.household;
    return [
      { topic: 'ik', name: 'Ik', path: '/instellingen' },
      ...(household
        ? [
            { topic: 'huishouden', name: 'Huishouden', path: '/huishouden' },
            { topic: 'winkelen', name: 'Winkelen', path: '/winkelen' },
          ]
        : []),
      ...(this.session.isManager()
        ? [{ topic: 'baby', name: 'Baby', path: '/baby-instellingen' }]
        : []),
    ];
  });

  constructor() {
    this.page.opened.pipe(takeUntilDestroyed()).subscribe(({ url, topic, part }) => {
      // After login and welcome: the next user has nothing to do with the pages of this one.
      if (!topic) this.before.set(part ? url : '/');
    });
  }
}
