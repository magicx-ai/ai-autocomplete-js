// Keyed timer registry — schedule() auto-cancels the prior timer under the same key; clearAll() on destroy.
export class TimerScheduler {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  schedule(key: string, fn: () => void, ms: number): void {
    this.clear(key);
    const id = setTimeout(() => {
      this.timers.delete(key);
      fn();
    }, ms);
    this.timers.set(key, id);
  }

  clear(key: string): void {
    const id = this.timers.get(key);
    if (id !== undefined) {
      clearTimeout(id);
      this.timers.delete(key);
    }
  }

  clearAll(): void {
    for (const id of this.timers.values()) clearTimeout(id);
    this.timers.clear();
  }
}
