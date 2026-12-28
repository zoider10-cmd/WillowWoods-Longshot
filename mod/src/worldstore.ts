// The run-time world kept and handed over (C1). The entry reads the world from the player's own game once for a game
// build (src/worldread.ts: romfs.size and romfs.load, some seconds over many frames), keeps it in the mod's profile
// storage in parts (src/worldparts.ts: a stored value holds 262,144 bytes), and hands it to each seed worker in
// messages before the worker's first seed (a worker has no game API and no storage). Nothing made from the game is
// carried by the mod.
//
// The world must be the game's own: with a seed of this mod declared, the map files are served with the seed's chests,
// fixes and doors in them, so the world is read only at a start where the content module declared nothing (the entry
// says so: main.ts), and kept for the starts after. It is read again when the game's build, the constants it is read
// with or this form change.

import { profile } from "longshot/storage";
import * as romfs from "longshot/romfs";
import { version } from "longshot";
import type { Worker } from "longshot/worker";
import KEYS from "../data/worldkeys.json" with { type: "json" };
import { fnv1a } from "./fixed.ts";
import { ask } from "./seedjobs.ts";
import log from "longshot/log";
import { WorldUnread, readWorld, type WorldIo, type WorldKeys, type WorldStats } from "./worldread.ts";
import { WorldCutter, isHead, type WorldHead } from "./worldparts.ts";
import type { WorldFile } from "./port/pipeline/src/front.ts";

/** storage.profile's keys: the head under WORLD_KEY, its parts under `world.<i>` */
export const WORLD_KEY = "world";
export const worldPartKey = (i: number): string => `${WORLD_KEY}.${i}`;

/** The kept world's head: the world's, and what it was read from. */
export interface KeptHead extends WorldHead { build: string; keys: string }

const keys = (): WorldKeys | null => KEYS as WorldKeys | null;
/** what the world is read with: the game build and the constants */
export const worldFrom = (): { build: string; keys: string } => ({ build: String(version.gameBuild), keys: fnv1a(JSON.stringify(KEYS)) });

/** The kept world's head when it is this game's and whole (every part there), else null. */
export function keptWorld(): KeptHead | null {
  let h: unknown;
  try { h = profile.get(WORLD_KEY); } catch { return null; }
  if (!isHead(h)) return null;
  const k = h as KeptHead, from = worldFrom();
  if (k.build !== from.build || k.keys !== from.keys) return null;
  for (let i = 0; i < k.parts; i++) if (!profile.has(worldPartKey(i))) return null;
  return k;
}

/** The kept world forgotten (its head first: a world half removed is never read). */
export function forgetWorld(): void {
  let old: unknown = null;
  try { old = profile.get(WORLD_KEY); } catch { /* (none) */ }
  profile.remove(WORLD_KEY);
  const n = old && typeof old === "object" && Number.isInteger((old as WorldHead).parts) ? (old as WorldHead).parts : 0;
  for (let i = 0; i < Math.max(n, 16); i++) if (profile.has(worldPartKey(i))) profile.remove(worldPartKey(i));
}

/**
 * Reads the world from the game and keeps it: the parts as they fill, the head last (a read that stops half way leaves
 * no head). `frame`: the next frame; `now`: a clock in ms; `told`: files read, of how many. A read that gives up
 * (WorldUnread: a file did not load) keeps nothing, names the files in the log, and throws its error.
 */
export async function readAndKeep(frame: () => Promise<unknown>, now: () => number, told?: (done: number, all: number) => void,
  io: Partial<WorldIo> = {}): Promise<{ head: KeptHead; stats: WorldStats }> {
  const K = keys();
  if (!K) throw new Error("the mod has no data/worldkeys.json (tools/sync_port.py makes it from data/tables.json)");
  forgetWorld();
  const cutter = new WorldCutter((i, part) => { profile.set(worldPartKey(i), part as never); });
  const all: WorldIo = {
    size: (p) => romfs.size(p),
    load: (p, dictionary) => romfs.load(p, { zstd: true, ...(dictionary ? { dictionary } : {}) }),
    wait: frame, now, ...io,
  };
  // (each file cut as it is read, so the whole world is never held here: a part is kept and let go)
  const { world, stats } = await readWorld(all, K, told, (f: WorldFile) => { cutter.add(f); }).catch((e) => {
    forgetWorld();
    if (e instanceof WorldUnread) for (const f of e.files) log.error(`world: NOT READ, nothing kept: ${f.rel} did not load: ${f.why}`);
    throw e;
  });
  const head: KeptHead = { ...cutter.end(world.stoneLabels, world.lessonFlagged), ...worldFrom() };
  await frame();
  profile.set(WORLD_KEY, head as never);
  return { head, stats };
}

/**
 * The kept world handed to a seed worker (serve.ts): its head, then each part, each answered before the next is sent
 * (a part is read from the store, sent and let go). Throws when no world is kept, or the worker refuses a part.
 */
export async function sendWorld(w: Worker): Promise<KeptHead> {
  const head = keptWorld();
  if (!head) throw new Error("the game's maps are not read yet (they are read at a start with no seed in force, before the first seed is made)");
  const said = async (m: unknown): Promise<void> => {
    const r = await ask(w, m);
    if (r.error) throw new Error(`the seed maker: ${String(r.error)}`);
  };
  await said({ world: { head } });
  for (let i = 0; i < head.parts; i++) await said({ world: { i, files: profile.get(worldPartKey(i)) } });
  return head;
}
