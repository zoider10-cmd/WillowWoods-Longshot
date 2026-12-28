// @way2-check suite=rules needs=data seconds=4 why="bug 762: the Training Ground's chest on the maze's upper floor asks the Goron Tunic: the one door to it is opened by the statue puzzle in the hot room 4 (that the heat kills first is suspected, not seen: strict on purpose)"
// Read in the game's files, 2026-12-24: the chest's floor is joined to nothing but the door to room 4, which the end of the
// statue puzzle there unlocks. The chest that the same puzzle sets down in room 4 (a079b1b0) asks the tunic already.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const CHESTS = ["898c124383c0ad0f", "a079b1b091faf40f"], TUNIC = "Obj_Armor_Goron";
const problems: string[] = []; let ways = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_keys: 0, rando_keyrings: 0 }, { rando_entrances: 4 }, { rando_no_logic: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any;
  if (!run.made.progression.has(TUNIC)) continue;
  for (const h of CHESTS) for (const w of waysOf(run.made.needs.get(h)) as any[]) { ways++; if (!w.has(TUNIC)) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h}: ${w.a.join(" + ")}`); }
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(ways >= 24, "ways " + ways);
{
  const places = judge(raw, huntOne(1, presetSettings(3, false)).seedInput).places;
  for (const h of CHESTS) assert.ok(places.get(h).ways.length && places.get(h).ways.every((w: any[]) => w.some((x) => x.w === "Goron Tunic")), "the second judge opens it without the tunic: " + h);
}
console.log("maze_statue_door: ok", ways);
