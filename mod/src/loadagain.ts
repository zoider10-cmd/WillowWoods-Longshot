// A save was read, and Longshot says title once more before Link moves (bug 921, seen in the game 2026-12-25 on two PCs, 6
// long menus of 6; no short one of 6). Longshot says title once Link has not updated for 90 s and no pause has held the game
// for 2 s (game-core state.rs mode_of, held_by). The pause menu's pause ends two frames after its Load begins, and Link moves
// some 2.3 s later: so with the menu open for 88 s or more there is a title in between, a second one, after the save was
// read. It empties the mods' save data and forgets the slot, and what it owes that slot (items.ts grants) stays behind.
//
// Two things are done, both only between a save's read and Link's first move after it:
//   1. The second title is kept from coming (`touch`). While the map stands there and Link does not move yet, and he has not
//      for a minute, the game's pause is asked for and given back at once, in one and the same call of ours, and once more
//      while it is held: Longshot counts its 2 s from the last pause it SAW, and it looks as a pause is asked for (its
//      camera.rs game_pause reads the mode first; state() does not do, seen in the fake game, which runs Longshot's own
//      code). No frame of the game runs under it.
//   2. Where it comes all the same, the save's records are held in memory from that frame on, and nothing is given, marked or
//      taken (saveseed.ts recordsAway). In the first frame Link is there they are put back, unless the game's count of
//      seconds played is one a new game could have: the game's next autosave writes what is in the store, and with the notes
//      empty the save on disk had them short for good (seen on another PC, 2026-12-25: the pedestal then paid twice). They are taken
//      out again if the count does not come to fit the save read. Once it has fitted for CONFIRM seconds the modules read
//      them, as of a load of that slot, which it was, and hear what happened meanwhile. Play goes on through all of it.
//
// It comes all the same where the game stood still in the load (bug 927), in an event (no pause is given there), and at an
// ordinary Continue from the title during whose load Link's 90 s run out (bug 984: seen with Continue some 80 s after he last
// moved, clean at 34, 70 and 104). The touch does nothing there: once the title's own screen was seen since Link last moved,
// Longshot's reading is deaf to every pause (held_by). With 90 s gone before the save is read it says title all the way to
// his first move, which loses nothing. No call of a mod's changes this reading: only Longshot can cure it.
//
// NOTHING HERE MAY HOLD PLAY, or need the player to do a thing. Until 2026-12-25 play was held after 2. until a save was
// loaded, for the slot's sake; one press of Start did not open the menu under it, and the player was stuck (KP23, bug 984).
// What stays wrong, since no call of a mod's gives Longshot the slot back (its items.rs, storage.rs publish):
//   - gifts it still owed that slot wait until the game next saves: they come then if it saves there. If it saves into another
//     slot they stay behind, and that play has not got them, though our notes say they were asked for;
//   - that save makes Longshot forget which once-only keys the slot had: one asked again by its key is given again. Our notes
//     are whole, so nothing of ours that is noted as paid is asked again.
//
// What says that it is no real title (a load that failed, then a new game): it is over within MOST seconds of the read, and
// the count in play is not far behind the save's notes, and more than a new game could have by then. The game's title flag
// says nothing here: it is up in play too (seen on another PC, 2026-12-25). A save without our notes, without the time played in them,
// or with less of it than a new game could have, is left to Longshot as before.

import { pause } from "longshot/game";
import { OLDER, PLAY_KEY } from "./notesage.ts";
import { heldSave, putSave, savedAway, SAVE_SEED_KEY } from "./saveseed.ts";
import { saveRecords } from "./seedplay.ts";

type Rows = [string, unknown][];
/** Milliseconds Link has not moved before the pause is touched (Longshot's 90 s, with room), and between two touches (of
 *  its 2 s: a slow frame may lie between). */
const STILL = 60000, TOUCH = 500;
/** Seconds of frames from the read in which a second title may end, and those a new game's count may be ahead of the clock. */
const MOST = 30, AHEAD = 5;
/** Seconds in which the count must fit, and may not fit before it is taken for another game's (after a load from the pause
 *  menu it is the game before's for a moment). */
const CONFIRM = 2, DOUBT = 5;
/** The most seconds one frame counts for. */
const FRAME_MOST = 0.25;

/** standstill.ts drives it: `frame` at each frame, `loaded` at each save.loaded before anything else hears of it. */
export class LoadAgain {
  /** a save was read and Link has not moved since; the seconds of frames since then */
  private read = false;
  private slot: number | null = null;
  private ran = 0;
  private moved: number;
  private touched = -Infinity;
  private said = false;
  /** the records of the save read, while it is not sure that it is played; the seconds in play that say so, and that do not */
  private held: Rows | null = null;
  /** what the save had under their keys before they were put back in it (null: not put back yet) */
  private before: Map<string, unknown> | null = null;
  private fits = 0;
  private doubts = 0;
  constructor(private readonly seconds: () => number | null, private readonly join: (was: Rows) => Rows, now: number,
    private readonly tell: (text: string) => void) { this.moved = now; }

  private say(text: string): void { this.tell(`load: ${text}`); }

  private touch(now: number): void {
    this.touched = now;
    try {
      const p = pause();
      try { pause().release(); } finally { p.release(); }
      if (!this.said) this.say(`Link has not moved for ${Math.round((now - this.moved) / 1000)} s: Longshot is kept from saying title before he does`);
    } catch (e) {
      if (!this.said) this.say(`the game's pause is not to be had: ${e instanceof Error ? e.message : String(e)}`);
    }
    this.said = true;
  }

  frame(st: { mode: string; loading: boolean; map: string | null }, now: number, gap: number): void {
    const step = Math.min(gap, FRAME_MOST), there = (st.mode === "play" || st.mode === "movie") && !st.loading;
    if (this.held) { this.judge(st.mode === "title", there, step); return; }
    if (st.mode === "play") { this.moved = now; this.read = false; return; }
    if (!this.read) return;
    this.ran += step;
    if (st.mode === "paused" && !st.loading && st.map && now - this.moved >= STILL && now - this.touched >= TOUCH) this.touch(now);
  }

  private judge(title: boolean, there: boolean, step: number): void {
    if (!there) {
      this.ran += step;
      if (title && this.ran > MOST) this.drop(`a title of over ${MOST} s: the real one`, "other");
      return;
    }
    const played = this.seconds(), notes = this.notes(this.held!)!;
    const young = played !== null && played <= this.ran + this.fits + this.doubts + AHEAD;
    if (!young && !this.before) {
      this.before = new Map(heldSave());
      for (const [key, v] of this.join(this.held!)) putSave(key, v);
    }
    if (played !== null && played >= notes - OLDER && !young) this.fits += step;
    else if ((this.doubts += step) > DOUBT) { this.drop(`${played} s played, ${notes} in the save's notes: another game`, "gone"); return; }
    if (this.fits < CONFIRM) return;
    const rows = this.join(this.held!);   // (with what the modules wrote since)
    for (const [key, v] of rows) putSave(key, v);
    this.held = this.before = null;
    this.read = false;
    this.say(`${rows.length} records of the save put back, play goes on; Longshot knows its slot (${this.slot}) again once the game saves`);
    savedAway();
    saveRecords("back", this.slot);
  }

  private notes(rows: Rows): number | null {
    const v = new Map(rows).get(PLAY_KEY);
    return typeof v === "number" ? v : null;
  }
  private drop(why: string, are: "gone" | "other"): void {
    this.say(`${this.held!.length} records ${this.before ? "taken out again" : "not put back"}: ${why}`);
    if (this.before) for (const [key] of this.held!) putSave(key, this.before.get(key) ?? null);
    this.held = this.before = null;
    this.read = false;
    saveRecords(are);
  }

  /** Whether the save's records are this one's to keep: then nobody else may take them for lost. */
  loaded(slot: number | null, mode: string, from: string): boolean {
    if (slot !== null) {
      this.held = this.before = null; this.read = true; this.slot = slot; this.ran = 0; this.said = false; this.touched = -Infinity;
      return false;
    }
    if (this.held) {   // (Longshot empties its own once more as the title goes, before that frame; and a third title)
      if (mode === "title") this.before = null;
      return true;
    }
    const read = this.read;
    this.read = false;
    if (!read || mode !== "title" || from === "title") return false;
    const rows = heldSave(), notes = this.notes(rows);
    const no = !rows.some(([key]) => key === SAVE_SEED_KEY) ? "it has no notes of ours"
      : notes === null ? "its notes have no time played" : notes <= MOST + AHEAD ? `${notes} s played: a new game could have as many`
      : this.ran > MOST ? `${Math.round(this.ran)} s after it was read` : null;
    if (no) { this.say(`title out of ${from} after a save was read: not held: ${no}`); return false; }
    this.held = rows;
    this.fits = this.doubts = 0;
    this.say(`title out of ${from} after a save was read and before Link moved: its ${rows.length} records held, ${notes} s played`);
    saveRecords("away");
    return true;
  }
}
