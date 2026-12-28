// @way2-check suite=rules needs=data seconds=15 why="bug 699: a way that comes to the Desert Colossus by the Requiem asks for a way out again"
// The Requiem of Spirit takes Link to the Desert Colossus at either age. A child has no way back on foot: his Haunted
// Wasteland (HountedWasteland_Child_*) has one exit, the Colossus itself; the adult's has the fortress's too, across the
// river of sand, which the Longshot or the Hover Boots cross. Nobody there takes Link home, so one of the other songs
// that carry him has to be in his hands: the Minuet, the Serenade, the Nocturne or the Prelude. (Not the Bolero: a
// child's Death Mountain Crater is a second such place.) 2 of 609 preset seeds had no order at all without that trip.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings, nextSeedDefaults } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const REQUIEM = "Item_Melody_SpiritRequiem", LONG = "Item_Longshot", HOVER = "Item_HoverBoot";
const HOME = ["Item_Melody_ForestMinuet", "Item_Melody_WaterSerenade", "Item_Melody_ShadowNocturne", "Item_Melody_LightPrelude"];
// (what a child alone can take there, whatever else is held: the temple's rows with no way of an adult's, by the raw
//  table, and the Skulltula of the bean soil)
const CHILD = new Set(["0341f2c03598c861"]);
for (const [h, e] of Object.entries(raw.dungeon.by_actor) as any[]) if (e.folder === "SpiritTemple" && e.age_ways && !(e.age_ways.adult ?? []).length)
  CHILD.add(BigInt(h).toString(16).padStart(16, "0"));
assert.equal(CHILD.size, 4, "the desert's checks only a child can take");

const problems = new Set<string>(), seen = { rules: 0, requiem: 0, child: 0, rows: 0 };
const CASES: [string, any][] = [];
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_entrances: 4, rando_pots: 1 }, { rando_entrances: 3, rando_open_door: 0 }, { rando_master_sword: 1, rando_keys: 0 }, { rando_progressive: 0 }])
  CASES.push([`preset ${g} ${JSON.stringify(more)}`, { ...presetSettings(g, false), ...more }]);
CASES.push(["the defaults", nextSeedDefaults()]);
for (const [who, settings] of CASES) for (const seed of [1, 2]) {
  const run = observe69(seed, settings) as any, prog = run.made.progression;
  if (!prog.has(REQUIEM)) continue;
  const spiritAtHome = (run.out.decisions.behind ?? []).every(([door, dungeon]: string[]) => dungeon !== "SpiritTemple" || door === dungeon);
  const without = (...out: string[]) => new Set(prog.a.filter((i: string) => !out.includes(i)));
  const opens = (rule: any, have: Set<string>) => (waysOf(rule) as any[]).some((w) => w.a.every((i: string) => have.has(i) || !prog.has(i) || i.startsWith("Tokens:")));
  const look = (h: string, rule: any, what: string) => {
    seen.rules++;
    if ((waysOf(rule) as any[]).some((w) => w.has(REQUIEM))) seen.requiem++;
    // everything but a way out: what opens then must open without the Requiem as well
    if (opens(rule, without(...HOME, LONG, HOVER)) && !opens(rule, without(REQUIEM, ...HOME, LONG, HOVER))) problems.add(`${who}: ${what} of ${h} sends Link to the desert with no way out`);
    if (CHILD.has(h) && (h === "0341f2c03598c861" || spiritAtHome)) {
      seen.child++;
      if (opens(rule, without(...HOME))) problems.add(`${who}: ${what} of ${h} sends a child to the desert with no song out`);
    }
  };
  const lines = new Map(Object.values(run.tr.rows).flat() as any[]);
  for (const [h, rule] of run.made.needs) if (rule != null) look(h, rule, "the rule");
  for (const [h, rule] of lines) if (rule != null) { seen.rows++; look(h, rule, "the Tracker's line"); }
}
const said = [...problems];
assert.deepEqual(said.slice(0, 10), [], said.length + " problems");
assert.ok(seen.requiem > 300 && seen.child > 20, JSON.stringify(seen));
console.log("desert_return: ok", JSON.stringify(seen));
