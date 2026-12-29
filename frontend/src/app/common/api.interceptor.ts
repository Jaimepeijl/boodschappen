import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError, timeout } from 'rxjs';
import { SessionService } from '../account/session.service';

const TIMEOUT_MS = 10_000;

/** Nothing waits forever, and an expired session goes to the login screen and back afterwards. */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  return next(request).pipe(
    timeout(TIMEOUT_MS),
    catchError((error: unknown) => {
      const expired = error instanceof HttpErrorResponse && error.status === 401;
      if (expired && request.url !== '/api/login' && !router.url.startsWith('/inloggen')) {
        session.forget();
        void router.navigate(['/inloggen'], { queryParams: { terug: router.url } });
      }
      return throwError(() => error);
    }),
  );
};
