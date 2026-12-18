// The seed maker's world built on the player's PC from the player's own game (C1): what pipeline/tools/export_seed.py
// --world reads from a dump's romfs and pipeline's slimWorld keeps of it, read here through `io` (the entry gives
// Longshot's romfs.size and romfs.load; a tool gives files on disk). Nothing of the game is carried by the mod:
//   - the map files' names come from the game's own table RSDB/GameBancInfo (a row a map: its name and its folder),
//     each map's Banc/<folder>/<map>_Dynamic and _Static file the game is served;
//   - each map file is read by src/mapfile.ts, its actors slimmed as they are read (front.ts slimmer);
//   - the Gossip Stones' labels from the first text archive (by name) that has the stones' text file;
//   - the lesson names whose flags the game's flag list has.
// The same world as today's data/world.json for the same game: tools/diff_world.ts, test/world.game.test.ts.
//
// Pure: no Longshot import.

import { slimmer, type World, type WorldFile } from "./port/pipeline/src/front.ts";
import { bymlValue, msbtLabels, readMapFile, run, sarcFile } from "./mapfile.ts";
import { flagsHad } from "./flags.ts";

/** The seed maker's constants the world is read with (data/worldkeys.json, made from its consts by tools/sync_port.py
 *  and tools/make_local.ts: names of actors, parameters and files, none of the game's ids). */
export interface WorldKeys {
  MARKS: string[]; HEART_ACTORS: string[]; KEEP_IF: string[]; SKULLTULA: string; CONTAINER: string; SUN_ACTOR: string; RUTO_ACTOR: string;
  HINT_STONE_ACTOR: string; HOLE_ANCHOR: string; HINT_TEXT: string; HINT_PREFIX: string; HINT_NOT: string[];
  /** sorted({lesson_flag(i) for i in LESSON_ITEMS + LESSON_NAMED + LESSON_FAMILIES}) */
  LESSON_FLAGS: string[];
  /** SONG_WORDS without its empty word: the flags a lesson name must have */
  LESSON_WORDS: string[];
}

/** How the game's files are reached. */
export interface WorldIo {
  /** a file's size, or null when the game is served none of that path */
  size(path: string): number | null;
  /** a file's bytes, its zstd frame decoded (`dictionary`: the game's dictionary a frame that names none is read with) */
  load(path: string, dictionary?: string): Promise<ArrayBuffer>;
  /** the next frame */
  wait(): Promise<unknown>;
  /** a clock in ms */
  now(): number;
  /** ms of script a frame before the reader waits for the next (a frame's script has 50 ms of CPU) */
  sliceMs?: number;
  /** files read ahead (romfs.load takes at most 8 of a mod waiting) */
  ahead?: number;
}

const MAP_DICTIONARY = "bcett.byml.zsdic";
const LANGS = ["CNzh", "EUde", "EUen", "EUes", "EUfr", "EUit", "EUnl", "EUpl", "EUru", "JPja", "KRko", "TWzh", "USen", "USes", "USfr", "USpt"];

/** `<folder>/<name>.Product.<n>.<ext>`: the first n the game is served (the game's own numbering, 100 and up). */
export function productFile(io: Pick<WorldIo, "size">, folder: string, name: string, ext: string): string | null {
  for (let n = 100; n < 200; n++) {
    const path = `${folder}/${name}.Product.${n}.${ext}`;
    if (io.size(path) !== null) return path;
  }
  return null;
}

/** The map files the game is served, by the game's own table of maps, sorted by path (as main() reads them). */
export async function mapFiles(io: WorldIo): Promise<string[]> {
  const table = productFile(io, "RSDB", "GameBancInfo", "rstbl.byml.zs");
  if (!table) throw new Error("the game has no table of its maps (RSDB/GameBancInfo.Product.<n>.rstbl.byml.zs)");
  const rows = bymlValue(await io.load(table));
  if (!Array.isArray(rows)) throw new Error(`${table}: not a table of rows`);
  const out = new Set<string>();
  for (const row of rows as Array<Record<string, unknown>>) {
    const id = row?.__RowId, main = row?.BancMain;
    if (typeof id !== "string" || typeof main !== "string") continue;
    // (BancMain: "Work/Banc/Scene/<folder>/<map>.bcett.json"; the map's files: Banc/<folder>/<map>_Dynamic and _Static)
    const m = /^Work\/Banc\/Scene\/(.+)\/([^/]+)\.bcett\.json$/.exec(main);
    if (!m) continue;
    for (const layer of ["Dynamic", "Static"]) {
      const path = `Banc/${m[1]}/${m[2]}_${layer}.bcett.byml.zs`;
      if (io.size(path) !== null) out.add(path);
    }
  }
  if (!out.size) throw new Error(`${table}: none of its ${rows.length} maps has a file the game is served`);
  return [...out].sort();
}

/** The Gossip Stones' labels (main 15822): of the first text archive by name that has the stones' file, in that file's
 *  own order, the stones' alone. null: no archive has it. */
export async function stoneLabels(io: WorldIo, K: WorldKeys): Promise<string[] | null> {
  for (const lang of LANGS) {
    const path = productFile(io, "Mals", lang, "sarc.zs");
    if (!path) continue;
    await io.wait();
    const text = sarcFile(await io.load(path), K.HINT_TEXT);
    if (!text) continue;
    return msbtLabels(text).filter((l) => l.startsWith(K.HINT_PREFIX) && !K.HINT_NOT.some((x) => l.startsWith(x)));
  }
  return null;
}

/** The lesson names whose flags the game's flag list has (main 14616-14628): both of a name's flags truth values of the
 *  list. null: no flag list. */
export async function lessonFlagged(io: WorldIo, K: WorldKeys): Promise<string[] | null> {
  const path = productFile(io, "GameData", "GameDataList", "byml.zs");
  if (!path) return null;
  let bytes: ArrayBuffer;
  try { bytes = await io.load(path); } catch { return null; }
  await io.wait();
  try {
    const had = flagsHad(bytes, "Bool", K.LESSON_FLAGS.flatMap((name) => K.LESSON_WORDS.map((w) => w + name)));
    return K.LESSON_FLAGS.filter((name) => K.LESSON_WORDS.every((w) => had.has(w + name)));
  } catch {
    return [];   // (a list flag_defaults cannot read: no name has its flags)
  }
}

/** What reading the world took. */
export interface WorldStats { files: number; actors: number; bytes: number; ms: number; waits: number; maxSliceMs: number; /** what the busiest slice read */ maxAt: string }

/**
 * The world, slimmed: every map file the game is served, the stones' labels and the lesson names. `told`: each file as
 * it is read (its number, of how many). `take`: each file given as it is read and not kept here (the world's `files`
 * is then empty: the entry keeps the world in parts and never holds it whole).
 */
export async function readWorld(given: WorldIo, K: WorldKeys, told?: (done: number, all: number) => void,
  take?: (f: WorldFile) => void): Promise<{ world: World; stats: WorldStats }> {
  const t0 = given.now();
  const stats: WorldStats = { files: 0, actors: 0, bytes: 0, ms: 0, waits: 0, maxSliceMs: 0, maxAt: "" };
  let doing = "the maps' table";
  // (a slice is script time between two frames: it starts again after a wait, and when a file asked for comes, frames later)
  let sliceFrom = given.now();
  const span = (ms: number): void => { if (ms > stats.maxSliceMs) { stats.maxSliceMs = ms; stats.maxAt = doing; } };
  const wait = async (): Promise<void> => {
    span(given.now() - sliceFrom);
    stats.waits++;
    await given.wait();
    sliceFrom = given.now();
  };
  const io: WorldIo = { ...given, wait, load: async (p, dictionary) => {
    const b = await given.load(p, dictionary);
    sliceFrom = given.now();
    return b;
  } };
  const slice = io.sliceMs ?? 5, ahead = Math.max(1, Math.min(io.ahead ?? 3, 6));
  const paths = await mapFiles(io);
  await wait();
  const keep = slimmer(K as unknown as Record<string, unknown>);
  const names = { stone: K.HINT_STONE_ACTOR, anchor: K.HOLE_ANCHOR };
  const files: WorldFile[] = [];
  // (a few files asked for ahead of the one being read; a file that cannot be read is skipped, as main() skips it)
  const asked = new Map<number, Promise<ArrayBuffer | Error>>();
  const askFor = (i: number): void => {
    if (i < paths.length && !asked.has(i)) asked.set(i, io.load(paths[i], MAP_DICTIONARY).then((b) => b, (e) => (e instanceof Error ? e : new Error(String(e)))));
  };
  for (let i = 0; i < paths.length; i++) {
    for (let k = i; k < i + ahead; k++) askFor(k);
    const bytes = await asked.get(i)!;
    asked.delete(i);
    doing = paths[i];
    let f: WorldFile;
    if (bytes instanceof Error) f = { rel: paths[i], actors: [], skipped: bytes.message };
    else {
      stats.bytes += bytes.byteLength;
      f = await run(readMapFile(paths[i], bytes, names, keep), wait, io.now, slice);
    }
    stats.actors += f.actors.length;
    stats.files++;
    await wait();
    doing = `${paths[i]} kept`;
    if (take) take(f); else files.push(f);
    told?.(i + 1, paths.length);
    await wait();
  }
  doing = "the stones' labels";
  const labels = await stoneLabels(io, K);
  await wait();
  doing = "the flag list";
  const flagged = await lessonFlagged(io, K);
  stats.ms = io.now() - t0;
  return { world: { files, stoneLabels: labels, lessonFlagged: flagged }, stats };
}
