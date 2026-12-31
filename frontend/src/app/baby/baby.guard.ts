import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../account/session.service';
import { lastListUrl, startScreen } from '../common/storage';
import { ListStore } from '../lists/list.store';
import { BabyStore } from './baby.store';

/** Only while the feature is on. Without a connection, what this phone remembers decides. */
export const babyGuard: CanActivateFn = async () => {
  const session = inject(SessionService);
  const store = inject(BabyStore);
  // Whoever chose to start with the baby goes on where they were.
  const lists = inject(Router).parseUrl(startScreen() === 'baby' ? lastListUrl() : '/lijsten');
  // Opens the storage of the user, also for the baby.
  inject(ListStore);
  await session.ensureLoaded().catch(() => undefined);
  // Then authGuard decides.
  if (!session.user()) return true;
  await store.ready;
  if (!store.baby()) {
    // ListStore asks as soon as the server has said who is logged in.
    if (!session.confirmed()) await session.load().catch(() => undefined);
    if (session.confirmed()) await store.answered;
  }
  return store.baby()?.enabled || lists;
};
