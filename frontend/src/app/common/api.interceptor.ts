import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError, timeout } from 'rxjs';
import { SessionService } from '../account/session.service';
import { StatusService } from '../status/status.service';
import { errorCode, isConnectionError } from './errors';

const TIMEOUT_MS = 10_000;
const WITHOUT_USER = ['/api/session', '/api/status', '/api/login'];

/** Nothing waits forever, and an expired session goes to the login screen and back afterwards. */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const status = inject(StatusService);
  const user = session.user();
  // The server refuses when the cookie meanwhile belongs to someone else.
  const checked =
    user && !WITHOUT_USER.includes(request.url)
      ? request.clone({ setHeaders: { 'X-User': user.id } })
      : request;
  return next(checked).pipe(
    timeout(TIMEOUT_MS),
    catchError((error: unknown) => {
      const expired = error instanceof HttpErrorResponse && error.status === 401;
      if (expired && request.url !== '/api/login') {
        session.expired();
      }
      // The connection check itself decides what its own failure means.
      if (isConnectionError(error) && request.url !== '/api/status') status.reportFailure();
      if (errorCode(error) === 'USER_CHANGED') session.load().catch(() => undefined);
      return throwError(() => error);
    }),
  );
};
