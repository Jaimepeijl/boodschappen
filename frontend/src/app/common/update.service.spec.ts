import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { BabyStore } from '../baby/baby.store';
import { ChangeQueue } from '../lists/change-queue';
import { anEntry, EMMA } from '../testing';
import { LocalDb } from './local-db';
import { RELOAD, UpdateService } from './update.service';

describe('UpdateService', () => {
  const updates = {
    isEnabled: true,
    versionUpdates: new Subject<{ type: string }>(),
    unrecoverable: new Subject<{ reason: string }>(),
    checkForUpdate: vi.fn(async () => false),
  };
  const reload = vi.fn();
  let hidden = false;

  const settle = () => vi.advanceTimersByTimeAsync(0);
  const ready = async () => {
    updates.versionUpdates.next({ type: 'VERSION_READY' });
    await settle();
  };
  const returnToApp = async () => {
    for (hidden of [true, false]) document.dispatchEvent(new Event('visibilitychange'));
    await settle();
  };
  const touch = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const change = () =>
    TestBed.inject(ChangeQueue).add('7', {
      id: 'a',
      type: 'VERWIJDEREN',
      itemId: 'a',
      at: '2027-01-01T10:00:00Z',
    });

  const record = () => {
    const baby = TestBed.inject(BabyStore);
    baby.open('u1', { baby: EMMA, entries: [] }, []);
    baby.add(anEntry('a'));
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    reload.mockClear();
    updates.checkForUpdate.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SwUpdate, useValue: updates },
        { provide: RELOAD, useValue: reload },
      ],
    });
    TestBed.inject(UpdateService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('zoekt een nieuwe versie als je terugkomt, hoogstens één keer per minuut', async () => {
    vi.advanceTimersByTime(60_000);
    await returnToApp();
    await returnToApp();
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    await returnToApp();
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it('laadt een nieuwe versie zolang je nog niets hebt aangeraakt', async () => {
    await ready();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'keydown', 'input'])(
    'wacht na %s tot je de volgende keer terugkomt',
    async (event) => {
      document.body.dispatchEvent(new Event(event, { bubbles: true }));
      await ready();
      expect(reload).not.toHaveBeenCalled();
      await returnToApp();
      expect(reload).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['input', 'textarea'] as const)('laat staan wat je nog typt in een %s', async (tag) => {
    const field = document.body.appendChild(document.createElement(tag));
    field.focus();
    field.value = 'Mel';
    await ready();
    expect(reload).not.toHaveBeenCalled();
    field.value = '';
    await returnToApp();
    expect(reload).toHaveBeenCalledTimes(1);
    field.remove();
  });

  it('bewaart eerst een wijziging waar nog aan gewerkt wordt', async () => {
    let saved!: () => void;
    vi.spyOn(TestBed.inject(LocalDb), 'savePending').mockReturnValue(
      new Promise((resolve) => (saved = resolve)),
    );
    change();
    await ready();
    expect(reload).not.toHaveBeenCalled();
    saved();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('laadt niet opnieuw als je tijdens het bewaren iets aanraakt', async () => {
    let saved!: () => void;
    vi.spyOn(TestBed.inject(LocalDb), 'savePending').mockReturnValue(
      new Promise((resolve) => (saved = resolve)),
    );
    change();
    await ready();
    touch();
    saved();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('gooit geen wijzigingen weg die de telefoon niet kan bewaren', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Geblokkeerd', 'SecurityError');
    });
    await TestBed.inject(LocalDb).open('u1');
    change();
    await ready();
    expect(reload).not.toHaveBeenCalled();
    updates.unrecoverable.next({ reason: 'x' });
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('bewaart eerst wat over de baby is bijgehouden', async () => {
    let saved!: () => void;
    vi.spyOn(TestBed.inject(LocalDb), 'saveOutgoing').mockReturnValue(
      new Promise((resolve) => (saved = resolve)),
    );
    record();
    await ready();
    expect(reload).not.toHaveBeenCalled();
    saved();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('gooit niets over de baby weg wat de telefoon niet kan bewaren', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Geblokkeerd', 'SecurityError');
    });
    await TestBed.inject(LocalDb).open('u1');
    record();
    await ready();
    expect(reload).not.toHaveBeenCalled();
  });

  it('herstelt een kapotte versie, maar blijft niet herladen', async () => {
    touch();
    updates.unrecoverable.next({ reason: 'x' });
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    updates.unrecoverable.next({ reason: 'x' });
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    updates.unrecoverable.next({ reason: 'x' });
    await settle();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('doet niets als het zoeken mislukt', async () => {
    updates.checkForUpdate.mockRejectedValueOnce(new Error('Geen verbinding'));
    vi.advanceTimersByTime(60_000);
    await returnToApp();
    expect(reload).not.toHaveBeenCalled();
  });
});
