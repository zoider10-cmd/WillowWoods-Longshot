// @way2-check suite=rules needs=data seconds=6 why="bug 765: the bean soil of the Death Mountain Trail lies inside the boulder of Dodongo's Cavern, which only the ledge's bomb flower breaks: its Skulltula and the bean ride's heart ask the Bracelet on every way"
// By the map files (2026-12-24) the soil lies 0.4 to 1.4 m inside that boulder. The boulder gives way to the flower it is
// linked to and to no bomb of Link's own (the owner tried, bugs 256 and 319), so the Cavern's door asks the Bracelet; the two
// checks at the soil took the Bomb Bag for it. Seen in the game the same day (run
// Trail682): three bombs left the boulder whole, the ledge's flower broke it, and then the bean went in.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const AT = new Map([["f1d32c06612da232", "the Skulltula in the soil"], ["09ecb6a0150fee97", "the bean ride's heart"]]), BRACELET = "Item_Gauntlet_Goron";
const problems: string[] = [], seen = { ways: 0, judged: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_forest: 0 }, { rando_open_door: 0 }, { rando_open_door: 1, rando_master_sword: 0 }, { rando_songs: 0 }, { rando_letter: 0 }, { rando_no_logic: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_skulltulas: 3, rando_heart_pieces: 1, ...more } as any) as any;
  for (const [h, name] of AT) for (const w of waysOf(run.made.needs.get(h)) as any[]) { seen.ways++; if (!w.has(BRACELET)) problems.push(`preset ${g} ${JSON.stringify(more)}: ${name}: ${w.a.join(" + ")}`); }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(seen.ways >= 80, JSON.stringify(seen));
for (const more of [{}, { rando_open_door: 0 }, { rando_open_forest: 0 }]) {
  const places = judge(raw, huntOne(1, { ...presetSettings(3, false), ...more }).seedInput).places;
  for (const [h, name] of AT) for (const w of places.get(h).ways) { seen.judged++; assert.ok(w.some((x: any) => x.w === "Progressive Strength Upgrade"), `the second judge, ${JSON.stringify(more)}: ${name} by bombs alone`); }
}
assert.ok(seen.judged >= 6);
console.log("trail_soil: ok", JSON.stringify(seen));
