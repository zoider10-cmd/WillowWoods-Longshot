// Reads of the game begun before they are wanted, a few at a time (main.ts check): each answer takes a frame or more to
// come, and the start's check has some two hundred of them, one after the other. Only so many are under way or waiting to
// be used at once: a map file or a pack is megabytes. A big one is read alone, begun only when it is wanted, with nothing
// begun beside it: three of the fields' collision files, one after the other in the list, are 25 MB of the 64 MB Longshot
// gives a mod, and past those the mod stops, uncatchably.
//
// Pure: no Longshot import.

/** A read that gives more bytes than this is big. */
export const BIG = 2 << 20;

export class Ahead<T> {
  private readonly begun = new Map<number, Promise<T>>();
  private readonly bigs = new Map<number, boolean>();
  private next = 0;
  /** `n` reads, begun by `start` in order; `most` of them under way at once. `size`: the bytes read `k` gives, or about. */
  constructor(private readonly n: number, private readonly start: (k: number) => Promise<T>, private readonly most: number, private readonly size: (k: number) => number) {}

  /** Read `k`, begun by now; the ones after it are begun too. Asked for again (it was refused), it is begun again. */
  get(k: number): Promise<T> {
    this.next = Math.max(this.next, k + 1);
    const read = this.begun.get(k) ?? this.start(k);
    this.begun.delete(k);
    while (!this.big(k) && this.next < this.n && this.begun.size < this.most - 1 && !this.big(this.next)) {
      const p = this.start(this.next);
      p.catch(() => {});   // (heard by whoever gets it: not a rejection nobody handles, which is a fault of the mod's)
      this.begun.set(this.next++, p);
    }
    return read;
  }
  /** (asked once a read: a size is a look at the file) */
  private big(k: number): boolean {
    if (!this.bigs.has(k)) this.bigs.set(k, this.size(k) > BIG);
    return this.bigs.get(k)!;
  }
}
