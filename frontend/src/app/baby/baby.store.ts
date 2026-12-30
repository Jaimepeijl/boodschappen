import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { SessionService } from '../account/session.service';
import { errorCode, errorMessage, failureOf } from '../common/errors';
import { LocalDb } from '../common/local-db';
import { retryPause } from '../common/retry';
import { Runs } from '../common/runs';
import { ToastService } from '../common/toast';
import { StatusService } from '../status/status.service';
import {
  Baby,
  BabyCopy,
  Changes,
  Entry,
  isRecent,
  merge,
  newestFirst,
  Outgoing,
} from './baby.models';

interface Saved {
  entry: Entry;
  deleted: boolean;
}

const NOTHING: BabyCopy = { baby: null, entries: [] };
const GONE = 'De baby is niet meer beschikbaar. Wat nog niet verstuurd was, is niet bewaard.';

/**
 * What is recorded about the baby. The phone keeps the last 14 days as the server last sent them,
 * and the screen shows those with the unsent changes on top. An entry is sent once as it was made
 * and afterwards only the fields that changed, so sending again never does any harm.
 *
 * ListStore opens the storage of the user, and passes on when to start, catch up and stop.
 */
@Injectable({ providedIn: 'root' })
export class BabyStore {
  private readonly http = inject(HttpClient);
  private readonly db = inject(LocalDb);
  private readonly session = inject(SessionService);
  private readonly status = inject(StatusService);
  private readonly toasts = inject(ToastService);

  private readonly copy = signal<BabyCopy>(NOTHING);
  private readonly _pending = signal<Outgoing[]>([]);
  private readonly failures = signal(0);
  private owner?: string;
  private sending = false;
  private saving: Promise<void> = Promise.resolve();
  private retry?: ReturnType<typeof setTimeout>;
  private readonly runs = new Runs();
  /** Goes up with every own change the server confirmed. */
  private confirmations = 0;
  /** What the phone knows may be old, so it is fetched after sending. */
  private outdated = false;
  /** Shown after sending; the first one is enough. */
  private refusal?: string;
  private opened = opening();
  private asked = opening();

  readonly baby = computed<Baby | null>(() => this.copy().baby);
  readonly pending = this._pending.asReadonly();
  /** Entries that are waiting for the connection; normally sending takes only a moment. */
  readonly unsent = computed(() =>
    this.failures() || this.status.state() === 'offline' ? this._pending().length : 0,
  );
  /** The last 14 days, newest first. */
  readonly entries = computed(() => {
    const { baby, entries } = this.copy();
    if (!baby?.enabled) return [];
    const shown = new Map(entries.map((entry) => [entry.id, entry]));
    for (const { id, babyId, entry, changes } of this._pending()) {
      if (babyId !== baby.id) continue;
      if (changes.deleted) shown.delete(id);
      else shown.set(id, merge(shown.get(id) ?? entry, changes));
    }
    const now = new Date();
    return [...shown.values()].filter((entry) => isRecent(entry, now)).sort(newestFirst);
  });

  /** Resolves when the copy on this phone has been read. */
  get ready(): Promise<void> {
    return this.opened.promise;
  }

  /** Resolves when the server has been asked, also when that failed. Needs a confirmed session. */
  get answered(): Promise<void> {
    return this.asked.promise;
  }

  /** Nothing of this user stays in memory. */
  close(): void {
    clearTimeout(this.retry);
    if (this.owner) {
      // Not before the first user: a page can already be waiting for that.
      this.opened = opening();
      this.asked = opening();
    }
    this.owner = undefined;
    this.copy.set(NOTHING);
    this._pending.set([]);
    this.failures.set(0);
    this.refusal = undefined;
    this.runs.clear();
  }

  /** With what this phone stored for this user. */
  open(owner: string, copy: BabyCopy | undefined, outgoing: Outgoing[]): void {
    this.owner = owner;
    this.copy.set(copy ?? NOTHING);
    this._pending.set(outgoing);
    this.opened.resolve();
  }

  /** First sending, then the changes of others. */
  async catchUp(): Promise<void> {
    await this.send();
    await this.refresh();
  }

  /** Needs a connection, and a manager of the household. */
  async configure(name: string, enabled: boolean): Promise<void> {
    await firstValueFrom(this.http.put('/api/baby', { name, enabled }));
    await this.refresh();
  }

  add(entry: Entry): void {
    const baby = this.baby();
    if (baby) this.put({ id: entry.id, babyId: baby.id, entry, create: true, changes: {} });
  }

  /** Give only the fields that change; someone else may be changing the others. */
  change(entry: Entry, changes: Changes): void {
    const baby = this.baby();
    if (!baby) return;
    const { id } = entry;
    const waiting = this.waiting(id) ?? { id, babyId: baby.id, entry, create: false, changes: {} };
    this.put({ ...waiting, changes: { ...waiting.changes, ...changes } });
  }

  remove(entry: Entry): void {
    this.change(entry, { deleted: true });
  }

  restore(entry: Entry): void {
    this.change(entry, { deleted: false });
  }

  /** Resolves when everything so far is on this phone. */
  async saved(): Promise<void> {
    await this.saving;
  }

  private waiting(id: string): Outgoing | undefined {
    return this._pending().find((outgoing) => outgoing.id === id);
  }

  private put(outgoing: Outgoing): void {
    this.replace(outgoing);
    // While waiting for the connection, the retry sends this too.
    if (!this.failures()) void this.send();
  }

  /** An entry keeps its place, so entries are sent in the order in which they were made. */
  private replace(outgoing: Outgoing): void {
    this._pending.update((all) =>
      all.some(({ id }) => id === outgoing.id)
        ? all.map((one) => (one.id === outgoing.id ? outgoing : one))
        : [...all, outgoing],
    );
    this.save(() => this.db.saveOutgoing(outgoing));
  }

  private drop(id: string): void {
    this._pending.update((all) => all.filter((outgoing) => outgoing.id !== id));
    this.save(() => this.db.removeOutgoing(id));
  }

  /** One after the other, so an older version never replaces a newer one. */
  private save(action: () => Promise<void>): void {
    this.saving = this.saving.then(action);
  }

  private mayAsk(): boolean {
    return !!this.owner && this.session.confirmedId() === this.owner;
  }

  private async send(): Promise<void> {
    if (this.sending || !this._pending().length || !this.mayAsk()) return;
    this.sending = true;
    clearTimeout(this.retry);
    try {
      for (;;) {
        await this.saving;
        const next = this._pending()[0];
        if (!next || !this.mayAsk() || !(await this.sendOne(next))) break;
      }
    } finally {
      this.sending = false;
    }
    if (this.refusal) this.toasts.show(this.refusal);
    this.refusal = undefined;
    if (!this.outdated) return;
    this.outdated = false;
    void this.refresh();
  }

  private async sendOne(sent: Outgoing): Promise<boolean> {
    const owner = this.owner;
    try {
      const saved = await firstValueFrom(this.request(sent));
      this.failures.set(0);
      if (owner === this.owner) this.confirm(sent, saved);
      return true;
    } catch (error) {
      if (owner !== this.owner) return true;
      const failure = failureOf(error);
      if (failure === 'refused') {
        this.refuse(sent, error);
        return true;
      }
      // Kept until this user logs in again.
      if (failure === 'loggedOut') return false;
      this.failures.update((count) => count + 1);
      // Without a connection, ListStore starts again as soon as it returns.
      if (failure !== 'offline') {
        if (failure === 'noCookie') await this.session.load().catch(() => undefined);
        this.sendLater();
      }
      return false;
    }
  }

  private request({ id, babyId, entry, create, changes }: Outgoing): Observable<Saved> {
    const url = `/api/baby/${babyId}/entries/${id}`;
    if (!create) return this.http.patch<Saved>(url, changes);
    const { type, detail, amountMl, note, startedAt, endedAt } = entry;
    return this.http.put<Saved>(url, { type, detail, amountMl, note, startedAt, endedAt });
  }

  private confirm(sent: Outgoing, { entry, deleted }: Saved): void {
    this.confirmations++;
    const others = this.copy().entries.filter(({ id }) => id !== entry.id);
    this.keep({
      ...this.copy(),
      entries: deleted || !isRecent(entry, new Date()) ? others : [...others, entry],
    });
    const now = this.waiting(sent.id);
    if (!now) return;
    // What changed during the request still has to be sent.
    const changes = sent.create ? now.changes : without(now.changes, sent.changes);
    if (Object.keys(changes).length) this.replace({ ...now, entry, create: false, changes });
    else this.drop(sent.id);
  }

  private refuse(sent: Outgoing, error: unknown): void {
    this.drop(sent.id);
    this.outdated = true;
    const gone = errorCode(error) === 'NOT_FOUND';
    if (gone) this.keep(NOTHING);
    this.refusal ??= gone ? GONE : errorMessage(error);
  }

  private sendLater(): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.send(), retryPause(this.failures()));
  }

  /** While sending it waits: every own change would otherwise fetch all 14 days again. */
  async refresh(): Promise<void> {
    if (this.sending) this.outdated = true;
    else await this.runs.once('baby', () => this.refreshOnce());
  }

  private async refreshOnce(): Promise<void> {
    if (!this.mayAsk()) return;
    const owner = this.owner;
    const confirmations = this.confirmations;
    try {
      const copy = await firstValueFrom(this.http.get<BabyCopy>('/api/baby'));
      if (owner !== this.owner) return;
      if (confirmations !== this.confirmations) {
        // This answer may be from before an own entry, which would then disappear.
        void this.refresh();
        return;
      }
      this.keep(copy);
      // The answer to a change under way can be older than this copy.
      if (this.sending) this.outdated = true;
    } catch {
      // The phone keeps showing what it knows, and asks again when the connection returns.
    } finally {
      if (owner === this.owner) this.asked.resolve();
    }
  }

  private keep(copy: BabyCopy): void {
    this.copy.set(copy);
    this.save(() => this.db.saveBaby(copy));
  }
}

function opening(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

/** The changes that were not sent, or that have another value by now. */
function without(changes: Changes, sent: Changes): Changes {
  return Object.fromEntries(
    Object.entries(changes).filter(
      ([field, value]) => !(field in sent) || sent[field as keyof Changes] !== value,
    ),
  );
}
