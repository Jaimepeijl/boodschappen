/** Requests that may run only once at a time, by key. */
export class Runs {
  private readonly runs = new Map<string, { again: boolean; done: Promise<void> }>();

  /** Asking several times during one request becomes one extra request afterwards. */
  once(key: string, action: () => Promise<void>): Promise<void> {
    const busy = this.runs.get(key);
    if (busy) {
      busy.again = true;
      return busy.done;
    }
    const run = { again: false, done: Promise.resolve() };
    this.runs.set(key, run);
    run.done = (async () => {
      do {
        run.again = false;
        await action();
      } while (run.again && this.runs.get(key) === run);
      if (this.runs.get(key) === run) this.runs.delete(key);
    })();
    return run.done;
  }

  /** Resolves when nothing with this key is busy. */
  async finished(key: string): Promise<void> {
    await this.runs.get(key)?.done;
  }

  /** For another user: what is busy does not run again. */
  clear(): void {
    this.runs.clear();
  }
}
