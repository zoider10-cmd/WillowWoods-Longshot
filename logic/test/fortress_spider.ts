// @way2-check suite=rules needs=data seconds=5 why="bug 763: the Fortress's Gold Skulltula high on the wall asks the Bow, a Hookshot or the Hover Boots also where the guards let Link pass (that a bomb or a jump does not reach it is suspected, not seen: strict on purpose)"
// By the map (2026-12-24) it hangs 9.8 m over the floor and 1.6 m under the roof's edge, the nearest platform of its height 8 m
// away. With the guards as they are the rescue's own road asked one of the three; with "let Link pass" on nothing did.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const SPIDER = "81ed4ed76699e3d8", REACH = ["Item_Range_Bow", "Item_Hookshot", "Item_Longshot", "Item_HoverBoot"];
const problems: string[] = []; let on = 0, off = 0, words = 0;
for (const g of [1, 2, 3]) for (const rando_gerudo_guards of [0, 1]) for (const more of [{}, { rando_master_sword: 0 }, { rando_open_door: 1 }, { rando_progressive: 0 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_gerudo_guards, ...more } as any) as any, need = run.made.needs.get(SPIDER);
  if (need == null) continue;
  for (const w of waysOf(need) as any[]) {
    if (rando_gerudo_guards) on++; else off++;
    if (!REACH.some((i) => w.has(i))) problems.push(`preset ${g}, guards ${rando_gerudo_guards}, ${JSON.stringify(more)}: ${w.a.join(" + ")}`);
  }
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(on >= 24 && off >= 24, JSON.stringify({ on, off }));
for (const rando_gerudo_guards of [0, 1]) {
  const ways = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_gerudo_guards }).seedInput).places.get(SPIDER).ways;
  words += ways.length;
  assert.ok(ways.length && ways.every((w: any[]) => w.some((x) => ["Bow", "Progressive Hookshot", "Hover Boots"].includes(x.w))), "the second judge, guards " + rando_gerudo_guards);
}
console.log("fortress_spider: ok", JSON.stringify({ on, off, words }));
