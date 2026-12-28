// @way2-check suite=rules needs=data seconds=1 why="Songs not shuffled: the fixed lessons' routes and the Tracker's parity"
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
const { parityCounts, replay } = await import("./tracker_parity.ts");
import { waysOf } from "../src/py.ts";
import { savedSettings, encodeOptions, validOptions, NEW_PLACEMENT } from "../../mod/src/fixed.ts";

// Open Forest, Closed Door, vanilla lessons and diving reward. The shuffled
// Tree needs the Scale. Impa must still teach the river route without it.
const code = "O2001123011000000001010201010100101110";
const settings = savedSettings(NEW_PLACEMENT, false, code);
// Its comfort digits (the opening, block pushing, Skull Kid, fishing and archery Off) are rows again: read as they stand.
assert.equal(encodeOptions(settings), code);
assert.equal(settings.rando_songs, 0);
assert.equal(settings.rando_ocarinas, 0);
assert.equal(validOptions(code.slice(0,11) + "2" + code.slice(12)), false);
assert.equal(validOptions(code.slice(0,-1) + "1"), false);
const run = observe69(790028, settings);
assert.equal(run.out.tries, 0, "the first layout must work without retries");
const scale = run.made.fixedQuests.find(([, item]) => item === "Item_Scale_Silver");
assert.ok(scale?.[0]);
assert.ok(waysOf(scale[0]).some(w => w.has("Item_BombBag_Small") && !w.has(scale[1])));
const bracelet = run.made.fixedQuests.find(([, item]) => item === "Item_Gauntlet_Goron");
assert.ok(bracelet?.[0]);
assert.ok(waysOf(bracelet[0]).some(w => !w.has(bracelet[1])));
replay(790028, settings, NEW_PLACEMENT, run);
const {unknown, errors, early, late} = parityCounts();
assert.equal(unknown.size + errors.size + early + late, 0);
for (const [seed, options] of [
  [793163, "O0111112110101000110100310011000101110"],
  [790056, "O1001103110101101101001210000100100110"],
] as const) {
  const input = savedSettings(NEW_PLACEMENT, false, options);
  const trial = observe69(seed, input);
  assert.ok(trial.out.retries.some(reason => reason.includes("Darunia")), "expected Bracelet loop on " + seed);
  replay(seed, input, NEW_PLACEMENT, trial);
}
const counts = parityCounts();
assert.equal(counts.unknown.size + counts.errors.size + counts.early + counts.late, 0);
console.log("PASS 790028 fixed diving reward through the river and tracker parity");
