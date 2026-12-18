// The run-time world read by a test's runner and compared with this PC's reference world, spread over frames (a
// runner's frame has a mod's 50 ms: the reference world cut whole in one frame ran past it in the game, 2026-12-12).
// Used by test/world.game.test.ts in the real game and by test/world.test.ts in the fake one.

import type { FakeGame } from "longshot/testing";
import * as romfs from "longshot/romfs";
import type { World, WorldFile } from "../src/port/pipeline/src/front.ts";
import { readWorld, type WorldKeys, type WorldStats } from "../src/worldread.ts";
import { WorldCutter, packFile, unpackFile, type PackedFile, type WorldHead } from "../src/worldparts.ts";
import { compareWorlds, type WorldDiff } from "./worldcmp.ts";

/** The reference world cut into its parts, a few files a frame. */
export async function cutOverFrames(game: FakeGame, ref: World, ms = 5): Promise<{ head: WorldHead; parts: PackedFile[][] }> {
  const parts: PackedFile[][] = [];
  const cutter = new WorldCutter((_i, p) => { parts.push(p); });
  let t = Date.now();
  for (const f of ref.files) {
    cutter.add(f);
    if (Date.now() - t >= ms) { await game.frames(1); t = Date.now(); }
  }
  await game.frames(1);
  return { head: cutter.end(ref.stoneLabels, ref.lessonFlagged), parts };
}

export interface GameRead { head: WorldHead; stats: WorldStats; same: boolean; lines: string[]; counts: Record<string, [number, number]> }

/** The game's maps read here through romfs, each file compared with the reference's as it is read (a file a frame). */
export async function readAndCompare(game: FakeGame, ref: World, K: WorldKeys, max = 30): Promise<GameRead> {
  const byRel = new Map(ref.files.map((f) => [f.rel, f] as const));
  const lines: string[] = [], seen: string[] = [];
  const counts: Record<string, [number, number]> = {};
  let differences = 0;
  const add = (d: WorldDiff): void => {
    for (const [k, [a, b]] of Object.entries(d.counts)) {
      if (k === "stoneLabels" || k === "lessonFlagged") continue;
      const c = counts[k] ?? (counts[k] = [0, 0]);
      c[0] += a; c[1] += b;
    }
    differences += d.diffs.length + d.more;
    for (const x of d.diffs) if (lines.length < max) lines.push(x);
  };
  const cutter = new WorldCutter(() => {});
  const none = { stoneLabels: null, lessonFlagged: null };
  const { world, stats } = await readWorld({
    size: (p) => romfs.size(p), load: (p, dictionary) => romfs.load(p, { zstd: true, ...(dictionary ? { dictionary } : {}) }),
    wait: () => game.frames(1), now: () => Date.now(),
  }, K, undefined, (f: WorldFile) => {
    seen.push(f.rel);
    cutter.add(f);
    const r = byRel.get(f.rel);
    if (!r) { differences++; if (lines.length < max) lines.push(`${f.rel}: read here, not in the reference`); return; }
    add(compareWorlds({ files: [r], ...none }, { files: [unpackFile(packFile(f))], ...none }));   // (as the world travels: a -0 a 0)
  });
  await game.frames(1);
  const missing = ref.files.map((f) => f.rel).filter((rel) => !seen.includes(rel));
  if (missing.length) { differences += missing.length; lines.push(`${missing.length} map files of the reference not read: ${missing.slice(0, 4).join(", ")}`); }
  if (JSON.stringify(seen) !== JSON.stringify(ref.files.map((f) => f.rel)) && !missing.length) { differences++; lines.push("the map files are in another order, or more"); }
  const tail = compareWorlds({ files: [], stoneLabels: ref.stoneLabels, lessonFlagged: ref.lessonFlagged }, { files: [], stoneLabels: world.stoneLabels, lessonFlagged: world.lessonFlagged });
  differences += tail.diffs.length;
  lines.push(...tail.diffs);
  counts.stoneLabels = tail.counts.stoneLabels;
  counts.lessonFlagged = tail.counts.lessonFlagged;
  counts.files = [ref.files.length, seen.length];
  const head = cutter.end(world.stoneLabels, world.lessonFlagged);
  lines.unshift(differences ? `NOT the same: ${differences} differences` : "the same world: every field compared is the same",
    Object.entries(counts).map(([k, [a, b]]) => `${k} ${a}${a === b ? "" : " / " + b}`).join(", "));
  return { head, stats, same: differences === 0, lines, counts };
}
