import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { InstallService } from './account/install';
import { SessionService } from './account/session.service';
import { Settings } from './account/settings';
import { SettingsTabs } from './account/settings-tabs';
import { BabyStore } from './baby/baby.store';
import { PartBar } from './baby/part-bar';
import { Bars } from './common/bars';
import { Icon } from './common/icon';
import { Keyboard } from './common/keyboard';
import { LiveService } from './common/live.service';
import { LocalDb } from './common/local-db';
import { Unsent } from './common/unsent';
import { UpdateService } from './common/update.service';
import { ListStore } from './lists/list.store';
import { TripStore } from './trips/trip.store';
import { StatusService } from './status/status.service';

@Component({
  imports: [Icon, PartBar, RouterLink, RouterOutlet, SettingsTabs],
  host: {
    '[class.no-bars]': 'bars.hidden()',
    '[class.has-parts]': 'hasParts()',
    '[class.keyboard]': 'keyboard.open()',
    '[style.--keyboard.px]': 'keyboard.height()',
  },
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly status = inject(StatusService);
  protected readonly session = inject(SessionService);
  protected readonly keyboard = inject(Keyboard);
  protected readonly bars = inject(Bars);
  protected readonly settings = inject(Settings);
  /** Also right for a name that starts with an emoji. */
  protected readonly initial = (name: string) => [...name.trim()][0]?.toLocaleUpperCase('nl') ?? '';

  private readonly unsent = inject(Unsent);
  private readonly baby = inject(BabyStore);

  protected readonly lists = inject(ListStore);

  /** Groceries and baby; without one of them there is nothing to switch between. */
  protected readonly hasParts = computed(
    () =>
      !this.bars.hidden() &&
      !!this.session.user() &&
      !!this.baby.baby()?.enabled &&
      !this.lists.onlyBaby(),
  );
  private readonly db = inject(LocalDb);

  /** Nothing as long as everything works. */
  protected readonly notice = computed(() => {
    const parts = this.status.state() === 'offline' ? ['Geen verbinding'] : [];
    const count = this.unsent.waiting();
    if (count === 1) parts.push('1 wijziging wordt later verstuurd');
    if (count > 1) parts.push(`${count} wijzigingen worden later verstuurd`);
    if (count && !this.db.persistent()) parts.push('Laat de app open');
    return count ? parts.map((part) => `${part}.`).join(' ') : parts[0];
  });

  constructor() {
    this.status.check();
    inject(InstallService);
    inject(UpdateService);
    const trips = inject(TripStore);
    inject(LiveService).start({
      list: (id, revision) => this.lists.changed(id, revision),
      // Signals may have been missed, also about trips and the baby.
      lists: () => {
        void this.lists.sync();
        void trips.refresh();
        void this.baby.refresh();
      },
      trips: () => void trips.refresh(),
      baby: () => void this.baby.refresh(),
    });
  }
}
