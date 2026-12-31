import { computed, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** Where a page belongs, in the `data` of its route. Login and welcome belong nowhere. */
export interface PageData {
  /** Under which topic of the settings. */
  topic?: 'ik' | 'huishouden' | 'winkelen' | 'baby';
  /** In which half of the bar at the bottom. The settings belong to both. */
  part?: 'boodschappen' | 'baby';
}

/** The page that is open now. */
@Injectable({ providedIn: 'root' })
export class CurrentPage {
  private readonly router = inject(Router);
  /** After every navigation. */
  readonly opened = this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map(() => this.read()),
  );
  private readonly page = toSignal(this.opened, { initialValue: this.read() });
  readonly url = computed(() => this.page().url);
  readonly topic = computed(() => this.page().topic);
  readonly part = computed(() => this.page().part);

  private read(): PageData & { url: string } {
    const data: PageData | undefined = this.router.routerState.snapshot.root.firstChild?.data;
    return { url: this.router.url, topic: data?.topic, part: data?.part };
  }
}
