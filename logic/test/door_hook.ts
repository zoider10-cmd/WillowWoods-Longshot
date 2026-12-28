// @way2-check suite=rules needs=data seconds=2 why="the Hookshot is asked at the Forest Temple's door and the lake gate, for whatever dungeon is behind them, and not of a Forest Temple moved elsewhere"
// Two doors need the Hookshot (or the Longshot) whatever is behind them:
//  - the Forest Temple's, in the Sacred Forest Meadow: the only way up is the branch over the door (seen in the game,
//    2026-12-23: walking and jumping stop below the lip, the short Hookshot pulls Link up and he walks in);
//  - the Water Temple's, under Lake Hylia: its gate opens only when the ring over it is hit with the Hookshot
//    (the owner in play, 2026-11-22, in the older build: "an arrow can never work").
// The rules asked it of the Forest Temple's own checks wherever that temple was, and never at the lake gate. So a
// dungeon behind either door counted as reachable without it, the Water Temple's first chests did with entrances not
// shuffled at all, and a Forest Temple behind an easy door asked for a Hookshot its new door does not need.
// The Fire Temple's: asked on BOTH sides, strict until seen. Of whatever is behind the crater's door (the broken
// bridge), and of the temple's own checks wherever the temple stands: the temple has a Hookshot lift
// inside it, tied to no room or check, and nobody has seen whether the upper rooms are reached without it.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";

const HOOK = "Item_Hookshot", LONG = "Item_Longshot", FOREST = "ForestTemple", WATER = "WaterTemple", FIRE = "FireTemple";
const HOOK_DOORS = [FOREST, WATER, FIRE];
const asks = (w: { has(x: string): boolean }) => w.has(HOOK) || w.has(LONG);
// The Forest Temple's checks that need no Hookshot INSIDE, by the dungeon's own table: the first rooms. Every other
// check of that temple needs it in a room of its own, wherever the temple is.
const FOREST_FREE_INSIDE = new Map([
  ["1041dd4d83575dda", "Forest Temple First Room Chest"],
  ["cd11547d5a93dbf6", "Forest Temple First Stalfos Chest"],
  ["dcf29a6f249b7191", "Forest Temple Eye Switch Chest"],
  ["99ca89963485df11", "Forest Temple GS First Room"],   // (one of its ways: the Bow, Din's Fire or bombs reach it too)
]);
type Row = { h: string; area: string; kind: string; ways: { has(w: string): boolean }[] };

/** Every check of the seed that lies in a dungeon, with its final rule as the seed maker and the Tracker read it. */
function dungeonChecks(run: any): { rows: Row[]; doorOf: (area: string) => string; behind: Map<string, string>; doorAsks: (door: string) => boolean } {
  const P = run.made.place, needs = run.made.needs, dungeons = new Set<string>(run.raw.DUNGEON_ENTRY.keys());
  const behind = new Map<string, string>([...dungeons].map(d => [P.doorOf.get(d) ?? d, d]));   // door -> the dungeon behind it
  const roomOf = new Map<string, string>([...P.fights].map(([room, boss]: [string, string]) => [boss, room]));
  const rows: Row[] = [];
  const add = (h: string, area: string, kind: string, rule: unknown) => {
    if (dungeons.has(area) && rule != null) rows.push({ h, area, kind, ways: waysOf(rule as never) as never });
  };
  for (const [h, s] of P.spots) add(h, s[0], "spot", needs.get(h));
  for (const [h, s] of run.w.skulls) if (!P.spots.has(h)) add(h, s[0], "skull", needs.get(h) ?? run.made.skullAsks(h, s[0]));
  for (const [h, s] of run.w.pieces) if (!P.spots.has(h)) add(h, s[0], "piece", needs.get(h) ?? run.made.heartAsks(h));
  // (a boss's Heart Container lies in the room the boss is fought in: with bosses shuffled, another dungeon's)
  for (const [h, boss] of run.w.bosses) if (!P.spots.has(h)) add(h, roomOf.get(boss) ?? boss, "boss", needs.get(h) ?? run.made.heartAsks(h));
  const doorAsks = (door: string) => P.doorAccess.get(door) != null && (waysOf(P.doorAccess.get(door)) as any[]).every(asks);
  return { rows, doorOf: (area) => P.doorOf.get(area) ?? area, behind, doorAsks };
}
const problems: string[] = [];
const seen = { standardWater: 0, otherAtForest: 0, otherAtWater: 0, otherAtFire: 0, forestElsewhere: 0, fireElsewhere: 0 };

// Entrances not shuffled (Standard): the two temples are behind their own doors.
for (const seed of [1, 2]) {
  const { rows } = dungeonChecks(observe69(seed, presetSettings(2, false)));
  for (const d of HOOK_DOORS) {
    const mine = rows.filter(r => r.area === d);
    assert.ok(mine.length >= 8, `Standard ${seed}: ${d} has ${mine.length} checks`);
    const loose = mine.filter(r => !r.ways.every(asks));
    if (loose.length) problems.push(`Standard ${seed}: ${loose.length} of ${d}'s ${mine.length} checks have a way with no Hookshot (${loose[0].kind} ${loose[0].h})`);
    if (d === WATER) seen.standardWater += mine.length;
  }
}

// Entrances shuffled (Everything).
for (let seed = 1; seed <= 40 && !(seen.otherAtForest >= 2 && seen.otherAtWater >= 2 && seen.otherAtFire >= 2 && seen.forestElsewhere >= 2 && seen.fireElsewhere >= 2); seed++) {
  const { rows, doorOf, behind, doorAsks } = dungeonChecks(observe69(seed, presetSettings(3, false)));
  for (const door of HOOK_DOORS) {
    const d = behind.get(door)!;
    const mine = rows.filter(r => doorOf(r.area) === door);
    assert.ok(mine.length > 0, `Everything ${seed}: nothing behind ${door}`);
    const loose = mine.filter(r => !r.ways.every(asks));
    if (loose.length) problems.push(`Everything ${seed}: ${d} is behind ${door}'s door, and ${loose.length} of ${mine.length} checks there have a way with no Hookshot (${loose[0].kind} ${loose[0].h})`);
    if (d !== door) seen[door === FOREST ? "otherAtForest" : door === WATER ? "otherAtWater" : "otherAtFire"]++;
  }
  // The Fire Temple elsewhere still asks the Hookshot of every check: strict until seen (the lift inside it).
  if (doorOf(FIRE) !== FIRE) {
    const mine = rows.filter(r => r.area === FIRE);
    assert.ok(mine.length >= 12, `Everything ${seed}: ${mine.length} Fire Temple checks`);
    const loose = mine.filter(r => !r.ways.every(asks));
    if (loose.length) problems.push(`Everything ${seed}: the Fire Temple is behind ${doorOf(FIRE)}'s door, and ${loose.length} of its ${mine.length} checks have a way with no Hookshot (${loose[0].kind} ${loose[0].h}): strict until its lift is seen`);
    seen.fireElsewhere++;
  }
  // The Forest Temple behind a door that needs no Hookshot (not its own, not the lake gate, not one whose own way in
  // asks for it, as the Training Ground's does for the Longshot; the crater's door is left out because its own need
  // is not settled): its first rooms ask for none. A room that needs it inside still does.
  const at = doorOf(FOREST);
  if (![FOREST, WATER, FIRE].includes(at) && !doorAsks(at)) {
    const mine = rows.filter(r => r.area === FOREST);
    for (const [h, name] of FOREST_FREE_INSIDE) {
      const r = mine.find(x => x.h === h);
      if (!r) problems.push(`Everything ${seed}: no rule found for ${name} (${h})`);
      else if (r.ways.every(asks)) problems.push(`Everything ${seed}: the Forest Temple is behind ${at}'s door, and ${name} still asks for the Hookshot on every way`);
    }
    const loose = mine.filter(r => !FOREST_FREE_INSIDE.has(r.h) && !r.ways.every(asks));
    if (loose.length) problems.push(`Everything ${seed}: Forest Temple checks past its first rooms with a way that has no Hookshot: ${loose.map(r => r.kind + " " + r.h).join(", ")}`);
    assert.ok(mine.length >= 12, `Everything ${seed}: ${mine.length} Forest Temple checks`);
    seen.forestElsewhere++;
  }
}
assert.deepEqual(problems, []);
assert.ok(seen.standardWater > 0 && seen.otherAtForest >= 2 && seen.otherAtWater >= 2 && seen.forestElsewhere >= 2 && seen.otherAtFire >= 2 && seen.fireElsewhere >= 2, JSON.stringify(seen));
console.log("door_hook: ok", JSON.stringify(seen));
