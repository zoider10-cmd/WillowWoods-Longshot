// A save that is older than the mod's notes of it is told (bug 691). Longshot keeps a mod's notes of a save beside the
// game's saves and loads them by the slot's number alone: a save file put back from a backup (or copied over a slot) comes
// with the notes of later play, in which checks it has not done stand as done and paid, and taken again they give nothing.
//
// So the notes keep the time played, the game's own count (PlayReport_PlaySecond, a second at a time, saved with the
// game), and at a load it is compared with the count the slot's file holds (saves.slots()). A save more than OLDER seconds
// behind its notes is older than they are, and the player is told once. Nothing is held and nothing is put right: which
// checks were done after the backup the notes do not say.
//
// It must never be said of a save that is right, so:
// - Longshot copies the notes when a save is asked for or as its file closes, after the game counted, so the notes are
//   seconds ahead at most, or behind. Behind (a menu save with an older copy, bug 684; played with the mod off) is no case.
// - both must say it: the slot's file, and then the game's own count in play. A list read while the file is being
//   written, or a number that is not this slot's, is not believed alone.
// - a load from the pause menu shows the flags of the game before for a while (paidchecks.ts): a count further on than
//   the save's own and the time since its load can be is not written, and the judging waits for the save's own.
// - a count that went back with no load told (the game set Link back itself) is written at once, whatever the mode.
// - a slot whose time cannot be read (Master Quest, an unreadable file, no count) and notes without a time: nothing said.
//
// NotesAge is pure; startNotesAge gives it the game. The record is the file's, not the seed's: a plain number, written
// only where the seed may write (seedplay.ts: never into another seed's save).

import { flags, state } from "longshot/game";
import log from "longshot/log";
import { save, saves } from "longshot/storage";
import time from "longshot/time";
import { notify } from "longshot/ui";
import { putSave, SAVE_SEED_KEY, seedInForce } from "./saveseed.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
import { SAVE_OLDER } from "./wordswaiting.ts";

/** The notes' key: the seconds played when they were last written. */
export const PLAY_KEY = "playSecond";
export const PLAY_FLAG = "PlayReport_PlaySecond";
/** How many seconds a save must be behind its notes to be told. */
export const OLDER = 60;
/** The seconds a count may be ahead of the save's own and the clock's since the load, to be taken for this save's. */
const AHEAD = 5;
/** The play after a load in which the game's own count must agree with the slot's (Longshot's flags of a load from the
 *  pause menu come within some seconds). */
export const GIVE_UP_MS = 30000;

/** The number `saves.slots()` gives the save of `save.slot()`, which is its folder's (slot_NN): 0 to 5 the same, then the
 *  Save slots mod's even folders from 12 (Longshot save_start.rs normal_slot). null: Master Quest's, not listed. */
export function slotListed(folder: number): number | null {
  if (folder >= 0 && folder <= 5) return folder;
  return folder >= 12 && folder <= 99 && folder % 2 === 0 ? 6 + (folder - 12) / 2 : null;
}

export interface NotesAgeIo {
  state(): { mode: string; loading: boolean };
  /** the folder's number of the slot played, null for none yet */
  slot(): number | null;
  /** the seconds the slot's file holds, null when not known */
  slotTime(folder: number): number | null;
  /** the game's own count now, null when it has none */
  live(): number | null;
  /** the notes' record, null for none */
  notes(): number | null;
  keep(seconds: number): void;
  warn(): void;
  /** whether the save names its seed as one made under it, so that its notes have a time played (left out: not known) */
  marked?(): boolean;
  /** milliseconds */
  now(): number;
  log(text: string): void;
}

export class NotesAge {
  /** the save's count as it was loaded (0: a new game's before its opening, in which it runs), and when; null: not known, nothing newer is written */
  private base: number | null = null;
  private since = 0;
  /** the notes' time of a save whose file is older, until the game's own count says so too */
  private older: number | null = null;
  private judged: number | null = null;
  constructor(private readonly io: NotesAgeIo) {}

  /** save.loaded: the slot's folder, null for the title and a new game. */
  loaded(folder: number | null): void {
    this.older = this.judged = null;
    this.since = this.io.now();
    // (no slot and notes: a play whose records standstill.ts put back, its count known to be this save's)
    this.base = folder !== null ? this.io.slotTime(folder) : this.io.notes() === null ? 0 : this.io.live();
    const notes = folder === null ? null : this.io.notes();
    if (this.base === null && notes !== null) this.io.log(`save notes: the time played of slot ${folder}'s file is not known`);
    if (folder !== null && notes === null && this.io.marked?.()) {
      this.io.log(`save notes: slot ${folder} has notes with no time played${this.base === null ? "" : `, its file ${this.base} s`}: lost in a load (bug 921) and saved so, or from before 2026-12-24`);
    }
    if (this.base === null || notes === null || notes - this.base <= OLDER) return;
    this.older = notes;
    this.io.log(`save notes: slot ${folder}'s file was played ${this.base} s, its notes are of ${notes} s`);
  }

  step(): void {
    const st = this.io.state(), now = this.io.now();
    if (st.mode === "title") {
      // (the title itself: a new game's count starts here. Read under a long pause it is none: its save has a slot or notes)
      if (this.io.slot() === null) { this.base = this.io.notes() ?? 0; this.since = now; }
      return;
    }
    const live = this.io.live();
    if (live === null) return;
    const playing = st.mode === "play" && !st.loading;
    const ahead = AHEAD + (now - this.since) / 1000;   // (how far on a count can be by now from what it was at the load)
    if (this.older !== null) {
      if (!playing) return;
      this.judged ??= now;
      if (live >= this.base! - AHEAD && live <= this.base! + ahead) this.io.warn();
      else if (now - this.judged < GIVE_UP_MS) return;
      else this.io.log(`save notes: the game counts ${live} s: not told`);
      this.older = null;
    }
    const kept = this.io.notes();
    if (kept === live) return;
    // (the notes' own count does as well as the file's: all there is for a slot not listed, and after a standstill in
    //  which Longshot forgot the slot, bug 688)
    const known = Math.max(this.base ?? -Infinity, kept ?? -Infinity);
    if ((kept !== null && live < kept) || (playing && live <= known + ahead)) this.io.keep(live);
  }
}

/** The watch on the game's own save, clock and notices. `list`: the slots that hold a save (a test's own: the fake game
 *  has none). */
export function gameNotesAge(list: () => readonly { readonly slot: number; readonly playTime?: number | null }[] = () => saves.slots()): NotesAge {
  const whole = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  let failed = false;
  const quiet = <T>(ask: () => T): T | null => {
    try { return ask(); } catch (e) {
      if (!failed) log.info(`save notes: not known (${e instanceof Error ? e.message : String(e)})`);
      failed = true;
      return null;
    }
  };
  return new NotesAge({
    state,
    slot: () => save.slot(),
    slotTime: (folder) => quiet(() => {
      const slot = slotListed(folder);
      return slot === null ? null : whole(list().find((s) => s.slot === slot)?.playTime);
    }),
    live: () => quiet(() => (flags.has(PLAY_FLAG) ? whole(flags.get(PLAY_FLAG)) : null)),
    notes: () => quiet(() => whole(save.get(PLAY_KEY))),
    keep: (seconds) => { quiet(() => putSave(PLAY_KEY, seconds)); },
    warn: () => {
      log.warn(`told the player: ${SAVE_OLDER}`);
      try { notify(SAVE_OLDER, { key: "way2-older", seconds: 14 }); } catch { /* (the log has it) */ }
    },
    marked: () => quiet(() => { const mark = save.get(SAVE_SEED_KEY) as { adopted?: unknown } | null; return mark !== null && mark !== undefined && mark.adopted !== true; }) === true,
    now: () => time.now(),
    log: (text) => log.info(text),
  });
}

/** Whether the save just loaded was played on after its notes were written, by the time its slot's file holds: they may lack
 *  what was done last (bug 684; the System page's save has notes of up to 10 s before). A time not known says no. Asked in
 *  save.loaded, before the count is kept on. */
export function notesBehind(list: () => readonly { readonly slot: number; readonly playTime?: number | null }[] = () => saves.slots()): boolean {
  try {
    const folder = save.slot(), slot = folder === null ? null : slotListed(folder);
    if (slot === null) return false;
    const file = list().find((s) => s.slot === slot)?.playTime, notes: unknown = save.get(PLAY_KEY);
    return typeof file === "number" && typeof notes === "number" && file > notes;
  } catch { return false; }
}

/** The seconds of play the file of the slot played holds, and the game's own count now; null where not known. The file is read
 *  again at each call: not every frame. */
export function playTimes(list: () => readonly { readonly slot: number; readonly playTime?: number | null }[] = () => saves.slots()): { file: number | null; live: number | null } {
  const ask = (get: () => unknown): number | null => { try { const v = get(); return typeof v === "number" ? v : null; } catch { return null; } };
  return {
    file: ask(() => {
      const folder = save.slot(), slot = folder === null ? null : slotListed(folder);
      return slot === null ? null : list().find((s) => s.slot === slot)?.playTime;
    }),
    live: ask(() => (flags.has(PLAY_FLAG) ? flags.get(PLAY_FLAG) : null)),
  };
}

let started = false;
/** Starts it for a seed in force (main.ts, once). */
export function startNotesAge(): void {
  if (started || seedInForce() === null) return;
  started = true;
  const me = gameNotesAge();
  seedLoaded.on((e) => me.loaded(e.slot));
  seedUpdate.on(() => me.step());
}
