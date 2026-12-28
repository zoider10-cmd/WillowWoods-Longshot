// @way2-check suite=rules needs=data seconds=12 why="bug 732: Dodongo's Cavern behind a door that takes both ages asks a child's gear of the child's way in and an adult's gear of the adult's"
// With "Adult Deku and Well" On the Cavern can lie behind the Deku Tree's or the Well's door. Its rooms' ways
// were joined to either way in: an adult passed by a child's Slingshot, a child by an adult's Bow.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { observe69 } from "./observe69.ts";
import { readPastedSeedId, presetSettings } from "../../mod/src/fixed.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

// (Seed IDs of the hunt for odd settings, which nobody could finish as placement 82 made them. A new placement makes other
//  seeds of them, with the same menus; the arrangements as they were: bad_arrangements.ts)
for (const id of ["WW88-700421-0ZN00010131111110001100111001001013100210101330571120010011011101",
  "WW88-710520-0ZK11000030012010000011110001000113110211011131300120001101111", "WW88-1217-0Z100111211111111111111131111111101112100000105711"]) {
  const b = readPastedSeedId(id) as any;
  assert.ok(b.ok, id);
  const { seedInput } = huntOne(b.seed, b.settings);
  assert.ok(seedInput, id + " is made");
  assert.ok(judge(raw, seedInput, { families: false }).possible, id + " can be finished");
}
const HEART = "5262cea56c53554d";   // King Dodongo's Heart Container: bombs, and the Slingshot (child) or Bow, Longshot, Hover Boots
const ADULT = ["Item_Range_Bow", "Item_HoverBoot", "Item_Longshot"], SONG = "Item_Melody_StormSong", MASTER = "Weapon_Sword_Master", SLING = "Item_Range_SlingShot";
let child = 0, grown = 0; const problems = new Set<string>();
for (const e of [2, 3]) for (let s = 1; s <= 24; s++) {
  const run = observe69(s, { ...presetSettings(3, false), rando_entrances: e, rando_entrances_mix: 0, rando_adult_doors: 3, rando_boss_shuffle: 0, rando_open_door: 1 } as any) as any;
  if (!/^BottomOfTheWell\|DodongoCavern\|/m.test(run.out.files["entrances.txt"])) continue;
  for (const w of waysOf(run.made.needs.get(HEART)) as any[]) {
    const byChild = w.has(SONG) && w.has(SLING), byAdult = w.has(MASTER) && ADULT.some((i) => w.has(i));
    if (byChild) child++;
    if (byAdult) grown++;
    if (!byChild && !byAdult) problems.add(`doors ${e}, seed ${s}: ${w.a.join(" + ")}`);
  }
}
assert.deepEqual([...problems].slice(0, 8), [], problems.size + " problems");
assert.ok(child > 0 && grown > 0, JSON.stringify({ child, grown }));   // (each age keeps a way of its own)
console.log("cavern_door: ok", JSON.stringify({ child, grown }));
