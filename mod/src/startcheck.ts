// The check at the start of a session (main.ts check): a stored seed is played only once every part of it was read back,
// some thousand frames of work. A callback that runs past Longshot's 50 ms is cut where it is, uncatchably: what it was
// part of never settles, so its catch and finally never run. The check could stop so, or at a read refused or never
// answered, without a word: the chests held the seed's items and nothing else of the seed was there (bug 641).
//
// Here it runs as named steps, each once: what a step gave is kept, so a check started again goes on at the step that did
// not end. It ends in one of two ways, always: `over`, or `gaveUp`, the hold with its reason.
//
// - A step that throws is asked once more in a later frame (Longshot refuses a read while too many wait, and takes it once
//   those are answered), then the check gives up (a read with no answer was asked three times).
// - A step that was cut is known by its waiting for nothing: every wait of the check is a frame's or a read's with its
//   own time limit (`waits`), so DEAD_FRAMES frames in a row without one mean that nobody will wake it. Frames are
//   counted, never the clock: a slow PC, or one that slept, only has fewer of them. The check goes on at that step,
//   with half the work a frame (`share`); cut there again, it gives up.
// - Longshot stops a mod at its third fault in a minute, and play then goes on without the seed. So the check goes on only
//   when a cut more would be its second in FAULT_WINDOW_MS at most. That is the check's own cuts alone: Longshot also
//   counts a callback that ran over and still ended, and the faults of the mod's other work, and none of those is seen
//   here, so a third fault in a minute can still come. To keep out of its way a check cut MOST_CUTS times gives up.
//
// Pure: no Longshot import.

export const DEAD_FRAMES = 30, FAULT_WINDOW_MS = 61000, MOST_CUTS = 3;

/** Runs a step, or gives what it gave: `name` is the step's own. A check that was left behind waits here for ever. */
export type Once = <T>(name: string, step: () => Promise<T> | T) => Promise<T>;

export interface StartCheckIo {
  now(): number;
  /** someone waits for a frame or for a read's answer */
  waits(): boolean;
  log(text: string): void;
  /** until a later frame: one of the waits that `waits` tells of */
  later(): Promise<void>;
  /** the check ended without its end: the reason for the log */
  gaveUp(why: string): void;
}

const never = (): Promise<never> => new Promise<never>(() => {});
const words = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class StartCheck {
  private run: ((once: Once) => Promise<void>) | null = null;
  private readonly done = new Map<string, unknown>();
  private readonly cutAt = new Set<string>();
  private cuts = 0;
  /** the start or going on this is; an earlier one's steps are no longer heard */
  private going = 0;
  private at = "its beginning";
  private idle = 0;
  private lastCut = -Infinity;
  /** cut, and to go on at this time */
  private again: number | null = null;
  private ending = false;
  constructor(private readonly io: StartCheckIo) {}

  /** The check has begun and not ended yet. */
  get running(): boolean { return this.run !== null; }
  /** The name of the step it is at. */
  get step(): string { return this.at; }
  /** How much of a frame's usual share its work may take now: half in a step that was cut, so that its second try is not
   *  the same work in the same frames. */
  get share(): number { return this.cutAt.has(this.at) ? 0.5 : 1; }

  start(run: (once: Once) => Promise<void>): void {
    this.run = run;
    this.go();
  }
  /** The check's last act (the seed put in force, or held with its reason): never done twice, so a fault in it is the end. */
  end(): void { this.ending = true; }

  private go(): void {
    const me = ++this.going;
    this.idle = 0;
    this.run!((name, step) => this.once(me, name, step)).then(
      () => { if (me === this.going) this.run = null; },
      (e) => { if (me === this.going) this.giveUp(`${this.at}: ${words(e)}`); });
  }
  private async once<T>(me: number, name: string, step: () => Promise<T> | T): Promise<T> {
    if (me !== this.going) return never();
    if (this.done.has(name)) return this.done.get(name) as T;
    this.at = name;
    for (let tries = 1; ; tries++) {
      try {
        const got = await step();
        if (me !== this.going) return never();
        this.done.set(name, got);
        return got;
      } catch (e) {
        if (me !== this.going) return never();
        if (tries > 1 || /: no answer in \d+ ms$/.test(words(e))) throw e;   // (deadline.ts's words: asked three times already)
        this.io.log(`start check: ${name}: ${words(e)}: asked again`);
        await this.io.later();
        if (me !== this.going) return never();
      }
    }
  }
  private giveUp(why: string): void {
    this.going++;
    this.run = null;
    this.again = null;
    this.io.gaveUp(why);
  }

  /** Each frame, before this frame's waits are ended. */
  frame(): void {
    if (!this.run) return;
    const now = this.io.now();
    if (this.again !== null) {
      if (now < this.again) return;
      this.again = null;
      this.go();
      return;
    }
    if (this.io.waits()) { this.idle = 0; return; }
    if (++this.idle < DEAD_FRAMES) return;
    const last = ++this.cuts >= MOST_CUTS;
    if (this.ending || last || this.cutAt.has(this.at)) return this.giveUp(`${this.at} stopped${this.ending ? "" : this.cutAt.has(this.at) ? " twice" : ", the check's third time"} (a fault in the mod's script cut it: the log's "fault in" line says where)`);
    this.cutAt.add(this.at);
    this.going++;   // (what is left of the one cut is not heard again)
    this.again = Math.max(now, this.lastCut + FAULT_WINDOW_MS);
    this.lastCut = now;
    this.io.log(`start check: stopped at ${this.at} (a fault in the mod's script cut it): it goes on there${this.again > now ? ` in ${Math.ceil((this.again - now) / 1000)} s` : ""}`);
  }
}
