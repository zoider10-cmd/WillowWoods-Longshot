// @way2-check suite=rules needs=data seconds=5 why="bug 768 (pots shuffled): four pots of the Well lie behind a door for five silver rupees, one of them behind the boulders of the basement's chest: the Bomb Bag on every way"
// Read in the map files on 2026-12-24: the lower door (5a8cfa72) opens by five silver rupees, the upper one from inside
// alone; the fifth rupee (da81b387) lies in the same closed part as the chest 83602ac1 (bug 746, well_chest.ts).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const POTS = ["044dd8790e1fa7a9", "49111f04140f676b", "9f96ab79e5507dba", "7cc38e1aaefa9ece"], BOMBS = "Item_BombBag_Small";
const problems: string[] = [];
let looked = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_entrances: 4, rando_adult_doors: 3 }, { rando_keys: 0, rando_keyrings: 0 }, { rando_open_door: 0 }, { rando_no_logic: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_pots: 1, ...more } as any) as any;
  for (const h of POTS) for (const w of waysOf(run.made.needs.get(h)) as any[]) { looked++; if (!w.has(BOMBS)) problems.push(`preset ${g} ${JSON.stringify(more)}: pot ${h}: ${w.a.join(" + ")}`); }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(looked >= 80, String(looked));
const places = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_pots: 1 }).seedInput).places;
for (const h of POTS) assert.ok(places.get(h).ways.every((w: any[]) => w.some((x) => x.w === "Bomb Bag")), "the second judge: pot " + h + " without bombs");
console.log("well_counter: ok", looked);
