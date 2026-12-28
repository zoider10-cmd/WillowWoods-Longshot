// Checks the save has as done and whose item was never paid (bug 663). A check whose actor gives its own item is put right a
// moment after its take; until then a note waits in the save (swaps.ts swapsWaiting, pickswap.ts waitingPickups). But
// Longshot copies the mods' save data at the start of the frame that handles a save's request, before it tells `checked`
// and `granted` (docs/modding/storage.md, "Save timing"): a save the game asks for at the take itself has the check done
// and no note of it. Loaded, nothing tells of that check again, and its item was lost.
//
// So the save also keeps the checks that were paid. After a load, one the game's own flag says is done, that is neither
// paid nor waiting, was lost, and is handed to its module to be paid. What keeps it to once is the grant's key, which
// Longshot knows per save slot for ever: when only the note of the payment is missing, the grant answers "known".
//
// A save with no such record is one from before it, or a new game: what is done in it then is written down as paid and
// nothing is given (whether it was cannot be told).
//
// `update` runs before `checked` in a frame, so a take of this very moment reads done with nobody told yet: what is done is
// read after a load, judged a moment later, and a check told since the load is no lost one.
//
// A save loaded from the pause menu has its marks written in play, after its map's load (Longshot's items.md, "Checks"):
// for a while they are the game before's, and would be paid into this save, or written down as paid in it. So nothing is
// read before SETTLE of play; what is done then must still be done at the verdict; and `reset` (items.checksReset: a
// lasting mark went out, which is such a load) starts the look again.
//
// In play too (`unheard`): Longshot makes no call of a mod's whose 50 ms of the frame are spent, and tells `granted` or
// `checked` no second time, so a take could go unheard until the next load. A few checks are read now and then; one done,
// neither paid nor waiting, and so for UNHEARD_AFTER, is handed on as after a load. The game marks a check at its take or
// a second or two after it, never before (the logs of 2026-12-22 and 23), so its event has had its time by then.
// Pure: the caller gives it the game.

export interface PaidDeps {
  /** the checks followed: those with a flag of the game's own */
  readonly ids: readonly string[];
  /** the game's flag of a check */
  readonly done: (id: string) => boolean;
  /** the same of many in one call (flags.placements): one by one, Longshot walks the game's whole list for each */
  readonly many?: (ids: string[]) => readonly (boolean | null)[];
  /** taken and noted, not paid yet */
  readonly pending: (id: string) => boolean;
  /** the save's record (anything but a list: none) */
  readonly load: () => unknown;
  readonly keep: (paid: string[]) => void;
  /** whether a take in play that nobody told of may be paid (none given: none is looked for): not where the game may have
   *  given the item under its own name, nor in a save that is not the seed's */
  readonly unheard?: (id: string) => boolean;
  /** whether a check done in a slot's save with no record is handed on as lost, and not written down as paid (none given:
   *  written down): for one asked for by a key that gives nothing twice */
  readonly doubt?: (id: string) => boolean;
  /** a check done in the save and never paid; `inPlay`: found so by the look in play (`unheard`), not at the load */
  readonly lost: (id: string, inPlay?: boolean) => void;
  /** whether the save just loaded was played on after its record was written (notesage.ts notesBehind) */
  readonly behind?: () => boolean;
  readonly log: (text: string) => void;
}

/** Checks read a frame, in one call; the ticks of play (playclock.ts) after a load before the first is read, those between
 *  the reading and the verdict, and those in which a check told may be a load's telling. (A frame is one tick at most: at
 *  30 frames a second these last twice as long by the clock, 10 s of LOAD_TELLS 20.) */
const PER_FRAME = 64;
export const SETTLE = 180;
export const LOAD_TELLS = 600;
export const JUDGE_AFTER = 45;
/** In play: the ticks between two looks, the checks read at each, and the ticks a check is seen done and unpaid first. */
const LOOK_EVERY = 30;
const PER_LOOK = 4;
export const UNHEARD_AFTER = 300;

export class PaidChecks {
  private paid: Set<string> | null = null;
  private readonly told = new Set<string>();
  private done: string[] = [];
  private next = 0;
  private waited = 0;
  /** ticks of play since the load, and since the marks were last known to move */
  private age = 0;
  private settled = 0;
  /** paid before the save's first list is made */
  private readonly early = new Set<string>();
  /** the record is a save slot's just loaded, not a new game's or the mod's start */
  private slot = false;
  /** that record is older than the save */
  private behind = false;
  private over = false;
  private clock = 0;
  private lookAt = 0;
  private cursor = 0;
  /** done and unpaid, since when; and those handed on, once a load */
  private readonly seen = new Map<string, number>();
  private readonly handed = new Set<string>();
  private readonly ids: ReadonlySet<string>;
  constructor(private readonly d: PaidDeps) { this.ids = new Set(d.ids); this.loaded(); }

  /** Another save's data is current (or the mod starts): its own record, and its checks looked at afresh. */
  loaded(slot = false): void {
    this.slot = slot;
    this.behind = false;
    if (slot) try { this.behind = this.d.behind?.() === true; } catch { /* (not known: as new as the save) */ }
    let raw: unknown = null;
    try { raw = this.d.load(); } catch { raw = null; }
    this.paid = Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === "string")) : null;
    this.told.clear();
    this.done = [];
    this.clock = this.lookAt = this.cursor = this.age = 0;
    this.again();
    this.early.clear();
    this.seen.clear();
    this.handed.clear();
    this.over = !this.d.ids.length;
  }

  private again(): void { this.done = []; this.next = this.waited = this.settled = 0; }
  /** The marks were read anew by Longshot (items.checksReset): what was read before is not this save's for sure. */
  reset(): void { this.seen.clear(); if (!this.over) this.again(); }
  /** A frame under a load screen: the save's marks come after it. */
  loading(): void { if (!this.over && (this.settled || this.next)) this.again(); }

  /** Whether any check is followed. */
  get follows(): boolean { return this.ids.size > 0; }
  /** Whether this load's look is over: every lost check handed on. */
  get judged(): boolean { return this.over; }

  /** Whether a slot's save was loaded so lately that a check told now may be the load's telling. */
  get justLoaded(): boolean { return this.slot && this.age < SETTLE; }

  /** The game told of a check: it is a take of this session. */
  checked(id: string): void { if (this.ids.has(id)) this.told.add(id); }

  /** Whether the save's record has the check as paid. */
  isPaid(id: string): boolean { return this.paid?.has(id) === true || this.early.has(id); }
  /** Whether a check told now is a load's telling of one paid already (a later save loaded from the pause menu has every
   *  place told that the game before had not done), and no take. */
  retold(id: string): boolean { return this.isPaid(id) && this.age < LOAD_TELLS; }

  /** The same for checks the game pays itself (progressive.ts: a net under them). "sure": in the save's list. "doubt": a
   *  slot's save with no list yet, from before it was kept, cannot say; so one told in its first SETTLE of play (once a
   *  load, however many maps load after it), when a load's marks come in, is taken for the load's, and none later. So too
   *  one that is not in a list older than its save (`behind`). */
  toldByLoad(id: string): "sure" | "doubt" | null {
    if (this.paid) return this.retold(id) ? "sure" : this.behind && !this.isPaid(id) && this.age < SETTLE ? "doubt" : null;
    return this.slot && this.age < (this.early.has(id) ? LOAD_TELLS : SETTLE) ? "doubt" : null;
  }

  /** A check's item was asked for, or it has none to give. */
  mark(id: string): void {
    if (!this.ids.has(id)) return;
    this.told.add(id);
    // (no record yet: the first list, a few seconds on, has it. Made now, it could be of the game before's marks)
    if (!this.paid) { this.early.add(id); return; }
    if (this.paid.has(id)) return;
    this.paid.add(id);
    this.d.keep([...this.paid]);
  }

  private doneOf(ids: string[]): string[] {
    if (!ids.length) return [];
    try {
      if (this.d.many) { const marks = this.d.many(ids); return ids.filter((_, i) => marks[i] === true); }
      return ids.filter((id) => this.d.done(id));
    } catch { return []; }
  }

  /** Each frame in play, no map loading; `t` its ticks. */
  step(t: number): void {
    this.age += t;
    if (this.over) { this.watch(t); return; }
    if ((this.settled += t) < SETTLE) return;
    const { ids } = this.d;
    if (this.next < ids.length) {
      this.done.push(...this.doneOf(ids.slice(this.next, this.next + PER_FRAME)));
      this.next += PER_FRAME;
      return;
    }
    if ((this.waited += t) < JUDGE_AFTER) return;
    // (read again, as many a call: done both times)
    const still: string[] = [];
    for (let i = 0; i < this.done.length; i += PER_FRAME) still.push(...this.doneOf(this.done.slice(i, i + PER_FRAME)));
    this.over = true;
    if (!this.paid) {
      // (one told since the load too: a take is waiting until it is paid, and a load tells what was done long ago)
      const lost = this.slot && this.d.doubt ? still.filter((id) => this.d.doubt!(id) && !this.d.pending(id) && !this.early.has(id)) : [];
      this.paid = new Set([...still.filter((id) => !this.d.pending(id) && !lost.includes(id)), ...this.early]);
      this.early.clear();
      this.d.keep([...this.paid]);
      for (const id of lost) {
        this.d.log(`${id}: done in this save, and whether its item was asked for is not known: asked for now`);
        this.d.lost(id);
      }
      return;
    }
    for (const id of still) if (!this.paid.has(id) && !this.told.has(id) && !this.d.pending(id)) {
      this.d.log(`${id}: done in this save and its item never asked for: paid now`);
      this.d.lost(id);
    }
  }

  /** The look in play. */
  private watch(t: number): void {
    const { ids, unheard } = this.d;
    if (!unheard || !ids.length) return;
    this.clock += t;
    if (this.clock < this.lookAt) return;
    this.lookAt = this.clock + LOOK_EVERY;
    const open = (id: string): boolean => !this.paid?.has(id) && !this.handed.has(id) && !this.d.pending(id) && unheard(id);
    const due = [...this.seen].filter(([, since]) => this.clock - since >= UNHEARD_AFTER).map(([id]) => id).slice(0, PER_FRAME);
    for (const id of due) this.seen.delete(id);
    for (const id of this.doneOf(due.filter(open))) {
      if (!open(id)) continue;
      this.handed.add(id);
      this.d.log(`${id}: done, and its take never told to the mod: paid now`);
      this.d.lost(id, true);
    }
    const ask: string[] = [];
    for (let k = 0; ask.length < PER_LOOK && k < ids.length; k++) {
      const id = ids[this.cursor]!;
      this.cursor = (this.cursor + 1) % ids.length;
      if (this.seen.has(id) || !open(id)) continue;
      ask.push(id);
    }
    for (const id of this.doneOf(ask)) this.seen.set(id, this.clock);
  }
}
