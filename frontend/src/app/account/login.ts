import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { errorMessage } from '../common/errors';
import { SessionService } from './session.service';

@Component({
  selector: 'app-login',
  template: `
    <h1>Inloggen</h1>
    <form (submit)="login($event, username.value, password.value)">
      <label
        >Gebruikersnaam
        <input
          #username
          name="username"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          required
      /></label>
      <label
        >Wachtwoord
        <input #password name="password" type="password" autocomplete="current-password" required
      /></label>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      <button class="primary" [disabled]="busy()">Inloggen</button>
    </form>
    <p class="muted">Wachtwoord vergeten? Vraag de beheerder van je huishouden om een link.</p>
  `,
})
export class Login {
  readonly terug = input<string>();
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected async login(event: Event, username: string, password: string): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login(username, password);
      await this.router.navigateByUrl(this.terug() ?? '/', { replaceUrl: true });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
