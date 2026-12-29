import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../account/session.service';
import { errorMessage } from '../common/errors';
import { Toast } from '../common/toast';
import { StatusService } from '../status/status.service';
import { ListSummary } from './list.models';

@Component({
  selector: 'app-lists',
  imports: [RouterLink, Toast],
  template: `
    <h1>Lijsten</h1>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
      <button type="button" (click)="load()">Opnieuw proberen</button>
    }
    @if (lists(); as lists) {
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
            <input name="name" maxlength="60" required [value]="lists.length ? '' : 'Boodschappen'"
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
  protected readonly lists = signal<ListSummary[] | null>(null);
  protected readonly error = signal('');
  protected readonly createError = signal('');
  protected readonly busy = signal(false);

  constructor() {
    void this.load();
    inject(StatusService).onReconnect(() => void this.load());
  }

  protected async load(): Promise<void> {
    this.error.set('');
    try {
      this.lists.set(await firstValueFrom(this.http.get<ListSummary[]>('/api/lists')));
    } catch (error) {
      this.error.set(errorMessage(error));
    }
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
