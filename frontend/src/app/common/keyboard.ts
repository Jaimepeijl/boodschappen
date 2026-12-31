import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** Less than this is a toolbar of the browser, not a keyboard. */
const MIN_KEYBOARD_PX = 100;

/**
 * How much of the page the keyboard covers. Phones slide it over the page without making the page
 * smaller, so what is fixed at the bottom has to move up by itself.
 */
@Injectable({ providedIn: 'root' })
export class Keyboard {
  private readonly _height = signal(0);
  private readonly _open = signal(false);
  /** Zero unless somebody is typing in a field at the bottom of the page. */
  readonly height = this._height.asReadonly();
  readonly open = this._open.asReadonly();
  private following = false;

  constructor() {
    const measure = () => this.measure();
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    inject(DestroyRef).onDestroy(() => {
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
    });
  }

  follow(): void {
    this.following = true;
    this.measure();
  }

  release(): void {
    this.following = false;
    this._open.set(false);
    this._height.set(0);
  }

  private measure(): void {
    const viewport = window.visualViewport;
    // Someone who zoomed in also sees less of the page.
    if (!this.following || !viewport || viewport.scale > 1.01) return;
    const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
    // While an iPhone moves the page, the keyboard covers less of it but is still there.
    const open = window.innerHeight - viewport.height >= MIN_KEYBOARD_PX;
    this._open.set(open);
    this._height.set(open ? Math.max(covered, 0) : 0);
  }
}
