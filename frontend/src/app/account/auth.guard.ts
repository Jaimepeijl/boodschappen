import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from './session.service';

/** Without a connection the page opens anyway and explains it, instead of asking for a password. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(SessionService);
  const router = inject(Router);
  await session.ensureLoaded().catch(() => undefined);
  return (
    session.user() !== null ||
    router.createUrlTree(['/inloggen'], { queryParams: { terug: state.url } })
  );
};

export const guestGuard: CanActivateFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  await session.ensureLoaded().catch(() => undefined);
  return !session.user() || router.createUrlTree(['/']);
};
