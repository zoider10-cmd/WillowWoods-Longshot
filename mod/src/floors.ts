import { read } from "longshot/content";
import log from "longshot/log";
import time from "longshot/time";
import { ofBoss, type Check } from "./checks.ts";

interface Page {
  Floor?: { name?: string; TBox?: { InstanceID: string }[] }[];
  MinFloor?: number;
  Room?: { Floor?: number[] }[];
  BossRoomId?: number;
}
type Frame = NonNullable<Awaited<ReturnType<typeof read.mapFrame>>>;
export interface Level {
  name: string;
  checks: Check[];
  art?: { layers: string[]; x: number; z: number; width: number; height: number };
  /** The heights it takes up, from its start to the start of the floor above (none: the game does not say) */
  from?: number;
  to?: number;
}

// Share a floor's projection across all layers and marks. If its image is
// missing, keep the checks and let the ordinary dot view fit them instead.
export function levels(checks: Check[], frame: Frame | null, page: Page | null, rooms: Map<string, Set<number>>): Level[] {
  const pages = page?.Floor ?? [];
  const floors = frame?.floors ?? [];
  const byName = new Map<string, Level>();
  for (const f of [...floors, ...pages]) {
    if (f?.name && !byName.has(f.name)) byName.set(f.name, { name: f.name, checks: [] });
  }
  for (const c of checks) {
    let names = floors.filter(f => f.places.includes(c.id)).map(f => f.name);
    if (!names.length) names = pages.filter(f => f?.TBox?.some(b => b?.InstanceID === c.id)).map(f => f.name!);
    if (!names.length) {
      const indices = [...(rooms.get(c.id) ?? [])];
      if (!indices.length && ofBoss(c) && page?.BossRoomId != null)
        indices.push(page.BossRoomId);
      for (const room of indices) {
        for (const rank of page?.Room?.[room]?.Floor ?? []) {
          const name = pages[rank - (page?.MinFloor ?? 0)]?.name;
          if (name) names.push(name);
        }
      }
      if (!names.length && byName.size === 1) names = [...byName.keys()];
    }
    // Ambiguous checks stay in All floors. Never infer a check's floor from its height: a chest on a ledge or a
    // Skulltula up a wall can be higher than its room's floor. (floorAt below is for Link alone, by the heights the
    // game gives its floors.)
    if (new Set(names).size === 1) byName.get(names[0])?.checks.push(c);
  }
  if (frame) {
    const { left, right, top, bottom } = frame;
    const width = right - left, height = bottom - top;
    if (width > 0 && height > 0) for (const f of floors) {
      const level = byName.get(f.name);
      if (!level || !(f.back || f.main)) continue;
      const layers = [frame.picture, f.back, f.main].filter((p): p is string => !!p);
      level.art = { layers, x: (left + right) / 2, z: (top + bottom) / 2, width, height };
    }
  }
  // (each floor's heights before the floors with neither a check nor a picture go: Link on one is not on the floor under it)
  const starts = floors.flatMap(f => typeof f.y === "number" ? [f.y] : []).sort((a, b) => a - b);
  for (const f of floors) {
    const level = byName.get(f.name);
    if (!level || typeof f.y !== "number") continue;
    const above = starts.find(y => y > f.y!);
    level.from = f.y === starts[0] ? -Infinity : f.y;
    level.to = above ?? Infinity;
  }
  // (one with a picture and no check stays: the Deku Tree's hall is one, and the map opens on Link's floor, bug 1215)
  return [...byName.values()].filter(l => l.checks.length || l.art);
}

/** The floor at a height: the highest that starts at or under it, as the game's own map has it. */
export const floorAt = (all: readonly Level[], y: number): Level | undefined =>
  all.find(l => l.from !== undefined && l.to !== undefined && l.from <= y && y < l.to);

/** The floor a dungeon opens on, of those with a picture: Link's (`here`, its name, "" when he is on none), else the
 *  check chosen's, else the one with the most checks not done, the upper of two alike, never one without a check. None
 *  has a picture: undefined, all the floors' marks. */
export function floorToOpen(all: readonly Level[], here: string, pick: string | null, done: (c: Check) => boolean): Level | undefined {
  const drawn = all.filter(l => l.art);
  const his = drawn.find(l => l.name === here);
  if (his) return his;
  const picked = drawn.find(l => l.checks.some(c => c.id === pick));
  if (picked) return picked;
  const left = (l: Level): number => l.checks.filter(c => !done(c)).length;
  return drawn.filter(l => l.checks.length).reduce<Level | undefined>((best, l) => !best || left(l) > left(best) ? l : best, undefined);
}

/** What a read of a folder's floors lacked: "failed" a file that could not be read, "none" one that is not there. */
type Lack = "failed" | "none";
const warnRooms = (_: Lack, why: string): void => log.warn(why);
export async function loadFloors(folder: string, checks: Check[], source = read, lacks: (what: Lack, why: string) => void = warnRooms): Promise<Level[]> {
  const frame = await source.mapFrame(folder);
  const page = await source.mapParam(folder) as Page | null;
  if (!page?.Floor?.length || !frame?.floors.some(f => typeof f.y === "number")) lacks("none", "Dungeon floors missing for " + folder);
  if (!frame?.floors.length && !page?.Floor?.length) return [];
  const rooms = new Map<string, Set<number>>();
  const wanted = new Set(checks.map(c => c.id));
  if (page?.Room) for (const suffix of ["", "_Child", "_Adult", "_01"]) {
    let layer;
    try {
      layer = await source.placements(folder + suffix, { param: "DefaultDungeonRoomIndex" });
    } catch (e) {
      lacks("failed", "Dungeon rooms unavailable for " + folder + suffix + " " + String(e));
      continue;
    }
    for (const p of layer ?? []) {
      if (!wanted.has(p.id)) continue;
      const room = (p.params as { DefaultDungeonRoomIndex?: unknown } | null)?.DefaultDungeonRoomIndex;
      if (typeof room !== "number") continue;
      if (!rooms.has(p.id)) rooms.set(p.id, new Set());
      rooms.get(p.id)!.add(room);
    }
  }
  return levels(checks, frame, page, rooms);
}

/** Longshot's reads (1859, reader.rs): a file cut or broken rejects, one it cannot find is null, and so is one whose look
 *  itself failed. All twelve dungeons have floors in both files, with heights, so none is a doubt, asked again too (bug 1214). Again
 *  this long after (milliseconds), only while the tracker shows that dungeon: what fails, after twice as long each time, to five
 *  minutes; what is missing, NONE_LOOKS looks in all, for a folder that truly has none. */
const AGAIN = 10000, LONGEST = 300000, NONE_LOOKS = 3;
interface Looked { levels: Level[]; looks: number; next: number }
const looked = new WeakMap<Check[], Looked>();
const placed = (all: readonly Level[]): number => all.reduce((n, l) => n + l.checks.length, 0);
/** Whether a later look is no worse: more checks placed, or as many and no fewer floors with heights or with a picture */
function noWorse(now: readonly Level[], was: readonly Level[]): boolean {
  const count = (all: readonly Level[], has: (l: Level) => boolean): number => all.filter(has).length;
  const high = (l: Level): boolean => l.from !== undefined, drawn = (l: Level): boolean => !!l.art, more = placed(now) - placed(was);
  return more > 0 || (more === 0 && count(now, high) >= count(was, high) && count(now, drawn) >= count(was, drawn));
}
export function dungeonLevels(folder: string, checks: Check[], source = read): Level[] {
  let mine = looked.get(checks);
  if (mine && time.now() < mine.next) return mine.levels;
  if (!mine) looked.set(checks, mine = { levels: [], looks: 0, next: 0 });
  const l = mine, lacking = new Set<Lack>(), first = !l.looks++;
  l.next = Infinity;   // (while it is read, and for good once whole)
  const lacks = (what: Lack, why: string): void => {
    if (first && !lacking.has(what)) log.warn(why);   // (told once)
    lacking.add(what);
  };
  void loadFloors(folder, checks, source, lacks).then(found => {
    if (noWorse(found, l.levels)) l.levels = found;   // (a later look that got less takes nothing away)
  }).catch(e => lacks("failed", "Dungeon map unavailable for " + folder + " " + String(e))).then(() => {
    if (lacking.has("failed") || (lacking.has("none") && l.looks < NONE_LOOKS)) l.next = time.now() + Math.min(LONGEST, AGAIN * 2 ** (l.looks - 1));
  });
  return l.levels;
}
