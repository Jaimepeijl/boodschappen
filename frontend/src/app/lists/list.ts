import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../common/icon';
import { Sheet } from '../common/sheet';
import { Toast } from '../common/toast';
import { StatusService } from '../status/status.service';
import { ListStore } from './list.store';
import { SharePanel } from './share-panel';

@Component({
  selector: 'app-list',
  host: { '(document:visibilitychange)': 'loadIfVisible()' },
  imports: [Icon, NgTemplateOutlet, RouterLink, SharePanel, Sheet, Toast],
  templateUrl: './list.html',
  styleUrl: './list.scss',
})
export class ListPage {
  readonly id = input.required<string>();
  protected readonly store = inject(ListStore);
  /** Only the list of this address, also while the next one is loading. */
  protected readonly list = computed(() => {
    const list = this.store.list();
    return list?.id === this.id() ? list : null;
  });
  protected readonly canEdit = computed(() => this.list()?.role !== 'BEKIJKEN');
  protected readonly sharing = signal(false);
  private readonly detailsId = signal<string | null>(null);
  protected readonly details = computed(() => {
    const id = this.store.currentId(this.detailsId() ?? '');
    return this.list()?.items.find((item) => item.id === id) ?? null;
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    inject(StatusService).onReconnect(() => this.load());
  }

  private load(): void {
    void this.store.load(this.id());
  }

  protected loadIfVisible(): void {
    if (!document.hidden) this.load();
  }

  protected add(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    const name = field.value.trim();
    if (name) this.store.add(name);
    field.value = '';
    field.focus();
  }

  protected showDetails(event: Event | null, id: string | null): void {
    event?.preventDefault();
    this.detailsId.set(id);
  }
}
