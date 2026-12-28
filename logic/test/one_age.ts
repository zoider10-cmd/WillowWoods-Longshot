// @way2-check suite=rules needs=data seconds=8 why="bug 704: what stands in a shared map for one age alone is asked of that age: its rule, its Tracker line and its line in the list of checks"
// The Spirit Temple's hall is one map for both ages, and its own logic (SpiritTemple_Level_Room_01_Prefab_02b0, outputs
// Childhood and Adulthood) shows each its own pots: four a child's, four an adult's. The map file's name does not say
// it, so the pots were listed for both, and a rule took whoever came first: an adult's pot for a child with the Requiem
// who had never been at the pedestal, a child's for an adult who came by land.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { MIXES } from "../../tools/second_solver_hunt.mjs";

const POTS = new Map([["016feedd855d101c", "C"], ["cb29d5bddbd5cdca", "C"], ["e16f97400d0f12cb", "C"], ["2a0d46c0b1fe60a7", "C"],
  ["edd309ce44d3be93", "A"], ["360432dc2094d127", "A"], ["517c02cff9713e1a", "A"], ["88caacf8d9243705", "A"]]);
const REQUIEM = "Item_Melody_SpiritRequiem", TIME = "Item_Melody_TimeSong", LETTER = "Item_Bottle_Letter";   // (the Letter stands for the third stone)
const problems = new Set<string>(), seen = { pots: 0, child: 0, adult: 0, moved: 0, lines: 0 };
const CASES: [string, any, number[]][] = [["doors of either age", MIXES["either-age-doors-mixed"](), [1, 3, 7]]];
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 0, rando_master_sword: 0 }, { rando_ocarinas: 0 }, { rando_entrances: 4 }]) CASES.push([`preset ${g} ${JSON.stringify(more)}`, { ...presetSettings(g, false), ...more }, [1]]);
for (const [who, settings, seeds] of CASES) for (const seed of seeds) {
  const run = observe69(seed, { ...settings, rando_pots: 1 }) as any, prog = run.made.progression;
  const home = !run.made.place.doorOf.has("SpiritTemple"), shut = settings.rando_open_door === 0;
  const lines = new Map((run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|")).filter((f) => f.length > 6).map((f) => [f[6], f]));
  for (const [h, age] of POTS) {
    const ways = waysOf(run.made.needs.get(h)) as any[], say = (what: string) => problems.add(`${who}, seed ${seed}: ${age === "C" ? "a child's" : "an adult's"} pot ${h} ${what}`);
    seen.pots++;
    if (age === "C" && home && prog.has(REQUIEM)) { seen.child++; if (!ways.every((w) => w.has(REQUIEM))) say("does not ask the Requiem"); }
    if (age === "C" && !home) seen.moved++;
    if (age === "A" && shut && prog.has(TIME)) { seen.adult++; if (!ways.every((w) => w.has(TIME) && w.has(LETTER))) say("does not ask what makes Link an adult"); }
    const line = lines.get(h);
    if (line) { seen.lines++; if (line[3] !== age) say(`is listed for ${JSON.stringify(line[3])}`); }
  }
}
assert.deepEqual([...problems].slice(0, 12), [], problems.size + " problems");
assert.ok(seen.child > 40 && seen.adult > 20 && seen.moved > 4 && seen.lines > 100, JSON.stringify(seen));
console.log("one_age: ok", JSON.stringify(seen));
