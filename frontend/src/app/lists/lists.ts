import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { InstallOffer } from '../account/install';
import { SessionService } from '../account/session.service';
import { errorMessage, NO_CONNECTION } from '../common/errors';
import { rememberBabyOpen } from '../common/storage';
import { Toast } from '../common/toast';
import { StatusService } from '../status/status.service';
import { ListStore } from './list.store';

@Component({
  selector: 'app-lists',
  imports: [InstallOffer, RouterLink, Toast],
  template: `
    <app-install-offer />
    <h1>Lijsten</h1>
    @if (store.lists() === null && error()) {
      <p class="error" role="alert">{{ error() }}</p>
      <button type="button" (click)="store.sync()">Opnieuw proberen</button>
    }
    @if (store.lists(); as lists) {
      <ul class="rows">
        @for (list of lists; track list.id) {
          <li>
            <a class="grow" [routerLink]="['/lijsten', list.id]">
              <span class="name">{{ list.name }}</span>
              <small>{{ list.openCount === 0 ? 'leeg' : list.openCount + ' open' }}</small>
            </a>
          </li>
        } @empty {
          <li class="muted">Je hebt nog geen lijsten.</li>
        }
      </ul>
      @if (session.user()?.household) {
        <form (submit)="create($event)">
          <h2>Nieuwe lijst</h2>
          <label
            >Naam
            <input
              name="name"
              maxlength="60"
              required
              [attr.value]="lists.length ? null : 'Boodschappen'"
          /></label>
          <label
            >Soort
            <select name="type">
              <option value="BOODSCHAPPEN">Boodschappen</option>
              <option value="ALGEMEEN">Iets anders</option>
            </select></label
          >
          <label class="check"
            ><input name="shared" type="checkbox" checked /> Delen met je huishouden</label
          >
          @if (createError()) {
            <p class="error" role="alert">{{ createError() }}</p>
          }
          <button class="primary" [disabled]="busy()">Lijst maken</button>
        </form>
      }
    }
    <app-toast />
  `,
})
export class Lists {
  protected readonly session = inject(SessionService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly store = inject(ListStore);
  private readonly status = inject(StatusService);
  protected readonly error = computed(
    () => this.store.syncError() || (this.status.state() === 'offline' ? NO_CONNECTION : ''),
  );
  protected readonly createError = signal('');
  protected readonly busy = signal(false);

  constructor() {
    rememberBabyOpen(false);
    effect(() => {
      if (this.store.onlyBaby()) void this.router.navigateByUrl('/baby', { replaceUrl: true });
    });
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    const values = new FormData(event.target as HTMLFormElement);
    this.busy.set(true);
    this.createError.set('');
    try {
      const { id } = await firstValueFrom(
        this.http.post<{ id: string }>('/api/lists', {
          name: values.get('name'),
          type: values.get('type'),
          sharedWithHousehold: values.has('shared'),
        }),
      );
      await this.router.navigate(['/lijsten', id]);
    } catch (error) {
      this.createError.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
