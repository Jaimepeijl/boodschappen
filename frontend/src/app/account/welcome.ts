import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BabyStore } from '../baby/baby.store';
import { errorMessage } from '../common/errors';
import { rememberBabyOpen, rememberLastList } from '../common/storage';
import { StatusService } from '../status/status.service';
import { SessionService } from './session.service';

interface LinkInfo {
  purpose: 'EERSTE_ACCOUNT' | 'HUISHOUDEN' | 'LIJST' | 'WACHTWOORD' | 'BABY';
  name: string | null;
  invitedBy: string | null;
}

/** Opens a link: the first account, an invitation or a new password. */
@Component({
  selector: 'app-welcome',
  imports: [RouterLink],
  template: `
    @if (link(); as link) {
      <h1>{{ title() }}</h1>
      @if (invited()) {
        <p>
          {{ link.invitedBy }} nodigt je uit
          {{ link.purpose === 'BABY' ? 'als oppas van' : 'voor' }} {{ link.name }}.
        </p>
      }
      @if (invited() && session.user()) {
        <p>Je bent ingelogd als {{ session.user()?.displayName }}.</p>
        <button type="button" class="primary" [disabled]="busy()" (click)="accept({})">
          Meedoen
        </button>
      } @else {
        <form (submit)="submit($event)">
          @if (link.purpose === 'EERSTE_ACCOUNT') {
            <label
              >Naam van je huishouden
              <input name="householdName" maxlength="40" required />
            </label>
          }
          @if (link.purpose === 'WACHTWOORD') {
            <input class="hidden" autocomplete="username" readonly [value]="link.name" />
          } @else {
            <label
              >Je naam <input name="displayName" autocomplete="given-name" maxlength="40" required
            /></label>
            <label
              >Gebruikersnaam, om mee in te loggen
              <input
                name="username"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
                minlength="3"
                maxlength="32"
                required
            /></label>
          }
          <label
            >Wachtwoord, minstens 10 tekens
            <input
              name="password"
              type="password"
              autocomplete="new-password"
              minlength="10"
              required
          /></label>
          <button class="primary" [disabled]="busy()">
            {{ link.purpose === 'WACHTWOORD' ? 'Wachtwoord opslaan' : 'Account maken' }}
          </button>
        </form>
        @if (invited()) {
          <p>
            <a routerLink="/inloggen" [queryParams]="{ terug: '/welkom/' + token() }"
              >Ik heb al een account</a
            >
          </p>
        }
      }
    }
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
      @if (!link()) {
        <p><a href="/">Naar WaterPeijl</a></p>
      }
    }
  `,
  styles: `
    .hidden {
      display: none;
    }
  `,
})
export class Welcome implements OnInit {
  readonly token = input.required<string>();
  protected readonly session = inject(SessionService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly baby = inject(BabyStore);
  protected readonly link = signal<LinkInfo | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly invited = computed(() =>
    ['HUISHOUDEN', 'LIJST', 'BABY'].includes(this.link()?.purpose ?? ''),
  );
  protected readonly title = computed(() => {
    const link = this.link();
    if (link?.purpose === 'WACHTWOORD') return `Nieuw wachtwoord voor ${link.name}`;
    return link?.purpose === 'EERSTE_ACCOUNT' ? 'Welkom bij WaterPeijl' : 'Doe mee';
  });

  constructor() {
    inject(StatusService).onReconnect(() => {
      if (!this.link()) void this.load();
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.error.set('');
    try {
      // The stored user may be logged out by now, for example after a forgotten password.
      if (!this.session.confirmed()) await this.session.load();
      this.link.set(await firstValueFrom(this.http.get<LinkInfo>(`/api/links/${this.token()}`)));
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target as HTMLFormElement)) as Record<
      string,
      string
    >;
    void this.accept(values);
  }

  protected async accept(values: Record<string, string>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const { listId } = await firstValueFrom(
        this.http.post<{ listId: string | null }>(`/api/links/${this.token()}/accept`, values),
      );
      rememberLastList(listId);
      if (listId) rememberBabyOpen(false);
      await this.session.load();
      if (this.link()?.purpose === 'BABY') {
        rememberBabyOpen(true);
        // This phone may already know that there was no baby.
        await this.baby.refresh();
      }
      // What the link is about, also when this phone usually starts somewhere else.
      const to = this.link()?.purpose === 'BABY' ? '/baby' : listId ? `/lijsten/${listId}` : '/';
      await this.router.navigateByUrl(to, { replaceUrl: true });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
