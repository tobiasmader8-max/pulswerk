export class TimeoutError extends Error {}

/** Verteilt Ereignisse und lässt auf das nächste passende warten. Nach `close` scheitert jedes Warten sofort. */
export class Emitter<T> {
  private readonly listeners = new Set<(v: T) => void>();
  private readonly waiting = new Set<(e: Error) => void>();
  private closed: Error | null = null;

  on(fn: (v: T) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(v: T) { for (const fn of [...this.listeners]) fn(v); }

  /** Vor dem Senden aufrufen, damit eine schnelle Antwort nicht verloren geht. */
  next<R>(pick: (v: T) => R | null, timeoutMs: number, what: string): { promise: Promise<R>; cancel: () => void } {
    let cancel = () => {};
    const promise = new Promise<R>((resolve, reject) => {
      if (this.closed) return reject(this.closed);
      const off = this.on((v) => {
        const r = pick(v);
        if (r !== null) { cancel(); resolve(r); }
      });
      const fail = (e: Error) => { cancel(); reject(e); };
      const timer = setTimeout(() => fail(new TimeoutError(`Keine Antwort: ${what}`)), timeoutMs);
      this.waiting.add(fail);
      cancel = () => { off(); clearTimeout(timer); this.waiting.delete(fail); };
    });
    promise.catch(() => {}); // Scheitert das Senden zuerst, wartet niemand mehr darauf.
    return { promise, cancel };
  }

  close(e: Error) {
    this.closed = e;
    for (const fail of [...this.waiting]) fail(e);
    this.listeners.clear();
  }
}
