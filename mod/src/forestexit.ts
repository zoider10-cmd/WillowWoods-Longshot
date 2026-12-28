// The forest's exit when its Kokiri can no longer step aside (bug 635, seen in play: with the forest closed, the exit
// stays shut after the Deku Tree is done).
//
// What the game's files say (read on this PC 2026-12-23, names only):
//   - the exit is shut by an unseen wall of its own (a FldObj_AirWall_Player_GenerateNavMesh in the forest's child map),
//     there while the saved Bool EXIT_WALL is set, and by the Kokiri before it, who blocks Link by the same flag (his
//     BlockerParam). A new game starts with it set; Open Forest starts it cleared (flags.ts startBools).
//   - only one step of all the game's flows clears it: this Kokiri's own talk once the quest STONE_QUEST is Complete.
//   - his schedule has a later entry with another talk, which clears nothing: once CASTLE_QUEST is Complete (Link met
//     Zelda). That the later entry wins is read from what was seen in play, here and with Mido (midoway.ts).
// In the game's own order Zelda is met only after the exit is passed. But the remake lets a child out by the Lost
// Woods: who met Zelda before he spoke with this Kokiri after the Tree is stopped here for good.
// Here: while the flag is set and both quests are Complete, it is cleared. Zelda not met, the Kokiri does it himself.
//
// The Tree done is STONE_QUEST at Complete, and nothing before it: the game sets it in the scenes after the ride of
// the blue warp in the room of the Tree's own boss, whichever door or boss room led Link to her (Dungeon entrances,
// Boss shuffle), and no other boss's end sets it. The Tree's end behind another door is so the same flag, and another
// boss beaten behind the Tree's door does not open the exit.
//
// Saria's scene on the bridge (her gift is a check) is not touched: it stands beyond this wall, and the game asks only
// whether its first part was played, from either side of the bridge. A child who has not had it meets it on his way
// out; one who has walks by.
// Pure but for `gameIo` and `startForestExit`; the watch is midoway.ts's.

import { flags, state } from "longshot/game";
import log from "longshot/log";

import { CASTLE_DONE, CASTLE_QUEST, STONE_QUEST, WallWatch, bool, step, type WallIo } from "./midoway.ts";
import { seedUpdate } from "./seedplay.ts";

/** The saved Bool the wall at the forest's exit is there by (and its Kokiri's blocking). */
export const EXIT_WALL = "KokiriForest_Npc_Kokiri_007_Child_Blocker_00";
/** The Deku Tree's quest once its last scenes are over. */
export const STONE_DONE = "Complete";

/** Whether the seed keeps the exit's wall at all: not with Open Forest, whose new game starts without it. */
export function exitWanted(s: Readonly<Record<string, number | string>>): boolean {
  return !Number(s.rando_open_forest ?? 0);
}

/** One look at the game: null where it cannot say now (a name it does not know, a read that failed). */
export interface ExitSeen {
  /** EXIT_WALL: 1 set, 0 cleared */
  readonly wall: number | null;
  /** STONE_QUEST's step by name */
  readonly stone: string | null;
  /** CASTLE_QUEST's step by name */
  readonly castle: string | null;
}
export type ExitIo = WallIo<ExitSeen>;

/** Whether to clear the wall's flag now (pure, for the tests): the wall is there, the Deku Tree is done, and Zelda is
 *  met, so that the Kokiri's own talk that clears it no longer comes. Anything not known says no. */
export function exitOpens(seen: ExitSeen): boolean {
  return seen.wall === 1 && seen.stone === STONE_DONE && seen.castle === CASTLE_DONE;
}

/** What of a look in play is not known, by name. */
export function exitUnknown(seen: ExitSeen): string[] {
  const names: [keyof ExitSeen, string][] = [["wall", EXIT_WALL], ["stone", STONE_QUEST], ["castle", CASTLE_QUEST]];
  return names.filter(([k]) => seen[k] === null).map(([, name]) => name);
}

export class ForestExit extends WallWatch<ExitSeen> {
  constructor(io: ExitIo) {
    super(io, { name: "forest exit", flag: EXIT_WALL, opens: exitOpens, unknown: exitUnknown,
      why: () => "the Deku Tree is done and Zelda is met" });
  }
}

/** The watch's reads and its one write, of the game itself. */
export function gameIo(): ExitIo {
  return {
    state,
    seen: () => ({ wall: bool(EXIT_WALL), stone: step(STONE_QUEST), castle: step(CASTLE_QUEST) }),
    open: () => !!flags.set(EXIT_WALL, 0),
    say: (text) => log.info(text),
    warn: (text) => log.warn(text),
  };
}

let started = false;
/** Starts it for a seed that keeps the exit's wall (once a session). */
export function startForestExit(s: Readonly<Record<string, number | string>>): void {
  if (started || !exitWanted(s)) return;
  started = true;
  const way = new ForestExit(gameIo());
  way.firstLook(23);   // (a frame of its own: midoway.ts startMidoWay)
  seedUpdate.on(() => way.step());
  log.info("forest exit: the forest's exit opens without its Kokiri once the Deku Tree is done and Zelda is met");
}
