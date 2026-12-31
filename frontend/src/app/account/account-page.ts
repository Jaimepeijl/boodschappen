import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../common/errors';
import { Toast, ToastService } from '../common/toast';
import { Unsent } from '../common/unsent';
import { ListStore } from '../lists/list.store';
import { InstallCard } from './install';
import { SessionService } from './session.service';
import { StartChoice } from './start-choice';

/** What is about this person and this phone. */
@Component({
  selector: 'app-account',
  imports: [InstallCard, StartChoice, Toast],
  templateUrl: './account-page.html',
})
export class AccountPage {
  protected readonly session = inject(SessionService);
  protected readonly lists = inject(ListStore);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  protected readonly unsent = inject(Unsent).count;
  protected readonly loggingOut = signal(false);
  protected readonly savingPassword = signal(false);
  protected readonly passwordError = signal('');

  protected async changePassword(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (this.savingPassword()) return;
    this.passwordError.set('');
    this.savingPassword.set(true);
    try {
      await firstValueFrom(
        this.http.post('/api/account/password', Object.fromEntries(new FormData(form))),
      );
      form.reset();
      this.toasts.show('Je wachtwoord is veranderd. Andere apparaten zijn uitgelogd.');
    } catch (error) {
      this.passwordError.set(errorMessage(error));
    } finally {
      this.savingPassword.set(false);
    }
  }

  /** Asks first when changes would be lost. */
  protected async logout(sure = false): Promise<void> {
    this.loggingOut.set(!sure && this.unsent() > 0);
    if (this.loggingOut()) return;
    try {
      await this.session.logout();
      await this.lists.forget();
      await this.router.navigateByUrl('/inloggen');
    } catch (error) {
      this.toasts.show(errorMessage(error));
    }
  }
}
