// @way2-check suite=rules needs=data seconds=6 why="a hole under cracked ground asks the bombs that open it for each age that must go in, and a chest whose own room can put it out of reach asks the temple's keys"
// Two rules let a player through with less than the game asks:
// 1. Hyrule Field, the Gold Skulltula in the hole west of the woods (7d8ec14bdd1f6341). Read from the map and logic files:
//    - its crate stands only once HaveReadHrlField_Note12_Enemy is set, and the one thing that sets it is the death of
//      the wall spider in the CHILD's map (HyruleField_Child_Level_Prefab_29fc); the crate and the Skulltula are in the
//      ADULT's map alone. So a child goes down first, then an adult;
//    - the only hole over that cave is under Land_HrlField_HidingHoleCover_A_01, in both ages' maps, which takes damage
//      from a bomb and the Hammer alone.
//    A child has no Hammer, and whether a cover an adult broke is gone for the child is not seen. The Bomb Bag serves
//    both: way in and weapon (the spider has 1 life, the crate falls to a bomb). The rule asked nothing but the way
//    through time.
// 2. The Water Temple's big chest in the tower room (e362f2ae2e789aea) lies on a ledge that only the raised water
//    reaches (no ladder, nothing for the Hookshot), and the tablet beside it lowers the water. Raising it again
//    may take locked doors, so with the keys anywhere the chest asks the temple's small keys. Strict until seen.
// 3. Three chests more of that temple and two pots, had at LOW water alone (bug 913; hunt26-water-shadow.md): fb2ca21d
//    past the torches of room 18, e3eeb72c with its pots in room 3, 22bf8064 by its block. Two keys spent on the upper west
//    door (b2d8d821) and the pillar's (a836443f) leave the water at the middle: the low tablet stands on the ledge of 2, and
//    the high one (d12a36a1) is behind a third lock, 92ea710d. That nothing else leads there is measured, not seen.
// With the small keys in their own temple nothing is asked for them, as before.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { judge } from "../../tools/second_solver.mjs";
import { raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const HOLE = "7d8ec14bdd1f6341", LEDGE = "e362f2ae2e789aea", LOW = ["fb2ca21db0a9d839", "e3eeb72cf74cac2c", "22bf8064463f9175"], LOW_POTS = ["3e619d66fed89b0c", "404340658a35e66a"], BOMBS = "Item_BombBag_Small";
const open = { rando_open_forest: 1, rando_open_deku: 1 }, shut = { rando_open_forest: 0, rando_open_deku: 0 };
const CASES: [string, any][] = [
  ["Beginner", presetSettings(1, false)], ["Standard", presetSettings(2, false)], ["Everything", presetSettings(3, false)], ["Default", presetSettings(4, false)],
  // (each reading of the overworld table: the forest, the Door of Time shut, open and by its song)
  ...[open, shut].flatMap((forest, f) => [0, 1, 2].map((door): [string, any] => [`forest ${f ? "shut" : "open"}, door ${door}`, { ...nextSeedDefaults(), ...forest, rando_open_door: door }])),
  ["pots on", { ...nextSeedDefaults(), rando_pots: 1 }],
];
const problems: string[] = [], seen = { hole: 0, ledge: 0, ledgeRing: 0, ledgeHome: 0, pots: 0, low: 0, lowPots: 0 };
const say = (w: any) => w.a.join(", ") || "(nothing)";
for (const [name, settings] of CASES) {
  const run = observe69(1, settings) as any, P = run.made.place;
  // (Default leaves the Skulltulas where they are: the rule its kept token is counted by)
  const hole = waysOf(run.made.needs.get(HOLE) ?? run.made.skullAsks(HOLE, "HyruleField")) as any[];
  assert.ok(hole.length, `${name}: the Skulltula in the hole has a rule`);
  seen.hole += hole.length;
  for (const w of hole) if (!w.has(BOMBS)) problems.push(`${name}: the Skulltula under the cracked ground: a way without the Bomb Bag: ${say(w)}`);
  const keys = P.keySets.get("WaterTemple"), ledge = waysOf(run.made.needs.get(LEDGE)) as any[];
  assert.ok(keys && keys.size && ledge.length, `${name}: the Water Temple's keys are shuffled anywhere`);
  if (settings.rando_keyrings) seen.ledgeRing += ledge.length; else seen.ledge += ledge.length;
  for (const w of ledge) if (!w.sup(keys)) problems.push(`${name}: the chest beside the tablet: a way without the Water Temple's small keys: ${say(w)}`);
  for (const h of [...LOW, ...(settings.rando_pots ? LOW_POTS : [])]) for (const w of waysOf(run.made.needs.get(h)) as any[]) {
    seen[LOW.includes(h) ? "low" : "lowPots"]++;
    if (!w.sup(keys)) problems.push(`${name}: ${h}, had at low water alone: a way without the Water Temple's small keys: ${say(w)}`);
  }
  // (and the second judge, which reads them by the temple they stand in)
  const input = seedFor(run, settings), judged = judge(raw, input) as any;
  for (const h of [LEDGE, ...LOW, ...(settings.rando_pots ? LOW_POTS : [])]) {
    const ways = judged.places.get(h)?.ways ?? [];
    if (!ways.length || ways.some((w: any[]) => !w.some((x) => x.e === "@keys:WaterTemple"))) problems.push(`${name}: the second judge has ${h} without the Water Temple's keys`);
  }
  // a pot that takes this chest's rule asks them as well
  for (const [pot, src] of P.ruleAs) if (String(src).split("|").includes(LEDGE) && settings.rando_pots) {
    seen.pots++;
    for (const w of waysOf(run.made.needs.get(pot)) as any[]) if (!w.sup(keys)) problems.push(`${name}: pot ${pot}, ruled by that chest: a way without the keys`);
  }
}
// The keys at home, in their chests or in their own temple: the chest asks none (a player in the temple finds them there).
for (const mode of [0, 1]) {
  const run = observe69(1, { ...nextSeedDefaults(), rando_keys: mode, rando_boss_keys: 0 }) as any;
  const ways = waysOf(run.made.needs.get(LEDGE)) as any[];
  assert.ok(ways.length);
  seen.ledgeHome += ways.length;
  for (const w of ways) if (w.a.some((i: string) => i.includes("SmallKey"))) problems.push(`small keys ${mode ? "in their own dungeon" : "in their chests"}: the chest beside the tablet asks a small key: ${say(w)}`);
}
assert.deepEqual(problems, [], problems.length + " ways too many");
assert.ok(seen.hole >= CASES.length && seen.ledge && seen.ledgeRing && seen.ledgeHome && seen.pots === 2, JSON.stringify(seen));
console.log("covered_ledge: ok", JSON.stringify(seen));
