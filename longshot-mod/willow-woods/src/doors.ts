// Dungeon entrances and Boss shuffle on the Checks page (Willow Woods's Tracker tab, its Doors and bosses row:
// gpu/vk/vk_menu.cpp doors_says, doors_panel; host/hos_main.c oot_doors_note, oot_boss_doors_note). The seed lists every
// door it shuffles (entrances.txt: a door's own dungeon, the dungeon behind it, their names) and every boss room
// (boss_doors.txt: the room's dungeon, the dungeon whose boss is fought from it, their names), copied into
// data/seed.json by tools/seed_to_mod.py. The owner's ask (2026-11-27): where a door leads is shown only once Link has
// been through it. A door is found when Link stands in the dungeon behind it; a boss room when he stands in the boss's
// room, come straight from the room's dungeon (a room that keeps its own boss: when he stands in it). Willow Woods kept
// them in files of the seed's; here they are kept with the save slot (storage.save), as the junk marks are.

import { state, update } from "longshot/game";
import player from "longshot/player";
import { save } from "longshot/storage";
import log from "longshot/log";
import { inFolder } from "./goto.ts";

/** A door (a boss room): its own dungeon's folder, the folder behind it, and both names as the Tracker shows them. */
export interface Door { from: string; to: string; fromName: string; toName: string }

// (host/hos_main.c oot_boss_rooms: each boss's room's start point; Link within BOSS_NEAR of it stands in the room, the
//  rooms 20 to 40 m across and no other room of a dungeon so near)
export const BOSS_ROOMS: Record<string, [number, number, number]> = {
  InsideTheDekuTree: [6.7, 47.0, 67.6], DodongoCavern: [24.0, 73.4, -77.6], InsideJabuJabuBelly: [42.4, 102.0, -98.1],
  ForestTemple: [-6.0, 74.7, -66.0], FireTemple: [-64.5, 102.5, 0.0], WaterTemple: [-4.5, 131.4, -75.3],
  ShadowTemple: [-138.3, -11.5, 22.0], SpiritTemple: [0.0, 135.0, -121.3], InsideGanonCastle: [0.0, 171.1, -11.3],
};
const BOSS_NEAR = 30;
const CAME_WITHIN = 30 * 60;   // (frames: the room's dungeon left no longer ago than this, as Willow Woods's 30 s)
const KEY = "doors";

let doors: readonly Door[] = [];
let bosses: readonly Door[] = [];
const doorsSeen = new Set<string>();    // (by the door's own dungeon)
const bossesSeen = new Set<string>();   // (by the room's dungeon)
let changed = 0;
let frame = 0;
let map: string | null = null;
let left: { map: string; at: number } | null = null;   // (the map Link was in before this one, and when he left it)

export function doorsVersion(): number { return changed; }
export function doorCounts(): { doors: number; doorsFound: number; bosses: number; bossesFound: number } {
  return { doors: doors.length, doorsFound: doors.filter((d) => doorsSeen.has(d.from)).length,
           bosses: bosses.length, bossesFound: bosses.filter((b) => bossesSeen.has(b.from)).length };
}

/** A line of the table: where a door (a boss room) leads once found; null not found yet. */
export function doorLine(d: Door, seen: boolean, boss: boolean): string | null {
  if (!seen) return null;
  if (d.from === d.to) return boss ? "its own boss" : "itself";
  return d.toName;
}

/** The page's lines: the doors, then the boss rooms, each its dungeon's name and where it leads (null not found yet). */
export function doorLines(): { key: string; boss: boolean; label: string; value: string | null }[] {
  return [
    ...doors.map((d) => ({ key: `door:${d.from}`, boss: false, label: d.fromName, value: doorLine(d, doorsSeen.has(d.from), false) })),
    ...bosses.map((b) => ({ key: `boss:${b.from}`, boss: true, label: b.fromName, value: doorLine(b, bossesSeen.has(b.from), true) })),
  ];
}

/** Words for the section's row: "2 of 6 doors, 1 of 8 boss rooms found"; null for a seed with neither. */
export function doorsSays(): string | null {
  const n = doorCounts();
  const parts: string[] = [];
  if (n.doors) parts.push(`${n.doorsFound} of ${n.doors} doors`);
  if (n.bosses) parts.push(`${n.bossesFound} of ${n.bosses} boss rooms`);
  return parts.length ? parts.join(", ") + " found" : null;
}

/** Whether a place is in the boss's room of a dungeon. */
export function inBossRoom(folder: string, at: { x: number; y: number; z: number }): boolean {
  const p = BOSS_ROOMS[folder];
  if (!p) return false;
  return (p[0] - at.x) ** 2 + (p[1] - at.y) ** 2 + (p[2] - at.z) ** 2 < BOSS_NEAR * BOSS_NEAR;
}

/** The doors found by Link standing in `now`: those whose dungeon behind is the map's. */
export function doorsFoundIn(list: readonly Door[], now: string | null): Door[] {
  return list.filter((d) => inFolder(now, d.to));
}

/** The boss rooms found by Link standing at `at` in `now`, having left `before` (null: not just now). */
export function bossesFoundIn(list: readonly Door[], now: string | null, at: { x: number; y: number; z: number } | null,
                              before: string | null): Door[] {
  if (!at) return [];
  return list.filter((b) => inFolder(now, b.to) && inBossRoom(b.to, at) && (b.from === b.to || inFolder(before, b.from)));
}

function keep(): void {
  changed++;
  try { save.set(KEY, { doors: [...doorsSeen], bosses: [...bossesSeen] }); } catch (e) { log.warn(`doors: not kept: ${e}`); }
}

function load(): void {
  doorsSeen.clear();
  bossesSeen.clear();
  try {
    const v = save.get(KEY) as { doors?: unknown; bosses?: unknown } | null;
    if (v && Array.isArray(v.doors)) for (const d of v.doors) if (typeof d === "string") doorsSeen.add(d);
    if (v && Array.isArray(v.bosses)) for (const b of v.bosses) if (typeof b === "string") bossesSeen.add(b);
  } catch (e) { log.warn(`doors: the slot's could not be read: ${e}`); }
  changed++;
}

function step(): void {
  frame++;
  const now = state().map;
  if (now !== map) {
    if (map) left = { map, at: frame };
    map = now;
  }
  if (!now) return;
  let found = false;
  for (const d of doorsFoundIn(doors, now)) {
    if (doorsSeen.has(d.from)) continue;
    doorsSeen.add(d.from);
    found = true;
    log.info(`doors: ${d.from}'s door found to lead to ${d.to}`);
  }
  if (bosses.length && bossesSeen.size < bosses.length) {
    const before = left && frame - left.at <= CAME_WITHIN ? left.map : null;
    for (const b of bossesFoundIn(bosses, now, player.state()?.position ?? null, before)) {
      if (bossesSeen.has(b.from)) continue;
      bossesSeen.add(b.from);
      found = true;
      log.info(`doors: ${b.from}'s boss room found to lead to ${b.to}'s boss`);
    }
  }
  if (found) keep();
}

export function startDoors(seedDoors: readonly Door[], seedBosses: readonly Door[]): void {
  doors = seedDoors;
  bosses = seedBosses;
  if (doors.length === 0 && bosses.length === 0) return;
  load();
  save.loaded.on(() => load());
  update.on(step);
}
