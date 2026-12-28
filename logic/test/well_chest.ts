// @way2-check suite=rules needs=data seconds=9 why="bug 746: the chest in the Well's basement stands behind boulders and the Well has no bomb flower: no way there without the Bomb Bag"
// The tables take the Bracelet with a flame, or with the Lens, for bombs: in the original a bomb flower grows in the
// Well. This game's map files have none there (read 2026-12-24: 36 in Dodongo's Cavern, 9 in the Fire Temple, 0 in the
// Well), and in the game (run Well682, 2026-12-24) a child with the Bracelet, sticks and a bottle got rupees alone from
// the pots and grass, and the boulders on both ways to the chest stood.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const CHEST = "83602ac1d21befb2", BOMBS = "Item_BombBag_Small";
const problems: string[] = [], seen = { chest: 0, pots: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4, rando_adult_doors: 3 }, { rando_keys: 0, rando_keyrings: 0 }, { rando_magic: 1, rando_master_sword: 0 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any;
  // (and the basement's pots that have no row of their own and take the chest's)
  const alike = [...(run.made.place.ruleAs ?? [])].filter(([, src]: any[]) => String(src).split("|").includes(CHEST)).map(([pot]: any[]) => pot);
  for (const h of [CHEST, ...alike]) for (const w of waysOf(run.made.needs.get(h)) as any[]) {
    seen[h === CHEST ? "chest" : "pots"]++;
    if (!w.has(BOMBS)) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h === CHEST ? "the chest" : "pot " + h}: ${w.a.join(" + ")}`);
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(seen.chest >= 20 && seen.pots >= 20, JSON.stringify(seen));
// the second judge's own ways
{
  const ways = judge(raw, huntOne(1, presetSettings(3, false)).seedInput).places.get(CHEST).ways;
  assert.ok(ways.length > 0 && ways.every((w: any[]) => w.some((x) => x.w === "Bomb Bag")), "the second judge opens the chest without bombs");
}
console.log("well_chest: ok", JSON.stringify(seen));
