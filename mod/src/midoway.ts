// The way to the Deku Tree when Mido has left his post (bug 627, seen in play: a seed's progress shut off for good).
//
// What the game's files say (read on this PC 2026-12-23, names only):
//   - the way is shut by an unseen wall of its own (a FldObj_AirWall_Player_GenerateNavMesh in the forest's child map),
//     there while the saved Bool MIDO_WALL is set. A new game starts with it set.
//   - the flag is cleared by Mido's own talk at his post, once Link wears a sword and a shield (his flow asks the two
//     slots, not the pouch), by the scene after the Deku Tree's boss, and by Open Deku Tree (flags.ts startBools).
//   - Mido's schedule takes him from his post, with no condition on the wall, by its later entries: once the quest
//     CASTLE_QUEST is Complete (Link met Zelda), once the Deku Tree's boss is beaten (STONE_QUEST at DefeatBoss or
//     past it: with the dungeons' doors or bosses shuffled she can fall before Mido is passed), and after his own
//     last talk (MIDO_DONE). His talk away from the post asks nothing and clears nothing. The scene that clears the
//     wall after the boss is asked for by a logic file whose wiring was not read: not counted on here.
// So a player who meets Zelda before he passes Mido (the remake lets him out by the Lost Woods) finds no Mido and the
// wall for good. Here: while the wall's flag is set and Mido is away by one of those entries, the flag is cleared once
// child Link wears a sword and a shield, the two things Mido's talk asks. Cleared is for good, as after Mido's talk:
// wearing both once, anywhere, after Mido has left opens the way, whatever Link wears later. Mido at his post is left
// to do it himself, and a seed with Open Deku Tree never comes here. Only the wall's flag is cleared: Mido's talk also
// moves his quest to Step03 and sets two flags of his own lines, which this leaves (a seed with Open Deku Tree plays
// without them too). The rules (logic/src/needs.ts passMido) ask the same two of the way.
// Bug 703: Mido asks for a shield worn NOW, but a Deku Shield burns, and in a seed whose shelves are all shuffled nothing
// sells another: the way stayed shut for good, also with Mido at his post. The rules count a shield once found for good.
// So once Link had a Deku Shield and holds none he can wear (shieldlost.ts), the sword alone clears the wall, wherever
// Mido stands. One only taken off is still held, and Mido's own talk is left to ask for it.
// A name the game does not know or a write it refuses is said once in the log, never on screen.
// Pure but for `gameIo` and `startMidoWay`.

import { flags, state } from "longshot/game";
import log from "longshot/log";
import time from "longshot/time";

import { seedUpdate } from "./seedplay.ts";
import { shieldLost } from "./shieldlost.ts";

/** The saved Bool the wall before the Deku Tree is there by (and Mido's blocking). */
export const MIDO_WALL = "KokiriForest_Npc_Kokiri_Mido_Child_Blocker";
/** The quest whose end takes Mido from his post, and that end. */
export const CASTLE_QUEST = "Step_Goto_HyruleCastle";
export const CASTLE_DONE = "Complete";
/** The Deku Tree's quest, and its steps from the boss's fall on: Mido is at the Tree's meeting, then away. */
export const STONE_QUEST = "Step_Get_StoneOfForest";
export const STONE_AWAY: readonly string[] = ["DefeatBoss", "GoToWarpPoint", "Complete"];
/** Set by Mido's last talk after the Deku Tree: his schedule's entry after it. */
export const MIDO_DONE = "Get_StoneOfForest_Complete_Mido_TalkEnd";
/** What Link wears, by the game's names; "" for nothing. */
export const WORN_SWORD = "PlayerStatus.EquipWeapon";
export const WORN_SHIELD = "PlayerStatus.EquipShield";
const EVERY = 30;   // (frames between two looks)
/** Seconds of play in which every look finds no shield before it counts as lost: a chest reads opened, and may the flag of
 *  having had one, while the first shield is still held up and not yet in Items; and one the mod gives can come some 12 s
 *  after the asking (seedplay.ts). A look counts for LOOK_MOST at most: a pause or a loading between two is no play. */
const LOST_SECONDS = 20, LOOK_MOST = 1;

/** Whether the seed keeps Mido's wall at all: not with Open Deku Tree, whose new game starts without it. */
export function midoWanted(s: Readonly<Record<string, number | string>>): boolean {
  return !Number(s.rando_open_deku ?? 0);
}

/** One look at the game: null where it cannot say now (a name it does not know, a read that failed). */
export interface MidoSeen {
  readonly age: string | null;
  /** MIDO_WALL: 1 set, 0 cleared */
  readonly wall: number | null;
  /** CASTLE_QUEST's step by name */
  readonly castle: string | null;
  /** STONE_QUEST's step by name */
  readonly stone: string | null;
  /** MIDO_DONE: 1 set */
  readonly done: number | null;
  readonly sword: string | null;
  readonly shield: string | null;
  /** a Deku Shield once had, and none left to wear (shieldlost.ts): there only when so */
  readonly lost?: boolean;
}

/** Whether Mido has left his post for good by his schedule (pure): any of its entries that take him away. One that is
 *  known is enough; none known says no. */
export function midoAway(seen: Pick<MidoSeen, "castle" | "stone" | "done">): boolean {
  return seen.castle === CASTLE_DONE || (seen.stone !== null && STONE_AWAY.includes(seen.stone)) || seen.done === 1;
}

/** Whether to clear the wall's flag now (pure, for the tests): the wall is there and child Link wears a sword; and either
 *  Mido has left his post and Link wears a shield, or he wears none because his only ones are lost. Anything not known
 *  says no. */
export function midoOpens(seen: MidoSeen): boolean {
  if (seen.age !== "child" || seen.wall !== 1 || !seen.sword) return false;
  return seen.shield ? midoAway(seen) : seen.shield === "" && seen.lost === true;
}

/** What of a look in play is not known, by name: a flag the game's list lacks or cannot read (said once in the log). */
export function midoUnknown(seen: MidoSeen): string[] {
  const names: [keyof MidoSeen, string][] = [["wall", MIDO_WALL], ["castle", CASTLE_QUEST], ["stone", STONE_QUEST],
    ["done", MIDO_DONE], ["sword", WORN_SWORD], ["shield", WORN_SHIELD]];
  return names.filter(([k]) => seen[k] === null).map(([, name]) => name);
}

/** What a wall's watch reads of the game and does in it: Longshot's (gameIo), or a test's own. */
export interface WallIo<Seen> {
  state(): { mode: string; loading: boolean; age?: string | null };
  seen(): Seen;
  /** clears the wall's flag; true when the game took it */
  open(): boolean;
  say(text: string): void;
  warn(text: string): void;
}
export type MidoIo = WallIo<MidoSeen> & { /** milliseconds */ now(): number };

/** One wall of the forest kept by a saved flag: when the flag is cleared, and what the log calls it. */
export interface Wall<Seen> {
  readonly name: string;
  readonly flag: string;
  opens(seen: Seen): boolean;
  /** what of a look is not known, by the game's names */
  unknown(seen: Seen): string[];
  /** why it opens, for the log */
  why(seen: Seen): string;
}

/** A look at the game now and then that clears a wall's flag once `wall.opens` says so (Mido's here, the forest's exit
 *  in forestexit.ts). */
export class WallWatch<Seen> {
  private frame = 0;
  private toldUnknown = false;
  private toldRefused = false;
  constructor(private readonly io: WallIo<Seen>, private readonly wall: Wall<Seen>) {}
  /** The frame of its first look, below EVERY: each watch's own, so a seed's looks do not all fall on one frame. */
  firstLook(frame: number): void { this.frame = EVERY - frame; }
  /** Each frame that may write (seedplay.ts seedUpdate). */
  step(): void {
    if (++this.frame % EVERY) return;
    const { name, flag } = this.wall;
    let seen: Seen;
    try {
      const st = this.io.state();
      if (st.mode !== "play" || st.loading) return;
      seen = this.io.seen();
    } catch (e) { this.unknown(`the look failed: ${e instanceof Error ? e.message : String(e)}`); return; }
    const unknown = this.wall.unknown(seen);
    if (unknown.length) this.unknown(`the game does not say ${unknown.join(", ")}`);
    if (!this.wall.opens(seen)) return;
    let took = false, why = "the game refused the write";
    try { took = this.io.open(); } catch (e) { why = e instanceof Error ? e.message : String(e); }
    if (took) this.io.say(`${name}: ${this.wall.why(seen)}: ${flag} cleared`);
    else if (!this.toldRefused) {
      this.toldRefused = true;
      this.io.warn(`${name}: ${flag} not cleared (${why}): asked again at every look, said once`);
    }
  }
  private unknown(what: string): void {
    if (this.toldUnknown) return;
    this.toldUnknown = true;
    this.io.warn(`${this.wall.name}: ${what}: what is not known opens nothing (said once)`);
  }
}

export class MidoWay extends WallWatch<MidoSeen> {
  constructor(io: MidoIo) {
    let gone: number | null = null, last = 0;   // (the seconds it was gone, from the first look that found none)
    const opens = (seen: MidoSeen): boolean => {
      const now = io.now();
      gone = !seen.lost ? null : gone === null ? 0 : gone + Math.min((now - last) / 1000, LOOK_MOST);
      last = now;
      return midoOpens(seen) && (gone === null || gone >= LOST_SECONDS);
    };
    super(io, { name: "mido way", flag: MIDO_WALL, opens, unknown: midoUnknown,
      why: (seen) => (seen.shield ? `Mido is away and Link wears ${seen.sword} and ${seen.shield}`
        : `Link wears ${seen.sword}, had a Deku Shield and has no shield left`) });
  }
}

const quiet = <T>(read: () => T | null): T | null => { try { return read(); } catch { return null; } };
/** A saved switch (1 set, 0 cleared) and a quest's step by name; null where the game cannot say. */
export const bool = (name: string): number | null => quiet(() => (flags.has(name) ? (flags.get(name) ? 1 : 0) : null));
export const step = (name: string): string | null => quiet(() => (flags.has(name) ? flags.enumValue(name) : null));

/** The watch's reads and its one write, of the game itself. */
export function gameIo(): MidoIo {
  return {
    state,
    seen: () => {
      const seen: MidoSeen = {
        age: quiet(() => state().age),
        wall: bool(MIDO_WALL),
        castle: step(CASTLE_QUEST),
        stone: step(STONE_QUEST),
        done: bool(MIDO_DONE),
        sword: quiet(() => flags.text(WORN_SWORD)),
        shield: quiet(() => flags.text(WORN_SHIELD)),
      };
      // (asked only while the wall stands before a child with a sword and no shield on)
      const bare = seen.age === "child" && seen.wall === 1 && !!seen.sword && seen.shield === "";
      return bare && shieldLost() ? { ...seen, lost: true } : seen;
    },
    open: () => !!flags.set(MIDO_WALL, 0),
    say: (text) => log.info(text),
    warn: (text) => log.warn(text),
    now: () => time.now(),
  };
}

let started = false;
/** Starts it for a seed that keeps Mido's wall (once a session). */
export function startMidoWay(s: Readonly<Record<string, number | string>>): void {
  if (started || !midoWanted(s)) return;
  started = true;
  const way = new MidoWay(gameIo());
  way.firstLook(17);   // (forestexit.ts 23, bridge.ts 7; the others that look every 30th frame: the 30th)
  seedUpdate.on(() => way.step());
  log.info("mido way: the way to the Deku Tree opens without Mido once he is away and Link wears a sword and a shield, or once his only shield is lost");
}
