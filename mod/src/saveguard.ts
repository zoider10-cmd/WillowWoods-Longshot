// A save of another seed is said, and not played (the owner, 2026-12-23: "keep old saves blocked"). Each save names the
// seed it belongs to (saveseed.ts): when the one loaded names another than the seed in force (the player changed a seed
// setting in the launcher, which makes a new seed at the next start, and pressed Continue; or plays two seeds in turn;
// or pasted a friend's Seed ID mid-run), its chests and flags are another seed's, and playing or saving it harms both.
// So one line says it, with the save's Seed ID to paste in the launcher, and play is held with the game's pause (as
// main.ts holds play with no seed in force). The line stays on a card at the top of the picture while the save is
// played or held (savecard.tsx), not over the game's own menu nor on the way out of the save. Where the card cannot be
// shown it is said as a notice every 15 s when it fits one: never both, they lie over each other.
//
// The way out is the game's own menu, which the card names (SAVE_SEED_LEAVE). It does not open under a mod's pause, so
// Start (+) lets the hold go for a moment and the next press opens it: that, and everything about it, is the mod's one
// hold of play's (playhold.ts, which main.ts's own holds share: one pause, let go for all of them alike).
// This watch only says that it wants the hold, and goes on wanting it through the let-go and the game's menu.
// Nothing of this seed is given or kept in such a save meanwhile (seedplay.ts mayWrite, asked by every writer).
// The hold ends at the next load, new game or title: none of those is held. It does not end because the game reads
// "title" (Longshot does after 90 s without a player update, a mod's pause included: trackerpause.ts).
// A save that names no seed, or whose mark is in doubt, cannot be told apart: it is taken as this seed's
// (saveseed.ts) and said once, not held.
// A save whose notes Longshot refuses to hand over (NewerDataError: a newer version of the mod wrote them, or their file
// cannot be read) is held in the same way, with words of its own (bug 693): nothing could be given in it or written down.
// The hold ends by itself as soon as the notes can be read. But Longshot asks the disk again only once another save was
// loaded, or at its next start (its storage.rs load_base keeps the refusal by the slot's number, a second load of the
// same save included), and has no call to make it: so a passing read fault lasts till then, whatever is done here.

import { state, update } from "longshot/game";
import log from "longshot/log";
import { save } from "longshot/storage";
import time from "longshot/time";
import { notify } from "longshot/ui";
import { playHold, startPlayHold } from "./holdgame.ts";
import { saveCard } from "./savecard.tsx";
import { notesRefused, numberOf, otherMarkOfSave, otherSeedOfSave, seedInForce, takeUnknown, type Mark } from "./saveseed.ts";
import { NOTES_REFUSED } from "./wordswaiting.ts";

/**
 * The wording, approved by the owner on 2026-12-23 (`other`: 21:58), used exactly. {new}: the seed number in force.
 *   other:   the save names another seed, by its number or by what it was made of. It was copied into this seed's folder
 *            by hand: the Seed ID it names would open that seed's own folder, where the copy is not, so it is not told
 *   unknown: the save names no seed, or its mark is in doubt (said once, play goes on)
 */
export const SAVE_SEED_WORDS = {
  other: "This save is from another seed. Start a New Game or load another save.",
  unknown: "This save does not say which seed it was made with. The game is on seed {new}: if the save is from another seed, start a New Game.",
} as const;
/** The card's second line, approved by the owner on 2026-12-25 at 07:51: after the line above, on the card only. The first
 *  press lets the hold go, the second opens the menu (playhold.ts MENU_MS). */
export const SAVE_SEED_LEAVE = "Press Start twice to open the pause menu and leave this save.";
/** The most a notice shows (characters). A longer line is on the card alone (savecard.tsx), whole. */
export const NOTICE_MOST = 200;

/** Whether play is held on a save that names another seed (false: the line only, and nothing given). */
export const HOLD_OTHER_SEED: boolean = true;
/** Milliseconds between two sayings while a save of another seed is in play or held (a notice is gone long before). */
export const SAY_EVERY = 15000;
/** The save's notes count as refused when every asking failed so for this long, by the clock and in frames (one failed
 *  frame, or a slow one, is no refusal). */
export const REFUSED_MS = 1000, REFUSED_FRAMES = 30;

/** The line for a save: `mark` what it names (null: no seed, or in doubt), `inForce` the seed's identity in force.
 *  No line tells the player to paste a Seed ID: another version of the mod refuses it (bug 695). (A line that names the
 *  version: wordswaiting.ts.) */
export function saveSeedWords(mark: Mark | null, inForce: string): string {
  return mark === null ? SAVE_SEED_WORDS.unknown.replace("{new}", numberOf(inForce)) : SAVE_SEED_WORDS.other;
}

/** Whether the save played names another seed than the one in force: nothing of this seed is given to it or kept in it. */
export function saveOfAnotherSeed(): boolean {
  try { return otherSeedOfSave() !== null; } catch { return false; }
}

export interface SaveGuardIo {
  state(): { mode: string; loading: boolean };
  /** the seed in force's identity */
  identity(): string;
  /** the save's mark when it names another seed, else null; throws what Longshot throws when it hands no notes over */
  other(): Mark | null;
  /** a save was taken as this seed's without saying so, since the last ask */
  unknown(): boolean;
  /** holds the game; throws when it cannot now (a map loading, a movie, no such feature) */
  pause(): { release(): void };
  /** the game's own pause is up (its pause menu and the screens inside it): playhold.ts menuUp */
  gameMenu(): boolean;
  /** Link is in the game's menu, on the title, in a load or on the way there: playhold.ts away (left out: no) */
  away?(): boolean;
  /** `first`: the first saying for this load (logged as told); `carded`: the card shows it already */
  say(words: string, first: boolean, carded: boolean): void;
  /** the lines kept on screen while the save is another seed's (null: taken away); whether they are shown (true: they are) */
  card(lines: readonly string[] | null): boolean | void;
  now(): number;
  log(text: string): void;
}

export class SaveGuard {
  private held: { release(): void } | null = null;
  private said: number | null = null;
  private unknown = false;
  private failed = false;
  /** the askings that Longshot refused in a row, and when the first was */
  private refusals = 0;
  private refusedAt = 0;
  constructor(private readonly io: SaveGuardIo, private readonly hold = HOLD_OTHER_SEED) {}
  get holding(): boolean { return this.held !== null; }

  private carded = false;
  /** Whether the card shows the line. */
  private card(words: string | null): boolean {
    if (words === null && !this.carded) return false;
    this.carded = words !== null;
    try { return this.io.card(words === null ? null : [words, SAVE_SEED_LEAVE]) === true; } catch { return false; /* (the notice and the log have it) */ }
  }

  private release(why: string): void {
    if (!this.held) return;
    try { this.held.release(); } catch { /* (gone with the game's pause) */ }
    this.held = null;
    this.io.log(`save seed: the hold is let go (${why})`);
  }

  /** save.loaded: another save, a new game or the title. Everything of the last one is over, a failed pause included. */
  loaded(): void {
    this.release("another save, a new game or the title");
    this.card(null);
    this.said = null; this.unknown = false; this.failed = false; this.refusals = 0;
  }

  /** Whether the save's notes are refused for good, asked at each failure to read them. */
  private refused(e: unknown): boolean {
    if (!notesRefused(e)) { this.refusals = 0; return false; }
    const now = this.io.now();
    if (this.refusals++ === 0) this.refusedAt = now;
    return this.refusals >= REFUSED_FRAMES && now - this.refusedAt >= REFUSED_MS;
  }

  step(): void {
    let st, other: Mark | null = null, refused = false;
    try { st = this.io.state(); } catch { return; }
    try { other = this.io.other(); this.refusals = 0; } catch (e) {
      if (!this.refused(e)) return;
      refused = true;
    }
    try { if (this.io.unknown()) this.unknown = true; } catch { /* (none) */ }
    const playing = st.mode === "play" && !st.loading;
    const identity = this.io.identity();
    if (other === null && !refused) {
      this.release("the save is this seed's");
      this.card(null);
      if (this.unknown && playing) { this.unknown = false; this.io.say(saveSeedWords(null, identity), true, false); }
      return;
    }
    const words = other === null ? NOTES_REFUSED : saveSeedWords(other, identity);
    const whose = other === null ? "its notes are refused" : `the save is seed ${other.seed}'s`;
    const now = this.io.now();
    // (the let-go at Start for the game's menu is the mod's one hold's, playhold.ts: this watch goes on wanting the
    //  hold through it, and the card stays)
    let gameMenu = false;
    try { gameMenu = this.io.gameMenu(); } catch { gameMenu = false; }
    if (st.loading && !this.held) return;
    if (this.hold && !this.held && playing && !gameMenu) {
      // (asked again each frame of play until it holds: a refusal is the moment's, a map loading or a movie)
      try { this.held = this.io.pause(); this.io.log(`save seed: play held: ${whose}, the game is on ${identity}`); }
      catch (e) {
        if (!this.failed) this.io.log(`save seed: play not held yet, ${whose} (${e instanceof Error ? e.message : String(e)}): nothing of this seed is given to it`);
        this.failed = true;
      }
    }
    if (!this.held && !playing) return;   // (the game's own menu, a scene: said in play)
    let away = false;
    try { away = this.io.away?.() === true; } catch { away = false; }
    if (away) { this.card(null); return; }
    const carded = this.card(words);
    if (this.said !== null && (carded || now - this.said < SAY_EVERY)) return;
    this.io.say(words, this.said === null, carded);
    this.said = now;
  }
}

let started = false;
/** Starts the watch for a seed in force (main.ts, once, before its own update listener: a held frame gives nothing). */
export function startSaveGuard(): void {
  if (started || seedInForce() === null) return;
  started = true;
  startPlayHold();   // (its step before this watch's, each frame)
  const me = new SaveGuard({
    state,
    identity: () => seedInForce() ?? "",
    other: otherMarkOfSave,
    unknown: takeUnknown,
    // (the mod's one hold of play, playhold.ts: main.ts's holds are the same pause, let go for the game's menu with this one)
    pause: () => playHold.hold("save"),
    away: () => playHold.away,
    say: (words, first, carded) => {
      if (first) log.warn(`told the player: ${words}`); else log.info("save seed: said again");
      // (a line too long for a notice is on the card, whole: never cut short)
      if (!carded && words.length <= NOTICE_MOST) try { notify(words, { key: "way2-save-seed", seconds: 14 }); } catch { /* (the log has it) */ }
    },
    card: (lines) => saveCard(lines ?? []),
    gameMenu: () => playHold.menuUp,
    now: () => time.now(),
    log: (text) => log.info(text),
  });
  save.loaded.on(() => me.loaded());
  update.on(() => me.step());
}
