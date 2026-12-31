import { Component, computed, inject, signal } from '@angular/core';
import { BabyStore } from '../baby/baby.store';
import {
  lastList,
  rememberStartScreen,
  startList,
  startScreen,
  StartScreen,
} from '../common/storage';
import { ListStore } from '../lists/list.store';
import { SessionService } from './session.service';

interface Option {
  id: 'laatst' | 'lijst' | 'tochten' | 'baby';
  name: string;
  text: string;
}

/** Where the app starts on this phone, and where the logo leads. */
@Component({
  selector: 'app-start-choice',
  template: `
    <h2 id="start">Startscherm</h2>
    <p class="muted">Hier kom je als je de app opent of op het logo tikt.</p>
    <div class="options" role="radiogroup" aria-labelledby="start">
      @for (option of options(); track option.id) {
        <div>
          <label class="check">
            <input
              type="radio"
              name="start"
              [value]="option.id"
              [checked]="option.id === chosen()"
              (change)="choose(option.id)"
            />
            <span>
              {{ option.name }}
              <small>{{ option.text }}</small>
            </span>
          </label>
          @if (option.id === 'lijst' && chosen() === 'lijst') {
            <select #list aria-label="Welke lijst" (change)="saveList(list.value)">
              @for (one of lists(); track one.id) {
                <option [value]="one.id" [selected]="one.id === listId()">{{ one.name }}</option>
              }
            </select>
          }
        </div>
      }
    </div>
    <p class="muted">Dit geldt alleen op deze telefoon.</p>
  `,
  styles: `
    p {
      margin: 0 0 8px;
    }
    .options {
      margin-bottom: 8px;
      border-radius: 12px;
      background: var(--color-surface);
    }
    .options > div + div {
      border-top: 1px solid var(--color-cream);
    }
    label {
      min-height: 56px;
      margin: 0;
      padding: 6px 12px;
      cursor: pointer;
    }
    span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    small {
      display: block;
    }
    select {
      width: calc(100% - 60px);
      margin: 0 12px 12px 48px;
      text-overflow: ellipsis;
    }
  `,
})
export class StartChoice {
  private readonly session = inject(SessionService);
  private readonly baby = inject(BabyStore);
  private readonly store = inject(ListStore);
  private readonly saved = signal(startScreen());

  protected readonly lists = computed(() => this.store.lists() ?? []);
  protected readonly listId = computed(() => {
    const id = startList(this.saved());
    return this.lists().find((list) => list.id === id)?.id;
  });
  /** Only what this user can open. */
  protected readonly options = computed(() => {
    const baby = this.baby.baby();
    const options: Option[] = [
      {
        id: 'laatst',
        name: 'Waar je gebleven was',
        text: baby?.enabled ? 'Je laatste lijst of de baby' : 'Je laatste lijst',
      },
    ];
    if (this.lists().length)
      options.push({ id: 'lijst', name: 'Een vaste lijst', text: 'Altijd dezelfde lijst' });
    if (this.session.user()?.household)
      options.push({
        id: 'tochten',
        name: 'Boodschappentochten',
        text: 'Het overzicht van jullie tochten',
      });
    if (baby?.enabled)
      options.push({ id: 'baby', name: 'Baby', text: `Het scherm van ${baby.name}` });
    return options;
  });
  /** A choice that is not possible now counts as the usual start, but is kept. */
  protected readonly chosen = computed(() => {
    const id = this.listId() ? 'lijst' : this.saved();
    return this.options().some((option) => option.id === id) ? id : 'laatst';
  });

  protected choose(id: Option['id']): void {
    if (id === 'lijst') {
      const last = this.lists().find((list) => list.id === lastList()) ?? this.lists()[0];
      this.saveList(last.id);
    } else this.save(id === 'laatst' ? null : id);
  }

  protected saveList(id: string): void {
    this.save(`lijst/${id}`);
  }

  private save(choice: StartScreen | null): void {
    rememberStartScreen(choice);
    this.saved.set(choice);
  }
}
