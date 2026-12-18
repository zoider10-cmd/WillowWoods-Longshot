export type Timer = { at: number; fire: () => void };

/** A queued reject callback keeps its promise and its result alive, including large map files.
 * Remove this read's deadline as soon as it settles. The frame loop removes expired timers itself. */
export function within<T>(timers: Timer[], now: number, p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = { at: now + ms, fire: () => reject(new Error(`${what}: no answer in ${ms} ms`)) };
    timers.push(timer);
    const cancel = (): void => {
      const index = timers.indexOf(timer);
      if (index >= 0) timers.splice(index, 1);
    };
    p.then(v => { cancel(); resolve(v); }, e => { cancel(); reject(e); });
  });
}
