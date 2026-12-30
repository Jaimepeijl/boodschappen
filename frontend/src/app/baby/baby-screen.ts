import { computed, DestroyRef, DOCUMENT, effect, inject, signal, Signal } from '@angular/core';
import { Router } from '@angular/router';
import { rememberBabyOpen } from '../common/storage';
import { BabyStore } from './baby.store';

const TICK_MS = 15_000;

/** What every screen of the baby does. Returns the time, which also moves on with new data. */
export function babyScreen(data: () => unknown): Signal<Date> {
  const store = inject(BabyStore);
  const router = inject(Router);
  const document = inject(DOCUMENT);
  rememberBabyOpen(true);
  effect(() => {
    // Turned off, or no access any more.
    if (store.baby()?.enabled) return;
    rememberBabyOpen(false);
    void router.navigateByUrl('/lijsten', { replaceUrl: true });
  });
  const tick = signal(0);
  const listening = new AbortController();
  const moveOn = () => tick.update((count) => count + 1);
  document.addEventListener('visibilitychange', moveOn, { signal: listening.signal });
  const timer = setInterval(moveOn, TICK_MS);
  inject(DestroyRef).onDestroy(() => {
    listening.abort();
    clearInterval(timer);
  });
  return computed(() => {
    tick();
    data();
    return new Date();
  });
}
