// This PC's reference world for the tests (C1): test/local/world.json, what export_seed.py --world reads from the dump
// and pipeline's slimWorld keeps (made from the game: this PC's alone, git-ignored, never shipped; `null` where there is
// none, tools/sync_port.py). The mod no longer carries a world: it reads the player's game. So a test that wants the
// real seed maker gives the fake game the reference world as game files (test/madegame.ts: the entry reads them back as
// it reads the game), or, for a seed job of the test's own runner, keeps it in the runner's storage.

import type { FakeGame } from "longshot/testing";
import { profile } from "longshot/storage";
import ref from "./local/world.json" with { type: "json" };
import KEYS from "../data/worldkeys.json" with { type: "json" };
import type { World } from "../src/port/pipeline/src/front.ts";
import type { WorldKeys } from "../src/worldread.ts";
import { cutWorld } from "../src/worldparts.ts";
import { WORLD_KEY, worldFrom, worldPartKey } from "../src/worldstore.ts";
import { addGame, gameFiles, lessonFlags } from "./madegame.ts";
import type { MadeFlag } from "./byml.ts";

/** The reference world (null: none on this PC). */
export const refWorld = ref as unknown as World | null;
const K = KEYS as WorldKeys | null;

/** The lesson names' flags the reference world's flag list has: for a test's own made-up flag list. */
export function refLessonFlags(): MadeFlag[] {
  return refWorld && K ? lessonFlags(refWorld, K) : [];
}

let files: Record<string, Uint8Array> | null = null;

/** The reference world as the fake game's files (the maps' table, the map files, a text archive; the flag list is the
 *  test's own, with refLessonFlags() in it). */
export function addTestPouch(game: FakeGame): void {
  // Empty synthetic little-endian BYML array for the pre-declaration count.
  game.romfs.add("RSDB/PouchActorInfo.Product.111.rstbl.byml.zs",
    new Uint8Array([0x59, 0x42, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16, 0, 0, 0, 0xc0, 0, 0, 0]));
}

export function addRefGame(game: FakeGame): void {
  addTestPouch(game);
  if (!refWorld || !K) return;
  files ??= gameFiles(refWorld, K, { flags: null });
  addGame(game, files);
}

/** The reference world kept in this runner's storage, as the entry keeps the world it read: for the runner's seed jobs. */
export function keepRefWorld(): void {
  if (!refWorld) return;
  const { head, parts } = cutWorld(refWorld);
  parts.forEach((p, i) => profile.set(worldPartKey(i), p as never));
  profile.set(WORLD_KEY, { ...head, ...worldFrom() } as never);
}
