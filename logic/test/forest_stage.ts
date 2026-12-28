// @way2-check suite=rules needs=data seconds=2 why="bug 772: the second judge asks Zelda's Letter for both prizes of the Forest Stage, as the seed maker does: the masks are sold once the guard at the gate has seen it"
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

for (const g of [1, 2, 3]) {
  const settings = presetSettings(g, false), made = (observe69(1, settings) as any).made, places = judge(raw, huntOne(1, settings).seedInput).places;
  for (const key of ["forest_stage_skull", "forest_stage_truth"]) {
    const h = giftId(key);
    assert.ok(waysOf(made.needs.get(h)).every((w: any) => w.has("Item_ZeldaLetter")), `preset ${g}: ${key}: the seed maker`);
    assert.ok(places.get(h).ways.length && places.get(h).ways.every((w: any[]) => w.some((x) => x.w === "Zeldas Letter")), `preset ${g}: ${key}: the second judge opens it without the Letter`);
  }
}
// (the Letter not shuffled: she gives it for nothing, and the prizes are had)
{
  const run = huntOne(1, { ...presetSettings(3, false), rando_letter: 0 }), seen = judge(raw, run.seedInput);
  assert.ok(seen.possible && !seen.neverOpen.some((p: any) => p.id === giftId("forest_stage_skull")), "the Letter at home");
}
console.log("forest_stage: ok");
