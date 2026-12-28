// A made-up game's files for the run-time world's tests (C1): a world (made up, or this PC's reference world) written
// as the files src/worldread.ts reads it back from: the maps' table (RSDB/GameBancInfo), each map file (a little-endian
// BYML), a text archive with the Gossip Stones' labels, and the flag list with the lesson names' flags. So a test can
// give the fake game a world and have the mod read it as it reads the player's game. No game data of its own.

import type { FakeGame } from "longshot/testing";
import type { World, WorldFile } from "../src/port/pipeline/src/front.ts";
import type { WorldKeys } from "../src/worldread.ts";
import { flagHash } from "../src/flags.ts";
import { arr, dict, leByml, msbt, sarc, str, u32v, u64, vec3, type Node } from "./lebyml.ts";
import { flagList, type MadeFlag } from "./byml.ts";

export const TABLE_FILE = "RSDB/GameBancInfo.Product.111.rstbl.byml.zs";
export const TEXT_ARCHIVE = "Mals/EUde.Product.110.sarc.zs";
export const FLAG_FILE = "GameData/GameDataList.Product.110.byml.zs";

/** More to put in a map file than its world's actors: dictionaries elsewhere in its tree (a stone the walk finds). */
export interface MapExtra { more?: Node[]; /** so many placements more, after the world's own */ crowd?: number }

/** `n` placements that nothing names, with as many entries as one of the game's: written once and named `n` times, so that
 *  a file as crowded as Hyrule Field's, or several times that, is small in the tests' heap and as long to read. */
export function crowdOf(n: number): Node[] {
  const one: Node = { shared: dict({ Dynamic: dict({}), Gyaml: str("Obj_TestCrowd"), Hash: u64("00000000c0000000"), Name: str("Obj_TestCrowd_0"),
    Rotate: vec3([0, 0, 0]), SRTHash: u32v(1), Scale: vec3([1, 1, 1]), Translate: vec3([0, 0, 0]) }) };
  return new Array<Node>(n).fill(one);
}

/** A map file's bytes from its world form (what readMapFile gives back of it). */
export function mapBytes(f: WorldFile, K: WorldKeys, extra: MapExtra = {}): Uint8Array {
  if (f.skipped !== undefined) return leByml(dict({}), [], "XX");
  const actors: Node[] = f.actors.map((a) => {
    const o: Record<string, Node> = {};
    if (a.h !== undefined) o.Hash = a.h32 ? u32v(parseInt(a.h, 16)) : u64(a.h);
    if (a.g !== undefined) o.Gyaml = str(a.g);
    if (a.n !== undefined) o.Name = str(a.n);
    if (a.t) o.Translate = vec3(a.t);
    if (a.r) o.Rotate = vec3(a.r);
    if (a.s) o.Scale = vec3(a.s);
    if (a.d) o.Dynamic = { dict: a.d.map(([k, t, v]) => [k, t === 0xa0 ? (v === null ? { sPast: 3 } : str(v as string)) : { t, v: v as number }] as [string, Node]) };
    return dict(o);
  });
  const fromActors = f.actors.filter((a) => (a.g ?? "").startsWith(K.HINT_STONE_ACTOR) && a.n !== undefined && a.t).map((a) => [a.n, a.t]);
  const parts = f.rel.split("/");
  const walked = parts.length === 3 && parts[2].endsWith(".bcett.byml.zs");
  if (walked && !extra.more && f.stones && JSON.stringify(f.stones) !== JSON.stringify(fromActors))
    throw new Error(`${f.rel}: its stones are not its actors' stones (a test gives the others as extra.more)`);
  const root: Record<string, Node> = { Actors: arr(...actors, ...crowdOf(extra.crowd ?? 0)) };
  if (extra.more) root.More = arr(...extra.more);
  if (f.parses === false) root.Odd = { t: 0xa1, v: 0 };
  return leByml(dict(root), f.dropKey ? ["Drop__DropActor"] : []);
}

/** The maps' table for these map files: a row a map, its folder in BancMain as the game's rows have it. */
export function tableBytes(rels: readonly string[]): Uint8Array {
  const rows = new Map<string, string>();
  for (const rel of rels) {
    const m = /^Banc\/(.+)\/([^/]+)_(Dynamic|Static)\.bcett\.byml\.zs$/.exec(rel);
    if (!m) throw new Error(`${rel}: not a map file's path`);
    rows.set(m[2], m[1]);
  }
  return leByml(arr(...[...rows].map(([map, folder]) => dict({ BancMain: str(`Work/Banc/Scene/${folder}/${map}.bcett.json`), SoundSceneryName: str("x"), __RowId: str(map) }))));
}

/** The lesson names' flags for the flag list: both flags of a name the world says is flagged, one of the others'. */
export function lessonFlags(world: World, K: WorldKeys): MadeFlag[] {
  const flagged = new Set(world.lessonFlagged ?? []);
  return K.LESSON_FLAGS.flatMap((name) => (flagged.has(name) ? K.LESSON_WORDS : K.LESSON_WORDS.slice(0, 1)).map((w) => ({ hash: flagHash(w + name), value: 0 })));
}

/** The text archive: the stones' file with the world's labels in order among others; none when the world has no labels. */
export function archiveBytes(world: World, K: WorldKeys): Uint8Array {
  const files: Record<string, Uint8Array> = { "ActorMsg/Other.msbt": msbt([["Other_Label"]]) };
  if (world.stoneLabels) {
    const groups: string[][] = [[`${K.HINT_NOT[0]}First`], []];
    world.stoneLabels.forEach((l, i) => { groups.push(i % 3 === 0 ? [l, `NotAStone_${i}`] : [l]); });
    groups.push([`${K.HINT_NOT[0]}Last`]);
    files[K.HINT_TEXT] = msbt(groups);
  }
  return sarc(files);
}

/** The world's files: path -> bytes (the flag list: the lesson names' flags and `bools`, `ints` of the test's own). */
export function gameFiles(world: World, K: WorldKeys, opts: { extra?: Record<string, MapExtra>; flags?: Uint8Array | null } = {}): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  out[TABLE_FILE] = tableBytes(world.files.map((f) => f.rel));
  for (const f of world.files) out[f.rel] = mapBytes(f, K, opts.extra?.[f.rel]);
  out[TEXT_ARCHIVE] = archiveBytes(world, K);
  if (opts.flags !== null) out[FLAG_FILE] = opts.flags ?? flagList(lessonFlags(world, K), []);
  return out;
}

/** The files put in the fake game's RomFS. */
export function addGame(game: FakeGame, files: Record<string, Uint8Array>): void {
  for (const [path, bytes] of Object.entries(files)) game.romfs.add(path, bytes);
}
